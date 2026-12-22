/**
 * The link handle (ADR 0012): the round button beside an element of a page, while the Presentation
 * tab is open, that a link to another page is dragged from, or made from by the keyboard
 * (`link-tool.ts`); and the link being made, a line from the element to the page it would lead to.
 */
import type { Box } from "@ultrapaint/contracts/canvas-layout";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { ArrowRight } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { wordsLinkIn } from "../components/link-field.tsx";
import { clickedByPointer } from "../lib/clicked-by-pointer.ts";
import { type Selection, useEditor } from "../state/editor.ts";
import { frameRefOf, hasPresentationLinks } from "../state/frame-ref.ts";
import { allFrames } from "../state/surface.ts";
import { screenPx, UNZOOM, useExactInv } from "./camera.ts";
import { OVER_FRAMES } from "./drag-overlay.tsx";
import {
  beginLink,
  cancelLink,
  type LinkDraft,
  linkedBox,
  linkKey,
  startLink,
  useLinking,
} from "./link-tool.ts";

export const LinkHandle = ({
  color,
  frameId,
  node,
}: {
  color: string;
  frameId: string;
  node: DesignNode;
}) => {
  const offered = useEditor((s) => s.rightTab === "presentation");
  return offered &&
    hasPresentationLinks(frameRefOf(frameId)) &&
    !wordsLinkIn([node]) ? (
    <Handle
      color={color}
      from={{ frame: frameId, nodeId: node.id }}
      key={`${frameId} ${node.id}`}
    />
  ) : null;
};

const Handle = ({ color, from }: { color: string; from: Selection }) => {
  useEffect(() => cancelLink, []);
  const onKeyDown = (e: KeyboardEvent) => {
    // Held, the Escape that cancelled does nothing else.
    if (linkKey(e) || (e.key === "Escape" && e.repeat)) {
      e.preventDefault();
      e.stopPropagation();
    } else if (e.key === "Enter") {
      // Held, the key that linked does not begin another.
      if (!e.repeat) {
        startLink(from, color);
      }
      e.preventDefault();
      e.stopPropagation();
    }
  };
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-label="Link to a page"
            className="pointer-events-auto absolute top-1/2 left-full flex size-4 cursor-default items-center justify-center rounded-full text-white outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            onBlur={cancelLink}
            onClick={(e) => {
              if (!clickedByPointer(e)) {
                startLink(from, color);
              }
            }}
            onKeyDown={onKeyDown}
            onPointerDown={(e) => beginLink(e, from, color)}
            style={{
              background: color,
              marginLeft: screenPx(8),
              transform: `translateY(-50%) ${UNZOOM}`,
              transformOrigin: "left center",
            }}
            type="button"
          />
        }
      >
        <ArrowRight aria-hidden className="size-3" />
      </TooltipTrigger>
      <TooltipContent>
        Link to a page: drag it onto the page, or press Enter
      </TooltipContent>
    </Tooltip>
  );
};

const clamp = (n: number, from: number, length: number) =>
  Math.min(Math.max(n, from), from + length);

/** The link being made, above every frame. */
export const LinkOverlay = () => {
  const draft = useLinking((s) => s.draft);
  const start = draft && linkedBox(draft.from);
  return draft && start ? <LinkLine draft={draft} start={start} /> : null;
};

const LinkLine = ({ draft, start }: { draft: LinkDraft; start: Box }) => {
  const ref = useRef<HTMLDivElement>(null);
  useExactInv(ref);
  const box = draft.to === null ? undefined : allFrames()[draft.to];
  const x = start.x + start.width;
  const y = start.y + start.height / 2;
  // Dragged, it ends at the pointer; by the keyboard, at the page's nearest edge, or where it began.
  const near = box
    ? { x: clamp(x, box.x, box.width), y: clamp(y, box.y, box.height) }
    : { x, y };
  const end = draft.at ?? near;
  return (
    <div
      className="pointer-events-none absolute top-0 left-0"
      data-link-line
      ref={ref}
      style={{ ...OVER_FRAMES, color: draft.color }}
    >
      <svg aria-hidden className="absolute size-px overflow-visible">
        <line
          stroke="currentColor"
          style={{ strokeWidth: screenPx(2) }}
          x1={x}
          x2={end.x}
          y1={y}
          y2={end.y}
        />
        <circle
          cx={end.x}
          cy={end.y}
          fill="currentColor"
          style={{ r: screenPx(4) }}
        />
      </svg>
      {box ? (
        <div
          className="absolute"
          data-link-target={draft.to}
          style={{
            height: box.height,
            left: box.x,
            outline: `${screenPx(2)} solid currentColor`,
            top: box.y,
            width: box.width,
          }}
        />
      ) : null}
    </div>
  );
};
