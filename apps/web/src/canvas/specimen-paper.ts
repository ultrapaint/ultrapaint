/**
 * The paper a component's picture lies on in the panels, whatever the editor's own theme: the
 * picture is drawn in one of the design's themes with nothing behind it, so a dark one, whose
 * text is light, lies on dark paper.
 */
import { isDarkTheme } from "@ultrapaint/contracts/themes";

/** The class of the paper for a picture drawn in `theme`. */
export const paperFor = (theme: string): string =>
  isDarkTheme(theme) ? "bg-specimen-dark" : "bg-specimen";
