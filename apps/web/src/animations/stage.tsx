/**
 * An animation's Stage (ADR 0012), in the page canvas's place while it is open: the same camera,
 * on the board view's ground, over the real frames of the pages the animation passes through, in
 * order and nothing else. Each page is drawn in its own frame, so what is selected and edited
 * there is the page's; what the animation does not move on a page is dimmed by a stylesheet of the
 * Stage's own (`stageCss`), never written into the design. Its timeline docks at the canvas's foot.
 *
 * A saved animation's Stage shows its **player** first: one screen as large as its start page,
 * where each page is drawn in full and changes into the next at the clock's time as it will in
 * the product, the two pages of a change drawn in it together. It is a picture: what is selected
 * is selected on the pages after it.
 *
 * The pages are laid out by the board view's state (`showStage`), again whenever a page's size on
 * the page canvas changes, or the pages the animation passes through do.
 */
import type { Box } from "@ultrapaint/contracts/canvas-layout";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import type { Track } from "@ultrapaint/design-document/animation";
import {
  animationOfKey,
  inViewAt,
  pageSegmentsOf,
  pagesOfAnimation,
  type Run,
  runOf,
  stillIn,
} from "@ultrapaint/design-document/animation-run";
import {
  breakpointAt,
  resolveAtBreakpoint,
} from "@ultrapaint/design-document/breakpoints";
import { findNode } from "@ultrapaint/design-document/tree";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { CanvasGround } from "../canvas/canvas-ground.tsx";
import { DragOverlay } from "../canvas/drag-overlay.tsx";
import { useFrameDrawing } from "../canvas/editor-frame.ts";
import { Frame, FrameHeader, HEADER_NAME } from "../canvas/frame.tsx";
import { pageRequest } from "../canvas/page-request.ts";
import { PreviewSurface } from "../canvas/preview-surface.tsx";
import { VariationsBeside } from "../canvas/variations-beside.tsx";
import { useAnimations } from "../state/animations.ts";
import {
  playerFrameOf,
  type StagePlace,
  showStage,
  useBoard,
} from "../state/board.ts";
import { breakpointsFor, useDesignSystem } from "../state/design-system.ts";
import { drawnRootOf, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useFrameDefaults } from "../state/page-layout.ts";
import { useCanvasPages, useRunLinks } from "../state/saved-animations.ts";
import { asideBy, useVariations } from "../state/variations.ts";
import { CHANGE_SCREEN_MARK } from "./morph.ts";

/** How much of itself an element the animation does not move keeps on the Stage. */
export const STAGE_DIM = 0.3;

/**
 * The stylesheet a Stage dims a page with, `tracks` the page's that the animation plays, `root` the
 * page as its frame draws it (at its breakpoint): each node that none of them moves drawn at
 * `STAGE_DIM` of its own opacity. Empty when everything moves, or nothing does.
 */
export const stageCss = (tracks: readonly Track[], root: DesignNode): string =>
  tracks.length === 0
    ? ""
    : stillIn({ tracks }, root)
        .map((id) => {
          const own = findNode(root, id)?.opacity ?? 1;
          const opacity = Math.round(own * STAGE_DIM * 1000) / 1000;
          return `[data-ed-node="${CSS.escape(id)}"]{opacity:${opacity}!important}`;
        })
        .join("\n");

/** Nothing to do: a Stage lays its pages out itself, and none is moved or resized there. */
const fixedInPlace = () => undefined;

/** The frame a page of a saved animation is drawn in inside its player: one per page. */
export const playerPageFrameOf = (player: string, index: number) =>
  `${player}:${index}`;

/** The frames a page of a run is played in on its Stage: its own, and its player's when it has one. */
export const stageFramesOf =
  (run: Run, player: string | null) =>
  (page: string): readonly string[] => {
    const index = run.pages.indexOf(page);
    return player === null || index < 0
      ? [page]
      : [page, playerPageFrameOf(player, index)];
  };

export const StageCanvas = ({ open }: { open: StagePlace }) => {
  const animation = useMemo(() => animationOfKey(open.item), [open.item]);
  const canvas = useEditor((s) => s.canvas);
  const docs = useDocuments((d) => d.docs);
  const pages = useCanvasPages();
  const links = useRunLinks();
  const rootOf = useCallback(
    (page: string) => drawnRootOf(docs, canvas, page),
    [docs, canvas]
  );
  const onStage = useMemo(
    () =>
      animation
        ? pagesOfAnimation(animation, rootOf, links).flatMap((id) => {
            const page = pages.find((p) => p.id === id);
            return page ? [page] : [];
          })
        : [],
    [animation, rootOf, links, pages]
  );
  // Each page as large as on the page canvas: laid out again when one is, or once it is read.
  const sizes = useEditor((s) =>
    onStage
      .map((p) => {
        const box = s.frames[p.id];
        return box ? `${p.id} ${box.width}x${box.height}` : "";
      })
      .join("\n")
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: a page's new size, or other pages, lay the Stage out again.
  useLayoutEffect(() => showStage(open.item), [open.item, sizes]);
  const layout = useBoard((s) => s.frames);
  const run = useMemo(
    () => (animation ? runOf(animation, rootOf, links) : null),
    [animation, rootOf, links]
  );
  const designSystem = useDesignSystem((s) => s.designSystem);
  const cssOf = useMemo(() => {
    const out: Record<string, string> = {};
    const segments = run ? pageSegmentsOf(run) : [];
    const breakpoints = breakpointsFor(designSystem);
    for (const page of onStage) {
      const root = rootOf(page.id);
      const box = layout[page.id];
      if (root && box) {
        // Each element's own opacity is the one its frame draws it with, at its breakpoint.
        const at = breakpointAt(breakpoints, box.width)?.name ?? null;
        out[page.id] = stageCss(
          segments.filter((s) => s.page === page.id).flatMap((s) => s.tracks),
          resolveAtBreakpoint(root, breakpoints, at)
        );
      }
    }
    return out;
  }, [run, onStage, rootOf, layout, designSystem]);
  const player = animation?.kind === "saved" ? playerFrameOf(open.item) : null;
  const playerBox = player ? layout[player] : undefined;
  // The frames in the way of an element's variations, drawn aside while they are open (ADR 0021).
  const room = useVariations((s) => s.room);
  // Read before any page is laid out: the page canvas's layout is still on its way.
  const loading =
    onStage.length > 0 && run !== null && !onStage.some((p) => layout[p.id]);

  return (
    <CanvasGround
      background="board"
      onContextMenu={(e) => e.preventDefault()}
      overlay={
        onStage.length === 0 || run === null || loading ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center font-body-small text-muted-foreground">
            {loading ? "Loading its pages…" : "Nothing moves here"}
          </div>
        ) : null
      }
    >
      {player && playerBox && run ? (
        <StagePlayer
          box={asideBy(playerBox, room[player])}
          frameId={player}
          pages={onStage}
          rootOf={rootOf}
          run={run}
        />
      ) : null}
      {onStage.map((page) => {
        const box = layout[page.id];
        return box ? (
          <Frame
            css={cssOf[page.id]}
            fixed
            frame={asideBy(box, room[page.id])}
            frameId={page.id}
            key={page.id}
            onDragStart={fixedInPlace}
            page={page}
            visible
          />
        ) : null;
      })}
      <VariationsBeside laidOut={layout} />
      <DragOverlay />
    </CanvasGround>
  );
};

/**
 * A saved animation's player: each page of its run drawn in full in a frame of its own, stacked in
 * one screen, and shown, moved, faded and layered as the run has them at the clock's time
 * (`inViewAt`).
 */
const StagePlayer = ({
  box,
  frameId,
  pages,
  rootOf,
  run,
}: {
  box: Box;
  frameId: string;
  pages: readonly Page[];
  rootOf: (page: string) => DesignNode | null;
  run: Run;
}) => {
  const screens = useRef(new Map<string, HTMLDivElement>());
  // Posed outside React, at every time the clock gives: playing draws sixty times a second.
  useEffect(() => {
    const pose = (time: number) => {
      // In the order the change draws them: the page coming in over the one it leaves.
      const shown = new Map(
        inViewAt(run, Math.min(time, run.length)).map((v, i) => [
          v.page,
          { ...v.pose, layer: i },
        ])
      );
      for (const [page, el] of screens.current) {
        const at = shown.get(page);
        el.style.visibility = at ? "visible" : "hidden";
        el.style.opacity = String(at?.opacity ?? 0);
        el.style.transform = at
          ? `translate(${at.x * box.width}px, ${at.y * box.height}px)`
          : "";
        el.style.zIndex = at ? String(at.layer) : "";
      }
    };
    pose(useAnimations.getState().time);
    return useAnimations.subscribe((s) => pose(s.time));
  }, [run, box.width, box.height]);
  return (
    <div
      className="absolute"
      data-player={frameId}
      style={{
        height: box.height,
        left: box.x,
        top: box.y,
        width: box.width,
      }}
    >
      <FrameHeader width={box.width}>
        <span className={`${HEADER_NAME} text-muted-foreground`}>Player</span>
      </FrameHeader>
      <div className="absolute inset-0 overflow-hidden bg-white ring-1 ring-black/8 dark:ring-white/6">
        {run.pages.map((id, index) => {
          const page = pages.find((p) => p.id === id);
          return page ? (
            <div
              className="absolute inset-0"
              {...CHANGE_SCREEN_MARK}
              data-player-page={id}
              key={id}
              ref={(el) => {
                if (el) {
                  screens.current.set(id, el);
                } else {
                  screens.current.delete(id);
                }
              }}
              style={{ visibility: "hidden" }}
            >
              <PlayerPage
                frameId={playerPageFrameOf(frameId, index)}
                page={page}
                root={rootOf(id)}
                width={box.width}
              />
            </div>
          ) : null;
        })}
      </div>
    </div>
  );
};

/** A page of the player, drawn as its own frame draws it, without the Stage's dimming. */
const PlayerPage = ({
  frameId,
  page,
  root,
  width,
}: {
  frameId: string;
  page: Page;
  root: DesignNode | null;
  width: number;
}) => {
  const canvas = useEditor((s) => s.canvas) ?? "";
  const designSystem = useDesignSystem((s) => s.designSystem);
  const defaults = useFrameDefaults(page.id);
  useFrameDrawing(
    frameId,
    useMemo(
      () => pageRequest({ defaults, designSystem, mode: "page", root, width }),
      [defaults, designSystem, root, width]
    )
  );
  return (
    <PreviewSurface
      canvas={canvas}
      className="h-full w-full"
      frameId={frameId}
      stillAsPicture
      title={page.name}
    />
  );
};
