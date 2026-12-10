/**
 * A design system's colour system (ADR 0013): the few choices its colours are made from, kept
 * beside the tokens they make so the colours can be made again after a choice changes. A
 * **family** is one colour and what is made from it: the neutral greys, the primary, a status
 * (danger, warning, success and the like) or an accent for tags and charts. The **method**
 * says how the colours are made: from **seeds**, each family's colour stepped into a palette by a
 * scale, or from a **background**, every role worked out from the page's colour, the primary
 * and a contrast. The **layout** says what is written: the palettes' **steps** with roles that
 * point at them, or the **roles** alone. A **template** is where the choices start from.
 */
import { Schema } from "effect";

/** What a family is for, which decides the roles it gives. */
export const ColorFamilyKind = Schema.Literals([
  "neutral",
  "primary",
  "status",
  "accent",
]);
export type ColorFamilyKind = typeof ColorFamilyKind.Type;

export const ColorFamily = Schema.Struct({
  /** As much of the gamut's chroma at its lightness and hue as the palette takes, 0 to 100. */
  chroma: Schema.optional(Schema.Number),
  /** Any CSS colour: the family's seed, or its colour on the background. */
  color: Schema.String,
  /** The seed of the dark theme's palette, when it is not the same colour as the light's. */
  darkColor: Schema.optional(Schema.String),
  kind: ColorFamilyKind,
  /** Kebab case: `neutral`, `primary`, `danger`, `blue`. Its tokens are named with it. */
  name: Schema.String,
  /** When to use the family's colour and when not to, for the agents and the people using it. */
  usage: Schema.optional(Schema.String),
});
export type ColorFamily = typeof ColorFamily.Type;

export const COLOR_TEMPLATES = [
  "epicparty",
  "detailed",
  "three-inputs",
  "custom",
] as const;
export const ColorTemplate = Schema.Literals(COLOR_TEMPLATES);
export type ColorTemplate = typeof ColorTemplate.Type;

export const ColorMethod = Schema.Literals(["seeds", "background"]);
export type ColorMethod = typeof ColorMethod.Type;

export const ColorLayout = Schema.Literals(["steps", "roles"]);
export type ColorLayout = typeof ColorLayout.Type;

/**
 * The scale of the seeds' palettes: `mixed`, each step the seed mixed with white or black by a
 * share chosen for the role it plays; `even`, the steps equally far apart in perceived
 * lightness, so how far apart two steps are says how well they read on each other.
 */
export const ColorScale = Schema.Literals(["mixed", "even"]);
export type ColorScale = typeof ColorScale.Type;

/**
 * How colourful the seeds' palettes are: `max`, each as colourful as the screen draws its hue;
 * `even`, all as colourful as the least of them can be, so no hue shouts over the others.
 */
export const ColorChroma = Schema.Literals(["max", "even"]);
export type ColorChroma = typeof ColorChroma.Type;

export const ColorSystem = Schema.Struct({
  /** The page's colour, for the `background` method: light or dark decides the theme it is. */
  background: Schema.optional(Schema.String),
  chroma: Schema.optional(ColorChroma),
  /** How far the surfaces, edges and text stand from the background, 15 to 100; 30 by default. */
  contrast: Schema.optional(Schema.Number),
  families: Schema.Array(ColorFamily),
  layout: ColorLayout,
  method: ColorMethod,
  scale: Schema.optional(ColorScale),
  template: ColorTemplate,
});
export type ColorSystem = typeof ColorSystem.Type;
