/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
/** What is measured of each part of a component, in the browser. */
import { partAt } from "../../packages/framework-react-vite/src/testing/differences.ts";

export interface Part {
  readonly fontSize: string;
  readonly height: number;
  readonly lineHeight: string;
  readonly padding: string;
  /** Its slot, and its place among the elements of it. */
  readonly part: string;
  readonly width: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Every part under `root` whose slot is among `slots`, in the order of the page. */
export const partsUnder = (
  root: ParentNode,
  slots: readonly string[]
): Part[] => {
  const seen = new Map<string, number>();
  return [...root.querySelectorAll<HTMLElement>("[data-slot]")].flatMap(
    (el) => {
      const slot = el.getAttribute("data-slot") ?? "";
      // One that takes no room is not drawn: a drawer's handle at a side that has none.
      if (!slots.includes(slot) || el.getClientRects().length === 0) {
        return [];
      }
      const at = seen.get(slot) ?? 0;
      seen.set(slot, at + 1);
      const { height, width } = el.getBoundingClientRect();
      const { fontSize, lineHeight, padding } = getComputedStyle(el);
      return [
        {
          fontSize,
          height: round(height),
          lineHeight,
          padding,
          part: partAt(slot, at),
          width: round(width),
        },
      ];
    }
  );
};

/** Long enough drawn for what opens to have been placed: a change of place draws once more. */
export const settledFrames = async () => {
  for (let i = 0; i < 6; i += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: one frame after the other.
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};
