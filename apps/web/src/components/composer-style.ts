/**
 * The chat composer's look, shared with the start screen's prompt (ADR 0007): a quiet surface
 * that rings when its text has focus, and the text inside it.
 */

/**
 * The box around the prompt and its pickers: edged at rest, unlike a small field, since its
 * fill is barely a step off the panel it sits on and a placeholder alone is all it holds; the
 * edge is that of a tray under it or a queue over it, so the two read as one.
 */
export const composerBox =
  "flex flex-col rounded-lg border border-border bg-muted transition-colors duration-100 hover:border-input-hover has-[:is(textarea,[role=textbox]):focus-visible]:border-ring has-[:is(textarea,[role=textbox]):focus-visible]:ring-1 has-[:is(textarea,[role=textbox]):focus-visible]:ring-ring";

/** The composer's text: the prompt, or an answer of one's own. */
export const composerText =
  "field-sizing-content max-h-60 min-h-16 w-full resize-none bg-transparent px-3 pt-2.5 pb-1 font-body outline-none placeholder:text-faint-foreground";

/** A control in the tray under a prompt that starts a chat, filled as a field: its muted name, then its value and a chevron. */
export const trayTrigger =
  "h-control-sm min-w-0 shrink gap-1.5 border border-transparent bg-muted px-1.5 font-body-small text-muted-foreground hover:border-input-hover hover:bg-muted has-data-[icon=inline-end]:pr-1";

/** A menu's or a select's trigger in the composer's own row: its value and a chevron, no field around it. */
export const quietTrigger =
  "min-w-0 shrink gap-1 px-1.5 @max-[14rem]:px-1 text-muted-foreground has-data-[icon=inline-end]:pr-1";
