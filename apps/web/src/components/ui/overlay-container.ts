/**
 * Where a popup is rendered: the page's body, not beside its trigger as ui-sdk does on its own. A
 * popup beside its trigger takes what the trigger's ancestors say of their text and children (a
 * truncated name, a row's spacing), and the native listeners of the canvas hear the presses in it.
 * The browser's top layer draws it above everything wherever it is.
 */
export const overlayContainer = (): HTMLElement | undefined =>
  typeof document === "undefined" ? undefined : document.body;

/** The least room, in pixels, between a popup and the window's edges. */
export const WINDOW_EDGE = 5;
