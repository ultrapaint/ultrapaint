/**
 * What the app's logic asks of Electron: the window's views and tabs, and the native dialogs. The
 * main process implements it; tests put a fake in its place.
 *
 * The window holds a project view per open project (ADR 0005), at most a few of them loaded, the Home page
 * (the start page) and the tab strip over them; one of Home and the project views is on screen.
 */
import type { Opening } from "@ultrapaint/contracts/opening";
import type { Notifications } from "@ultrapaint/contracts/settings";
import type {
  LinkedRemote,
  ProjectNotice,
  ShellStatus,
  ShellTab,
} from "@ultrapaint/contracts/shell-bridge";
import { Context, type Effect, type Option, type Scope } from "effect";

/**
 * What a project view shows: its editor, or the app's own page under the splash of the project
 * opening (ADR 0005), while there is no editor to draw it over.
 */
export type View =
  | {
      readonly _tag: "Editor";
      /** Where in the editor to load it: where a page let go was (`rest`), its path and query. */
      readonly at?: string;
      /**
       * The same project's editor again, after its server restarted: the page goes on where it
       * was (the settings section open, say), at the new server's address.
       */
      readonly keepLocation?: boolean;
      /**
       * The server the editor talks to when `url` is the app's own editor (ADR 0005): the page
       * reads it from the bridge (`editorServer`). Absent, `url` is the server's, and serves it.
       */
      readonly server?: string | undefined;
      readonly url: string;
    }
  | {
      /**
       * The splash alone, drawn from the project's `opening`: on the app's own editor, which goes
       * on to be the project's once an `Editor` view tells it its `server`, or, in Ultrapaint Dev,
       * on the start page.
       */
      readonly _tag: "Opening";
      /** As an editor's: the app's own editor under the splash goes on from there. */
      readonly at?: string;
    };

/**
 * The system's own word of another project's agent, while the window is behind (ADR 0005), as the
 * person's Notifications preference has it: a notification, a sound, or both. Clicking the
 * notification brings the window forward with `project`'s tab shown.
 */
export interface Alert {
  readonly body: string;
  /** How the person chose to be told; never Off, which tells nothing. */
  readonly preference: Exclude<Notifications, "off">;
  readonly project: string;
  readonly title: string;
}

export class Shell extends Context.Service<
  Shell,
  {
    /** Tells the person, through the system, of another project's agent. */
    readonly alert: (alert: Alert) => Effect.Effect<void>;
    /** Asks a yes-or-no question; true for the action named, false when the user declines. */
    readonly confirm: (question: {
      readonly action: string;
      /** What declining is called: "Cancel" when not given. */
      readonly cancel?: string | undefined;
      readonly detail: string;
      readonly message: string;
    }) => Effect.Effect<boolean>;
    /** Whether the window is in front, the person's keys going to it. */
    readonly focused: Effect.Effect<boolean>;
    /** Lets go of the project view of a closing tab; nothing without. */
    readonly drop: (project: string) => Effect.Effect<void>;
    /**
     * Tells a project view where an app link leads in its editor (`link.place`), which goes there
     * from the page it has; `null` once it did.
     */
    readonly linkPlace: (
      project: string,
      place: string | null
    ) => Effect.Effect<void>;
    /**
     * Tells the tab strip the folder on another machine an app link asks for (`link.remote`), which
     * it offers to connect to; `null` once it does.
     */
    readonly linkRemote: (remote: LinkedRemote | null) => Effect.Effect<void>;
    /** Loads a view in a project view, making it when it has none. */
    readonly load: (project: string, view: View) => Effect.Effect<void>;
    /**
     * Shows a folder in the system's file manager (Finder, say); why not, when it couldn't:
     * the system's own words.
     */
    readonly openPath: (path: string) => Effect.Effect<Option.Option<string>>;
    /** Shows a file in the system's file manager, selected in its folder. */
    readonly revealPath: (path: string) => Effect.Effect<void>;
    /** The native file picker, for an executable; nothing when it is cancelled. */
    readonly pickFile: (title: string) => Effect.Effect<Option.Option<string>>;
    /** The native folder picker, at `defaultPath` when given; nothing when it is cancelled. */
    readonly pickFolder: (options: {
      readonly defaultPath?: string | undefined;
      readonly title: string;
    }) => Effect.Effect<Option.Option<string>>;
    /**
     * Tells every view the notice of another project's agent (`projectNotice`), which the one on
     * screen shows over its editor; `null` takes it away.
     */
    readonly notice: (notice: ProjectNotice | null) => Effect.Effect<void>;
    /**
     * Tells a project view the project opening, as it goes (`opening`, which the page reads as
     * it loads too); `null` once none is. The page draws its splash over itself.
     */
    readonly opening: (
      project: string,
      opening: Opening | null
    ) => Effect.Effect<void>;
    /**
     * Opens the picture window: hidden, on a project's picture page, where its server's pictures
     * are drawn while no editor is open (ADR 0008). It closes with the scope. The page is all it shows, and it
     * has no bridge. A page that does not load is said in the app's log, not here: the server,
     * which never hears from it, draws otherwise.
     */
    readonly openPictureWindow: (
      url: string
    ) => Effect.Effect<void, never, Scope.Scope>;
    /**
     * Lets go of a project view for as long as nobody looks at it: where its editor was, for it to
     * load there again when it is next shown (`View`'s `at`); null without a view, or an editor.
     */
    readonly rest: (project: string) => Effect.Effect<string | null>;
    /** Puts a project view on screen, its page loaded already; Home with `null`. */
    readonly show: (project: string | null) => Effect.Effect<void>;
    /**
     * Tells a project view what the app is doing for it (`shellStatus`, which the page reads as
     * it loads too); `null` when nothing. A remote project's reconnection, say: shown over the
     * canvas until it is cleared.
     */
    readonly status: (
      project: string,
      status: ShellStatus | null
    ) => Effect.Effect<void>;
    /** Tells the tab strip the open projects as they are now (`tabs`). */
    readonly tabs: (tabs: readonly ShellTab[]) => Effect.Effect<void>;
  }
>()("ultrapaint/desktop/Shell") {}
