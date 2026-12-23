/**
 * The box around the frames picked together (ADR 0024), with a handle on each corner that sizes
 * them as one, by the pointer (`beginPicksResize`) or by the arrow keys once Tab gives it the focus,
 * and its size under it. Drawn once the marquee is let go, around what it sizes: a locked node is
 * outside it. Not drawn in Interact mode, whose presses are the page's, nor while variations are
 * open, which moves the pages aside.
 */
import { useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { kindColor } from "../lib/selection-kind.ts";
import { sizeLabel } from "../lib/size-label.ts";
import { settledPicks, useCanvasPicks } from "../state/canvas-picks.ts";
import { useBreakpoints } from "../state/design-system.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { framesOnCanvas } from "../state/page-layout.ts";
import { useVariations } from "../state/variations.ts";
import { unionOf } from "./boxes.ts";
import { screenPx, useExactInv } from "./camera.ts";
import { CORNERS, CornerHandle } from "./corner-handle.tsx";
import { OVER_FRAMES } from "./drag-overlay.tsx";
import { beginPicksResize, unlockedPicks } from "./frame-gesture.ts";
import { BoxSizeTag } from "./selection-chrome.tsx";

const NONE: readonly string[] = [];

/** The frames picked that have the box around them; none while it is not drawn. */
export const useBoxedPicks = (): readonly string[] => {
  const picks = useCanvasPicks(settledPicks);
  const interacting = useEditor((s) => s.mode === "interact");
  const varying = useVariations((s) => s.open !== null);
  return interacting || varying ? NONE : picks;
};

export const PicksBox = () => {
  const picks = useBoxedPicks();
  return picks.length === 0 ? null : <Around picks={picks} />;
};

const Around = ({ picks }: { picks: readonly string[] }) => {
  const ref = useRef<HTMLDivElement>(null);
  useExactInv(ref);
  const docs = useDocuments((s) => s.docs);
  const breakpoints = useBreakpoints();
  // While they are sized, those the gesture took: one locked meanwhile is sized with them.
  const sizing = useCanvasPicks((s) => s.sizing);
  const box = useEditor(
    useShallow((s) => {
      const frames = framesOnCanvas(s, docs, breakpoints);
      return unionOf(
        (sizing ?? unlockedPicks(picks)).flatMap((id) => frames[id] ?? [])
      );
    })
  );
  const color = kindColor("element");
  return (
    <div
      className="pointer-events-none absolute"
      data-picks-box
      ref={ref}
      style={{
        ...OVER_FRAMES,
        height: box?.height,
        left: box?.x,
        outline: box ? `${screenPx(1)} solid ${color}` : undefined,
        top: box?.y,
        width: box?.width,
      }}
    >
      {box ? (
        <>
          {CORNERS.map((corner) => (
            <CornerHandle
              color={color}
              corner={corner}
              key={corner}
              // Where a frame's own are: centred on the line around it.
              offset={5}
              onPress={(e) => beginPicksResize(e, corner)}
              sized={{ picks }}
              tabStop
            />
          ))}
          <BoxSizeTag color={color} label={sizeLabel(box)} />
        </>
      ) : null}
    </div>
  );
};
