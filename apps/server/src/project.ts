import { DESIGN_NOTES_FILE } from "@ultrapaint/contracts/design-system";
import {
  BadRequest,
  Conflict,
  NotConfigured,
} from "@ultrapaint/contracts/errors";
import type { ProjectInfo } from "@ultrapaint/contracts/project";
import {
  CONFIG_FILE_NAME,
  defaultSettings,
  type PersistInput,
  type PersistResult,
  type SavedOnChange,
  Settings,
  type SettingsValidation,
  type StorageInfo,
} from "@ultrapaint/contracts/settings";
import { applySuggestions } from "@ultrapaint/contracts/setup";
import {
  type CopyState,
  codeStylesheetsOf,
  type DesignsMove,
  type DesignsMoved,
  type DesignsPlace,
  inRepository,
  type ProjectFile,
  repositoryStylesheets,
  withRepositoryStylesheets,
} from "@ultrapaint/contracts/sources";
import {
  Context,
  Effect,
  Exit,
  Fiber,
  FileSystem,
  Layer,
  Path,
  Schema,
  Scope,
  Semaphore,
  Stream,
  SubscriptionRef,
} from "effect";
import { ChildProcessSpawner } from "effect/process";
import { AppLog } from "./app-log.ts";
import { ServerConfig } from "./config.ts";
import { EventBus } from "./events.ts";
import { CodeSide } from "./services/code-side.ts";
import type { CommentsService } from "./services/comments.ts";
import type { ComponentService } from "./services/components.ts";
import { DESIGN_KINDS, DesignFiles } from "./services/design-files.ts";
import type { DesignMd } from "./services/design-md.ts";
import type { DesignSkill } from "./services/design-skill.ts";
import { DesignSystemService } from "./services/design-system.ts";
import type { DesignTargets } from "./services/design-targets.ts";
import {
  type DesignsMovePlan,
  designsPrefix,
  movedFile,
  planDesignsMove,
  type SettingsHome,
} from "./services/designs-move.ts";
import type { DocumentService } from "./services/documents.ts";
import type { EditService } from "./services/edit.ts";
import type { FigmaBaseline } from "./services/figma-baseline.ts";
import type { FigmaImportService } from "./services/figma-import.ts";
import type { FontFaces } from "./services/font-faces.ts";
import { GitService } from "./services/git.ts";
import type { GivenPictures } from "./services/given-pictures.ts";
import { type History, moveHistory } from "./services/history.ts";
import type { ImplementationService } from "./services/implementation.ts";
import type { PageBriefs } from "./services/page-briefs.ts";
import type { PagePngs } from "./services/page-pngs.ts";
import { PageVariants } from "./services/page-variants.ts";
import type { PagesService } from "./services/pages.ts";
import type { PatternService } from "./services/patterns.ts";
import { ProfileService } from "./services/profile.ts";
import { projectFileOf } from "./services/project-file.ts";
import { ProjectImages, projectName } from "./services/project-images.ts";
import { ProjectPaths } from "./services/project-paths.ts";
import type { Screenshots } from "./services/screenshots.ts";
import { SettingsService } from "./services/settings.ts";
import { SetupService } from "./services/setup.ts";
import type { SkillsService } from "./services/skills.ts";
import { SnapshotStore } from "./services/snapshot-store.ts";
import { Storage } from "./services/storage.ts";
import type { ProjectStyleSystem } from "./services/style-system.ts";
import type { Thumbnails } from "./services/thumbnails.ts";
import type { VariationRounds } from "./services/variation-rounds.ts";
import type { VariationsService } from "./services/variations.ts";
import type { WorkingTree } from "./services/working-tree.ts";
import { newProjectId } from "./services/your-layer.ts";

/** Everything that exists once a target repository is configured. */
export type ProjectServices =
  | CodeSide
  | CommentsService
  | ComponentService
  | DesignFiles
  | DesignMd
  | DesignSystemService
  | DesignTargets
  | DocumentService
  | EditService
  | FigmaBaseline
  | FigmaImportService
  | FontFaces
  | GitService
  | GivenPictures
  | History
  | ImplementationService
  | PageBriefs
  | PagePngs
  | ProjectImages
  | ProjectStyleSystem
  | ProjectPaths
  | PagesService
  | PatternService
  | SkillsService
  | Thumbnails
  | PageVariants
  | VariationRounds
  | VariationsService
  | WorkingTree;

/** What the services of an open project are built on: the server's own services. */
export type ProjectRequirements =
  | AppLog
  | ChildProcessSpawner.ChildProcessSpawner
  | DesignSkill
  | EventBus
  | FileSystem.FileSystem
  | Path.Path
  | ProfileService
  | Screenshots
  | ServerConfig
  | SnapshotStore
  | Storage;

/** The services of the project the settings describe, as `composition.ts` builds them. */
type ProjectLayer = (
  settings: Settings
) => Layer.Layer<ProjectServices, never, ProjectRequirements>;

interface Opened {
  readonly scope: Scope.Closeable;
  readonly services: Context.Context<ProjectServices>;
  /** The settings it was opened with: the settings in force. */
  readonly settings: Settings;
}

const notConfigured = () =>
  new NotConfigured({ message: "no target repository configured" });

const equivalentSettings = Schema.toEquivalence(Settings);

/** A field left out of settings is the same as one set to nothing, as on the wire. */
const withoutUnset = (settings: Settings) =>
  Object.fromEntries(
    Object.entries(settings).filter(([, value]) => value !== undefined)
  ) as Settings;

/**
 * What the project runs on: every setting but its name and icon, which only say how it is shown
 * (ADR 0005), so a project renamed keeps running, its agents and undo history with it. Its id
 * and its references are left out too (ADR 0028): the id is given once, on the first save, and
 * a chat reads the references when it starts, so turning one on or off restarts nothing.
 */
const runsOn = ({
  icon: _icon,
  id: _id,
  name: _name,
  references: _references,
  ...rest
}: Settings): Settings => withoutUnset({ ...rest, references: [] });

/**
 * Whether two settings run the same project: equal field by field, whatever their keys' order,
 * their name and icon aside.
 */
const sameSettings = (a: Settings, b: Settings) =>
  equivalentSettings(runsOn(a), runsOn(b));

/** What settings make of the stylesheets the same repository's code was read from. */
const stylesheetsNamed = (
  before: Settings,
  now: Settings
): "same" | "more" | "others" => {
  if (before.repoPath !== now.repoPath) {
    return "same";
  }
  const had = codeStylesheetsOf(before);
  const has = codeStylesheetsOf(now);
  if (had.join("\n") === has.join("\n")) {
    return "same";
  }
  return had.length > 0 && had.every((file) => has.includes(file))
    ? "more"
    : "others";
};

/**
 * The project open now, for whatever works against it: its services, and its scope for work that
 * must end when the project does. Two adapters: the one `ProjectManager` opens with the settings in
 * force, and the threads' tests' fixture, which opens only what threads use.
 */
export class OpenProject extends Context.Service<
  OpenProject,
  {
    /** Scope of the open project, for work that must end when the project does. */
    readonly scope: Effect.Effect<Scope.Scope, NotConfigured>;
    /**
     * One service of the open project, for a caller that asks it many things:
     * `const pages = project.service(PagesService)`, then `pages((p) => p.list)`.
     */
    readonly service: <I extends ProjectServices, S>(
      key: Context.Key<I, S>
    ) => <A, E>(
      f: (service: S) => Effect.Effect<A, E>
    ) => Effect.Effect<A, E | NotConfigured>;
    /** Runs an effect against the open project. */
    readonly use: <A, E>(
      effect: Effect.Effect<A, E, ProjectServices>
    ) => Effect.Effect<A, E | NotConfigured>;
  }
>()("ultrapaint/server/OpenProject") {}

/** What the setup changes of the detected settings, each repository-relative. */
export interface SetupChange {
  readonly designsDir?: string | undefined;
  readonly stylesheet?: string | undefined;
}

/** Where a setup was saved, and why it was not when `problems` says so. */
export interface SetupSaved {
  readonly configPath?: string;
  /** The instruction files the paragraph for other agents was added to; absent when to none. */
  readonly instructions?: readonly string[];
  readonly problems: readonly string[];
}

/**
 * Owns the one open project and the settings in force. The project is a layer built into its
 * own scope: the file watcher and every agent session live there, so changing the settings or
 * shutting down closes all of them together.
 *
 * Whatever puts settings in force (a save, a configuration file saved or renamed, detection at
 * start, someone else's change to the file) comes through here, and one rule decides what
 * happens: the project is opened when none is, opened again when it runs other settings, and
 * left as it is when it runs these, its undo history with it. The editor is told of the
 * project's info whenever what it is made of changes: the settings and where they are kept, git,
 * the user's profile.
 */
export class ProjectManager extends Context.Service<
  ProjectManager,
  {
    /**
     * Opens the repository the server started in with the settings detection proposes, unless
     * someone set settings in the meantime: theirs win.
     */
    readonly adoptDetected: (repo: string) => Effect.Effect<void>;
    /**
     * Puts these settings in force: opens the project they describe, or opens it again when it
     * runs other settings, or leaves it be. `why` is what the log says of an opening.
     */
    readonly apply: (settings: Settings, why: string) => Effect.Effect<void>;
    /**
     * The person changed something (a prompt sent to an agent): an unsaved session that saves on
     * change writes its settings into its folder, once (ADR 0007). A design file written through
     * the editor or by an agent's tool does the same on its own.
     */
    readonly changed: Effect.Effect<void>;
    readonly close: Effect.Effect<void>;
    readonly info: Effect.Effect<ProjectInfo>;
    /**
     * Move… for the designs (ADR 0028): the designs, their history and the settings file go to
     * the place, and the project opens there. The old designs folder is kept until the person
     * removes it; the old settings file is removed, so that the old place opens no second copy of
     * the project.
     */
    readonly moveDesigns: (
      place: DesignsPlace
    ) => Effect.Effect<DesignsMoved, BadRequest | Conflict>;
    /** What a move of the designs to the place would do, and why it cannot when it cannot. */
    readonly planMove: (
      place: DesignsPlace
    ) => Effect.Effect<DesignsMove, BadRequest>;
    /** Saves an unsaved session to a configuration file, and puts its settings in force. */
    readonly persist: (
      input: PersistInput
    ) => Effect.Effect<PersistResult, BadRequest | Conflict>;
    /**
     * The project's settings file, and who gets the project from it (ADR 0028): where it is, or
     * where the first change writes it; null in a run that never saves.
     */
    readonly projectFile: Effect.Effect<ProjectFile | null>;
    /** Makes a git or S3 reference's copy again, and tells the editor its new state (ADR 0028). */
    readonly refreshReference: (
      name: string
    ) => Effect.Effect<CopyState, BadRequest>;
    /** Renames a configuration file still under its old name; returns the new path. */
    readonly renameConfig: Effect.Effect<string, BadRequest | Conflict>;
    /**
     * Saves the setup of a folder opened for the first time (ADR 0007): the settings in force
     * with the designs directory and the stylesheet changed when given (a stylesheet `""` is
     * none), the designs directory made, and the settings written where they are kept, or to an
     * `ultrapaint.config.json` beside the code when they were detected and kept nowhere. Answers
     * with where they went and what is wrong with them.
     */
    readonly saveSetup: (change: SetupChange) => Effect.Effect<SetupSaved>;
    /** Validates and, when valid, saves the settings and puts them in force. */
    readonly set: (settings: Settings) => Effect.Effect<SettingsValidation>;
    /**
     * Saves the settings in force with these of them changed, as `set` does. They are read once a
     * save under way is done, so what it changed is kept.
     */
    readonly update: (
      changes: Partial<Settings>
    ) => Effect.Effect<SettingsValidation>;
  }
>()("ultrapaint/server/ProjectManager") {
  /** The settings in force and the project they open: `ProjectManager` and `OpenProject`. */
  static readonly layer = (projectLayer: ProjectLayer) =>
    Layer.effectContext(
      Effect.gen(function* () {
        const requirements = yield* Effect.context<ProjectRequirements>();
        const path = yield* Path.Path;
        const fs = yield* FileSystem.FileSystem;
        const events = yield* EventBus;
        const log = yield* AppLog;
        const storage = yield* Storage;
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        const settingsService = yield* SettingsService;
        const setup = yield* SetupService;
        const profile = yield* ProfileService;
        const config = yield* ServerConfig;
        const { userDir } = config;
        const managerScope = yield* Effect.scope;
        // open and close never interleave.
        const lifecycle = yield* Semaphore.make(1);
        // What is in force is decided by one caller at a time: a save made while detection
        // reads the repository lands before or after the detected settings, never between.
        const inForce = yield* Semaphore.make(1);
        const publishing = yield* Semaphore.make(1);
        let current: Opened | null = null;
        /**
         * How many openings are under way. Whatever asks for the open project while there is none
         * waits for them (`OpenProject`): a server started for an agent outside the editor is
         * asked before it has opened its project (ADR 0003), and the answer is the project, not
         * that none is open.
         */
        const opening = yield* SubscriptionRef.make(0);
        const counted = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          Effect.acquireUseRelease(
            SubscriptionRef.update(opening, (n) => n + 1),
            () => effect,
            () => SubscriptionRef.update(opening, (n) => n - 1)
          );
        const settled = SubscriptionRef.changes(opening).pipe(
          Stream.filter((n) => n === 0),
          Stream.runHead,
          Effect.asVoid
        );
        const scopeNow = Effect.suspend(() =>
          current ? Effect.succeed(current.scope) : Effect.fail(notConfigured())
        );
        /** The open project's services, once any opening under way has ended. */
        const useOnceOpened = <A, E>(
          effect: Effect.Effect<A, E, ProjectServices>
        ): Effect.Effect<A, E | NotConfigured> =>
          Effect.suspend(() =>
            current ? use(effect) : Effect.andThen(settled, use(effect))
          );
        // The info the editor was last told, to tell it only of a change.
        let published: string | null = null;

        const use = <A, E>(
          effect: Effect.Effect<A, E, ProjectServices>
        ): Effect.Effect<A, E | NotConfigured> =>
          Effect.suspend(
            (): Effect.Effect<A, E | NotConfigured> =>
              current
                ? Effect.provideContext(effect, current.services)
                : Effect.fail(notConfigured())
          );

        /**
         * What the open project is, read from its services: none when none is open. Its name and
         * icon are the saved settings' (`saved`), which a rename puts in force without opening the
         * project again.
         */
        const projectFacts = Effect.fnUntraced(function* (
          saved: Settings | null
        ) {
          const paths = yield* ProjectPaths;
          const images = yield* ProjectImages;
          const shownWith = saved ?? paths.settings;
          const name = projectName(shownWith, paths.root);
          const git = yield* GitService;
          const gitRepository = yield* git.repository;
          return {
            // A detached HEAD or a broken git must not hide the rest of the project.
            branch: gitRepository
              ? yield* Effect.orElseSucceed(git.branch, () => "")
              : "",
            configured: true,
            designsDir: paths.settings.designsDir,
            gitRepository,
            gitUser: yield* git.user,
            icon: yield* images.shown(shownWith, name),
            name,
            repoPath: paths.root,
            setup: (yield* settingsService.detected)
              ? ("detected" as const)
              : ("saved" as const),
          };
        });

        /**
         * The project's info. `waiting`, once any opening under way has ended: for whoever asks
         * (`project.info`), the answer is the project being opened, not that none is, so the
         * editor's splash waits for it (ADR 0005). Not waiting, as it is now: for what the server
         * tells on its own, which an opening may itself be waiting on.
         */
        const infoWith = (waiting: boolean): Effect.Effect<ProjectInfo> =>
          Effect.gen(function* () {
            // First: waited for, the rest is read as the opening left it (its settings in force).
            // An opening under way is waited for even while a project is open (the one it
            // replaces): the answer is the project being opened (ADR 0005).
            const read = Effect.flatMap(settingsService.get, (saved) =>
              use(projectFacts(saved))
            );
            const facts = yield* (
              waiting ? Effect.andThen(settled, read) : read
            ).pipe(Effect.orElseSucceed(() => ({ configured: false })));
            const { displayName } = yield* profile.get;
            const settings = yield* settingsService.get;
            // Asked each time: a session saved meanwhile has its state beside its configuration.
            const target = yield* storage.target;
            return {
              ...facts,
              ...(displayName === undefined ? {} : { displayName }),
              folders: {
                ...(target.mode === "file" ? { project: target.stateDir } : {}),
                user: userDir,
              },
              machine: config.machine.name,
              ...(settings === null ? {} : { settings }),
              storage: yield* storage.info,
            };
          });
        const info = infoWith(true);
        const infoNow = infoWith(false);

        /** Tells the editor the project's info, when it is not what it was last told. */
        const publishInfo = publishing.withPermits(1)(
          Effect.gen(function* () {
            const value = yield* infoNow;
            const text = JSON.stringify(value);
            if (text === published) {
              return;
            }
            published = text;
            yield* events.publish("project", value);
          })
        );

        const closeCurrent = Effect.suspend(() => {
          const open = current;
          current = null;
          return open ? Scope.close(open.scope, Exit.void) : Effect.void;
        });

        const open = (settings: Settings) =>
          lifecycle
            .withPermits(1)(
              Effect.gen(function* () {
                yield* closeCurrent;
                const scope = yield* Scope.fork(managerScope);
                const services = yield* Layer.buildWithScope(
                  projectLayer(settings),
                  scope
                ).pipe(
                  Effect.provideContext(requirements),
                  Effect.onError(() => Scope.close(scope, Exit.void))
                );
                current = { scope, services, settings };
                yield* Effect.suspend(() => saveOnFirstChange(services, scope));
              })
            )
            .pipe(
              // A repository that moved or vanished leaves the server running and unconfigured,
              // and the editor is told so.
              Effect.catchCause((cause) =>
                Effect.andThen(
                  log.log(
                    "server",
                    "error",
                    `could not open ${settings.repoPath}: ${String(cause)}`
                  ),
                  publishInfo
                )
              ),
              // The old project is already closed by the time the new one is built; a caller that
              // goes away in between must not leave the server with neither.
              (effect) =>
                Effect.flatMap(Effect.forkIn(effect, managerScope), Fiber.join),
              counted,
              Effect.withSpan("ProjectManager.open")
            );

        /**
         * The open project's design system meeting the code its settings just named (ADR 0013):
         * what the two share is agreed, and what a new application's code started with is kept,
         * so a value either changes from here is that side's change. Where the stylesheets it had
         * stay (`more`), so does what was kept of them.
         */
        const meetCode = (named: "more" | "others") =>
          use(
            Effect.gen(function* () {
              const { designSystem } = yield* (yield* DesignSystemService)
                .refresh;
              if (designSystem) {
                yield* (yield* CodeSide).settle(
                  designSystem,
                  named === "more" ? designSystem : null
                );
              }
            })
          ).pipe(
            // The project could not be opened: there is nothing to agree on.
            Effect.catchTag("NotConfigured", () => Effect.void)
          );

        /** The one rule: open when nothing runs these settings, else only say what changed. */
        const putInForce = Effect.fnUntraced(function* (
          settings: Settings,
          why: string
        ) {
          if (current && sameSettings(current.settings, settings)) {
            // Opened, the project looked for its images; left open, it looks again, so a favicon
            // added since is the default icon once the settings are saved (nothing watches the
            // code's folders).
            yield* use(Effect.flatMap(ProjectImages, (i) => i.refresh)).pipe(
              // Closed meanwhile: there is no project to look in.
              Effect.catchTag("NotConfigured", () => Effect.void)
            );
          } else {
            yield* log.log(
              "server",
              "info",
              `opening ${settings.repoPath}: ${why}`
            );
            const named = current
              ? stylesheetsNamed(current.settings, settings)
              : "same";
            yield* open(settings);
            if (named !== "same") {
              yield* meetCode(named);
            }
          }
          // The settings, where they are kept, or whose they are may have changed.
          yield* publishInfo;
        });

        const apply = (settings: Settings, why: string) =>
          inForce
            .withPermits(1)(putInForce(settings, why))
            .pipe(counted, Effect.withSpan("ProjectManager.apply"));

        /**
         * The designs directory of the settings in force, which a folder opens without (ADR 0007),
         * made as settings that keep it are saved: saving them is a first change. A directory the
         * person names anew is theirs to make, and the validation says when it is not there.
         */
        const makeDesignsKept = Effect.fnUntraced(function* (next: Settings) {
          const now = yield* settingsService.get;
          if (
            now === null ||
            path.resolve(now.repoPath) !== path.resolve(next.repoPath) ||
            now.designsDir !== next.designsDir
          ) {
            return;
          }
          yield* fs
            .makeDirectory(path.resolve(next.repoPath, next.designsDir), {
              recursive: true,
            })
            .pipe(
              // One that cannot be made is what the validation that follows tells the person.
              Effect.ignore({ log: true })
            );
        });

        /** Saves the settings and opens the project with them; `inForce` is the caller's. */
        const setHeld = Effect.fnUntraced(function* (settings: Settings) {
          yield* makeDesignsKept(settings);
          const validation = yield* settingsService.set(settings);
          const saved = yield* settingsService.get;
          if (validation.ok && saved) {
            yield* putInForce(saved, "settings saved");
          }
          return validation;
        });

        const set = Effect.fn("ProjectManager.set")((settings: Settings) =>
          inForce.withPermits(1)(setHeld(settings))
        );

        const update = Effect.fn("ProjectManager.update")(
          (changes: Partial<Settings>) =>
            inForce.withPermits(1)(
              Effect.flatMap(settingsService.get, (saved) => {
                // A project opened with settings kept nowhere has those.
                const now = saved ?? current?.settings;
                return now === undefined
                  ? Effect.succeed({
                      ok: false,
                      problems: ["no project is open"],
                    })
                  : setHeld({ ...now, ...changes });
              })
            )
        );

        const persist = Effect.fn("ProjectManager.persist")(function* (
          input: PersistInput
        ) {
          return yield* inForce.withPermits(1)(
            Effect.gen(function* () {
              yield* makeDesignsKept(input.settings);
              const result = yield* settingsService.persist(input);
              const saved = yield* settingsService.get;
              if (result.validation.ok && saved) {
                yield* putInForce(saved, "settings saved to a file");
              }
              return result;
            })
          );
        });

        /** Settings saved where they are kept, or to a new configuration file beside the code. */
        const saveSettings = Effect.fnUntraced(function* (next: Settings) {
          const target = yield* storage.target;
          if (target.mode !== "ephemeral") {
            const validation = yield* set(next);
            return {
              ...(target.mode === "file" && { configPath: target.configPath }),
              problems: validation.problems,
            };
          }
          return yield* persist({
            configPath: path.join(next.repoPath, CONFIG_FILE_NAME),
            settings: next,
          }).pipe(
            Effect.map((result) => ({
              ...(result.configPath !== undefined && {
                configPath: result.configPath,
              }),
              problems: result.validation.problems,
            })),
            Effect.catch((error) =>
              Effect.succeed({ problems: [error.message] })
            )
          );
        });

        // Whether the first change has been taken: it saves once, or says once why it couldn't.
        let firstChangeTaken = false;

        /**
         * The person changed something: an unsaved session that saves on change writes its
         * settings to `ultrapaint.config.json` in its folder, once (ADR 0007), and the editor is
         * told where, or why not. Nothing waits on it and nothing fails with it.
         */
        const changed: Effect.Effect<void> = Effect.gen(function* () {
          const target = yield* storage.target;
          if (!(target.mode === "ephemeral" && target.saveOnChange)) {
            return;
          }
          if (firstChangeTaken || !(yield* settingsService.get)) {
            return;
          }
          firstChangeTaken = true;
          // Read under the lock a settings change takes, so the file gets the latest settings,
          // never ones a change made meanwhile replaced.
          const saved: SavedOnChange = yield* inForce
            .withPermits(1)(
              Effect.gen(function* () {
                const now = yield* settingsService.get;
                if (!now) {
                  return { problems: [] };
                }
                yield* makeDesignsKept(now);
                const result = yield* settingsService.persist({
                  configPath: path.join(now.repoPath, CONFIG_FILE_NAME),
                  settings: now,
                });
                const inForceNow = yield* settingsService.get;
                if (result.validation.ok && inForceNow) {
                  yield* putInForce(inForceNow, "settings saved to a file");
                }
                return {
                  ...(result.configPath !== undefined && {
                    configPath: result.configPath,
                  }),
                  problems: result.validation.problems,
                };
              })
            )
            .pipe(
              // A folder that refuses the file: the change stands, unsaved, and the editor says why.
              Effect.catch((error) =>
                Effect.succeed({ problems: [error.message] })
              )
            );
          yield* log.log(
            "server",
            saved.problems.length === 0 ? "info" : "warn",
            saved.configPath === undefined
              ? `the settings could not be saved: ${saved.problems.join(" ")}`
              : `saved the settings to ${saved.configPath} on the first change`
          );
          yield* events.publish("settings.savedOnChange", saved);
          // Saved, its page variants are folded into variations at last (ADR 0021).
          const opened = current;
          if (saved.configPath !== undefined && opened) {
            yield* Context.get(opened.services, PageVariants).fold;
          }
        }).pipe(Effect.withSpan("ProjectManager.changed"));

        /**
         * Saves an unsaved session on the first design file the person or their agent writes in
         * the project just opened (`changed`). What only the watcher sees (a checkout, a file
         * written by hand, an agent's shell, whose prompt saved already) is not theirs to count.
         */
        const saveOnFirstChange = Effect.fnUntraced(function* (
          services: Context.Context<ProjectServices>,
          scope: Scope.Scope
        ) {
          const target = yield* storage.target;
          if (!(target.mode === "ephemeral" && target.saveOnChange)) {
            return;
          }
          yield* Context.get(services, DesignFiles)
            .changes(DESIGN_KINDS)
            .pipe(
              Stream.filter((change) => change.by._tag !== "Unknown"),
              Stream.runHead,
              // Saving puts the settings in force, which is the manager's to do, not the project's.
              Effect.andThen(Effect.forkIn(changed, managerScope)),
              Effect.forkIn(scope, { startImmediately: true })
            );
        });

        const saveSetup = Effect.fn("ProjectManager.saveSetup")(function* (
          change: SetupChange
        ) {
          const settings = yield* settingsService.get;
          if (!settings) {
            return { problems: ["no folder is open to set up"] };
          }
          const designsDir = change.designsDir?.trim() || settings.designsDir;
          const stylesheet =
            change.stylesheet?.trim() ??
            repositoryStylesheets(settings.code)[0] ??
            "";
          // The setup names the stylesheet of the repository's code source (ADR 0028).
          const code = withRepositoryStylesheets(
            settings.code,
            stylesheet ? [stylesheet] : []
          );
          const next: Settings = { ...settings, code, designsDir };
          const made = yield* setup
            .createDesigns({ designsDir, repoPath: settings.repoPath })
            .pipe(
              Effect.as([] as readonly string[]),
              Effect.catch((error) => Effect.succeed([error.message]))
            );
          if (made.length > 0) {
            return { problems: made };
          }
          const saved: SetupSaved = yield* saveSettings(next);
          let instructions: readonly string[] = [];
          if (saved.problems.length === 0) {
            // How its designs are built, for agents outside the editor (ADR 0017). The folder
            // was there a moment ago; without it there is nothing to write in.
            instructions = yield* setup
              .writeProcedure({
                configPath: saved.configPath,
                designsDir,
                repoPath: settings.repoPath,
              })
              .pipe(
                Effect.map(({ written }) => written),
                Effect.orElseSucceed((): readonly string[] => [])
              );
          }
          // The directory detection made, left empty, goes once the setup chose another and
          // the project opened there; one that cannot be removed is only left behind.
          if (
            saved.problems.length === 0 &&
            designsDir !== settings.designsDir
          ) {
            const before = path.join(settings.repoPath, settings.designsDir);
            yield* fs.readDirectory(before).pipe(
              Effect.flatMap((entries) =>
                entries.length === 0
                  ? fs.remove(before, { recursive: true })
                  : Effect.void
              ),
              Effect.ignore
            );
          }
          return {
            ...saved,
            ...(instructions.length > 0 && { instructions }),
          };
        });

        const renameConfig = inForce
          .withPermits(1)(Effect.tap(settingsService.renameConfig, publishInfo))
          .pipe(Effect.withSpan("ProjectManager.renameConfig"));

        const projectFile = Effect.gen(function* () {
          const storageInfo = yield* storage.info;
          if (storageInfo.configPath !== undefined) {
            // A home of its own (`--home`) is this computer's alone.
            return storageInfo.mode === "managed"
              ? ({ path: storageInfo.configPath, state: "local" } as const)
              : yield* projectFileOf(path, storageInfo.configPath);
          }
          const folder =
            (yield* settingsService.get)?.repoPath ??
            storageInfo.defaultRepoPath;
          return storageInfo.saveOnChange === true && folder !== undefined
            ? ({
                path: path.join(folder, CONFIG_FILE_NAME),
                state: "unsaved",
              } as const)
            : null;
        }).pipe(
          Effect.provideService(
            ChildProcessSpawner.ChildProcessSpawner,
            spawner
          ),
          Effect.withSpan("ProjectManager.projectFile")
        );

        const store = yield* SnapshotStore;

        /** Where the settings are kept, as a move of the designs takes them. */
        const settingsHomeOf = (storageInfo: StorageInfo): SettingsHome => {
          if (storageInfo.mode === "managed" && storageInfo.configPath) {
            return { kind: "home", path: storageInfo.configPath };
          }
          return storageInfo.mode === "ephemeral" &&
            storageInfo.saveOnChange !== true
            ? { kind: "memory" }
            : { kind: "file", path: storageInfo.configPath };
        };

        /** The move of the designs to a place, planned against the settings in force. */
        const planned = Effect.fnUntraced(function* (place: DesignsPlace) {
          const settings = yield* settingsService.get;
          if (settings === null) {
            return yield* new BadRequest({
              message: "No project is open, so there are no designs to move.",
            });
          }
          const storageInfo = yield* storage.info;
          const plan = yield* planDesignsMove({
            fs,
            home: settingsHomeOf(storageInfo),
            newId: newProjectId,
            path,
            place,
            settings,
            userDir,
          }).pipe(
            Effect.provideService(
              ChildProcessSpawner.ChildProcessSpawner,
              spawner
            )
          );
          return { plan, settings, storageInfo };
        });

        const planMove = Effect.fn("ProjectManager.planMove")(function* (
          place: DesignsPlace
        ) {
          const { plan } = yield* planned(place);
          return {
            configPath: plan.configPath,
            designs: plan.designs,
            designsPath: plan.designsPath,
            dropsCode: plan.dropsCode,
            from: plan.from,
            ...(plan.problem === undefined ? {} : { problem: plan.problem }),
            ...(plan.repository === undefined
              ? {}
              : { repository: plan.repository }),
          } satisfies DesignsMove;
        });

        /**
         * The designs and the notes beside them copied to their new place, with nothing open on
         * them meanwhile: the project is closed first, and opened again by the caller.
         */
        const copyDesigns = Effect.fnUntraced(function* (
          settings: Settings,
          plan: DesignsMovePlan
        ) {
          yield* fs.makeDirectory(path.dirname(plan.designsPath), {
            recursive: true,
          });
          yield* fs.copy(plan.from, plan.designsPath);
          const notes = path.join(settings.repoPath, DESIGN_NOTES_FILE);
          const notesThere = path.join(plan.repoPath, DESIGN_NOTES_FILE);
          if (
            notes !== notesThere &&
            (yield* fs.exists(notes)) &&
            !(yield* fs.exists(notesThere))
          ) {
            yield* fs.copyFile(notes, notesThere);
          }
        });

        /** A folder by its real path; one that cannot be resolved, as it is named. */
        const realFolder = (folder: string) =>
          fs
            .realPath(folder)
            .pipe(Effect.orElseSucceed(() => path.resolve(folder)));

        /** The history keeps each file by its path from the root: it follows the designs. */
        const followHistory = Effect.fnUntraced(function* (
          before: Settings,
          after: Settings
        ) {
          yield* moveHistory({
            fromRepo: yield* realFolder(before.repoPath),
            rename: movedFile(
              designsPrefix(path, before),
              designsPrefix(path, after)
            ),
            toRepo: yield* realFolder(after.repoPath),
          }).pipe(Effect.provideService(SnapshotStore, store));
        });

        /**
         * The settings file the designs left is removed, so the old place opens no second copy of
         * the project; answers the folder the project was in.
         */
        const leaveOldPlace = Effect.fnUntraced(function* (
          storageInfo: StorageInfo,
          settings: Settings,
          configPath: string
        ) {
          const before =
            storageInfo.mode === "file" ? storageInfo.configPath : undefined;
          if (before === undefined) {
            return path.resolve(settings.repoPath);
          }
          if (before !== configPath) {
            yield* fs.remove(before).pipe(
              // Left behind, it opens the old place as a second copy: said in the log.
              Effect.ignore({ log: true })
            );
          }
          return path.dirname(before);
        });

        const moveDesigns = Effect.fn("ProjectManager.moveDesigns")(function* (
          place: DesignsPlace
        ) {
          return yield* inForce.withPermits(1)(
            Effect.gen(function* () {
              const { plan, settings, storageInfo } = yield* planned(place);
              if (plan.problem !== undefined) {
                return yield* new Conflict({ message: plan.problem });
              }
              const next: Settings = {
                ...settings,
                // Only the repository's code sources leave with it: the others are named by
                // their remote or folder, wherever the project is.
                code: plan.dropsCode
                  ? settings.code.filter((source) => !inRepository(source))
                  : settings.code,
                designsDir: plan.designsDir,
                id: plan.id,
                repoPath: plan.repoPath,
              };
              const failed =
                (what: string) => (error: { readonly message: string }) =>
                  new Conflict({ message: `${what}: ${error.message}` });
              const reopen = putInForce(settings, "the designs did not move");
              // A copy of a move that failed is not the person's: it goes, and a copy that
              // cannot be removed is said in the log.
              const discardCopy = fs
                .remove(plan.designsPath, { recursive: true })
                .pipe(Effect.ignore({ log: true }));
              yield* lifecycle.withPermits(1)(closeCurrent);
              yield* copyDesigns(settings, plan).pipe(
                Effect.mapError(
                  failed(`Couldn’t copy the designs to ${plan.designsPath}`)
                ),
                Effect.tapError(() => Effect.andThen(discardCopy, reopen))
              );
              const validation = yield* settingsService
                .followDesigns(plan.configPath, next)
                .pipe(
                  Effect.tapError(() => Effect.andThen(discardCopy, reopen))
                );
              if (!validation.ok) {
                yield* discardCopy;
                yield* reopen;
                return yield* new Conflict({
                  message: validation.problems.join(" "),
                });
              }
              yield* followHistory(settings, next);
              const now = (yield* settingsService.get) ?? next;
              yield* putInForce(now, "the designs moved");
              const previousFolder = yield* leaveOldPlace(
                storageInfo,
                settings,
                plan.configPath
              );
              yield* log.log(
                "server",
                "info",
                `designs moved from ${plan.from} to ${plan.designsPath}`
              );
              return {
                configPath: plan.configPath,
                designsPath: plan.designsPath,
                folder: plan.repoPath,
                previousFolder,
              } satisfies DesignsMoved;
            })
          );
        });

        /** The home directory and the filesystem's root, which are never a project. */
        const notAProject = Effect.fnUntraced(function* (repo: string) {
          const folder = yield* realFolder(repo);
          return (
            folder === path.parse(folder).root ||
            folder === (yield* realFolder(config.machine.home))
          );
        });

        const adoptDetected = Effect.fn("ProjectManager.adoptDetected")(
          function* (repo: string) {
            // A command run in the home directory or at the root was run in the wrong place:
            // nothing is written there, and the editor asks for a folder (ADR 0007).
            if (yield* notAProject(repo)) {
              return yield* log.log(
                "server",
                "info",
                `${repo} is not opened as a project: choose a folder`
              );
            }
            const found = yield* setup.detect(repo).pipe(
              // A repository that cannot be read is left for the setup to ask about.
              Effect.catchTag("BadRequest", (error) =>
                Effect.as(
                  log.log(
                    "server",
                    "warn",
                    `could not detect ${repo}: ${error.message}`
                  ),
                  null
                )
              )
            );
            if (!found) {
              return;
            }
            // A folder opened for the first time, with an app in it or not, may have nowhere for
            // its designs yet: it opens all the same, and its first change makes the directory
            // (ADR 0007), so a folder only looked at is left as it was.
            const candidate = applySuggestions(defaultSettings(repo), found);
            yield* inForce.withPermits(1)(
              Effect.gen(function* () {
                // Settings someone set while the repository was read are in force already.
                if (yield* settingsService.get) {
                  return;
                }
                const validation = yield* settingsService.adopt(candidate);
                const adopted = yield* settingsService.get;
                if (!(validation.ok && adopted)) {
                  return yield* log.log(
                    "server",
                    "info",
                    `${repo} needs setting up: ${validation.problems.join(" ")}`
                  );
                }
                yield* log.log(
                  "server",
                  "info",
                  `opened ${repo} with detected settings`
                );
                yield* putInForce(adopted, "detected settings");
              })
            );
          },
          // A detection that opens the project is an opening too.
          counted
        );

        // The configuration file changed under us (an editor, a branch switch), or one appeared
        // for an unsaved session: follow it. The user's profile is part of the info. Started at
        // once, each has subscribed by the time the layer is built.
        yield* settingsService.changes.pipe(
          Stream.runForEach((next) =>
            apply(next, "the configuration file changed")
          ),
          Effect.forkIn(managerScope, { startImmediately: true })
        );
        yield* profile.changes.pipe(
          Stream.runForEach(() => publishInfo),
          Effect.forkIn(managerScope, { startImmediately: true })
        );
        // A copy refreshed, on Refresh or before a chat: its row says so.
        yield* settingsService.copiesTold.pipe(
          Stream.runForEach(() => publishInfo),
          Effect.forkIn(managerScope, { startImmediately: true })
        );

        return Context.make(
          ProjectManager,
          ProjectManager.of({
            adoptDetected,
            apply,
            changed,
            close: lifecycle.withPermits(1)(closeCurrent),
            info,
            moveDesigns,
            persist,
            planMove,
            projectFile,
            refreshReference: settingsService.refreshReference,
            renameConfig,
            saveSetup,
            set,
            update,
          })
        ).pipe(
          Context.add(
            OpenProject,
            OpenProject.of({
              scope: Effect.suspend(() =>
                current ? scopeNow : Effect.andThen(settled, scopeNow)
              ),
              service: (key) => (f) => useOnceOpened(Effect.flatMap(key, f)),
              use: useOnceOpened,
            })
          )
        );
      })
    );
}
