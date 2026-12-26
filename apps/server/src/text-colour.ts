/**
 * Whether a page's picture changed with the colour of a text that names none (ADR 0011). It is
 * the text colour of the theme the page is drawn in; version 1.0.0 drew it in the one the design
 * system's default gives, or in the default look's light one where the design system has none. A
 * page's PNG is drawn again for it only where the page draws something in it.
 *
 * Pure.
 */
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type { VectorNode } from "@ultrapaint/contracts/document";
import { defaultTheme } from "@ultrapaint/contracts/themes";
import {
  givesRole,
  LIGHT_TEXT,
  roleIn,
} from "@ultrapaint/design-document/paper";
import { drawVector } from "@ultrapaint/design-document/vector-draw";
import {
  type PagePicture,
  type PictureLayer,
  walkDrawn,
} from "./drawn-layers.ts";

const ROLE = "color-foreground";
const CURRENT_COLOUR = /\bcurrentcolor\b/i;
/** A `color` that is the one around it. */
const AROUND = /^\s*(?:currentcolor|inherit|unset)\s*$/i;
/**
 * The system components with something in the colour of the text around them: every other's looks
 * give each of its words, marks and lines a colour. They are those of the versions that drew it
 * otherwise, so a component made since does not join them.
 */
const IN_TEXT_COLOUR: ReadonlySet<string> = new Set([
  "Carousel",
  "Checkbox",
  "FileInput",
  "ImageCropper",
  "NavigationMenu",
  "Spinner",
  "Switch",
]);

/** Whether a vector paints a path in the colour around it: with no fill, or by name. */
const paintsInIt = (vector: VectorNode): boolean =>
  drawVector(vector).paths.some(
    ({ fill, stroke }) =>
      fill === undefined ||
      CURRENT_COLOUR.test(fill) ||
      (stroke !== undefined && CURRENT_COLOUR.test(stroke))
  );

/** Whether a layer sets a colour of its own, for itself and for what is in it. */
const setsColour = ({ style }: PictureLayer): boolean =>
  "color" in style && !AROUND.test(String(style.color));

/** Whether a layer that sets no colour draws something in the one around it. */
const inTextColour = ({ drawn, style }: PictureLayer): boolean =>
  drawn.type === "text" ||
  (drawn.type === "vector" && paintsInIt(drawn)) ||
  (drawn.type === "instance" &&
    drawn.from === SYSTEM_FROM &&
    IN_TEXT_COLOUR.has(drawn.component)) ||
  Object.values(style).some(
    (value) => typeof value === "string" && CURRENT_COLOUR.test(value)
  );

/** Whether anything of the page is in the colour of a text that names none. */
const drawsTextColour = (page: PagePicture): boolean => {
  let draws = false;
  walkDrawn(page, (layer) => {
    if (draws || layer.drawn.hidden || setsColour(layer)) {
      return false;
    }
    draws = inTextColour(layer);
    return !draws;
  });
  return draws;
};

/** Whether a page in `theme` is drawn in other colours than before a text took its theme's. */
export const textColourMoved = (page: PagePicture, theme: string): boolean => {
  const { designSystem } = page;
  // The default look's was its light one whatever the theme, being computed on the frame's root.
  const before = givesRole(designSystem, ROLE)
    ? roleIn(designSystem, ROLE, defaultTheme(designSystem))
    : LIGHT_TEXT;
  return before !== roleIn(designSystem, ROLE, theme) && drawsTextColour(page);
};
