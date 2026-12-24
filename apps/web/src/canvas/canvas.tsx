import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  type ComponentProps,
  memo,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { isTyping } from "../lib/keys.ts";
import { canvasPoint } from "../state/camera.ts";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { openMenuAt } from "../state/context-menu.ts";
import { useBreakpoints } from "../state/design-system.ts";
import { canvasNodes, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { nodeFrameOf, viewFrameOf } from "../state/frame-ref.ts";
import { nodeFrameLayout } from "../state/page-layout.ts";
import { useProject } from "../state/project.ts";
import { ensureEditable } from "../state/setup.ts";
import { asideBy, useVariations } from "../state/variations.ts";
import { useFollowAgent } from "./agent-presence.tsx";
import { useFramesInView } from "./camera.ts";
import { CanvasGround } from "./canvas-ground.tsx";
import { beginCanvasMarquee, CanvasMarquee } from "./canvas-marquee.tsx";
import {
  CanvasComments,
  commentCursor,
  placeCanvasComment,
} from "./comments.tsx";
import {
  beginCreate,
  cancelCreate,
  endCreate,
  hoverCreate,
  isCreateTool,
  moveCreate,
  useCreate,
} from "./create-tool.ts";
import {
  beginDrag,
  cancelDrag,
  endDrag,
  LIBRARY_MIME,
  landingPoint,
  moveDrag,
  useDrag,
} from "./drag.ts";
import { CreateOverlay, DragOverlay } from "./drag-overlay.tsx";
import { EmptyState } from "./empty-state.tsx";
import { Frame } from "./frame.tsx";
import { beginFrameGesture, cancelGesture } from "./frame-gesture.ts";
import { addImages, imageFiles, setPastePoint } from "./items.ts";
import { LinkOverlay } from "./link-handle.tsx";
import { PenOverlay } from "./pen-overlay.tsx";
import { endPen, hoverPen, pressPen } from "./pen-tool.ts";
import { PicksBox } from "./picks-box.tsx";
import {
  followPointer,
  isFollowing,
  putBackGesture,
} from "./pointer-gesture.ts";
import { holdsFree } from "./snap.ts";
import { SnapOverlay } from "./snap-overlay.tsx";
import { VariationsBeside } from "./variations-beside.tsx";

/**
 * The page canvas: the pages' frames and their views, and the nodes beside the pages, on the
 * ground the camera moves (`CanvasGround`). Only the frames near the screen have a preview
 * mounted. What a tool draws, a drag from the Library or the desktop, and a pasted image land
 * here; its ground has a menu of its own.
 */
export const Canvas = () => {
  useFollowAgent();
  const ref = useRef<HTMLDivElement>(null);
  const frames = useEditor((s) => s.frames);
  // What is in the way of a thing's variations, drawn aside while they are open (ADR 0021).
  const room = useVariations((s) => s.room);
  const canvas = useEditor((s) => s.canvas);
  const mode = useEditor((s) => s.mode);
  const spacePan = useEditor((s) => s.spacePan);
  const allPages = useProject((s) => s.pages);
  const pages = allPages.filter((p) => p.canvas === canvas);
  const nodes = useDocuments((s) => canvasNodes(s.docs, canvas));
  const [size, setSize] = useState({ height: 0, width: 0 });
  // Virtualisation: only the frames near the screen have a preview mounted.
  const inView = useFramesInView(size);

  // Where the pointer last was over the canvas: a pasted image lands there.
  const lastPointer = useRef<{ x: number; y: number } | null>(null);

  // A pasted image goes on the canvas, unless something that takes text has the focus, or a file
  // field of a running page took it.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const images = imageFiles(e.clipboardData?.files ?? null);
      if (
        images.length === 0 ||
        e.defaultPrevented ||
        isTyping(e) ||
        useProject.getState().settingsOpen ||
        useEditor.getState().workspace === "presentation"
      ) {
        return;
      }
      e.preventDefault();
      addImages(images, pasteHere());
    };
    // A paste with nothing selected lands where the pointer is, else at the view's centre.
    const pasteHere = () => {
      const el = ref.current;
      return (
        lastPointer.current ??
        (el
          ? canvasPoint(
              el.getBoundingClientRect().left + el.clientWidth / 2,
              el.getBoundingClientRect().top + el.clientHeight / 2
            )
          : { x: 0, y: 0 })
      );
    };
    setPastePoint(pasteHere);
    window.addEventListener("paste", onPaste);
    return () => {
      setPastePoint(null);
      window.removeEventListener("paste", onPaste);
    };
  }, []);

  // A component from the Library, or image files from the desktop.
  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    const onDragOver = (e: DragEvent) => {
      const types = e.dataTransfer?.types ?? [];
      const component = types.includes(LIBRARY_MIME);
      if (!(e.dataTransfer && (component || types.includes("Files")))) {
        return;
      }
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      if (component) {
        if (!useDrag.getState().dragged) {
          beginDrag({ kind: "new", name: "" }, e.clientX, e.clientY, false);
        }
        // Alt over an instance swaps it for the component (ADR 0015).
        moveDrag(e.clientX, e.clientY, e.altKey, holdsFree(e));
      } else {
        // Files are the canvas's here: past it, the page refuses those over no box that takes them.
        e.stopPropagation();
      }
    };
    // Leaving the canvas, a drag from this editor's Library goes on, landing nowhere, and keeps
    // its picture for when it comes back (ADR 0016); one from elsewhere ends.
    const onDragLeave = (e: DragEvent) => {
      const { dragged } = useDrag.getState();
      if (
        el.contains(e.relatedTarget as Node | null) ||
        dragged?.kind !== "new"
      ) {
        return;
      }
      if (dragged.name) {
        useDrag.setState({ drop: null });
      } else {
        cancelDrag();
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      const images = imageFiles(e.dataTransfer?.files ?? null);
      if (images.length > 0) {
        cancelDrag();
        addImages(images, canvasPoint(e.clientX, e.clientY));
        return;
      }
      const raw = e.dataTransfer?.getData(LIBRARY_MIME);
      if (raw) {
        endDrag(JSON.parse(raw) as DesignNode);
      } else {
        cancelDrag();
      }
    };
    el.addEventListener("dragover", onDragOver);
    el.addEventListener("dragleave", onDragLeave);
    el.addEventListener("drop", onDrop);
    return () => {
      el.removeEventListener("dragover", onDragOver);
      el.removeEventListener("dragleave", onDragLeave);
      el.removeEventListener("drop", onDrop);
    };
  }, []);

  // Leaving the Group, Text or Shape tool leaves nothing of it on the canvas, nor its drawing
  // following the pointer; leaving the Pen ends its path where it is.
  useEffect(() => {
    if (mode !== "pen") {
      endPen(false, true);
    }
    if (!isCreateTool(mode)) {
      if (useCreate.getState().from) {
        putBackGesture();
      }
      cancelCreate();
    }
  }, [mode]);

  // A canvas that goes away mid-gesture leaves nothing listening to the window.
  useEffect(
    () => () => {
      cancelGesture();
    },
    []
  );

  /**
   * The Group, Text and Shape tools draw what they make, the Pen a path point by point; the
   * select tool draws a marquee from a press on nothing (`canvas-marquee.tsx`), which picks the
   * frames it touches: each followed from the press to the release (`pointer-gesture.ts`, ADR
   * 0024). The comment tool starts a comment on
   * the canvas itself where it is pressed on nothing (ADR 0024); a press anywhere else is the
   * ground's.
   */
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button === 0 && mode === "comment" && e.target === e.currentTarget) {
      // Not the ground's press, which would let go of the comment just started.
      e.preventDefault();
      placeCanvasComment(canvasPoint(e.clientX, e.clientY));
      return;
    }
    if (e.button === 0 && isCreateTool(mode)) {
      e.preventDefault();
      if (!ensureEditable()) {
        return;
      }
      const tool = mode;
      followPointer(e, {
        cancel: cancelCreate,
        move: (ev) =>
          moveCreate(ev.clientX, ev.clientY, holdsFree(ev), {
            centre: ev.altKey,
            equal: ev.shiftKey,
          }),
        up: () => endCreate(tool),
      });
      beginCreate(tool, e.clientX, e.clientY, holdsFree(e));
      // Kept from the frames under the pointer while it draws: their hover would show.
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    if (e.button === 0 && mode === "pen") {
      e.preventDefault();
      if (ensureEditable()) {
        pressPen(e, holdsFree(e));
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
      return;
    }
    if (e.button === 0 && mode === "select" && e.target === e.currentTarget) {
      e.preventDefault();
      beginCanvasMarquee(e);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  /** Where a tool would put what it makes, shown while no gesture follows the pointer. */
  const onPointerMove = (e: ReactPointerEvent, panning: boolean) => {
    lastPointer.current = canvasPoint(e.clientX, e.clientY);
    if (!panning && isCreateTool(mode) && !spacePan && !isFollowing()) {
      hoverCreate(e.clientX, e.clientY);
    }
    if (!panning && mode === "pen" && !spacePan && !isFollowing()) {
      hoverPen(e.clientX, e.clientY, holdsFree(e));
    }
  };

  /**
   * The empty canvas has a menu of its own. Anywhere else the browser's is kept away too — the
   * frames and pins open theirs before this — but not from a field, where it pastes and spells.
   */
  const onContextMenu = (e: ReactMouseEvent) => {
    if (isTyping(e.nativeEvent)) {
      return;
    }
    if (e.target === e.currentTarget && !spacePan && mode !== "pan") {
      openMenuAt(e, { at: canvasPoint(e.clientX, e.clientY), kind: "canvas" });
    } else {
      e.preventDefault();
    }
  };

  // Where a tool would put something is shown only while the pointer is over the canvas.
  const onPointerLeave = () => {
    if (!useCreate.getState().from) {
      cancelCreate();
    }
  };

  return (
    <CanvasGround
      background="page"
      cursor={
        ((mode === "group" || mode === "shape" || mode === "pen") &&
          "cursor-crosshair [&_*]:cursor-crosshair!") ||
        (mode === "text" && "cursor-text [&_*]:cursor-text!")
      }
      groundCursor={mode === "comment" ? commentCursor : undefined}
      groundRef={ref}
      onContextMenu={onContextMenu}
      onPointerDown={onPointerDown}
      onPointerLeave={onPointerLeave}
      onPointerMove={onPointerMove}
      onSize={setSize}
      overlay={pages.length === 0 && nodes.length === 0 && <EmptyState />}
    >
      {/* First, so Tab goes from the marquee that picked them to its handles. */}
      <PicksBox />
      {pages.flatMap((page) => {
        const frame = frames[page.id];
        if (!frame) {
          return [];
        }
        // The page's frame, then each of its views: the page drawn again (ADR 0011).
        const ids = [
          page.id,
          ...(frame.views ?? []).map((v) => viewFrameOf(page.id, v.id)),
        ];
        return ids.flatMap((id) => {
          const box = frames[id];
          return box
            ? [
                <Frame
                  frame={asideBy(box, room[id])}
                  frameId={id}
                  key={id}
                  onDragStart={beginFrameGesture}
                  page={page}
                  visible={inView.has(id)}
                />,
              ]
            : [];
        });
      })}
      {nodes.map((node) => {
        const frameId = nodeFrameOf(node.id);
        return (
          <NodeFrame
            frameId={frameId}
            key={frameId}
            node={node}
            onDragStart={beginFrameGesture}
            visible={inView.has(frameId)}
          />
        );
      })}
      <VariationsBeside />
      <CanvasComments />
      <DragOverlay />
      <SnapOverlay />
      <LinkOverlay />
      <CreateOverlay />
      <PenOverlay />
      <CanvasMarquee />
    </CanvasGround>
  );
};

/** Where a dragged node on the canvas is drawn: where the pointer holds it; null when not dragged. */
const movingTo = (
  s: ReturnType<typeof useDrag.getState>,
  frameId: string,
  grid: boolean
) =>
  s.dragged?.kind === "loose" && s.dragged.frame === frameId
    ? landingPoint(s.pointer, s.grab, s.free, grid)
    : null;

/**
 * A node placed on the canvas, in its own frame. Its box is made here, from what concerns this
 * node alone, so it stays the same object while the canvas pans and the frame is not redrawn.
 */
const NodeFrame = memo(
  ({
    frameId,
    node,
    onDragStart,
    visible,
  }: {
    frameId: string;
    node: DesignNode;
    onDragStart: ComponentProps<typeof Frame>["onDragStart"];
    visible: boolean;
  }) => {
    const size = useEditor((s) => s.sizes[frameId]);
    const held = useEditor((s) => s.held[frameId]);
    const breakpoints = useBreakpoints();
    const grid = useCanvasGrid((s) => s.visible);
    const movingX = useDrag((s) => movingTo(s, frameId, grid)?.x ?? null);
    const movingY = useDrag((s) => movingTo(s, frameId, grid)?.y ?? null);
    const aside = useVariations((s) => s.room[frameId]);
    const box = asideBy(
      {
        ...nodeFrameLayout(node, size, breakpoints),
        ...held,
        ...(movingX !== null && movingY !== null && { x: movingX, y: movingY }),
      },
      aside
    );
    return (
      <Frame
        frame={box}
        frameId={frameId}
        onDragStart={onDragStart}
        visible={visible}
      />
    );
  }
);
NodeFrame.displayName = "NodeFrame";
