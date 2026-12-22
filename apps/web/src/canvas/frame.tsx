import { drawnAtWidths } from "@ultrapaint/contracts/canvas-layout";
import type { DesignNode, TextRun } from "@ultrapaint/contracts/document";
import type {
  Page,
  PageDefaults,
  ViewportPreset,
} from "@ultrapaint/contracts/pages";
import type { Rect } from "@ultrapaint/contracts/preview";
import {
  findLayer,
  instanceLayerOf,
} from "@ultrapaint/design-document/instance-layers";
import { asSet } from "@ultrapaint/design-document/text-runs";
import { findNode, nodeLabel } from "@ultrapaint/design-document/tree";
import type { Preview } from "@ultrapaint/preview-core/preview";
import { X } from "lucide-react";
import {
  type CSSProperties,
  memo,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useShallow } from "zustand/react/shallow";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { CutText } from "../components/cut-text.tsx";
import { IconButton } from "../components/icon-button.tsx";
import { focusLink } from "../lib/links.ts";
import { updateNodes } from "../lib/node-actions.ts";
import { kindColor } from "../lib/selection-kind.ts";
import { isPicked, useCanvasPicks } from "../state/canvas-picks.ts";
import { holdsCard, useComments } from "../state/comments.ts";
import { appComponentOf, useComponents } from "../state/components.ts";
import { openMenuAt } from "../state/context-menu.ts";
import { useDesignSystem, useThemes } from "../state/design-system.ts";
import { drawnRootOf, rootOfFrame, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { frameRefOf, ownFrameOf, pageOfRef } from "../state/frame-ref.ts";
import { useIsolatedRequest } from "../state/isolation.ts";
import { useHeldSizes } from "../state/node-sizing.ts";
import {
  removeView,
  themeToSay,
  useFrameDefaults,
} from "../state/page-layout.ts";
import {
  select,
  selectPage,
  useFrameBreakpoint,
  useSelectedIn,
} from "../state/selection.ts";
import { drawnWith } from "../state/variation-parts.ts";
import { drawnIn, useVariations, writesThrough } from "../state/variations.ts";
import { FramePresence, PresenceLabel } from "./agent-presence.tsx";
import { AgentWorkOverlay, useFrameWork, useSkeletons } from "./agent-work.tsx";
import { onScreen, screenPx, UNZOOM } from "./camera.ts";
import { pointerResting, useHand } from "./canvas-ground.tsx";
import { CARD_LIFT, commentCursor, FrameComments } from "./comments.tsx";
import {
  frameOf,
  type RenderRequest,
  useFrameDrawing,
  useFrameEvents,
} from "./editor-frame.ts";
import { nameClickSelects } from "./frame-gesture.ts";
import { Highlights, useHoverIn } from "./frame-highlights.tsx";
import { MeasureOverlay } from "./measure-overlay.tsx";
import { pageRequest } from "./page-request.ts";
import { usePreview } from "./preview-module.ts";
import { HeldChatChrome, SelectionChrome } from "./selection-chrome.tsx";
import { type PointerAt, useFramePointer } from "./use-frame-pointer.ts";
import { CHOOSING_LIFT, VariationPreviewChrome } from "./variation-preview.tsx";
import { VectorEditOverlay } from "./vector-edit-overlay.tsx";
import { askWordsLink } from "./words-link.tsx";

/**
 * Writes an inline text edit from the preview back into the document, at the breakpoint of the
 * view it was typed in (ADR 0011): a page's, or an app component's tree edited on its board.
 */
export const commitText = (
  frame: string,
  nodeId: string,
  text: string,
  /** Its runs (ADR 0009), when the edit says them: null once none is left. */
  runs?: readonly TextRun[] | null
) =>
  updateNodes(
    [{ frame, nodeId }],
    asSet(runs === undefined ? { text } : { runs, text }),
    "Edit text"
  );

/** A frame takes input: the interact tool, Space not held. */
export const isInteractive = (s: { mode: string; spacePan: boolean }) =>
  s.mode === "interact" && !s.spacePan;

/** A frame's select layer is up (a board's pick layer too): the select tool, Space not held. */
export const isSelecting = (s: { mode: string; spacePan: boolean }) =>
  s.mode === "select" && !s.spacePan;

/** What a frame is called over its top edge: the page, or the node on the canvas. */
const frameName = (page: Page | undefined, root: DesignNode | null) => {
  if (page) {
    return page.name;
  }
  return root ? nodeLabel(root) : "";
};

/**
 * How high a frame stacks over its neighbours. An open card and the selection's toolbar reach past
 * the frame, and a node's frame shows what it draws past its edges: the neighbours must not cover
 * them, and the toolbar is over everything else but the card. The frame holding the card is over
 * every pin of the others too (`CARD_LIFT`, ADR 0024).
 */
const liftOf = (
  withCard: boolean,
  holdsSelection: boolean,
  isNode: boolean
) => {
  if (withCard) {
    return CARD_LIFT;
  }
  if (holdsSelection) {
    return 2;
  }
  return isNode ? 1 : undefined;
};

/** A frame's corner, which resizing it drags while the opposite one stays put. */
export type Corner = "nw" | "ne" | "sw" | "se";

const CORNERS: readonly Corner[] = ["nw", "ne", "sw", "se"];

interface FrameBox {
  height: number;
  preset?: ViewportPreset;
  width: number;
  x: number;
  y: number;
}

interface Props {
  /**
   * A stylesheet of the frame's own, after the look, never written into the design: what a Stage
   * dims its page with (ADR 0012).
   */
  css?: string | undefined;
  /** Neither moved nor resized: a Stage lays its pages out itself. */
  fixed?: boolean | undefined;
  frame: FrameBox;
  /** A page's frame, one of its views, or a node's beside the pages: its id says which. */
  frameId: string;
  onDragStart: (
    e: ReactPointerEvent,
    frameId: string,
    kind: "move" | "resize",
    corner?: Corner
  ) => void;
  /** The page a page frame shows. */
  page?: Page;
  visible: boolean;
}

/**
 * The nodes whose rects a frame reports (hover, selection, agents' work; null for none), told
 * when they change: the frame measures them again whenever it draws.
 */
export const useWatchedRects = (
  frameId: string,
  nodeIds: readonly (string | null)[]
) => {
  const watched = nodeIds.filter((id) => id !== null).join(" ");
  useEffect(() => {
    frameOf(frameId).watchRects(watched === "" ? [] : watched.split(" "));
  }, [frameId, watched]);
  // A frame taken off the canvas watches nothing: its handle is forgotten with it.
  useEffect(() => () => frameOf(frameId).watchRects([]), [frameId]);
};

/** A vector on the canvas is drawn on nothing, like a picture: the canvas's page fill left out (ADR 0027). */
const drawnOnNothing = (defaults: PageDefaults | undefined) => {
  if (defaults?.fill === undefined) {
    return defaults;
  }
  const { fill: _fill, ...rest } = defaults;
  return rest;
};

/**
 * A stylesheet of the frame's own (a Stage's dimming) goes with what drew the frame: once that is
 * gone, the frame is drawn without it at once, on screen or not, so that no picture of the page
 * nor the page canvas after it keeps it.
 */
const useOwnSheetLetGo = (frameId: string, request: RenderRequest) => {
  const last = useRef(request);
  useEffect(() => {
    last.current = request;
  });
  useEffect(
    () => () => {
      const { css: own, ...rest } = last.current;
      const handle = frameOf(frameId);
      if (own && handle.ready) {
        handle.render(rest);
      }
    },
    [frameId]
  );
};

export const Frame = memo(
  ({ css, fixed, frameId, page, frame, visible, onDragStart }: Props) => {
    const preview = usePreview();
    const isNode = frameRefOf(frameId).kind === "node";
    // Only what is selected or hovered in this frame: elsewhere it is no business of this one.
    const selectedHere = useSelectedIn(frameId);
    const holdsSelection = selectedHere.length > 0;
    const hoverHere = useHoverIn(frameId);
    const canvas = useEditor((s) => s.canvas);
    // What its selection is in, and what it draws: the same but while a component is edited in place.
    const root = useDocuments((s) => rootOfFrame(s.docs, canvas, frameId));
    const ownRoot = useDocuments((s) => drawnRootOf(s.docs, canvas, frameId));
    // The variation shown in the preview drawn in its thing's place; nothing written (ADR 0021).
    const previewed = useVariations((s) => drawnIn(s, frameId));
    const drawnRoot = useMemo(
      () => (ownRoot && previewed ? drawnWith(ownRoot, previewed) : ownRoot),
      [ownRoot, previewed]
    );
    const openNode = useVariations((s) =>
      s.open?.frame === frameId ? s.open.node : null
    );
    const isolate = useIsolatedRequest(frameId);
    const problem = useDocuments((s) => {
      const shown = pageOfRef(frameRefOf(frameId));
      return shown === null ? undefined : s.docs[shown]?.problem;
    });
    const designSystem = useDesignSystem((s) => s.designSystem);
    // The canvas's defaults in the frame's own theme: a view's, else its page's (ADR 0011).
    const canvasDefaults = useFrameDefaults(frameId);
    const defaults = useMemo(
      () =>
        isNode && drawnRoot?.type === "vector"
          ? drawnOnNothing(canvasDefaults)
          : canvasDefaults,
      [isNode, drawnRoot?.type, canvasDefaults]
    );
    const held = useEditor((s) => s.held[frameId]);
    const heldSize = useHeldSizes((s) => s.byFrame[frameId]);
    // The card is in one frame alone: the one the comment was left in (ADR 0024).
    const liftedForCard = useComments((s) => holdsCard(s, frameId));
    // A frame drawn once keeps its page while it is away from the screen: hidden where it is,
    // so coming back neither moves it nor lays it out again.
    const [kept, setKept] = useState(false);
    const drawn = visible;
    const hosted = visible || kept;
    const name = frameName(page, drawnRoot);

    // What the frame says, heard while it is on screen and drawn. Its error the frame keeps,
    // whoever listens (`Highlights`).
    useFrameEvents(drawn ? frameId : null, {
      // Words selected and ⌘K pressed in a text edited in place: where they lead is asked by
      // them, in a preview of another variation neither (ADR 0021).
      linkWords: (nodeId, words) => {
        if (writesThrough(frameId)) {
          askWordsLink({ frame: frameId, nodeId, ...words });
        }
      },
      // The frame keeps its page; the canvas brings the page the link leads to into view.
      navigateTo: (route) => focusLink(route),
      rects: (rects) => useEditor.getState().setRects(frameId, rects),
      rendered: () => setKept(true),
      size: (size) => useEditor.getState().setSize(frameId, size),
      // Text typed in a preview of another variation is not written (ADR 0021).
      textCommit: (nodeId, text, runs) => {
        if (writesThrough(frameId)) {
          commitText(frameId, nodeId, text, runs);
        }
      },
    });

    // The document at the frame's width, in the design system (the preview's look over it),
    // drawn while it is on screen. A page is as wide as its frame; a node on the canvas as it is held
    // while it is resized, or as its own width.
    const request = pageRequest({
      css,
      defaults,
      designSystem,
      held,
      heldSize,
      isolate,
      mode: isNode ? "fit" : "page",
      problem,
      root: drawnRoot,
      width: isNode ? undefined : frame.width,
    });
    useFrameDrawing(drawn ? frameId : null, request);
    useOwnSheetLetGo(frameId, request);

    // A selection whose node is gone (an undo, an agent, its main component changed) is let go
    // of. A layer of an instance is kept while the components are still being read (ADR 0015).
    const componentsRead = useComponents((s) => s.status === "ready");
    const components = useComponents((s) => s.components);
    useEffect(() => {
      const [lead] = selectedHere;
      const layer = lead === undefined ? null : instanceLayerOf(lead);
      const appOf = (component: string) =>
        appComponentOf(components, component);
      const waiting =
        !componentsRead && layer !== null && findNode(root, layer.instance);
      if (
        root &&
        lead !== undefined &&
        !waiting &&
        !findLayer(root, lead, appOf)
      ) {
        select(null);
      }
    }, [selectedHere, root, components, componentsRead]);

    // What agents are changing here: outlined on the canvas, skeletons in the preview.
    const work = useFrameWork(frameId);
    useSkeletons(frameId, work.skeletons);
    useWatchedRects(frameId, [
      ...selectedHere,
      hoverHere,
      ...work.pieces.flatMap((p) => p.nodeIds),
      ...(openNode === null ? [] : [openNode]),
    ]);

    const {
      marquee,
      onCommentContextMenu,
      onSelectLayerBack,
      onSelectLayerGone,
      onContextMenu,
      onDoubleClick,
      onPlaceComment,
      onPointerDown,
      onPointerLeave,
      onPointerMove,
      onSelectClick,
    } = useFramePointer({
      canvas,
      frame,
      frameId,
      root,
    });

    return (
      <div
        className="group/frame absolute"
        data-frame={frameId}
        style={{
          height: frame.height,
          left: frame.x,
          top: frame.y,
          width: frame.width,
          // The thing whose variations are open keeps its page over the scrim (ADR 0021).
          zIndex:
            openNode === null
              ? liftOf(liftedForCard, holdsSelection, isNode)
              : CHOOSING_LIFT.page,
        }}
      >
        <FrameChrome
          frame={frame}
          frameId={frameId}
          holdsSelection={holdsSelection}
          isNode={isNode}
          name={name}
          onDragStart={onDragStart}
          root={root}
        />

        <div
          className={cn(
            "absolute inset-0",
            isNode
              ? "overflow-visible"
              : "overflow-hidden bg-white ring-1 ring-black/8 dark:ring-white/6"
          )}
        >
          {hosted && canvas !== null ? (
            <PreviewHost
              away={!visible}
              canvas={canvas}
              frameId={frameId}
              isNode={isNode}
              preview={preview}
              title={name}
            />
          ) : null}
          <SelectLayer
            frameId={frameId}
            name={name}
            onBack={onSelectLayerBack}
            onClick={onSelectClick}
            onContextMenu={onContextMenu}
            onDoubleClick={onDoubleClick}
            onGone={onSelectLayerGone}
            onPointerDown={onPointerDown}
            onPointerLeave={onPointerLeave}
            onPointerMove={onPointerMove}
          />
          <CommentLayer
            name={name}
            onClick={onPlaceComment}
            onContextMenu={onCommentContextMenu}
          />
          <AgentWorkOverlay frameId={frameId} pieces={work.pieces} />
          {marquee ? <Marquee box={marquee} /> : null}
          <Highlights frameId={frameId} />
        </div>

        <FrameComments frameId={frameId} />

        <SelectionChrome frame={frame} frameId={frameId} isNode={isNode} />
        <VectorEditOverlay frameId={frameId} />
        <HeldChatChrome frameId={frameId} />
        <MeasureOverlay frameId={frameId} />
        <VariationPreviewChrome frame={frame} frameId={frameId} />

        {fixed ? null : (
          <ResizeHandles
            frameId={frameId}
            isNode={isNode}
            onDragStart={onDragStart}
            root={root}
          />
        )}
      </div>
    );
  }
);
Frame.displayName = "Frame";

/**
 * The frame's page, drawn in a shadow root of the editor's page (ADR 0008). Outside interact
 * mode the page is a picture: the pointer goes past it, the frame takes no input, and it is still
 * (ADR 0008). Only this reads the mode, so Space or another tool draws no frame again.
 */
const PreviewHost = ({
  away,
  canvas,
  frameId,
  isNode,
  preview,
  title,
}: {
  /** Off the screen: kept as it is, and skipped by the browser. */
  away: boolean;
  canvas: string;
  frameId: string;
  isNode: boolean;
  preview: Preview;
  title: string;
}) => {
  const interactive = useEditor(isInteractive);
  const holder = useRef<HTMLDivElement>(null);
  // Opened before the frame listens to it, which happens in the frame's passive effects; parked
  // when it goes.
  useLayoutEffect(() => {
    if (!holder.current) {
      return;
    }
    return frameOf(frameId).open({
      canvas,
      className: cn(
        "block h-full w-full",
        isNode ? "bg-transparent" : "bg-white"
      ),
      holder: holder.current,
      keep: true,
      preview,
      stillAsPicture: true,
    }).close;
  }, [frameId, canvas, isNode, preview]);
  useEffect(() => {
    const frame = frameOf(frameId);
    frame.setTitle(title);
    frame.setInteractive(interactive);
  }, [frameId, title, interactive]);
  useLayoutEffect(() => {
    frameOf(frameId).setAway(away);
  }, [frameId, away]);
  // The camera writes the zoom on the layer as `--inv`, which everything under it inherits; pinned
  // on the holder, a zoom stops here: the host, whose style applies every `:host` rule of the
  // page's stylesheet (all of its tokens), is not styled again on every step.
  return (
    <div
      className="h-full w-full"
      ref={holder}
      style={{ "--inv": "1" } as CSSProperties}
    />
  );
};

type LayerHandler<E> = (e: E) => void;

/**
 * The select layer's outline with a hole where `hole` is, in the frame's pixels: a press in the
 * hole goes past the layer to what is under it.
 */
export const clipAround = (hole: Rect) => {
  const left = hole.x;
  const top = hole.y;
  const right = hole.x + hole.width;
  const bottom = hole.y + hole.height;
  return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${left}px ${top}px, ${left}px ${bottom}px, ${right}px ${bottom}px, ${right}px ${top}px, ${left}px ${top}px)`;
};

/**
 * Over the frame in select mode, without Space held: what picks nodes in the preview. While a
 * text of the frame is edited in place, the text shows through: a click on it puts the caret
 * where it is, a drag selects, and a click anywhere else ends the edit and picks as ever.
 */
export const SelectLayer = ({
  frameId,
  name,
  onBack,
  onClick,
  onContextMenu,
  onDoubleClick,
  onGone,
  onPointerDown,
  onPointerLeave,
  onPointerMove,
}: {
  frameId: string;
  name: string;
  /**
   * Called as the layer comes back under a pointer resting on it (the hand put down, the select
   * tool picked), with where it rests: the pointer sends no move, and it would hover nothing.
   */
  onBack: (at: PointerAt) => void;
  onClick: LayerHandler<ReactMouseEvent>;
  onContextMenu: LayerHandler<ReactMouseEvent>;
  onDoubleClick: LayerHandler<ReactMouseEvent>;
  /** Called as the layer goes away: the pointer resting on it then sends no leave. */
  onGone: () => void;
  /** A press, which follows the pointer to its release wherever it goes (ADR 0024). */
  onPointerDown: LayerHandler<ReactPointerEvent>;
  onPointerLeave: LayerHandler<ReactPointerEvent>;
  onPointerMove: LayerHandler<ReactPointerEvent>;
}) => {
  const selecting = useEditor(isSelecting);
  const [editing, setEditing] = useState<string | null>(null);
  useFrameEvents(frameId, { textEditing: setEditing });
  // An edit lasts while its text is what is selected with the select tool, in this frame: every
  // way into one selects the text here first. A press on the canvas keeps the browser from moving
  // the focus (the marquee's), so the text is not blurred: the selection leaving it, by that
  // press, another pick or another tool, ends the edit as a click away does.
  const editStillSelected = useEditor(
    (s) =>
      s.mode === "select" &&
      s.selection?.frame === frameId &&
      s.selection.nodeId === editing
  );
  useEffect(() => {
    if (editing !== null && !editStillSelected) {
      frameOf(frameId).endTextEdit();
    }
  }, [editing, editStillSelected, frameId]);
  const hole = useEditor((s) =>
    editing === null ? undefined : s.rects[frameId]?.[editing]
  );
  const layer = useRef<HTMLButtonElement>(null);
  const back = useEffectEvent(onBack);
  const gone = useEffectEvent(onGone);
  useEffect(() => {
    if (!selecting) {
      return;
    }
    const at = pointerResting();
    const el = layer.current;
    // Under the pointer only where nothing over it (a pin, the selection's chrome) takes it.
    if (at && el && el.ownerDocument.elementFromPoint(at.x, at.y) === el) {
      back({ clientX: at.x, clientY: at.y, currentTarget: el });
    }
    return () => gone();
  }, [selecting]);
  if (!selecting) {
    return null;
  }
  return (
    <button
      aria-label={`Select in ${name}`}
      // The selection's outline shows what is picked: the browser's focus ring around the whole
      // frame, once a key is pressed after a click, would be a second outline saying nothing.
      className="absolute inset-0 h-full w-full cursor-default outline-none"
      onClick={onClick}
      onContextMenu={onContextMenu}
      onDoubleClick={onDoubleClick}
      onPointerDown={onPointerDown}
      onPointerLeave={onPointerLeave}
      onPointerMove={onPointerMove}
      ref={layer}
      style={hole ? { clipPath: clipAround(hole) } : undefined}
      type="button"
    />
  );
};

/** Over a frame in comment mode, without Space held: a click places a comment. */
const CommentLayer = ({
  name,
  onClick,
  onContextMenu,
}: {
  name: string;
  onClick: LayerHandler<ReactMouseEvent>;
  onContextMenu: LayerHandler<ReactMouseEvent>;
}) => {
  const commenting = useEditor((s) => s.mode === "comment" && !s.spacePan);
  if (!commenting) {
    return null;
  }
  return (
    <button
      aria-label={`Comment on ${name}`}
      className="absolute inset-0 h-full w-full outline-none"
      onClick={onClick}
      onContextMenu={onContextMenu}
      style={{ cursor: commentCursor }}
      type="button"
    />
  );
};

/** The box being drawn over a frame to select what it touches. */
export const Marquee = ({
  box,
}: {
  box: { height: number; width: number; x: number; y: number };
}) => (
  <div
    className="pointer-events-none absolute border border-selection bg-selection/10"
    style={{
      borderWidth: screenPx(1),
      height: box.height,
      left: box.x,
      top: box.y,
      width: box.width,
    }}
  />
);

/** A word at the header's right end, said whole in its tooltip. */
const HeaderBadge = ({
  className,
  name,
  tip,
}: {
  className?: string | undefined;
  name: string;
  tip: string;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <span
          className={cn(
            "flex h-4 items-center rounded-sm bg-foreground/8 px-1 font-body-small-medium text-muted-foreground",
            className
          )}
        />
      }
    >
      {name}
    </TooltipTrigger>
    <TooltipContent>{tip}</TooltipContent>
  </Tooltip>
);

/**
 * At the header's right end (ADR 0024): the theme a page's frame or view is drawn in where it
 * differs (`themeToSay`, ADR 0011), and the breakpoint it is drawn at once the page has views
 * at other widths (ADR 0011); before them on a view the button that takes it away, shown while
 * the pointer is over the frame.
 */
const ViewBadge = ({ frameId }: { frameId: string }) => {
  const hand = useHand();
  const breakpoint = useFrameBreakpoint(frameId);
  const isView = frameRefOf(frameId).kind === "view";
  const atWidths = useEditor((s) =>
    drawnAtWidths(s.frames[ownFrameOf(frameId)])
  );
  const themes = useThemes();
  const theme = useEditor(useShallow((s) => themeToSay(s, frameId, themes)));
  const name = breakpoint ?? "base";
  return (
    <>
      {isView ? (
        <IconButton
          className={cn(
            "text-muted-foreground opacity-0 focus-visible:opacity-100",
            // Not there for the hand either: a press on it pans, and removes nothing unseen.
            hand ? "pointer-events-none" : "group-hover/frame:opacity-100"
          )}
          onClick={() => removeView(frameId)}
          onPointerDown={(e) => e.stopPropagation()}
          size="icon-xs"
          tooltip="Remove view"
        >
          <X className="size-3.5" />
        </IconButton>
      ) : null}
      {theme === null ? null : (
        <HeaderBadge
          className={theme.gone ? "line-through" : undefined}
          name={theme.theme}
          tip={
            theme.gone
              ? `Theme ${theme.theme} is not in the design system: drawn in ${themes?.[0]}`
              : `Theme ${theme.theme}`
          }
        />
      )}
      {atWidths ? <HeaderBadge name={name} tip={`Breakpoint ${name}`} /> : null}
    </>
  );
};

/**
 * Whether the frame itself is selected: its root, which is the page as a whole (ADR 0011) in any
 * of its views, or the node on the canvas it shows.
 */
const useFrameSelected = (
  frameId: string,
  isNode: boolean,
  root: DesignNode | null
) =>
  useEditor(
    (s) =>
      s.selection !== null &&
      s.selection.nodeId === root?.id &&
      (isNode
        ? s.selection.frame === frameId
        : ownFrameOf(s.selection.frame) === ownFrameOf(frameId))
  );

/**
 * Selects the frame and opens its menu where the pointer is: the page's, or its root's for a node's
 * frame. A right-click on its name or a corner's handle opens it.
 */
const openFrameMenu = (
  e: ReactMouseEvent,
  frameId: string,
  isNode: boolean,
  root: DesignNode | null
) => {
  if (!isNode) {
    selectPage(frameId);
    openMenuAt(e, { kind: "page", pageId: frameId });
  } else if (root) {
    select({ frame: frameId, nodeId: root.id });
    openMenuAt(e, { frame: frameId, kind: "node", nodeId: root.id });
  }
};

/** A handle on each corner, shown while the frame is selected or the pointer is over it. */
export const ResizeHandles = ({
  frameId,
  isNode,
  onDragStart,
  root,
}: Pick<Props, "frameId" | "onDragStart"> & {
  isNode: boolean;
  root: DesignNode | null;
}) => {
  const isSelected = useFrameSelected(frameId, isNode, root);
  return CORNERS.map((corner) => (
    <ResizeHandle
      corner={corner}
      frameId={frameId}
      key={corner}
      onContextMenu={(e) => openFrameMenu(e, frameId, isNode, root)}
      onDragStart={onDragStart}
      shown={isSelected}
    />
  ));
};

/**
 * One corner's handle, as Figma draws it: a small white square edged in the selection's colour,
 * centred on the corner of the outline. Its size and place are screen pixels at any zoom.
 */
const ResizeHandle = ({
  corner,
  frameId,
  onContextMenu,
  onDragStart,
  shown,
}: Pick<Props, "frameId" | "onDragStart"> & {
  corner: Corner;
  onContextMenu: (e: ReactMouseEvent) => void;
  /** Shown whatever the pointer does: the frame is selected. */
  shown: boolean;
}) => {
  const hand = useHand();
  // Centred on the 2px outline, which is drawn just outside the frame's edge.
  const off = screenPx(-5);
  const north = corner[0] === "n";
  const west = corner[1] === "w";
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/noNoninteractiveElementInteractions: a shortcut for the pointer; the frame's name opens the same menu.
    <div
      className={cn(
        "absolute rounded-[1px] bg-white",
        corner === "nw" || corner === "se"
          ? "cursor-nwse-resize"
          : "cursor-nesw-resize",
        !shown && "opacity-0",
        !(shown || hand) && "group-hover/frame:opacity-100"
      )}
      onContextMenu={onContextMenu}
      onPointerDown={(e) => onDragStart(e, frameId, "resize", corner)}
      style={{
        border: `${screenPx(1)} solid ${kindColor("element")}`,
        bottom: north ? undefined : off,
        height: screenPx(8),
        left: west ? off : undefined,
        right: west ? undefined : off,
        top: north ? off : undefined,
        width: screenPx(8),
      }}
    />
  );
};

/** The header's height and its distance from the frame, on screen. */
const HEADER_HEIGHT = 24;
export const HEADER_GAP = 4;

/** The class of a header's first child, its name: cut short to the frame's width, as Figma does. */
export const HEADER_NAME =
  "pointer-events-auto min-w-0 max-w-full truncate h-6 @max-[32px]:invisible";

/**
 * What is said over a frame's top edge, a page's or a board's: its name and beside it what the
 * caller says, the same size and distance from the frame on screen at any zoom, and never wider
 * than the frame there (as Figma and tldraw have it), so zoomed out the names do not run into
 * each other. The name (`HEADER_NAME`) is cut short with an ellipsis, and gone on a frame too
 * narrow for one; what follows it shows only where it fits whole, as it wraps out of the one line.
 * The room past its edges is the focus ring's.
 */
export const FrameHeader = ({
  children,
  className,
  width,
}: {
  children: ReactNode;
  className?: string;
  /** The frame's width, on the canvas. */
  width: number;
}) => (
  <div
    className={cn(
      "@container pointer-events-none absolute left-0 flex flex-wrap items-center gap-x-1.5 overflow-clip whitespace-nowrap font-body-small [overflow-clip-margin:2px] *:pointer-events-auto",
      className
    )}
    style={{
      bottom: `calc(100% + ${screenPx(HEADER_GAP)})`,
      height: HEADER_HEIGHT,
      transform: UNZOOM,
      transformOrigin: "bottom left",
      width: onScreen(width),
    }}
  >
    {children}
  </div>
);

/**
 * The name above the frame, with the breakpoint while the page has views, and the frame's
 * selection outline. The route is the Presentation tab's and the size the inspector's (ADR 0016), and a page's notes its
 * toolbar's (ADR 0024): nothing else on the header can be caught by a drag meant for the frame.
 */
export const FrameChrome = ({
  frameId,
  frame,
  holdsSelection,
  isNode,
  name,
  onDragStart,
  root,
}: Pick<Props, "frame" | "frameId" | "onDragStart"> & {
  /** Something in the frame is selected: the label is lit while it is, not after. */
  holdsSelection: boolean;
  isNode: boolean;
  name: string;
  root: DesignNode | null;
}) => {
  const isSelected = useFrameSelected(frameId, isNode, root);
  // One of several frames picked together by a marquee: outlined and lit, as a selected one.
  const picked = useCanvasPicks((s) => isPicked(s.ids, frameId));
  const lit = isSelected || picked;
  const selectFrame = (e?: ReactMouseEvent) => {
    // The click after a press that moved the picked frames together, or added this one to them or
    // took it out (Shift or ⌘/Ctrl), keeps what is picked, the keys let go of by then or not. A
    // click from the keyboard, or the right-click's, is no press's: it selects.
    if (!nameClickSelects(e?.detail)) {
      return;
    }
    if (!isNode) {
      selectPage(frameId);
    } else if (root) {
      select({ frame: frameId, nodeId: root.id });
    }
  };
  const onContextMenu = (e: ReactMouseEvent) =>
    openFrameMenu(e, frameId, isNode, root);
  return (
    <>
      <FrameHeader width={frame.width}>
        <button
          className={cn(
            HEADER_NAME,
            // The arrow, and no hover of its own: a name, not a link (styles.css gives a button
            // the pointer).
            "cursor-default select-none rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
            lit && "text-selection",
            !lit &&
              (holdsSelection ? "text-foreground" : "text-muted-foreground")
          )}
          onClick={selectFrame}
          onContextMenu={onContextMenu}
          onPointerDown={(e) => onDragStart(e, frameId, "move")}
          type="button"
        >
          <CutText className="block truncate">{name}</CutText>
        </button>
        {isNode ? null : (
          // The header's right end: an agent at work on the page, then the breakpoint.
          <div className="ml-auto flex min-w-0 items-center justify-end gap-1.5">
            <PresenceLabel pageId={frameId} />
            <ViewBadge frameId={frameId} />
          </div>
        )}
      </FrameHeader>
      {lit ? (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            outline: `${screenPx(2)} solid ${kindColor("element")}`,
          }}
        />
      ) : null}
      {isNode ? null : <FramePresence pageId={frameId} />}
    </>
  );
};
