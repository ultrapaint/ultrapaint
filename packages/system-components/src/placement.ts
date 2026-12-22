/**
 * Which side of its trigger a popup opens on and which of the trigger's edges it lines up with,
 * where the frame has no room for what was asked. ui-sdk turns a popup to the opposite side and
 * pushes it back inside; it changes neither its edge nor its axis, so a menu at the end of a row
 * would slide off its trigger and a popover beside a trigger on a phone would be cut.
 */

type Side = "bottom" | "left" | "right" | "top";
type Align = "center" | "end" | "start";

export interface Placement {
  readonly align: Align;
  readonly side: Side;
}

/** Where a popup is asked to open, and whether it may open on the other axis where neither side has room. */
export interface AskedPlacement extends Placement {
  readonly anyAxis?: boolean;
  /** The space between the trigger and the popup. */
  readonly offset: number;
}

interface Box {
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

interface Size {
  readonly height: number;
  readonly width: number;
}

const OPPOSITE = {
  bottom: "top",
  left: "right",
  right: "left",
  top: "bottom",
} as const;

const isVertical = (side: Side) => side === "bottom" || side === "top";

/** What a popup's place depends on, every length in the same pixels. */
export interface Room {
  readonly boundary: Box;
  readonly popup: Size;
  readonly trigger: Box;
}

const fitsOn = (side: Side, offset: number, room: Room) => {
  const { boundary, popup, trigger } = room;
  const between = {
    bottom: boundary.bottom - trigger.bottom,
    left: trigger.left - boundary.left,
    right: boundary.right - trigger.right,
    top: trigger.top - boundary.top,
  }[side];
  return between >= offset + (isVertical(side) ? popup.height : popup.width);
};

/** Whether a popup lined up with the trigger's edge stays inside, along that edge. */
const alignFits = (align: "end" | "start", side: Side, room: Room) => {
  const { boundary, popup, trigger } = room;
  if (isVertical(side)) {
    return align === "start"
      ? trigger.left + popup.width <= boundary.right
      : trigger.right - popup.width >= boundary.left;
  }
  return align === "start"
    ? trigger.top + popup.height <= boundary.bottom
    : trigger.bottom - popup.height >= boundary.top;
};

export const placementIn = (
  { align, anyAxis = false, offset, side: asked }: AskedPlacement,
  room: Room
): Placement => {
  const others: readonly Side[] = isVertical(asked)
    ? ["right", "left"]
    : ["bottom", "top"];
  const stays =
    !anyAxis ||
    fitsOn(asked, offset, room) ||
    fitsOn(OPPOSITE[asked], offset, room);
  const side = stays
    ? asked
    : (others.find((other) => fitsOn(other, offset, room)) ?? asked);
  if (align === "center" || alignFits(align, side, room)) {
    return { align, side };
  }
  const flipped = align === "start" ? "end" : "start";
  return { align: alignFits(flipped, side, room) ? flipped : align, side };
};
