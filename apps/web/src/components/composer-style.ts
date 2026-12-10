/**
 * The chat composer's look, shared with the start screen's prompt (ADR 0007): a quiet surface
 * that rings when its text has focus, and the text inside it.
 */

/** The box around the prompt and its pickers. */
export const composerBox =
  "flex flex-col rounded-lg border border-transparent bg-muted transition-colors duration-100 hover:border-input has-[textarea:focus-visible]:border-ring has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-ring/25";

/** The composer's text: the prompt, or an answer of one's own. */
export const composerText =
  "field-sizing-content max-h-60 min-h-16 w-full resize-none bg-transparent px-3 pt-2.5 pb-1 font-body outline-none placeholder:text-muted-foreground";

/**
 * The name of a tray control whose value says what it is ("Ultrapaint", "Fresh"): left out where
 * the composer's tray is narrow, so the values keep their room. The control's label keeps it.
 */
export const trayName = "@max-[28rem]/tray:hidden";

/** A control in the tray under the composer: its muted name, then its value and a chevron. */
export const trayTrigger =
  "h-6 min-w-0 shrink gap-1.5 px-1.5 font-body-small text-muted-foreground has-data-[icon=inline-end]:pr-1";
