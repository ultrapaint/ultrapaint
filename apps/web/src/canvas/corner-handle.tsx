/**
 * A handle on a corner of what is selected, or of the box around the frames picked together
 * (ADR 0024): a small white square edged in the
 * selection's colour, its size and place on screen the same at any zoom. The pointer drags it, and
 * the arrow keys size by it while it has the focus (`frame-keys.ts`), which only Tab gives it: a
 * press leaves the canvas's keys to the canvas.
 */
import {
  type MouseEventHandler,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
} from "react";
import { cn } from "@/lib/cn";
import { screenPx } from "./camera.ts";
import type { Corner } from "./frame.tsx";
import { type Sized, sizeByKey } from "./frame-keys.ts";

export const CORNERS: readonly Corner[] = ["nw", "ne", "sw", "se"];

const NAMES: Record<Corner, string> = {
  ne: "Resize from the top right",
  nw: "Resize from the top left",
  se: "Resize from the bottom right",
  sw: "Resize from the bottom left",
};

/** When a handle is drawn. Undrawn, it still hears the pointer where it would be. */
export type HandleDrawn = "always" | "never" | "over-frame";

/**
 * Drawn, it is scaled whole: a border thinner than a pixel of the canvas is drawn a pixel wide.
 * Undrawn, it has no transform, for each frame of the canvas has four handles, and the browser
 * goes over every element with one at each step of a zoom (ADR 0008). It is given the size it would
 * be scaled to, and no border, which would keep it larger than that far zoomed in. While a zoom of
 * many frames goes on it is not there at all, but on the page under the pointer: without it each
 * write of `--inv` takes two thirds of the time, and a press on another page's corner before the
 * zoom rests misses it.
 */
const DRAWN: Record<HandleDrawn, string> = {
  always: "size-2 border [transform:scale(var(--inv))]",
  never: "size-[calc(8px*var(--inv))] opacity-0 in-data-zooming-many:hidden",
  "over-frame":
    "size-[calc(8px*var(--inv))] opacity-0 in-data-zooming-many:not-group-hover/frame:hidden group-hover/frame:size-2 group-hover/frame:border group-hover/frame:opacity-100 group-hover/frame:[transform:scale(var(--inv))]",
};

export const CornerHandle = ({
  color,
  corner,
  drawn = "always",
  offset,
  onContextMenu,
  onPress,
  sized,
  tabStop,
}: {
  color: string;
  corner: Corner;
  drawn?: HandleDrawn;
  /** How far outside the box it is placed, in screen pixels. */
  offset: number;
  onContextMenu?: MouseEventHandler;
  onPress: (e: ReactPointerEvent) => void;
  /** What it sizes. */
  sized: Sized;
  /** Whether Tab stops at it: what it sizes is selected, in this view of it. */
  tabStop: boolean;
}) => {
  const north = corner[0] === "n";
  const west = corner[1] === "w";
  const out = screenPx(-offset);
  const ref = useRef<HTMLButtonElement>(null);
  // The arrows are the canvas's again once what it sizes is let go of.
  useEffect(() => {
    if (!tabStop) {
      ref.current?.blur();
    }
  }, [tabStop]);
  return (
    <button
      aria-description="The arrow keys resize, with Shift by ten"
      aria-hidden={!tabStop}
      aria-label={NAMES[corner]}
      className={cn(
        "pointer-events-auto absolute rounded-[1px] bg-white p-0 outline-none focus-visible:ring-2 focus-visible:ring-ring",
        corner === "nw" || corner === "se"
          ? "cursor-nwse-resize"
          : "cursor-nesw-resize",
        DRAWN[drawn]
      )}
      data-selection-handle={corner}
      onContextMenu={onContextMenu}
      onKeyDown={(e) => sizeByKey(e, corner, sized)}
      onPointerDown={onPress}
      ref={ref}
      style={{
        borderColor: color,
        bottom: north ? undefined : out,
        left: west ? out : undefined,
        right: west ? undefined : out,
        top: north ? out : undefined,
        transformOrigin: `${north ? "top" : "bottom"} ${west ? "left" : "right"}`,
      }}
      tabIndex={tabStop ? 0 : -1}
      type="button"
    />
  );
};
