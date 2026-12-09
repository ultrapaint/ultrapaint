/**
 * Paint while you wait (ADR 0005): the pointer, anywhere over the splash but its buttons, lays
 * strokes of the accent that dry away in about a second and a half. Faster is thinner, as a brush
 * dragged across paper, but never a hairline. The strokes are drawn opaque on a layer shown at
 * half strength, which loses a little each frame, so where they cross no joint shows.
 *
 * A step of the opening never wipes it, and neither does the desktop app's tab giving its page's
 * place to another (the start page's to a server's editor, one server's to the next): each page
 * leaves the strokes it lays with the app as it lays them, and the next lays them again as they
 * have dried since (`splashPaint`). The editor page's first frame (`index.html`) does so and
 * paints on while the editor's code arrives; React's splash then takes that layer up as it is
 * (`takeFirstFrame`), the stroke being laid included.
 */
import type { SplashStroke } from "@ultrapaint/contracts/opening";
import type { ShellPlatform } from "@ultrapaint/contracts/shell-bridge";
import { useLayoutEffect, useRef } from "react";

/*
 * The values below, the stroke's width included, are copied in `index.html`'s first frame, which
 * paints before this code arrives: a change to one is made there too.
 */
/** How much of the paint dries each frame. */
const DRYING = 0.035;
/** A pause longer than this starts a new stroke: the pointer was lifted, or left. */
const GAP_MS = 80;
/** With nothing painted for this long the layer is wiped: 8-bit drying leaves a faint residue. */
const CLEAN_AFTER_MS = 2000;
/** How long a frame lasts, in milliseconds: the drying is counted in frames. */
const FRAME_MS = 1000 / 60;

/** The width of the stroke from one pointer move to the next, `distance` apart: 14px at rest. */
export const strokeWidth = (distance: number) =>
  Math.max(6, 14 - distance * 0.2);

/** How much of paint laid `ms` ago is left: what the drying of each frame leaves of it. */
export const leftAfter = (ms: number) =>
  ms >= CLEAN_AFTER_MS ? 0 : (1 - DRYING) ** (Math.max(0, ms) / FRAME_MS);

/** Where the desktop app keeps the tab's last strokes; none in a browser. */
const shellPaint = () =>
  (globalThis as { ultrapaintPlatform?: Partial<ShellPlatform> })
    .ultrapaintPlatform?.splashPaint;

interface Point {
  readonly t: number;
  readonly x: number;
  readonly y: number;
}

interface Stroke {
  readonly a: Point;
  readonly b: Point;
  readonly width: number;
}

/** What the editor page's first frame painted before React's splash took its place. */
interface FirstFramePaint {
  readonly last: Point | null;
  /** When paint was last laid there, on the frames' clock, which is this page's too. */
  readonly lastPainted: number;
  readonly layer: HTMLCanvasElement;
  /** Strokes laid since its last frame. */
  readonly strokes: readonly Stroke[];
}

/** Strokes laid on this page's clock, on the epoch's: as the desktop app keeps them. */
const onEpoch = (strokes: readonly Stroke[]): SplashStroke[] => {
  const origin = performance.timeOrigin;
  return strokes.map(({ a, b, width }) => ({
    a: { ...a, t: origin + a.t },
    b: { ...b, t: origin + b.t },
    width,
  }));
};

/** Draws strokes with the brush as it is set. */
const lay = (ctx: CanvasRenderingContext2D, strokes: readonly Stroke[]) => {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const stroke of strokes) {
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    ctx.moveTo(stroke.a.x, stroke.a.y);
    ctx.lineTo(stroke.b.x, stroke.b.y);
    ctx.stroke();
  }
};

/**
 * Lays the strokes a page before this one left, on the epoch's clock, each dried for the time
 * since it was laid, `now`: as they would be had they been laid here. Gives when the newest was
 * laid, or nothing when none is still wet.
 */
export const layAgain = (
  ctx: CanvasRenderingContext2D,
  size: { readonly height: number; readonly width: number },
  strokes: readonly SplashStroke[],
  now: number
): number | undefined => {
  const newest = strokes.at(-1);
  if (!(newest && leftAfter(now - newest.b.t) > 0)) {
    return undefined;
  }
  const dry = (ms: number) => {
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = `rgba(0, 0, 0, ${1 - leftAfter(ms)})`;
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.globalCompositeOperation = "source-over";
  };
  let at = strokes[0]?.b.t ?? newest.b.t;
  for (const stroke of strokes) {
    dry(stroke.b.t - at);
    at = stroke.b.t;
    lay(ctx, [stroke]);
  }
  dry(now - at);
  return at;
};

/**
 * Takes up the layer `index.html`'s first frame painted on, once: it stops painting there. None
 * on a page without that frame (the start page), or once taken.
 */
const takeFirstFrame = (): FirstFramePaint | null =>
  (
    globalThis as {
      ultrapaintFirstFramePaint?: { take: () => FirstFramePaint };
    }
  ).ultrapaintFirstFramePaint?.take() ?? null;

/** The accent of the moment: the person's choice in Settings › Appearance. */
const accentOf = (area: Element) =>
  getComputedStyle(area).getPropertyValue("--primary").trim();

/** The pointer paints over the element the layer is placed in, which the layer fills. */
export const PaintLayer = () => {
  const canvas = useRef<HTMLCanvasElement>(null);
  // Before the first paint: the first frame's layer is gone from the page with React's first
  // render, and its paint shows on this one from the same frame.
  useLayoutEffect(() => {
    const layer = canvas.current;
    // Its parent, not a ref to it: a parent's ref is set after its children's layout effects.
    const area = layer?.parentElement;
    const ctx = layer?.getContext("2d");
    if (!(area && layer && ctx)) {
      return;
    }
    let width = 0;
    let height = 0;
    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      width = area.clientWidth;
      height = area.clientHeight;
      layer.width = width * ratio;
      layer.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const first = takeFirstFrame();
    let last: Point | null = first?.last ?? null;
    // When paint was last laid, on the frames' clock: never, so far.
    let lastPainted = first?.lastPainted ?? Number.NEGATIVE_INFINITY;
    const strokes: Stroke[] = [...(first?.strokes ?? [])];
    const shell = shellPaint();
    if (first && first.layer.width > 0 && first.layer.height > 0) {
      ctx.drawImage(first.layer, 0, 0, width, height);
    } else if (!first) {
      // The page before's strokes, which the first frame lays itself where there is one.
      ctx.strokeStyle = accentOf(area);
      const laid = layAgain(
        ctx,
        { height, width },
        shell?.left.current() ?? [],
        Date.now()
      );
      if (laid !== undefined) {
        lastPainted = laid - performance.timeOrigin;
      }
    }
    const move = (event: PointerEvent) => {
      if ((event.target as Element | null)?.closest("button")) {
        last = null;
        return;
      }
      const box = area.getBoundingClientRect();
      const point = {
        t: performance.now(),
        x: event.clientX - box.left,
        y: event.clientY - box.top,
      };
      if (last && point.t - last.t < GAP_MS) {
        const distance = Math.hypot(point.x - last.x, point.y - last.y);
        strokes.push({
          a: last,
          b: point,
          width: strokeWidth(distance),
        });
      }
      last = point;
    };
    const leave = () => {
      last = null;
    };
    area.addEventListener("pointermove", move);
    area.addEventListener("pointerleave", leave);

    let frame = requestAnimationFrame(function draw(now) {
      if (strokes.length > 0) {
        lastPainted = now;
      } else if (now - lastPainted > CLEAN_AFTER_MS) {
        ctx.clearRect(0, 0, width, height);
      }
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = `rgba(0, 0, 0, ${DRYING})`;
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = "source-over";
      if (strokes.length > 0) {
        ctx.strokeStyle = accentOf(area);
        const laid = strokes.splice(0);
        lay(ctx, laid);
        // Left with the desktop app as it is laid: the page may go at any moment.
        shell?.keep(onEpoch(laid)).catch(() => undefined);
      }
      frame = requestAnimationFrame(draw);
    });

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      area.removeEventListener("pointermove", move);
      area.removeEventListener("pointerleave", leave);
    };
  }, []);
  return (
    <canvas
      aria-hidden
      className="pointer-events-none absolute inset-0 size-full opacity-50"
      ref={canvas}
    />
  );
};
