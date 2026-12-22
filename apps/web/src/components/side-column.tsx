import { type ReactNode, useEffect, useState } from "react";
import { SidePanel } from "@/components/ui/side-panel";
import { usePanels } from "../state/panels.ts";
import {
  readProjectItem,
  useProjectKey,
  writeProjectItem,
} from "../state/project-storage.ts";
import { EDGE } from "./title-bar.tsx";

export interface Bounds {
  readonly defaultWidth: number;
  readonly max: number;
  readonly min: number;
}

type Side = "left" | "right";

const clamp = (w: number, { min, max }: Bounds) =>
  Math.min(max, Math.max(min, Math.round(w)));

/**
 * Width of a side panel, clamped to its bounds and remembered across reloads, for each project. When the bounds
 * tighten (a panel allowed to be wide gives way to one that is not), the width shrinks to fit and
 * stays shrunk.
 */
export const usePanelWidth = (side: Side, bounds: Bounds) => {
  const base = `ultrapaint:panel-width:${side}`;
  // The project's own (ADR 0005): known once the project is read, and read again then.
  const storageKey = useProjectKey(base);
  const read = () => {
    const saved = Number(readProjectItem(base, storageKey ?? base));
    return saved ? clamp(saved, bounds) : bounds.defaultWidth;
  };
  const [stored, setStored] = useState(read);
  const [readFrom, setReadFrom] = useState(storageKey);
  if (readFrom !== storageKey) {
    setReadFrom(storageKey);
    setStored(read());
  }
  const [max, setMax] = useState(bounds.max);
  if (bounds.max !== max) {
    setMax(bounds.max);
    setStored((w) => Math.min(w, bounds.max));
  }
  const width = Math.min(stored, bounds.max);
  useEffect(() => {
    if (storageKey) {
      writeProjectItem(base, String(width), storageKey);
    }
  }, [base, storageKey, width]);
  const setWidth = (w: number) => setStored(clamp(w, bounds));
  return [width, setWidth] as const;
};

/**
 * One side of the window, floating over the canvas: a card resized, put away and brought back
 * from the handle at its inner edge (ADR 0016). Put away, `children` is the row left of it.
 */
export const SideColumn = ({
  beside,
  bounds,
  children,
  fixed = 0,
  onWidthChange,
  side,
  width,
}: {
  /** What floats just past the card. */
  beside?: ReactNode;
  bounds: Bounds;
  children: ReactNode;
  /** The part of the card no resizing changes: the rail. */
  fixed?: number;
  onWidthChange: (width: number) => void;
  side: Side;
  width: number;
}) => {
  const hidden = usePanels((s) => s[side]);
  return (
    <div className="pointer-events-none absolute z-30" style={{ inset: EDGE }}>
      <SidePanel
        aria-label={`Resize the ${side} panel`}
        beside={beside}
        collapsed={hidden}
        defaultSize={fixed + bounds.defaultWidth}
        maxSize={fixed + bounds.max}
        minSize={fixed + bounds.min}
        onCollapsedChange={(away) =>
          usePanels.getState().setHidden({ [side]: away })
        }
        onSizeChange={(size) => onWidthChange(size - fixed)}
        side={side}
        size={fixed + width}
      >
        {children}
      </SidePanel>
    </div>
  );
};
