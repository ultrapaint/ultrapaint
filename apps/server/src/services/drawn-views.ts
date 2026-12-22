/**
 * The views a page has (ADR 0017): its frame's size and theme, and each view's beside it. The
 * build check holds a build against each, and the Implement task carries a picture of each.
 */
import { pictureFrameOf } from "@ultrapaint/contracts/canvas-layout";
import type { FrameLayout } from "@ultrapaint/contracts/pages";
import { Effect } from "effect";
import { PagesService } from "./pages.ts";

/** A view of a page: the size of its window, and the theme it is drawn in. */
export interface View {
  readonly height: number;
  /** Absent for a page that names none, drawn in its canvas's. */
  readonly theme: string | undefined;
  readonly width: number;
}

/**
 * How a canvas draws its pages; undefined when its layout can't be read, and they are drawn at
 * the desktop size, in one theme.
 */
export const layoutOf = Effect.fnUntraced(function* (canvas: string) {
  const { readCanvas } = yield* PagesService;
  return yield* readCanvas(canvas).pipe(
    Effect.catchTags({
      Conflict: () => Effect.succeed(undefined),
      NotFound: () => Effect.succeed(undefined),
    })
  );
});

/**
 * The views a page is drawn and checked at: its frame and each of its views, in its own theme, or
 * those of the width and the theme asked. A width no view has is taken at the frame's height.
 */
export const viewsOf = (
  saved: FrameLayout | undefined,
  width?: number,
  theme?: string
): View[] => {
  const { frame, theme: own } = pictureFrameOf(saved);
  const all = [
    { height: frame.height, theme: own, width: frame.width },
    ...(saved?.views ?? []).map((v) => ({
      height: v.height,
      theme: v.theme ?? own,
      width: v.width,
    })),
  ];
  const kept = all.filter(
    (v, i) =>
      (width === undefined || v.width === width) &&
      all.findIndex((w) => w.width === v.width && w.theme === v.theme) === i
  );
  const atWidth =
    kept.length > 0
      ? kept
      : [{ height: frame.height, theme: own, width: width ?? frame.width }];
  const themed = atWidth.map((v) =>
    theme === undefined ? v : { ...v, theme }
  );
  return themed.filter(
    (v, i) =>
      themed.findIndex((w) => w.width === v.width && w.theme === v.theme) === i
  );
};
