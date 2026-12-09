/**
 * The Prototype place's panel (ADR 0012): what moves on the canvas, page by page. Each page that
 * moves, then each of its animated elements with what it moves ("Fade, move"); when it moves is
 * the timeline's to show. A row selects its page or its element, as the Layers panel does, and
 * the timeline plays the page the selection is in.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import { newAnimation } from "@ultrapaint/design-document/animation";
import { findNode, nodeLabel } from "@ultrapaint/design-document/tree";
import { Clapperboard, File } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { CutText } from "../components/cut-text.tsx";
import { updateSelection } from "../lib/node-actions.ts";
import { reveal } from "../lib/reveal.ts";
import { EmptyState } from "../panels/inspector-fields.tsx";
import { drawnRootOf, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { showRightPanel } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import { select } from "../state/selection.ts";
import {
  type MotionPage,
  motionPagesOf,
  pageOfFrame,
  usePrototypeFrame,
  whatMoves,
} from "./motion-pages.ts";

export const PrototypePanel = () => {
  const canvas = useEditor((s) => s.canvas);
  const pages = useProject((s) => s.pages);
  const docs = useDocuments((d) => d.docs);
  const moving = useMemo(
    () => motionPagesOf(pages, docs, canvas),
    [pages, docs, canvas]
  );
  const playedFrame = usePrototypeFrame();
  const played = pageOfFrame(playedFrame);
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 pr-2 pl-4">
        <h2 className="shrink-0 font-heading-xsmall">Prototype</h2>
      </div>
      {moving.length === 0 ? (
        <EmptyState
          action={<AnimateSelection />}
          icon={<Clapperboard />}
          title="Nothing moves yet"
        >
          Select an element on a page and add an animation in the Design tab.
        </EmptyState>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1.5 pb-2">
          {moving.map((m) => (
            <PageMotion
              key={m.page.id}
              motion={m}
              played={m.page.id === played ? playedFrame : null}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * What fills the empty panel: an animation on the element selected on a page, shown in the Design
 * tab. With no element selected, nothing to offer: the empty state says how.
 */
const AnimateSelection = () => {
  const canvas = useEditor((s) => s.canvas);
  const selection = useEditor((s) => s.selection);
  const root = useDocuments((d) =>
    selection && pageOfFrame(selection.frame) !== null
      ? drawnRootOf(d.docs, canvas, selection.frame)
      : null
  );
  const node = root && selection ? findNode(root, selection.nodeId) : null;
  if (!node || node === root) {
    return null;
  }
  return (
    <Button
      onClick={() => {
        updateSelection(
          { animation: newAnimation() as unknown as JsonValue },
          "Add animation"
        );
        showRightPanel("design");
      }}
      size="sm"
      variant="secondary"
    >
      Animate {nodeLabel(node)}
    </Button>
  );
};

/** A page that moves: its row, then a row per animated element, indented to its name. */
const PageMotion = ({
  motion,
  played,
}: {
  motion: MotionPage;
  /**
   * The frame the timeline plays this page in, its own or a view's, where its elements are
   * selected without moving the camera; null when it plays another page.
   */
  played: string | null;
}) => {
  const { page, tracks } = motion;
  const selected = useEditor((s) =>
    pageOfFrame(s.selection?.frame ?? null) === page.id
      ? (s.selection?.nodeId ?? null)
      : null
  );
  const root = useDocuments((d) => d.docs[page.id]?.root?.id ?? null);
  return (
    <section aria-label={page.name}>
      <button
        className={cn(
          "flex h-7 w-full items-center gap-2 rounded-md px-2 text-left font-body-small-medium hover:bg-foreground/6",
          selected !== null && selected === root && "bg-accent"
        )}
        onClick={() => reveal({ page: page.id })}
        type="button"
      >
        <File className="size-3.5 shrink-0 text-muted-foreground" />
        <CutText className="min-w-0 flex-1 truncate">{page.name}</CutText>
      </button>
      <ul className="flex flex-col">
        {tracks.map((t) => (
          <li key={`${t.id}:${t.index}`}>
            <button
              className={cn(
                "flex h-7 w-full items-center gap-2 rounded-md pr-2 pl-[1.875rem] text-left font-body-small hover:bg-foreground/6",
                t.id === selected && "bg-accent"
              )}
              onClick={() =>
                // On the page played, the camera stays; another page is brought into view.
                played === null
                  ? reveal({ frame: page.id, nodeId: t.id })
                  : select({ frame: played, nodeId: t.id })
              }
              type="button"
            >
              <CutText className="min-w-0 flex-1 truncate">{t.name}</CutText>
              <span className="shrink-0 text-muted-foreground">
                {whatMoves(t.animation)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
