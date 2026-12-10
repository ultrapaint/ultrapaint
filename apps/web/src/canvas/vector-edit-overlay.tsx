/**
 * The points of a vector opened for them (ADR 0027), drawn over its frame in the frame's
 * coordinates: the outline of every path, the segment under the pointer, each point (filled when
 * selected) and the handles of the selected ones. It takes the presses its tool needs: with Move,
 * those over the vector, so a click elsewhere selects what is there and leaves the edit; with the
 * other tools, every press over the canvas.
 */
import { writePath } from "@ultrapaint/design-document/vector-path";
import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
} from "react";
import { useInv } from "../state/camera.ts";
import { showMenu } from "../state/context-menu.ts";
import { nodeIn, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { unionOf } from "./boxes.ts";
import { UNZOOM } from "./camera.ts";
import { BRAND } from "./drag-overlay.tsx";
import { HandleMark, PointMark } from "./pen-overlay.tsx";
import { isFollowing } from "./pointer-gesture.ts";
import { CANVAS_TAG } from "./selection-chrome.tsx";
import {
  doubleClickVectorEdit,
  leaveVectorEdit,
  pointForMenu,
  pressVectorEdit,
  reloadIfChanged,
  SEGMENT_REACH,
  type ToFrame,
  useVectorEdit,
} from "./vector-edit.ts";
import {
  cornerLabels,
  type EditLayer,
  handlesShown,
  keyOf,
  pathsInFrame,
  pointAt,
  segmentAt,
  subpathInFrame,
  toFrame,
} from "./vector-edit-model.ts";

/** How far around the vector a press with Move still belongs to it, in pixels of the screen. */
const AROUND = 24;
/** Wide enough to take every press over the canvas. */
const EVERYWHERE = { height: 1e6, width: 1e6, x: -5e5, y: -5e5 };

const CURSOR = {
  bend: "crosshair",
  cut: "crosshair",
  move: "default",
  paint: "cell",
  pen: "crosshair",
} as const;

/** The segment under the pointer, as path data in the frame. */
const hoveredSegment = (
  layers: readonly EditLayer[],
  hover: { x: number; y: number } | null,
  inv: number
) => {
  const hit = hover ? segmentAt(layers, hover, SEGMENT_REACH * inv) : null;
  const layer = hit ? layers[hit.layer] : undefined;
  const s = hit && layer?.paths[hit.path]?.subpaths[hit.sub];
  if (!(hit && layer && s)) {
    return null;
  }
  const inFrame = subpathInFrame(layer, s);
  const a = inFrame.anchors[hit.segment];
  const b = inFrame.anchors[(hit.segment + 1) % inFrame.anchors.length];
  return a && b ? writePath([{ anchors: [a, b], closed: false }]) : null;
};

/** The handles of the selected points, each from its point to its end, in the frame. */
/** Where the open vector takes presses: around it with Move, everywhere with the others. */
const captureOf = (
  layers: readonly EditLayer[],
  move: boolean,
  inv: number
) => {
  const box = move ? unionOf(layers.map((l) => l.box)) : null;
  if (!box) {
    return EVERYWHERE;
  }
  const pad = AROUND * inv;
  return {
    height: box.height + 2 * pad,
    width: box.width + 2 * pad,
    x: box.x - pad,
    y: box.y - pad,
  };
};

/** Leaves the edit when its vector is no longer what is selected, or the tool is no longer Select. */
const useLeaveWhenAway = (frame: string, nodeId: string) => {
  const away = useEditor(
    (s) =>
      s.mode !== "select" ||
      s.selection?.frame !== frame ||
      s.selection.nodeId !== nodeId
  );
  useEffect(() => {
    if (away) {
      leaveVectorEdit();
    }
  }, [away]);
};

/** Takes the vector again when it changes without the edit: an undo, an agent, a resize. */
const useFollowSaved = (frame: string, nodeId: string) => {
  const canvas = useEditor((s) => s.canvas);
  const node = useDocuments((s) => nodeIn(s.docs, canvas, frame, nodeId));
  const rect = useEditor((s) => s.rects[frame]?.[nodeId]);
  useEffect(() => {
    if (node !== undefined && rect !== undefined && !isFollowing()) {
      reloadIfChanged();
    }
  }, [node, rect]);
};

export const VectorEditOverlay = ({ frameId }: { frameId: string }) => {
  const target = useVectorEdit((s) => s.target);
  return target?.frame === frameId ? (
    <EditSurface frame={frameId} nodeId={target.nodeId} />
  ) : null;
};

const EditSurface = ({ frame, nodeId }: { frame: string; nodeId: string }) => {
  const inv = useInv();
  const ref = useRef<SVGSVGElement>(null);
  const layers = useVectorEdit((s) => s.layers);
  const selected = useVectorEdit((s) => s.selected);
  const tool = useVectorEdit((s) => s.tool);
  const hover = useVectorEdit((s) => s.hover);
  const marquee = useVectorEdit((s) => s.marquee);
  const penFrom = useVectorEdit((s) => s.penFrom);
  useLeaveWhenAway(frame, nodeId);
  useFollowSaved(frame, nodeId);

  const toLocal: ToFrame = (e) => {
    const origin = ref.current?.getBoundingClientRect();
    const { zoom } = useEditor.getState().view;
    return {
      x: (e.clientX - (origin?.left ?? 0)) / zoom,
      y: (e.clientY - (origin?.top ?? 0)) / zoom,
    };
  };
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) {
      return;
    }
    e.stopPropagation();
    pressVectorEdit(e, toLocal);
  };
  const onPointerMove = (e: ReactPointerEvent) =>
    useVectorEdit.setState({ hover: toLocal(e) });
  const onDoubleClick = (e: ReactMouseEvent) => {
    e.stopPropagation();
    doubleClickVectorEdit(toLocal(e));
  };
  const onContextMenu = (e: ReactMouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    pointForMenu(toLocal(e));
    showMenu({ frame, kind: "points", nodeId }, { x: e.clientX, y: e.clientY });
  };

  const capture = captureOf(layers, tool === "move", inv);
  const segment = tool === "paint" ? null : hoveredSegment(layers, hover, inv);
  const fromLayer = penFrom ? layers[penFrom.layer] : undefined;
  const fromPoint = penFrom ? pointAt(layers, penFrom) : undefined;
  const penStart =
    fromLayer && fromPoint ? toFrame(fromLayer, fromPoint) : null;
  return (
    <>
      <svg
        aria-hidden="true"
        className="absolute top-0 left-0 z-40 overflow-visible"
        height={1}
        onContextMenu={onContextMenu}
        onDoubleClick={onDoubleClick}
        onPointerDown={onPointerDown}
        onPointerLeave={() => useVectorEdit.setState({ hover: null })}
        onPointerMove={onPointerMove}
        ref={ref}
        style={{ cursor: CURSOR[tool], pointerEvents: "none" }}
        width={1}
      >
        <rect
          fill="transparent"
          height={capture.height}
          style={{ pointerEvents: "all" }}
          width={capture.width}
          x={capture.x}
          y={capture.y}
        />
        <g style={{ pointerEvents: "none" }}>
          {pathsInFrame(layers).map((p) => (
            <path
              d={p.d}
              fill="none"
              key={`${p.layer}.${p.path}`}
              stroke={BRAND}
              strokeWidth={inv}
            />
          ))}
          {segment ? (
            <path
              d={segment}
              fill="none"
              stroke={BRAND}
              strokeWidth={2.5 * inv}
            />
          ) : null}
          {penStart && hover ? (
            <line
              stroke={BRAND}
              strokeDasharray={`${4 * inv} ${3 * inv}`}
              strokeWidth={inv}
              x1={penStart.x}
              x2={hover.x}
              y1={penStart.y}
              y2={hover.y}
            />
          ) : null}
          {handlesShown(layers, selected).map((h) => (
            <HandleMark
              faint={h.faint}
              from={h.from}
              inv={inv}
              key={`${keyOf(h.ref)}.${h.which}`}
              to={h.to}
            />
          ))}
          {layers.flatMap((l, layer) =>
            l.paths.flatMap((p, path) =>
              p.subpaths.flatMap((s, sub) =>
                s.anchors.map((a, anchor) => {
                  const key = keyOf({ anchor, layer, path, sub });
                  return (
                    <PointMark
                      at={toFrame(l, a)}
                      inv={inv}
                      key={key}
                      on={selected.has(key)}
                    />
                  );
                })
              )
            )
          )}
          {marquee ? (
            <rect
              fill={BRAND}
              fillOpacity={0.08}
              height={marquee.height}
              stroke={BRAND}
              strokeWidth={inv}
              width={marquee.width}
              x={marquee.x}
              y={marquee.y}
            />
          ) : null}
        </g>
      </svg>
      <RadiusLabels inv={inv} layers={layers} selected={selected} />
    </>
  );
};

/** The radius of each rounded corner, out from it; where two would overlap, a selected one stays. */
const RadiusLabels = ({
  inv,
  layers,
  selected,
}: {
  inv: number;
  layers: readonly EditLayer[];
  selected: ReadonlySet<string>;
}) => (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute top-0 left-0 z-40"
  >
    {cornerLabels(layers, selected, 1 / inv).map((l) => (
      <div
        className="absolute flex h-0 w-0 items-center justify-center"
        data-corner-radius={l.key}
        key={l.key}
        style={{ left: l.x, top: l.y }}
      >
        <span
          className={CANVAS_TAG}
          style={{ background: BRAND, transform: UNZOOM }}
        >
          {l.text}
        </span>
      </div>
    ))}
  </div>
);
