/**
 * How the main process answers each capability of the shell bridge the page calls
 * (`@ultrapaint/contracts/shell-bridge`): one Effect per capability, over the app's services,
 * given its input already decoded and giving its output to be encoded (`bridge-server.ts`). Nothing
 * of Electron: the dialogs go through `Shell`, so the handlers run in tests on `fakeShell` and the
 * services' test layers.
 */
import { BUILT_IN_AGENTS } from "@ultrapaint/acp/built-in";
import type { SplashStroke } from "@ultrapaint/contracts/opening";
import { CONFIG_FILE_NAMES } from "@ultrapaint/contracts/settings";
import type {
  FirstPrompt,
  FolderKind,
  FolderMove,
  ProjectPlace,
} from "@ultrapaint/contracts/shell-bridge";
import {
  type BuiltInAgentId,
  ChatPreferencesFile,
} from "@ultrapaint/contracts/threads";
import { Effect, FileSystem, Option, Path, Schema } from "effect";
import { AgentSettings } from "./agent-settings.ts";
import { Agents } from "./agents.ts";
import type { BridgeHandlers } from "./bridge-server.ts";
import { Caller } from "./caller.ts";
import { CommandLine } from "./command-line.ts";
import {
  PathNotShown,
  type StoreError,
  type UnknownProject,
} from "./errors.ts";
import { Folders } from "./folders.ts";
import { NewDesigns } from "./new-design.ts";
import { Notices } from "./notices.ts";
import { OpenProjects } from "./open-projects.ts";
import {
  type NewPlace,
  ProjectStore,
  placeOf,
  projectDetail,
  remoteInputOf,
} from "./projects.ts";
import { Shell } from "./shell.ts";
import { readSshHosts } from "./ssh-hosts.ts";
import { Updater } from "./updater.ts";

/** What the handlers need besides the app's services. */
interface HandlerOptions {
  /**
   * Has the tab strip cover the window, or go back to its strip (`projects.coverWindow`): the
   * window's own business, so the main process gives it. Nothing without.
   */
  readonly coverWindow?: (cover: boolean) => Effect.Effect<void>;
  /** The user's home directory, which `~` in the SSH configuration names. */
  readonly home: string;
  /**
   * Restarts the app into its update (ADR 0006): the window's own business, as a quit is, so
   * the main process gives it. Nothing without.
   */
  readonly installUpdate?: Effect.Effect<void>;
  /**
   * Keeps the strokes a project view's page laid over its splash, for the next page it loads
   * (`splashPaint.keep`): the views are the main process's own, so it gives it. Nothing without.
   */
  readonly keepSplashPaint?: (
    project: string,
    strokes: readonly SplashStroke[]
  ) => Effect.Effect<void>;
  /** The SSH configuration whose hosts are suggested. */
  readonly sshConfig: string;
}

/** What the handlers run on. */
export type HandlerServices =
  | AgentSettings
  | Agents
  | Caller
  | CommandLine
  | FileSystem.FileSystem
  | Folders
  | NewDesigns
  | Notices
  | OpenProjects
  | Path.Path
  | ProjectStore
  | Shell
  | Updater;

const decodePreferences = Schema.decodeUnknownEffect(
  Schema.fromJsonString(ChatPreferencesFile)
);

/**
 * What the chat remembers, from the person's folder (`chat/preferences.json` in `~/.ultrapaint`
 * or wherever it was moved, the server's `ChatPreferences`): nothing when no chat has run on this
 * machine yet, or the file cannot be read.
 */
const chatPreferences = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { user } = yield* Folders.use((f) => f.current);
  const text = yield* fs.readFileString(
    path.join(user, "chat", "preferences.json")
  );
  return yield* decodePreferences(text);
}).pipe(
  Effect.orElseSucceed(
    (): ChatPreferencesFile => ({ agents: [], defaults: {} })
  )
);

/**
 * Moves the person's folder into one they pick (ADR 0004): refused before anything stops when it
 * can't go there, then copied with the servers of the projects open here stopped, which start
 * again on it.
 */
const moveUserFolder = Effect.gen(function* () {
  const folders = yield* Folders;
  const { userDirIn } = yield* folders.current;
  const picked = yield* Shell.use((s) =>
    s.pickFolder({
      defaultPath: userDirIn,
      title: "Move your folder to…",
    })
  );
  if (Option.isNone(picked)) {
    return {} satisfies FolderMove;
  }
  yield* folders.checkMove(picked.value);
  const moved = yield* OpenProjects.use((o) =>
    o.whileStopped(folders.moveUser(picked.value))
  );
  return Option.match(moved, {
    // An agent at work, and the person would rather it went on.
    onNone: (): FolderMove => ({}),
    onSome: (user): FolderMove => ({ user }),
  });
}).pipe(
  Effect.catchTags({
    // Moved, its old copy left: where it is now, and what to delete.
    FolderMovedOldKept: (kept) =>
      Effect.succeed({
        problem: kept.message,
        user: kept.user,
      } satisfies FolderMove),
    FolderMoveRefused: (refused) =>
      Effect.succeed({ problem: refused.message } satisfies FolderMove),
    ServerNotOurs: (theirs) =>
      Effect.succeed({ problem: theirs.message } satisfies FolderMove),
  })
);

/** What a folder may hold and still count as empty: what a system or `git init` leaves. */
const LEFT_BY_OTHERS = new Set([".DS_Store", "Thumbs.db", ".git"]);

/** What a folder holds, for the start screen: a folder that cannot be read counts as one. */
const inspectFolder = (folder: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const name = path.basename(folder);
    const there = yield* fs
      .readDirectory(folder)
      .pipe(Effect.orElseSucceed((): string[] => []));
    if (CONFIG_FILE_NAMES.some((file) => there.includes(file))) {
      return { kind: "project", name } satisfies FolderKind;
    }
    const empty = there.every((entry) => LEFT_BY_OTHERS.has(entry));
    return { kind: empty ? "empty" : "folder", name } satisfies FolderKind;
  });

/**
 * Changes where a project is, from the dialog's fields or a folder picked (ADR 0005): what is
 * wrong with them, or with the place, comes back for the dialog to say; `saved` is false when
 * the person would rather the agents at work there went on.
 */
const editPlace = (
  id: string,
  place: ProjectPlace
): Effect.Effect<
  { readonly problem?: string; readonly saved: boolean },
  StoreError | UnknownProject,
  OpenProjects
> => {
  let placed: NewPlace;
  if ("folder" in place) {
    placed = { folder: place.folder, kind: "local" };
  } else {
    const checked = remoteInputOf(place);
    if ("problem" in checked) {
      return Effect.succeed({ problem: checked.problem, saved: false });
    }
    placed = { ...checked.input, kind: "ssh" };
  }
  return OpenProjects.use((o) => o.edit(id, placed)).pipe(
    Effect.map((saved) => ({ saved })),
    // Another project's place, or another kind: the dialog says so.
    Effect.catchTag("PlaceRefused", (refused) =>
      Effect.succeed({ problem: refused.message, saved: false })
    )
  );
};

/**
 * Whether the calling view's project runs on another machine: its view is shown none of this
 * machine's own (ADR 0005). The tab strip and Home are this machine's.
 */
export const callerRemote = Effect.gen(function* () {
  const { project } = yield* Caller;
  return project === null
    ? false
    : yield* OpenProjects.use((o) => o.isRemote(project));
});

/** The calling view's project, for a call that is about it; nothing from a page of none. */
const ownProject = <A, R>(
  run: (id: string) => Effect.Effect<A, never, R>,
  none: A
) =>
  Caller.use(({ project }) =>
    project === null ? Effect.succeed(none) : run(project)
  );

/** A change to an agent, applied by starting every running project's server again. */
const thenRestart = <A, E, R>(change: Effect.Effect<A, E, R>) =>
  Effect.andThen(
    change,
    OpenProjects.use((o) => o.restart)
  );

/** Where the agent's executable is: the one picked, or the PATH's with `undefined`. */
const setAgentPath = (id: BuiltInAgentId, executable: string | undefined) =>
  thenRestart(
    AgentSettings.use((s) =>
      s.update(id, (setting) => ({ ...setting, path: executable }))
    )
  );

export const bridgeHandlers = (
  options: HandlerOptions
): BridgeHandlers<HandlerServices> => ({
  "agents.choosePath": (id) =>
    Effect.gen(function* () {
      const shell = yield* Shell;
      const picked = yield* shell.pickFile(
        `Where is ${BUILT_IN_AGENTS[id].name}?`
      );
      if (Option.isSome(picked)) {
        yield* setAgentPath(id, picked.value);
      }
    }),
  "agents.clearPath": (id) => setAgentPath(id, undefined),
  "agents.download": (id) => thenRestart(Agents.use((a) => a.download(id))),
  "agents.list": () => Agents.use((a) => a.status),
  "agents.preferences": () => chatPreferences,
  "agents.setApiKey": (id, key) =>
    thenRestart(
      Agents.use((a) => a.setApiKey(id, key?.trim() ? key : undefined))
    ),
  // The agent keeps its sign-in itself: nothing to start again.
  "agents.signIn": (id) => Agents.use((a) => a.signIn(id)),
  checkUpdate: () => Updater.use((u) => u.checkNow),
  "command.install": () => CommandLine.use((c) => c.install),
  "command.installed": () => CommandLine.use((c) => c.installed),
  "folders.current": () =>
    Effect.map(
      Folders.use((f) => f.current),
      ({ newProjects, user }) => ({ newProjects, user })
    ),
  "folders.moveUser": () => moveUserFolder,
  "folders.open": (folder) =>
    Effect.flatMap(
      Shell.use((s) => s.openPath(folder)),
      Option.match({
        onNone: () => Effect.void,
        onSome: (why) =>
          Effect.fail(
            new PathNotShown({
              message: `Couldn’t open ${folder} (${why}).`,
            })
          ),
      })
    ),
  "folders.reveal": (file) => Shell.use((s) => s.revealPath(file)),
  "folders.setNewProjects": () =>
    Effect.gen(function* () {
      const folders = yield* Folders;
      const { newProjects } = yield* folders.current;
      const picked = yield* Shell.use((s) =>
        s.pickFolder({
          defaultPath: newProjects,
          title: "Make new projects in…",
        })
      );
      if (Option.isNone(picked)) {
        return null;
      }
      yield* folders.setNewProjects(picked.value);
      return picked.value;
    }),
  installUpdate: () => options.installUpdate ?? Effect.void,
  "link.taken": () =>
    Effect.flatMap(Caller, ({ project }) =>
      Shell.use((s) =>
        project === null ? s.linkRemote(null) : s.linkPlace(project, null)
      )
    ),
  "newDesign.create": (input, report) =>
    NewDesigns.use((n) => n.create(input, report)),
  "newDesign.folderFor": (name) => NewDesigns.use((n) => n.folderFor(name)),
  "node.status": () => Notices.use((n) => n.node),
  notices: () => Notices.use((n) => n.list),
  "notifications.prefer": (preference) =>
    OpenProjects.use((o) => o.prefer(preference)),
  pickFolder: (picker) =>
    Effect.map(
      Shell.use((s) =>
        s.pickFolder({
          defaultPath: picker?.defaultPath,
          title: picker?.title ?? "Choose a folder",
        })
      ),
      Option.getOrNull
    ),
  "projects.add": () => Effect.asVoid(OpenProjects.use((o) => o.add)),
  /**
   * What is wrong with the fields comes back to the dialog; a project that does not open shows
   * why on its splash, as any project does.
   */
  "projects.addRemote": (request, place) => {
    const checked = remoteInputOf(request);
    return "problem" in checked
      ? Effect.succeed({ problem: checked.problem })
      : Effect.as(
          // Failed, its splash says why.
          Effect.ignore(
            OpenProjects.use((o) => o.addRemote(checked.input, place))
          ),
          {}
        );
  },
  "projects.close": (id) =>
    id === undefined
      ? ownProject(
          (own) => Effect.asVoid(OpenProjects.use((o) => o.close(own))),
          undefined
        )
      : Effect.asVoid(OpenProjects.use((o) => o.close(id))),
  "projects.coverWindow": (cover) =>
    options.coverWindow?.(cover) ?? Effect.void,
  "projects.current": () =>
    Effect.map(
      OpenProjects.use((o) => o.current),
      (current) => Option.getOrNull(current)?.id ?? null
    ),
  "projects.describe": (look) =>
    ownProject(
      (own) => OpenProjects.use((o) => o.describe(own, look)),
      undefined
    ),
  "projects.dismissNotice": (id) =>
    OpenProjects.use((o) => o.dismissNotice(id)),
  "projects.edit": (id, place) => editPlace(id, place),
  "projects.holdsUnsent": (unsent) =>
    ownProject(
      (own) => OpenProjects.use((o) => o.holdsUnsent(own, unsent)),
      undefined
    ),
  "projects.inspect": (folder) => inspectFolder(folder),
  "projects.list": () =>
    Effect.gen(function* () {
      const open = yield* OpenProjects;
      const projects = yield* ProjectStore.use((store) => store.list);
      return yield* Effect.forEach(projects, (p) =>
        Effect.map(open.unsaved(p), (unsaved) => ({
          detail: projectDetail(p),
          ...(p.icon ? { icon: p.icon } : {}),
          id: p.id,
          name: p.name,
          place: placeOf(p),
          unsaved,
        }))
      );
    }),
  "projects.open": (id) => OpenProjects.use((o) => o.open(id)),
  "projects.openFolder": (folder, start?: FirstPrompt) =>
    Effect.asVoid(
      OpenProjects.use((o) => o.openFolder(folder, undefined, start))
    ),
  "projects.openingDone": (times) =>
    ownProject(
      (own) => OpenProjects.use((o) => o.openingDone(own, times)),
      undefined
    ),
  "projects.remove": (id) => OpenProjects.use((o) => o.remove(id)),
  "projects.retryOpening": () =>
    ownProject(
      (own) => OpenProjects.use((o) => o.retryOpening(own)),
      undefined
    ),
  "projects.show": (id) => OpenProjects.use((o) => o.show(id)),
  "projects.sshHosts": () => readSshHosts(options.sshConfig, options.home),
  "projects.stopOpening": () =>
    ownProject((own) => OpenProjects.use((o) => o.stopOpening(own)), undefined),
  "projects.takeFirstPrompt": () =>
    ownProject((own) => OpenProjects.use((o) => o.takeFirstPrompt(own)), null),
  "splashPaint.keep": (strokes) =>
    ownProject(
      (own) => options.keepSplashPaint?.(own, strokes) ?? Effect.void,
      undefined
    ),
});
