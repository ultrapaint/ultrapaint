import type { Rect } from "@ultrapaint/contracts/preview";
import { nodeLabel } from "@ultrapaint/design-document/tree";
import { writePath } from "@ultrapaint/design-document/vector-path";
import { shapePath } from "@ultrapaint/design-document/vector-shapes";
import type { ReactNode } from "react";
import { useInv } from "../state/camera.ts";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { useEditor } from "../state/editor.ts";
import { boxOf, isCreateTool, useCreate, useShapeKind } from "./create-tool.ts";
import {
  type DragPicture,
  landingPoint,
  nodesDragged,
  offsetInDrag,
  useDrag,
} from "./drag.ts";

/** The canvas's own blue: what is dragged or drawn is what will be selected. */
export const BRAND = "var(--selection)";

/**
 * Above every frame: a node placed on the canvas is lifted over the pages (and an open comment
 * card over its neighbours), and the line saying where a drop lands inside it must not be
 * drawn underneath it.
 */
export const OVER_FRAMES = { zIndex: 2 };

/**
 * What a drag looks like: the element following the pointer as an outline, a component from the
 * Library as its picture once drawn, and where it would land; with Alt held over an instance, that
 * instance outlined to be swapped (ADR 0015). Drawn in the canvas's own
 * coordinates, so it zooms with the frames; strokes and labels keep their size on screen.
 */
export const DragOverlay = () => {
  const inv = useInv();
  const dragged = useDrag((s) => s.dragged);
  const drop = useDrag((s) => s.drop);
  const pointer = useDrag((s) => s.pointer);
  const grab = useDrag((s) => s.grab);
  const copy = useDrag((s) => s.copy);
  const free = useDrag((s) => s.free);
  const picture = useDrag((s) => s.picture);
  const grid = useCanvasGrid((s) => s.visible);
  if (!dragged) {
    return null;
  }
  // Dropped on the canvas, it lands on the grid; into a page, the page lays it out.
  const at =
    drop?.kind === "canvas"
      ? landingPoint(pointer, grab, free, grid)
      : { x: pointer.x - grab.x, y: pointer.y - grab.y };
  let label: string | null = copy ? "Copy" : null;
  if (drop?.kind === "canvas") {
    label =
      dragged.kind === "new"
        ? "Place on the canvas"
        : `${copy ? "Copy" : "Move"} onto the canvas`;
  } else if (dragged.kind === "new") {
    label = `Insert ${dragged.name}`;
  }
  const swap = drop?.kind === "swap" ? drop : null;
  return (
    <div
      className="pointer-events-none absolute top-0 left-0"
      style={OVER_FRAMES}
    >
      {dragged.kind === "node" &&
        // Each node carried where it is from the one pressed, which is labelled (ADR 0024).
        nodesDragged(dragged).map((carried) => {
          const { node, rect } = carried;
          const offset = offsetInDrag(dragged, carried);
          return (
            <div
              className="absolute rounded-sm"
              key={node.id}
              style={{
                background:
                  "color-mix(in srgb, var(--selection) 8%, transparent)",
                height: rect.height,
                left: at.x + offset.x,
                outline: `${1.5 * inv}px dashed ${BRAND}`,
                top: at.y + offset.y,
                width: rect.width,
              }}
            >
              {node.id === dragged.node.id ? (
                <Tag inv={inv}>
                  {dragged.nodes
                    ? `${dragged.nodes.length} elements`
                    : nodeLabel(dragged.node)}
                  {label ? ` · ${label}` : ""}
                </Tag>
              ) : null}
            </div>
          );
        })}
      {dragged.kind === "new" && (
        <NewOnCanvas
          at={at}
          fromLibrary={dragged.name !== ""}
          inv={inv}
          label={label}
          landing={drop !== null && !swap}
          picture={picture}
          pointer={pointer}
        />
      )}
      {drop?.kind === "into" && drop.box && <Box inv={inv} rect={drop.box} />}
      {drop?.kind === "into" && drop.line && (
        <Line inv={inv} rect={drop.line} />
      )}
      {swap && dragged.kind === "new" ? (
        <Box inv={inv} rect={swap.rect}>
          <Tag inv={inv}>Swap for {dragged.name}</Tag>
        </Box>
      ) : null}
    </div>
  );
};

/**
 * Something new dragged over the canvas. Where it would land, a component from the Library is
 * itself, faded and outlined, labelled with where it lands (ADR 0016), once its picture is drawn,
 * and the label under the pointer until then. Where it would not, the Library's chip says what it
 * is (`DragChip`) and the canvas draws nothing; a drag from outside the editor keeps its label.
 */
const NewOnCanvas = ({
  at,
  fromLibrary,
  inv,
  label,
  landing,
  picture,
  pointer,
}: {
  at: { x: number; y: number };
  fromLibrary: boolean;
  inv: number;
  label: string | null;
  landing: boolean;
  picture: DragPicture | null;
  pointer: { x: number; y: number };
}) => {
  if (picture && landing) {
    return (
      <div
        className="absolute rounded-sm"
        data-drag-picture
        style={{
          height: picture.height,
          left: at.x,
          outline: `${1.5 * inv}px dashed ${BRAND}`,
          top: at.y,
          width: picture.width,
        }}
      >
        <img
          alt=""
          className="size-full opacity-80"
          draggable={false}
          height={picture.height}
          src={picture.src}
          width={picture.width}
        />
        {label ? <Tag inv={inv}>{label}</Tag> : null}
      </div>
    );
  }
  if (!label || (fromLibrary && !landing)) {
    return null;
  }
  return (
    <div
      className="absolute"
      style={{ left: pointer.x, top: pointer.y + 16 * inv }}
    >
      <Tag inv={inv}>{label}</Tag>
    </div>
  );
};

/**
 * What the Group, Text and Shape tools will do: where a press would put the new node, and the
 * group or the shape being drawn with its size.
 */
export const CreateOverlay = () => {
  const inv = useInv();
  const mode = useEditor((s) => s.mode);
  const drop = useCreate((s) => s.drop);
  const from = useCreate((s) => s.from);
  const to = useCreate((s) => s.to);
  const keys = useCreate((s) => s.keys);
  const kind = useShapeKind((s) => s.kind);
  if (!isCreateTool(mode)) {
    return null;
  }
  const drawn = mode !== "text" && from && to ? boxOf(from, to, keys) : null;
  const shown =
    drawn !== null &&
    (mode === "shape" && kind === "line"
      ? drawn.width + drawn.height > 0
      : drawn.width > 0 && drawn.height > 0);
  return (
    <div
      className="pointer-events-none absolute top-0 left-0"
      style={OVER_FRAMES}
    >
      {drop?.kind === "into" && drop.box && <Box inv={inv} rect={drop.box} />}
      {drop?.kind === "into" && drop.line && (
        <Line inv={inv} rect={drop.line} />
      )}
      {shown && drawn ? (
        <div
          className="absolute"
          style={{
            height: drawn.height,
            left: drawn.x,
            top: drawn.y,
            width: drawn.width,
            ...(mode === "group" && {
              background:
                "color-mix(in srgb, var(--selection) 8%, transparent)",
              outline: `${1.5 * inv}px solid ${BRAND}`,
            }),
          }}
        >
          {mode === "shape" && from && to ? (
            <ShapeOutline
              box={drawn}
              inv={inv}
              kind={kind}
              rises={(to.x - from.x) * (to.y - from.y) < 0}
            />
          ) : null}
          <Tag inv={inv}>
            {Math.round(drawn.width)} × {Math.round(drawn.height)}
          </Tag>
        </div>
      ) : null}
    </div>
  );
};

/** The shape being drawn, as an outline in the canvas's blue. */
const ShapeOutline = ({
  box,
  inv,
  kind,
  rises,
}: {
  box: { height: number; width: number };
  inv: number;
  kind: Parameters<typeof shapePath>[0]["kind"];
  rises: boolean;
}) => {
  const path = shapePath({ kind }, box.width, box.height);
  const d =
    kind === "line" && rises
      ? `M0 ${box.height}L${box.width} 0`
      : writePath([path]);
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 overflow-visible"
      height={Math.max(box.height, 1)}
      width={Math.max(box.width, 1)}
    >
      <path
        d={d}
        fill={
          kind === "line"
            ? "none"
            : "color-mix(in srgb, var(--selection) 8%, transparent)"
        }
        stroke={BRAND}
        strokeWidth={1.5 * inv}
      />
    </svg>
  );
};

const Tag = ({ children, inv }: { children: ReactNode; inv: number }) => (
  <span
    className="absolute top-0 left-0 flex h-5 items-center whitespace-nowrap rounded-sm bg-selection px-1.5 font-body-small-medium text-white tabular-nums"
    style={{
      transform: `translateY(calc(-100% - ${4 * inv}px)) scale(${inv})`,
      transformOrigin: "bottom left",
    }}
  >
    {children}
  </span>
);

const Box = ({
  children,
  inv,
  rect,
}: {
  children?: ReactNode;
  inv: number;
  rect: Rect;
}) => (
  <div
    className="absolute"
    data-drop-box
    style={{
      background: "color-mix(in srgb, var(--selection) 6%, transparent)",
      height: rect.height,
      left: rect.x,
      outline: `${2 * inv}px solid ${BRAND}`,
      top: rect.y,
      width: rect.width,
    }}
  >
    {children}
  </div>
);

/** Where a knob sits on the bar: centred across it, at one end along it. */
const knobAt = (vertical: boolean, end: number, side: "left" | "top") => {
  const along = vertical ? "top" : "left";
  if (side !== along) {
    return "50%";
  }
  return end ? "100%" : 0;
};

/** A zero-width or zero-height rect, drawn as a bar with a knob at each end. */
const Line = ({ rect, inv }: { rect: Rect; inv: number }) => {
  const t = 2 * inv;
  const vertical = rect.width === 0;
  return (
    <div
      className="absolute"
      style={{
        background: BRAND,
        height: vertical ? rect.height : t,
        left: vertical ? rect.x - t / 2 : rect.x,
        top: vertical ? rect.y : rect.y - t / 2,
        width: vertical ? t : rect.width,
      }}
    >
      {[0, 1].map((end) => (
        <span
          className="absolute rounded-full bg-white"
          key={end}
          style={{
            border: `${t}px solid ${BRAND}`,
            height: 7 * inv,
            left: knobAt(vertical, end, "left"),
            top: knobAt(vertical, end, "top"),
            transform: "translate(-50%, -50%)",
            width: 7 * inv,
          }}
        />
      ))}
    </div>
  );
};
