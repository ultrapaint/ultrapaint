/**
 * The editor's frames (ADRs 0008, 0015 and 0001): the `Preview` the editor draws them with, a frame's
 * `FrameRuntime`, and the seam inside the core, `RenderToCanvas`, that a renderer is mounted
 * through. The core knows the DOM and nothing about React; drawing a design document is the
 * renderer's, the way Storybook's preview only knows a renderer's `renderToCanvas`. The seam has
 * two adapters: the React renderer (`@ultrapaint/renderer-react`) and the scripted one the tests
 * draw with (`testing.ts`). Nothing of the repository's runs in a frame.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { ComponentFile } from "@ultrapaint/contracts/components";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode, TextRun } from "@ultrapaint/contracts/document";
import type { PageDefaults } from "@ultrapaint/contracts/pages";
import type { RenderMode } from "@ultrapaint/contracts/preview";
import type { PictureLayers } from "@ultrapaint/contracts/screenshots";
import type { WordsRange } from "@ultrapaint/design-document/text-runs";

/** Attribute the renderer writes on every node it draws: the node's id in the document. */
export const NODE_ATTRIBUTE = "data-ed-node";

/**
 * What the page's own nodes are written in instead while an app component's instance is edited
 * in place (ADR 0015): not selectable there, but still the page's, which a click in the
 * instance's slots can go back to (`pageAt`, ADR 0015).
 */
export const OUTSIDE_ATTRIBUTE = "data-ed-outside";

/** The selector for the elements drawn for a node. */
export const nodeSelector = (id: string) =>
  `[${NODE_ATTRIBUTE}="${CSS.escape(id)}"]`;

/**
 * What the core hands a renderer once, when it mounts it in a frame of the editor's page (ADR
 * 0034): the one host there is, so every field is given.
 */
export interface RenderSetup {
  /** URL of an image a node shows: a path inside the canvas, or a URL as it is. */
  readonly assetUrl: (src: string) => string;
  /**
   * The frame the render draws in (ADR 0015): its body, where the system components' popups go, its
   * host, and whether it runs (the presentation, interact mode) or is designed.
   */
  readonly frame: RenderFrame;
  /** A node with a link was pressed. */
  readonly navigate: (route: string) => void;
  /** A render reached the screen. */
  readonly onRendered: (renderId: number) => void;
  /** Reports a render error to the editor. */
  readonly reportError: (error: Pick<PageError, "message" | "stack">) => void;
}

/** The frame a render draws in, as its renderer sees it. */
export interface RenderFrame {
  /** The frame's body element: what a popup is portalled into, so it stays in its frame. */
  readonly container: HTMLElement;
  /** The frame's host: an event from inside the frame has it on its path. */
  readonly host: HTMLElement;
  /** Whether the frame runs, taking input: the presentation, interact mode. */
  readonly interactive: () => boolean;
  /** Hears when it starts or stops running. */
  readonly onInteractive: (listener: () => void) => () => void;
}

/**
 * What went wrong drawing a frame's page: a system component or the renderer threw. The editor keeps a
 * frame's latest one until the frame draws again (`editor-frame.ts`).
 */
export interface PageError {
  readonly message: string;
  readonly stack?: string | undefined;
}

/**
 * The design's look (ADRs 0013, 0015 and 0001): what the frames draw the components with. The editor
 * sets it on the preview (`setLook`), which writes its stylesheet once for every frame.
 */
export interface Look {
  /**
   * The project's components: a system component's look drawn over its default, an app
   * component's tree in its instances' place.
   */
  readonly components: readonly ComponentFile[];
  /** Its stylesheet: every token's value in every theme, and the system components' looks. */
  readonly css: string;
}

/** One thing to draw. */
export interface RenderRequest {
  /**
   * The breakpoint the page is drawn at (ADR 0011), the base when left out: the page comes
   * resolved at it, and an app component's tree is resolved at it too.
   */
  readonly at?: string | undefined;
  /**
   * A stylesheet of the frame's own after the look's: a board's, for what a document cannot say
   * (an easing's animation, ADR 0016).
   */
  readonly css?: string | undefined;
  /** What the canvas draws every page in: its theme, its fill and its type. */
  readonly defaults?: PageDefaults | undefined;
  readonly designSystem: DesignSystem | null;
  /**
   * The nodes that are each a frame of their own, by id (ADR 0016): what is drawn inside one opens
   * inside it, always as it is designed. A board's, to draw one open component beside another.
   */
  readonly frames?: readonly string[] | undefined;
  /**
   * An app component's instance edited in place (ADR 0015): its tree is drawn as the nodes the
   * editor selects, with `props` over the instance's (the variant being edited), and the rest of
   * the page dimmed and not selectable.
   */
  readonly isolate?:
    | {
        /**
         * The props each level around it is edited at (ADR 0015), by the instance as the page
         * draws it: what the main components around one edited inside them are drawn with.
         */
        readonly around?:
          | Readonly<Record<string, Readonly<Record<string, JsonValue>>>>
          | undefined;
        /**
         * The instances the one edited is drawn inside (ADR 0015), as the page draws them: each
         * is drawn as its main component, at the props `around` gives it.
         */
        readonly enclosing?: readonly string[] | undefined;
        readonly instance: string;
        readonly props?: Readonly<Record<string, JsonValue>> | undefined;
      }
    | undefined;
  /** Shown instead of a node. */
  readonly message?: string | undefined;
  readonly mode: RenderMode;
  /**
   * An element the editor lays on its theme's paper by itself, as a page with no fill is (ADR
   * 0011): its picture in a chat, in the Library or under a drag, a board, and a variation of a
   * part of a page or of a component's main tree. A text of it that names no colour is in the
   * canvas's own, else in that theme's. The frame paints no paper for it: the editor lays it there,
   * and none under a variation in a light theme.
   */
  readonly onPaper?: boolean | undefined;
  readonly renderId: number;
  readonly root: DesignNode | null;
}

/** What a renderer is told to draw: a request, with the components of the look it is drawn in. */
export interface Drawing extends Omit<RenderRequest, "css"> {
  readonly components: Look["components"];
}

/** A mounted canvas, drawn again on request. */
export interface Mounted {
  readonly render: (drawing: Drawing) => void;
  readonly unmount: () => void;
}

export type RenderToCanvas = (
  setup: RenderSetup,
  canvas: HTMLElement
) => Mounted;

/** A box in a frame's own coordinates: the page's pixels, whatever the canvas's zoom. */
export interface FrameRect {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

/** What a frame tells the editor (ADR 0008): called directly, in the editor's own page. */
export interface FrameEvents {
  readonly error?: (error: PageError) => void;
  /**
   * Words of the text edited in place were selected and ⌘K pressed (ADR 0009): the edit is
   * committed, and the editor asks where they lead. `start` and `end` count the text's words;
   * `anchor` is where they are drawn, in the editor's page's pixels.
   */
  readonly linkWords?: (
    nodeId: string,
    words: WordsRange & { readonly anchor: FrameRect }
  ) => void;
  /** A node with a link was pressed; the frame does not move. */
  readonly navigateTo?: (route: string, replace: boolean) => void;
  /** A click while the frame takes input: the nodes under it, outermost first. */
  readonly pressed?: (nodeIds: readonly string[]) => void;
  /** Where the watched nodes are, whenever any of them moved. */
  readonly rects?: (rects: Readonly<Record<string, FrameRect>>) => void;
  /** A render reached the screen; `renderId` is the one `render` was given. */
  readonly rendered?: (renderId: number) => void;
  /** The drawn size of what a `fit` render shows, whenever it changes. */
  readonly size?: (size: {
    readonly height: number;
    readonly width: number;
  }) => void;
  /**
   * An inline text edit was committed: its words, and its runs (ADR 0009) when the edit changed
   * them or the text has them, null once none is left.
   */
  readonly textCommit?: (
    nodeId: string,
    text: string,
    runs?: readonly TextRun[] | null
  ) => void;
  /** The text being edited in place, from its start; null as the edit ends, however it ends. */
  readonly textEditing?: (nodeId: string | null) => void;
}

/** One frame, drawn in a shadow root of the editor's page (ADR 0008). */
export interface FrameRuntime {
  /**
   * Edits a text in place, its words selected. `typed` is what was typed for it before it could be:
   * it replaces them as typing it would, and the edit goes on after it.
   */
  readonly editText: (nodeId: string, typed?: string) => void;
  /** Ends the text edited in place, if one is, keeping what was typed: as a click away does. */
  readonly endTextEdit: () => void;
  /**
   * The nodes under a point of the frame, outermost first; empty on nothing. Hit tests and
   * measures read the DOM as it is: no message, no wait.
   */
  readonly hitTest: (x: number, y: number) => readonly string[];
  /** Where these nodes are; a node that renders nothing is left out. */
  readonly measure: (
    nodeIds: readonly string[]
  ) => Readonly<Record<string, FrameRect>>;
  /**
   * While an instance is edited in place, the page's own nodes under a point inside the
   * innermost node `hitTest` answers with, outermost first: what the instance's slots hold
   * there (ADR 0015). Empty anywhere else.
   */
  readonly pageAt: (x: number, y: number) => readonly string[];
  readonly render: (request: RenderRequest) => void;
  /**
   * A picture of what the frame draws, or of nodes of it in place, at `scale` image pixels to a
   * CSS pixel when given (ADR 0008): 1 for a whole page and 2 for a node on the canvas or a small
   * crop otherwise. Several nodes are cut out as one, the smallest box holding every one that
   * draws (ADR 0010). A frame away from the screen is laid out while the picture is taken. With
   * `layers`, where each layer is in the picture comes with it.
   */
  readonly screenshot: (
    nodeIds?: string | readonly string[],
    scale?: number,
    layers?: boolean
  ) => Promise<FramePicture | null>;
  readonly scrollIntoView: (nodeId: string) => void;
  /** How the frame is shown from now on: what is left out stays as it was. */
  readonly show: (shown: Partial<FrameShown>) => void;
  /** Nodes an agent is rewriting, drawn as placeholders until it is done. */
  readonly skeleton: (nodeIds: readonly string[]) => void;
  readonly unmount: () => void;
  readonly watchRects: (nodeIds: readonly string[]) => void;
}

/** A picture a frame took: a PNG, and the images it could not draw (ADR 0008). */
export interface FramePicture {
  /** PNG data URL. */
  readonly dataUrl: string;
  /** Where each layer is in it, when asked; absent when they could not be read. */
  readonly layers?: PictureLayers;
  /** By the design's `src` or `url()`, each once; empty when it drew them all. */
  readonly undrawn: readonly string[];
}

/** How the editor shows a frame, which the core writes on its host. */
export interface FrameShown {
  /** Off the screen: kept as it is, and skipped by the browser. */
  readonly away: boolean;
  /** The host's classes. */
  readonly className: string;
  /**
   * The browser's find in page finds its text, which it does not in what is inert. The page still
   * responds to nothing: for while the browser's find field has the focus.
   */
  readonly findable: boolean;
  /** The page responds to input: the presentation, interact mode. Otherwise the pointer goes past. */
  readonly interactive: boolean;
  /**
   * Its animations finish at once and its transitions are cut, as in what pictures are taken of:
   * a frame of the page canvas while it is a picture (ADR 0008). A skeleton's shimmer moves even
   * so.
   */
  readonly still: boolean;
  /** The host's own style, as a style attribute writes it. */
  readonly style: string;
  /** What the frame is read by. */
  readonly title: string;
}

export interface MountFrameOptions {
  /** Canvas whose own assets relative image paths are looked for in first. */
  readonly canvas: string;
  readonly events: FrameEvents;
  /**
   * Identifies the frame: a frame on the canvas, the presentation, a specimen. Its host is marked
   * with it (`data-ed-frame-host`), and marked `data-ed-drawn` once its page has drawn.
   */
  readonly frame: string;
  /** How it is shown at first: a picture, in view, with no class, style or title of its own. */
  readonly shown?: Partial<FrameShown>;
  /**
   * Drawn at once, without transitions, however it is shown later (`FrameShown.still` always):
   * what pictures are taken of.
   */
  readonly still?: boolean;
}

/** What the editor gives the preview core, once. */
export interface PreviewSetup {
  /** Where the server answers which file an image of a canvas is (`/api/asset`). */
  readonly assets: string;
  /** The components' own stylesheet, which every frame adopts first (ADR 0015). */
  readonly css?: string | undefined;
  /**
   * Where the server fetches a file from the web for a picture, an image or a web font
   * (`/api/remote-file`, ADR 0008, ADR 0008): the editor's page may connect to its own servers
   * only (ADR 0005).
   */
  readonly remoteFiles: string;
  /**
   * The theme of a frame with no design system, as its `data-theme`: with one, a frame that names
   * no theme is in the design system's default (ADR 0011).
   */
  readonly theme: string;
}

/** The editor's frames: what draws a page in a shadow root of the editor's page. */
export interface Preview {
  /**
   * Whether `event` comes from inside one of its frames: a page in the presentation, a text being
   * edited in place. It is the page's, as an event inside an iframe never reached the editor.
   */
  readonly fromFrame: (event: Event) => boolean;
  /**
   * Draws a frame into `host`, which it gives a shadow root and writes from then on (how it is
   * shown, `FrameRuntime.show`); `unmount` gives it back empty. Where the host is placed is the
   * editor's.
   */
  readonly mountFrame: (
    host: HTMLElement,
    options: MountFrameOptions
  ) => FrameRuntime;
  /**
   * The design's look from now on, for every frame: its stylesheet written once, and every frame
   * drawn again with its components.
   */
  readonly setLook: (look: Look) => void;
}
