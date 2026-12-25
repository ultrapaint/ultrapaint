/**
 * Where frames go on a canvas: a page's frame, the views drawn beside it (ADR 0011), a page the
 * layout does not place yet, and a page's family, which moves and goes with it. The server's
 * pages, the MCP tools and the editor place frames by it, so a frame lands where the editor
 * draws it and never on another page or its views.
 */
import { basePathOf } from "@ultrapaint/shared/route";
import {
  type FrameLayout,
  type FrameView,
  presetSize,
  type ViewportPreset,
} from "./pages.ts";
import { themeWord } from "./themes.ts";

/** Room between two frames on a canvas, and between a page's frame and its views. */
export const FRAME_GAP = 80;

/**
 * One cell of the canvas's grid, in canvas pixels: what the editor snaps to and draws, and what a
 * frame an agent places is rounded to.
 */
export const GRID = 8;

/** The line of the grid nearest to `value`. */
export const onGrid = (value: number, grid = GRID) =>
  // `|| 0`: a value just left of zero would land on -0.
  Math.round(value / grid) * grid || 0;

/** A box on the canvas, in the canvas's own coordinates. */
export interface Box {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

type Frames = Readonly<Record<string, FrameLayout>>;

/** What a page no layout places is drawn at: the desktop's size. */
const UNPLACED = { ...presetSize.desktop, preset: "desktop" } as const;

/** A page's frame and its views, each a box on the canvas: a view is placed from its frame. */
export const boxesOf = (frame: FrameLayout): Box[] => [
  { height: frame.height, width: frame.width, x: frame.x, y: frame.y },
  ...(frame.views ?? []).map((v) => ({
    height: v.height,
    width: v.width,
    x: frame.x + v.x,
    y: frame.y + v.y,
  })),
];

/** Where a frame ends on the right, with the views drawn beside it. */
export const frameRight = (frame: FrameLayout) =>
  Math.max(...boxesOf(frame).map((b) => b.x + b.width));

/** Where a frame ends at the bottom, with the views drawn under it. */
export const frameBottom = (frame: FrameLayout) =>
  Math.max(...boxesOf(frame).map((b) => b.y + b.height));

/** The box a frame takes on the canvas with its views. */
export const boundsOf = (frame: FrameLayout): Box => {
  const boxes = boxesOf(frame);
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    height: frameBottom(frame) - y,
    width: frameRight(frame) - x,
    x,
    y,
  };
};

/** Whether two boxes are closer than the gap: one placed there would crowd the other. */
const crowds = (a: Box, b: Box) =>
  a.x < b.x + b.width + FRAME_GAP &&
  b.x < a.x + a.width + FRAME_GAP &&
  a.y < b.y + b.height + FRAME_GAP &&
  b.y < a.y + a.height + FRAME_GAP;

/** Whether two boxes share some of the canvas; boxes that only touch do not. */
const intersects = (a: Box, b: Box) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/**
 * The frames each moved frame lies over, where every frame is: a frame or one of its views over
 * another frame or one of that frame's views. Frames closer than `FRAME_GAP` without touching are
 * not over each other, as a person may place them by hand. A moved frame with nothing under it
 * has no key.
 */
export const overlapsOf = (
  frames: Frames,
  moved: readonly string[]
): Record<string, string[]> => {
  const over: Record<string, string[]> = {};
  for (const key of moved) {
    const frame = frames[key];
    if (!frame) {
      continue;
    }
    const mine = boxesOf(frame);
    const under = Object.entries(frames)
      .filter(
        ([other, f]) =>
          other !== key &&
          boxesOf(f).some((box) => mine.some((m) => intersects(m, box)))
      )
      .map(([other]) => other);
    if (under.length > 0) {
      over[key] = under;
    }
  }
  return over;
};

/**
 * A new frame on a canvas: at the top, to the right of every frame and its views, so it lands on
 * none. The first is at the origin.
 */
export const placeFrame = (
  frames: Frames,
  frame: Omit<FrameLayout, "x" | "y">
): FrameLayout => {
  const placed = Object.values(frames);
  const x =
    placed.length === 0 ? 0 : Math.max(...placed.map(frameRight)) + FRAME_GAP;
  return { ...frame, x, y: 0 };
};

/**
 * A frame at the spot it asks for, by a page it is drawn from (a copy beside its page, a state
 * across from it), when neither it nor its views crowd a frame or view there;
 * else where `placeFrame` puts a new frame, past everything.
 */
export const placeFrameAt = (
  frames: Frames,
  frame: FrameLayout
): FrameLayout => {
  const others = Object.values(frames).flatMap(boxesOf);
  const crowded = boxesOf(frame).some((box) =>
    others.some((other) => crowds(box, other))
  );
  return crowded ? placeFrame(frames, frame) : frame;
};

/**
 * Every page's frame as the editor draws it, by the page's path: the one the layout saves, and
 * for a page it does not, the desktop's size in a row to the right of the saved ones, in the
 * pages' order.
 */
export const canvasFrames = (
  paths: readonly string[],
  saved: Frames
): Record<string, FrameLayout> => {
  const frames: Record<string, FrameLayout> = {};
  for (const path of paths) {
    const frame = saved[path];
    if (frame) {
      frames[path] = frame;
    }
  }
  for (const path of paths) {
    frames[path] ??= placeFrame(frames, UNPLACED);
  }
  return frames;
};

/**
 * The layout's frames with every page of `paths` where the editor draws it: what a step that
 * saves a frame saves, and places it against. A page with no frame saved is drawn after the saved
 * ones, so a frame saved without it would make it jump; saved where it is drawn, it stays
 * (UP-171, as `set_frame`'s moves do, ADR 0003).
 */
export const pinnedFrames = (
  paths: readonly string[],
  saved: Frames
): Record<string, FrameLayout> => ({
  ...saved,
  ...canvasFrames(paths, saved),
});

/**
 * Frames brought into a canvas from another, by key, in turn: each at the place it had when it
 * and its views lie over nothing there, those placed before it counted; else where `placeFrame`
 * puts a new frame, past everything.
 */
export const placeArrivals = (
  frames: Frames,
  arriving: Readonly<Record<string, FrameLayout>>
): Record<string, FrameLayout> => {
  const placed: Record<string, FrameLayout> = {};
  for (const [key, frame] of Object.entries(arriving)) {
    const around = { ...frames, ...placed };
    placed[key] =
      overlapsOf({ ...around, [key]: frame }, [key])[key] === undefined
        ? frame
        : placeFrame(around, frame);
  }
  return placed;
};

/** Whether two boxes share some of the canvas's height: they are on one row. */
const sameRow = (a: Box, b: Box) =>
  a.y < b.y + b.height && b.y < a.y + a.height;

/** A frame's own box, without its views. */
const frameBox = (f: FrameLayout): Box => ({
  height: f.height,
  width: f.width,
  x: f.x,
  y: f.y,
});

/**
 * The frames on `key`'s row from `from` on, each by its bounds: those whose frame shares some
 * height with `key`'s, and whose bounds start at or past `from`. A frame placed a few pixels off
 * level is on the row.
 */
const rowFrom = (
  frames: Frames,
  key: string,
  from: number
): Record<string, Box> => {
  const frame = frames[key];
  if (!frame) {
    return {};
  }
  const row = frameBox(frame);
  return Object.fromEntries(
    Object.entries(frames).flatMap(([other, f]) => {
      const bounds = boundsOf(f);
      return other !== key && sameRow(row, frameBox(f)) && bounds.x >= from
        ? [[other, bounds] as const]
        : [];
    })
  );
};

/** The frames `by` moves, each moved right by its distance. */
const slidBy = (
  frames: Frames,
  by: Readonly<Record<string, number>>
): Record<string, FrameLayout> =>
  Object.fromEntries(
    Object.entries(by).flatMap(([key, distance]) => {
      const f = frames[key];
      return f ? [[key, { ...f, x: f.x + distance }] as const] : [];
    })
  );

/**
 * The frame a new frame beside `source` goes after (UP-171): the source, or the last of the run
 * of frames that follow it on its row, the next one each time, while each is one of `after` (its
 * states, the frames this turn put after it).
 */
export const anchorOf = (
  frames: Frames,
  source: string,
  after: readonly string[]
): string => {
  let anchor = source;
  const seen = new Set([source]);
  for (let frame = frames[anchor]; frame; frame = frames[anchor]) {
    const [next] = Object.keys(rowFrom(frames, source, frameRight(frame)))
      .filter((key) => !seen.has(key))
      .sort((a, b) => (frames[a]?.x ?? 0) - (frames[b]?.x ?? 0));
    if (!(next && after.includes(next))) {
      break;
    }
    anchor = next;
    seen.add(anchor);
  }
  return anchor;
};

/**
 * A new frame `key` right beside `anchor` (UP-171): a gap past its bounds, level with its top,
 * on the grid. The frames on the anchor's row past it slide right just far enough to fit it,
 * each with its views, by one distance, so they keep their order and gaps (`roomFor`); frames on
 * other rows stay. When the new frame or one slid would still lie over a frame, nothing slides
 * and the new frame goes where `placeFrame` puts it, past everything.
 */
export const placeBeside = (
  frames: Frames,
  anchor: string,
  key: string,
  frame: Omit<FrameLayout, "x" | "y">
): { frame: FrameLayout; slid: Record<string, FrameLayout> } => {
  const at = frames[anchor];
  const past = { frame: placeFrame(frames, frame), slid: {} };
  if (!at) {
    return past;
  }
  const placed: FrameLayout = {
    ...frame,
    x: onGrid(frameRight(at) + FRAME_GAP),
    y: at.y,
  };
  const slid = slidBy(
    frames,
    roomFor(boundsOf(placed), rowFrom(frames, anchor, frameRight(at)))
  );
  const over = overlapsOf({ ...frames, ...slid, [key]: placed }, [
    key,
    ...Object.keys(slid),
  ]);
  return Object.keys(over).length > 0 ? past : { frame: placed, slid };
};

/**
 * A state's frame (ADR 0017): at the end of its page's row, level with the page, a gap past every
 * frame on the row; past everything when it or its views would crowd a frame there.
 */
export const placeAtRowEnd = (
  frames: Frames,
  page: string,
  frame: Omit<FrameLayout, "x" | "y">
): FrameLayout => {
  const base = frames[page];
  if (!base) {
    return placeFrame(frames, frame);
  }
  const row = Object.values(rowFrom(frames, page, Number.NEGATIVE_INFINITY));
  const end = Math.max(frameRight(base), ...row.map((b) => b.x + b.width));
  return placeFrameAt(frames, { ...frame, x: end + FRAME_GAP, y: base.y });
};

/**
 * Room made on its row for a frame `key` sized to `grown` (UP-171): when its bounds come to lie
 * over a frame on its row past it, that frame and the ones after it slide right by one distance,
 * as `placeBeside` makes room. `fixed` frames (those a call places itself) never slide: `onto`
 * names those a slid frame would lie over. When a slid frame would lie over any other frame,
 * nothing slides. A frame that shrinks, or grows over nothing, moves nothing, and frames of other
 * rows never move: its row is read before it grows, so a frame made taller slides no row below.
 */
export const roomForGrown = (
  frames: Frames,
  key: string,
  grown: FrameLayout,
  fixed: readonly string[]
): { onto: string[]; slid: Record<string, FrameLayout> } => {
  const before = frames[key];
  const none = { onto: [], slid: {} };
  if (!before) {
    return none;
  }
  const after = { ...frames, [key]: grown };
  // Its row as it was: a frame made taller does not join the row below.
  const row = Object.fromEntries(
    Object.entries(rowFrom(frames, key, boundsOf(before).x)).filter(
      ([other]) => !fixed.includes(other)
    )
  );
  const block = boundsOf(grown);
  if (!Object.values(row).some((box) => intersects(block, box))) {
    return none;
  }
  const slid = slidBy(after, roomFor(block, row));
  const over = overlapsOf({ ...after, ...slid }, Object.keys(slid));
  const onto = [
    ...new Set(
      Object.values(over)
        .flat()
        .filter((other) => fixed.includes(other))
    ),
  ];
  if (onto.length > 0) {
    return { onto, slid: {} };
  }
  return Object.keys(over).length > 0 ? none : { onto: [], slid };
};

/**
 * The frame the editor draws a page of `paths` in: its saved one, or where `canvasFrames` puts
 * it, after the others when the list does not have it yet.
 */
export const drawnFrame = (
  paths: readonly string[],
  saved: Frames,
  path: string
): FrameLayout =>
  canvasFrames(paths.includes(path) ? paths : [...paths, path], saved)[path] ??
  placeFrame(saved, UNPLACED);

/** A view asked for: a width, or a width in a theme of the design system (ADR 0011). */
export type ViewAsked =
  | number
  | { readonly theme?: string | undefined; readonly width: number };

const askedOf = (asked: ViewAsked) =>
  typeof asked === "number" ? { theme: undefined, width: asked } : asked;

/** What a frame is sized to: a preset, pixels, its views, and the theme it is drawn in. */
export interface FrameSize {
  readonly height?: number | undefined;
  readonly preset?: Exclude<ViewportPreset, "custom"> | undefined;
  /** The page's own theme (ADR 0011); null takes it off, for its canvas's; kept when absent. */
  readonly theme?: string | null | undefined;
  /**
   * The views it is drawn in, side by side: each at a width, or a width in a theme. Its views stay
   * as they are when absent; given as widths alone, its views in a theme stay too.
   */
  readonly views?: readonly ViewAsked[] | undefined;
  readonly width?: number | undefined;
}

/**
 * The views asked, with the frame's views in a theme after them when the views asked are widths
 * alone: widths set the views at widths, and leave those in a theme (ADR 0011) as they are, so a
 * caller that knows nothing of themes takes none away.
 */
const withThemeViews = (
  asked: readonly ViewAsked[],
  before: readonly FrameView[]
): readonly ViewAsked[] =>
  asked.some((a) => askedOf(a).theme !== undefined)
    ? asked
    : [
        ...asked,
        ...before.flatMap((v) =>
          v.theme === undefined ? [] : [{ theme: v.theme, width: v.width }]
        ),
      ];

/**
 * The frame sized as asked, where it is: the preset's size or its own, the pixels given over
 * either. It keeps its preset unless pixels are given, which make it custom; its views are the
 * ones given (with its views in a theme, when they are widths alone), or those it has; its
 * theme the one given, none for null, or its own.
 */
export const sizeFrame = (frame: FrameLayout, size: FrameSize): FrameLayout => {
  const base = size.preset ? presetSize[size.preset] : frame;
  const height = size.height ?? base.height;
  const width = size.width ?? base.width;
  const views = size.views
    ? viewsAt(
        withThemeViews(size.views, frame.views ?? []),
        frame.views ?? [],
        {
          height,
          width,
        }
      )
    : frame.views;
  const { theme: had, views: _, ...rest } = frame;
  const theme = size.theme === undefined ? had : (size.theme ?? undefined);
  return {
    ...rest,
    ...(theme !== undefined && { theme }),
    height,
    preset:
      size.width === undefined && size.height === undefined
        ? (size.preset ?? frame.preset)
        : "custom",
    ...(views && views.length > 0 && { views }),
    width,
  };
};

/**
 * A view's id, told apart from the page's other views: its width (`w390`, then `w390-2`), with
 * its theme's word when it has one (`w390-dark`), and the theme's word alone for a view at the
 * page's own width (`dark`).
 */
export const viewIdFor = (
  width: number,
  taken: readonly { readonly id: string }[],
  options: {
    readonly pageWidth?: number | undefined;
    readonly theme?: string | undefined;
  } = {}
): string => {
  const rounded = Math.round(width);
  const word = options.theme === undefined ? "" : themeWord(options.theme);
  let base = `w${rounded}`;
  if (word !== "") {
    base = rounded === options.pageWidth ? word : `${base}-${word}`;
  }
  let id = base;
  for (let n = 2; taken.some((v) => v.id === id); n += 1) {
    id = `${base}-${n}`;
  }
  return id;
};

/**
 * A page's views as asked, side by side to the right of its frame: one it had at the same width
 * and in the same theme keeps its id and its height, a new one is as tall as the frame.
 */
export const viewsAt = (
  asked: readonly ViewAsked[],
  before: readonly FrameView[],
  frame: { readonly height: number; readonly width: number }
): FrameView[] => {
  // The views kept, matched first, so a new one never takes the id of one kept after it.
  const wanted = asked.map(askedOf);
  const kept: (FrameView | undefined)[] = [];
  for (const { theme, width } of wanted) {
    const rounded = Math.round(width);
    kept.push(
      before.find(
        (v) => v.width === rounded && v.theme === theme && !kept.includes(v)
      )
    );
  }
  const views: FrameView[] = [];
  const taken = kept.filter((v): v is FrameView => v !== undefined);
  let x = frame.width;
  wanted.forEach(({ theme, width }, i) => {
    const rounded = Math.round(width);
    const had = kept[i];
    x += FRAME_GAP;
    views.push({
      height: had?.height ?? frame.height,
      id:
        had?.id ??
        viewIdFor(rounded, [...taken, ...views], {
          pageWidth: frame.width,
          theme,
        }),
      ...(theme !== undefined && { theme }),
      width: rounded,
      x,
      y: 0,
    });
    x += rounded;
  });
  return views;
};

/**
 * Where a new view of a page goes, counted from its frame: to the right of the frame and of its
 * views; below them when another page or its views are there, and further down until nothing is
 * in the way. `frames` are the canvas's pages' frames, the page's under `page`.
 */
export const placeView = (
  frames: Frames,
  page: string,
  size: { readonly height: number; readonly width: number }
): { x: number; y: number } => {
  const frame = frames[page];
  if (!frame) {
    return { x: 0, y: 0 };
  }
  const others = Object.entries(frames).flatMap(([key, f]) =>
    key === page ? [] : boxesOf(f)
  );
  const blocking = (spot: Box) => others.filter((b) => crowds(spot, b));
  let box: Box = { ...size, x: frameRight(frame) + FRAME_GAP, y: frame.y };
  if (blocking(box).length === 0) {
    return { x: box.x - frame.x, y: 0 };
  }
  box = { ...size, x: frame.x, y: frameBottom(frame) + FRAME_GAP };
  for (let found = blocking(box); found.length > 0; found = blocking(box)) {
    box = {
      ...box,
      y: Math.max(...found.map((b) => b.y + b.height)) + FRAME_GAP,
    };
  }
  return { x: box.x - frame.x, y: box.y - frame.y };
};

/**
 * Room made for a block on the canvas by shifting what is in the way, never drawing over it
 * (ADR 0021): every box that crowds the block moves right, past it, by one distance, so the
 * boxes that move keep their places among themselves; a box to the right of one that moves, and
 * that the moved one would crowd, moves with it. Returns how far each box that moves goes, by
 * its key; the others stay.
 */
export const roomFor = (
  block: Box,
  boxes: Readonly<Record<string, Box>>
): Record<string, number> => {
  const entries = Object.entries(boxes);
  const inWay = entries.filter(([, box]) => crowds(block, box));
  if (inWay.length === 0) {
    return {};
  }
  const by = Math.max(
    ...inWay.map(([, box]) => block.x + block.width + FRAME_GAP - box.x)
  );
  const moved = new Map(inWay);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [key, box] of entries) {
      const pushed =
        !moved.has(key) &&
        [...moved.values()].some(
          (m) => box.x >= m.x && crowds({ ...m, x: m.x + by }, box)
        );
      if (pushed) {
        moved.set(key, box);
        grew = true;
      }
    }
  }
  return Object.fromEntries([...moved.keys()].map((key) => [key, by]));
};

/**
 * A page's family: the pages of its canvas drawn from the same base page, the base with its
 * states (ADR 0017). They are named after the base, and move and go with it.
 */
export const familyOf = <
  P extends { readonly canvas: string; readonly path: string },
>(
  pages: readonly P[],
  page: { readonly canvas: string; readonly path: string }
): P[] => {
  const base = basePathOf(page.path);
  return pages.filter(
    (p) => p.canvas === page.canvas && basePathOf(p.path) === base
  );
};

/**
 * The theme a frame of a page is drawn in (ADR 0011): its view's, else the page's, else the
 * canvas's (`defaults.theme`); undefined when none names one, which the preview draws in the design
 * system's default (`defaultTheme`).
 * Given the design system's themes, a view or a page set to one it does not have is drawn in its
 * default, the first; the canvas's own is drawn as it is named, as it always was. The canvas, the
 * pictures and the page PNGs all ask here, so a frame is in one theme wherever it is drawn.
 */
export const frameThemeOf = (
  frame: Pick<FrameLayout, "theme" | "views"> | undefined,
  view: string | null,
  canvas: string | undefined,
  themes?: readonly string[]
): string | undefined => {
  const own = ownThemeOf(frame, view);
  if (own === undefined) {
    return canvas;
  }
  return themes === undefined || themes.includes(own) ? own : themes[0];
};

/**
 * The theme a view or a page is set to itself: the view's, else the page's; undefined when it
 * follows its canvas. A picture taken without the editor's canvas at hand is drawn in it, over
 * the canvas's (`ScreenshotRequest.theme`).
 */
export const ownThemeOf = (
  frame: Pick<FrameLayout, "theme" | "views"> | undefined,
  view: string | null
): string | undefined =>
  (view === null ? undefined : viewOf(frame, view)?.theme) ?? frame?.theme;

/**
 * What a picture of a page is drawn at (ADR 0011): its saved frame, or the desktop's size for a
 * page with none, and its own theme (`ownThemeOf`); a view's at `width`, the one view drawn
 * there, when a width other than the frame's is asked and one view alone is drawn at it.
 */
export const pictureFrameOf = (
  saved: FrameLayout | undefined,
  width?: number
): {
  frame: Pick<FrameLayout, "height" | "width">;
  theme: string | undefined;
} => {
  const frame = saved ?? presetSize.desktop;
  const there =
    width === undefined || width === frame.width
      ? []
      : (saved?.views ?? []).filter((v) => v.width === width);
  const [view] = there;
  return {
    frame,
    theme: ownThemeOf(saved, there.length === 1 && view ? view.id : null),
  };
};

/**
 * The theme a view or a page is set to that the design system's `themes` do not have, which is
 * drawn in their default (`frameThemeOf`); undefined when it has none of its own, or one there is.
 */
export const goneThemeOf = (
  frame: Pick<FrameLayout, "theme" | "views"> | undefined,
  view: string | null,
  themes: readonly string[]
): string | undefined => {
  const own = ownThemeOf(frame, view);
  return own === undefined || themes.includes(own) ? undefined : own;
};

const viewOf = (
  frame: Pick<FrameLayout, "views"> | undefined,
  view: string
): FrameView | undefined => frame?.views?.find((v) => v.id === view);

/**
 * Whether a page is drawn at more than one width: a view at another width than its frame's. A
 * view in another theme at the page's width draws the page at its one width, so an edit there
 * still lands as on a page without views (ADR 0011).
 */
export const drawnAtWidths = (
  frame: Pick<FrameLayout, "views" | "width"> | undefined
): boolean => (frame?.views ?? []).some((v) => v.width !== frame?.width);
