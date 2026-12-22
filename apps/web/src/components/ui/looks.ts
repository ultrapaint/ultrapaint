/**
 * The looks more than one wrapper is drawn in: a box that holds a field's parts, a popup, a row of a
 * list. A wrapper adds what is its own.
 */

/** A control of several parts, disabled: it fades once, and the disabled parts in it not again. */
export const fadedClass =
  "data-disabled:opacity-50 data-disabled:**:data-disabled:opacity-100 data-disabled:**:disabled:opacity-100";

/** A focus ring that stands off what it is around, so it shows beside any fill and any colour. */
export const ringOffClass =
  "outline-none focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid focus-visible:outline-offset-2";

/** The same, on a button whose own ring sits on its edge: it takes that one's place. */
export const ringOffButtonClass = `${ringOffClass} focus-visible:border-transparent focus-visible:ring-0`;

/**
 * The box around a field's own parts, a grey fill with no edge at rest. The edge shows on hover, and
 * the ring while the text in it is focused: a button in the box has a ring of its own.
 */
export const fieldBoxClass = `${fadedClass} flex h-control w-full min-w-0 items-center rounded-md border border-transparent bg-muted font-field outline-none transition-colors hover:border-input-hover has-[:is(input,textarea,[role=spinbutton],[contenteditable]):focus-visible]:border-ring has-[:is(input,textarea,[role=spinbutton],[contenteditable]):focus-visible]:ring-1 has-[:is(input,textarea,[role=spinbutton],[contenteditable]):focus-visible]:ring-ring data-disabled:pointer-events-none has-aria-invalid:border-destructive has-aria-invalid:ring-2 has-aria-invalid:ring-destructive/20 dark:has-aria-invalid:ring-destructive/40`;

/** The text field in such a box: the box draws its fill, its edge and its ring. */
export const fieldBoxInputClass =
  "h-full w-full min-w-0 flex-1 bg-transparent px-2 font-field outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed";

/** An icon button at the end of a field's box. */
export const fieldBoxButtonClass =
  "inline-flex size-control-sm shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:pointer-events-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:pointer-events-none [&_svg]:shrink-0";

/** How a popup opens out of what opened it, and closes. */
const popupMotionClass =
  "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 origin-(--transform-origin) transition-none duration-150 ease-enter data-closed:animate-out data-open:animate-in";

/** A popup's surface, with its motion: what it holds gives the padding. */
export const popupClass = `${popupMotionClass} rounded-lg bg-popover text-popover-foreground shadow-overlay outline-none ring-1 ring-border`;

/** The point of a popup, at what it is about. ui-sdk places it along the edge, and this on it. */
export const popupArrowClass =
  "size-2 rotate-45 border-border bg-popover data-[side=bottom]:-top-1 data-[side=left]:-right-1 data-[side=right]:-left-1 data-[side=top]:-bottom-1 data-[side=bottom]:border-t data-[side=bottom]:border-l data-[side=left]:border-t data-[side=left]:border-r data-[side=right]:border-b data-[side=right]:border-l data-[side=top]:border-r data-[side=top]:border-b";

/** A popup that lists what is typed in the field it opens from: as wide as the field, and in the window. */
export const listPopupClass = `${popupClass} relative max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) overflow-hidden [--list-available-height:var(--available-height,100vh)]`;

/** The list in such a popup, which scrolls. The room there is does not inherit: the popup says it. */
export const popupListClass =
  "no-scrollbar max-h-[min(--spacing(63),calc(var(--list-available-height)---spacing(9)))] scroll-py-1 overflow-y-auto overscroll-contain p-1 not-has-[[role=option]:not([hidden])]:py-0";

/** A row of a list the keyboard and the pointer highlight. */
export const rowClass =
  "relative flex min-h-control w-full cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1 text-left font-field outline-hidden data-disabled:pointer-events-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:pointer-events-none [&_svg]:shrink-0";

/** An icon at the start of a row, and the room it takes in the rows of the list without one. */
export const rowIconClass =
  "flex size-3.5 shrink-0 items-center justify-center text-muted-foreground in-data-highlighted:text-accent-foreground";
export const rowIconGapClass =
  "in-data-has-icons:not-data-has-icon:pl-[calc(--spacing(4)+--spacing(3.5))]";

/** A row's text; what the search matched in it is a weight up. */
export const rowTextClass =
  "min-w-0 flex-1 truncate [&_mark]:bg-transparent [&_mark]:font-control [&_mark]:text-current";

/** What a list's group is called. */
export const groupLabelClass =
  "px-2 pt-2 pb-1 font-body-small text-muted-foreground";

/** The line between two groups of a list. */
export const listSeparatorClass =
  "pointer-events-none -mx-1 my-1 h-px bg-border";

/** What a list says while it has nothing to show, or while it loads. */
export const listNoteClass =
  "flex w-full justify-center not-empty:py-2 px-2 text-center font-body text-muted-foreground";

/** A bar that says how much (`Meter`, `Progress`): its label and its value over its track. */
export const barClass =
  "grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1.5";
export const barLabelClass = "font-heading-xsmall";
export const barValueClass =
  "col-start-2 font-body-small text-muted-foreground tabular-nums";
export const barTrackClass =
  "relative col-span-2 h-1 w-full overflow-hidden rounded-full bg-foreground/15";

/** One part of a date or a time typed in a field's box: its placeholder is muted, as is the text between two parts. */
export const segmentClass =
  "min-w-0 rounded-xs bg-transparent text-center tabular-nums outline-none [field-sizing:content] focus:bg-ring/25 data-[type=literal]:whitespace-pre data-[type=literal]:px-px data-empty:text-muted-foreground data-[type=literal]:text-muted-foreground";

/** A link in the editor's text. */
export const linkClass = `${ringOffClass} rounded-xs text-foreground underline decoration-foreground/30 underline-offset-3 transition-colors hover:decoration-foreground`;
