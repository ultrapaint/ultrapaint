/**
 * The layers of the whole canvas, read off its documents: every page with its tree, then the
 * nodes placed on the canvas beside the pages, the way Figma lists the frames of a page. A row
 * selects what it names on the canvas, and rows are dragged to move nodes — inside a page,
 * between pages, onto the canvas and back. A layer is renamed in its row, hidden and locked from
 * it, and found by typing into the filter above the tree. The tree answers the keyboard as the
 * WAI-ARIA tree pattern has it: the arrows walk and fold it, Enter selects, F2 renames. Its keys
 * are the command list's (`focusBindings.layersRow`); the tree hosts their scope.
 */
import { componentDocOf } from "@ultrapaint/contracts/component-names";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import { ownLayersOf } from "@ultrapaint/design-document/instance-layers";
import { nodeLabel } from "@ultrapaint/design-document/tree";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Layers as LayersIcon,
  ListChevronsDownUp,
  ListChevronsUpDown,
  Lock,
  LockOpen,
  MoreHorizontal,
  Plus,
  Search,
  Unlink,
  X,
} from "lucide-react";
import {
  createContext,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { CutText } from "../components/cut-text.tsx";
import { FileProblem } from "../components/file-problem.tsx";
import { IconButton } from "../components/icon-button.tsx";
import { NodeIcon } from "../components/node-icon.tsx";
import { PanelEmpty, PanelFailed } from "../components/panel.tsx";
import { CommandKeys } from "../components/shortcut-sheet.tsx";
import { PanelLoading } from "../components/splash.tsx";
import { newCanvas } from "../lib/canvas-actions.ts";
import { scopeKeyDown } from "../lib/keymap.ts";
import { describeLink } from "../lib/links.ts";
import {
  moveNode,
  renameNodeTo,
  setHidden,
  setLocked,
} from "../lib/node-actions.ts";
import { newPage, renamePageTo } from "../lib/page-actions.ts";
import { reveal } from "../lib/reveal.ts";
import {
  boardOpen,
  boardTree,
  offStage,
  showAllLayers,
  stageOpen,
  useBoard,
} from "../state/board.ts";
import { appComponentOf, useComponents } from "../state/components.ts";
import {
  type MenuTarget,
  openMenuAt,
  showMenu,
  useContextMenu,
} from "../state/context-menu.ts";
import { canvasNodes, useDocuments } from "../state/documents.ts";
import { type Selection, useEditor } from "../state/editor.ts";
import { nodeFrameOf, ownFrameOf } from "../state/frame-ref.ts";
import { useIsolation } from "../state/isolation.ts";
import { useRequest } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import {
  editedFrameOf,
  select,
  selectForMenu,
  selectPage,
  toggleSelected,
  useDrawnIn,
  useIsSelected,
  useSelectedPage,
} from "../state/selection.ts";
import { InlineInput } from "./canvases.tsx";
import { type Dragging, rowDrag, rowDrop, useDropHere } from "./layer-drag.ts";
import {
  type DropPosition,
  dropOf,
  type Folds,
  filterLayers,
  findItem,
  flip,
  isOpenIn,
  type LayerItem,
  layerKey,
  layerScope,
  NO_FOLDS,
  oneLevelFolded,
  oneLevelOpen,
  pageKey,
  revealed,
  startsPageGroup,
  treeMove,
  type VisibleRow,
  visibleRows,
  withQuery,
} from "./layer-tree.ts";
import { offsetsOf, useListWindow, windowOf } from "./list-window.ts";
import { problemParts } from "./page-problem.ts";

/**
 * A row's own indent, and where its chevron sits inside it. A level is the chevron and the gap
 * after it, so a child's chevron sits under its parent's icon.
 */
const ROW_PAD = 4;
const INDENT = 16;
const CHEVRON_CENTER = 8;
/**
 * Where a page's name starts, the rows' text edge: the row's 8px inset, its pad, its chevron's
 * 16px and the 4px after it. The heading over the canvas starts there too, and the filter's text.
 */
const NAME_EDGE = 8 + ROW_PAD + 16 + 4;
/** The size of a row's icons: its chevron, a node's icon, the filter's magnifier. */
const ICON = 14;
/**
 * The filter's magnifier is centred over the pages' chevrons and its text starts on their names:
 * the field is inset 8px as the rows are, inside its 1px border.
 */
const SEARCH_ICON_PAD = ROW_PAD + CHEVRON_CENTER - ICON / 2 - 1;
const SEARCH_TEXT_PAD = NAME_EDGE - 8 - 1 - SEARCH_ICON_PAD - ICON;

/** A node's row: the node, and the frame it is shown in. */
interface Row {
  frame: string;
  node: DesignNode;
}

const clearHover = () => useEditor.getState().setHover(null);

/** The row a key names, once it is drawn. */
const rowElement = (list: HTMLElement | null, key: string) =>
  list?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`) ?? null;

/** The frame a row's node is in: a row names the page, and the view of it the selection is in. */
const rowFrame = (frame: string) =>
  editedFrameOf(useEditor.getState().selection, frame);

/**
 * Selects what a row names: the page as a whole, or the node, Shift adding it to the rest. On a
 * Stage, what is not on it is shown on the page canvas, the Stage left for it (ADR 0012).
 */
const selectItem = (item: LayerItem, add: boolean) => {
  if (offStage(item.frame)) {
    if (item.page) {
      reveal({ page: item.page.id });
    } else if (item.node) {
      reveal({ frame: item.frame, nodeId: item.node.id });
    }
    return;
  }
  if (item.page) {
    selectPage(item.page.id);
    return;
  }
  if (!item.node) {
    return;
  }
  const at = { frame: rowFrame(item.frame), nodeId: item.node.id };
  if (add) {
    toggleSelected(at);
  } else {
    select(at);
  }
};

/** The row that stands for what is selected: the page's own for its root (ADR 0011), or the node's. */
const selectedKeyOf = (
  selection: Selection | null,
  selectedPage: string | null
) => {
  if (selectedPage) {
    return pageKey(selectedPage);
  }
  // A node selected in a view of a page is the page's row (ADR 0011).
  return selection
    ? layerKey(ownFrameOf(selection.frame), selection.nodeId)
    : null;
};

/**
 * The one row Tab reaches, the tree's focus roving among the others: the first of these that can
 * be seen, else the first row.
 */
const tabStopOf = (
  rows: readonly VisibleRow[],
  wanted: readonly (string | null)[]
) =>
  wanted.find((key) => key !== null && rows.some((r) => r.key === key)) ??
  rows[0]?.key ??
  null;

/** The treeitem a key was pressed on, or the focus went to; null for a field or a button in it. */
const treeItemKey = (target: EventTarget) => {
  const element = target as HTMLElement;
  return element.getAttribute("role") === "treeitem"
    ? (element.dataset.key ?? null)
    : null;
};

/**
 * Opens the way down to the selection whenever it changes (`revealed`). It is adjusted during
 * render rather than in an effect, so the opened tree paints in the same pass; `onReveal` hears of
 * the row, which takes the tree's focus and is scrolled to.
 */
const useRevealSelection = (
  items: readonly LayerItem[],
  setFolds: (next: (folds: Folds) => Folds) => void,
  onReveal: (key: string) => void
) => {
  const selection = useEditor((s) => s.selection);
  const selectedPage = useSelectedPage();
  const [revealedFor, setRevealedFor] = useState<Selection | null>(null);
  const key = selectedKeyOf(selection, selectedPage);
  if (selection && key && selection !== revealedFor) {
    setRevealedFor(selection);
    onReveal(key);
    setFolds((folds) => revealed(folds, items, key));
  }
};

/** The field above the tree that narrows it to the layers whose name holds what is typed. */
const LayerFilter = ({
  disabled = false,
  onDown,
  onQuery,
  query,
}: {
  /** While the layers are read, the field is drawn where it will be, not yet typed into. */
  disabled?: boolean;
  /** Down from the filter goes into what it found. */
  onDown: () => void;
  onQuery: (query: string) => void;
  query: string;
}) => {
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && query !== "") {
      e.stopPropagation();
      onQuery("");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      onDown();
    }
  };
  return (
    <div className="flex shrink-0 items-center px-2 pb-2">
      <InputGroup>
        <InputGroupAddon style={{ paddingLeft: SEARCH_ICON_PAD }}>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
          aria-label="Search layers"
          disabled={disabled}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search layers"
          style={{ paddingLeft: SEARCH_TEXT_PAD }}
          value={query}
        />
        {query === "" ? null : (
          <InputGroupAddon align="inline-end">
            <Tooltip>
              <TooltipTrigger
                render={
                  <InputGroupButton
                    aria-label="Clear search"
                    onClick={() => onQuery("")}
                    size="icon-xs"
                  >
                    <X />
                  </InputGroupButton>
                }
              />
              <TooltipContent>Clear search</TooltipContent>
            </Tooltip>
          </InputGroupAddon>
        )}
      </InputGroup>
    </div>
  );
};

/**
 * The panel's title, on the panel's 16px text edge as every left-card panel's is, the buttons
 * that fold every branch one level or open it one level more, each drawn only while there is a
 * level to fold or to open, and New page, in its place whether the canvas has pages or not.
 */
const LayersHeading = ({
  canAddPage,
  onFlip,
  rows = [],
}: {
  /** The tree is the canvas's pages: on a board, or in a component edited in place, it is not. */
  canAddPage: boolean;
  onFlip?: (keys: readonly string[]) => void;
  rows?: readonly VisibleRow[];
}) => {
  const toOpen = onFlip ? oneLevelOpen(rows) : [];
  const toFold = onFlip ? oneLevelFolded(rows) : [];
  const onCollapse =
    onFlip && toFold.length > 0 ? () => onFlip(toFold) : undefined;
  const onExpand =
    onFlip && toOpen.length > 0 ? () => onFlip(toOpen) : undefined;
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 pr-2 pl-4">
      <h2 className="flex-1 font-heading-xsmall">Layers</h2>
      {onCollapse ? (
        <IconButton
          className="text-muted-foreground"
          onClick={onCollapse}
          size="icon"
          tooltip="Collapse one level"
        >
          <ListChevronsDownUp />
        </IconButton>
      ) : null}
      {onExpand ? (
        <IconButton
          className="text-muted-foreground"
          onClick={onExpand}
          size="icon"
          tooltip="Expand one level"
        >
          <ListChevronsUpDown />
        </IconButton>
      ) : null}
      {canAddPage ? (
        <IconButton
          className="text-muted-foreground"
          onClick={newPage}
          size="icon"
          tooltip="New page"
        >
          <Plus />
        </IconButton>
      ) : null}
    </div>
  );
};

/**
 * On a Stage, whether Layers lists the canvas's whole tree or the Stage's pages alone (ADR 0012);
 * each Stage opens on its own pages.
 */
const StageScope = () => {
  const stage = useBoard((s) => stageOpen(s.open) !== null);
  const all = useBoard((s) => s.allLayers);
  const id = useId();
  if (!stage) {
    return null;
  }
  return (
    <div className="flex h-7 shrink-0 items-center justify-between gap-2 pr-3 pb-2 pl-4">
      <label className="font-body-small text-muted-foreground" htmlFor={id}>
        Show all layers
      </label>
      <Switch checked={all} id={id} onCheckedChange={showAllLayers} size="sm" />
    </div>
  );
};

/** The heights of the panel's lines, which the window of drawn rows is worked out from. */
const PAGE_ROW = 28;
/** The room an invalid page's message takes until it is measured: three lines and its padding. */
const PROBLEM_GUESS = 84;
/**
 * The room above a page whose row follows the layers of the page before, or the message of an
 * invalid page, and above an invalid page's own row: the pages' groups stand three times as far
 * apart as their rows' text (8px), an invalid page with its message one of them.
 */
const PAGE_GAP = 16;
const NODE_ROW = 28;
/** The heading over the nodes on the canvas: a section's title, its group set apart three times
 * as far as the rows inside it are from each other. */
const HEADING = 56;
/** The room above the first line. */
const LIST_PAD = 4;
/** The room below the last line: the panel's padding, kept under a list's last row. */
const LIST_END = 8;
/** Drawn beyond what is seen, either side, so a scroll shows rows already there. */
const OVERSCAN = 300;

/** What the panel shows instead of the tree, or null when there is one to show. */
const emptyOf = (canvas: string | null, count: number) => {
  if (canvas === null) {
    return (
      <PanelEmpty
        action={
          <Button onClick={newCanvas} size="sm" variant="secondary">
            New canvas
          </Button>
        }
        icon={<LayersIcon />}
        title="No canvas open"
      >
        Pick a canvas from the menu above, or start a new one.
      </PanelEmpty>
    );
  }
  return count === 0 ? (
    <PanelEmpty
      action={
        <Button onClick={newPage} size="sm" variant="secondary">
          New page
        </Button>
      }
      icon={<LayersIcon />}
      title="No pages yet"
    >
      The pages of this canvas and what is drawn on them are listed here.
    </PanelEmpty>
  ) : null;
};

/**
 * The rows drawn while the layers are read: two pages and their layers, in their places, the
 * second page's group set apart as it will be, and a layer's name after its icon's room.
 */
const SKELETON: readonly { level: 0 | 1; spaced?: true; width: number }[] = [
  { level: 0, width: 72 },
  { level: 1, width: 56 },
  { level: 1, width: 88 },
  { level: 0, spaced: true, width: 64 },
  { level: 1, width: 48 },
  { level: 1, width: 80 },
];

const LayersLoading = () => (
  <div
    aria-busy="true"
    aria-label="Loading layers"
    className="flex flex-col"
    role="status"
    style={{ paddingTop: LIST_PAD }}
  >
    {SKELETON.map((row, i) => (
      <div
        className="mx-2 flex h-7 items-center gap-1"
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list that never changes.
        key={i}
        style={{
          marginTop: row.spaced ? PAGE_GAP : 0,
          paddingLeft: ROW_PAD + row.level * INDENT,
        }}
      >
        <span className="size-4 shrink-0" />
        {/* A layer's icon and the 8px after it, as its row has them. */}
        {row.level === 1 ? (
          <span className="mr-1 shrink-0" style={{ width: ICON }} />
        ) : null}
        <span
          className="h-3 rounded-sm bg-muted motion-safe:animate-pulse"
          style={{ width: row.width }}
        />
      </div>
    ))}
  </div>
);

/**
 * The canvas's documents not read yet: their rows loading, or, when the read failed, that they
 * didn't load and the way to read them again (ADR 0023).
 */
const LayersUnloaded = ({ canvas }: { canvas: string }) =>
  useDocuments((s) => s.failed) ? (
    <PanelFailed
      onRetry={() => useDocuments.getState().load(canvas)}
      title="The layers didn’t load"
    />
  ) : (
    <LayersLoading />
  );

/**
 * A line of the list: a row, or the heading over the nodes placed on the canvas, or over the app
 * component edited in place.
 */
type Line =
  | { kind: "heading"; text: string }
  | { kind: "row"; row: VisibleRow; spaced: boolean };

/**
 * Layers: the page canvas's pages and what is placed beside them, the pages of an animation's
 * Stage, or an app component's tree on its board; a board view with no tree has no layers, and
 * says so rather than listing the pages behind it (ADR 0016).
 */
export const Layers = () => {
  const board = useBoard((s) => boardOpen(s.open));
  // Whether a component's board has a tree is known once the components are read: asked again
  // when they change.
  const components = useComponents((s) => s.components);
  const status = useComponents((s) => s.status);
  const tree = useMemo(
    () => (board && components ? boardTree(board, {}) : null),
    [board, components]
  );
  if (board === null || tree) {
    return <LayerList />;
  }
  let shown = (
    <PanelEmpty icon={<LayersIcon />} title="No layers on this board">
      Only an app component’s board has layers. Go back to the canvas to see
      your pages’ layers.
    </PanelEmpty>
  );
  if (board.view === "library" && status === "loading") {
    shown = <PanelLoading />;
  } else if (board.view === "library" && status === "failed") {
    shown = (
      <PanelFailed
        onRetry={() => useComponents.getState().load()}
        title="The components didn’t load"
      />
    );
  }
  return (
    <div className="flex h-full flex-col">
      <LayersHeading canAddPage={false} />
      {shown}
    </div>
  );
};

const LayerList = () => {
  const canvas = useEditor((s) => s.canvas);
  const allPages = useProject((s) => s.pages);
  const pages = allPages.filter((p) => p.canvas === canvas);
  const docs = useDocuments((s) => s.docs);
  const loaded = useDocuments((s) => s.loaded);
  const isolated = useIsolation((s) => s.isolated);
  // An instance's layers are drawn from its component's file (ADR 0015).
  const components = useComponents((s) => s.components);
  // On an app component's board (ADR 0016), its tree.
  const board = useBoard((s) => boardOpen(s.open));
  const stage = useBoard((s) => stageOpen(s.open) !== null);
  // On a Stage (ADR 0012), the pages it draws alone and nothing placed beside them, unless the
  // whole canvas is asked for.
  const staged = useBoard(
    useShallow((s) =>
      stageOpen(s.open) && !s.allLayers ? Object.keys(s.frames) : null
    )
  );
  const selection = useEditor((s) => s.selection);
  const selectedPage = useSelectedPage();
  const [folds, setFolds] = useState<Folds>(NO_FOLDS);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  /** How high each invalid page's message is drawn, by page, once it is measured. */
  const [problemHeights, setProblemHeights] = useState<
    Readonly<Record<string, number>>
  >({});
  const listRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<LayerItem | null>(null);
  /** A row to scroll to once it is drawn, and whether it takes the focus. */
  const [scrollTo, setScrollTo] = useState<{
    focus: boolean;
    key: string;
  } | null>(null);
  const listed = useListWindow(listRef);
  // The tree is built again only when the documents change: a canvas holds thousands of layers,
  // and a selection or a fold changes none of them.
  const { heading, items, nodes, onCanvas } = useMemo(() => {
    const tree = boardTree(board, docs);
    return layerScope({
      canvasNodes: (staged ? [] : canvasNodes(docs, canvas)).map((node) => ({
        frame: nodeFrameOf(node.id),
        node,
      })),
      edited: isolated && {
        component: isolated.component,
        frame: isolated.frame,
        root: docs[componentDocOf(isolated.component)]?.root ?? null,
      },
      // An app component's instance lists its own layers too (ADR 0015).
      layersOf: (node) =>
        ownLayersOf(node, (name) => appComponentOf(components, name)),
      pages: allPages.filter(
        (p) => p.canvas === canvas && (staged === null || staged.includes(p.id))
      ),
      roots: (id) => docs[id]?.root ?? null,
      tree: tree && board && { ...tree, name: board.item },
    });
  }, [allPages, board, canvas, docs, isolated, components, staged]);

  const { query } = folds;
  const shown = useMemo(() => filterLayers(items, query), [items, query]);
  const rows = useMemo(
    () => visibleRows(shown, isOpenIn(folds)),
    [shown, folds]
  );
  const tabStop = tabStopOf(rows, [
    focusKey,
    selectedKeyOf(selection, selectedPage),
  ]);

  // The lines drawn, with where each starts: the heading goes over the first node on the canvas.
  const lines: Line[] = [];
  const heights: number[] = [];
  let headed = false;
  for (const [index, row] of rows.entries()) {
    if (!headed && row.level === 1 && !row.item.page) {
      headed = true;
      lines.push({ kind: "heading", text: heading });
      heights.push(HEADING);
    }
    const spaced = startsPageGroup(
      rows,
      index,
      (page) =>
        page.item.page !== undefined &&
        docs[page.item.frame]?.problem !== undefined
    );
    lines.push({ kind: "row", row, spaced });
    if (row.item.page) {
      const problem = docs[row.item.frame]?.problem
        ? (problemHeights[row.item.frame] ?? PROBLEM_GUESS)
        : 0;
      heights.push(PAGE_ROW + problem + (spaced ? PAGE_GAP : 0));
    } else {
      heights.push(NODE_ROW);
    }
  }
  const tops = offsetsOf(heights);
  const total = tops.at(-1) as number;
  const { end, start } = windowOf(
    tops,
    listed.scrollTop - LIST_PAD,
    listed.height,
    OVERSCAN
  );
  const lineOf = (key: string) =>
    lines.findIndex((l) => l.kind === "row" && l.row.key === key);

  useRevealSelection(items, setFolds, (key) => {
    setFocusKey(key);
    setScrollTo({ focus: false, key });
  });

  /** A row to focus once it is drawn: a row off screen is drawn after the list scrolls to it. */
  const pendingFocus = useRef<string | null>(null);
  /** The last row asked for that was scrolled to: each is scrolled to once. */
  const scrolled = useRef<typeof scrollTo>(null);
  // A row asked for is scrolled to once it is a line of the list, and takes the focus if asked.
  useEffect(() => {
    if (scrollTo && scrollTo !== scrolled.current) {
      const index = lines.findIndex(
        (l) => l.kind === "row" && l.row.key === scrollTo.key
      );
      if (index >= 0) {
        listed.scrollIntoView(
          LIST_PAD + (tops[index] as number),
          LIST_PAD + (tops[index + 1] as number)
        );
        scrolled.current = scrollTo;
        if (scrollTo.focus) {
          pendingFocus.current = scrollTo.key;
        }
      }
    }
    const key = pendingFocus.current;
    const element = key === null ? null : rowElement(listRef.current, key);
    if (element) {
      pendingFocus.current = null;
      element.focus({ preventScroll: true });
    }
  });

  // A row the filter hides is shown again to be renamed.
  // While the panel is on screen, Rename from a menu types the new name into the row.
  useRequest("rename", (target) => {
    const key = layerKey(target.frame, target.nodeId);
    if (findItem(shown, key) === null) {
      setFolds((f) => withQuery(f, ""));
    }
    setRenaming(key);
    setScrollTo({ focus: false, key });
  });

  const flipRows = (keys: readonly string[]) => setFolds((f) => flip(f, keys));
  const toggle = (key: string) => flipRows([key]);

  const focusRow = (key: string) => {
    setFocusKey(key);
    const element = rowElement(listRef.current, key);
    if (element && lineOf(key) >= start && lineOf(key) < end) {
      element.focus();
    }
    setScrollTo({ focus: true, key });
  };

  /** The name is kept or dropped; a row that had the focus while it was typed gets it back. */
  const endRename = (key: string) => {
    const typing = listRef.current?.contains(document.activeElement) ?? false;
    setRenaming(null);
    if (typing) {
      requestAnimationFrame(() => focusRow(key));
    }
  };

  /** Moves the dragged row where it is dropped (`dropOf`). */
  const onDrop = async (over: LayerItem, position: DropPosition) => {
    const place =
      drag && dropOf(items, drag, over, position, rowFrame, onCanvas);
    if (drag?.node && place) {
      await moveNode({ frame: drag.frame, nodeId: drag.node.id }, place);
    }
  };

  /** Walks the tree from a row: the focus moves, or a row opens or folds. */
  const walkFrom = (key: string, pressed: string) => {
    const move = treeMove(rows, key, pressed);
    if (move && "focus" in move) {
      focusRow(move.focus);
    } else if (move) {
      // A row is opened only when folded, and folded only when open.
      toggle("expand" in move ? move.expand : move.collapse);
    }
  };

  /**
   * The tree's keys, for whichever row has the focus. They are kept from the canvas, whose own
   * arrows walk the selection and whose Enter edits text.
   */
  const onTreeKeyDown = scopeKeyDown("layersRow", (e) => {
    const key = treeItemKey(e.target);
    const item = key === null ? null : findItem(shown, key);
    return item
      ? {
          item,
          // F2 as a double-click: a layer of an instance is named in its main component.
          rename: () => {
            if (!item.layer) {
              setRenaming(item.key);
            }
          },
          select: (add) => selectItem(item, add),
          walk: (pressed) => walkFrom(item.key, pressed),
        }
      : null;
  });

  const onTreeFocus = (e: FocusEvent<HTMLDivElement>) => {
    const key = treeItemKey(e.target);
    if (key !== null) {
      setFocusKey(key);
    }
  };

  const onQuery = (next: string) => setFolds((f) => withQuery(f, next));

  const onFilterDown = () => {
    const [first] = rows;
    if (first) {
      focusRow(first.key);
    }
  };

  const canAddPage = canvas !== null && !board && !stage && !isolated;
  if (canvas !== null && !loaded) {
    return (
      <div className="flex h-full flex-col">
        <LayersHeading canAddPage={canAddPage} />
        <StageScope />
        <LayerFilter
          disabled
          onDown={onFilterDown}
          onQuery={onQuery}
          query=""
        />
        <LayersUnloaded canvas={canvas} />
      </div>
    );
  }
  const empty = emptyOf(canvas, pages.length + nodes.length);
  if (empty) {
    return (
      <div className="flex h-full flex-col">
        <LayersHeading canAddPage={canAddPage} />
        <StageScope />
        {empty}
      </div>
    );
  }

  const shared: Shared = {
    drag,
    endRename,
    onCanvas,
    onDrop,
    onProblemHeight: (page, height) =>
      setProblemHeights((all) =>
        all[page] === height ? all : { ...all, [page]: height }
      ),
    renaming,
    setDrag,
    setRenaming,
    tabStop,
    toggle,
  };

  return (
    <div className="flex h-full flex-col">
      <LayersHeading canAddPage={canAddPage} onFlip={flipRows} rows={rows} />
      <StageScope />
      <LayerFilter onDown={onFilterDown} onQuery={onQuery} query={query} />
      {shown.length === 0 ? (
        <div className="flex flex-col items-start gap-2 px-3 pt-1 pb-2">
          <p className="font-body-small text-muted-foreground">
            No layers match “{query.trim()}”.
          </p>
          <Button onClick={() => onQuery("")} size="sm" variant="secondary">
            Clear search
          </Button>
        </div>
      ) : null}
      <div
        aria-label="Layers"
        aria-multiselectable="true"
        className="group/tree min-h-0 flex-1 overflow-auto"
        onFocus={onTreeFocus}
        onKeyDown={onTreeKeyDown}
        ref={listRef}
        role="tree"
      >
        {/* Only the lines near what is seen are drawn; the rest is room. */}
        <div
          style={{
            boxSizing: "border-box",
            height: total + LIST_PAD + LIST_END,
            paddingTop: LIST_PAD + (tops[start] ?? 0),
          }}
        >
          {lines.slice(start, end).map((line) => {
            if (line.kind === "heading") {
              return (
                <div
                  className="flex items-end truncate pr-3 pb-2 font-heading-xsmall"
                  key="heading"
                  role="presentation"
                  style={{ height: HEADING, paddingLeft: NAME_EDGE }}
                >
                  {line.text}
                </div>
              );
            }
            const { row } = line;
            return row.item.page ? (
              <PageRow
                expanded={row.expanded}
                item={row.item}
                key={row.key}
                row={row}
                shared={shared}
                spaced={line.spaced}
              />
            ) : (
              <LayerRow
                expanded={row.expanded}
                item={row.item}
                key={row.key}
                row={row}
                shared={shared}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface Shared extends Dragging {
  endRename: (key: string) => void;
  /** An invalid page's message was drawn this high, by its page. */
  onProblemHeight: (page: string, height: number) => void;
  /** The row whose name is being typed. */
  renaming: string | null;
  setRenaming: (key: string | null) => void;
  /** The one row Tab reaches. */
  tabStop: string | null;
  toggle: (key: string) => void;
}

/** Whether the row's treeitem has the keyboard's focus: its name, cut short, shows itself whole. */
const RowFocus = createContext(false);

/**
 * A row's name, or the field its new name is typed into. The field opens with the name selected,
 * as a rename does in Figma, its text where the name was and in the name's weight; Enter keeps
 * what is typed, Escape or a click elsewhere drops it.
 */
const RowName = ({
  className,
  item,
  label,
  onRename,
  shared,
}: {
  /** The name's text role, which the field keeps. */
  className: string;
  item: LayerItem;
  label: string;
  onRename: (name: string) => void;
  shared: Shared;
}) => {
  const focused = use(RowFocus);
  if (shared.renaming === item.key) {
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/noNoninteractiveElementInteractions: it only selects the name the field opens with.
      <span
        className="min-w-0 flex-1"
        onFocus={(e) => (e.target as HTMLInputElement).select()}
      >
        {/* The field reaches 4px left, into the gap before the name: its border and padding
            (1px and 3px) set its text where the name was. */}
        <InlineInput
          className={cn(
            "-ml-1 h-6 w-[calc(100%+4px)] pr-1 pl-[3px]",
            className
          )}
          onCancel={() => shared.endRename(item.key)}
          onSubmit={(name) => {
            shared.endRename(item.key);
            onRename(name);
          }}
          value={label}
        />
      </span>
    );
  }
  return (
    // F2 renames from the keyboard.
    <CutText
      className={cn("min-w-0 truncate", className)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        // A layer of an instance is named in its main component (ADR 0015).
        if (!item.layer) {
          shared.setRenaming(item.key);
        }
      }}
      reveal={focused}
    >
      {label}
    </CutText>
  );
};

/**
 * The element of a row that is its treeitem: what the keyboard focuses. The tree is flat, each
 * row saying its level and its place among its siblings, so only the rows on screen are drawn.
 * What the row shows is its child, so that the focus ring and the selection colour are its alone.
 * A page's row that starts a group of its own has the group's room above it (`PAGE_GAP`). While
 * the keyboard's focus is on it, its name shows itself whole when cut (`RowFocus`): a press's
 * focus does not.
 */
const TreeItem = ({
  children,
  describedBy,
  item,
  label,
  onContextMenu,
  row,
  selected,
  shared,
  spaced = false,
}: {
  children: ReactNode;
  /** The element that says more about the row than its name: an invalid page's message. */
  describedBy?: string | undefined;
  item: LayerItem;
  label: string;
  onContextMenu: (e: MouseEvent) => void;
  row: VisibleRow;
  selected: boolean;
  shared: Shared;
  spaced?: boolean;
}) => {
  const [focused, setFocused] = useState(false);
  return (
    <div
      aria-describedby={describedBy}
      aria-expanded={row.expandable ? row.expanded : undefined}
      aria-label={label}
      aria-level={row.level}
      aria-posinset={row.position}
      aria-selected={selected}
      aria-setsize={row.siblings}
      className="outline-none"
      data-key={item.key}
      onBlur={(e) => {
        if (e.target === e.currentTarget) {
          setFocused(false);
        }
      }}
      onContextMenu={(e) => {
        // A row under this one has its own menu.
        if (
          (e.target as Element).closest('[role="treeitem"]') === e.currentTarget
        ) {
          onContextMenu(e);
        }
      }}
      onFocus={(e) => {
        if (e.target === e.currentTarget) {
          setFocused(e.currentTarget.matches(":focus-visible"));
        }
      }}
      role="treeitem"
      style={spaced ? { paddingTop: PAGE_GAP } : undefined}
      tabIndex={shared.tabStop === item.key ? 0 : -1}
    >
      <RowFocus value={focused}>{children}</RowFocus>
    </div>
  );
};

/** The focus ring of a row, drawn when its treeitem has the keyboard's focus. */
const FOCUS_RING =
  "[:focus-visible>&]:outline-2 [:focus-visible>&]:outline-ring [:focus-visible>&]:-outline-offset-2";

/**
 * A row's shape: inset from the panel's edges and rounded, filled while it is selected and,
 * lighter, while the pointer is over it or over what it names on the canvas. Only the pointer's
 * hover fades in; a selection the keyboard moves is filled at once.
 */
const ROW =
  "group relative mx-2 flex h-7 cursor-default items-center gap-1 rounded-md pr-1 hover:transition-colors hover:duration-100";
const rowTone = (selected: boolean, hovered: boolean) => {
  if (selected) {
    return "bg-accent";
  }
  return hovered ? "bg-accent/50" : "hover:bg-accent/50";
};

/**
 * Why a page cannot be drawn, under its row and in full: what is wrong with its file, in plain
 * words (`problemParts`), and where to fix it. It is as high as its words take; the list hears how
 * high, to place what is under it. Its row is described by it, so a screen reader says it too.
 */
const PageProblem = ({
  file,
  id,
  onHeight,
  problem,
}: {
  file: string;
  id: string;
  onHeight: (height: number) => void;
  problem: string;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    const report = () => onHeight(el.offsetHeight);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onHeight]);
  // Its words start under the page's name: the row's inset, its chevron and the gap after it.
  return (
    <div className="py-1 pr-2 pl-6" ref={ref}>
      <FileProblem
        id={id}
        parts={problemParts(problem)}
        title="Not a valid page."
      >
        Fix it in <span className="text-foreground">{file}</span> and the page
        is drawn again.
      </FileProblem>
    </div>
  );
};

/** A page's own row, with its menu, and why it cannot be drawn when its file is not a page. */
const PageRow = ({
  expanded,
  item,
  row: line,
  shared,
  spaced,
}: {
  expanded: boolean;
  item: LayerItem;
  row: VisibleRow;
  shared: Shared;
  spaced: boolean;
}) => {
  const page = item.page as Page;
  const problem = useDocuments((s) => s.docs[page.id]?.problem);
  const { key } = item;
  const selected = useSelectedPage() === page.id;
  const problemId = useId();
  const dropHere = useDropHere(key);
  const dropHandlers = rowDrop(item, shared);
  const selectThePage = () => {
    selectPage(page.id);
  };
  const target: MenuTarget = { kind: "page", pageId: page.id };
  const onContextMenu = (e: MouseEvent) => {
    selectThePage();
    openMenuAt(e, target);
  };
  const row = (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/noNoninteractiveElementInteractions lint/a11y/useKeyWithClickEvents: the treeitem around it takes the keys, through the tree.
    <div
      className={cn(
        ROW,
        "text-foreground",
        rowTone(selected, false),
        dropHere !== null && "ring-2 ring-primary ring-inset",
        FOCUS_RING
      )}
      data-row={key}
      onClick={() => selectItem(item, false)}
      {...dropHandlers}
      style={{ paddingLeft: ROW_PAD }}
    >
      <Chevron
        collapsed={!expanded}
        hidden={item.children.length === 0}
        onToggle={() => shared.toggle(key)}
      />
      <RowName
        className="font-body-medium"
        item={item}
        label={page.name}
        onRename={(name) => renamePageTo(page, name)}
        shared={shared}
      />
      {shared.renaming === key ? null : (
        <>
          <span className="ml-1 min-w-0 flex-1" />
          <RowMenu label={page.name} onOpen={selectThePage} target={target} />
        </>
      )}
    </div>
  );
  return (
    <TreeItem
      describedBy={problem ? problemId : undefined}
      item={item}
      label={page.name}
      onContextMenu={onContextMenu}
      row={line}
      selected={selected}
      shared={shared}
      spaced={spaced}
    >
      {row}
      {problem ? (
        <PageProblem
          file={page.file}
          id={problemId}
          onHeight={(height) => shared.onProblemHeight(page.id, height)}
          problem={problem}
        />
      ) : null}
    </TreeItem>
  );
};

/**
 * A row's fold button: 24px to point at, laid out in the 16px its level gives it, so it reaches
 * 4px into the room either side, and its chevron sits where the guides under it run. The chevron
 * is the node icons' size and stroke, so a row has one size of icon.
 */
const Chevron = ({
  collapsed,
  hidden,
  onToggle,
}: {
  collapsed: boolean;
  hidden: boolean;
  onToggle: () => void;
}) => (
  <IconButton
    className={cn(
      "-mx-1 shrink-0 text-muted-foreground",
      hidden && "invisible"
    )}
    onClick={(e: MouseEvent) => {
      e.stopPropagation();
      onToggle();
    }}
    size="icon-sm"
    tabIndex={-1}
    tooltip={collapsed ? "Expand" : "Collapse"}
  >
    {collapsed ? (
      <ChevronRight className="size-3.5" />
    ) : (
      <ChevronDown className="size-3.5" />
    )}
  </IconButton>
);

/**
 * One line per level the row is nested under, drawn where that level's chevron sits. The rows sit
 * flush against each other, so a line runs unbroken down the whole of a subtree, under the fill
 * of a row that has one: a selected row draws none, and a row the pointer is over hides its own.
 */
const DepthGuides = ({ ancestors }: { ancestors: readonly string[] }) => (
  <>
    {ancestors.map((id, level) => (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 w-px bg-border group-hover:invisible"
        key={id}
        style={{ left: ROW_PAD + level * INDENT + CHEVRON_CENTER }}
      />
    ))}
  </>
);

/** The menu a target opens, to tell whether the menu open is this row's. */
const menuKey = (target: MenuTarget) => {
  if (target.kind === "node") {
    return layerKey(target.frame, target.nodeId);
  }
  // A view's menu is its page's (ADR 0011): the page's row is the one it marks.
  return target.kind === "page" ? pageKey(ownFrameOf(target.pageId)) : null;
};

/**
 * The row's context menu, for a pointer that does not right-click, on a page's row as on a
 * layer's, shown at rest so every row shows it has actions. Opening it selects the row, so the canvas shows what the actions — and the shortcuts
 * they name — are about to touch.
 */
const RowMenu = ({
  label,
  onOpen,
  target,
}: {
  label: string;
  onOpen: () => void;
  target: MenuTarget;
}) => {
  const key = menuKey(target);
  const open = useContextMenu(
    (s) => s.open && s.request !== null && menuKey(s.request.target) === key
  );
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onOpen();
    showMenu(target, e.currentTarget);
  };
  return (
    <IconButton
      aria-expanded={open}
      aria-haspopup="menu"
      className="shrink-0 text-muted-foreground"
      label={`Actions for ${label}`}
      onClick={onClick}
      size="icon-sm"
      tabIndex={-1}
      tooltip="Actions"
    >
      <MoreHorizontal />
    </IconButton>
  );
};

/**
 * The eye or the lock of a row, as in Figma: shown while the pointer is over the row, and for
 * good while it is on, so that a hidden or a locked layer is seen to be one at a glance. Until
 * then they take no room from the name. Their tooltips name the keys that do the same.
 */
const RowToggle = ({
  children,
  command,
  label,
  on,
  onToggle,
}: {
  children: ReactNode;
  /** The command whose keys do it from the keyboard. */
  command: string;
  label: string;
  on: boolean;
  onToggle: () => void;
}) => (
  <IconButton
    aria-pressed={on}
    className={cn(
      "shrink-0 text-muted-foreground",
      !on && "hidden group-focus-within:flex group-hover:flex"
    )}
    label={label}
    onClick={(e: MouseEvent) => {
      e.stopPropagation();
      onToggle();
    }}
    size="icon-sm"
    tabIndex={-1}
    tooltip={
      <>
        {label} <CommandKeys id={command} />
      </>
    }
  >
    {children}
  </IconButton>
);

/** The lock, the eye and the menu at the end of a node's row. */
const RowControls = ({ row }: { row: Row }) => {
  const { frame } = row;
  // Hidden or shown at the breakpoint of the view the selection is in (ADR 0011).
  const node = useDrawnIn(row.node, frame);
  const target = { frame, nodeId: node.id };
  return (
    <>
      <RowToggle
        command="layers:lock"
        label={node.locked ? "Unlock" : "Lock"}
        on={node.locked === true}
        onToggle={() => setLocked(!node.locked, target)}
      >
        {node.locked ? <Lock /> : <LockOpen />}
      </RowToggle>
      <RowToggle
        command="layers:hide"
        label={node.hidden ? "Show" : "Hide"}
        on={node.hidden === true}
        onToggle={() => setHidden(!node.hidden, target)}
      >
        {node.hidden ? <EyeOff /> : <Eye />}
      </RowToggle>
      <RowMenu
        label={nodeLabel(row.node)}
        onOpen={() => select(target)}
        target={{ ...target, kind: "node" }}
      />
    </>
  );
};

const LayerRow = ({
  expanded,
  item,
  row: visible,
  shared,
}: {
  expanded: boolean;
  item: LayerItem;
  /** Where it is in the list: what it is written under, and whether that is hidden. */
  row: VisibleRow;
  shared: Shared;
}) => {
  const { frame, key } = item;
  const { guides, hiddenAbove } = visible;
  const node = item.node as DesignNode;
  const row: Row = { frame, node };
  const hasChildren = item.children.length > 0;
  const selected = useIsSelected(frame, node.id);
  const hovered = useEditor(
    (s) =>
      s.hover !== null &&
      ownFrameOf(s.hover.frame) === frame &&
      s.hover.nodeId === node.id
  );
  const dropHere = useDropHere(key);
  const dragHandlers = rowDrag(item, shared);
  const renaming = shared.renaming === key;
  const label = nodeLabel(node);
  const target = { frame, nodeId: node.id };
  const drawn = useDrawnIn(node, frame);

  /** Shift-click adds the row to the selection, or takes it out. */
  const onClick = (e: MouseEvent) => selectItem(item, e.shiftKey);
  const onMouseEnter = () => useEditor.getState().setHover(target);
  const onContextMenu = (e: MouseEvent) => {
    selectForMenu({ frame: rowFrame(frame), nodeId: node.id });
    openMenuAt(e, { frame, kind: "node", nodeId: node.id });
  };

  const line = (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/noNoninteractiveElementInteractions lint/a11y/useKeyWithClickEvents: the treeitem around it takes the keys, through the tree.
    <div
      className={cn(
        ROW,
        "font-body-medium text-foreground",
        rowTone(selected, hovered),
        dropHere === "inside" && "ring-2 ring-primary ring-inset",
        dropHere === "before" &&
          "shadow-[inset_0_2px_0_0_var(--color-primary)]",
        dropHere === "after" &&
          "shadow-[inset_0_-2px_0_0_var(--color-primary)]",
        FOCUS_RING
      )}
      data-row={key}
      draggable={!(renaming || item.layer)}
      onClick={onClick}
      {...dragHandlers}
      onMouseEnter={onMouseEnter}
      onMouseLeave={clearHover}
      style={{ paddingLeft: ROW_PAD + guides.length * INDENT }}
    >
      {selected || hovered ? null : <DepthGuides ancestors={guides} />}
      <Chevron
        collapsed={!expanded}
        hidden={!hasChildren}
        onToggle={() => shared.toggle(key)}
      />
      {/* A hidden layer's name is muted, the eye marking it; faded, it would not be read. */}
      <span
        className={cn(
          "flex min-w-0 flex-1 items-center gap-2",
          (drawn.hidden || hiddenAbove) && "text-muted-foreground"
        )}
      >
        <NodeIcon
          className="size-3.5 shrink-0 text-muted-foreground"
          node={node}
        />
        <RowName
          className="font-body-medium"
          item={item}
          label={label}
          onRename={(name) => renameNodeTo(name, target)}
          shared={shared}
        />
        {node.slot && !renaming ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <span className="min-w-0 max-w-[40%] shrink truncate font-body-small text-muted-foreground">
                  {node.slot}
                </span>
              }
            />
            <TooltipContent>Fills the {node.slot} slot</TooltipContent>
          </Tooltip>
        ) : null}
        {node.link && !renaming ? <LinkTag link={node.link} /> : null}
      </span>
      {renaming ? null : <RowControls row={row} />}
    </div>
  );

  return (
    <TreeItem
      item={item}
      label={label}
      onContextMenu={onContextMenu}
      row={visible}
      selected={selected}
      shared={shared}
    >
      {line}
    </TreeItem>
  );
};

/**
 * Where a layer leads in the presentation, after its name: an arrow and the page it leads to, or a
 * broken link's icon and "No page" when it leads to none, told apart by more than their colour.
 * The tooltip says the link itself.
 */
const LinkTag = ({ link }: { link: string }) => {
  const canvas = useEditor((s) => s.canvas);
  const pages = useProject((s) => s.pages);
  const { broken, label } = describeLink(
    pages.filter((p) => p.canvas === canvas),
    link
  );
  const shown = broken ? "No page" : label;
  const tip = broken ? `No page at ${link}` : link;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn(
              "flex min-w-0 shrink items-center gap-1 font-body-small",
              broken ? "text-destructive" : "text-muted-foreground"
            )}
          >
            {broken ? (
              <Unlink className="size-3 shrink-0" />
            ) : (
              <ArrowRight aria-hidden="true" className="size-3 shrink-0" />
            )}
            <span className="truncate">{shown}</span>
          </span>
        }
      />
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
};
