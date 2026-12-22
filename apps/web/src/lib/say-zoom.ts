/**
 * Tells a screen reader the zoom a person's zoom came to, once it rests: a pinch, a wheel's notches
 * gliding or a glide to the selection is one change, not one a frame.
 */
import { announce } from "@ui-sdk/core";
import { useBoard } from "../state/board.ts";
import { useEditor } from "../state/editor.ts";

/** How long after the zoom last changed it is said. */
const REST_MS = 400;

const percent = () => Math.round(useEditor.getState().view.zoom * 100);

/** What the canvas shows: a canvas, or a board over it, each with a view of its own. */
const placeNow = () => {
  const { open } = useBoard.getState();
  return JSON.stringify([useEditor.getState().canvas, open?.view, open?.item]);
};

/** The zoom under way whose end will be said: where, and what gives it up. */
let watched: { readonly drop: () => void; readonly place: string } | null =
  null;

/**
 * Called as a person zooms, before the zoom moves: what it comes to is said, unless it comes to
 * what it was. A canvas or a board opened or left meanwhile has a zoom of its own, which nobody
 * asked for.
 */
export const sayZoom = () => {
  const place = placeNow();
  if (watched?.place === place) {
    return;
  }
  watched?.drop();
  const before = percent();
  const drop = () => {
    clearTimeout(rest);
    off();
    watched = null;
  };
  const said = () => {
    drop();
    if (percent() !== before && placeNow() === place) {
      announce(`Zoom ${percent()}%`);
    }
  };
  let rest = setTimeout(said, REST_MS);
  const off = useEditor.subscribe((s, prev) => {
    if (s.view.zoom !== prev.view.zoom) {
      clearTimeout(rest);
      rest = setTimeout(said, REST_MS);
    }
  });
  watched = { drop, place };
};

/** A zoom a person asks for, said once it rests. */
export const saidZoom = (zoom: () => void) => () => {
  sayZoom();
  zoom();
};
