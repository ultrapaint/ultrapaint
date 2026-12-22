/** What the starter's sources share (`starter-components.ts`): icons, and the classes of a popup and a field. */

export const CHECK_ICON = `<svg
            aria-hidden="true"
            className="size-3.5"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={3}
            viewBox="0 0 24 24"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>`;

export const CHEVRON_ICON = `<svg
            aria-hidden="true"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            viewBox="0 0 24 24"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>`;

/** A popup's surface: a select's, a menu's, a popover's, edged as a dialog and a toast are. */
export const POPUP =
  "inset-auto origin-(--transform-origin) rounded-md border bg-popover text-popover-foreground text-sm shadow-lg outline-none transition-[opacity,scale] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0";

/** A field's label and the box a value is typed in, as the Input and the Textarea share them. */
export const FIELD_LABEL =
  '<span className="font-medium text-foreground text-sm leading-tight" data-slot="field-label">';

/** The label of a control no `<label>` can point at, a group or a slider, which it names by `labelId`. */
export const GROUP_LABEL = `{label ? (
        <span className="font-medium text-foreground text-sm leading-tight" data-slot="field-label" id={labelId}>
          {label}
        </span>
      ) : null}`;

/** A toggle's colours, alone or in a group: quiet until it is on. */
export const TOGGLE_CLASSES =
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap border border-transparent bg-transparent font-medium text-muted-foreground text-sm outline-none transition-colors hover:text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35 data-pressed:bg-accent data-pressed:text-accent-foreground data-disabled:cursor-not-allowed data-disabled:opacity-50";

export const FIELD_BOX =
  "w-full min-w-0 rounded-md border border-input bg-transparent px-3 text-sm outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive";
