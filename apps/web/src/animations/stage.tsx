/**
 * An animation's Stage (ADR 0012), in the page canvas's place while it is open: the same camera,
 * on the board view's ground, over the real frames of the pages the animation passes through, in
 * order and nothing else. Each page is drawn in its own frame, so what is selected and edited
 * there is the page's; what the animation does not move is dimmed by a stylesheet of the Stage's
 * own (`stageCss`), never written into the design. Its timeline docks at the canvas's foot.
 *
 * The pages are laid out by the board view's state (`showStage`), again whenever a page's size on
 * the page canvas changes.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  animationOfKey,
  pagesOfAnimation,
  runOf,
  type Segment,
  stillIn,
} from "@ultrapaint/design-document/animation-run";
import { findNode } from "@ultrapaint/design-document/tree";
import { useLayoutEffect, useMemo } from "react";
import { CanvasGround } from "../canvas/canvas-ground.tsx";
import { DragOverlay } from "../canvas/drag-overlay.tsx";
import { Frame } from "../canvas/frame.tsx";
import { type StagePlace, showStage, useBoard } from "../state/board.ts";
import { drawnRootOf, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";

/** How much of itself an element the animation does not move keeps on the Stage. */
export const STAGE_DIM = 0.3;

/**
 * The stylesheet a Stage dims a segment's page with: each node that nothing of it moves drawn at
 * `STAGE_DIM` of its own opacity. Empty when everything moves.
 */
export const stageCss = (segment: Segment, root: DesignNode): string =>
  stillIn(segment, root)
    .map((id) => {
      const own = findNode(root, id)?.opacity ?? 1;
      const opacity = Math.round(own * STAGE_DIM * 1000) / 1000;
      return `[data-ed-node="${CSS.escape(id)}"]{opacity:${opacity}!important}`;
    })
    .join("\n");

/** Nothing to do: a Stage lays its pages out itself, and none is moved or resized there. */
const fixedInPlace = () => undefined;

export const StageCanvas = ({ open }: { open: StagePlace }) => {
  const animation = useMemo(() => animationOfKey(open.item), [open.item]);
  const canvas = useEditor((s) => s.canvas);
  const docs = useDocuments((d) => d.docs);
  const pages = useProject((s) => s.pages);
  const onStage = useMemo(
    () =>
      animation
        ? pagesOfAnimation(animation).flatMap((id) => {
            const page = pages.find((p) => p.id === id && p.canvas === canvas);
            return page ? [page] : [];
          })
        : [],
    [animation, pages, canvas]
  );
  // Each page as large as on the page canvas: laid out again when one is, or once it is read.
  const sizes = useEditor((s) =>
    onStage
      .map((p) => {
        const box = s.frames[p.id];
        return box ? `${box.width}x${box.height}` : "";
      })
      .join(" ")
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a page's new size lays the Stage out again.
  useLayoutEffect(() => showStage(open.item), [open.item, sizes]);
  const layout = useBoard((s) => s.frames);
  const run = useMemo(
    () =>
      animation
        ? runOf(animation, (page) => drawnRootOf(docs, canvas, page))
        : null,
    [animation, docs, canvas]
  );
  const cssOf = useMemo(() => {
    const out: Record<string, string> = {};
    for (const segment of run?.segments ?? []) {
      const root = drawnRootOf(docs, canvas, segment.page);
      if (root) {
        out[segment.page] = stageCss(segment, root);
      }
    }
    return out;
  }, [run, docs, canvas]);

  return (
    <CanvasGround
      background="board"
      onContextMenu={(e) => e.preventDefault()}
      overlay={
        onStage.length === 0 || run === null ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center font-body-small text-muted-foreground">
            Nothing moves here
          </div>
        ) : null
      }
    >
      {onStage.map((page) => {
        const box = layout[page.id];
        return box ? (
          <Frame
            css={cssOf[page.id]}
            fixed
            frame={box}
            frameId={page.id}
            key={page.id}
            onDragStart={fixedInPlace}
            page={page}
            visible
          />
        ) : null;
      })}
      <DragOverlay />
    </CanvasGround>
  );
};
