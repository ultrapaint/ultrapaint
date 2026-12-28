/**
 * A thing's variations laid out beside its page (ADR 0021), while they are open: each drawn
 * straight on the canvas background, with no card around it (a part of a page, or a component's
 * main tree, on its theme's paper where that theme or the editor is dark, ADR 0011), its name and
 * what it varied over it, the one in use marked. A click shows it in the preview, the thing in its page. Opening them fits the camera to
 * the page and its variations. After them, an agent's takes still coming are placeholders in its
 * colour, and those that failed red boxes with Try again. They never lie over anything: what is in
 * their way is drawn aside while they are open (ADR 0021). The rest of the canvas fades back under
 * them, and a press on it closes them.
 */
import type { Box } from "@ultrapaint/contracts/canvas-layout";
import { componentOfDoc } from "@ultrapaint/contracts/components";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { PageDefaults } from "@ultrapaint/contracts/pages";
import type { Rect as FrameRect } from "@ultrapaint/contracts/preview";
import { defaultTheme, isDarkTheme } from "@ultrapaint/contracts/themes";
import type {
  Variation,
  VariationRound,
} from "@ultrapaint/contracts/variations";
import { resolveAtBreakpoint } from "@ultrapaint/design-document/breakpoints";
import { paperIn } from "@ultrapaint/design-document/paper";
import { findNode } from "@ultrapaint/design-document/tree";
import { ArrowLeft } from "lucide-react";
import {
  memo,
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { useShallow } from "zustand/react/shallow";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { tryAgain } from "../lib/ask-variations.ts";
import { zoomToBoxes } from "../state/camera.ts";
import { useComponents } from "../state/components.ts";
import { useBreakpoints, useDesignSystem } from "../state/design-system.ts";
import { canvasNodes, drawnRootOf, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { frameRefOf, ownWidthOf, pageOfRef } from "../state/frame-ref.ts";
import {
  framesOnCanvas,
  nodeFrameLayout,
  useFrameDefaults,
} from "../state/page-layout.ts";
import { useAgentSweeps } from "../state/preferences.ts";
import { useFrameBreakpoint } from "../state/selection.ts";
import { useTheme } from "../state/theme.ts";
import {
  besideBoxes,
  besideRoom,
  clickUndone,
  clickVariation,
  closeOnSelecting,
  closeVariations,
  type OpenVariations,
  openSet,
  partInPreview,
  partShown,
  putPartInPreview,
  rootOfDocument,
  selectPart,
  setRoom,
  sizedAsInPage,
  takesOfOpen,
  useVariations,
  variationFrameOf,
} from "../state/variations.ts";
import { onScreen, screenPx, UNZOOM } from "./camera.ts";
import { pansAnywhere } from "./canvas-ground.tsx";
import { frameOf, useFrameDrawing } from "./editor-frame.ts";
import { FrameHeader, HEADER_GAP, HEADER_NAME } from "./frame.tsx";
import { pageRequest } from "./page-request.ts";
import { PreviewSurface } from "./preview-surface.tsx";
import { CHOOSING_LIFT } from "./variation-preview.tsx";

/** The heights its variations were drawn at, by variation, from those told by frame. */
const heightsOf = (
  open: OpenVariations,
  ids: readonly string[],
  byFrame: Readonly<Record<string, number>>
): Record<string, number> =>
  Object.fromEntries(
    ids.flatMap((id) => {
      const height = byFrame[variationFrameOf(open, id)];
      return height === undefined ? [] : [[id, height]];
    })
  );

/**
 * What each variation varied, said over it once: a variation that varied what one before it
 * said (three takes on "Colour of the page") leaves it to that one.
 */
export const variedOnce = (
  variations: readonly Variation[]
): Record<string, string | undefined> => {
  const said = new Set<string>();
  return Object.fromEntries(
    variations.map((v) => {
      if (!v.varied || said.has(v.varied)) {
        return [v.id, undefined];
      }
      said.add(v.varied);
      return [v.id, v.varied];
    })
  );
};

/** The box of the frame the preview is drawn in, on the canvas: a page's, or a node's beside them. */
const useFrameBox = (frameId: string | null): Box | null => {
  const page = useEditor((s) => (frameId ? s.frames[frameId] : undefined));
  const size = useEditor((s) => (frameId ? s.sizes[frameId] : undefined));
  const canvas = useEditor((s) => s.canvas);
  const breakpoints = useBreakpoints();
  const ref = frameId ? frameRefOf(frameId) : null;
  const node = useDocuments((s) =>
    ref?.kind === "node"
      ? canvasNodes(s.docs, canvas).find((n) => n.id === ref.node)
      : undefined
  );
  if (page) {
    return page;
  }
  return node ? nodeFrameLayout(node, size, breakpoints) : null;
};

/**
 * What the variations are drawn in, the page's or the board's they lie beside (ADR 0011). `themed`,
 * beside a page they are a part of or a board: a text of theirs that names no colour is in the
 * canvas's own, else the theme's, and in a dark theme they lie on its `paper`, also where the page has a fill, as in a
 * chat's picture of an element. In a light one they lie on the canvas's ground while the editor is
 * light too, and on white paper while it is dark, where their dark text would be lost.
 */
const useDrawnBeside = (
  /** What the board they lie beside is drawn in; undefined beside a page. */
  board: PageDefaults | undefined,
  /** The page's frame they lie beside; null beside a board. */
  frame: string | null,
  /** They are pages, laid out whole, which draw their own paper. */
  isPage: boolean
) => {
  const designSystem = useDesignSystem((s) => s.designSystem);
  const ofPage = useFrameDefaults(frame);
  const defaults = board ?? ofPage;
  const inPage = frame !== null && pageOfRef(frameRefOf(frame)) !== null;
  const themed = board !== undefined || (inPage && !isPage);
  const theme = defaults?.theme ?? defaultTheme(designSystem);
  const editorDark = useTheme((s) => s.resolved === "dark");
  const paper =
    themed && (editorDark || isDarkTheme(theme))
      ? paperIn(designSystem, theme)
      : undefined;
  return { defaults, paper, themed };
};

/** One variation, drawn as wide as the thing, at the canvas's zoom. */
const VariationFrame = memo(
  ({
    at,
    box,
    defaults,
    frameId,
    inUse,
    inPage,
    onHeight,
    page,
    pageWidth,
    paper,
    shown,
    sized,
    themed,
    tree,
    variation,
    varied,
  }: {
    /** The breakpoint its page is drawn at, which a part is drawn at too. */
    at: string | null;
    box: Box;
    /** What the page or the board it is beside is drawn in, in that frame's theme (ADR 0011). */
    defaults: PageDefaults | undefined;
    frameId: string;
    /** The thing's size in its page, which a part is drawn at. */
    inPage: { readonly height: number; readonly width: number };
    inUse: boolean;
    /** Tells the height it is drawn at, by its frame. */
    onHeight: (frame: string, height: number) => void;
    /** It is a whole page, drawn at the page's width. */
    page: boolean;
    /** The width whose breakpoint it is drawn at: its page's, or the own one of a canvas's node. */
    pageWidth: number;
    /** The paper under it (`useDrawnBeside`); none on the canvas's own ground. */
    paper: string | undefined;
    shown: boolean;
    /** It is a part of its page, drawn at the thing's width there. */
    sized: boolean;
    /** Its texts that name no colour are in its page's or board's (`useDrawnBeside`). */
    themed: boolean;
    tree: DesignNode | null;
    variation: Variation;
    /** What it varied, said over it; none where a variation before it said the same. */
    varied: string | undefined;
  }) => {
    const designSystem = useDesignSystem((s) => s.designSystem);
    const breakpoints = useBreakpoints();
    const canvas = useEditor((s) => s.canvas) ?? "";
    // A part is drawn as its parent sizes it in its page; a page fills its own.
    const { height, width } = inPage;
    const root = useMemo(
      () =>
        tree && sized
          ? // Sized as its breakpoint has it: a height that fills there is drawn at its height.
            sizedAsInPage(resolveAtBreakpoint(tree, breakpoints, at), {
              height,
              width,
            })
          : tree,
      [tree, sized, height, width, breakpoints, at]
    );
    useFrameDrawing(
      frameId,
      useMemo(
        () =>
          pageRequest({
            defaults,
            designSystem,
            mode: page ? "page" : "fit",
            onPaper: themed,
            root,
            // A part is drawn at its page's breakpoint, as the page draws it.
            width: pageWidth,
          }),
        [defaults, designSystem, page, root, pageWidth, themed]
      )
    );
    const listeners = useMemo(
      () => ({
        size: (size: { height: number; width: number }) =>
          onHeight(frameId, size.height),
      }),
      [onHeight, frameId]
    );
    return (
      <div
        className="absolute"
        data-variation={variation.id}
        style={{
          background: paper,
          height: box.height,
          left: box.x,
          outline: shown ? `${screenPx(2)} solid var(--selection)` : undefined,
          top: box.y,
          width: box.width,
        }}
      >
        <VariationHeader
          inUse={inUse}
          name={variation.name}
          varied={varied}
          width={box.width}
        />
        <PreviewSurface
          canvas={canvas}
          // A page fills the box it is drawn in, as its frame does; a part is as big as it draws.
          className={cn(
            "absolute top-0 left-0",
            page ? "overflow-hidden" : "w-max"
          )}
          frameId={frameId}
          listeners={listeners}
          stillAsPicture
          // One wider than the thing has its paper as far as it draws.
          style={
            page
              ? { height: box.height, width: box.width }
              : { background: paper }
          }
          title={variation.name}
        />
        <button
          aria-label={`Show ${variation.name}`}
          aria-pressed={shown}
          className="absolute inset-0 h-full w-full cursor-default outline-none"
          onClick={(e) => clickVariation(variation.id, e.detail)}
          onDoubleClick={(e) => pickPart(e, frameId, box.width, variation.id)}
          onPointerDown={(e) => e.stopPropagation()}
          type="button"
        />
        <PartChrome frameId={frameId} variation={variation} />
      </div>
    );
  }
);
VariationFrame.displayName = "VariationFrame";

/**
 * What is said over a variation, at its size on screen at any zoom: its name, In use beside the
 * one in use, and under them what it varied. Each line is cut short with an ellipsis at the
 * variation's width, never under another line or another variation (ADR 0021), and says itself
 * whole in its tooltip. The room over its row holds both lines (`roomOver`).
 */
const VariationHeader = ({
  inUse,
  name,
  varied,
  width,
}: {
  inUse: boolean;
  name: string;
  varied: string | undefined;
  /** The variation's width, on the canvas. */
  width: number;
}) => (
  <div
    className="pointer-events-none absolute left-0 flex flex-col font-body-small *:pointer-events-auto"
    data-variation-header=""
    style={{
      bottom: `calc(100% + ${screenPx(HEADER_GAP)})`,
      transform: UNZOOM,
      transformOrigin: "bottom left",
      width: onScreen(width),
    }}
  >
    <span className="flex h-6 min-w-0 items-center gap-1.5">
      <span className="min-w-0 truncate text-foreground" title={name}>
        {name}
      </span>
      {inUse ? (
        // Filled a step off the canvas, which shares the badge's own fill in the light theme.
        <Badge className="shrink-0 bg-foreground/8">In use</Badge>
      ) : null}
    </span>
    {varied ? (
      <span className="truncate text-muted-foreground" title={varied}>
        {varied}
      </span>
    ) : null}
  </div>
);

/**
 * A double-click inside a variation selects one of its parts, as on the canvas: the outermost
 * under the pointer below its root, then one deeper with each double-click on the part selected.
 */
const pickPart = (
  e: ReactMouseEvent<HTMLElement>,
  frameId: string,
  width: number,
  variation: string
) => {
  const rect = e.currentTarget.getBoundingClientRect();
  const scale = rect.width / width || 1;
  const hits = frameOf(frameId).hitTest(
    (e.clientX - rect.left) / scale,
    (e.clientY - rect.top) / scale
  );
  // Under the pointer, the part one deeper than the one selected; else the outermost below the root.
  const part = useVariations.getState().open?.part;
  const at = part?.variation === variation ? hits.indexOf(part.node) : -1;
  const node = at < 0 ? (hits[1] ?? hits[0]) : (hits[at + 1] ?? hits[at]);
  // The double-click's clicks showed the variation: the preview goes back to what it was.
  clickUndone();
  if (node !== undefined) {
    selectPart({ node, variation });
  }
};

/**
 * The part selected in this variation: outlined, with the arrow on its edge, pointing at the page,
 * that puts it in the preview (Use in preview, or Add to preview where the preview lacks it), or
 * says why it cannot.
 */
const PartChrome = ({
  frameId,
  variation,
}: {
  frameId: string;
  variation: Variation;
}) => {
  const part = useVariations((s) =>
    s.open?.part?.variation === variation.id ? s.open.part : null
  );
  const open = useVariations((s) => s.open);
  const set = useVariations(openSet);
  // Worked out once per change: each put makes a tree of its own.
  const put = useMemo(
    () => (part && open && set ? partInPreview(open, set, part) : null),
    [part, open, set]
  );
  // Where the part is drawn, by the part it was measured for: measured once it is selected and
  // again as the frame draws.
  const [measured, setMeasured] = useState<{
    readonly node: string;
    readonly rect: FrameRect | null;
  } | null>(null);
  useEffect(() => {
    if (!part) {
      return;
    }
    const measure = () =>
      setMeasured({
        node: part.node,
        rect: frameOf(frameId).measure([part.node])[part.node] ?? null,
      });
    measure();
    return frameOf(frameId).listen({ rendered: measure, size: measure });
  }, [frameId, part]);
  const rect = measured?.node === part?.node ? (measured?.rect ?? null) : null;
  if (!(part && rect)) {
    return null;
  }
  // A part of the variation the preview shows whole has nowhere else to go: no arrow.
  const shownWhole = open !== null && partShown(open, part);
  const label = put?.how === "use" ? "Use in preview" : "Add to preview";
  return (
    <div
      className="pointer-events-none absolute"
      data-part={part.node}
      style={{
        height: rect.height,
        left: rect.x,
        outline: `${screenPx(1.5)} solid var(--selection)`,
        top: rect.y,
        width: rect.width,
      }}
    >
      <div
        className="pointer-events-auto absolute top-0 right-full pr-1"
        hidden={shownWhole}
        style={{ transform: UNZOOM, transformOrigin: "top right" }}
      >
        {put?.tree ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label={label}
                  onClick={() => putPartInPreview(part)}
                  onPointerDown={(e) => e.stopPropagation()}
                  size="icon-sm"
                />
              }
            >
              <ArrowLeft />
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        ) : (
          // A disabled button takes no pointer: why it cannot is said beside it.
          <span className="flex items-center gap-1.5 whitespace-nowrap font-body-small text-muted-foreground">
            {put?.why}
            <Button aria-label={put?.why ?? label} disabled size="icon-sm">
              <ArrowLeft />
            </Button>
          </span>
        )}
      </div>
    </div>
  );
};

/**
 * A take an agent has not handed in: a placeholder in the agent's colour while it is made (a light
 * passing through it, or a still outline under Calm or reduced motion, `useAgentSweeps`), or a red
 * box once its turn ended without it, which asks again on a click. What it is is said over it, as
 * a variation's name is, so a small thing's box holds nothing it could spill.
 */
const TakeBox = ({
  box,
  round,
}: {
  box: Box;
  /** The round it failed in; none while it is still coming. */
  round?: VariationRound | undefined;
}) => {
  const sweeps = useAgentSweeps();
  return (
    <div
      className={cn(
        "absolute",
        round && "bg-destructive/5",
        !round &&
          sweeps &&
          "animate-agent-sweep bg-[linear-gradient(100deg,color-mix(in_srgb,var(--agent)_6%,transparent)_20%,color-mix(in_srgb,var(--agent)_18%,transparent)_45%,color-mix(in_srgb,var(--agent)_6%,transparent)_70%)] bg-size-[250%_100%]"
      )}
      data-take={round ? "failed" : "coming"}
      style={{
        height: box.height,
        left: box.x,
        outlineColor: round ? "var(--destructive)" : "var(--agent)",
        outlineStyle: round ? "solid" : "dashed",
        outlineWidth: screenPx(1.5),
        top: box.y,
        width: box.width,
      }}
    >
      <FrameHeader width={box.width}>
        {round ? (
          <>
            <button
              className={cn(HEADER_NAME, "text-destructive hover:underline")}
              onClick={() => tryAgain(round)}
              onPointerDown={(e) => e.stopPropagation()}
              type="button"
            >
              Try again
            </button>
            <span className="text-muted-foreground">Did not come back</span>
          </>
        ) : (
          <span className={cn(HEADER_NAME, "text-agent")}>Coming…</span>
        )}
      </FrameHeader>
      {round ? (
        <button
          aria-label="Try again"
          className="absolute inset-0 h-full w-full cursor-pointer"
          onClick={() => tryAgain(round)}
          onPointerDown={(e) => e.stopPropagation()}
          type="button"
        />
      ) : null}
    </div>
  );
};

/** How far the scrim reaches each way from the canvas's origin: past any canvas, at any zoom. */
const SCRIM_REACH = 1_000_000;

/**
 * The rest of the canvas while a thing's variations are open (ADR 0021): faded back under the
 * canvas's own colour, so the variations are drawn on its ground, clear of every page (ADR
 * 0147). A click on it closes them, the one in use kept, as Escape does, and selects nothing
 * under it; it pans as the canvas does. It closes on its own click, not on the press: a
 * scrim gone at the press would leave the release, and a browser's click after it, to what lies
 * under it, which would select it.
 */
const Scrim = ({ board }: { board: boolean }) => (
  <div
    aria-hidden
    className={cn(
      "fade-in-0 absolute animate-in duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:animate-none",
      board ? "bg-board/95" : "bg-canvas/95"
    )}
    data-variations-scrim=""
    onClick={() => {
      if (!pansAnywhere(useEditor.getState())) {
        closeVariations();
      }
    }}
    // The press is the scrim's, not the canvas's marquee; a pan's goes on to the canvas.
    onPointerDown={(e) => {
      if (e.button === 0 && !pansAnywhere(useEditor.getState())) {
        e.stopPropagation();
      }
    }}
    style={{
      height: 2 * SCRIM_REACH,
      left: -SCRIM_REACH,
      top: -SCRIM_REACH,
      width: 2 * SCRIM_REACH,
      zIndex: CHOOSING_LIFT.scrim,
    }}
  />
);

/** The keys of an agent's takes laid out after the variations: those coming, then those failed. */
const useTakeKeys = () => {
  const coming = useVariations((s) => takesOfOpen(s).coming);
  const failed = useVariations(useShallow((s) => takesOfOpen(s).failed));
  return useMemo(() => {
    const keys: { key: string; round?: VariationRound }[] = [];
    for (let i = 0; i < coming; i += 1) {
      keys.push({ key: `coming:${i}` });
    }
    for (const round of failed) {
      round.takes.forEach((take, i) => {
        if (take.state === "failed") {
          keys.push({ key: `failed:${round.id}:${i}`, round });
        }
      });
    }
    return keys;
  }, [coming, failed]);
};

/**
 * What is in the way of the variations laid out (`laid`) beside the thing in `frame`, drawn aside
 * while they are open and back once they close (ADR 0021): the pages, their views and the nodes
 * beside them on the page canvas, or the frames given (`boards`) on a component's board view or a Stage.
 */
const useRoomBeside = (
  boards: Readonly<Record<string, Box>> | undefined,
  frame: string | undefined,
  thing: Box | null,
  laid: Readonly<Record<string, Box>> | undefined,
  varied: ReadonlySet<string>
) => {
  const docs = useDocuments((s) => s.docs);
  const frames = useEditor((s) => s.frames);
  const held = useEditor((s) => s.held);
  const sizes = useEditor((s) => s.sizes);
  const canvas = useEditor((s) => s.canvas);
  const breakpoints = useBreakpoints();
  const around = useMemo(
    () =>
      boards ??
      framesOnCanvas({ canvas, frames, held, sizes }, docs, breakpoints),
    [boards, canvas, frames, held, sizes, docs, breakpoints]
  );
  const room =
    frame !== undefined && thing && laid
      ? besideRoom(thing, laid, varied, around, frame)
      : {};
  useLayoutEffect(() => setRoom(room));
  useLayoutEffect(() => () => setRoom({}), []);
};

/**
 * Where the frame `frame` the variations are beside is: its board's box on a board view, where
 * the view lays it out (`laidOut`), else its box on the page canvas; null when it is not there.
 */
const useBesideBox = (
  frame: string | null,
  board: { readonly box: Box; readonly frameId: string } | undefined,
  laidOut: Readonly<Record<string, Box>> | undefined
): Box | null => {
  const frameBox = useFrameBox(board || laidOut ? null : frame);
  if (frame === null) {
    return null;
  }
  if (board) {
    return frame === board.frameId ? board.box : null;
  }
  return laidOut ? (laidOut[frame] ?? null) : frameBox;
};

/**
 * The open thing's variations, beside its page on the page canvas; beside its board, `board`,
 * on a component's board view, where its main tree is drawn (ADR 0021); beside its page where a
 * Stage lays it out, `laidOut` (ADR 0012).
 */
export const VariationsBeside = ({
  board,
  laidOut,
}: {
  board?: {
    readonly box: Box;
    /** What the board is drawn in, its theme the switch's or its own. */
    readonly defaults: PageDefaults;
    readonly frameId: string;
    /** Every board of the view, by frame, which make room for the variations. */
    readonly frames: Readonly<Record<string, Box>>;
  };
  /** The page canvas's frames where a view lays them out instead, by frame: a Stage's. */
  laidOut?: Readonly<Record<string, Box>>;
}) => {
  const open = useVariations((s) => s.open);
  const set = useVariations(openSet);
  const page = useBesideBox(open?.frame ?? null, board, laidOut);
  const rect = useEditor((s) =>
    open && !board ? s.rects[open.frame]?.[open.node] : undefined
  );
  const docs = useDocuments((s) => s.docs);
  const canvas = useEditor((s) => s.canvas);
  const besidePage = board || !open ? null : open.frame;
  const at = useFrameBreakpoint(besidePage);
  const components = useComponents((s) => s.components);
  // Its frame is as wide as a breakpoint makes it; its own width says which breakpoint (ADR 0011).
  const onCanvas =
    besidePage !== null && frameRefOf(besidePage).kind === "node"
      ? drawnRootOf(docs, canvas, besidePage)
      : null;
  const docRoot = open ? rootOfDocument(docs, components, open.doc) : null;
  // By each variation's frame, which names its thing: two things' variations share ids.
  const [drawnHeights, setHeights] = useState<Record<string, number>>({});
  const onHeight = useMemo(
    () => (frame: string, height: number) =>
      setHeights((h) => (h[frame] === height ? h : { ...h, [frame]: height })),
    []
  );
  // A page's own root is drawn as a page; a component's main tree as wide as it draws.
  const whole = open !== null && docRoot?.id === open.node;
  const isPage = whole && componentOfDoc(open.doc) === null;
  const { defaults, paper, themed } = useDrawnBeside(
    board?.defaults,
    besidePage,
    isPage
  );
  // The thing on the canvas: its rect in its frame, or the whole frame for the frame's own.
  const thing: Box | null =
    page && rect && !whole
      ? { ...rect, x: page.x + rect.x, y: page.y + rect.y }
      : page;
  const ids = useMemo(() => set?.variations.map((v) => v.id) ?? [], [set]);
  const varied = useMemo(() => variedOnce(set?.variations ?? []), [set]);
  const saysVaried = useMemo(
    () => new Set(ids.filter((id) => varied[id] !== undefined)),
    [ids, varied]
  );
  const takes = useTakeKeys();
  const heights = open ? heightsOf(open, ids, drawnHeights) : {};
  const boxes =
    page && thing
      ? besideBoxes(
          page,
          thing,
          [...ids, ...takes.map((t) => t.key)],
          heights,
          saysVaried
        )
      : undefined;

  useRoomBeside(
    board?.frames ?? laidOut,
    open?.frame,
    thing,
    boxes,
    saysVaried
  );

  // Open, selecting something closes them.
  const isOpen = open !== null;
  useEffect(() => (isOpen ? closeOnSelecting() : undefined), [isOpen]);

  // Opened, the camera fits the page, or the board, and its variations; again once they are all
  // measured, as tall as they draw, and not after, so a move of the camera is left as it is.
  const key = open ? `${open.doc}/${open.node}` : null;
  const measured = ids.length > 0 && ids.every((id) => id in heights);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per thing opened, and once measured.
  useEffect(() => {
    if (key !== null && page && boxes) {
      zoomToBoxes([page, ...Object.values(boxes)]);
    }
  }, [key, measured]);

  if (!(open && set && page && boxes)) {
    return null;
  }
  return (
    <>
      <Scrim board={board !== undefined || laidOut !== undefined} />
      {/* Over the scrim, at the canvas's origin as the frames are. */}
      <div
        className="absolute top-0 left-0"
        style={{ zIndex: CHOOSING_LIFT.variations }}
      >
        {set.variations.map((variation) => {
          const box = boxes[variation.id];
          return box ? (
            <VariationFrame
              at={at}
              box={box}
              defaults={defaults}
              frameId={variationFrameOf(open, variation.id)}
              inPage={thing ?? box}
              inUse={variation.id === set.inUse}
              key={variation.id}
              onHeight={onHeight}
              page={isPage}
              pageWidth={onCanvas ? ownWidthOf(onCanvas) : page.width}
              paper={paper}
              shown={variation.id === open.preview}
              sized={!whole}
              themed={themed}
              tree={
                variation.id === set.inUse
                  ? findNode(docRoot, open.node)
                  : (variation.tree ?? null)
              }
              variation={variation}
              varied={varied[variation.id]}
            />
          ) : null;
        })}
        {takes.map(({ key: take, round }) => {
          const box = boxes[take];
          return box ? <TakeBox box={box} key={take} round={round} /> : null;
        })}
      </div>
    </>
  );
};
