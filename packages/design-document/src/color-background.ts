/**
 * The colour system's palettes from a background (ADR 0013): three choices, the page's colour,
 * the primary and a contrast, make every family's twelve steps in the theme the background is
 * (light when dark text reads better on it) and in its twin, the other theme made from the same
 * hue. The neutral steps move away from the background towards the text, further apart the
 * higher the contrast but never so far that the strongest text stops reading on them; the text
 * steps are found by their contrast with the background and the surfaces (WCAG 2), so they read
 * whatever the background is. A family's steps are its colour blended into the
 * background for its quiet fills, its colour as a fill an ink reads on, and its hue solved for
 * text. The steps play the same roles as a seed's palette's, so one table names the roles of
 * both methods. Pure.
 */
import type { ColorFamily } from "@ultrapaint/contracts/color-system";
import { contrastRatio } from "@ultrapaint/contracts/token-value";
import {
  cssOf,
  maxChroma,
  type Oklch,
  oklchOf,
  type Palette,
  type PaletteRun,
  type PaletteStep,
  type Theme,
} from "./color-palettes.ts";

/** The contrast when none is chosen, and its range. */
export const DEFAULT_CONTRAST = 30;
const CONTRAST_RANGE = { max: 100, min: 15 } as const;

const WHITE: Oklch = { c: 0, h: 0, l: 1 };
const BLACK: Oklch = { c: 0, h: 0, l: 0 };

const ratio = (a: Oklch, b: Oklch) => contrastRatio(cssOf(a), cssOf(b)) ?? 1;

/** The theme a background is: light when black text reads better on it than white. */
export const themeOf = (background: Oklch): Theme =>
  ratio(background, BLACK) >= ratio(background, WHITE) ? "light" : "dark";

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** A colour at another lightness, its chroma no more than sRGB draws there. */
const atLightness = (color: Oklch, l: number): Oklch => {
  const lightness = clamp01(l);
  return {
    c: Math.min(color.c, maxChroma(lightness, color.h, "srgb")),
    h: color.h,
    l: lightness,
  };
};

/** A colour as colourful as Display P3 draws it at most: one inside keeps its chroma. */
const inP3 = (color: Oklch): Oklch => ({
  ...color,
  c: Math.min(color.c, maxChroma(color.l, color.h, "display-p3")),
});

/**
 * Whether the strongest text, black or white, reads on a background at the body contrast. A page
 * in the middle, where neither does, holds no palette whose text reads on every surface.
 */
export const holdsText = (background: string): boolean => {
  const page = oklchOf(background);
  return page
    ? Math.max(ratio(BLACK, page), ratio(WHITE, page)) >= BODY_CONTRAST
    : false;
};

const SEARCH_STEPS = 20;

/**
 * The colour of `anchor`'s hue nearest `from` in lightness that reads at `target` or more on
 * every one of `on`, going towards black on a light theme and white on a dark one; contrast only
 * rises that way, so halving finds it. The far end when nothing nearer reads.
 */
const solve = (
  anchor: Oklch,
  from: number,
  on: readonly Oklch[],
  target: number,
  theme: Theme
): Oklch => {
  const end = theme === "light" ? 0 : 1;
  const reads = (l: number) =>
    on.every((surface) => ratio(atLightness(anchor, l), surface) >= target);
  if (!reads(end)) {
    return atLightness(anchor, end);
  }
  let failing = from;
  let passing = end;
  for (let i = 0; i < SEARCH_STEPS; i += 1) {
    const mid = (failing + passing) / 2;
    if (reads(mid)) {
      passing = mid;
    } else {
      failing = mid;
    }
  }
  return atLightness(anchor, passing);
};

/** Two colours blended in OKLab, `share` of the first, as colourful as sRGB draws it at most. */
const blend = (a: Oklch, b: Oklch, share: number): Oklch => {
  const lab = (color: Oklch) => {
    const rad = (color.h * Math.PI) / 180;
    return [color.l, color.c * Math.cos(rad), color.c * Math.sin(rad)] as const;
  };
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  const t = clamp01(share);
  const l = l1 * t + l2 * (1 - t);
  const x = a1 * t + a2 * (1 - t);
  const y = b1 * t + b2 * (1 - t);
  const c = Math.hypot(x, y);
  return atLightness(
    {
      c,
      h: c < 1e-4 ? 0 : ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
      l,
    },
    l
  );
};

/**
 * How far each quiet neutral step stands from the background, in OKLCH lightness at contrast
 * 30, towards the text; the raised surface (50) is lighter in both themes. On a dark theme that
 * is the text's way too, so the quiet steps start past it: a field or a hovered row on a card
 * stands as far from the card as it does on a light one.
 */
const NEUTRAL_STEPS = {
  100: 0.025,
  200: 0.045,
  300: 0.065,
  400: 0.1,
  500: 0.16,
} as const;
const RAISED = { dark: 0.03, light: 0.015 } as const;

/** The contrast each neutral text step reads at on the background, at contrast 15 and 100. */
const TEXT_CONTRAST = {
  600: [3, 3.85],
  700: [4.5, 4.5],
  900: [4.5, 6.6],
  1000: [9, 19.2],
} as const;

/** How much of a family's colour each of its quiet steps takes, blended into the background. */
const FAMILY_SHARES: Readonly<Record<Theme, readonly number[]>> = {
  dark: [0.03, 0.06, 0.1, 0.15, 0.22, 0.32, 0.46, 0.66],
  light: [0.02, 0.04, 0.07, 0.12, 0.2, 0.3, 0.44, 0.64],
};
const QUIET_STEPS = [0, 50, 100, 200, 300, 400, 500, 600] as const;

/** How far a fill's hover stands from it, in lightness at contrast 30. */
const HOVER_STEP = 0.05;

/** What an ink on a fill reads at, at least. */
const INK_CONTRAST = 4.5;
/** What a family's text reads at on the background and its quiet fill, and its strong text. */
const FAMILY_TEXT = { 900: 4.5, 1000: 7 } as const;

const spreadOf = (contrast: number) => {
  const c = Math.min(
    CONTRAST_RANGE.max,
    Math.max(CONTRAST_RANGE.min, contrast)
  );
  return {
    /** Where the contrast sits in its range, 0 to 1. */
    at: (c - CONTRAST_RANGE.min) / (CONTRAST_RANGE.max - CONTRAST_RANGE.min),
    /** The steps' factor, 1 at the default contrast. */
    factor: c / DEFAULT_CONTRAST,
  };
};

/** What body text reads at, at least, on every surface it sits on. */
const BODY_CONTRAST = 7;

/**
 * A surface no further from the background than the strongest text, black on a light theme and
 * white on a dark one, still reads on at the body contrast.
 */
const readableSurface = (
  surface: Oklch,
  background: Oklch,
  theme: Theme
): Oklch => {
  const strongest = theme === "light" ? BLACK : WHITE;
  const reads = (l: number) =>
    ratio(strongest, atLightness(surface, l)) >= BODY_CONTRAST;
  if (reads(surface.l) || !reads(background.l)) {
    return surface;
  }
  let passing = background.l;
  let failing = surface.l;
  for (let i = 0; i < SEARCH_STEPS; i += 1) {
    const mid = (passing + failing) / 2;
    if (reads(mid)) {
      passing = mid;
    } else {
      failing = mid;
    }
  }
  return atLightness(surface, passing);
};

const neutralRun = (
  background: Oklch,
  theme: Theme,
  contrast: number
): PaletteRun => {
  const { at, factor } = spreadOf(contrast);
  const toward = theme === "light" ? -1 : 1;
  const surface = (l: number) =>
    readableSurface(atLightness(background, l), background, theme);
  const past = theme === "dark" ? RAISED.dark : 0;
  const away = (dl: number) =>
    surface(background.l + toward * (dl + past) * factor);
  const raised = surface(background.l + RAISED[theme] * factor);
  // Text reads on every surface it sits on, from the page to the hovered row (300).
  const surfaces = [background, raised, away(NEUTRAL_STEPS[300])];
  const text = (step: keyof typeof TEXT_CONTRAST) => {
    const [low, high] = TEXT_CONTRAST[step];
    return solve(
      background,
      background.l,
      surfaces,
      low + (high - low) * at,
      theme
    );
  };
  const solid = text(700);
  return {
    0: background,
    50: raised,
    100: away(NEUTRAL_STEPS[100]),
    200: away(NEUTRAL_STEPS[200]),
    300: away(NEUTRAL_STEPS[300]),
    400: away(NEUTRAL_STEPS[400]),
    500: away(NEUTRAL_STEPS[500]),
    600: text(600),
    700: solid,
    800: atLightness(solid, solid.l + toward * HOVER_STEP * factor),
    900: text(900),
    1000: text(1000),
  };
};

/** The dark ink when there is no neutral family to take the darkest text from. */
const DARK_INK: Oklch = { c: 0, h: 0, l: 0.18 };

/** White or the dark ink, whichever reads better on `fill`. */
const inkOn = (fill: Oklch, dark: Oklch): Oklch =>
  ratio(WHITE, fill) >= ratio(dark, fill) ? WHITE : dark;

/**
 * The family's colour as a fill, moved only as far as its ink needs to read on it. The dark ink
 * is the light theme's darkest text, the one the tokens put on light fills in both themes.
 */
const fillOf = (anchor: Oklch, dark: Oklch): Oklch => {
  const ink = inkOn(anchor, dark);
  if (ratio(ink, anchor) >= INK_CONTRAST) {
    return anchor;
  }
  // Away from the ink: a white ink wants a darker fill, a dark ink a lighter one.
  return solve(
    anchor,
    anchor.l,
    [ink],
    INK_CONTRAST,
    ink.l > 0.5 ? "light" : "dark"
  );
};

/**
 * A fill's hover: `dl` further in lightness, the theme's way, unless its ink would then read
 * under the ink contrast; then as far the other way, away from the ink.
 */
const hoverOf = (fill: Oklch, ink: Oklch, dl: number): Oklch => {
  const hover = atLightness(fill, fill.l + dl);
  return ratio(ink, hover) >= INK_CONTRAST
    ? hover
    : atLightness(fill, fill.l - dl);
};

const familyRun = (
  anchor: Oklch,
  background: Oklch,
  theme: Theme,
  contrast: number,
  ink: Oklch
): PaletteRun => {
  const { factor } = spreadOf(contrast);
  const toward = theme === "light" ? -1 : 1;
  const shares = FAMILY_SHARES[theme];
  const quiet = Object.fromEntries(
    QUIET_STEPS.map((step, i) => [
      step,
      blend(anchor, background, shares[i] ?? 0),
    ])
  ) as Record<(typeof QUIET_STEPS)[number], Oklch>;
  const fill = fillOf(anchor, ink);
  return {
    ...quiet,
    700: fill,
    800: hoverOf(fill, inkOn(fill, ink), toward * HOVER_STEP * factor),
    900: solve(
      anchor,
      background.l,
      [background, quiet[200]],
      FAMILY_TEXT[900],
      theme
    ),
    1000: solve(
      anchor,
      background.l,
      [background, quiet[200]],
      FAMILY_TEXT[1000],
      theme
    ),
  } satisfies Record<PaletteStep, Oklch>;
};

/**
 * The background of the theme a background is not: as dark as a light one is light, or the
 * other way, its hue and its tint kept.
 */
export const twinOf = (background: Oklch): Oklch =>
  atLightness(
    background,
    themeOf(background) === "light"
      ? 0.17 + (1 - background.l) * 0.5
      : 0.985 - background.l * 0.08
  );

/**
 * Every family's palette, light and dark, by its name, from the background, the families'
 * colours and the contrast; the neutral family's colour is the background's. Null when the
 * background is not a colour this reads.
 */
export const backgroundPalettes = (
  families: readonly ColorFamily[],
  background: string,
  contrast = DEFAULT_CONTRAST
): ReadonlyMap<string, Palette> | null => {
  const read = oklchOf(background);
  if (!read) {
    return null;
  }
  const page = inP3(read);
  const own = themeOf(page);
  const backgrounds: Record<Theme, Oklch> =
    own === "light"
      ? { dark: twinOf(page), light: page }
      : { dark: page, light: twinOf(page) };
  const neutral: Palette = {
    dark: neutralRun(backgrounds.dark, "dark", contrast),
    light: neutralRun(backgrounds.light, "light", contrast),
  };
  const hasNeutral = families.some((f) => f.kind === "neutral");
  const ink = hasNeutral ? neutral.light[1000] : DARK_INK;
  const palettes = new Map<string, Palette>();
  for (const family of families) {
    if (family.kind === "neutral") {
      palettes.set(family.name, neutral);
      continue;
    }
    const given = oklchOf(family.color);
    if (!given) {
      continue;
    }
    const light = inP3(given);
    const givenDark = family.darkColor && oklchOf(family.darkColor);
    const dark = givenDark ? inP3(givenDark) : light;
    palettes.set(family.name, {
      dark: familyRun(dark, backgrounds.dark, "dark", contrast, ink),
      light: familyRun(light, backgrounds.light, "light", contrast, ink),
    });
  }
  return palettes;
};
