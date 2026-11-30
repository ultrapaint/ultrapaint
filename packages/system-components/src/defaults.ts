/**
 * Each system component's default look as data (ADRs 0040, 0041): a system component's file in
 * the design document's own style fields, over the design system's tokens (`$color-primary`).
 * `look.ts` draws them under the project's files; taking a system component's look over starts
 * the project's file from its default, so the designer edits real values. What a file cannot say
 * stays in `look.ts`: positioning, a dialog's sheet on a narrow frame, animations and a focus
 * outline. A value may be any CSS, a colour mixed from tokens' variables as a button's hover is.
 */
import type {
  PartStyle,
  PartStyles,
  SystemComponentFile,
} from "@ultrapaint/contracts/components";
import type { Sides } from "@ultrapaint/contracts/document";
import type { ComponentLook } from "@ultrapaint/design-document/component-look";
import {
  SYSTEM_COMPONENTS,
  type SystemComponentMeta,
  systemComponentOf,
  systemMetaIn,
} from "./catalogue.ts";

/** The same length above and below, and the same on either side. */
const pad = (block: string | number, inline: string | number): Sides => ({
  bottom: block,
  left: inline,
  right: inline,
  top: block,
});
const line = (color: string): PartStyle["border"] => ({
  color,
  width: "1px",
});

/** The shadow of what opens over the page: the overlay level's, as the design system lists it. */
const POPUP_SHADOW = "$shadow-lg";
const ROUND = "9999px";

/** A popup's surface: a select's, a menu's, a popover's, edged as a dialog and a toast are. */
const popup: PartStyle = {
  border: line("$color-border"),
  color: "$color-popover-foreground",
  fill: "$color-popover",
  fontSize: "0.875rem",
  radius: "$radius-md",
  shadow: POPUP_SHADOW,
};
/** An item of a select or a menu. */
const item: PartStyle = {
  gap: "0.5rem",
  padding: pad("0.375rem", "0.5rem"),
  radius: "$radius-sm",
};
/** A field's label and the box a value is typed or chosen in. */
const label: PartStyle = {
  color: "$color-foreground",
  fontSize: "0.875rem",
  fontWeight: 500,
};
const field: PartStyle = {
  border: line("$color-input"),
  color: "$color-foreground",
  fill: "transparent",
  fontSize: "0.875rem",
  radius: "$radius-md",
};

interface Look {
  readonly base: PartStyles;
  readonly states?: SystemComponentFile["states"];
  readonly variantStates?: SystemComponentFile["variantStates"];
  readonly variants?: SystemComponentFile["variants"];
}

/** A colour mixed from a token's and another: a fill a little lighter or darker. */
const mix = (token: string, percent: number, other: string) =>
  `color-mix(in oklab, var(--${token}) ${percent}%, ${other})`;

/** A field's ring while it has the focus or its popup is open. */
const RING: PartStyle = {
  border: { color: "$color-ring" },
  shadow: "0 0 0 3px color-mix(in oklab, var(--color-ring) 35%, transparent)",
};
/** An item of a select or a menu while the pointer or the keys are on it. */
const HIGHLIGHTED: PartStyle = {
  color: "$color-accent-foreground",
  fill: "$color-accent",
};
/** A quiet button under the pointer or with its popup open. */
const ACCENTED: PartStyle = {
  color: "$color-accent-foreground",
  fill: "$color-accent",
};
/** A field that cannot be used. */
const UNUSABLE: PartStyle = { opacity: 0.5 };
/** A field drawn as wrong. */
const WRONG: PartStyle = { border: { color: "$color-destructive" } };

/** A badge filled with a status role and set in its foreground, borderless as the base is. */
const filledWith = (role: string): PartStyles => ({
  root: { color: `$${role}-foreground`, fill: `$${role}` },
});

const LOOKS: Readonly<Record<string, Look>> = {
  Avatar: {
    base: {
      root: {
        color: "$color-secondary-foreground",
        fill: "$color-secondary",
        fontSize: "0.875rem",
        fontWeight: 500,
        height: "2.5rem",
        radius: ROUND,
        width: "2.5rem",
      },
    },
    variants: {
      size: {
        lg: {
          root: { fontSize: "1.125rem", height: "3.5rem", width: "3.5rem" },
        },
        sm: { root: { fontSize: "0.75rem", height: "2rem", width: "2rem" } },
      },
    },
  },
  Badge: {
    base: {
      root: {
        border: line("transparent"),
        color: "$color-primary-foreground",
        fill: "$color-primary",
        fontSize: "0.75rem",
        fontWeight: 600,
        gap: "0.25rem",
        padding: pad("0.125rem", "0.625rem"),
        radius: ROUND,
      },
    },
    variants: {
      variant: {
        destructive: {
          root: {
            color: "$color-destructive-foreground",
            fill: "$color-destructive",
          },
        },
        info: filledWith("color-info"),
        outline: {
          root: {
            border: { color: "$color-border" },
            color: "$color-foreground",
            fill: "transparent",
          },
        },
        secondary: {
          root: {
            color: "$color-secondary-foreground",
            fill: "$color-secondary",
          },
        },
        success: filledWith("color-success"),
        warning: filledWith("color-warning"),
      },
    },
  },
  Button: {
    base: {
      root: {
        border: line("transparent"),
        color: "$color-primary-foreground",
        fill: "$color-primary",
        fontSize: "0.875rem",
        fontWeight: 500,
        gap: "0.5rem",
        height: "2.25rem",
        padding: pad(0, "1rem"),
        radius: "$radius-md",
      },
    },
    states: { disabled: { root: UNUSABLE } },
    // Each variant's hover of its own: a filled one a little darker, a quiet one accented, a
    // link none. A ghost one is accented while its popup is open, as a menu's trigger.
    variantStates: {
      variant: {
        destructive: {
          hover: { root: { fill: mix("color-destructive", 88, "black") } },
        },
        ghost: { hover: { root: ACCENTED }, open: { root: ACCENTED } },
        outline: { hover: { root: ACCENTED } },
        primary: {
          hover: {
            root: { fill: mix("color-primary", 88, "var(--color-background)") },
          },
        },
        secondary: {
          hover: {
            root: {
              fill: mix("color-secondary", 85, "var(--color-foreground)"),
            },
          },
        },
      },
    },
    // The size first: a link's padding and height win over a size's.
    variants: {
      size: {
        icon: { root: { padding: 0, width: "2.25rem" } },
        lg: {
          root: {
            fontSize: "0.9375rem",
            height: "2.75rem",
            padding: pad(0, "1.5rem"),
          },
        },
        sm: {
          root: {
            fontSize: "0.8125rem",
            height: "2rem",
            padding: pad(0, "0.75rem"),
          },
        },
      },
      variant: {
        destructive: {
          root: {
            color: "$color-destructive-foreground",
            fill: "$color-destructive",
          },
        },
        ghost: { root: { color: "$color-foreground", fill: "transparent" } },
        link: {
          root: {
            color: "$color-primary",
            fill: "transparent",
            height: "auto",
            padding: 0,
          },
        },
        outline: {
          root: {
            border: { color: "$color-input" },
            color: "$color-foreground",
            fill: "$color-background",
          },
        },
        secondary: {
          root: {
            color: "$color-secondary-foreground",
            fill: "$color-secondary",
          },
        },
      },
    },
  },
  Card: {
    base: {
      "card-content": { gap: "0.75rem", padding: pad(0, "1.5rem") },
      "card-description": {
        color: "$color-muted-foreground",
        fontSize: "0.875rem",
      },
      "card-footer": { gap: "0.5rem", padding: pad(0, "1.5rem") },
      "card-header": { gap: "0.375rem", padding: pad(0, "1.5rem") },
      "card-title": { fontSize: "1rem", fontWeight: 600 },
      root: {
        border: line("$color-border"),
        color: "$color-card-foreground",
        fill: "$color-card",
        gap: "1.5rem",
        padding: pad("1.5rem", 0),
        radius: "$radius-lg",
        shadow: "$shadow-sm",
      },
    },
  },
  Checkbox: {
    base: {
      checkbox: {
        border: line("$color-input"),
        color: "$color-primary-foreground",
        fill: "transparent",
        height: "1rem",
        radius: "0.25rem",
        width: "1rem",
      },
      root: { fontSize: "0.875rem", gap: "0.5rem" },
    },
    states: {
      checked: {
        checkbox: {
          border: { color: "$color-primary" },
          fill: "$color-primary",
        },
      },
      disabled: { checkbox: UNUSABLE },
    },
  },
  Dialog: {
    base: {
      dialog: {
        border: line("$color-border"),
        color: "$color-foreground",
        fill: "$color-background",
        gap: "1rem",
        padding: "1.5rem",
        radius: "$radius-lg",
        shadow: POPUP_SHADOW,
      },
      "dialog-backdrop": { fill: "rgb(0 0 0 / 0.5)" },
      "dialog-close": {
        color: "$color-muted-foreground",
        fill: "transparent",
        height: "1.75rem",
        radius: "$radius-sm",
        width: "1.75rem",
      },
      "dialog-content": { gap: "0.75rem" },
      "dialog-description": {
        color: "$color-muted-foreground",
        fontSize: "0.875rem",
      },
      "dialog-footer": { gap: "0.5rem" },
      "dialog-header": { gap: "0.5rem" },
      "dialog-title": { fontSize: "1.125rem", fontWeight: 600 },
    },
    states: { hover: { "dialog-close": HIGHLIGHTED } },
  },
  Input: {
    base: {
      "field-label": label,
      input: { ...field, height: "2.25rem", padding: pad(0, "0.75rem") },
      // The placeholder's colour: an icon tinted `currentColor` takes it.
      "input-icon": { color: "$color-muted-foreground" },
      root: { gap: "0.375rem" },
    },
    states: {
      disabled: { input: UNUSABLE, "input-icon": UNUSABLE },
      focus: { input: RING },
      invalid: { input: WRONG },
    },
    variants: {
      size: {
        lg: { input: { height: "2.75rem" } },
        sm: { input: { height: "2rem" } },
      },
    },
  },
  Menu: {
    base: {
      "menu-item": item,
      "menu-popup": { ...popup, padding: "0.25rem" },
      "menu-separator": { fill: "$color-border", height: "1px" },
    },
    states: { highlighted: { "menu-item": HIGHLIGHTED } },
  },
  Popover: {
    base: {
      popover: { ...popup, padding: "1rem", width: "18rem" },
      "popover-content": { gap: "0.5rem" },
      "popover-title": { fontSize: "0.9375rem", fontWeight: 600 },
    },
  },
  // Each option a circle edged in the input's role; the checked one edged in the primary's, its dot of it.
  RadioGroup: {
    base: {
      "field-label": label,
      radio: {
        border: line("$color-input"),
        fill: "transparent",
        height: "1rem",
        radius: ROUND,
        width: "1rem",
      },
      "radio-group": { direction: "column", gap: "0.5rem" },
      "radio-indicator": {
        fill: "$color-primary",
        height: "0.5rem",
        radius: ROUND,
        width: "0.5rem",
      },
      "radio-item": { gap: "0.5rem" },
      "radio-label": { color: "$color-foreground", fontSize: "0.875rem" },
      root: { gap: "0.75rem" },
    },
    states: {
      checked: { radio: { border: { color: "$color-primary" } } },
      disabled: { radio: UNUSABLE, "radio-label": UNUSABLE },
      focus: { radio: RING },
    },
    variants: {
      orientation: {
        horizontal: { "radio-group": { direction: "row", gap: "1rem" } },
      },
    },
  },
  Select: {
    base: {
      "field-label": label,
      root: { gap: "0.375rem" },
      "select-item": {
        ...item,
        padding: { ...pad("0.375rem", "0.5rem"), left: "1.75rem" },
      },
      "select-popup": { ...popup, padding: "0.25rem" },
      "select-trigger": {
        ...field,
        gap: "0.5rem",
        height: "2.25rem",
        padding: pad(0, "0.75rem"),
      },
    },
    states: {
      disabled: { "select-trigger": UNUSABLE },
      focus: { "select-trigger": RING },
      highlighted: { "select-item": HIGHLIGHTED },
      open: { "select-trigger": RING },
    },
  },
  Separator: { base: { root: { fill: "$color-border" } } },
  Spinner: {
    base: { root: { height: "1rem", width: "1rem" } },
    variants: {
      size: {
        lg: { root: { height: "1.5rem", width: "1.5rem" } },
        sm: { root: { height: "0.75rem", width: "0.75rem" } },
      },
    },
  },
  Switch: {
    base: {
      root: { fontSize: "0.875rem", gap: "0.5rem" },
      switch: {
        fill: "$color-input",
        height: "1.25rem",
        padding: "2px",
        radius: ROUND,
        width: "2.25rem",
      },
      "switch-thumb": {
        fill: "$color-background",
        height: "1rem",
        radius: ROUND,
        shadow: "$shadow-sm",
        width: "1rem",
      },
    },
    states: {
      checked: { switch: { fill: "$color-primary" } },
      disabled: { switch: UNUSABLE },
    },
  },
  Tabs: {
    base: {
      root: { gap: "1rem" },
      tab: {
        color: "$color-muted-foreground",
        fontSize: "0.875rem",
        fontWeight: 500,
        padding: pad("0.5rem", "0.75rem"),
      },
      "tab-panel": { gap: "0.75rem" },
      "tabs-indicator": { fill: "$color-primary", height: "2px" },
      "tabs-list": {
        border: { color: "$color-border", width: "0 0 1px 0" },
        gap: "0.25rem",
      },
    },
    states: {
      active: { tab: { color: "$color-foreground" } },
      hover: { tab: { color: "$color-foreground" } },
    },
  },
  Textarea: {
    base: {
      "field-label": label,
      root: { gap: "0.375rem" },
      textarea: { ...field, padding: pad("0.5rem", "0.75rem") },
    },
    states: {
      disabled: { textarea: UNUSABLE },
      focus: { textarea: RING },
      invalid: { textarea: WRONG },
    },
  },
  Toast: {
    base: {
      root: {
        border: line("$color-border"),
        color: "$color-popover-foreground",
        fill: "$color-popover",
        fontSize: "0.875rem",
        gap: "0.25rem",
        padding: pad("0.875rem", "1rem"),
        radius: "$radius-lg",
        shadow: POPUP_SHADOW,
      },
      "toast-action": { gap: "0.5rem" },
      "toast-description": { opacity: 0.85 },
      "toast-title": { fontWeight: 600 },
    },
    variants: {
      variant: {
        destructive: {
          root: {
            border: { color: "transparent" },
            color: "$color-destructive-foreground",
            fill: "$color-destructive",
          },
        },
      },
    },
  },
  Tooltip: {
    base: {
      tooltip: {
        color: "$color-primary-foreground",
        fill: "$color-primary",
        fontSize: "0.75rem",
        padding: pad("0.375rem", "0.625rem"),
        radius: "$radius-sm",
      },
    },
  },
};

const fileOf = (meta: SystemComponentMeta): SystemComponentFile => {
  const look = LOOKS[meta.name] ?? { base: {} };
  return {
    base: look.base,
    name: meta.name,
    origin: "system",
    states: look.states ?? {},
    variants: look.variants ?? {},
    ...(look.variantStates && { variantStates: look.variantStates }),
    version: 1,
  };
};

/** Every system component's default look, as its file. */
export const SYSTEM_DEFAULTS: readonly SystemComponentFile[] =
  SYSTEM_COMPONENTS.map(fileOf);

const byName = new Map(SYSTEM_DEFAULTS.map((s) => [s.name, s]));

/** A system component's default look, as its file; undefined for a name that is no system component. */
export const defaultLookOf = (
  component: string
): SystemComponentFile | undefined => byName.get(component);

/**
 * The members the built-in set gained after projects could take a look over, by component and
 * axis (ADR 0162): Badge's statuses. A look written before one came styles its base over the
 * default look's layer, so it would draw the new member in the base's colours.
 */
const LATER_MEMBERS: Readonly<
  Record<string, Readonly<Record<string, readonly string[]>>>
> = {
  Badge: { variant: ["warning", "success", "info"] },
};

/**
 * A look's variant styles, with each later member it does not style as the default look styles
 * it (ADR 0162): a look that never styled `warning` draws it in the warning role, as a project
 * with no look does. A member it styles is its own, as any is.
 */
const withLaterMembers = (
  file: SystemComponentFile
): SystemComponentFile["variants"] => {
  const later = LATER_MEMBERS[file.name];
  const defaults = byName.get(file.name)?.variants;
  if (!(later && defaults)) {
    return file.variants;
  }
  const { variants } = file;
  return {
    ...variants,
    ...Object.fromEntries(
      Object.entries(later).map(([axis, members]) => [
        axis,
        {
          ...Object.fromEntries(
            members.flatMap((member) => {
              const style = defaults[axis]?.[member];
              return style ? [[member, style]] : [];
            })
          ),
          ...variants[axis],
        },
      ])
    ),
  };
};

/**
 * A system component's file as it is drawn: its fields, with its parts from the catalogue, the
 * member each axis starts in as the file's members make it (ADR 0161), and the later members it
 * does not style as the default look draws them (ADR 0162). Undefined for a name that is no
 * system component.
 */
export const lookOf = (
  file: SystemComponentFile
): ComponentLook | undefined => {
  const meta = systemComponentOf(file.name);
  if (!meta) {
    return undefined;
  }
  return {
    base: file.base,
    component: file.name,
    defaults: Object.fromEntries(
      Object.entries(systemMetaIn(meta, file).variants).flatMap(
        ([axis, members]) =>
          members[0] === undefined ? [] : [[axis, members[0]]]
      )
    ),
    hidden: file.hidden,
    parts: meta.slots.map((s) => s.name),
    states: file.states,
    variantStates: file.variantStates,
    variants: withLaterMembers(file),
  };
};

/** The looks of the files that are a system component's, as they are drawn. */
export const looksOf = (
  files: readonly SystemComponentFile[]
): ComponentLook[] =>
  files.flatMap((file) => {
    const look = lookOf(file);
    return look ? [look] : [];
  });
