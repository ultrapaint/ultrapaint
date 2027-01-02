/**
 * The design system's tokens as the options of the inspector's fields: colours with a swatch,
 * sizes with the value they resolve to, spacing as the steps of its scale in pixels, and the
 * blurs it offers, Tailwind's where it lists none.
 */
import {
  blursOf,
  type DesignSystem,
  type Token,
} from "@ultrapaint/contracts/design-system";
import { defaultTheme, valueInTheme } from "@ultrapaint/contracts/themes";
import {
  SPACING_STEPS,
  shortName,
  spacingBasePx,
  spacingStepName,
  tokensOfKind,
} from "@ultrapaint/contracts/token-table";
import type { TokenKind } from "@ultrapaint/contracts/tokens";
import { isRamp, RAMP_STEPS, shadeOf } from "@ultrapaint/design-document/ramp";
import { tokenRef } from "@ultrapaint/design-document/tokens";
import type { StyleOption } from "../components/style-combobox.tsx";
import { useDesignSystem } from "../state/design-system.ts";

export const Swatch = ({ color }: { color: string | undefined }) => (
  <span
    className="size-3 shrink-0 rounded-sm border border-foreground/15"
    style={{ background: color }}
  />
);

/** A token's option, with what it comes to after its name: a size, a weight, a font. */
const tokenOption = (token: Token): StyleOption => ({
  description: token.value,
  label: shortName(token.name),
  value: tokenRef(token.name),
});

/** One whose value says nothing to a reader, a shadow's or a colour's: searched, not shown. */
const namedOption = (token: Token): StyleOption => ({
  keywords: token.value,
  label: shortName(token.name),
  value: tokenRef(token.name),
});

/** The kinds of token a style field of a node picks from. */
export const FIELD_TOKEN_KINDS = [
  "blur",
  "borderWidth",
  "color",
  "container",
  "font",
  "fontSize",
  "fontWeight",
  "leading",
  "radius",
  "shadow",
  "spacing",
  "tracking",
] as const satisfies readonly TokenKind[];
export type FieldTokenKind = (typeof FIELD_TOKEN_KINDS)[number];

/**
 * The colour tokens as options in their groups, each with the colour its swatch shows. A group
 * is a palette when it is a ramp (`isRamp`) whose shades each have a step of their own, so that
 * each has its place in the row (ADR 0024): each of its options says its place.
 */
export const colorGroups = (ds: DesignSystem | null) =>
  (ds?.colors ?? []).map((group) => {
    const steps = group.tokens.map((t) => shadeOf(t.name)?.step);
    const palette = isRamp(group) && new Set(steps).size === steps.length;
    return {
      name: group.name,
      options: group.tokens.map((t, i) => {
        const step = steps[i];
        return {
          ...namedOption(t),
          swatch: t.value,
          ...(palette &&
            step !== undefined && {
              shade: { color: t.value, palette: group.name, step },
            }),
        };
      }),
    };
  });

/** A palette as a colour field lays it out: its shades at their places, null at an empty step. */
export interface PaletteRow {
  readonly name: string;
  readonly shades: readonly (StyleOption | null)[];
}

/**
 * A colour field's options as it draws them while nothing is typed (ADR 0024): the palettes, one
 * row each in the order they come, and the list of every other option, in its order. A palette at
 * the ramp's steps has a place at each of the eleven, the same across the palettes, empty where it
 * has no shade; one at steps of its own (`chart-1` to `chart-5`) is its shades in step order.
 */
export const splitPalettes = (
  options: readonly StyleOption[]
): {
  readonly list: readonly StyleOption[];
  readonly palettes: readonly PaletteRow[];
} => {
  const list = options.filter((o) => !o.shade);
  const byPalette = new Map<string, StyleOption[]>();
  for (const option of options) {
    if (option.shade) {
      const row = byPalette.get(option.shade.palette) ?? [];
      byPalette.set(option.shade.palette, [...row, option]);
    }
  }
  const atStep = (shades: readonly StyleOption[], step: number) =>
    shades.find((o) => o.shade?.step === step) ?? null;
  const palettes = [...byPalette].map(([name, shades]) => ({
    name,
    shades: shades.every((o) => RAMP_STEPS.some((s) => s === o.shade?.step))
      ? RAMP_STEPS.map((step) => atStep(shades, step))
      : [...shades].sort((a, b) => (a.shade?.step ?? 0) - (b.shade?.step ?? 0)),
  }));
  return { list, palettes };
};

/** What the fields of a text's type offer while the design system has no token of the kind. */
const USUAL: Partial<Record<FieldTokenKind, readonly StyleOption[]>> = {
  fontSize: [12, 14, 16, 18, 20, 24, 30, 36, 48, 64].map((px) => ({
    label: String(px),
    usual: true,
    value: String(px),
  })),
  fontWeight: [
    ["Regular", 400],
    ["Medium", 500],
    ["Semibold", 600],
    ["Bold", 700],
  ].map(([label, weight]) => ({
    description: String(weight),
    label: String(label),
    usual: true,
    value: String(weight),
  })),
  leading: ["1", "1.2", "1.35", "1.5", "1.65"].map((value) => ({
    label: value,
    usual: true,
    value,
  })),
  tracking: ["-0.04em", "-0.02em", "0em", "0.02em", "0.05em"].map((value) => ({
    label: value,
    usual: true,
    value,
  })),
};

/** What a value of a kind is usually called: a weight of 600 is Semibold. */
export const usualName = (kind: FieldTokenKind, value: string) =>
  USUAL[kind]?.find((option) => option.value === value)?.label ?? value;

const QUOTES = /["']/g;
const LENGTH = /^(-?[\d.]+)(px|rem|em|%)?$/;

/** A token's length in pixels, to be put in order by; null for one that is no plain length. */
const lengthOf = (token: Token) => {
  const length: RegExpExecArray | null = LENGTH.exec(token.value.trim());
  return length
    ? Number(length[1]) * (length[2] === "rem" || length[2] === "em" ? 16 : 1)
    : null;
};

/** Tokens from the smallest, where each is a plain length; in the system's own order otherwise. */
const bySize = (tokens: readonly Token[]) => {
  const sized = tokens.map((token) => ({ length: lengthOf(token), token }));
  return sized.some((t) => t.length === null)
    ? tokens
    : sized
        .toSorted((a, b) => (a.length ?? 0) - (b.length ?? 0))
        .map((t) => t.token);
};

/** A kind's options: its tokens by their short names, spacing first as the scale's named steps. */
export const tokenOptions = (
  ds: DesignSystem | null,
  kind: FieldTokenKind
): StyleOption[] => {
  if (kind === "spacing") {
    const base = spacingBasePx(ds?.spacing.base);
    return [
      ...SPACING_STEPS.map((step) => ({
        keywords: spacingStepName(step),
        label: String(step * base),
        value: String(step * base),
      })),
      ...tokensOfKind(ds, kind).map(tokenOption),
    ];
  }
  if (kind === "blur") {
    return blursOf(ds).map(tokenOption);
  }
  if (kind === "color") {
    // The list draws a line between two groups, and finds a colour by its group's name.
    return colorGroups(ds).flatMap((group) =>
      group.options.map(
        ({ swatch, ...option }): StyleOption => ({
          ...option,
          group: group.name,
          preview: <Swatch color={swatch} />,
        })
      )
    );
  }
  if (kind === "shadow") {
    return tokensOfKind(ds, kind).map(namedOption);
  }
  if (kind === "font") {
    return tokensOfKind(ds, kind).map((t) => ({
      ...tokenOption(t),
      description: t.value.split(",")[0]?.replaceAll(QUOTES, ""),
    }));
  }
  const tokens = bySize(tokensOfKind(ds, kind));
  return tokens.length > 0 ? tokens.map(tokenOption) : [...(USUAL[kind] ?? [])];
};

export const useTokenOptions = (kind: FieldTokenKind) =>
  tokenOptions(
    useDesignSystem((s) => s.designSystem),
    kind
  );

/**
 * The colour a value stands for, for its swatch: a token's value in the design's first theme,
 * the colour it ends at when it is another token (a role pointing at a step), or the CSS.
 */
export const useColorOf = (value: unknown): string | undefined => {
  const ds = useDesignSystem((s) => s.designSystem);
  if (typeof value !== "string") {
    return undefined;
  }
  if (!value.startsWith("$")) {
    return value;
  }
  const name = value.slice(1);
  if (!(ds && tokensOfKind(ds, "color").some((t) => t.name === name))) {
    return undefined;
  }
  return valueInTheme(ds, name, defaultTheme(ds), { follow: true });
};
