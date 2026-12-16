/**
 * The grid drawn on the canvas when it is switched on: lines every cell, every 8 cells and every
 * 64, each set faded in by how far apart its lines are on screen. Lines that are too close for
 * the zoom are gone rather than a grey wash, and the sets cross-fade instead of jumping; where
 * sets meet, their lines add up, so the coarser lines read stronger.
 */

import { GRID } from "@ultrapaint/contracts/canvas-layout";
import type { CSSProperties } from "react";

/** The spacing of each set of lines, in canvas pixels. */
const LEVELS = [GRID, GRID * 8, GRID * 64];

/** On screen, lines closer than the first are not drawn; from the second on, fully. */
const FADE_FROM = 4;
const FADE_TO = 12;

/** Each set of lines, as its spacing in canvas pixels and how strongly it is drawn at `zoom`. */
export const gridLevels = (zoom: number) =>
  LEVELS.map((size) => ({
    opacity: Math.min(
      1,
      Math.max(0, (size * zoom - FADE_FROM) / (FADE_TO - FADE_FROM))
    ),
    size,
  }));

const lines = (direction: "right" | "bottom", opacity: number) =>
  `linear-gradient(to ${direction}, color-mix(in oklab, var(--canvas-grid) ${Math.round(
    opacity * 100
  )}%, transparent) 1px, transparent 1px)`;

/** The canvas's background drawing the grid at `view`; the sets too faint to see are left out. */
export const gridBackground = (view: {
  x: number;
  y: number;
  zoom: number;
}): CSSProperties => {
  const shown = gridLevels(view.zoom).filter((l) => l.opacity > 0);
  const each = (f: (l: (typeof shown)[number]) => string[]) =>
    shown.flatMap(f).join(", ");
  // Not rounded: a frame on the grid has to sit on its line at any zoom.
  const at = `${view.x}px ${view.y}px`;
  return {
    backgroundImage: each((l) => [
      lines("right", l.opacity),
      lines("bottom", l.opacity),
    ]),
    backgroundPosition: each(() => [at, at]),
    backgroundSize: each((l) => {
      const px = `${l.size * view.zoom}px`;
      return [`${px} ${px}`, `${px} ${px}`];
    }),
  };
};

/** The spacing of a board view's dots, in canvas pixels. */
const DOTS = 24;

/**
 * A board view's background at `view` (ADR 0016): a faint dot every few cells, fading out as the
 * zoom brings them too close to tell apart, so it is never taken for the page canvas.
 */
export const dotsBackground = (view: {
  x: number;
  y: number;
  zoom: number;
}): CSSProperties => {
  const px = DOTS * view.zoom;
  const opacity = Math.min(
    1,
    Math.max(0, (px - FADE_FROM * 2) / (FADE_TO * 2 - FADE_FROM * 2))
  );
  if (opacity === 0) {
    return { backgroundImage: "", backgroundPosition: "", backgroundSize: "" };
  }
  const dot = Math.max(1, Math.min(1.5, view.zoom * 1.25));
  return {
    backgroundImage: `radial-gradient(circle, color-mix(in oklab, var(--board-grid) ${Math.round(
      opacity * 100
    )}%, transparent) ${dot}px, transparent ${dot}px)`,
    backgroundPosition: `${view.x}px ${view.y}px`,
    backgroundSize: `${px}px ${px}px`,
  };
};

/** The zoom the pixel grid starts at, and the one it is drawn fully from. */
const PIXELS_FROM = 4;
const PIXELS_FULL = 16;

/** How faint the pixel grid is where it starts, as a share of its full strength. */
const PIXELS_FAINTEST = 0.25;

/**
 * How strongly the pixel grid is drawn at `zoom`: none under 400%, where a pixel is too small for
 * a line around it to help; from there it grows with the zoom, in even steps per doubling, to its
 * full strength at 1600%.
 */
export const pixelGridOpacity = (zoom: number) => {
  if (zoom < PIXELS_FROM) {
    return 0;
  }
  const along = Math.min(
    1,
    Math.log2(zoom / PIXELS_FROM) / Math.log2(PIXELS_FULL / PIXELS_FROM)
  );
  return PIXELS_FAINTEST + (1 - PIXELS_FAINTEST) * along;
};

/**
 * The pixel grid over the canvas at `view`: a line around every pixel of the canvas once a pixel
 * is large on screen (`pixelGridOpacity`), drawn over the frames as well as the ground, so what a
 * frame draws can be read pixel by pixel. Nothing under 400%.
 */
export const pixelGridBackground = (view: {
  x: number;
  y: number;
  zoom: number;
}): CSSProperties => {
  const opacity = pixelGridOpacity(view.zoom);
  if (opacity === 0) {
    return { backgroundImage: "", backgroundPosition: "", backgroundSize: "" };
  }
  const line = (direction: "right" | "bottom") =>
    `linear-gradient(to ${direction}, color-mix(in oklab, var(--pixel-grid) ${Math.round(
      opacity * 100
    )}%, transparent) 1px, transparent 1px)`;
  const at = `${view.x}px ${view.y}px`;
  const px = `${view.zoom}px ${view.zoom}px`;
  return {
    backgroundImage: `${line("right")}, ${line("bottom")}`,
    backgroundPosition: `${at}, ${at}`,
    backgroundSize: `${px}, ${px}`,
  };
};
