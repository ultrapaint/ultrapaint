/**
 * The Animations place's panel (ADR 0012): the animations of the canvas. First its saved
 * animations, each said by its name and its presses in order, each press on the page it is
 * pressed on; New animation starts one on the page the selection is in, and the element selected
 * on the page its presses lead to is added as its next press. Then each page's, said by its page
 * and what it is there: its entrance ("Home", "Entrance"), a press ("Press Buy") or its exit
 * ("Exit"), then each of its animated elements with what it moves ("Fade, move"); when it moves
 * is the timeline's to show. An item's row opens its Stage, lit while it is open; an element's row
 * selects it, on its Stage there, and on the page canvas as the Layers panel does, where the
 * timeline plays the page the selection is in. Every change to a saved animation is one undo step.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import { newAnimation } from "@ultrapaint/design-document/animation";
import {
  animationKey,
  savedOf,
} from "@ultrapaint/design-document/animation-run";
import { findNode, nodeLabel } from "@ultrapaint/design-document/tree";
import { Clapperboard, Ellipsis, File, Plus, X } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { CutText } from "../components/cut-text.tsx";
import { promptDialog } from "../components/dialogs.tsx";
import { IconButton } from "../components/icon-button.tsx";
import {
  ROW_MENU,
  TargetMenuButton,
} from "../components/target-menu-button.tsx";
import { updateSelection } from "../lib/node-actions.ts";
import { reveal } from "../lib/reveal.ts";
import { EmptyState } from "../panels/inspector-fields.tsx";
import { openStage, stageOpen, useBoard } from "../state/board.ts";
import { openMenuAt } from "../state/context-menu.ts";
import { drawnRootOf, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { toPageCanvas } from "../state/location.ts";
import { showRightPanel } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import {
  addSavedPress,
  createSavedAnimation,
  deleteSavedAnimation,
  removeSavedPress,
  renameSavedAnimation,
  useCanvasPages,
  useRunLinks,
  useSavedAnimations,
} from "../state/saved-animations.ts";
import { select } from "../state/selection.ts";
import {
  type AnimationItem,
  animationItemsOf,
  pageOfFrame,
  type SavedItem,
  savedItemsOf,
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
  const animations = useSavedAnimations();
  const canvasPages = useCanvasPages();
  const links = useRunLinks();
  const saved = useMemo(
    () => savedItemsOf(animations, canvasPages, docs, links),
    [animations, canvasPages, docs, links]
  );
  const staged = useBoard((s) => stageOpen(s.open)?.item ?? null);
  const playedFrame = useAnimationsFrame();
  const played = staged === null ? pageOfFrame(playedFrame) : null;
  // A new animation starts on the page the selection is in, or the page the editor is on.
  const startPage =
    canvasPages.find((p) => p.id === pageOfFrame(playedFrame)) ??
    canvasPages[0] ??
    null;
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 pr-2 pl-4">
        <h2 className="shrink-0 font-heading-xsmall">Animations</h2>
        <div className="flex-1" />
        {startPage ? (
          <IconButton
            className="text-muted-foreground"
            onClick={() => {
              const id = createSavedAnimation(startPage);
              if (id !== null) {
                openStage(animationKey(savedOf(id)));
              }
            }}
            size="icon-sm"
            tooltip={`New animation from ${startPage.name}`}
            variant="ghost"
          >
            <Plus />
          </IconButton>
        ) : null}
      </div>
      {items.length === 0 && saved.length === 0 ? (
        <EmptyState
          action={<AnimateSelection />}
          icon={<Clapperboard />}
          title="Nothing moves yet"
        >
          Select an element on a page and add an animation in the Design tab.
        </EmptyState>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1.5 pb-2">
          {saved.map((item) => (
            <SavedRows item={item} key={item.key} open={item.key === staged} />
          ))}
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
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the right-click repeats the row's ⋯, which the keyboard reaches */}
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: as above */}
      <div
        className={cn(
          "group flex h-row items-center rounded-md pr-1 hover:bg-foreground/6",
          open && "bg-accent"
        )}
        onContextMenu={(e) => openMenuAt(e, { kind: "page", pageId: page.id })}
      >
        <button
          aria-current={open ? "true" : undefined}
          className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-md pr-1 pl-2 text-left font-body-medium"
          onClick={() => openStage(item.key)}
          type="button"
        >
          <File className="size-3.5 shrink-0 text-muted-foreground" />
          <CutText className="min-w-0 flex-1 truncate">{page.name}</CutText>
          <CutText className="max-w-1/2 shrink-0 truncate font-body-small text-muted-foreground">
            {label}
          </CutText>
        </button>
        <TargetMenuButton
          className={ROW_MENU}
          name={page.name}
          target={{ kind: "page", pageId: page.id }}
        />
      </div>
      <ul className="flex flex-col">
        {tracks.map((t) => (
          <li key={`${t.id}:${t.index}`}>
            <button
              className={cn(
                "flex h-row w-full items-center gap-2 rounded-md pr-2 pl-[1.875rem] text-left font-body hover:bg-foreground/6",
                t.id === selected && "bg-accent"
              )}
              onClick={() => pick(t.id)}
              type="button"
            >
              <CutText className="min-w-0 flex-1 truncate">{t.name}</CutText>
              <span className="shrink-0 font-body-small text-muted-foreground">
                {whatMoves(t.animation)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Rename a saved animation, as a prompt asks it. */
const askRename = async (item: SavedItem) => {
  const given = await promptDialog({
    confirmLabel: "Rename",
    defaultValue: item.animation.name,
    title: "Rename animation",
  });
  const name = given?.trim();
  if (name && name !== item.animation.name) {
    renameSavedAnimation(item.animation.id, name);
  }
};

/**
 * A saved animation: its row, said by its name and the page it starts on, with Rename and Delete,
 * then a row per press in order, and the element selected on the page its presses end on offered
 * as its next press.
 */
const SavedRows = ({
  item,
  open,
}: {
  item: SavedItem;
  /** Whether its Stage is the one open. */
  open: boolean;
}) => {
  const { animation, presses, start } = item;
  const selection = useEditor((s) => s.selection);
  const selectedPage = pageOfFrame(selection?.frame ?? null);
  const pick = (frame: string, nodeId: string) => {
    if (!open) {
      openStage(item.key);
    }
    select({ frame, nodeId });
  };
  return (
    <section aria-label={animation.name}>
      <div
        className={cn(
          "group flex h-row items-center rounded-md hover:bg-foreground/6",
          open && "bg-accent"
        )}
      >
        <button
          aria-current={open ? "true" : undefined}
          className="flex h-full min-w-0 flex-1 items-center gap-2 px-2 text-left font-body-medium"
          onClick={() => openStage(item.key)}
          type="button"
        >
          <Clapperboard className="size-3.5 shrink-0 text-muted-foreground" />
          <CutText className="min-w-0 flex-1 truncate">
            {animation.name}
          </CutText>
          <CutText className="max-w-1/2 shrink-0 truncate font-body-small text-muted-foreground">
            {start?.name ?? "A removed page"}
          </CutText>
        </button>
        <Menu>
          <MenuTrigger
            render={
              <IconButton
                className="text-muted-foreground opacity-0 focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100"
                label={`More for ${animation.name}`}
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <Ellipsis />
          </MenuTrigger>
          <MenuContent align="end" className="w-44">
            <MenuItem onSelect={() => askRename(item)}>Rename…</MenuItem>
            <MenuItem
              onSelect={() => {
                if (deleteSavedAnimation(animation.id) && open) {
                  toPageCanvas();
                }
              }}
              variant="destructive"
            >
              Delete
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
      <ol className="flex flex-col">
        {presses.map((press) => (
          <li className="group flex items-center" key={press.index}>
            <button
              className={cn(
                "flex h-row min-w-0 flex-1 items-center gap-2 rounded-md pr-2 pl-[1.875rem] text-left font-body hover:bg-foreground/6",
                press.page === null && "text-muted-foreground",
                press.page?.id === selectedPage &&
                  selection?.nodeId === press.node &&
                  "bg-accent"
              )}
              disabled={press.page === null}
              onClick={() => {
                if (press.page) {
                  pick(press.page.id, press.node);
                }
              }}
              type="button"
            >
              <CutText className="min-w-0 flex-1 truncate">
                {press.label}
              </CutText>
              <span className="shrink-0 font-body-small text-muted-foreground">
                {press.page?.name ?? "Not reached"}
              </span>
            </button>
            <IconButton
              className="text-muted-foreground opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
              label={`Remove ${press.label}`}
              onClick={() => removeSavedPress(animation.id, press.index)}
              size="icon-sm"
              variant="ghost"
            >
              <X />
            </IconButton>
          </li>
        ))}
      </ol>
      <NextPress item={item} />
    </section>
  );
};

/**
 * The element selected on the page a saved animation's presses end on, offered as its next press;
 * with none selected there and no press yet, what to select.
 */
const NextPress = ({ item }: { item: SavedItem }) => {
  const canvas = useEditor((s) => s.canvas);
  const selection = useEditor((s) => s.selection);
  const onLast =
    selection !== null &&
    item.last !== null &&
    pageOfFrame(selection.frame) === item.last.id;
  const root = useDocuments((d) =>
    onLast && selection ? drawnRootOf(d.docs, canvas, selection.frame) : null
  );
  const node = root && selection ? findNode(root, selection.nodeId) : null;
  if (!node || node === root) {
    return item.presses.length === 0 && item.last ? (
      <p className="pr-2 pl-[1.875rem] font-body-small text-muted-foreground">
        Select an element on {item.last.name} to add its press.
      </p>
    ) : null;
  }
  return (
    <button
      className="flex h-row w-full items-center gap-2 rounded-md pr-2 pl-[1.875rem] text-left font-body text-muted-foreground hover:bg-foreground/6 hover:text-foreground"
      onClick={() => addSavedPress(item.animation.id, node.id)}
      type="button"
    >
      <Plus className="size-3.5 shrink-0" />
      <CutText className="min-w-0 flex-1 truncate">
        Add press: {nodeLabel(node)}
      </CutText>
    </button>
  );
};
