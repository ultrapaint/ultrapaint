/**
 * The colour system's palettes from seeds (ADR 0013): each family's colour stepped into twelve
 * steps, 0 to 1000, for the light theme and the dark. Only the seed's hue and lightness are
 * kept: its chroma is a share of the most the Display P3 gamut draws at that lightness and hue,
 * so every family is as colourful as its hue allows, or (`even`) as the least of them. Each step
 * is the seed mixed with white or black in OKLCH by the scale's share, the light steps'
 * lightness held to a grey's so every hue's backgrounds and borders sit at one lightness, and
 * their chroma eased. `even` steps are placed instead at equal steps of perceived lightness,
 * L* 95 to 5. Pure.
 */

import type {
  ColorChroma,
  ColorFamily,
  ColorScale,
} from "@ultrapaint/contracts/color-system";
import {
  type Color,
  formatNumber,
  inDisplayP3Gamut,
  inSrgbGamut,
  parseColor,
  relativeLuminance,
  toOklch,
} from "@ultrapaint/contracts/token-value";

/** A palette's steps: 0 and 50 the page's backgrounds, 700 the seed itself. */
export const PALETTE_STEPS = [
  0, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000,
] as const;
export type PaletteStep = (typeof PALETTE_STEPS)[number];

export type Theme = "light" | "dark";

/** A colour in OKLCH: lightness 0 to 1, chroma, hue in degrees. */
export interface Oklch {
  readonly c: number;
  readonly h: number;
  readonly l: number;
}

/** One theme's colours of a palette, by step. */
export type PaletteRun = Readonly<Record<PaletteStep, Oklch>>;

export interface Palette {
  readonly dark: PaletteRun;
  readonly light: PaletteRun;
}

const colorOf = ({ c, h, l }: Oklch): Color => ({
  alpha: 1,
  channels: [l, c, h],
  kind: "color",
  space: "oklch",
});

/** A colour's CSS: `oklch(62.4% 0.183 254.1)`. */
export const cssOf = ({ c, h, l }: Oklch): string =>
  c < 0.0005
    ? `oklch(${formatNumber(l * 100, 1)}% 0 0)`
    : `oklch(${formatNumber(l * 100, 1)}% ${formatNumber(c, 3)} ${formatNumber(h, 1)})`;

/** A CSS colour in OKLCH, or null when it is no colour this reads. */
export const oklchOf = (css: string): Oklch | null => {
  const color = parseColor(css);
  if (!color) {
    return null;
  }
  const [l, c, h] = toOklch(color);
  return { c, h, l };
};

/** WCAG 2's relative luminance of a colour, 0 to 1. */
export const luminanceOf = (color: Oklch): number =>
  relativeLuminance(colorOf(color));

export type Gamut = "srgb" | "display-p3";

const inGamut = (color: Oklch, gamut: Gamut) =>
  gamut === "srgb"
    ? inSrgbGamut(colorOf(color))
    : inDisplayP3Gamut(colorOf(color));

const SCAN_STEP = 0.005;
const SEARCH_STEPS = 24;

/**
 * The most chroma a lightness and hue take in a gamut. A gamut's edge can fold back on itself
 * near its brightest yellows, so the chroma is scanned up from grey to the first colour out of
 * it, and the edge found between the two by halving.
 */
export const maxChroma = (l: number, h: number, gamut: Gamut): number => {
  if (l <= 0 || l >= 1) {
    return 0;
  }
  let inside = 0;
  let outside = -1;
  for (let c = SCAN_STEP; c <= 0.5; c += SCAN_STEP) {
    if (!inGamut({ c, h, l }, gamut)) {
      outside = c;
      break;
    }
    inside = c;
  }
  if (outside < 0) {
    return inside;
  }
  for (let i = 0; i < SEARCH_STEPS; i += 1) {
    const mid = (inside + outside) / 2;
    if (inGamut({ c: mid, h, l }, gamut)) {
      inside = mid;
    } else {
      outside = mid;
    }
  }
  return inside;
};

interface StepMix {
  /** How much of the seed is in the step, 0 to 100; 100 is the seed itself. */
  readonly percent: number;
  readonly with: "white" | "black";
}

const white = (percent: number): StepMix => ({ percent, with: "white" });
const black = (percent: number): StepMix => ({ percent, with: "black" });

/**
 * The `mixed` scale, light and dark: what each step is for decides its mix. 0 and 50 are
 * the page's backgrounds, 100 to 300 surfaces, 400 to 600 borders, 700 the seed, 800 its
 * hover, 900 quiet text and 1000 text. A dark theme's backgrounds are the seed mixed into black.
 */
export const MIXED_STEPS: Readonly<
  Record<Theme, Readonly<Record<PaletteStep, StepMix>>>
> = {
  dark: {
    0: black(26),
    50: black(33),
    100: black(39),
    200: black(46),
    300: black(60),
    400: black(56),
    500: black(62),
    600: black(76),
    700: white(100),
    800: black(88),
    900: white(75),
    1000: white(8),
  },
  light: {
    0: white(6),
    50: white(0),
    100: white(2),
    200: white(6),
    300: white(8),
    400: white(14),
    500: white(24),
    600: white(50),
    700: white(100),
    800: black(88),
    900: white(84),
    1000: black(32),
  },
};

/**
 * How much of its chroma each step keeps, 0 to 100: the surfaces under 300 keep little of it,
 * so a page tinted by a seed stays quiet.
 */
const CHROMA_KEPT: Readonly<Record<PaletteStep, number>> = {
  0: 100,
  50: 100,
  100: 60,
  200: 60,
  300: 70,
  400: 80,
  500: 90,
  600: 100,
  700: 100,
  800: 100,
  900: 100,
  1000: 100,
};

/**
 * The steps whose lightness is a grey's mixed the same way rather than the seed's: the
 * backgrounds, surfaces and borders, so a light seed and a dark one give the same page.
 */
const LOCKED: ReadonlySet<PaletteStep> = new Set([
  0, 50, 100, 200, 300, 400, 500,
]);

/** The grey whose lightness a locked step takes. */
const LOCK_GREY = 0.5;

const mix = (base: Oklch, { percent, with: partner }: StepMix): Oklch => {
  const t = Math.min(1, Math.max(0, percent / 100));
  const end = partner === "white" ? 1 : 0;
  return { c: base.c * t, h: base.h, l: base.l * t + end * (1 - t) };
};

/** CIE L*, 0 to 100, as WCAG's relative luminance. */
const luminanceOfLstar = (lstar: number): number => {
  const f = (lstar + 16) / 116;
  return lstar > 8 ? f ** 3 : lstar / (24_389 / 27);
};

/** The `even` table's lightness for steps 100 to 1000, in CIE L*, light's first. */
const EVEN_LSTAR = { darkest: 5, lightest: 95 } as const;

const evenLstarOf = (step: PaletteStep, theme: Theme): number | null => {
  if (step < 100) {
    return null;
  }
  const index = step / 100 - 1;
  const gap = (EVEN_LSTAR.lightest - EVEN_LSTAR.darkest) / 9;
  return theme === "light"
    ? EVEN_LSTAR.lightest - gap * index
    : EVEN_LSTAR.darkest + gap * index;
};

/**
 * The colour of a hue at a luminance, as much of sRGB's chroma at each lightness as `ratio`
 * says: found by halving the lightness, which only raises the luminance as it rises.
 */
const atLuminance = (h: number, target: number, ratio: number): Oklch => {
  const at = (l: number): Oklch => ({
    c: maxChroma(l, h, "srgb") * ratio,
    h,
    l,
  });
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < SEARCH_STEPS; i += 1) {
    const mid = (lo + hi) / 2;
    if (luminanceOf(at(mid)) < target) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return at((lo + hi) / 2);
};

const runOf = (base: Oklch, theme: Theme, scale: ColorScale): PaletteRun => {
  const baseMax = maxChroma(base.l, base.h, "display-p3");
  const ratio = baseMax > 0 ? Math.min(1, base.c / baseMax) : 0;
  const entries = PALETTE_STEPS.map((step): [PaletteStep, Oklch] => {
    const kept = CHROMA_KEPT[step] / 100;
    const lstar = scale === "even" ? evenLstarOf(step, theme) : null;
    if (lstar !== null) {
      // The share kept goes into the search: easing the chroma afterwards would move the
      // step off its lightness.
      return [step, atLuminance(base.h, luminanceOfLstar(lstar), ratio * kept)];
    }
    const table = MIXED_STEPS[theme][step];
    const mixed = mix(base, table);
    const l = LOCKED.has(step)
      ? mix({ c: 0, h: 0, l: LOCK_GREY }, table).l
      : mixed.l;
    // Every step is held inside the gamut at its own lightness: a mix towards white or black
    // can leave the seed's chroma where the screen draws less of it.
    const c = Math.min(mixed.c * kept, maxChroma(l, base.h, "display-p3"));
    return [step, { c, h: base.h, l }];
  });
  return Object.fromEntries(entries) as Record<PaletteStep, Oklch>;
};

const clamp100 = (n: number | undefined) =>
  Math.min(100, Math.max(0, n ?? 100)) / 100;

/** A family's seed in each theme, or null when its colour is not one this reads. */
const seedsOf = (family: ColorFamily) => {
  const light = oklchOf(family.color);
  if (!light) {
    return null;
  }
  const dark = (family.darkColor && oklchOf(family.darkColor)) || light;
  return { dark, light };
};

/**
 * Each family's palette, light and dark, by its name. A family whose colour does not read is
 * left out. With `even` chroma every palette's seed takes the least chroma any seed's
 * lightness and hue allow, then its family's share of it.
 */
export const seedPalettes = (
  families: readonly ColorFamily[],
  {
    chroma = "max",
    scale = "mixed",
  }: { chroma?: ColorChroma; scale?: ColorScale }
): ReadonlyMap<string, Palette> => {
  const seeded = families.flatMap((family) => {
    const seeds = seedsOf(family);
    return seeds ? [{ family, seeds }] : [];
  });
  const capOf = (seed: Oklch) => maxChroma(seed.l, seed.h, "display-p3");
  const common =
    chroma === "even"
      ? Math.min(
          ...seeded
            .filter(({ family }) => family.kind !== "neutral")
            .flatMap(({ seeds }) => [capOf(seeds.light), capOf(seeds.dark)])
        )
      : null;
  return new Map(
    seeded.map(({ family, seeds }) => {
      const share = clamp100(family.chroma);
      const baseOf = (seed: Oklch): Oklch => {
        const cap =
          common !== null && Number.isFinite(common) ? common : capOf(seed);
        return { c: cap * share, h: seed.h, l: seed.l };
      };
      return [
        family.name,
        {
          dark: runOf(baseOf(seeds.dark), "dark", scale),
          light: runOf(baseOf(seeds.light), "light", scale),
        },
      ];
    })
  );
};
