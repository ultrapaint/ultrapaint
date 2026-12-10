/**
 * What the main area of the canvas workspace is (ADR 0016): the page canvas, a board view in its
 * place, or an animation's Stage there (ADR 0012). All three are panned and zoomed by the one
 * camera (`camera.ts`) over frames of their own, and differ in what those frames are and what can
 * be done there: the board view's frames are its boards, it takes a selection only in an app
 * component's tree, it has a few tools, its right panel is the inspector of what is picked, its
 * ground is no document and a press on it lets the pick go, Escape with nothing picked takes the
 * page canvas back, and the commands that are about pages (their code, their comments, the grid)
 * are not offered there. The Stage's frames are the real frames of its animation's pages, which
 * take a selection and are edited as on the page canvas, with the selection's tabs on the right;
 * it has a few tools, and Escape with nothing selected takes the page canvas back. The rail is the
 * same on all three (ADR 0016).
 *
 * Every module that asks "on a board?" asks the surface instead, which is the same question for
 * every caller, and a test sets a board view or a Stage open to be on one (`openBoard`,
 * `openStage`), nothing to import.
 */
import type { Box } from "@ultrapaint/contracts/canvas-layout";
import { useMemo } from "react";
import {
  BOARD_MODES,
  boardTakesSelection,
  editSelectedOnBoard,
  pickOf,
  pickOnBoard,
  STAGE_MODES,
  useBoard,
  type ViewPlace,
} from "./board.ts";
import { clearCanvasPicks } from "./canvas-picks.ts";
import { useComments } from "./comments.ts";
import { type Mode, useEditor } from "./editor.ts";
import { frameRefOf } from "./frame-ref.ts";
import { leaveIsolation } from "./isolation.ts";
import { toPageCanvas } from "./location.ts";
import { pageCanvasFrames } from "./page-layout.ts";
import { selectPage } from "./selection.ts";

export interface Surface {
  /** Its ground: the page canvas's (its grid), or the tinted dots of a view in its place. */
  readonly background: "page" | "board";
  /**
   * What Escape does there before the selection (`stepBack` in `shortcuts.ts`): a board's pick
   * let go, or with nothing picked or selected, the page canvas taken back (ADR 0016). Whether it
   * did anything.
   */
  readonly escape: () => boolean;
  /** Every frame on it, by id: what fits, zooms, drops and reveals look at. */
  readonly frames: () => Record<string, Box>;
  /** Whether something dropped on the ground lands there: as a node beside the pages, or nowhere. */
  readonly groundDrops: boolean;
  /** The page canvas, a board view, or an animation's Stage. */
  readonly kind: "page" | "board" | "stage";
  /** The tools it has. */
  readonly modes: readonly Mode[];
  /** Whether a command of `commands.ts`, by its id, is offered there, by the palette and its keys. */
  readonly offers: (commandId: string) => boolean;
  /**
   * A press on the ground, on nothing: a component edited in place is left, what is selected or
   * picked let go.
   */
  readonly onGroundPress: () => void;
  /** The right panel: the selection's tabs (Design, Code), or the inspector of the pick. */
  readonly rightPanel: "tabs" | "inspector";
  /** What a selection made in one of its frames does besides being made. */
  readonly selectedIn: (frame: string) => void;
  /** Whether a selection can be made in one of its frames. */
  readonly takesSelection: (frame: string) => boolean;
}

const MODES: readonly Mode[] = [
  "select",
  "group",
  "text",
  "shape",
  "pen",
  "interact",
  "pan",
  "comment",
];

const pageSurface: Surface = {
  background: "page",
  escape: () => false,
  // Read when asked: the layout's module is one this one's own imports lean on.
  frames: () => pageCanvasFrames(),
  groundDrops: true,
  kind: "page",
  modes: MODES,
  offers: () => true,
  onGroundPress: () => {
    leaveIsolation();
    clearCanvasPicks();
    selectPage(null);
    useComments.getState().setDraft(null);
    useComments.getState().setOpen(null);
  },
  rightPanel: "tabs",
  selectedIn: () => undefined,
  takesSelection: () => true,
};

/** What a board view has nothing for: the pages' code, comments and grid, and the page tools. */
const NOT_ON_BOARDS = new Set(["right:code", "toggleComments", "grid"]);

/**
 * The board view open, whichever item it shows: built when asked, as `board.ts`, which it reads,
 * is one of the modules this one's own imports lean on.
 */
const boardSurface = (): Surface => ({
  background: "board",
  escape: () => {
    if (pickOf(useBoard.getState())) {
      pickOnBoard(null);
      return true;
    }
    // A node of an app component's tree is stepped out of first, as on the page canvas.
    if (useEditor.getState().selection !== null) {
      return false;
    }
    toPageCanvas();
    return true;
  },
  frames: () => ({ ...useBoard.getState().frames }),
  groundDrops: false,
  kind: "board",
  modes: BOARD_MODES,
  offers: (id) => {
    if (id.startsWith("tool:")) {
      return BOARD_MODES.includes(id.slice("tool:".length) as Mode);
    }
    // Only a node of an app component's tree is ever selected there.
    if (id === "zoomSelection") {
      return useEditor.getState().selection !== null;
    }
    return !NOT_ON_BOARDS.has(id);
  },
  onGroundPress: () => {
    leaveIsolation();
    pickOnBoard(null);
  },
  rightPanel: "inspector",
  selectedIn: editSelectedOnBoard,
  takesSelection: boardTakesSelection,
});

/** What a Stage has nothing for: the pages' comments and grid. */
const NOT_ON_STAGE = new Set(["toggleComments", "grid"]);

/**
 * The Stage open (ADR 0012): the frames of its animation's pages, laid out by the board view's
 * state (`showStage`), selected and edited as on the page canvas.
 */
const stageSurface = (): Surface => ({
  background: "board",
  escape: () => {
    // What is selected is stepped out of first, as on the page canvas.
    if (useEditor.getState().selection !== null) {
      return false;
    }
    toPageCanvas();
    return true;
  },
  frames: () => ({ ...useBoard.getState().frames }),
  groundDrops: false,
  kind: "stage",
  modes: STAGE_MODES,
  offers: (id) => {
    if (id.startsWith("tool:")) {
      return STAGE_MODES.includes(id.slice("tool:".length) as Mode);
    }
    return !NOT_ON_STAGE.has(id);
  },
  onGroundPress: () => {
    leaveIsolation();
    selectPage(null);
  },
  rightPanel: "tabs",
  selectedIn: () => undefined,
  // Only in a frame it draws a page in: a page's own, not one of its views nor the player.
  takesSelection: (frame) =>
    Object.hasOwn(useBoard.getState().frames, frame) &&
    frameRefOf(frame).kind === "page",
});

const surfaceOf = (open: ViewPlace | null): Surface => {
  if (open === null) {
    return pageSurface;
  }
  return open.view === "stage" ? stageSurface() : boardSurface();
};

/** The main area as it is now. */
export const surfaceNow = (): Surface => surfaceOf(useBoard.getState().open);

/** `surfaceNow` for a component: the same surface while the view open is the same. */
export const useSurface = (): Surface => {
  const open = useBoard((s) => s.open);
  return useMemo(() => surfaceOf(open), [open]);
};

/** Every frame of the main area: the page canvas's pages and nodes, the boards or the Stage's pages. */
export const allFrames = (): Record<string, Box> => surfaceNow().frames();

/** Whether the page canvas is on screen: the canvas workspace, no board view in its place. */
export const onPageCanvas = () =>
  useEditor.getState().workspace === "design" && surfaceNow().kind === "page";
