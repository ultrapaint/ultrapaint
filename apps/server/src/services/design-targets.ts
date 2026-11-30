/**
 * A design target (ADR 0030): the page or the component an agent or a user names to implement,
 * mark or note, by one rule (`designTargetNamed`) for `/implement`, `handoff` and the link to the
 * code, and its behaviour notes, read and added whichever way they are kept: a page's are
 * comments pinned on it (resolved when done), a component's are kept in its file (deleted when
 * done). A page's plain comments are read and added here too (UP-235): what the designer asked,
 * and where the code departs from the design; a component has none. It sits above the
 * components, the comments and the link, which it reads.
 */

import type { Comment } from "@ultrapaint/contracts/comments";
import type { ComponentFile } from "@ultrapaint/contracts/components";
import {
  BadRequest,
  type Conflict,
  type ForbiddenPath,
  NotFound,
} from "@ultrapaint/contracts/errors";
import {
  componentTarget,
  isComponentTarget,
} from "@ultrapaint/contracts/implementation";
import type { Page } from "@ultrapaint/contracts/pages";
import { findNode, nodeLabel } from "@ultrapaint/design-document/tree";
import { Context, Effect, Layer } from "effect";
import { CommentsService } from "./comments.ts";
import { ComponentService } from "./components.ts";
import { DocumentService } from "./documents.ts";
import type { EditFailure } from "./edit.ts";
import {
  commentNote,
  componentNote,
  componentNotes,
  type Note,
  pageComments,
  pageNotes,
} from "./implementation.ts";
import { designTargetNamed, listedAs, pageMissed } from "./page-names.ts";
import { PagesService } from "./pages.ts";

/** A design a name settled on: a page, maybe one of its nodes, or a component. */
export type DesignTarget =
  | { readonly _tag: "Page"; readonly nodeId?: string; readonly page: Page }
  | { readonly _tag: "Component"; readonly component: ComponentFile };

/**
 * Where a note goes and what it is: `node` a page's node or a component's part, `plain` a plain
 * comment on a page rather than a behaviour note (UP-235).
 */
export interface NoteOptions {
  readonly node?: string;
  readonly plain?: boolean;
}

/** The target the link to the code keys a design by: a page's id, or `component:<Name>`. */
export const targetId = (target: DesignTarget) =>
  target._tag === "Component"
    ? componentTarget(target.component.name)
    : target.page.id;

export class DesignTargets extends Context.Service<
  DesignTargets,
  {
    /**
     * The design a name means, in the canvas given when one is: a miss says which kind it looked
     * for and lists that kind, pages of several canvases say which.
     */
    readonly resolve: (
      name: string,
      canvas?: string
    ) => Effect.Effect<DesignTarget, NotFound | BadRequest>;
    /** A design's open behaviour notes, as an implementation task carries them. */
    readonly notes: (target: DesignTarget) => Effect.Effect<readonly Note[]>;
    /** A page's open plain comments, as an implementation task carries them; none on a component. */
    readonly comments: (target: DesignTarget) => Effect.Effect<readonly Note[]>;
    /**
     * A behaviour note on a design (one undo step): on a page's node (the target's, or `node`),
     * or on a component's part (`node`) or the whole component. A node reference and another `node`
     * are refused rather than one picked. `plain` makes it a plain comment on a page, such as where
     * the code departs from the design (UP-235); a component, which carries notes only, refuses it.
     */
    readonly addNote: (
      target: DesignTarget,
      text: string,
      options?: NoteOptions
    ) => Effect.Effect<
      Note,
      NotFound | BadRequest | Conflict | ForbiddenPath | EditFailure
    >;
  }
>()("ultrapaint/server/DesignTargets") {
  static readonly layer = Layer.effect(
    DesignTargets,
    Effect.gen(function* () {
      const pagesService = yield* PagesService;
      const componentService = yield* ComponentService;
      const comments = yield* CommentsService;
      const documents = yield* DocumentService;

      const resolve = Effect.fn("DesignTargets.resolve")(function* (
        name: string,
        canvas?: string
      ) {
        const { pages } = yield* pagesService.list;
        const components = yield* componentService.components;
        const named = designTargetNamed(pages, components, name, canvas);
        if (named._tag === "Page" || named._tag === "Component") {
          return named satisfies DesignTarget;
        }
        if (named._tag === "Ambiguous") {
          return yield* new BadRequest({
            message: pageMissed(pages, named, name),
          });
        }
        const where = name.trim();
        if (named.kind === "component") {
          const bare = isComponentTarget(where)
            ? ""
            : " (a page is named by its URL or its file)";
          return yield* new NotFound({
            message: `no component is ${where}${bare}; ${listedAs(
              components.map((c) => c.name),
              "components with a file"
            )}`,
          });
        }
        return yield* new NotFound({
          message: pageMissed(pages, named, name, canvas),
        });
      });

      /** A page's comments read one way, those of a comments file that does not read none. */
      const onPage = (
        page: Page,
        of: (page: Page, all: readonly Comment[]) => Note[]
      ) =>
        comments.list(page.canvas).pipe(
          Effect.map(({ comments: all }) => of(page, all)),
          Effect.orElseSucceed((): Note[] => [])
        );

      const notes = (target: DesignTarget) =>
        target._tag === "Component"
          ? Effect.succeed(componentNotes(target.component))
          : onPage(target.page, pageNotes);

      const plainComments = (target: DesignTarget) =>
        target._tag === "Component"
          ? Effect.succeed([])
          : onPage(target.page, pageComments);

      /** A behaviour note in a component's file, on a part or the whole; never a comment. */
      const componentNoted = Effect.fnUntraced(function* (
        name: string,
        text: string,
        options: NoteOptions
      ) {
        if (options.plain) {
          return yield* new BadRequest({
            message: `${name} is a component, and a component takes no comments, behaviour notes only: leave plain out, or write it on a page that places it`,
          });
        }
        const { node } = options;
        const { component } = yield* componentService.change(name, {
          op: "addNote",
          text,
          ...(node !== undefined && { slot: node }),
        });
        // The note added is the file's last.
        const added = component?.notes?.at(-1);
        if (!added) {
          return yield* new NotFound({ message: `${name} took no note` });
        }
        return componentNote(added);
      });

      const addNote = Effect.fn("DesignTargets.addNote")(function* (
        target: DesignTarget,
        text: string,
        options: NoteOptions = {}
      ) {
        if (target._tag === "Component") {
          return yield* componentNoted(target.component.name, text, options);
        }
        const { node } = options;
        const { nodeId, page } = target;
        if (node !== undefined && nodeId !== undefined && node !== nodeId) {
          return yield* new BadRequest({
            message: `the target names the node ${nodeId}, and node says ${node}: say one`,
          });
        }
        const id = nodeId ?? node;
        const { root } = yield* documents.get(page.id);
        const found = id === undefined ? null : findNode(root, id);
        if (id !== undefined && !found) {
          return yield* new NotFound({
            message: `no node ${id} in ${page.file}`,
          });
        }
        return commentNote(
          yield* comments.create({
            canvas: page.canvas,
            element: found ? nodeLabel(found) : null,
            kind: options.plain ? "comment" : "behaviour",
            nodeId: found?.id ?? null,
            page: page.path,
            text,
            x: 0,
            y: 0,
          })
        );
      });

      return DesignTargets.of({
        addNote,
        comments: plainComments,
        notes,
        resolve,
      });
    })
  );
}
