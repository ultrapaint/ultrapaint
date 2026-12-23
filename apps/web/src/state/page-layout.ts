/**
 * Where the page canvas's frames are (ADRs 0011 and 0001): the pages' frames and their views as the
 * open canvas's layout saves them, the pages it does not place yet where `canvas-layout` puts
 * them, and the nodes beside the pages where their documents put them (held where the pointer
 * put one until its document has it). The layout is saved as it changes, a page at a time and
 * only what changed, so a layout an agent pushed meanwhile is kept; a frame gesture draws its
 * frame as it goes and sets it once let go. The frames are written to `useEditor.frames`, which
 * the canvas, the camera and the selection read.
 */
import {
  type Box,
  canvasFrames,
  frameThemeOf,
  goneThemeOf,
  placeView,
  viewIdFor,
} from "@ultrapaint/contracts/canvas-layout";
import type { DesignNode, UpdateOp } from "@ultrapaint/contracts/document";
import type {
  CanvasLayout,
  FrameLayout,
  FramePlace,
  FrameView,
  Page,
  PageDefaults,
  SavedAnimation,
  ViewportPreset,
} from "@ultrapaint/contracts/pages";
import {
  type Breakpoint,
  breakpointAt,
  resolveAtBreakpoint,
} from "@ultrapaint/design-document/breakpoints";
import { useMemo } from "react";
import { sizeForPreset } from "../lib/presets.ts";
import { api } from "./connection.ts";
import { currentBreakpoints, useThemes } from "./design-system.ts";
import { canvasNodes, useDocuments } from "./documents.ts";
import { type EditorState, pagesOfCanvas, useEditor } from "./editor.ts";
import {
  frameRefOf,
  nodeFrameOf,
  ownWidthOf,
  viewFrameOf,
} from "./frame-ref.ts";
import { reportError } from "./project.ts";
import { pickedIn } from "./selection.ts";
import { follow } from "./server-data.ts";
import { ensureEditable } from "./setup.ts";
import { viewedSnapshot } from "./snapshot-view.ts";

/**
 * Where a node placed on the canvas is drawn: its own position, and the fixed size it has at the
 * breakpoint it is drawn at (ADR 0011), which its own fixed width says, else its measured size. A
 * node with nothing set at a breakpoint is read as it is: this runs for every node at each step of
 * a gesture.
 */
export const nodeFrameLayout = (
  node: DesignNode,
  size: { height: number; width: number } | undefined,
  breakpoints: readonly Breakpoint[]
): Box => {
  const { height, width } =
    node.at === undefined
      ? node
      : resolveAtBreakpoint(
          node,
          breakpoints,
          breakpointAt(breakpoints, ownWidthOf(node))?.name ?? null
        );
  return {
    height: typeof height === "number" ? height : (size?.height ?? 40),
    width: typeof width === "number" ? width : (size?.width ?? 120),
    x: node.x ?? 0,
    y: node.y ?? 0,
  };
};

/** Draws a node on the canvas at `box` whatever its document says; without one, as it says. */
export const hold = (frame: string, box: Partial<Box> | null) =>
  useEditor.setState((s) => {
    if (box) {
      return { held: { ...s.held, [frame]: box } };
    }
    if (!(frame in s.held)) {
      return s;
    }
    const { [frame]: _released, ...held } = s.held;
    return { held };
  });

/**
 * Draws a frame at `frame` without saving it, as `setFrame` places it: a frame gesture's frame
 * while the pointer moves it, and where it was when the gesture is put back.
 */
export const showFrame = (pageId: string, frame: FrameLayout) =>
  useEditor.setState((s) => ({ frames: framesWith(s.frames, pageId, frame) }));

/** What is held while its save is on its way to the document (`holdUntil`). */
const holdsSaving = new WeakSet<Partial<Box>>();

/**
 * Puts a node on the canvas back as it was `before` a gesture: held for a save still on its way,
 * else drawn from its document, that save having arrived meanwhile.
 */
export const holdAgain = (frame: string, before: Partial<Box> | null) =>
  hold(frame, before && holdsSaving.has(before) ? before : null);

/**
 * Keeps a node on the canvas at `box` while `commit` takes it to its document, then leaves it to
 * the document: drawn from the document alone, it would jump back to where it was for as long as
 * the server takes to answer. A commit that fails leaves it where the document still has it. A
 * later hold of the same node outlives this one.
 */
export const holdUntil = async <T>(
  frame: string,
  box: Partial<Box>,
  commit: () => Promise<T>
): Promise<T> => {
  const held = { ...box };
  holdsSaving.add(held);
  hold(frame, held);
  try {
    return await commit();
  } finally {
    holdsSaving.delete(held);
    if (useEditor.getState().held[frame] === held) {
      hold(frame, null);
    }
  }
};

/**
 * The page a frame of the layout is of, and the view it is; null for the page's own frame. The
 * layout holds pages' frames and their views only.
 */
const viewIn = (id: string): { page: string; view: string | null } => {
  const ref = frameRefOf(id);
  return ref.kind === "view"
    ? { page: ref.page, view: ref.view }
    : { page: id, view: null };
};

const isView = (id: string) => frameRefOf(id).kind === "view";

/**
 * The frames with their pages' views among them, each a box of its own where its page's frame
 * puts it (ADR 0011): a view's place is counted from its page's frame, so it moves with it.
 */
const placeViews = (
  frames: Record<string, FrameLayout>
): Record<string, FrameLayout> => {
  const out: Record<string, FrameLayout> = {};
  for (const [id, frame] of Object.entries(frames)) {
    if (isView(id)) {
      continue;
    }
    out[id] = frame;
    for (const view of frame.views ?? []) {
      out[viewFrameOf(id, view.id)] = {
        height: view.height,
        preset: "custom",
        width: view.width,
        x: frame.x + view.x,
        y: frame.y + view.y,
      };
    }
  }
  return out;
};

/** The frames once `id`, a page's frame or one of its views, is `box`. */
const framesWith = (
  frames: Record<string, FrameLayout>,
  id: string,
  box: FrameLayout
): Record<string, FrameLayout> => {
  const { page: pageId, view } = viewIn(id);
  if (view === null) {
    // A frame given without its views keeps those it has.
    const views = "views" in box ? box.views : frames[id]?.views;
    return placeViews({
      ...frames,
      [id]: { ...box, ...(views && views.length > 0 ? { views } : {}) },
    });
  }
  const page = frames[pageId];
  if (!page) {
    return frames;
  }
  const views = (page.views ?? []).map((v) =>
    v.id === view
      ? {
          ...v,
          height: box.height,
          width: box.width,
          x: box.x - page.x,
          y: box.y - page.y,
        }
      : v
  );
  return placeViews({ ...frames, [pageId]: { ...page, views } });
};

/** The pages' own frames, each with its views, without the views' own boxes. */
const pageFrames = (
  frames: Record<string, FrameLayout>
): Record<string, FrameLayout> =>
  Object.fromEntries(Object.entries(frames).filter(([id]) => !isView(id)));

/**
 * The pages' frames, by page id, where `canvas-layout` has the editor draw them: where the
 * layout has them, the rest in a row to the right of them.
 */
export const computeFrames = (
  pages: readonly Page[],
  layout: CanvasLayout
): Record<string, FrameLayout> => {
  const byPath = canvasFrames(
    pages.map((p) => p.path),
    layout.frames
  );
  const idOf = new Map(pages.map((p) => [p.path, p.id]));
  const frames: Record<string, FrameLayout> = {};
  for (const [path, frame] of Object.entries(byPath)) {
    frames[idOf.get(path) ?? path] = frame;
  }
  return placeViews(frames);
};

/** A save of a canvas's layout the server has not answered yet. */
interface Save {
  readonly canvas: string;
  readonly done: Promise<void>;
  /** A layout with what was sent put over it. */
  readonly over: (layout: CanvasLayout) => CanvasLayout;
}

const saving = new Set<Save>();

const savesOf = (canvas: string) =>
  [...saving].filter((save) => save.canvas === canvas);

/**
 * Each canvas's layout as the server has it: the one pushed or read last, with the saves answered
 * since. What the canvas falls back to when a save is refused.
 */
const asSaved = new Map<string, CanvasLayout>();

/**
 * `layout` with what the saves in flight sent put over it, the latest sent winning: what the
 * server will have once it answers. The same layout when none are.
 */
const withSaving = (canvas: string, layout: CanvasLayout): CanvasLayout =>
  savesOf(canvas).reduce((shown, save) => save.over(shown), layout);

/**
 * Reads `canvas` again once the server turned a save of it away. A failure of its own is not told:
 * the save's was, and the canvas stays drawn from what is known of it until the next push.
 */
const readAfterRefusal = async (canvas: string) => {
  if (useEditor.getState().canvas !== canvas) {
    return;
  }
  try {
    await layoutData.read();
  } catch {
    // Told once, as the save's.
  }
};

/**
 * Sends a change of the canvas's layout, which the editor's shows at once and keeps over a layout
 * pushed before the server answers. One the server turns away is reported, and the canvas drawn
 * as it is saved: at once from what is known of it, then as the server reads it again, which may
 * have what no push has told yet.
 */
const sendLayout = (
  canvas: string,
  over: Save["over"],
  request: () => Promise<unknown>
): Promise<void> => {
  const { layout } = useEditor.getState();
  if (savesOf(canvas).length === 0) {
    asSaved.set(canvas, layout);
  }
  useEditor.setState({ layout: over(layout) });
  const settled = (answered: boolean) => {
    saving.delete(sent);
    const before = asSaved.get(canvas) ?? layout;
    const now = answered ? over(before) : before;
    asSaved.set(canvas, now);
    if (!answered) {
      applyLayout(canvas, now);
    }
  };
  const sent: Save = {
    canvas,
    done: request().then(
      () => settled(true),
      async (error: unknown) => {
        settled(false);
        reportError(error);
        await readAfterRefusal(canvas);
      }
    ),
    over,
  };
  saving.add(sent);
  return sent.done;
};

/**
 * Saves the canvas's saved animations as `animations` (ADR 0012), its whole list, one undo step
 * named `label`.
 */
export const saveAnimations = (
  canvas: string,
  animations: readonly SavedAnimation[],
  label: string
) => {
  sendLayout(
    canvas,
    (layout) => ({
      ...layout,
      animations: animations.length > 0 ? animations : undefined,
    }),
    () => api().request("canvas.setAnimations", { animations, canvas, label })
  );
};

/**
 * The frames a gesture draws (moved or sized), pages' and their views', and their pages' frames as
 * a layout pushed meanwhile has them: the push leaves the frames where the gesture draws them, and
 * changes the rest of their pages, their views and their theme. The gesture's save, once let go,
 * wins; the push after its answer brings the pages current.
 */
let gesture: {
  readonly frames: readonly string[];
  readonly pushed: Map<string, FrameLayout>;
} | null = null;

/** A frame gesture draws `frames` from now on, until `doneDrawingFrames`. */
export const drawingFrames = (frames: readonly string[]) => {
  gesture = { frames, pushed: new Map() };
};

/**
 * The frame gesture is over. Answers its pages' frames as a layout pushed meanwhile has them, by
 * page id, for a gesture put back to show; none when none was pushed.
 */
export const doneDrawingFrames = (): ReadonlyMap<string, FrameLayout> => {
  const done = gesture;
  gesture = null;
  return done?.pushed ?? new Map();
};

/** Where a frame is and its size, on the device it is sized for. */
const framePlaceOf = ({
  height,
  preset,
  width,
  x,
  y,
}: FrameLayout): FramePlace => ({ height, preset, width, x, y });

/** `frame` at the place and the size `at` has, on the device it is sized for. */
export const placedAs = (frame: FrameLayout, at: FrameLayout): FrameLayout => ({
  ...frame,
  ...framePlaceOf(at),
});

/** `frames` computed from a layout, with those a gesture draws where `drawn` has them. */
const withGesture = (
  frames: Record<string, FrameLayout>,
  drawn: Record<string, FrameLayout>
): Record<string, FrameLayout> => {
  let shown = frames;
  for (const id of gesture?.frames ?? []) {
    const { page } = viewIn(id);
    const { [id]: here } = drawn;
    const { [id]: there, [page]: pushed } = frames;
    if (pushed) {
      gesture?.pushed.set(page, pushed);
    } else {
      gesture?.pushed.delete(page);
    }
    // One deleted meanwhile goes from under the gesture.
    if (here && there) {
      shown = framesWith(shown, id, placedAs(there, here));
    }
  }
  return shown;
};

/** A page's frame as the layout saves it: its views kept only when it has some. */
const savedFrame = ({ views, ...frame }: FrameLayout): FrameLayout =>
  views && views.length > 0 ? { ...frame, views } : frame;

/**
 * The frames to save, by path, once those of `changedFrames` changed: their pages' as they are
 * drawn now, with the pages drawn where no frame of theirs is saved: drawn after the saved ones,
 * they would move with them.
 */
const framesToSave = (
  canvas: string,
  changedFrames: readonly string[]
): Record<string, FrameLayout> => {
  const { frames, layout } = useEditor.getState();
  const changed = new Set(changedFrames.map((frame) => viewIn(frame).page));
  const sent: Record<string, FrameLayout> = {};
  for (const page of pagesOfCanvas(canvas)) {
    const drawn = frames[page.id];
    if (drawn && (changed.has(page.id) || !(page.path in layout.frames))) {
      sent[page.path] = savedFrame(drawn);
    }
  }
  return sent;
};

/** Saves the pages of `changedFrames` as they are drawn now, one undo step on the server. */
const saveFrames = (changedFrames: readonly string[]) => {
  const { canvas } = useEditor.getState();
  // A snapshot's frames move on screen and nowhere else.
  if (canvas === null || viewedSnapshot()) {
    return;
  }
  const frames = framesToSave(canvas, changedFrames);
  if (Object.keys(frames).length === 0) {
    return;
  }
  sendLayout(
    canvas,
    (layout) => ({ ...layout, frames: { ...layout.frames, ...frames } }),
    () => api().request("canvas.set", { canvas, frames })
  );
};

/**
 * Waits for the layout's saves in flight: an undo right after a move has to find the move in
 * the journal, not have it land after the undo.
 */
export const layoutSaved = async (): Promise<void> => {
  await Promise.all([...saving].map((save) => save.done));
};

/**
 * The layout of the canvas open, as saved: what an undo put back, what an agent or a branch
 * switch changed. A snapshot on screen shows the one it kept.
 */
const layoutData = follow({
  apply: (layout: CanvasLayout, canvas: string) => applyLayout(canvas, layout),
  key: () => useEditor.getState().canvas,
  // Every canvas's layout is told; one told while a read is on its way waits for its answer.
  news: ["canvas"],
  on: {
    canvas: ({ canvas, layout }) => applyLayout(canvas, layout),
  },
  read: (canvas) => api().request("canvas.get", { canvas }),
  snapshot: (view, canvas): CanvasLayout =>
    view.layouts[canvas] ?? { frames: {}, version: 1 },
});

/** A canvas's layout: the snapshot's when one is looked at, the server's otherwise. */
export const layoutOf = layoutData.get;

/**
 * What the editor holds of a canvas it opens with `layout`: its frames, nothing held or measured
 * yet, and nothing put aside from another canvas.
 */
export const openedCanvas = (
  canvas: string,
  layout: CanvasLayout
): Partial<EditorState> => {
  const { canvas: open, memory } = useEditor.getState();
  asSaved.set(canvas, layout);
  const saved = withSaving(canvas, layout);
  return {
    frames: computeFrames(pagesOfCanvas(canvas), saved),
    held: {},
    layout: saved,
    memory: canvas === open ? memory : { ...memory, putAside: null },
    rects: {},
    sizes: {},
  };
};

/**
 * Sets a frame and saves it at once: a page's (its views move with it) or a view's, in its
 * page's frame (ADR 0011). A page's frame given without views keeps the ones it has. A frame
 * gesture shows the frame as it goes (`showFrame`) and sets it once when it is let go.
 */
export const setFrame = (pageId: string, frame: FrameLayout) => {
  showFrame(pageId, frame);
  saveFrames([pageId]);
};

/** Pages' frames, by page id. */
type PageFrames = readonly (readonly [string, FrameLayout])[];

const showFrames = (frames: PageFrames) => {
  for (const [pageId, frame] of frames) {
    showFrame(pageId, frame);
  }
};

/** Sets several pages' frames at once, saved as one step: frames moved together. */
export const setFrames = (frames: PageFrames) => {
  showFrames(frames);
  saveFrames(frames.map(([pageId]) => pageId));
};

/**
 * Sets pages' frames and fields of nodes on the canvas (`updatesOfNodes`) at once: what a gesture
 * placed together, saved whole or not at all, one undo step named `label` (ADR 0024). Of each page
 * its place and size alone are sent, so its views and theme stay as they are saved. Resolves once
 * the server has answered, and the canvas is drawn as it is saved. When nothing can be edited the
 * pages are put back, as the nodes are.
 */
export const placePicked = async (
  frames: PageFrames,
  nodes: readonly UpdateOp[],
  label: string
): Promise<void> => {
  const { canvas, layout: shown } = useEditor.getState();
  if (canvas === null) {
    return;
  }
  if (!ensureEditable()) {
    applyLayout(canvas, asSaved.get(canvas) ?? shown);
    return;
  }
  showFrames(frames);
  const places: Record<string, FramePlace> = {};
  for (const [path, frame] of Object.entries(
    framesToSave(
      canvas,
      frames.map(([pageId]) => pageId)
    )
  )) {
    places[path] = framePlaceOf(frame);
  }
  await sendLayout(
    canvas,
    (layout) => ({
      ...layout,
      frames: {
        ...layout.frames,
        ...Object.fromEntries(
          Object.entries(places).map(([path, place]) => [
            path,
            { ...layout.frames[path], ...place },
          ])
        ),
      },
    }),
    async () => {
      const { changes } = await api().request("canvas.place", {
        canvas,
        frames: places,
        label,
        nodes,
      });
      for (const change of changes) {
        useDocuments.getState().take(change);
      }
    }
  );
};

/** Sizes a page's frame for a device, saved. */
export const setPreset = (pageId: string, preset: ViewportPreset) => {
  const f = useEditor.getState().frames[pageId];
  if (!f) {
    return;
  }
  setFrame(pageId, { ...f, ...sizeForPreset(preset, f), preset });
};

/**
 * Draws a page again beside its frame, at another width, in another theme (ADR 0011) or both; the
 * new view's frame id.
 */
export const addView = (
  pageId: string,
  width: number,
  options: { readonly height?: number; readonly theme?: string } = {}
): string | null => {
  const { frames } = useEditor.getState();
  const page = frames[pageId];
  if (!page) {
    return null;
  }
  const views = page.views ?? [];
  const { height, theme } = options;
  const size = { height: height ?? page.height, width: Math.round(width) };
  const view: FrameView = {
    ...size,
    ...placeView(pageFrames(frames), pageId, size),
    id: viewIdFor(width, views, { pageWidth: page.width, theme }),
    ...(theme !== undefined && { theme }),
  };
  setFrame(pageId, { ...page, views: [...views, view] });
  return viewFrameOf(pageId, view.id);
};

/**
 * Draws a page in a theme of the design system, saved; null draws it in its canvas's again (ADR
 * 0178). Its views in a theme of their own keep it.
 */
export const setPageTheme = (pageId: string, theme: string | null) => {
  const page = useEditor.getState().frames[pageId];
  if (!page) {
    return;
  }
  const { theme: _, ...rest } = page;
  setFrame(pageId, theme === null ? rest : { ...rest, theme });
};

/**
 * The theme a frame of the canvas is drawn in (ADR 0011): a view's, else its page's, else the
 * canvas's, one the design system's `themes` lack drawn in their default; a node beside the
 * pages in the canvas's. Undefined: none is named.
 */
export const frameThemeIn = (
  editor: Pick<EditorState, "frames" | "layout">,
  frameId: string,
  themes?: readonly string[]
): string | undefined => {
  const ref = frameRefOf(frameId);
  const canvas = editor.layout.defaults?.theme;
  if (ref.kind === "page" || ref.kind === "view") {
    return frameThemeOf(
      editor.frames[ref.page],
      ref.kind === "view" ? ref.view : null,
      canvas,
      themes
    );
  }
  return frameThemeOf(undefined, null, canvas, themes);
};

/** A theme a frame's header says (`themeToSay`): its name, and whether the design system lacks it. */
export interface ThemeSaid {
  readonly gone: boolean;
  readonly theme: string;
}

/**
 * The theme a page's frame or view is drawn in, when its header says it (ADR 0011): a page's when
 * it is not the design system's default, a view's when it is not its page's, and the one either
 * is set to when the design system no longer has it (drawn in the default). Null otherwise, and
 * for a design system with one theme or none read.
 */
export const themeToSay = (
  editor: Pick<EditorState, "frames" | "layout">,
  frameId: string,
  themes: readonly string[] | undefined
): ThemeSaid | null => {
  const ref = frameRefOf(frameId);
  const [first] = themes ?? [];
  if (
    !themes ||
    first === undefined ||
    !(ref.kind === "page" || ref.kind === "view")
  ) {
    return null;
  }
  const view = ref.kind === "view" ? ref.view : null;
  const gone = goneThemeOf(editor.frames[ref.page], view, themes);
  if (gone !== undefined) {
    return { gone: true, theme: gone };
  }
  if (themes.length < 2) {
    return null;
  }
  const theme = frameThemeIn(editor, frameId, themes) ?? first;
  const against =
    view === null ? first : (frameThemeIn(editor, ref.page, themes) ?? first);
  return theme === against ? null : { gone: false, theme };
};

/**
 * The views a page in `theme` can add in another of `themes` (ADR 0011): each other theme at the
 * page's width, then at each width its views are drawn at, as tall as the first drawn there, less
 * those it has. None for a design system with one theme.
 */
export const themeViewsOf = (
  page: FrameLayout,
  themes: readonly string[],
  theme: string
): { height: number; theme: string; width: number }[] => {
  if (themes.length < 2) {
    return [];
  }
  const views = page.views ?? [];
  const sizes = new Map([[page.width, page.height]]);
  // Every width a view is drawn at, in a theme or not.
  for (const v of views) {
    if (!sizes.has(v.width)) {
      sizes.set(v.width, v.height);
    }
  }
  return themes
    .filter((t) => t !== theme)
    .flatMap((t) =>
      [...sizes].flatMap(([width, height]) =>
        views.some((v) => v.theme === t && v.width === width)
          ? []
          : [{ height, theme: t, width }]
      )
    );
};

/**
 * What a frame of the canvas is drawn in: the canvas's defaults in the frame's theme
 * (`frameThemeIn`), the same object while neither changes. Null: the canvas's own.
 */
export const useFrameDefaults = (
  frameId: string | null
): PageDefaults | undefined => {
  const themes = useThemes();
  const defaults = useEditor((s) => s.layout.defaults);
  const theme = useEditor((s) =>
    frameId === null
      ? s.layout.defaults?.theme
      : frameThemeIn(s, frameId, themes)
  );
  return useMemo(
    () =>
      theme === undefined || theme === defaults?.theme
        ? defaults
        : { ...defaults, theme },
    [defaults, theme]
  );
};

/** Takes a view of a page away, by its frame id: a selection in it goes on in the page's frame. */
export const removeView = (frame: string) => {
  const editor = useEditor.getState();
  const { page: pageId, view } = viewIn(frame);
  const page = editor.frames[pageId];
  if (view === null || !page) {
    return;
  }
  if (editor.selection?.frame === frame) {
    const picked = pickedIn(pageId, editor);
    if (picked) {
      useEditor.setState(picked);
    }
  }
  setFrame(pageId, {
    ...page,
    views: (page.views ?? []).filter((v) => v.id !== view),
  });
};

/**
 * Follows the layout as saved: an undo, an agent, a branch switch. A page whose save the server
 * has not answered yet stays where the editor put it; the push after the answer brings it.
 */
export const applyLayout = (canvas: string, pushed: CanvasLayout) => {
  const editor = useEditor.getState();
  if (canvas !== editor.canvas) {
    return;
  }
  asSaved.set(canvas, pushed);
  const layout = withSaving(canvas, pushed);
  useEditor.setState({
    frames: withGesture(
      computeFrames(pagesOfCanvas(canvas), layout),
      editor.frames
    ),
    layout,
  });
};

/**
 * The page canvas's frames, pages, their views and the nodes beside the pages alike: what fits,
 * zooms and drops look at there.
 */
export const pageCanvasFrames = (): Record<string, Box> =>
  framesOnCanvas(
    useEditor.getState(),
    useDocuments.getState().docs,
    currentBreakpoints()
  );

/** `pageCanvasFrames` from the editor's state, documents and breakpoints given, for a hook to follow. */
export const framesOnCanvas = (
  editor: Pick<EditorState, "canvas" | "frames" | "held" | "sizes">,
  docs: Parameters<typeof canvasNodes>[0],
  breakpoints: readonly Breakpoint[]
): Record<string, Box> => {
  const { frames, held, sizes, canvas } = editor;
  const out: Record<string, Box> = { ...frames };
  for (const node of canvasNodes(docs, canvas)) {
    const frame = nodeFrameOf(node.id);
    out[frame] = {
      ...nodeFrameLayout(node, sizes[frame], breakpoints),
      ...held[frame],
    };
  }
  return out;
};

/** What a canvas draws every page in (`CanvasLayout.defaults`): the open one's, or the server's. */
export const canvasDefaults = async (canvas: string) => {
  const { canvas: open, layout } = useEditor.getState();
  if (canvas === open) {
    return layout.defaults;
  }
  if (canvas === "") {
    return;
  }
  return (await api().request("canvas.get", { canvas })).defaults;
};
