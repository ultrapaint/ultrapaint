import {
  type EditorStepId,
  failOpening,
  type Opening,
} from "@ultrapaint/contracts/opening";
import {
  type ComponentType,
  type CSSProperties,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Toaster } from "@/components/ui/sonner";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { ActionsOverPresentation } from "./canvas/actions-bar.tsx";
import { Canvas } from "./canvas/canvas.tsx";
import { placedFramesDrawn } from "./canvas/editor-frame.ts";
import { Presentation } from "./canvas/presentation.tsx";
import { thePreview } from "./canvas/preview-module.ts";
import { SnapshotBanner } from "./canvas/snapshot-banner.tsx";
import { provideCanvasDefaults } from "./canvas/specimens.ts";
import { CanvasStatus } from "./canvas/status.tsx";
import { Toolbar } from "./canvas/toolbar.tsx";
import { WordsLinkPopover } from "./canvas/words-link.tsx";
import { BackToCanvas } from "./components/back-to-canvas.tsx";
import { ComponentPicker } from "./components/component-picker.tsx";
import { ContextMenuHost } from "./components/context-menu-host.tsx";
import { DialogHost } from "./components/dialogs.tsx";
import { preloadMarkdown } from "./components/markdown.tsx";
import { OpeningSplash } from "./components/opening-splash.tsx";
import { Rail } from "./components/rail.tsx";
import { RemoteProjectDialog } from "./components/remote-project-dialog.tsx";
import { ResizeHandle, usePanelWidth } from "./components/resize-handle.tsx";
import { ShellNotices } from "./components/shell-notices.tsx";
import { ShortcutSheet } from "./components/shortcut-sheet.tsx";
import { PanelLoading } from "./components/splash.tsx";
import {
  EDGE,
  PlayCorner,
  RightPanelPutAway,
  RightPanelToggle,
  RightTabsList,
  TitleRow,
} from "./components/title-bar.tsx";
import { deferred } from "./lib/deferred.ts";
import { editOwnConnection } from "./lib/edit-connection.ts";
import { sendFirstPrompt } from "./lib/first-prompt.ts";
import { useKeymap } from "./lib/keymap.ts";
import { openLookPage, startLookPage } from "./lib/look-page.ts";
import { useOpenNodeLink } from "./lib/open-node-link.ts";
import { followProjectNotices } from "./lib/project-notices.ts";
import { CanvasPicker } from "./panels/canvases.tsx";
import { CodePanel } from "./panels/code.tsx";
import { Inspector } from "./panels/inspector.tsx";
import { PresentationInspector } from "./panels/inspector-presentation.tsx";
import { SaveConfigDialog } from "./panels/save-config.tsx";
import { Threads } from "./panels/threads.tsx";
import { platform, serverUrlWhenTold, waitsForServer } from "./platform.ts";
import {
  boardOpen,
  followBoardHistory,
  openBoardInUrl,
  stageOpen,
  startBoardView,
  useBoard,
} from "./state/board.ts";
import { setView } from "./state/camera.ts";
import { startCanvasPicks } from "./state/canvas-picks.ts";
import { useComments } from "./state/comments.ts";
import { useComponents } from "./state/components.ts";
import { useDesignSystem } from "./state/design-system.ts";
import { useDocuments } from "./state/documents.ts";
import {
  type LeftTab,
  type RightTab,
  useEditor,
  type Workspace,
} from "./state/editor.ts";
import {
  browserOpening,
  editorTimes,
  isOwnOpening,
  keepOpeningHere,
  type Reached,
  withEditorSteps,
} from "./state/editor-opening.ts";
import { useImplementation } from "./state/implementation.ts";
import { startIsolation } from "./state/isolation.ts";
import {
  followHistory,
  openStartCanvas,
  pagesChanged,
} from "./state/location.ts";
import { followLook } from "./state/look.ts";
import { useOpening } from "./state/opening.ts";
import { canvasDefaults } from "./state/page-layout.ts";
import { usePanels, useRightSubject } from "./state/panels.ts";
import { reportError, useProject } from "./state/project.ts";
import { bindScreenshots } from "./state/screenshots.ts";
import { startSelectionReport } from "./state/selection-report.ts";
import { followServer } from "./state/server-data.ts";
import { useSurface } from "./state/surface.ts";
import { useSync } from "./state/sync.ts";
import { useTheme } from "./state/theme.ts";
import { loadVariations } from "./state/variations.ts";
import { useWindowChrome } from "./state/window-controls.ts";

/*
 * Each in a file of its own, apart from the editor's first bundle, and all fetched while the
 * splash is up (`preloadPanels`): the editor shows itself once they are in, and a panel then opens
 * at once.
 */
const boardCanvasPanel = deferred(() =>
  import("./canvas/board-canvas.tsx").then((m) => m.BoardCanvas)
);
const boardInspectorPanel = deferred(() =>
  import("./panels/board-inspector.tsx").then((m) => m.BoardInspector)
);
const changesPanel = deferred(() =>
  import("./panels/changes.tsx").then((m) => m.Changes)
);
const commentsPanel = deferred(() =>
  import("./panels/comments.tsx").then((m) => m.Comments)
);
const designSystemListPanel = deferred(() =>
  import("./panels/design-system-list.tsx").then((m) => m.DesignSystemList)
);
const layersPanel = deferred(() =>
  import("./panels/layers.tsx").then((m) => m.Layers)
);
const libraryPanel = deferred(() =>
  import("./panels/library.tsx").then((m) => m.Library)
);
const problemsPanel = deferred(() =>
  import("./panels/problems.tsx").then((m) => m.Problems)
);
const animationsPanel = deferred(() =>
  import("./animations/panel.tsx").then((m) => m.AnimationsPanel)
);
const stageCanvasPanel = deferred(() =>
  import("./animations/stage.tsx").then((m) => m.StageCanvas)
);
const timelinePanel = deferred(() =>
  import("./animations/timeline.tsx").then((m) => m.Timeline)
);
const stageTimelinePanel = deferred(() =>
  import("./animations/timeline.tsx").then((m) => m.StageTimeline)
);
const routesPanel = deferred(() =>
  import("./panels/routes.tsx").then((m) => m.Routes)
);
const settingsPanel = deferred(() =>
  import("./panels/settings.tsx").then((m) => m.SettingsPage)
);

/** Fetches every panel's code; done when all are in, or failed (a panel then loads when opened). */
const preloadPanels = () =>
  Promise.allSettled([
    ...[
      animationsPanel,
      boardCanvasPanel,
      boardInspectorPanel,
      changesPanel,
      commentsPanel,
      designSystemListPanel,
      layersPanel,
      libraryPanel,
      problemsPanel,
      routesPanel,
      settingsPanel,
      stageCanvasPanel,
    ].map((panel) => panel.preload()),
    preloadMarkdown(),
  ]);

const AnimationsPanel = animationsPanel.Component;
const BoardCanvas = boardCanvasPanel.Component;
const BoardInspector = boardInspectorPanel.Component;
const Changes = changesPanel.Component;
const Comments = commentsPanel.Component;
const DesignSystemList = designSystemListPanel.Component;
const Layers = layersPanel.Component;
const Library = libraryPanel.Component;
const Problems = problemsPanel.Component;
const StageCanvas = stageCanvasPanel.Component;
const StageTimeline = stageTimelinePanel.Component;
const Timeline = timelinePanel.Component;
const Routes = routesPanel.Component;
const SettingsPage = settingsPanel.Component;

/** How long the splash waits for the server before it says it has not answered. */
const SPLASH_LIMIT_MS = 10_000;

/** How long the splash waits for the frames on screen, once everything else is in. */
const FRAMES_LIMIT_MS = 2000;

/** Whether the project is read and the designs of the canvas it opens on are in. */
const designsIn = () => {
  const { canvases, info, loaded } = useProject.getState();
  const { canvas } = useEditor.getState();
  return (
    loaded &&
    (!info.configured ||
      canvases.length === 0 ||
      (canvas !== null && useDocuments.getState().loaded))
  );
};

/**
 * Whether the frames on screen have drawn their designs. Only the page canvas has frames to wait
 * for: the presentation, a board view and the settings draw their own.
 */
const framesIn = () => {
  const { pages, settingsOpen } = useProject.getState();
  const { canvas, workspace } = useEditor.getState();
  if (
    settingsOpen ||
    workspace === "presentation" ||
    useBoard.getState().open !== null ||
    !pages.some((page) => page.canvas === canvas)
  ) {
    return true;
  }
  const frames = placedFramesDrawn();
  return frames.placed > 0 && frames.drawn;
};

/**
 * When this page began, in milliseconds since the epoch: an opening the desktop app began before
 * it is this editor's own, to finish; one begun after it is a switch from here.
 */
const PAGE_BEGAN = Math.round(performance.timeOrigin);

/** How long the splash takes to leave: its wipe, or its fade under reduced motion. */
const LEAVE_MS = 700;

/**
 * The splash a project opens on (ADR 0005), until the editor is ready to be shown whole: every
 * panel's code fetched, the project read with the designs of the canvas it opens on, and the
 * frames on screen drawn. In the desktop app it finishes the shell's opening, its steps after the
 * shell's, and tells the shell their times; in a browser it is the whole open, timed against the
 * last one here. Once gone it stays gone: a canvas opened later reads its designs under the
 * editor. A project the desktop app opens from here later draws its splash over the editor.
 */
const StartSplash = () => {
  const fromShell = useOpening();
  const info = useProject((s) => s.info);
  const loaded = useProject((s) => s.loaded);
  const designsFailed = useDocuments((s) => s.failed);
  const [reached, setReached] = useState<Reached>({});
  const problem = useServerLimit();
  const [phase, setPhase] = useState<"starting" | "leaving" | "gone">(
    "starting"
  );

  useEffect(() => {
    let panels = false;
    const reach = (step: EditorStepId) =>
      setReached((was) =>
        was[step] === undefined ? { ...was, [step]: Date.now() } : was
      );
    // When the rest was in: a canvas whose frames are all off screen does not hold the splash.
    let inSince: number | null = null;
    // Looked at once a frame while the splash is up: the frames say when they draw, not to whom.
    let frame = requestAnimationFrame(function check(now) {
      if (panels && designsIn()) {
        reach("project");
        inSince ??= now;
        if (framesIn() || now - inSince > FRAMES_LIMIT_MS) {
          reach("canvas");
          return;
        }
      }
      frame = requestAnimationFrame(check);
    });
    preloadPanels().then(() => {
      panels = true;
      reach("editor");
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const ours = useOwnOpening(fromShell, phase === "starting");
  // Before the project is read, what the page's first frame said (`index.html`).
  const name = info.configured ? (info.name ?? "the project") : "the editor";
  const [here] = useState(() =>
    browserOpening({ name: "", since: PAGE_BEGAN, where: "" })
  );
  const base: Opening = ours ?? {
    ...here,
    name,
    where: info.configured ? (info.repoPath ?? "") : "",
  };
  const opening = withEditorSteps(base, reached);
  const ready = reached.canvas !== undefined;

  // Ready: the times are kept, by the shell or here, once, and the splash leaves.
  const told = useRef(false);
  useEffect(() => {
    if (!ready || told.current) {
      return;
    }
    told.current = true;
    const times = editorTimes(opening);
    if (ours) {
      platform()
        .projects?.openingDone(times)
        .catch(() => undefined);
    } else {
      keepOpeningHere(times);
    }
    setPhase("leaving");
  }, [ready, opening, ours]);
  useEffect(() => {
    if (phase !== "leaving") {
      return;
    }
    const gone = setTimeout(() => setPhase("gone"), LEAVE_MS);
    return () => clearTimeout(gone);
  }, [phase]);

  const failure = failureOf({ designsFailed, loaded, timedOut: problem });
  const { projects } = platform();
  if (phase === "gone") {
    // A project opening from here: its splash over this editor, Cancel coming back to it. One
    // after the opening this page finished, which may have begun after the page did (ADR 0005).
    return fromShell && fromShell.since > (ours?.since ?? PAGE_BEGAN) ? (
      <OpeningSplash
        onCancel={() => projects?.stopOpening().catch(() => undefined)}
        onEdit={projects ? editOwnConnection : undefined}
        onRetry={() => projects?.retryOpening().catch(() => undefined)}
        opening={fromShell}
      />
    ) : null;
  }
  return (
    <OpeningSplash
      leaving={phase === "leaving"}
      // In the desktop app, Cancel goes back to the project a switch left open (or the start
      // screen); a browser has nowhere to go back to.
      onCancel={
        ours ? () => projects?.stopOpening().catch(() => undefined) : undefined
      }
      onEdit={ours?.problem && projects ? editOwnConnection : undefined}
      onRetry={retryOf(ours?.problem !== undefined, failure !== null)}
      opening={
        failure === null || ours?.problem
          ? opening
          : failOpening(opening, failure, Date.now())
      }
    />
  );
};

/**
 * The shell's opening when it is this editor's: it began before this page did, or, on a page
 * waiting to be told its server (ADR 0005), began again while it waits (Try again). Kept as last
 * seen once the shell lets go of it (told the times), so the splash leaves as it was.
 */
const useOwnOpening = (fromShell: Opening | null, starting: boolean) => {
  const [waited] = useState(waitsForServer);
  const [kept, setKept] = useState<Opening | null>(null);
  const own =
    fromShell &&
    isOwnOpening(fromShell, { began: PAGE_BEGAN, starting, waited })
      ? fromShell
      : null;
  // The same opening is the same object (`useOpening`): set once each time it changes.
  if (own && own !== kept) {
    setKept(own);
  }
  return own ?? kept;
};

/**
 * Whether the server has not answered in the splash's time: said with Try again, while the checks
 * go on, so one that answers later still opens. A project read but slow to bring its designs
 * keeps the splash until they are in: the editor is never shown without them. Counted from when
 * the page has its server, which the app's own editor is told later (ADR 0005).
 */
const useServerLimit = () => {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    let limit: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    serverUrlWhenTold().then(() => {
      if (stopped) {
        return;
      }
      limit = setTimeout(() => {
        if (!useProject.getState().loaded) {
          setTimedOut(true);
        }
      }, SPLASH_LIMIT_MS);
    });
    return () => {
      stopped = true;
      clearTimeout(limit);
    };
  }, []);
  return timedOut;
};

/**
 * What the splash's Try again does: the shell's open failing (its server, its connection) is
 * tried again by the shell, the page's own by loading the page again.
 */
const retryOf = (shellFailed: boolean, pageFailed: boolean) => {
  if (shellFailed) {
    return () =>
      platform()
        .projects?.retryOpening()
        .catch(() => undefined);
  }
  return pageFailed ? () => window.location.reload() : undefined;
};

/**
 * Why the editor cannot finish its opening, as the splash says it: the server not answering by
 * the time limit, or the designs of the canvas it opens on not read. None while it goes on.
 */
const failureOf = (state: {
  readonly designsFailed: boolean;
  readonly loaded: boolean;
  readonly timedOut: boolean;
}) => {
  if (state.timedOut && !state.loaded) {
    return "The server didn’t answer. Check that ultrapaint is still running, then try again.";
  }
  if (state.designsFailed) {
    return "The designs couldn’t be read. Check the files in the designs folder, then try again.";
  }
  return null;
};

/** What each left panel of the canvas shows; its title and icon are the rail's. */
const leftPanels: Record<LeftTab, ComponentType> = {
  animations: AnimationsPanel,
  changes: Changes,
  chat: Threads,
  comments: Comments,
  designSystem: DesignSystemList,
  layers: Layers,
  library: Library,
  problems: Problems,
};

const leftBounds = { defaultWidth: 288, max: 480, min: 200 };
/** A conversation reads better wide; switching to any other panel caps the width again. */
const chatBounds = { ...leftBounds, defaultWidth: 340, max: 960 };
const rightBounds = { defaultWidth: 320, max: 560, min: 240 };

/** The rail's width with its hairline. */
const RAIL_WIDTH = 44;

/**
 * The rest of the rail's card, beside the rail, floating over the canvas instead of pushing it: widening it
 * covers more of the canvas and never moves what is drawn on it. Put away, it stays mounted and
 * hidden: the chat it holds keeps its place and what was being written in it.
 */
const LeftPanel = ({
  defaultWidth,
  width,
  onWidthChange,
}: {
  defaultWidth: number;
  width: number;
  onWidthChange: (width: number) => void;
}) => {
  const leftTab = useEditor((s) => s.leftTab);
  const presentation = useEditor((s) => s.workspace === "presentation");
  const hidden = usePanels((s) => s.left);
  // Only the active panel is mounted: panels subscribe to server events while visible. The
  // presentation has no rail and one panel, its routes (ADR 0011).
  const Active = presentation ? Routes : leftPanels[leftTab];
  return (
    <aside
      className={cn("relative min-w-0 shrink-0", hidden ? "hidden" : "flex")}
      style={{ width }}
    >
      {/* The panel is raised inside the card's frame, flush with the card's own edges: a hairline
          only where it meets the frame, so no edge is drawn twice. */}
      <div
        className={cn(
          "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-t bg-sidebar",
          presentation ? null : "rounded-tl-lg border-l"
        )}
      >
        {/* The chat heads itself, its list and each thread; the pages, the layers, Design system
          and the Library have their own actions in their heading. */}
        <div className="min-h-0 flex-1 overflow-auto">
          <Suspense fallback={<PanelLoading />}>
            <Active />
          </Suspense>
        </div>
      </div>
      <ResizeHandle
        defaultWidth={defaultWidth}
        onWidthChange={onWidthChange}
        side="left"
        width={width}
      />
    </aside>
  );
};

/** The left card's width: the rail, on the canvas only, and the panel when it is out. */
const leftCardWidth = (
  workspace: Workspace,
  hidden: boolean,
  panelWidth: number
) => (workspace === "design" ? RAIL_WIDTH : 0) + (hidden ? 0 : panelWidth);

/** How much of the canvas the left card covers, with the gaps on either side of it. */
const leftCoverOf = (card: number) => (card > 0 ? EDGE + card + EDGE : EDGE);

/**
 * The left card: the project at its top, the canvas shown, then the rail and the left panel side
 * by side. Put away, the panel takes the rail and the canvas with it, and the card is the project's
 * row alone. The presentation has no rail.
 */
const LeftCard = (props: {
  defaultWidth: number;
  width: number;
  onWidthChange: (width: number) => void;
}) => {
  const workspace = useEditor((s) => s.workspace);
  const hidden = usePanels((s) => s.left);
  const width = leftCardWidth(workspace, hidden, props.width);
  return (
    <div
      className={cn(
        "floating pointer-events-auto flex flex-col overflow-hidden bg-rail",
        hidden ? "self-start" : "min-h-0 flex-1"
      )}
      style={hidden ? undefined : { width }}
    >
      <TitleRow />
      {hidden ? null : (
        <>
          <CanvasPicker />
          <div className="flex min-h-0 flex-1">
            {workspace === "design" ? <Rail /> : null}
            <LeftPanel {...props} />
          </div>
        </>
      )}
    </div>
  );
};

const onRightTabChange = (value: unknown) =>
  useEditor.getState().setRightTab(value as RightTab);

/**
 * Floats over the canvas's right edge, under the actions, as the left panel does over its left
 * one: the canvas is the same size whichever panels are out, and opening this one never moves
 * what is drawn on it.
 */
const RightPanel = ({
  width,
  onWidthChange,
}: {
  width: number;
  onWidthChange: (width: number) => void;
}) => {
  const rightTab = useEditor((s) => s.rightTab);
  const surface = useSurface();
  const board = useBoard((s) => boardOpen(s.open));
  const handle = (
    <ResizeHandle
      defaultWidth={rightBounds.defaultWidth}
      onWidthChange={onWidthChange}
      side="right"
      width={width}
    />
  );
  // On a board view, the inspector of what it shows (ADR 0016), in the tabs' place.
  if (surface.rightPanel === "inspector" && board) {
    return (
      <aside
        className="floating pointer-events-auto relative flex min-h-0 flex-1 flex-col"
        data-canvas-cover="right"
        style={{ width }}
      >
        <Suspense fallback={<PanelLoading />}>
          <BoardInspector open={board} />
        </Suspense>
        {handle}
      </aside>
    );
  }
  return (
    <aside
      className="floating pointer-events-auto relative flex min-h-0 flex-1 flex-col"
      data-canvas-cover="right"
      style={{ width }}
    >
      <Tabs
        className="min-h-0 flex-1 gap-0 overflow-hidden rounded-[inherit]"
        onValueChange={onRightTabChange}
        value={rightTab}
      >
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b pr-1.5 pl-1.5">
          <RightTabsList />
          <RightPanelToggle />
        </div>
        {/* Only the open tab is mounted: the code is written out only while it is read. */}
        <TabsContent className="min-h-0 overflow-auto" value="design">
          <Inspector />
        </TabsContent>
        <TabsContent className="min-h-0 overflow-auto" value="code">
          <CodePanel />
        </TabsContent>
        <TabsContent className="min-h-0 overflow-auto" value="presentation">
          <PresentationInspector />
        </TabsContent>
      </Tabs>
      {handle}
    </aside>
  );
};

/**
 * The right panel put away: its tabs' row alone, or the toggle alone on a board view, whose
 * inspector has no tabs (ADR 0016).
 */
const RightPanelAway = () => {
  const surface = useSurface();
  const board = useBoard((s) => boardOpen(s.open));
  return (
    <RightPanelPutAway tabs={!(surface.rightPanel === "inspector" && board)} />
  );
};

/**
 * Which timeline docks at the canvas's foot: a Stage's, which plays its animation; on the page
 * canvas, while the Animations place is open, the one of the page the selection is in (ADR 0012).
 */
const useDockedTimeline = (): "stage" | "page" | null => {
  const workspace = useEditor((s) => s.workspace);
  const leftTab = useEditor((s) => s.leftTab);
  const surface = useSurface();
  if (workspace !== "design") {
    return null;
  }
  if (surface.kind === "stage") {
    return "stage";
  }
  return leftTab === "animations" && surface.kind === "page" ? "page" : null;
};

/**
 * The window's right column, floating over the canvas: the right panel, out or put away, Play
 * beside its toggle; with no panel drawn, Play alone in its place, or Close presentation (ADR 0016).
 */
const RightColumn = ({
  hasRight,
  onWidthChange,
  putAway,
  width,
}: {
  hasRight: boolean;
  onWidthChange: (width: number) => void;
  /** Put away by the user while there is something to show in it: its top row alone. */
  putAway: boolean;
  width: number;
}) => (
  <div
    className="pointer-events-none absolute z-30 flex flex-col items-end gap-2"
    style={{ bottom: EDGE, right: EDGE, top: EDGE }}
  >
    {putAway ? <RightPanelAway /> : null}
    {hasRight ? (
      <RightPanel onWidthChange={onWidthChange} width={width} />
    ) : null}
    {hasRight || putAway ? null : <PlayCorner />}
  </div>
);

/**
 * The settings, a dialog over the editor with their sections down its side: the editor stays as
 * it was under it. Escape or the close button close it; nothing else does, as the settings save
 * as they change (ADR 0004).
 */
const SettingsDialog = () => {
  const open = useProject((s) => s.settingsOpen);
  // The focus starts on the dialog itself, so nothing is ringed at rest; Tab then lands on the
  // section shown, the one section the sidebar lets Tab reach.
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog
      onOpenChange={(next) => {
        if (!next) {
          useProject.getState().openSettings(false);
        }
      }}
      open={open}
    >
      <DialogContent
        className="flex h-[min(100%-4rem,46rem)] w-[min(100%-4rem,60rem)] max-w-none gap-0 overflow-hidden p-0 sm:max-w-none"
        initialFocus={popup}
        ref={popup}
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Settings</DialogTitle>
        <Suspense fallback={<PanelLoading />}>
          <SettingsPage />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
};

export const App = () => {
  const theme = useTheme((s) => s.resolved);
  const error = useProject((s) => s.error);
  const configured = useProject((s) => s.info.configured);
  const loaded = useProject((s) => s.loaded);
  const projectName = useProject((s) => s.info.name);
  const pages = useProject((s) => s.pages);
  const canvases = useProject((s) => s.canvases);
  const canvas = useEditor((s) => s.canvas);
  const workspace = useEditor((s) => s.workspace);
  const leftTab = useEditor((s) => s.leftTab);
  const board = useBoard((s) => boardOpen(s.open));
  const stage = useBoard((s) => stageOpen(s.open));
  const surface = useSurface();
  const leftPanel =
    workspace === "design" && leftTab === "chat" ? chatBounds : leftBounds;
  const timeline = useDockedTimeline();
  const [leftWidth, setLeftWidth] = usePanelWidth("left", leftPanel);
  const [rightWidth, setRightWidth] = usePanelWidth("right", rightBounds);
  const leftHidden = usePanels((s) => s.left);
  const rightHidden = usePanels((s) => s.right);
  // With nothing selected there is no right panel at all (ADR 0016); `subject` says the canvas.
  const subject = useRightSubject();
  const hasRight = subject && !rightHidden;
  const chrome = useWindowChrome();
  const leftCard = leftCardWidth(workspace, leftHidden, leftWidth);
  // How much of the canvas the cards at each side cover: what floats over it keeps to the rest.
  const leftCover = leftCoverOf(leftCard);
  const rightCover = hasRight ? EDGE + rightWidth + EDGE : 0;
  useKeymap();
  useOpenNodeLink();

  // The server's data, read at every connection open and followed in between.
  useEffect(() => followServer({ report: reportError }), []);
  useEffect(() => bindScreenshots(), []);
  // What is selected, for an agent outside the editor to ask about (ADR 0003).
  useEffect(() => startSelectionReport(), []);

  // The tab reads the project first, so several open projects stay apart in the tab strip.
  useEffect(() => {
    document.title =
      configured && projectName ? `${projectName} · Ultrapaint` : "Ultrapaint";
  }, [configured, projectName]);

  // Index the design system in the background so prop controls are typed.
  useEffect(() => {
    if (configured) {
      useDesignSystem.getState().load();
      useComponents.getState().load();
      useImplementation.getState().load();
      provideCanvasDefaults(canvasDefaults);
      // The rail's Design system button says when the sync has something waiting.
      useSync.getState().load();
    }
  }, [configured]);

  // Once the project's info is read (ADR 0007): the start screen's prompt in a chat. A folder
  // opened for the first time is not set up on its own; a new chat suggests it (ADR 0002).
  useEffect(() => {
    if (loaded) {
      sendFirstPrompt(openLookPage);
    }
  }, [loaded]);

  // The design's look, set once on the preview whenever it changes (ADR 0001).
  useEffect(
    () => (configured ? followLook(thePreview()) : undefined),
    [configured]
  );

  // Comments are kept per canvas: opening another canvas reads its own.
  useEffect(() => {
    if (configured && canvas !== null) {
      useComments.getState().load(canvas);
      // So are the variations of its documents (ADR 0021).
      loadVariations(canvas);
    }
  }, [configured, canvas]);

  // The canvas the URL names, or the last one, or the first; the first view opens a margin past
  // the panel's edge, as the canvas starts behind it. A board view the URL names opens over it,
  // the page's camera put aside as it was set.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the canvases known and the one open decide.
  useEffect(() => {
    if (configured && openStartCanvas()) {
      setView({ x: leftCover + 80 });
      openBoardInUrl();
    }
  }, [configured, canvases, canvas, leftCover]);

  // The page list changed: the editor stays where it was, or gives way when that is gone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list and the canvas are the news.
  useEffect(() => pagesChanged(), [pages, canvases, canvas]);

  // The browser's back and forward buttons are the presentation's, and the board views'.
  useEffect(() => followHistory(), []);
  useEffect(() => followBoardHistory(), []);
  // What follows the editor's other stores: a board view gives way to the presentation, an app
  // component edited in place to another canvas, the look page's trial to another board.
  useEffect(() => startBoardView(), []);
  useEffect(() => startCanvasPicks(), []);
  useEffect(() => startIsolation(), []);
  useEffect(() => startLookPage(), []);
  useEffect(() => followProjectNotices(), []);

  // Errors surface as toasts; the store slot is only a hand-off from non-React code.
  useEffect(() => {
    if (!error) {
      return;
    }
    // The error says what happened, in the title; the rest of a long one below it.
    const [first = error, ...rest] = error.split("\n");
    toast.error(first, {
      ...(rest.length > 0 ? { description: rest.join("\n") } : {}),
      duration: 10_000,
    });
    useProject.getState().setError(null);
  }, [error]);

  return (
    <TooltipProvider delay={300}>
      <StartSplash />
      <div className="flex h-full flex-col">
        <div className="relative min-h-0 flex-1">
          {/* The covers are handed down as variables, for what centres itself on the canvas. */}
          <main
            className="absolute inset-0"
            style={
              {
                "--cover-left": `${leftCover}px`,
                "--cover-right": `${rightCover}px`,
              } as CSSProperties
            }
          >
            {workspace !== "presentation" && surface.kind === "page" && (
              <Canvas />
            )}
            {workspace !== "presentation" && board !== null && (
              <Suspense
                fallback={<div className="absolute inset-0 bg-board" />}
              >
                <BoardCanvas open={board} />
              </Suspense>
            )}
            {workspace !== "presentation" && stage !== null && (
              <Suspense
                fallback={<div className="absolute inset-0 bg-board" />}
              >
                <StageCanvas open={stage} />
              </Suspense>
            )}
            {/* What floats over the canvas belongs in the part the panels leave to be seen, and
                so does the presentation, which is centred rather than panned. */}
            <div
              className="pointer-events-none absolute inset-y-0"
              style={{ left: leftCover, right: rightCover }}
            >
              {workspace === "presentation" && <Presentation />}
              <ShellNotices />
              <CanvasStatus />
              <SnapshotBanner />
            </div>
            {/* Centred on the window: the right panel comes and goes with the selection, and the
                tools stay where they are. */}
            {workspace === "presentation" ? (
              <ActionsOverPresentation />
            ) : (
              <div className="pointer-events-none absolute inset-x-0 bottom-2 z-10 flex flex-col items-center gap-2 px-4">
                <Toolbar />
                {/* The Animations place's timeline, under the tools, over the part of the canvas
                    the cards leave, in a column rather than across it (ADR 0012). */}
                {timeline === null ? null : (
                  <div
                    className="w-full"
                    style={{
                      paddingLeft: leftCover - 16,
                      paddingRight: Math.max(rightCover - 16, 0),
                    }}
                  >
                    <div className="mx-auto max-w-3xl">
                      <Suspense fallback={null}>
                        {timeline === "stage" ? (
                          <StageTimeline />
                        ) : (
                          <Timeline />
                        )}
                      </Suspense>
                    </div>
                  </div>
                )}
              </div>
            )}
          </main>
          {/* The top of a desktop window with no title bar of its own moves it, between the cards. */}
          {chrome.drag ? (
            <div
              className="window-drag absolute inset-x-0 top-0 z-20"
              style={{ height: EDGE }}
            />
          ) : null}
          {/* The left column: the left card, and in the presentation its tools beside it. Only the
              cards take the pointer; between them is the canvas. */}
          <div
            className="pointer-events-none absolute z-30 flex flex-col"
            data-canvas-cover="left"
            style={{ bottom: EDGE, left: EDGE, top: EDGE }}
          >
            <div className="flex min-h-0 flex-1 gap-2">
              <LeftCard
                defaultWidth={leftPanel.defaultWidth}
                onWidthChange={setLeftWidth}
                width={leftWidth}
              />
              {/* The way back from a board view, at the top just right of the left card, out or
                  put away: of no width here, so the canvas it leaves is measured as before. */}
              <div className="relative -ml-2 w-0 self-start">
                <div className="absolute top-0 left-2 w-max">
                  <BackToCanvas />
                </div>
              </div>
            </div>
          </div>
          <RightColumn
            hasRight={hasRight}
            onWidthChange={setRightWidth}
            putAway={subject && rightHidden}
            width={rightWidth}
          />
        </div>
        <SettingsDialog />
        <SaveConfigDialog />
        <RemoteProjectDialog />
        <DialogHost />
        <ShortcutSheet />
        <ComponentPicker />
        <ContextMenuHost />
        <WordsLinkPopover />
        <Toaster
          closeButton
          position="bottom-right"
          theme={theme}
          toastOptions={{
            classNames: {
              description:
                "whitespace-pre-wrap font-body-small text-muted-foreground!",
              title: "font-body-medium",
              toast: "font-body shadow-overlay!",
            },
          }}
        />
      </div>
    </TooltipProvider>
  );
};
