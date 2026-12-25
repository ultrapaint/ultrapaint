/**
 * The views a page has (ADR 0017): its frame's size and theme, and each view's beside it. The
 * build check holds a build against each, and the Implement task carries a picture of each.
 */
import {
  frameThemeOf,
  pictureFrameOf,
} from "@ultrapaint/contracts/canvas-layout";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type { CanvasLayout } from "@ultrapaint/contracts/pages";
import { defaultTheme, themesOf } from "@ultrapaint/contracts/themes";
import { Effect } from "effect";
import { PagesService } from "./pages.ts";

/** A view of a page: the size of its window, and the theme it is drawn in. */
export interface View {
  /** The theme it is drawn in, whoever names it. */
  readonly drawnIn: string;
  readonly height: number;
  /** The one it or its page names, absent when neither does. */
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

/** Whether two views are one picture: a page naming no theme is its view in the theme it is in. */
const sameDrawing = (a: View, b: View) =>
  a.width === b.width && a.drawnIn === b.drawnIn;

/**
 * The theme a view set to `own` is drawn in, as the preview draws it (ADR 0011): its own, or the
 * design system's default when it has no such theme; its canvas's where the view names none, else
 * the default.
 */
export const drawnThemeOf = (
  designSystem: DesignSystem | null,
  layout: Pick<CanvasLayout, "defaults"> | undefined,
  own: string | undefined
): string =>
  frameThemeOf(
    own === undefined ? undefined : { theme: own },
    null,
    layout?.defaults?.theme,
    designSystem ? themesOf(designSystem) : undefined
  ) ?? defaultTheme(designSystem);

/**
 * The views a page is drawn and checked at: its frame and each of its views, in its own theme, or
 * those of the width and the theme asked, one for each width and theme. One that names no theme is
 * in its canvas's, else the design system's default. A width no view has is taken at the frame's
 * height.
 */
export const viewsOf = (
  layout: Pick<CanvasLayout, "defaults" | "frames"> | undefined,
  page: string,
  designSystem: DesignSystem | null,
  { theme, width }: { readonly theme?: string; readonly width?: number } = {}
): View[] => {
  const saved = layout?.frames[page];
  const { frame, theme: own } = pictureFrameOf(saved);
  const viewIn = (
    named: string | undefined,
    size: { readonly height: number; readonly width: number }
  ): View => ({
    drawnIn: drawnThemeOf(designSystem, layout, named),
    height: size.height,
    theme: named,
    width: size.width,
  });
  const all = [
    viewIn(own, frame),
    ...(saved?.views ?? []).map((v) => viewIn(v.theme ?? own, v)),
  ];
  const kept = all.filter(
    (v, i) =>
      (width === undefined || v.width === width) &&
      all.findIndex((w) => sameDrawing(w, v)) === i
  );
  const atWidth =
    kept.length > 0
      ? kept
      : [viewIn(own, { height: frame.height, width: width ?? frame.width })];
  const themed = atWidth.map((v) =>
    theme === undefined ? v : viewIn(theme, v)
  );
  return themed.filter(
    (v, i) => themed.findIndex((w) => sameDrawing(w, v)) === i
  );
};
