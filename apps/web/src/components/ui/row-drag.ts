import {
  bindDrag,
  bindDragPreview,
  createAutoScroll,
  dragThreshold,
} from "@ui-sdk/core";
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useState,
} from "react";
import { createStore, type StoreApi, useStore } from "zustand";

/** Where a dragged row would land: above a row, inside it, or below it. */
export type DropPosition = "before" | "inside" | "after";

interface Landing {
  readonly over: string;
  readonly position: DropPosition;
}

interface RowDragOptions {
  /** Whether a row can be picked up. */
  canDrag: (key: string) => boolean;
  onDrop: (dragged: string, over: string, position: DropPosition) => void;
  /** Where a row dragged `y` of the way down another would land; null where it may not. */
  positionAt: (dragged: string, over: string, y: number) => DropPosition | null;
}

/**
 * The row a dragged one would land on. A store of its own: it changes many times a second, and
 * only the rows it leaves and reaches have anything to redraw.
 */
type LandingStore = StoreApi<{ landing: Landing | null }>;

const ROW = "[data-row]";

/** Follows a press on a row until it is dropped, drawn as a copy of the row under the pointer. */
const followDrag = (
  root: HTMLElement,
  down: PointerEvent,
  row: HTMLElement,
  store: LandingStore,
  options: () => RowDragOptions
) => {
  const dragged = row.dataset.row as string;
  const scroll = createAutoScroll();
  let preview: ReturnType<typeof bindDragPreview> | null = null;
  let at = { x: down.clientX, y: down.clientY };

  const read = () => {
    const over = document
      .elementFromPoint(at.x, at.y)
      ?.closest<HTMLElement>(ROW);
    const key = over && root.contains(over) ? over.dataset.row : undefined;
    let landing: Landing | null = null;
    if (over && key !== undefined) {
      const box = over.getBoundingClientRect();
      const position = options().positionAt(
        dragged,
        key,
        (at.y - box.top) / box.height
      );
      landing = position && { over: key, position };
    }
    const was = store.getState().landing;
    if (was?.over !== landing?.over || was?.position !== landing?.position) {
      store.setState({ landing });
    }
    return landing;
  };

  const end = () => {
    scroll.stop();
    root.removeEventListener("scroll", read);
    root.removeAttribute("data-dragging");
    preview?.remove();
    store.setState({ landing: null });
  };

  const stop = bindDrag(root, down, {
    cancelOnEscape: true,
    onEnd: (_event, canceled) => {
      // The rows may have scrolled under a pointer that stayed where it was.
      const landing = canceled || !preview ? null : read();
      end();
      if (landing) {
        options().onDrop(dragged, landing.over, landing.position);
      }
    },
    onMove: ({ x, y }) => {
      at = { x, y };
      preview?.move(x, y);
      const { left, right } = root.getBoundingClientRect();
      if (x >= left && x <= right) {
        scroll.update(x, y);
      } else {
        scroll.stop();
      }
      read();
    },
    onStart: () => {
      preview = bindDragPreview(row, at);
      preview.el.style.opacity = "0.7";
      root.setAttribute("data-dragging", "");
      root.addEventListener("scroll", read, { passive: true });
    },
    threshold: dragThreshold,
  });
  return () => {
    stop();
    end();
  };
};

/**
 * Rows dragged onto each other by the pointer: a list with `onPointerDown`, whose rows say their
 * keys in `data-row`. The list scrolls while the pointer is near its top or bottom, Escape puts
 * the row back, and `data-dragging` is on the list meanwhile. A finger scrolls the list instead.
 */
export const useRowDrag = (options: RowDragOptions) => {
  const [drag] = useState(() => {
    const store: LandingStore = createStore(() => ({ landing: null }));
    const latest: { options: RowDragOptions; stop: () => void } = {
      options,
      stop: () => undefined,
    };
    return {
      latest,
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        const target = e.target as Element;
        const row = target.closest<HTMLElement>(ROW);
        if (
          !row ||
          e.button !== 0 ||
          e.ctrlKey ||
          e.pointerType === "touch" ||
          target.closest("input") ||
          !latest.options.canDrag(row.dataset.row as string)
        ) {
          return;
        }
        latest.stop();
        latest.stop = followDrag(
          e.currentTarget,
          e.nativeEvent,
          row,
          store,
          () => latest.options
        );
      },
      store,
    };
  });
  useLayoutEffect(() => {
    drag.latest.options = options;
  });
  useEffect(() => () => drag.latest.stop(), [drag]);
  return { landings: drag.store, onPointerDown: drag.onPointerDown };
};

/** Where a dragged row would land on this one, if it is the one. */
export const useLandingOn = (landings: LandingStore, key: string) =>
  useStore(landings, ({ landing }) =>
    landing?.over === key ? landing.position : null
  );

export type { LandingStore };

/** How a row says that a dragged one would land above it, inside it or below it. */
export const landingClass: Readonly<Record<DropPosition, string>> = {
  after: "shadow-[inset_0_-2px_0_0_var(--color-primary)]",
  before: "shadow-[inset_0_2px_0_0_var(--color-primary)]",
  inside: "ring-2 ring-primary ring-inset",
};
