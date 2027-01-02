/**
 * The project's components (ADR 0015): `components/<Name>.component.json` in the designs
 * directory, one file per component. A system component's file is its look as the design says it
 * (ADR 0015); one without a file is drawn in its default look (`defaults.ts`), taking its look
 * over or changing it starts the file from that default, and removing the file goes back to it.
 * An app component's file is its tree, its properties and its slots, made from nodes of a page or
 * written by an agent, or started empty from the Library (`create`). Every file is read and validated by
 * the `component-files` codec, whoever writes it, and every write reads the file as it is inside
 * its undo step: what the editor changes of a file (one thing of a look, properties and slots,
 * notes) is changed on it as it is now (`change`), whatever names an app component's property or
 * member following a rename in the same undo step (`component-following`).
 */

import type { Catalogue } from "@ultrapaint/contracts/catalogue";
import {
  appComponentsIn,
  COMPONENT_EXTENSION,
  COMPONENTS_DIR,
  type ComponentChange,
  type ComponentEntry,
  type ComponentFile,
  type ComponentList,
  componentFileOf,
  componentsIn,
  ROOT_SLOT,
} from "@ultrapaint/contracts/components";
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  BadRequest,
  type Conflict,
  NotFound,
  Stale,
} from "@ultrapaint/contracts/errors";
import { variationsFileOf } from "@ultrapaint/contracts/variations";
import { appComponentFrom } from "@ultrapaint/design-document/app-components";
import { newElement } from "@ultrapaint/design-document/factories";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import { placeLabel } from "@ultrapaint/design-document/look-places";
import { childrenOf, findPath, idsOf } from "@ultrapaint/design-document/tree";
import { catalogueOf } from "@ultrapaint/system-components/catalogue";
import { defaultLookOf } from "@ultrapaint/system-components/defaults";
import { Context, Effect, FileSystem, Layer, Path, Stream } from "effect";
import { EventBus } from "../events.ts";
import { makeId } from "../ids.ts";
import {
  appComponentName,
  type ComponentRead,
  changedComponent,
  componentText,
  problemAddedBy,
  problemOf,
  readComponentFile,
  variantsFollowed,
} from "./component-files.ts";
import {
  documentFollowed,
  isFollowed,
  settersFollowed,
} from "./component-following.ts";
import { DesignFiles } from "./design-files.ts";
import { type ApplyStep, DocumentService } from "./documents.ts";
import { type EditFailure, EditService } from "./edit.ts";
import { ProjectPaths } from "./project-paths.ts";
import { variationsCodec, withTrees, writeSets } from "./variations-file.ts";

/** The undo step a change is named by: a look's part at its place, else the component. */
const labelOf = (name: string, made: ComponentChange) => {
  switch (made.op) {
    case "setStyle":
      return `Change ${name}'s ${made.slot === ROOT_SLOT ? "look" : made.slot} at ${placeLabel(made.place)}`;
    case "setColor":
      return `Point ${name}'s ${made.variable} at ${made.role ?? "its default"}`;
    case "setHidden":
    case "setContent":
    case "setItem":
      return `Change ${name}'s look`;
    case "addMember":
      return `Add ${made.member} to ${name}'s ${made.axis}`;
    case "removeMember":
      return `Take ${made.member} out of ${name}'s ${made.axis}`;
    case "addNote":
      return `Note how ${name} behaves`;
    case "setUsage":
      return `Say how ${name} is used`;
    default:
      return `Change the ${name} component`;
  }
};

/**
 * The nodes named, siblings, with their container and where the first of them is; null when the
 * first is not inside a container of the tree.
 */
const siblingsOf = (
  root: DesignNode,
  nodeIds: readonly string[]
):
  | {
      readonly nodes: readonly DesignNode[];
      readonly parent: DesignNode;
    }
  | { readonly problem: string }
  | null => {
  const [first] = nodeIds;
  const parent =
    first === undefined || first === root.id
      ? undefined
      : findPath(root, first)?.at(-2);
  if (!parent) {
    return null;
  }
  const siblings = childrenOf(parent);
  const nodes = siblings.filter((c) => nodeIds.includes(c.id));
  if (nodes.length !== nodeIds.length) {
    return {
      problem: "the nodes of a component are siblings, in one container",
    };
  }
  return { nodes, parent };
};

/**
 * The components in a designs directory, each read and validated, or the problem with it: the
 * one reading of the files, which the link to the code (ADR 0017) and DESIGN.md share with the
 * service.
 */
export const readComponents = (designsDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = path.join(designsDir, COMPONENTS_DIR);
    const readEntry = (name: string) => {
      const file = `${COMPONENTS_DIR}/${name}`;
      return fs.readFileString(path.join(dir, name)).pipe(
        Effect.map(
          (text): ComponentEntry => ({ file, ...readComponentFile(text, file) })
        ),
        Effect.catch((error) =>
          Effect.succeed<ComponentEntry>({ file, problem: error.message })
        )
      );
    };
    const names = yield* fs.readDirectory(dir).pipe(
      // No components yet: the directory comes with the first.
      Effect.orElseSucceed((): string[] => [])
    );
    const read: readonly ComponentEntry[] = yield* Effect.forEach(
      names.filter((n) => n.endsWith(COMPONENT_EXTENSION)).sort(),
      readEntry
    );
    const valid = read.flatMap((e) => (e.component ? [e.component] : []));
    // A file that reads can still be wrong among the others: a name, a slot, a cycle.
    const entries = read.map((entry): ComponentEntry => {
      const problem = entry.component && problemOf(entry.component, valid);
      return problem ? { file: entry.file, problem } : entry;
    });
    return { components: entries } satisfies ComponentList;
  });

export class ComponentService extends Context.Service<
  ComponentService,
  {
    readonly list: Effect.Effect<ComponentList>;
    /** The components that read: what the preview and the briefing use. */
    readonly components: Effect.Effect<readonly ComponentFile[]>;
    /** What a design can place, system and app (ADR 0001): what the agents are told of. */
    readonly catalogue: Effect.Effect<Catalogue>;
    /**
     * A change to a component's file made on it as it is now: an app component's properties or
     * slots, one thing of a system component's look, a note added (its id made here) or taken
     * out. A system component with no file is changed from its default look, its file started
     * in the same undo step. A property or a member renamed or taken out follows into the
     * variants its tree keeps, the properties of other components that set it, and what every
     * instance is given of it, nested in another component too, in every document and in the
     * variations not in use, its own among them, as they are in the same undo step.
     * `alongside` writes other files in that step, before the component's: the design system,
     * for a token made with the change (ADR 0013).
     */
    readonly change: (
      name: string,
      change: ComponentChange,
      alongside?: (step: ApplyStep) => Effect.Effect<void, EditFailure>
    ) => Effect.Effect<ComponentEntry, EditFailure | Conflict>;
    /**
     * A system component's file started from its default look (ADR 0015), so the design edits
     * real values. One there was keeps its behaviour notes, which are not the look.
     */
    readonly fromDefault: (
      name: string
    ) => Effect.Effect<ComponentEntry, EditFailure | NotFound>;
    /** Removes a component's file: a system component is drawn in its default look again. */
    readonly remove: (
      name: string
    ) => Effect.Effect<void, EditFailure | NotFound>;
    /**
     * Nodes of a page, siblings, made an app component: they are its tree (several in a row or a
     * column, as their container lays them out), and an instance of it takes their place, where
     * the first of them was. One undo step, written on the page as it was read: refused (`Stale`)
     * when it changed meanwhile, or when it is no longer at `expectedHash`. Answers with the
     * instance's id too.
     */
    readonly makeApp: (
      page: string,
      nodeIds: readonly string[],
      name: string,
      expectedHash?: string
    ) => Effect.Effect<
      ComponentEntry & { readonly instance: string },
      EditFailure | NotFound | Conflict
    >;
    /**
     * A new app component, its tree an empty column, placed nowhere yet (ADR 0016): the Library's
     * + New, its board opened to build it in place. One undo step.
     */
    readonly create: (
      name: string
    ) => Effect.Effect<ComponentEntry, EditFailure>;
  }
>()("ultrapaint/server/ComponentService") {
  static readonly layer = Layer.effect(
    ComponentService,
    Effect.gen(function* () {
      const paths = yield* ProjectPaths;
      const edit = yield* EditService;
      const events = yield* EventBus;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const documents = yield* DocumentService;
      /** A path inside the designs directory as the repository has it. */
      const repoOf = (designs: string) =>
        paths.relative(path.join(paths.designsDir, designs));

      const list: Effect.Effect<ComponentList> = readComponents(
        paths.designsDir
      ).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.provideService(Path.Path, path),
        Effect.withSpan("ComponentService.list")
      );

      const components = Effect.map(list, (l) => componentsIn(l.components));
      const catalogue = Effect.map(components, catalogueOf);

      const publish = Effect.flatMap(list, (l) =>
        events.publish("components", l)
      );

      /**
       * A component checked among the others; what is wrong with it is refused, but for what was
       * wrong already with `before`, the file it was changed from (`problemAddedBy`).
       */
      const checked = Effect.fnUntraced(function* (
        component: ComponentFile,
        before?: ComponentFile
      ) {
        const problem = problemAddedBy(component, before, yield* components);
        if (problem) {
          return yield* new BadRequest({ message: problem });
        }
        return component;
      });

      /**
       * Changes each tree that an app component's variations not in use keep, in the step. A
       * variations file that cannot be read is left as it is.
       */
      const changeVariations = Effect.fnUntraced(function* (
        { tx }: ApplyStep,
        name: string,
        changed: (tree: DesignNode) => DesignNode
      ) {
        const file = variationsFileOf(repoOf(componentFileOf(name)));
        const sets = yield* tx
          .readDocument(file, variationsCodec(file))
          .pipe(Effect.catchTag("Conflict", () => Effect.succeed({})));
        const next = withTrees(sets, changed);
        if (next !== sets) {
          yield* writeSets(tx, file, next);
        }
      });

      /**
       * Follows a change to an app component, `was` before it, wherever its properties are named
       * outside its file. Its own variations, and the files and variations of the components whose
       * properties set an instance of it, are written; the documents' trees are answered as the
       * edits to add to the step.
       */
      const followChange = Effect.fnUntraced(function* (
        step: ApplyStep,
        was: ComponentFile,
        made: ComponentChange
      ) {
        const { name } = was;
        yield* changeVariations(step, name, (tree) =>
          variantsFollowed(tree, made)
        );
        const changed = yield* components;
        const files = new Map(changed.map((file) => [file.name, file]));
        for (const file of appComponentsIn(changed)) {
          const around = settersFollowed(file, name, made);
          if (around) {
            yield* step.tx.write(
              repoOf(componentFileOf(file.name)),
              componentText(around.file)
            );
            yield* changeVariations(step, file.name, around.inTree);
            files.set(file.name, around.file);
          }
        }
        const follow = documentFollowed(name, made, {
          before: changed.map((file) => (file.name === name ? was : file)),
          breakpoints: yield* step.breakpoints,
          files: [...files.values()],
        });
        return yield* step.follow((tree) => ({
          ops: follow(tree),
          unread: [],
        }));
      });

      /** A component's file as it is on disk now: what it reads as, or null when there is none. */
      const fileNow = Effect.fnUntraced(function* (name: string) {
        const file = componentFileOf(name);
        const text = yield* fs
          .readFileString(path.join(paths.designsDir, file))
          .pipe(Effect.orElseSucceed(() => null));
        return text === null ? null : readComponentFile(text, file);
      });

      /** Refused when a component of that name has a file already. */
      const notTaken = Effect.fnUntraced(function* (name: string) {
        if ((yield* fileNow(name)) !== null) {
          return yield* new BadRequest({
            message: `there is a ${name} component already`,
          });
        }
      });

      /**
       * A component's file written as `next` makes it of the file as it is under the journal (null
       * when there is none), so a change made since the editor read it stays (a tree edited in
       * place, a note added); with `follow`, whatever names its properties follows it in the same
       * step (`followChange`), read in it too.
       */
      const changeFile = Effect.fnUntraced(function* (
        name: string,
        label: string,
        next: (
          now: ComponentRead | null
        ) => Effect.Effect<ComponentFile, BadRequest | NotFound>,
        follow?: ComponentChange,
        alongside?: (step: ApplyStep) => Effect.Effect<void, EditFailure>
      ) {
        const file = componentFileOf(name);
        let saved: ComponentFile | undefined;
        yield* documents.apply({ edits: [], label }, (step) =>
          Effect.gen(function* () {
            if (alongside) {
              yield* alongside(step);
            }
            const now = yield* fileNow(name);
            const was = now && "component" in now ? now.component : undefined;
            const changed = yield* checked(yield* next(now), was);
            yield* step.tx.write(repoOf(file), componentText(changed));
            saved = changed;
            if (follow && isFollowed(follow) && was?.origin === "app") {
              return yield* followChange(step, was, follow);
            }
          })
        );
        yield* publish;
        return {
          ...(saved && { component: saved }),
          file,
        } satisfies ComponentEntry;
      });

      const change = Effect.fn("ComponentService.change")(function* (
        name: string,
        made: ComponentChange,
        alongside?: (step: ApplyStep) => Effect.Effect<void, EditFailure>
      ) {
        const noteId =
          made.op === "addNote" ? yield* makeId("note") : undefined;
        return yield* changeFile(
          name,
          labelOf(name, made),
          (now) => {
            // A system component with no file is changed from its default look, which its file
            // starts from in the same step, as taking the look over starts it (UP-227).
            const start = now === null ? defaultLookOf(name) : undefined;
            const file = now && "component" in now ? now.component : start;
            if (!file) {
              return new NotFound({
                message: `no component ${name}${now && "problem" in now ? `: ${now.problem}` : ""}`,
              });
            }
            const changed = changedComponent(file, made, {
              ...(noteId && { noteId }),
            });
            return "problem" in changed
              ? new BadRequest({ message: changed.problem })
              : Effect.succeed(changed);
          },
          made,
          alongside
        );
      });

      const fromDefault = Effect.fn("ComponentService.fromDefault")(function* (
        name: string
      ) {
        const start = defaultLookOf(name);
        if (!start) {
          return yield* new NotFound({
            message: `${name} is no system component: only a system component has a default look to start from`,
          });
        }
        return yield* changeFile(name, `Take ${name}'s look over`, (now) => {
          // Started again, a file keeps its behaviour notes: they are not the look.
          const notes = now && "component" in now ? now.component.notes : [];
          return Effect.succeed({
            ...start,
            ...(notes && notes.length > 0 && { notes }),
          });
        });
      });

      const remove = Effect.fn("ComponentService.remove")(function* (
        name: string
      ) {
        const file = componentFileOf(name);
        const exists = yield* fs
          .exists(path.join(paths.designsDir, file))
          .pipe(Effect.orElseSucceed(() => false));
        if (!exists) {
          return yield* new NotFound({ message: `no component ${name}` });
        }
        // Its tree's variations go with it (ADR 0021).
        yield* edit.transaction(`Delete the ${name} component`, (tx) =>
          Effect.andThen(
            tx.remove(repoOf(file)),
            tx.remove(repoOf(variationsFileOf(file)))
          )
        );
        yield* publish;
      });

      const makeApp = Effect.fn("ComponentService.makeApp")(function* (
        page: string,
        nodeIds: readonly string[],
        given: string,
        expectedHash?: string
      ) {
        const name = appComponentName(given);
        const { hash, root } = yield* documents.get(page);
        if (expectedHash !== undefined && expectedHash !== hash) {
          return yield* new Stale({
            message: `${page} changed since you last saw it; reloading`,
          });
        }
        const found = root ? siblingsOf(root, nodeIds) : null;
        if (!found) {
          return yield* new NotFound({
            message: `no node ${nodeIds[0]} inside a container of ${page} to make a component of`,
          });
        }
        if ("problem" in found) {
          return yield* new BadRequest({ message: found.problem });
        }
        const { nodes, parent } = found;
        const { file: component, instance } = appComponentFrom(
          name,
          nodes,
          parent,
          makeIdGenerator(root ? idsOf(root) : [])
        );
        const file = componentFileOf(name);
        yield* documents.apply(
          {
            edits: [
              {
                doc: page,
                // The nodes were read at this hash: an edit landed since refuses the step.
                expectedHash: hash,
                ops: [
                  {
                    ids: nodes.map((n) => n.id),
                    node: instance,
                    op: "replace",
                  },
                ],
              },
            ],
            label: `Make ${name} an app component`,
          },
          (step) =>
            Effect.gen(function* () {
              // The page as the step holds it, before the component's file is written: an edit
              // landed since the nodes were read refuses the step with nothing written.
              if ((yield* step.get(page)).hash !== hash) {
                return yield* new Stale({
                  message: `${page} changed since you last saw it; reloading`,
                });
              }
              yield* checked(component);
              yield* notTaken(name);
              yield* step.tx.write(repoOf(file), componentText(component));
            })
        );
        yield* publish;
        return { component, file, instance: instance.id };
      });

      const create = Effect.fn("ComponentService.create")(function* (
        given: string
      ) {
        const name = appComponentName(given);
        const made: ComponentFile = {
          name,
          origin: "app",
          properties: [],
          slots: [],
          tree: newElement("column", makeIdGenerator()),
          version: 1,
        };
        // What is wrong with the name is said before that it is taken.
        return yield* changeFile(name, `Make the ${name} component`, () =>
          Effect.as(Effect.andThen(checked(made), notTaken(name)), made)
        );
      });

      // Whoever changes the files — an undo, an agent, a checkout — the editor hears of it.
      yield* (yield* DesignFiles).changes(["component"]).pipe(
        Stream.debounce("50 millis"),
        Stream.runForEach(() => publish),
        Effect.forkScoped
      );

      return ComponentService.of({
        catalogue,
        change,
        components,
        create,
        fromDefault,
        list,
        makeApp,
        remove,
      });
    })
  );
}
