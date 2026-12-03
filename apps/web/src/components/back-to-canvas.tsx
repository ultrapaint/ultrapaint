/**
 * Back to canvas (ADR 0185): while a board view is shown in the page canvas's place, the way back
 * to the page canvas as it was left, its camera and its selection, floating at the top left of
 * the part of the canvas the panels leave. Escape does the same once nothing is picked on the
 * board (the board's surface, `surface.ts`).
 */
import { ArrowLeft } from "lucide-react";
import { useBoard } from "../state/board.ts";
import { useEditor } from "../state/editor.ts";
import { showPageCanvas } from "../state/panels.ts";
import { WayOut } from "./title-bar.tsx";

export const BackToCanvas = () => {
  const shown = useBoard((s) => s.open !== null);
  const presentation = useEditor((s) => s.workspace === "presentation");
  if (!shown || presentation) {
    return null;
  }
  return (
    <WayOut keys="Esc" onClick={showPageCanvas}>
      <ArrowLeft />
      Back to canvas
    </WayOut>
  );
};
