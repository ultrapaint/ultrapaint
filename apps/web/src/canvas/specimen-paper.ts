/**
 * The paper a component's picture lies on in the panels, whatever the editor's own theme: the
 * picture is drawn in one of the design's themes with nothing behind it, so a dark one, whose
 * text is light, lies on dark paper.
 */
import { isDarkTheme } from "@ultrapaint/contracts/themes";
import { TEXT_COLOR } from "@ultrapaint/design-document/paper";

/** The class of the paper for a picture drawn in `theme`. */
export const paperFor = (theme: string): string =>
  isDarkTheme(theme) ? "bg-specimen-dark" : "bg-specimen";

/**
 * The colour of a component's text that has none, over that paper: the design's own, which has a
 * value in each theme, as on a component's board (ADR 0016).
 */
export const INK = TEXT_COLOR;
