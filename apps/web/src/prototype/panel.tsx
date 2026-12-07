/**
 * The Prototype place's panel (ADR 0012): the page being played and what moves on it, in the order
 * it moves, each from when it starts to when it arrives (a spring settles a little after). A row selects its element, whose animation the Design tab then shows; the timeline at
 * the foot of the canvas plays them.
 */
import { arrivalOf, tracksOf } from "@ultrapaint/design-document/animation";
import { Clapperboard } from "lucide-react";
import { useMemo } from "react";
import { cn } from "@/lib/cn";
import { EmptyState } from "../panels/inspector-fields.tsx";
import { useEditor } from "../state/editor.ts";
import { select } from "../state/selection.ts";
import { formatMs, usePageOf, usePrototypeFrame } from "./timeline.tsx";

export const PrototypePanel = () => {
  const frame = usePrototypeFrame();
  const page = usePageOf(frame);
  const tracks = useMemo(() => (page ? tracksOf(page) : []), [page]);
  const selected = useEditor((s) =>
    s.selection?.frame === frame ? s.selection.nodeId : null
  );
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 pr-2 pl-4">
        <h2 className="shrink-0 font-heading-xsmall">Prototype</h2>
      </div>
      {tracks.length === 0 ? (
        <EmptyState icon={<Clapperboard />} title="Nothing moves yet">
          Select an element of a page and add an animation in the Design tab. It
          plays on the canvas, from the timeline below it.
        </EmptyState>
      ) : (
        <ul className="flex flex-col px-1.5 py-1">
          {tracks.map((t) => (
            <li key={`${t.id}:${t.index}`}>
              <button
                className={cn(
                  "flex h-7 w-full items-center gap-2 rounded-md px-2 text-left font-body-small hover:bg-foreground/6",
                  t.id === selected && "bg-accent"
                )}
                onClick={() => frame && select({ frame, nodeId: t.id })}
                type="button"
              >
                <span className="min-w-0 flex-1 truncate">{t.name}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {formatMs(t.start)} →{" "}
                  {formatMs(t.start + arrivalOf(t.animation.transition))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
