import { createVirtualizer } from "@ui-sdk/core";
import { type ReactNode, useLayoutEffect, useReducer, useState } from "react";

/** A row of a long list: how high it is, and the key it keeps while the list changes around it. */
interface VirtualRow {
  readonly key: string;
  readonly size: number;
}

/** Drawn beyond what is seen, either side, so a scroll shows rows already there. */
const OVERSCAN = 10;

const createRows = (padding: number) => {
  let rows: readonly VirtualRow[] = [];
  let places = new Map<string, number>();
  let kept: () => readonly (string | null)[] = () => [];
  let reading = false;
  let asked = false;
  /** Draws what `scroll` brings in at once: who asked for it is waiting for the rows. */
  const atOnce = <T,>(scroll: () => T): T => {
    asked = true;
    try {
      return scroll();
    } finally {
      asked = false;
    }
  };
  const placeOf = (key: string | null) =>
    key === null ? undefined : places.get(key);
  const virtualizer = createVirtualizer({
    count: () => rows.length,
    estimate: (index) => rows[index]?.size ?? 0,
    keep: () =>
      kept()
        .map(placeOf)
        .filter((index) => index !== undefined),
    key: (index) => rows[index]?.key ?? "",
    overscan: OVERSCAN,
    scrollMargin: padding,
  });
  return {
    /** The scroller's ref. */
    connect: (el: HTMLElement | null) =>
      el ? atOnce(() => virtualizer.connect(el)) : undefined,
    items: virtualizer.items,
    padding,
    /** Scrolls as far as it takes to show a row, and says whether the list has it. */
    scrollTo: (key: string) => {
      const index = placeOf(key);
      if (index !== undefined) {
        atOnce(() => virtualizer.scrollToIndex(index));
      }
      return index !== undefined;
    },
    set: (
      next: readonly VirtualRow[],
      keep: () => readonly (string | null)[]
    ) => {
      kept = keep;
      if (next === rows) {
        return;
      }
      rows = next;
      places = new Map(next.map(({ key }, index) => [key, index]));
      // Who draws the rows is being rendered with them, and has nothing to be told.
      reading = true;
      virtualizer.refresh();
      reading = false;
    },
    size: virtualizer.size,
    /**
     * Tells `listener` of other rows to draw. While the person scrolls it is told a frame later,
     * the rows beyond what is seen covering for it: told inside the scroll's own frame, it would
     * draw them there with all the frame has to do already.
     */
    subscribe: (listener: () => void) => {
      let frame = 0;
      const stop = virtualizer.subscribe(() => {
        if (reading) {
          return;
        }
        if (asked) {
          listener();
          return;
        }
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          listener();
        });
      });
      return () => {
        stop();
        cancelAnimationFrame(frame);
      };
    },
  };
};

type VirtualList = ReturnType<typeof createRows>;

/**
 * A list that draws only the rows near what its scroller shows. `connect` is the scroller's ref,
 * `scrollTo` shows a row by its key, and `VirtualRows` draws them. `rows` are read again only when
 * they are another array. `keep` names rows drawn wherever the scroller is, as the one with the
 * focus, which would lose it.
 */
const useVirtualRows = ({
  keep = () => [],
  padding = 0,
  rows,
}: {
  keep?: () => readonly (string | null)[];
  /** The room above the first row. */
  padding?: number;
  rows: readonly VirtualRow[];
}): VirtualList => {
  const [list] = useState(() => createRows(padding));
  list.set(rows, keep);
  return list;
};

/**
 * The rows of a list near what is seen, in a box as high as all of them; a scroll draws these
 * again and nothing around them. `children` draws the row at an index.
 */
const VirtualRows = ({
  children,
  end = 0,
  list,
}: {
  children: (index: number) => ReactNode;
  /** The room below the last row. */
  end?: number;
  list: VirtualList;
}) => {
  // `list` is the same through every scroll, and the rows read off it here would be kept with it.
  "use no memo";

  const [, redraw] = useReducer((drawn: number) => drawn + 1, 0);
  // Heard before the scroller is connected, so what it shows is drawn in the first paint.
  useLayoutEffect(() => list.subscribe(redraw), [list]);
  return (
    <div
      className="relative"
      data-slot="virtual-rows"
      role="presentation"
      style={{ height: list.padding + list.size() + end }}
    >
      {list.items().map(({ index, key, start }) => (
        <div
          className="absolute inset-x-0"
          key={key}
          role="presentation"
          style={{ top: list.padding + start }}
        >
          {children(index)}
        </div>
      ))}
    </div>
  );
};

export { useVirtualRows, type VirtualRow, VirtualRows };
