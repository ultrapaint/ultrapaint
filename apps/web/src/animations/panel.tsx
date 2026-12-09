/**
 * The Animations place's panel (ADR 0012): the animations of the canvas, each an item said by its
 * page and what it is there: its entrance ("Home", "Entrance"), a press ("Press Buy") or its exit
 * ("Exit"). Then each of
 * its animated elements with what it moves ("Fade, move"); when it moves is the timeline's to
 * show. An item's row opens its Stage, lit while it is open; an element's row selects it, on its
 * Stage there, and on the page canvas as the Layers panel does, where the timeline plays the page
 * the selection is in.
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
import { openStage, stageOpen, useBoard } from "../state/board.ts";
import { drawnRootOf, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { showRightPanel } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import { select } from "../state/selection.ts";
import {
  type AnimationItem,
  animationItemsOf,
  pageOfFrame,
  useAnimationsFrame,
  whatMoves,
} from "./items.ts";

export const AnimationsPanel = () => {
  const canvas = useEditor((s) => s.canvas);
  const pages = useProject((s) => s.pages);
  const docs = useDocuments((d) => d.docs);
  const items = useMemo(
    () => animationItemsOf(pages, docs, canvas),
    [pages, docs, canvas]
  );
  const staged = useBoard((s) => stageOpen(s.open)?.item ?? null);
  const playedFrame = useAnimationsFrame();
  const played = staged === null ? pageOfFrame(playedFrame) : null;
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 pr-2 pl-4">
        <h2 className="shrink-0 font-heading-xsmall">Animations</h2>
      </div>
      {items.length === 0 ? (
        <EmptyState
          action={<AnimateSelection />}
          icon={<Clapperboard />}
          title="Nothing moves yet"
        >
          Select an element on a page and add an animation in the Design tab.
        </EmptyState>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1.5 pb-2">
          {items.map((item) => (
            <ItemRows
              item={item}
              key={item.key}
              open={item.key === staged}
              played={item.page.id === played ? playedFrame : null}
              staged={staged !== null}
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

/**
 * An animation: its row, said by the page it plays on and what it is there, then a row per
 * animated element, indented to its name.
 */
const ItemRows = ({
  item,
  open,
  played,
  staged,
}: {
  item: AnimationItem;
  /** Whether its Stage is the one open. */
  open: boolean;
  /**
   * On the page canvas, the frame the timeline plays this page in, its own or a view's, where its
   * elements are selected without moving the camera; null when it plays another page.
   */
  played: string | null;
  /** Whether a Stage is open, this one or another. */
  staged: boolean;
}) => {
  const { label, page, tracks } = item;
  const selected = useEditor((s) =>
    pageOfFrame(s.selection?.frame ?? null) === page.id
      ? (s.selection?.nodeId ?? null)
      : null
  );
  const pick = (nodeId: string) => {
    if (open) {
      select({ frame: page.id, nodeId });
    } else if (staged) {
      // From another Stage: this one opens, its element picked there.
      openStage(item.key);
      select({ frame: page.id, nodeId });
    } else if (played === null) {
      reveal({ frame: page.id, nodeId });
    } else {
      // On the page played, the camera stays.
      select({ frame: played, nodeId });
    }
  };
  return (
    <section aria-label={`${page.name}, ${label}`}>
      <button
        aria-current={open ? "true" : undefined}
        className={cn(
          "flex h-7 w-full items-center gap-2 rounded-md px-2 text-left font-body-small-medium hover:bg-foreground/6",
          open && "bg-accent"
        )}
        onClick={() => openStage(item.key)}
        type="button"
      >
        <File className="size-3.5 shrink-0 text-muted-foreground" />
        <CutText className="min-w-0 flex-1 truncate">{page.name}</CutText>
        <CutText className="max-w-1/2 shrink-0 truncate font-body-small text-muted-foreground">
          {label}
        </CutText>
      </button>
      <ul className="flex flex-col">
        {tracks.map((t) => (
          <li key={`${t.id}:${t.index}`}>
            <button
              className={cn(
                "flex h-7 w-full items-center gap-2 rounded-md pr-2 pl-[1.875rem] text-left font-body-small hover:bg-foreground/6",
                t.id === selected && "bg-accent"
              )}
              onClick={() => pick(t.id)}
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
