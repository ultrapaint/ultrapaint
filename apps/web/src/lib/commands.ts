/**
 * Everything the editor can be asked to do, in one list, with the keys that do it. The Actions
 * bar (⌘K) runs a command; the key handler (`keymap.ts`) runs the same `run` when one of its
 * keys is pressed where the key works; the shortcut sheet, the Actions bar, the menus and the
 * buttons' tooltips show its keys from here. Some commands are keys only: they act on what is
 * selected or on what has the focus (a row of the Layers panel), so the Actions bar has nothing to
 * run for them. The Actions bar adds what depends on the moment beside them: the selection's own
 * menu, the pages, the canvases and the chats. A key is written once, as a chord (`keys.ts`).
 * The keys here are the defaults: the person may give a command others (`state/keybindings.ts`,
 * ADR 0004), and whatever matches or shows keys reads them through `keysNow` and `chordsNow`.
 */

import type {
  CombineOperation,
  ShapeKind,
} from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import type { Thread } from "@ultrapaint/contracts/threads";
import { COMBINE_LABELS, SHAPE_LABELS } from "@ultrapaint/design-document/tree";
import { flattens } from "@ultrapaint/design-document/vector-draw";
import { useShapeKind } from "../canvas/create-tool.ts";
import { endPen, undoPenPoint } from "../canvas/pen-tool.ts";
import {
  cornersToTurn,
  editSelectedVector,
  isEditingVector,
  roundedCornersOf,
  sameRadiusCorners,
  selectCornersWithRadius,
  selectRoundedCorners,
  turnCurvesIntoCorners,
  vectorEditKey,
} from "../canvas/vector-edit.ts";
import { openShortcutSheet } from "../components/shortcut-sheet.tsx";
import type { LayerItem, LayerStep } from "../panels/layer-tree.ts";
import { shellPlatform } from "../platform.ts";
import { openActions } from "../state/actions.ts";
import { useAgents } from "../state/agents.ts";
import {
  setView,
  zoomBy,
  zoomToFit,
  zoomToSelection,
} from "../state/camera.ts";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { useCanvasPicks } from "../state/canvas-picks.ts";
import { toggleCommenting, useComments } from "../state/comments.ts";
import type { MenuTarget } from "../state/context-menu.ts";
import {
  type LeftTab,
  type Mode,
  pagesOfCanvas,
  useEditor,
  type Workspace,
  workspaceOrder,
} from "../state/editor.ts";
import { overrideOf } from "../state/keybindings.ts";
import {
  rightHasSubject,
  showLeftPanel,
  showPageCanvas,
  showRightPanel,
  usePanels,
} from "../state/panels.ts";
import { reportError, useProject } from "../state/project.ts";
import { selectedPageNow } from "../state/selection.ts";
import { surfaceNow } from "../state/surface.ts";
import { variationsKey } from "../state/variations.ts";
import { newCanvas, openCanvas } from "./canvas-actions.ts";
import { pickFigmaFile } from "./import-figma.ts";
import { type Keys, keysLabel } from "./keys.ts";
import {
  type MenuAction,
  type MenuEntry,
  menuFor,
  runMenuAction,
} from "./menu-actions.ts";
import type { Item } from "./menu-model.ts";
import {
  actedOn,
  canCombine,
  combineSelection,
  deleteSelection,
  duplicateSelection,
  flattenSelection,
  INSERTED_ELEMENTS,
  insertElement,
  insertTarget,
  nodesOf,
  setHidden,
  setLocked,
  wrapSelection,
} from "./node-actions.ts";
import { copyNodeLink, copyPageLink } from "./node-links.ts";
import {
  deleteCanvasPicks,
  deletePages,
  duplicatePage,
  goToPage,
  newPage,
  zoomToPage,
} from "./page-actions.ts";
import { saidZoom } from "./say-zoom.ts";
import {
  arrowKey,
  editSelectedText,
  farArrowKey,
  openSelectionMenuByKey,
  stepBack,
  stepIn,
  undoOrRedo,
} from "./shortcuts.ts";
import { createThread } from "./start-thread.ts";
import { copyStyle, pasteStyle } from "./style-clipboard.ts";
import { openChat } from "./thread-actions.ts";
import { threadView } from "./thread-view.ts";

/** The sections of the Actions bar and of the shortcut sheet, in the order they are shown. */
export const commandGroups = [
  "Selection",
  "Layers",
  "Agents",
  "Tools",
  "Edit",
  "View",
  "Go to",
  "Panels",
  "Project",
] as const;
export type CommandGroup = (typeof commandGroups)[number];

/**
 * Where the window's keys work: `always` in a text field too, for what nothing is typed with;
 * `editor` outside text fields, in either workspace; `canvas` outside text fields on the canvas,
 * as the presentation shows no selection and leaves the browser its zoom keys. No key works while a
 * dialog, a menu or the settings are open.
 */
export type WindowScope = "always" | "editor" | "canvas";

/** A row of the Layers panel, which a key is pressed on. */
export interface LayerRow {
  item: LayerItem;
  /** Moves its layer past a sibling, into the one above it, or out of its parent. */
  move: (step: LayerStep) => void;
  rename: () => void;
  /** Selects what it names, Shift adding it to the rest. */
  select: (add: boolean) => void;
}

/** A canvas in the list of the project's canvases, which a key is pressed on. */
export interface CanvasRow {
  open: () => void;
  rename: () => void;
}

/**
 * The scopes something with the focus hosts: their keys go before the window's while it has the
 * focus, and its host says what the key is pressed on (`scopeKeyDown` in `keymap.ts`).
 */
export interface FocusTargets {
  canvasRow: CanvasRow;
  layersRow: LayerRow;
}
export type FocusScope = keyof FocusTargets;

/** A command's keys, and what reads them. */
interface Bound {
  /** Chords that do the same, not shown: Delete beside ⌫. */
  also?: readonly Keys[];
  /**
   * Its keys are what it acts by and cannot be changed: it reads which of them was pressed (the
   * arrows moving a selection), or leaves them to a tree that does.
   */
  fixed?: true;
  group: CommandGroup;
  /** What a menu item names to show the keys of what it does. */
  id: string;
  /** Its chords, as the sheet, the Actions bar and the menus show them. */
  keys?: readonly Keys[];
}

/**
 * What a key does. It gives back false when there was nothing to do it to, and the key is left to
 * the browser; anything else, and the key was the editor's. `pressed` is the key's
 * `KeyboardEvent.key`, for a command of several keys.
 */
type Run = (pressed?: string) => unknown;

/** A command of the editor's, run by the Actions bar and by its keys in the window. */
export type CommandSpec = Bound & {
  keywords?: string;
  /** Whether the Actions bar offers it now: always when not said. */
  offered?: () => boolean;
  /** Where its keys work; `editor` when not said. */
  scope?: WindowScope;
  /** Its name in the shortcut sheet, which lists it at any moment: said once, plainly. */
  sheetTitle?: string;
  /** Its name, read as the Actions bar opens: it can say what it would do now. */
  title: string | (() => string);
} & (
    | { clipboard?: never; run: Run }
    | {
        /**
         * The browser turns the chord into a clipboard event, which the editor takes
         * (`useClipboardEvents`): the key handler leaves it to the browser.
         */
        clipboard: "copy" | "cut" | "paste";
        run?: never;
      }
  );

/** A key of what has the focus, given what it is pressed on. */
export interface FocusBinding<S extends FocusScope> extends Bound {
  keys: readonly Keys[];
  /** As a command's `Run`, on what the key was pressed on. */
  run: (target: FocusTargets[S]) => unknown;
  scope: S;
  title: string;
}

/** A command as the Actions bar lists it. */
export interface Command {
  /** For an item of the selection's menu, what it does: the Actions bar draws the menu's icon. */
  action?: MenuAction;
  destructive?: boolean;
  /** Further words on the right of its title: where a page is, who a chat is with. */
  detail?: string;
  group: CommandGroup;
  id: string;
  /** Its keys, as this platform writes them. */
  keys?: string;
  /** Other words it is found by. */
  keywords?: string;
  run: () => void;
  title: string;
}

/** A command's id and the chords it has in the list, the defaults. */
interface Chorded {
  also?: readonly Keys[];
  id?: string;
  keys?: readonly Keys[];
}

/** A command's keys now, the person's when they changed them, as the sheet and the menus show them. */
export const keysNow = (b: Chorded): readonly Keys[] =>
  (b.id === undefined ? undefined : overrideOf(b.id)) ?? b.keys ?? [];

/**
 * Every chord a command is pressed with now, shown or not. Keys the person gave it replace its
 * default ones and the unshown ones beside them alike.
 */
export const chordsNow = (b: Chorded): readonly Keys[] =>
  (b.id === undefined ? undefined : overrideOf(b.id)) ?? [
    ...(b.keys ?? []),
    ...(b.also ?? []),
  ];

/** A key the editor answers to, as the shortcut sheet lists it. */
interface Shortcut {
  group: CommandGroup;
  /** As this platform writes them: `⇧⌘Z`, `Ctrl+Shift+Z`. */
  keys: string;
  title: string;
}

const editor = () => useEditor.getState();

/** The page selected as a whole (its root, ADR 0011); null for another node or nothing. */
const selectedPageOf = () => {
  const id = selectedPageNow();
  return useProject.getState().pages.find((p) => p.id === id) ?? null;
};

/** Copies the link to the page selected as a whole, or to the node selected. */
const copySelectionLink = () => {
  const { selection } = editor();
  const page = selectedPageOf();
  if (page) {
    copyPageLink(page);
  } else if (selection) {
    copyNodeLink(selection);
  }
};
const onCanvas = () => editor().workspace === "design";
/** A key that acts on what is selected or pressed in: the Actions bar has nothing to run. */
const keyOnly = () => false;

/** Each way of combining vectors and the key that, with ⌥⇧, combines them so. */
const COMBINE_KEYS: readonly (readonly [CombineOperation, string])[] = [
  ["union", "u"],
  ["subtract", "s"],
  ["intersect", "i"],
  ["exclude", "e"],
];

/** Whether a selected vector draws something other than its own paths, as flattening needs. */
const selectionFlattens = () =>
  nodesOf(actedOn()).some((f) => flattens(f.node));

/**
 * Picks a tool of the canvas; commenting shows the comments too. The presentation is clicked through
 * or commented on: C goes in and out of commenting there, as its button in the bar does. The tool
 * keys and the Actions bar both come here.
 */
const pickTool = (tool: Mode) => {
  if (editor().workspace === "presentation") {
    if (tool === "comment") {
      toggleCommenting();
    }
    return;
  }
  // A board view has its own few tools.
  if (!surfaceNow().modes.includes(tool)) {
    return;
  }
  editor().setMode(tool);
  if (tool === "comment" && !useComments.getState().visible) {
    useComments.getState().toggleVisible();
  }
};

/** Does something to every node selected, as one undo step; nothing when none is. */
const toSelection = (act: () => unknown) => () => {
  if (!editor().selection) {
    return false;
  }
  act();
  return true;
};

const leftPanels: readonly {
  tab: LeftTab;
  title: string;
  keywords?: string;
}[] = [
  { keywords: "chat threads agent", tab: "chat", title: "Agents" },
  { keywords: "tree outline", tab: "layers", title: "Layers" },
  {
    keywords: "design system tokens colours typography theme sync guidelines",
    tab: "designSystem",
    title: "Design system",
  },
  {
    keywords: "library insert assets",
    tab: "library",
    title: "Components",
  },
  {
    keywords: "motion animation timeline spring ease stage prototype",
    tab: "animations",
    title: "Animations",
  },
  { keywords: "feedback notes pins", tab: "comments", title: "Comments" },
  {
    keywords: "warnings errors lint design.md tokens fix",
    tab: "problems",
    title: "Problems",
  },
  { keywords: "history diff git", tab: "changes", title: "Changes" },
];

/** The canvas's tools; commenting is the presentation's too. */
const tools: readonly { keys: string; title: string; tool: Mode }[] = [
  { keys: "v", title: "Select", tool: "select" },
  { keys: "g", title: "Group: draw a container", tool: "group" },
  { keys: "t", title: "Text", tool: "text" },
  { keys: "p", title: "Pen: draw a path", tool: "pen" },
  {
    keys: "i",
    title: "Use components: press their buttons, open their menus",
    tool: "interact",
  },
  { keys: "h", title: "Pan, or hold Space", tool: "pan" },
  { keys: "c", title: "Comment", tool: "comment" },
];

/** The shapes drawn with the Shape tool, each with its key. */
const shapes: readonly { keys: string; kind: ShapeKind }[] = [
  { keys: "r", kind: "rectangle" },
  { keys: "o", kind: "ellipse" },
  { keys: "l", kind: "line" },
];

const shapeCommand = (s: (typeof shapes)[number]): CommandSpec => ({
  group: "Tools",
  id: `tool:${s.kind}`,
  keys: [s.keys],
  offered: onCanvas,
  run: () => {
    useShapeKind.setState({ kind: s.kind });
    pickTool("shape");
  },
  scope: "canvas",
  title: SHAPE_LABELS[s.kind],
});

const workspaceTitles: Record<Workspace, string> = {
  design: "Canvas",
  presentation: "Play presentation: click through the design",
};

const toolCommand = (t: (typeof tools)[number]): CommandSpec => {
  const both = t.tool === "comment";
  return {
    group: "Tools",
    id: `tool:${t.tool}`,
    keys: [t.keys],
    ...(both ? {} : { offered: onCanvas }),
    run: () => pickTool(t.tool),
    scope: both ? "editor" : "canvas",
    title: t.title,
  };
};

const workspaceCommand = (w: Workspace, i: number): CommandSpec => ({
  group: "View",
  id: `workspace:${w}`,
  // ⌃1–2 on a Mac, Alt+1–2 elsewhere: the browser keeps ⌘ on a Mac and Ctrl elsewhere for its
  // tabs.
  keys: [{ mac: `ctrl+${i + 1}`, other: `alt+${i + 1}` }],
  keywords: w === "presentation" ? "play preview" : "design edit",
  // The canvas is the page canvas, from a board view too (ADR 0016).
  run: () =>
    w === "design" ? showPageCanvas() : editor().setWorkspace("presentation"),
  scope: "always",
  title: workspaceTitles[w],
});

const panelCommands = (): CommandSpec[] => [
  {
    group: "Agents",
    id: "newChat",
    keywords: "thread agent prompt ask",
    run: () => {
      showLeftPanel("chat");
      createThread();
    },
    title: "New chat with an agent",
  },
  ...leftPanels.map(
    (p): CommandSpec => ({
      group: "Panels",
      id: `panel:${p.tab}`,
      ...(p.keywords ? { keywords: p.keywords } : {}),
      // Not the panel already in view, which showing would leave as it is.
      offered: () =>
        onCanvas() &&
        (usePanels.getState().left || useEditor.getState().leftTab !== p.tab),
      run: () => showLeftPanel(p.tab),
      title: `Show ${p.title}`,
    })
  ),
  {
    group: "Panels",
    id: "right:design",
    keywords: "inspector properties style",
    // The right panel is drawn only with something in it.
    offered: () => onCanvas() && rightHasSubject(),
    run: () => showRightPanel("design"),
    title: "Show the inspector",
  },
  {
    group: "Panels",
    id: "right:code",
    keywords: "jsx tailwind source",
    offered: () => onCanvas() && rightHasSubject(),
    run: () => showRightPanel("code"),
    title: "Show the code",
  },
  {
    group: "Panels",
    id: "toggleLeft",
    keywords: "sidebar",
    run: () => usePanels.getState().toggleLeft(),
    sheetTitle: "Show or hide the left panel",
    title: () =>
      usePanels.getState().left ? "Show the left panel" : "Hide the left panel",
  },
  {
    group: "Panels",
    id: "toggleRight",
    keywords: "sidebar inspector code",
    offered: onCanvas,
    run: () => usePanels.getState().toggleRight(),
    sheetTitle: "Show or hide the right panel",
    title: () =>
      usePanels.getState().right
        ? "Show the right panel"
        : "Hide the right panel",
  },
  {
    group: "Panels",
    id: "toggleAll",
    // As in Figma. Nothing is typed with it, so it works in a text field too; by the key's place
    // as well, a layout may type something else there.
    keys: ["mod+\\"],
    keywords: "sidebar focus",
    run: () => usePanels.getState().toggleAll(),
    scope: "always",
    title: "Hide or show the panels",
  },
];

/**
 * The Insert menu's elements, each a command of the Actions bar's while there is somewhere to put
 * it.
 */
const insertCommands = (): CommandSpec[] =>
  INSERTED_ELEMENTS.map(
    (element): CommandSpec => ({
      group: "Edit",
      id: `insert:${element.id}`,
      keywords: "add new element",
      offered: () => onCanvas() && insertTarget() !== null,
      run: () => insertElement(element.id),
      title: `Insert ${element.name.toLowerCase()}`,
    })
  );

const viewCommands = (): CommandSpec[] => [
  ...workspaceOrder.map(workspaceCommand),
  {
    group: "View",
    id: "zoomFit",
    keys: ["shift+1"],
    offered: onCanvas,
    run: saidZoom(zoomToFit),
    scope: "canvas",
    title: "Zoom to fit",
  },
  {
    group: "View",
    id: "zoomSelection",
    keys: ["shift+2"],
    offered: onCanvas,
    run: saidZoom(zoomToSelection),
    scope: "canvas",
    title: "Zoom to the selection",
  },
  {
    group: "View",
    id: "zoom100",
    keys: ["shift+0"],
    offered: onCanvas,
    run: saidZoom(() => setView({ zoom: 1 })),
    scope: "canvas",
    title: "Zoom to 100%",
  },
  {
    also: ["mod+plus"],
    group: "View",
    id: "zoomIn",
    keys: ["mod+="],
    offered: onCanvas,
    run: saidZoom(() => zoomBy(1.25)),
    scope: "canvas",
    title: "Zoom in",
  },
  {
    group: "View",
    id: "zoomOut",
    keys: ["mod+-"],
    offered: onCanvas,
    run: saidZoom(() => zoomBy(0.8)),
    scope: "canvas",
    title: "Zoom out",
  },
  {
    group: "View",
    id: "grid",
    // As in Figma: by the key's place too, a layout may type something else there.
    keys: ["mod+'"],
    keywords: "snap",
    offered: onCanvas,
    run: () => useCanvasGrid.getState().toggle(),
    scope: "canvas",
    sheetTitle: "Show or hide the grid; what is moved snaps to it",
    title: () =>
      useCanvasGrid.getState().visible ? "Hide the grid" : "Show the grid",
  },
];

const projectCommands = (): CommandSpec[] => [
  {
    group: "Project",
    id: "newPage",
    offered: () => useProject.getState().info.configured,
    run: () => {
      newPage();
    },
    title: "New page…",
  },
  {
    group: "Project",
    id: "newCanvas",
    offered: () => useProject.getState().info.configured,
    run: () => {
      newCanvas();
    },
    title: "New canvas…",
  },
  {
    group: "Project",
    id: "importFigma",
    keywords: "fig",
    offered: () => useProject.getState().info.configured,
    run: pickFigmaFile,
    title: "Import a Figma file…",
  },
  {
    group: "Project",
    id: "settings",
    keywords: "preferences configuration repository",
    run: () => useProject.getState().openSettings(true),
    title: () =>
      useProject.getState().settings ? "Settings" : "Set up the project",
  },
  {
    // The desktop app's: its tab closes, and its server stops, asked first when an agent is at
    // work there (ADR 0005).
    group: "Project",
    id: "closeProject",
    keywords: "tab stop",
    offered: () => shellPlatform().projects?.close !== undefined,
    run: () => {
      shellPlatform().projects?.close(undefined).catch(reportError);
    },
    title: "Close project",
  },
  {
    group: "Project",
    id: "shortcuts",
    keys: ["?"],
    keywords: "keyboard keys help",
    run: openShortcutSheet,
    title: "Keyboard shortcuts",
  },
];

/**
 * The keys that act on what is selected or on what the key is pressed in: no command of the
 * palette's, which offers the selection's own menu instead.
 */
const keyOnlyCommands = (): CommandSpec[] => [
  {
    group: "Project",
    // The id from before the Actions bar, kept: a person's own keys are saved by command id.
    id: "palette",
    keys: ["mod+k"],
    offered: keyOnly,
    run: openActions,
    scope: "always",
    title: "Search or ask an agent",
  },
  {
    clipboard: "copy",
    group: "Edit",
    id: "copy",
    keys: ["mod+c"],
    offered: keyOnly,
    scope: "canvas",
    title: "Copy",
  },
  {
    clipboard: "cut",
    group: "Edit",
    id: "cut",
    keys: ["mod+x"],
    offered: keyOnly,
    scope: "canvas",
    title: "Cut",
  },
  {
    clipboard: "paste",
    group: "Edit",
    id: "paste",
    keys: ["mod+v"],
    offered: keyOnly,
    scope: "canvas",
    title: "Paste",
  },
  {
    group: "Edit",
    id: "copyStyle",
    keys: ["mod+alt+c"],
    offered: keyOnly,
    run: () => copyStyle(),
    scope: "canvas",
    title: "Copy style",
  },
  {
    group: "Edit",
    id: "pasteStyle",
    keys: ["mod+alt+v"],
    offered: keyOnly,
    run: () => pasteStyle(),
    scope: "canvas",
    title: "Paste style",
  },
  {
    group: "Selection",
    id: "duplicate",
    keys: ["mod+d"],
    offered: keyOnly,
    // A page selected as a whole is duplicated with its file (ADR 0011).
    run: () => {
      const page = selectedPageOf();
      if (page) {
        duplicatePage(page);
        return true;
      }
      return toSelection(() => duplicateSelection())();
    },
    scope: "canvas",
    title: "Duplicate",
  },
  {
    group: "Selection",
    id: "copyLink",
    keywords: "share url reference agent",
    offered: () => onCanvas() && editor().selection !== null,
    run: copySelectionLink,
    title: "Copy link to the selection",
  },
  {
    group: "Selection",
    id: "wrap:group",
    keys: ["mod+g"],
    offered: keyOnly,
    run: toSelection(() => wrapSelection("group")),
    scope: "canvas",
    title: "Wrap in a group",
  },
  {
    group: "Selection",
    id: "wrap:row",
    keys: ["mod+alt+g"],
    offered: keyOnly,
    run: toSelection(() => wrapSelection("row")),
    scope: "canvas",
    title: "Wrap in a row",
  },
  {
    group: "Selection",
    id: "wrap:column",
    keys: ["mod+shift+g"],
    offered: keyOnly,
    run: toSelection(() => wrapSelection("column")),
    scope: "canvas",
    title: "Wrap in a column",
  },
  ...COMBINE_KEYS.map(
    ([operation, key]): CommandSpec => ({
      group: "Selection",
      id: `combine:${operation}`,
      keys: [`alt+shift+${key}`],
      keywords: "boolean vector shape logo",
      offered: () => onCanvas() && canCombine(),
      run: () => {
        if (!canCombine()) {
          return false;
        }
        combineSelection(operation);
        return true;
      },
      scope: "canvas",
      title: `Combine: ${COMBINE_LABELS[operation]}`,
    })
  ),
  {
    group: "Selection",
    id: "flatten",
    keys: ["mod+e"],
    keywords: "vector outline path",
    offered: () => onCanvas() && selectionFlattens(),
    run: () => {
      if (!selectionFlattens()) {
        return false;
      }
      flattenSelection();
      return true;
    },
    scope: "canvas",
    title: "Flatten",
  },
  {
    group: "Selection",
    id: "selectRoundedCorners",
    keywords: "vector points radius",
    offered: () => isEditingVector() && roundedCornersOf().size > 0,
    run: selectRoundedCorners,
    scope: "canvas",
    title: "Select rounded corners",
  },
  {
    group: "Selection",
    id: "selectSameRadius",
    keywords: "vector points rounded corners",
    offered: () => isEditingVector() && sameRadiusCorners().size > 0,
    run: selectCornersWithRadius,
    scope: "canvas",
    title: "Select corners with this radius",
  },
  {
    group: "Selection",
    id: "turnIntoCorners",
    keywords: "vector curves radius flatten",
    offered: () => isEditingVector() && cornersToTurn().turned > 0,
    run: turnCurvesIntoCorners,
    scope: "canvas",
    title: "Turn into rounded corners",
  },
  {
    also: ["delete", "mod+backspace"],
    group: "Selection",
    id: "delete",
    keys: ["backspace"],
    offered: keyOnly,
    // Frames picked together on the canvas go together, and a page selected by its name goes
    // with its file: undo brings any of them back, so nothing asks first.
    run: (pressed) => {
      // The Pen's last point, or the points of a vector opened for them: never the vector.
      if (undoPenPoint()) {
        return true;
      }
      if (isEditingVector()) {
        vectorEditKey(pressed === "Delete" ? "Delete" : "Backspace");
        return true;
      }
      if (useCanvasPicks.getState().ids.length > 1) {
        deleteCanvasPicks();
        return true;
      }
      const page = selectedPageOf();
      if (page) {
        deletePages([page.id]);
        return true;
      }
      return toSelection(() => deleteSelection())();
    },
    scope: "canvas",
    title: "Delete",
  },
  {
    group: "Selection",
    id: "editText",
    keys: ["enter"],
    offered: keyOnly,
    // Enter uses the variation in the preview while a thing's variations are open (ADR 0021).
    // The Pen's path ends there, a vector opened for its points closes, and a vector selected
    // opens for them (ADR 0027). A page or a frame selected as a whole is stepped into, its
    // arrows moving it (ADR 0024).
    run: () =>
      variationsKey("Enter") ||
      endPen() ||
      vectorEditKey("Enter") ||
      editSelectedText() ||
      editSelectedVector() ||
      stepIn(),
    scope: "canvas",
    sheetTitle:
      "Edit the text or the points of a vector, or select the first element of a page",
    title: "Edit the text",
  },
  {
    // What the pointer is doing, a component edited in place, an open comment, the presentation's
    // commenting, a selected page and a board's pick are put away first (`stepBack`).
    group: "Selection",
    id: "escape",
    keys: ["escape"],
    offered: keyOnly,
    run: stepBack,
    sheetTitle:
      "Put back a drag, leave a component edited in place, let go of a comment or a pick, select the parent, or go back to Select",
    title: "Select the parent",
  },
  {
    fixed: true,
    group: "Selection",
    id: "selectSibling",
    keys: ["arrowup", "arrowdown"],
    offered: keyOnly,
    run: (pressed) => arrowKey(pressed ?? ""),
    scope: "canvas",
    title: "Select the previous or next element, move a frame, or pan",
  },
  {
    fixed: true,
    group: "Selection",
    id: "selectDepth",
    keys: ["arrowleft", "arrowright"],
    offered: keyOnly,
    // While a thing's variations are open, ← and → move its preview through them (ADR 0021).
    run: (pressed) => variationsKey(pressed ?? "") || arrowKey(pressed ?? ""),
    scope: "canvas",
    title: "Select the parent or the first child, move a frame, or pan",
  },
  {
    fixed: true,
    group: "Selection",
    id: "nudgePoints",
    keys: [
      "shift+arrowup",
      "shift+arrowdown",
      "shift+arrowleft",
      "shift+arrowright",
    ],
    offered: keyOnly,
    run: (pressed) => farArrowKey(pressed ?? ""),
    scope: "canvas",
    title: "Move the points or the frame selected ten pixels, or pan far",
  },
  {
    // On the canvas only, which has no field: a focused row of a panel gets the browser's own
    // contextmenu event instead, and opens its own.
    also: ["contextmenu"],
    group: "Selection",
    id: "selectionMenu",
    keys: ["shift+f10"],
    offered: keyOnly,
    run: openSelectionMenuByKey,
    scope: "always",
    title: "Open the element's menu",
  },
];

/** Every command of the window, built once, when it is first asked for. */
let built: readonly CommandSpec[] | null = null;
export const commandList = (): readonly CommandSpec[] => {
  built ??= [
    ...panelCommands(),
    ...tools.map(toolCommand),
    ...shapes.map(shapeCommand),
    {
      group: "Tools",
      id: "toggleComments",
      keys: ["shift+c"],
      run: () => useComments.getState().toggleVisible(),
      sheetTitle: "Show or hide comments",
      title: () =>
        useComments.getState().visible ? "Hide comments" : "Show comments",
    },
    {
      group: "Edit",
      id: "undo",
      keys: ["mod+z"],
      run: () => {
        undoOrRedo(false);
      },
      title: "Undo",
    },
    {
      group: "Edit",
      id: "redo",
      keys: ["mod+shift+z"],
      run: () => {
        undoOrRedo(true);
      },
      title: "Redo",
    },
    ...insertCommands(),
    ...viewCommands(),
    ...projectCommands(),
    ...keyOnlyCommands(),
  ];
  return built;
};

const rowNode = (row: LayerRow) => {
  const { item } = row;
  return item.page || !item.node
    ? null
    : { at: { frame: item.frame, nodeId: item.node.id }, node: item.node };
};

/** Leaves a key to the tree, which walks and folds its rows itself. */
const leftToTree = () => false;

/**
 * The keys of what has the focus, by scope. A row of the Layers panel answers them as the WAI-ARIA
 * tree pattern has it: the arrows walk and fold the tree, Enter and F2 rename, and ⌘Enter selects,
 * as Space does where no canvas pans with it. With ⌥ the arrows move the layer itself, and ⇧⌘H
 * and ⇧⌘L hide and lock it, as in Figma. A canvas in the list of them is renamed and opened by the
 * same keys, its own Space aside, which is a button's.
 */
export const focusBindings: {
  readonly [S in FocusScope]: readonly FocusBinding<S>[];
} = {
  canvasRow: [
    {
      also: ["f2"],
      group: "Project",
      id: "canvases:rename",
      keys: ["enter"],
      run: (row) => row.rename(),
      scope: "canvasRow",
      title: "Rename a canvas in the list",
    },
    {
      group: "Project",
      id: "canvases:open",
      keys: ["mod+enter"],
      run: (row) => row.open(),
      scope: "canvasRow",
      title: "Open a canvas in the list",
    },
  ],
  layersRow: [
    {
      fixed: true,
      group: "Layers",
      id: "layers:walk",
      keys: ["arrowup", "arrowdown", "home", "end"],
      run: leftToTree,
      scope: "layersRow",
      title: "Go to the previous, next, first or last layer",
    },
    {
      fixed: true,
      group: "Layers",
      id: "layers:fold",
      keys: ["arrowleft", "arrowright"],
      run: leftToTree,
      scope: "layersRow",
      title: "Fold or open a layer, or go to its parent or first child",
    },
    {
      group: "Layers",
      id: "layers:move-up",
      keys: ["alt+arrowup"],
      run: (row) => row.move("up"),
      scope: "layersRow",
      title: "Move the layer up",
    },
    {
      group: "Layers",
      id: "layers:move-down",
      keys: ["alt+arrowdown"],
      run: (row) => row.move("down"),
      scope: "layersRow",
      title: "Move the layer down",
    },
    {
      group: "Layers",
      id: "layers:move-in",
      keys: ["alt+arrowright"],
      run: (row) => row.move("in"),
      scope: "layersRow",
      title: "Move the layer into the one above it",
    },
    {
      group: "Layers",
      id: "layers:move-out",
      keys: ["alt+arrowleft"],
      run: (row) => row.move("out"),
      scope: "layersRow",
      title: "Move the layer out of its parent",
    },
    {
      also: ["space"],
      group: "Layers",
      id: "layers:select",
      keys: ["mod+enter"],
      run: (row) => row.select(false),
      scope: "layersRow",
      title: "Select the layer",
    },
    {
      also: ["shift+space"],
      group: "Layers",
      id: "layers:add",
      keys: ["shift+enter"],
      run: (row) => row.select(true),
      scope: "layersRow",
      title: "Add the layer to the selection",
    },
    {
      also: ["f2"],
      group: "Layers",
      id: "layers:rename",
      keys: ["enter"],
      run: (row) => row.rename(),
      scope: "layersRow",
      title: "Rename the layer",
    },
    {
      group: "Layers",
      id: "layers:hide",
      keys: ["mod+shift+h"],
      run: (row) => {
        const named = rowNode(row);
        if (!named) {
          return false;
        }
        setHidden(!named.node.hidden, named.at);
        return true;
      },
      scope: "layersRow",
      title: "Hide or show the layer",
    },
    {
      group: "Layers",
      id: "layers:lock",
      keys: ["mod+shift+l"],
      run: (row) => {
        const named = rowNode(row);
        if (!named) {
          return false;
        }
        setLocked(!named.node.locked, named.at);
        return true;
      },
      scope: "layersRow",
      title: "Lock or unlock the layer",
    },
  ],
};

const titleOf = (c: CommandSpec) =>
  typeof c.title === "string" ? c.title : c.title();

/** A command's keys as the shortcut sheet and the settings list them. */
export type Binding = Bound & {
  /** Its keys are copy, cut or paste, which the browser turns into its clipboard events. */
  clipboard?: "copy" | "cut" | "paste";
  /** Where its keys work: a window's scope, or what has the focus. */
  scope: WindowScope | FocusScope;
  /** Its name, said once, plainly. */
  title: string;
};

/** Every command that has keys or may be given some: the window's, then what has the focus. */
export const bindings = (): readonly Binding[] => [
  ...commandList().map(
    (c): Binding => ({
      ...(c.also ? { also: c.also } : {}),
      ...(c.clipboard ? { clipboard: c.clipboard } : {}),
      ...(c.fixed ? { fixed: c.fixed } : {}),
      group: c.group,
      id: c.id,
      ...(c.keys ? { keys: c.keys } : {}),
      scope: c.scope ?? "editor",
      title: c.sheetTitle ?? titleOf(c),
    })
  ),
  ...Object.values(focusBindings).flat(),
];

/** The keys of a command now, as this platform writes them; none when it has none. */
export const keysOf = (id: string): string | undefined => {
  const binding = bindings().find((b) => b.id === id);
  const keys = binding ? keysNow(binding) : [];
  return keys.length > 0 ? keysLabel(keys) : undefined;
};

/**
 * Runs a command by its id, as the Actions bar does: a menu item that is one. False when there is
 * no such command, or it has nothing to run (the clipboard's).
 */
export const runCommand = (id: string): unknown => {
  const command = commandList().find((c) => c.id === id);
  return command?.run ? command.run() : false;
};

/** A command as the Actions bar lists it, with what it is called now. */
const listedCommand = (c: CommandSpec): Command => ({
  group: c.group,
  id: c.id,
  ...(keysNow(c).length > 0 ? { keys: keysLabel(keysNow(c)) } : {}),
  ...(c.keywords ? { keywords: c.keywords } : {}),
  run: () => {
    c.run?.();
  },
  title: titleOf(c),
});

/**
 * Whether a command makes sense now: what it says of itself, and what the main area offers (a
 * board view has no code, comments or grid of its own). Its keys are let go of where it does not.
 */
const isOffered = (c: CommandSpec) =>
  (c.offered?.() ?? true) && surfaceNow().offers(c.id);

/** The commands that make sense now: the panels the workspace offers, the canvas's tools on it. */
export const commands = (): Command[] =>
  commandList().filter(isOffered).map(listedCommand);

/**
 * Every key now, in the Actions bar's groups, whatever the moment offers: the sheet lists them
 * all.
 */
export const shortcuts = (): Shortcut[] => {
  const all = bindings().flatMap((b): Shortcut[] => {
    const keys = keysNow(b);
    return keys.length > 0
      ? [{ group: b.group, keys: keysLabel(keys), title: b.title }]
      : [];
  });
  return commandGroups.flatMap((g) => all.filter((s) => s.group === g));
};

// ---- What depends on the moment ----

const under = (path: string, label: string) =>
  path ? `${path} › ${label}` : label;

/** A menu item as a command of the selection, with the keys of the command it is. */
const itemCommand = (e: Item<MenuAction>, path: string): Command => {
  const keys = e.command ? keysOf(e.command) : undefined;
  const title = under(path, e.label);
  return {
    action: e.action,
    ...(e.destructive ? { destructive: true } : {}),
    group: "Selection",
    id: `menu:${title}`,
    ...(keys ? { keys } : {}),
    run: () => {
      runMenuAction(e.action);
    },
    title,
  };
};

/** A menu's items as commands, a submenu's under its own name: `Wrap in › Row`. */
const flatten = (entries: readonly MenuEntry[], path = ""): Command[] =>
  entries.flatMap((e): Command[] => {
    if (e.kind === "item" && !e.disabled) {
      return [itemCommand(e, path)];
    }
    if (e.kind === "submenu" && !e.disabled) {
      return flatten(e.entries, under(path, e.label));
    }
    return [];
  });

/** What is selected, as its context menu would act on it; nothing in the presentation. */
const selectionTarget = (): MenuTarget | null => {
  const s = editor();
  if (s.workspace !== "design") {
    return null;
  }
  // The page's root is the page: its menu is the page's (ADR 0011).
  const page = selectedPageNow();
  if (page) {
    return { kind: "page", pageId: page };
  }
  return s.selection
    ? { frame: s.selection.frame, kind: "node", nodeId: s.selection.nodeId }
    : null;
};

/** The selection's menu, item by item. */
const selectionCommands = (): Command[] => {
  const target = selectionTarget();
  const entries = target ? menuFor(target) : null;
  return entries ? flatten(entries) : [];
};

const goToPageCommand = (page: Page): Command => ({
  detail: page.route ?? "",
  group: "Go to",
  id: `page:${page.id}`,
  keywords: "page",
  run: () =>
    editor().workspace === "presentation" ? goToPage(page) : zoomToPage(page),
  title: page.name,
});

const chatCommand = (thread: Thread): Command => ({
  detail: threadView(thread).busy ? "working" : "chat",
  group: "Go to",
  id: `thread:${thread.id}`,
  keywords: "chat thread agent",
  run: () => openChat(thread.id),
  title: thread.title,
});

/** The open canvas's pages, the other canvases, and the chats, newest first. */
const goToCommands = (): Command[] => {
  const { canvas } = editor();
  const { canvases } = useProject.getState();
  return [
    ...pagesOfCanvas(canvas).map(goToPageCommand),
    ...canvases
      .filter((c) => c.id !== canvas)
      .map(
        (c): Command => ({
          detail: "canvas",
          group: "Go to",
          id: `canvas:${c.id}`,
          keywords: "canvas",
          run: () => openCanvas(c.id),
          title: c.name,
        })
      ),
    ...useAgents.getState().threads.map(chatCommand),
  ];
};

/** Every command the Actions bar offers now, in its groups' order. */
export const actionCommands = (): Command[] => {
  const all = [...selectionCommands(), ...commands(), ...goToCommands()];
  return commandGroups.flatMap((g) => all.filter((c) => c.group === g));
};

const SPACES_RE = /\s+/;

/** The words a command is found by, lower-cased. */
const haystackOf = (c: Command) =>
  `${c.title} ${c.keywords ?? ""} ${c.detail ?? ""} ${c.group}`.toLowerCase();

/**
 * The commands a query finds: every word of it in the command's words, those whose title starts
 * with the query first. An empty query finds them all, in order.
 */
export const searchCommands = (
  list: readonly Command[],
  query: string
): Command[] => {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [...list];
  }
  const words = q.split(SPACES_RE);
  const found = list.filter((c) => {
    const hay = haystackOf(c);
    return words.every((w) => hay.includes(w));
  });
  const starts = (c: Command) => c.title.toLowerCase().startsWith(q);
  return [...found.filter(starts), ...found.filter((c) => !starts(c))];
};
