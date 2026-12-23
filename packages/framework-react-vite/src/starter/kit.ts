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

/** An icon of 1rem drawn with `paths`, on a grid of 24. */
export const icon = (paths: string) => `<svg
            aria-hidden="true"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            viewBox="0 0 24 24"
          >
            ${paths}
          </svg>`;
export const CHEVRON_ICON = icon('<path d="m6 9 6 6 6-6" />');
/** Towards the one before and the one after, the way the page is read. */
export const PREVIOUS_ICON = icon('<path d="m15 6-6 6 6 6" />').replace(
  "size-4",
  "size-4 rtl:-scale-x-100"
);
export const NEXT_ICON = icon('<path d="m9 6 6 6-6 6" />').replace(
  "size-4",
  "size-4 rtl:-scale-x-100"
);
export const CALENDAR_ICON = icon(
  '<path d="M8 2v4M16 2v4M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 10h18" />'
);
export const ROTATE_ICON = icon(
  '<path d="M21 12a9 9 0 1 1-9-9c2.5 0 4.9 1 6.7 2.7L21 8M21 3v5h-5" />'
);
/** Mirrored over an upright line; turned, over a level one. */
export const MIRROR_ICON = icon(
  '<path d="m3 7 5 5-5 5zM21 7l-5 5 5 5zM12 20v2M12 14v2M12 8v2M12 2v2" />'
);
export const MINUS_ICON = icon('<path d="M5 12h14" />');
export const PLUS_ICON = icon('<path d="M5 12h14M12 5v14" />');
export const EYE_ICON = icon(
  '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />'
);
export const EYE_OFF_ICON = icon(
  '<path d="M10 5.2A9.6 9.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.8M6.5 6.7C3.7 8.5 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 5.3-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />'
);
export const CROSS_ICON = icon('<path d="M18 6 6 18M6 6l12 12" />');
export const SEARCH_ICON = icon(
  '<path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4" />'
);
export const PIPETTE_ICON = icon(
  '<path d="m2 22 1-1h3l9-9M3 21v-3l9-9M15 6l3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3z" />'
);

/** A popup's surface: a select's, a menu's, a popover's, edged as a dialog and a toast are. */
export const POPUP =
  "inset-auto origin-(--transform-origin) rounded-md border bg-popover text-popover-foreground text-sm shadow-lg outline-none transition-[opacity,scale] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0";

/** The popup of a list to pick from, as wide as its field at least, and an item of it. */
export const LIST_POPUP = `${POPUP} max-h-(--available-height) w-max min-w-(--anchor-width) max-w-(--available-width) overflow-auto p-1`;
export const LIST_ITEM =
  "relative flex cursor-default select-none items-center gap-2 rounded-sm py-1.5 pr-2 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground";

/** The keys at the end of a command or of a menu's item. */
export const SHORTCUT = "ms-auto ps-6 font-sans text-muted-foreground text-xs";

/** A line between a list's items, from edge to edge of it. */
export const SEPARATOR = "-mx-1 my-1 h-px bg-border";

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

/** The box of a one-line field by its size, exported as the component's `<name>Variants`. */
export const fieldVariants = (name: string) => `const ${name}Variants = cva(
  "${FIELD_BOX}",
  {
    defaultVariants: {
      size: "md",
    },
    variants: {
      size: {
        lg: "h-11",
        md: "h-9",
        sm: "h-8",
      },
    },
  }
);`;

/** The label of a control inside another element, which it points at by `id` and names by `labelId`. */
export const POINTING_LABEL = `{label ? (
        <label className="font-medium text-foreground text-sm leading-tight" data-slot="field-label" htmlFor={id} id={labelId}>
          {label}
        </label>
      ) : null}`;

/** A button over the end of a field's box. */
export const END_BUTTON =
  "absolute inset-y-0 my-auto inline-grid size-6 cursor-pointer place-items-center rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring data-disabled:cursor-not-allowed data-disabled:opacity-50";
