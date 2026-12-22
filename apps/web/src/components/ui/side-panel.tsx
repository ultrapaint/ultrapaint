import {
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/cn";
import { Resizable, ResizableHandle, ResizablePanel } from "./resizable.tsx";

/** What a panel put away is to the layout: its row takes the width it needs, whatever this is. */
const AWAY = 1;
/** Its share of the space is given as less than that: at it, a fraction of a pixel puts it over. */
const AWAY_SHARE = AWAY / 2;

interface SidePanelProps {
  /** What the handle does: "Resize the left panel". */
  "aria-label": string;
  /** What floats just past the panel, over what the panel leaves. */
  beside?: ReactNode;
  children: ReactNode;
  /** Whether it is put away: `children` is then what is left of it, as wide as that needs. */
  collapsed: boolean;
  /** The width a double click on the handle gives it back. */
  defaultSize: number;
  maxSize: number;
  minSize: number;
  onCollapsedChange: (collapsed: boolean) => void;
  onSizeChange: (size: number) => void;
  side: "left" | "right";
  size: number;
}

/** An element's width, as it changes; 0 until it is on the page. */
const useWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    // With its fraction: a zoomed page's widths are seldom whole.
    const measure = () => setWidth(el.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
};

/**
 * A panel at one side of what it is in, over what is there and leaving the pointer to it, as wide
 * as `size` in pixels whatever the window's width. The handle at its inner edge resizes it, by
 * dragging or with the arrows (10px, 40 with Shift), and puts it away and back, with Enter or
 * dragged past half its least width. Brought back, by a double click too, it has the width it had;
 * a double click on one that is out gives it `defaultSize`, and Escape undoes a drag. Named by
 * `aria-label`.
 */
function SidePanel({
  "aria-label": label,
  beside,
  children,
  collapsed,
  defaultSize,
  maxSize,
  minSize,
  onCollapsedChange,
  onSizeChange,
  side,
  size,
}: SidePanelProps) {
  const [ref, space] = useWidth();
  // Only the first paint is laid out from it: the layout is known once the space is.
  const [first] = useState(size);
  // The width when the pointer went down: what a panel dragged away comes back with.
  const pressed = useRef(size);
  const share =
    space > 0 ? ((collapsed ? AWAY_SHARE : size) / space) * 100 : null;
  const layout = useMemo(() => {
    if (share === null) {
      return;
    }
    return side === "left" ? [share, 100 - share] : [100 - share, share];
  }, [share, side]);

  const panel = (
    <ResizablePanel
      className={cn(
        "flex flex-col overflow-visible",
        side === "right" && "items-end *:w-full",
        // Its row is as wide as what is on it, whatever share the layout gives it.
        collapsed && "shrink-0! basis-auto! *:w-auto"
      )}
      collapsedSize={`${AWAY}px`}
      collapsible
      defaultSize={`${first}px`}
      key="panel"
      maxSize={`${maxSize}px`}
      minSize={`${minSize}px`}
    >
      {children}
    </ResizablePanel>
  );
  const handle = (
    <ResizableHandle
      aria-label={label}
      aria-valuetext={collapsed ? "Hidden" : `${size} pixels`}
      className={cn("pointer-events-auto", collapsed && "h-11")}
      edge
      key="handle"
      onDoubleClick={(e) => {
        if (!collapsed) {
          e.preventDefault();
          onSizeChange(defaultSize);
        }
      }}
    />
  );
  const rest = (
    <ResizablePanel className="relative" key="rest">
      {beside}
    </ResizablePanel>
  );
  return (
    <Resizable
      className="pointer-events-none"
      largeStep={space > 0 ? (40 / space) * 100 : undefined}
      layout={layout}
      onLayoutChange={(next, details) => {
        // The window's width is no news to a panel whose own is in pixels.
        if (details.reason === "resize") {
          details.cancel();
          return;
        }
        const width = Math.round(
          ((next[side === "left" ? 0 : 1] ?? 0) / 100) * space
        );
        const dragged = details.reason === "drag";
        if (width <= AWAY) {
          if (dragged) {
            onSizeChange(pressed.current);
          }
          onCollapsedChange(true);
          return;
        }
        if (dragged || !collapsed) {
          onSizeChange(width);
        }
        if (collapsed) {
          onCollapsedChange(false);
        }
      }}
      onPointerDown={() => {
        pressed.current = size;
      }}
      ref={ref}
      step={space > 0 ? (10 / space) * 100 : undefined}
    >
      {side === "left" ? [panel, handle, rest] : [rest, handle, panel]}
    </Resizable>
  );
}

export { SidePanel };
