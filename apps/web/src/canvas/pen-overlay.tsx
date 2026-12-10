import type { Anchor, Point } from "@ultrapaint/design-document/vector-path";
import { writePath } from "@ultrapaint/design-document/vector-path";
import { useInv } from "../state/camera.ts";
import { useEditor } from "../state/editor.ts";
import { BRAND, OVER_FRAMES } from "./drag-overlay.tsx";
import { closesAt, usePen } from "./pen-tool.ts";

/** A point of the path being drawn: a square, filled while the pointer would close on it. */
export const PointMark = ({
  at,
  inv,
  on = false,
}: {
  at: Point;
  inv: number;
  on?: boolean;
}) => (
  <rect
    fill={on ? BRAND : "white"}
    height={7 * inv}
    stroke={BRAND}
    strokeWidth={1.5 * inv}
    width={7 * inv}
    x={at.x - 3.5 * inv}
    y={at.y - 3.5 * inv}
  />
);

/** A handle: a line from its point to a dot. */
export const HandleMark = ({
  faint = false,
  from,
  inv,
  to,
}: {
  /** A neighbour's handle, shown for the segment it shapes. */
  faint?: boolean;
  from: Point;
  inv: number;
  to: Point;
}) => (
  <g opacity={faint ? 0.45 : 1}>
    <line
      stroke={BRAND}
      strokeWidth={inv}
      x1={from.x}
      x2={to.x}
      y1={from.y}
      y2={to.y}
    />
    <circle
      cx={to.x}
      cy={to.y}
      fill="white"
      r={3 * inv}
      stroke={BRAND}
      strokeWidth={1.5 * inv}
    />
  </g>
);

/** The segment still to be put: from the last point to the pointer, curved by its handle. */
const nextSegment = (last: Anchor, pointer: Point) =>
  writePath([{ anchors: [last, pointer], closed: false }]);

/**
 * The path the Pen is drawing (ADR 0027), in the canvas's coordinates: its points, the handles of
 * the last one, and the segment the next press would put.
 */
export const PenOverlay = () => {
  const inv = useInv();
  const pen = useEditor((s) => s.mode === "pen");
  const anchors = usePen((s) => s.anchors);
  const pointer = usePen((s) => s.pointer);
  const last = anchors.at(-1);
  if (!(pen && last)) {
    return null;
  }
  const closing = pointer !== null && closesAt(anchors, pointer, 1 / inv);
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 overflow-visible"
      height={1}
      style={OVER_FRAMES}
      width={1}
    >
      {anchors.length > 1 ? (
        <path
          d={writePath([{ anchors, closed: false }])}
          fill="none"
          stroke={BRAND}
          strokeWidth={1.5 * inv}
        />
      ) : null}
      {pointer ? (
        <path
          d={nextSegment(last, closing && anchors[0] ? anchors[0] : pointer)}
          fill="none"
          stroke={BRAND}
          strokeDasharray={`${4 * inv} ${3 * inv}`}
          strokeWidth={inv}
        />
      ) : null}
      {last.in ? <HandleMark from={last} inv={inv} to={last.in} /> : null}
      {last.out ? <HandleMark from={last} inv={inv} to={last.out} /> : null}
      {anchors.map((a, i) => (
        <PointMark
          at={a}
          inv={inv}
          // biome-ignore lint/suspicious/noArrayIndexKey: points are only ever added at the end.
          key={i}
          on={i === anchors.length - 1 || (i === 0 && closing)}
        />
      ))}
    </svg>
  );
};
