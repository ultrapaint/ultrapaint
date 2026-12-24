import { type Page, presetSize } from "@ultrapaint/contracts/pages";
import {
  ArrowLeft,
  ArrowRight,
  type LucideIcon,
  MessageCircle,
  Monitor,
  PanelsTopLeft,
  RotateCw,
  Smartphone,
  Tablet,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { create } from "zustand";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ringOffButtonClass } from "@/components/ui/looks";
import { Toggle, ToggleGroup } from "@/components/ui/toggle";
import {
  Toolbar,
  ToolbarInput,
  ToolbarSeparator,
} from "@/components/ui/toolbar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { CHANGE_SCREEN_MARK } from "../animations/morph.ts";
import { IconButton } from "../components/icon-button.tsx";
import { followLink } from "../lib/links.ts";
import { basePageOf, editPageUrl, isDraft } from "../lib/page-actions.ts";
import {
  type PresentationDevice,
  parseDevice,
  presentationDevices,
} from "../lib/presets.ts";
import { toggleCommenting, useComments } from "../state/comments.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { goBack, goTo, useCanGoBack } from "../state/location.ts";
import { useFrameDefaults } from "../state/page-layout.ts";
import { useProject } from "../state/project.ts";
import {
  commentCursor,
  PresentationComments,
  placeComment,
} from "./comments.tsx";
import {
  type FrameListeners,
  useFrameDrawing,
  useFrameError,
} from "./editor-frame.ts";
import {
  HotspotLayer,
  HotspotsToggle,
  onPresentationPress,
} from "./hotspots.tsx";
import { pageRequest } from "./page-request.ts";
import {
  type PresentationMotion,
  startPresentationMotion,
  usePresented,
} from "./presentation-motion.ts";
import { PreviewSurface } from "./preview-surface.tsx";
import { ToolButton } from "./tool-button.tsx";
import { BAR_BUTTON } from "./tool-style.ts";

/** Room kept free around the page for Close presentation at the top and the bar at the bottom. */
const inset = { bottom: 72, side: 32, top: 64 };

/** Asks the presentation to draw its page anew, which restarts the canvas from its current route. */
const RELOAD_EVENT = "ultrapaint:reload-presentation";

const DEVICE_KEY = "ultrapaint:presentation-device";
/** Where the device was kept before the presentation was named so. */
const OLD_DEVICE_KEY = "ultrapaint:prototype-device";

/**
 * The device the presentation is tried on. It sizes the preview alone, never the page's frame: a
 * design drawn for the desktop can be clicked through on a phone without being redrawn. A
 * preference of this browser, kept across reloads.
 */
const useDevice = create<{
  device: PresentationDevice;
  setDevice: (device: PresentationDevice) => void;
}>((set) => ({
  device: parseDevice(
    localStorage.getItem(DEVICE_KEY) ?? localStorage.getItem(OLD_DEVICE_KEY)
  ),
  setDevice: (device) => {
    localStorage.setItem(DEVICE_KEY, device);
    set({ device });
  },
}));

const pickDevice = (next: readonly unknown[]) => {
  // Pressing the device already on keeps it: one is always picked.
  if (typeof next[0] === "string") {
    useDevice.getState().setDevice(parseDevice(next[0]));
  }
};

/** The presentation's own frame. Navigating swaps the page inside it, it is never drawn anew. */
export const frameIdOf = (canvas: string) => `presentation:${canvas}`;

/** The frame a page changing in by a fade, a push or a morph is drawn in (ADR 0012). */
export const changeFrameOf = (canvas: string) => `${frameIdOf(canvas)}:next`;

/** What the presentation says when no page serves the route the editor holds. */
const noPage = (route: string | null) =>
  route === null ? "No page" : `No page serves ${route}`;

/**
 * Draws `page` in frame `frameId` (nothing while it is null) as it is at the device's width (its
 * breakpoints' values, ADR 0011), in its own theme and the design system, without reloading;
 * `absent` is said when there is no page.
 */
const usePresentedPage = (
  frameId: string | null,
  page: string | null,
  width: number,
  absent?: string
) => {
  const document = useDocuments((s) => (page ? s.docs[page] : undefined));
  const designSystem = useDesignSystem((s) => s.designSystem);
  const defaults = useFrameDefaults(page);
  useFrameDrawing(
    frameId,
    pageRequest({
      absent: page ? undefined : absent,
      defaults,
      designSystem,
      mode: "page",
      problem: document?.problem,
      root: document?.root ?? null,
      width,
    })
  );
};

/** The route the presentation was last on, by canvas: where it opens when entered from a draft. */
const lastRoutes = new Map<string, string>();

/** The draft the presentation was entered from, said once over its bar until put away. */
const useLeftDraft = create<{ left: Page | null }>(() => ({ left: null }));

const dismissDraft = () => useLeftDraft.setState({ left: null });

/**
 * The presentation shows only routes (ADR 0011). Entered on a draft, it opens on the route it was
 * last on, or the canvas's home, and says once that the draft has none.
 */
const useDraftLanding = () => {
  const canvas = useEditor((s) => s.canvas);
  const route = useEditor((s) => s.route);
  const activePage = useEditor((s) => s.activePage);
  const pages = useProject((s) => s.pages);
  const home = useProject(
    (s) => s.canvases.find((c) => c.id === canvas)?.home ?? "/"
  );
  useEffect(() => {
    if (canvas === null) {
      return;
    }
    if (route !== null) {
      lastRoutes.set(canvas, route);
      return;
    }
    const own = pages.filter((p) => p.canvas === canvas);
    const page = own.find((p) => p.id === activePage);
    if (!(page && isDraft(page, own))) {
      return;
    }
    useLeftDraft.setState({ left: basePageOf(page, own) });
    goTo({ route: lastRoutes.get(canvas) ?? home }, { push: false });
  }, [activePage, canvas, home, pages, route]);
  return useLeftDraft((s) => s.left);
};

/** Said once over the bar when the presentation was entered from a draft, with a way to give it a route. */
const DraftNotice = ({ draft }: { draft: Page }) => {
  const giveRoute = async () => {
    if (await editPageUrl(draft)) {
      dismissDraft();
      goTo({ page: draft.id });
    }
  };
  return (
    <div
      className="floating pointer-events-auto flex min-w-0 items-center gap-2 py-1 pr-1 pl-3 font-body"
      role="status"
    >
      <TriangleAlert className="size-4 shrink-0 text-warning" />
      <span className="min-w-0 truncate">
        {draft.name} is a draft, not in the presentation
      </span>
      <Button onClick={giveRoute} size="sm" variant="secondary">
        Give it a route
      </Button>
      <IconButton
        className="size-7"
        onClick={dismissDraft}
        side="top"
        tooltip="Dismiss"
      >
        <X />
      </IconButton>
    </div>
  );
};

/** A press beside the page lets go of the comment open on it, or of the one being written. */
const closeComments = (e: ReactPointerEvent) => {
  if (e.target === e.currentTarget) {
    useComments.getState().setDraft(null);
    useComments.getState().setOpen(null);
  }
};

/**
 * The comments of the page the presentation shows, pinned where they were placed, and in comment
 * mode the sheet a click drops a new one on. Laid over the frame in the page's own pixels and
 * scaled as it is; the pins and cards are scaled back to keep their size, and are not clipped
 * by the page's edge, so a card near it can still be read.
 */
const PageComments = ({
  frame,
  height,
  scale,
  shown,
  width,
}: {
  frame: string;
  height: number;
  scale: number;
  /** The page the frame draws. */
  shown: string | null;
  width: number;
}) => {
  const commenting = useEditor((s) => s.mode === "comment");
  const page = useProject((s) => s.pages.find((p) => p.id === shown));
  if (!page) {
    return null;
  }
  const place = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    placeComment(
      frame,
      {
        x: (e.clientX - r.left) / scale,
        y: (e.clientY - r.top) / scale,
      },
      page.id
    );
  };
  return (
    <div
      className="pointer-events-none absolute top-0 left-0 origin-top-left *:pointer-events-auto"
      style={{ height, transform: `scale(${scale})`, width }}
    >
      {commenting ? (
        <button
          aria-label={`Comment on ${page.name}`}
          className="absolute inset-0 h-full w-full outline-none"
          onClick={place}
          style={{ cursor: commentCursor }}
          type="button"
        />
      ) : null}
      <PresentationComments frameId={frame} inv={1 / scale} page={page} />
    </div>
  );
};

/** A canvas with no routes: nothing to click through until a page serves one (ADR 0011). */
const NoPages = () => (
  <div className="flex max-w-xs flex-col items-center gap-1 text-center">
    <PanelsTopLeft className="mb-2 size-5 text-muted-foreground" />
    <span className="font-body-medium">No routes to try</span>
    <span className="text-balance font-body-small text-muted-foreground">
      The presentation clicks through the pages that serve a route. Give a page
      one from its name on the canvas.
    </span>
    <Button
      className="mt-3"
      onClick={() => useEditor.getState().setWorkspace("design")}
      size="sm"
      variant="secondary"
    >
      Go to the canvas
    </Button>
  </div>
);

/**
 * The presentation's motion on `canvas`, started before the first paint so that the frame draws
 * the page it says from the start, with the screens it poses and what the frame reports to it.
 */
const usePresentationMotion = (canvas: string | null) => {
  const mainScreen = useRef<HTMLDivElement>(null);
  const changeScreen = useRef<HTMLDivElement>(null);
  const motion = useRef<PresentationMotion | null>(null);
  useLayoutEffect(() => {
    if (canvas === null) {
      return;
    }
    const started = startPresentationMotion({
      change: changeFrameOf(canvas),
      changeScreen: () => changeScreen.current,
      main: frameIdOf(canvas),
      mainScreen: () => mainScreen.current,
    });
    motion.current = started;
    // A reload draws the page anew, and plays its entrance again.
    window.addEventListener(RELOAD_EVENT, started.restart);
    return () => {
      window.removeEventListener(RELOAD_EVENT, started.restart);
      started.stop();
      motion.current = null;
    };
  }, [canvas]);
  const listeners: FrameListeners = {
    navigateTo: (to, replace) =>
      motion.current
        ? motion.current.follow(to, replace)
        : followLink(to, { push: !replace }),
    pressed: (nodeIds) => {
      onPresentationPress(nodeIds, usePresented.getState().page);
      motion.current?.press(nodeIds);
    },
  };
  return { changeScreen, listeners, mainScreen };
};

/**
 * The page coming in while it changes in by a fade, a push or a morph, over the page it leaves: a
 * picture, which takes no input, hidden until the motion poses it (ADR 0012).
 */
const ChangeScreen = ({
  canvas,
  page,
  scale,
  screen,
  size,
}: {
  canvas: string;
  page: string | null;
  scale: number;
  screen: RefObject<HTMLDivElement | null>;
  size: { height: number; width: number };
}) => {
  const name = useProject((s) => s.pages.find((p) => p.id === page)?.name);
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0"
      {...CHANGE_SCREEN_MARK}
      inert
      ref={screen}
      style={{ visibility: "hidden" }}
    >
      <PreviewSurface
        canvas={canvas}
        className="origin-top-left bg-white"
        frameId={changeFrameOf(canvas)}
        interactive
        style={{
          height: size.height,
          transform: `scale(${scale})`,
          width: size.width,
        }}
        title={name ?? "Presentation"}
      />
    </div>
  );
};

/**
 * The canvas at the size of the current page's frame, or of the device picked under it, scaled
 * down only when it does not fit, with clicks going to the page itself. The editor holds the
 * route: what a link inside asks for comes back out as a navigation, and the frame is told what
 * to show, as the presentation's motion has it (`presentation-motion.ts`): each page's entrance,
 * presses, exits and page changes, a fade, a push or a morph drawn over a second frame of its own.
 */
export const Presentation = () => {
  const ref = useRef<HTMLDivElement>(null);
  const canvas = useEditor((s) => s.canvas);
  const route = useEditor((s) => s.route);
  const activePage = useEditor((s) => s.activePage);
  const pages = useProject((s) => s.pages);
  const title =
    route ?? pages.find((p) => p.id === activePage)?.name ?? "Presentation";
  const device = useDevice((s) => s.device);
  const [area, setArea] = useState({ height: 0, width: 0 });
  const [reloads, setReloads] = useState(0);
  // Only the pages that serve a route are in the presentation (ADR 0011).
  const hasPages =
    canvas !== null &&
    pages.some((p) => p.canvas === canvas && p.route !== undefined);
  const leftDraft = useDraftLanding();
  // What a part of the page threw and nothing caught, until it draws again.
  const pageError = useFrameError(canvas === null ? null : frameIdOf(canvas));
  // The page the frame draws, and the one coming in while a page changes: the motion's.
  const shownPage = usePresented((s) => s.page);
  const nextPage = usePresented((s) => s.next);
  const { changeScreen, listeners, mainScreen } = usePresentationMotion(canvas);

  useEffect(() => {
    const onReload = () => setReloads((n) => n + 1);
    window.addEventListener(RELOAD_EVENT, onReload);
    const el = ref.current;
    if (!el) {
      return () => window.removeEventListener(RELOAD_EVENT, onReload);
    }
    const measure = () =>
      setArea({ height: el.clientHeight, width: el.clientWidth });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => {
      window.removeEventListener(RELOAD_EVENT, onReload);
      ro.disconnect();
    };
  }, []);

  const size = presetSize[device];
  const scale = Math.min(
    1,
    (area.width - inset.side * 2) / size.width,
    (area.height - inset.top - inset.bottom) / size.height
  );

  // The frame only exists once the area is measured, which is after the first render.
  const shown = hasPages && canvas !== null && scale > 0;

  // The editor holds the route; the preview draws the page the motion shows, and the one
  // changing in.
  usePresentedPage(
    shown ? frameIdOf(canvas) : null,
    shownPage,
    size.width,
    noPage(route)
  );
  usePresentedPage(
    shown && nextPage ? changeFrameOf(canvas) : null,
    nextPage,
    size.width
  );

  return (
    <div
      // Shown in the layer that floats over the canvas, which passes clicks through: the page
      // itself takes them.
      className="pointer-events-auto relative flex h-full w-full items-center justify-center overflow-hidden bg-canvas"
      onPointerDown={closeComments}
      ref={ref}
      style={{ paddingBottom: inset.bottom, paddingTop: inset.top }}
    >
      {shown ? (
        <div
          className="relative shrink-0"
          style={{ height: size.height * scale, width: size.width * scale }}
        >
          {/* The device's screen: the page on white, edged with a hairline in either theme. */}
          <div className="relative h-full w-full overflow-hidden rounded-lg bg-white shadow-floating ring-1 ring-black/8 dark:ring-white/8">
            {canvas === null ? null : (
              <div
                className="absolute inset-0"
                {...CHANGE_SCREEN_MARK}
                ref={mainScreen}
              >
                <PreviewSurface
                  canvas={canvas}
                  className="origin-top-left bg-white"
                  frameId={frameIdOf(canvas)}
                  interactive
                  // A reload draws the page anew, from the route the editor holds.
                  key={`${canvas}:${reloads}`}
                  listeners={listeners}
                  style={{
                    height: size.height,
                    transform: `scale(${scale})`,
                    width: size.width,
                  }}
                  title={title}
                />
              </div>
            )}
            <ChangeScreen
              canvas={canvas}
              page={nextPage}
              scale={scale}
              screen={changeScreen}
              size={size}
            />
            {pageError ? (
              <div
                className="absolute inset-x-0 bottom-0 flex max-h-40 flex-col gap-1 overflow-auto border-destructive/40 border-t bg-popover px-3 py-2.5 text-popover-foreground"
                role="alert"
              >
                <span className="flex items-center gap-1.5 font-body-medium">
                  <TriangleAlert className="size-4 shrink-0 text-destructive" />
                  Part of this page failed to draw
                </span>
                <p className="select-text whitespace-pre-wrap font-body-small text-muted-foreground">
                  {pageError.message}
                </p>
              </div>
            ) : null}
            {canvas === null ? null : (
              <HotspotLayer
                frameId={frameIdOf(canvas)}
                key={`hotspots:${canvas}:${reloads}`}
                page={shownPage}
                scale={scale}
              />
            )}
          </div>
          {canvas === null ? null : (
            <PageComments
              frame={frameIdOf(canvas)}
              height={size.height}
              scale={scale}
              shown={shownPage}
              width={size.width}
            />
          )}
        </div>
      ) : null}
      {hasPages ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-2 z-10 flex flex-col items-center gap-2 px-2">
          {leftDraft ? <DraftNotice draft={leftDraft} /> : null}
          <PresentationControls />
        </div>
      ) : (
        <NoPages />
      )}
    </div>
  );
};

const reload = () => window.dispatchEvent(new CustomEvent(RELOAD_EVENT));
// The browser's history is the presentation's: every navigation put an entry in it.
const forward = () => window.history.forward();

/**
 * The presentation's address, as a browser's: the URL the editor holds, which can be typed over
 * and followed with Enter, Escape putting it back.
 */
const AddressField = () => {
  const route = useEditor((s) => s.route);
  const [draft, setDraft] = useState<string | null>(null);
  const go = (e: FormEvent) => {
    e.preventDefault();
    const to = draft?.trim();
    setDraft(null);
    if (to && to !== route) {
      followLink(to, { push: true });
    }
    (document.activeElement as HTMLElement | null)?.blur();
  };
  return (
    <form
      className="group/address mx-1 flex h-8 w-64 min-w-0 shrink items-center gap-1.5 rounded-lg border border-transparent bg-muted px-2.5 transition-colors focus-within:border-ring focus-within:ring-1 focus-within:ring-ring hover:border-input-hover"
      onSubmit={go}
    >
      <ToolbarInput
        aria-label="URL"
        // The form around it is its box, which draws its fill, its edge and its ring.
        className="h-full w-auto flex-1 rounded-none border-0 bg-transparent p-0 font-body-small focus-visible:ring-0"
        onBlur={() => setDraft(null)}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setDraft(null);
            e.currentTarget.blur();
          }
        }}
        placeholder="/"
        spellCheck={false}
        value={draft ?? route ?? ""}
      />
    </form>
  );
};

const DEVICE_ICON: Record<PresentationDevice, LucideIcon> = {
  desktop: Monitor,
  mobile: Smartphone,
  tablet: Tablet,
};

/** The device the page is tried on, one always picked. */
const DeviceSwitch = () => {
  const device = useDevice((s) => s.device);
  return (
    <ToggleGroup
      aria-label="Device"
      onValueChange={pickDevice}
      spacing={0.5}
      value={[device]}
    >
      {presentationDevices.map((d) => {
        const Icon = DEVICE_ICON[d.value];
        return (
          <Tooltip key={d.value}>
            <TooltipTrigger
              render={
                <Toggle
                  aria-label={d.label}
                  className={cn(
                    BAR_BUTTON,
                    "rounded-lg text-muted-foreground data-pressed:bg-accent data-pressed:text-foreground"
                  )}
                  value={d.value}
                >
                  <Icon />
                </Toggle>
              }
            />
            <TooltipContent side="top">
              {d.label}
              <span className="tabular-nums opacity-70">{d.description}</span>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </ToggleGroup>
  );
};

const BarDivider = () => (
  <ToolbarSeparator className="bg-foreground/15 data-[orientation=vertical]:h-5" />
);

/**
 * The presentation's bar, at the bottom of it where the canvas has its tools: the history and a
 * restart, the address, the device it is tried on (each page drawn as its variations in use
 * draw it, ADR 0021), then what can be pressed and commenting. The page it is on is picked in the left
 * panel too.
 */
const PresentationControls = () => {
  const canvas = useEditor((s) => s.canvas);
  const commenting = useEditor((s) => s.mode === "comment");
  const canGoBack = useCanGoBack();

  return (
    <Toolbar
      aria-label="Presentation"
      className="floating pointer-events-auto min-w-0 gap-0.5 p-1"
    >
      <ToolButton
        className={BAR_BUTTON}
        disabled={!canGoBack}
        onClick={goBack}
        tooltip="Back"
      >
        <ArrowLeft />
      </ToolButton>
      <ToolButton className={BAR_BUTTON} onClick={forward} tooltip="Forward">
        <ArrowRight />
      </ToolButton>
      <ToolButton
        className={BAR_BUTTON}
        disabled={canvas === null}
        onClick={reload}
        tooltip="Restart"
      >
        <RotateCw />
      </ToolButton>
      <AddressField />
      <BarDivider />
      <DeviceSwitch />
      <BarDivider />
      <HotspotsToggle />
      <ToolButton
        aria-pressed={commenting}
        className={cn(
          ringOffButtonClass,
          BAR_BUTTON,
          "aria-pressed:bg-brand aria-pressed:text-brand-foreground aria-pressed:hover:bg-brand/90"
        )}
        disabled={canvas === null}
        label="Comment"
        onClick={toggleCommenting}
        tooltip={
          <>
            {commenting ? "Stop commenting" : "Comment"} <Kbd>C</Kbd>
          </>
        }
      >
        <MessageCircle />
      </ToolButton>
    </Toolbar>
  );
};
