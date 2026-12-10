/**
 * The changes the Colour foundation's panel makes to a colour system (ADR 0013), each the next
 * system to make the colours from: a family's colour, name or usage changed, a status or an accent
 * added or taken out, the method switched with what it needs filled in. Pure.
 */
import type {
  ColorFamily,
  ColorFamilyKind,
  ColorMethod,
  ColorSystem,
} from "@ultrapaint/contracts/color-system";
import { DEFAULT_CONTRAST } from "@ultrapaint/design-document/color-background";

/** A status's name and hue, in the order they are offered. */
const STATUSES = [
  ["danger", 25],
  ["warning", 80],
  ["success", 150],
  ["info", 250],
  ["discovery", 305],
  ["progress", 190],
  ["highlight", 350],
] as const;

/** An accent's name and hue, around the wheel. */
const ACCENTS = [
  ["blue", 250],
  ["teal", 180],
  ["green", 145],
  ["lime", 120],
  ["yellow", 95],
  ["orange", 55],
  ["red", 25],
  ["magenta", 345],
  ["purple", 305],
] as const;

/** The page's colour a system starts from when it switches to the background method. */
const LIGHT_PAGE = "#ffffff";

/** The family with `change` made; an optional field changed to undefined is taken off. */
const changedFamily = (
  family: ColorFamily,
  change: Partial<ColorFamily>
): ColorFamily => {
  const { chroma, darkColor, usage, ...rest } = { ...family, ...change };
  return {
    ...rest,
    ...(chroma === undefined ? {} : { chroma }),
    ...(darkColor === undefined ? {} : { darkColor }),
    ...(usage === undefined ? {} : { usage }),
  };
};

/** The system with one family changed; an optional field changed to undefined is taken off. */
export const withFamily = (
  system: ColorSystem,
  name: string,
  change: Partial<ColorFamily>
): ColorSystem => ({
  ...system,
  families: system.families.map((f) =>
    f.name === name ? changedFamily(f, change) : f
  ),
});

/** The system without a family. The neutral and the primary stay: every role reads them. */
export const withoutFamily = (
  system: ColorSystem,
  name: string
): ColorSystem => ({
  ...system,
  families: system.families.filter(
    (f) => f.name !== name || f.kind === "neutral" || f.kind === "primary"
  ),
});

/**
 * The system with a status or an accent added after the last of its kind: the first name of
 * the usual ones not taken, at its hue, else `status-2`, `accent-3` and on, in a middle grey.
 */
export const withNewFamily = (
  system: ColorSystem,
  kind: Extract<ColorFamilyKind, "status" | "accent">
): ColorSystem => {
  const taken = new Set(system.families.map((f) => f.name));
  const usual = kind === "status" ? STATUSES : ACCENTS;
  const free = usual.find(([name]) => !taken.has(name));
  let n = 2;
  while (taken.has(`${kind}-${n}`)) {
    n += 1;
  }
  const family: ColorFamily = free
    ? {
        color:
          kind === "status"
            ? `oklch(65% 0.2 ${free[1]})`
            : `oklch(80% 0.1 ${free[1]})`,
        kind,
        name: free[0],
      }
    : { color: "oklch(65% 0 0)", kind, name: `${kind}-${n}` };
  const last = system.families.findLastIndex(
    (f) => f.kind === kind || (kind === "status" && f.kind === "primary")
  );
  const at = last === -1 ? system.families.length : last + 1;
  return {
    ...system,
    families: [
      ...system.families.slice(0, at),
      family,
      ...system.families.slice(at),
    ],
  };
};

/**
 * The system made by another method: from a background, a white page and the usual contrast
 * when it has none yet; from seeds, the mixed scale and every hue as colourful as it can be.
 */
export const withMethod = (
  system: ColorSystem,
  method: ColorMethod
): ColorSystem => {
  if (method === system.method) {
    return system;
  }
  if (method === "background") {
    return {
      ...system,
      background: system.background ?? LIGHT_PAGE,
      contrast: system.contrast ?? DEFAULT_CONTRAST,
      method,
    };
  }
  return {
    ...system,
    chroma: system.chroma ?? "max",
    method,
    scale: system.scale ?? "mixed",
  };
};
