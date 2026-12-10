/**
 * Each system component's default look as data (ADR 0015): a system component's file in
 * the design document's own style fields, over the design system's tokens (`$radius-md`). Its
 * colours are its own variables (`$button-fill`), each pointed at a role of the colour system
 * (`color-primary`, ADR 0013), so a project points one elsewhere without touching its parts.
 * `look.ts` draws them under the project's files; taking a system component's look over starts
 * the project's file from its default, so the designer edits real values. What a file cannot say
 * stays in `look.ts`: positioning, a dialog's sheet on a narrow frame, animations and a focus
 * outline. A value may be any CSS.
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

/**
 * A popup's surface: a select's, a menu's, a popover's, edged as a dialog and a toast are, in the
 * colour variables named from `at` (`menu-fill`), which `popupColors` points at their roles.
 */
const popup = (at: string): PartStyle => ({
  border: line(`$${at}-border`),
  color: `$${at}-text`,
  fill: `$${at}-fill`,
  fontSize: "0.875rem",
  radius: "$radius-md",
  shadow: POPUP_SHADOW,
});
const popupColors = (at: string): Colors => ({
  [`${at}-border`]: "color-border",
  [`${at}-fill`]: "color-popover",
  [`${at}-text`]: "color-popover-foreground",
});
/** An item of a select or a menu. */
const item: PartStyle = {
  gap: "0.5rem",
  padding: pad("0.375rem", "0.5rem"),
  radius: "$radius-sm",
};
/** A field's label and the box a value is typed or chosen in. */
const label = (at: string): PartStyle => ({
  color: `$${at}-label-text`,
  fontSize: "0.875rem",
  fontWeight: 500,
});
const field = (at: string): PartStyle => ({
  border: line(`$${at}-border`),
  color: `$${at}-text`,
  fill: "transparent",
  fontSize: "0.875rem",
  radius: "$radius-md",
});
/** A field's colours: its label, its edge, its text, its focus ring and its edge when wrong. */
const fieldColors = (at: string): Colors => ({
  [`${at}-border`]: "color-input",
  [`${at}-border-invalid`]: "color-destructive",
  [`${at}-label-text`]: "color-foreground",
  [`${at}-ring`]: "color-ring",
  [`${at}-text`]: "color-foreground",
});

/** The role each colour variable of a look reads, by the variable's name (ADR 0013). */
type Colors = Readonly<Record<string, string>>;

interface Look {
  readonly base: PartStyles;
  readonly colors: Colors;
  readonly states?: SystemComponentFile["states"];
  readonly variantStates?: SystemComponentFile["variantStates"];
  readonly variants?: SystemComponentFile["variants"];
}

/** A field's ring while it has the focus or its popup is open, in its `-ring` variable. */
const ring = (at: string): PartStyle => ({
  border: { color: `$${at}-ring` },
  shadow: `0 0 0 3px color-mix(in oklab, var(--${at}-ring) 35%, transparent)`,
});
/**
 * An item of a select or a menu while the pointer or the keys are on it, or a quiet button while
 * the pointer is: filled and set in the variables `-fill-<state>` and `-text-<state>`.
 */
const accented = (at: string, state = "highlighted"): PartStyle => ({
  color: `$${at}-text-${state}`,
  fill: `$${at}-fill-${state}`,
});
/** The roles of `accented`'s variables: the accent and the text on it. */
const accentColors = (at: string, state = "highlighted"): Colors => ({
  [`${at}-fill-${state}`]: "color-accent",
  [`${at}-text-${state}`]: "color-accent-foreground",
});
/** A field that cannot be used. */
const UNUSABLE: PartStyle = { opacity: 0.5 };
/** A field drawn as wrong. */
const wrong = (at: string): PartStyle => ({
  border: { color: `$${at}-border-invalid` },
});

/** A part filled with a variable and set in another, borderless as a badge's base is. */
const filledWith = (at: string): PartStyles => ({
  root: { color: `$${at}-text`, fill: `$${at}-fill` },
});
/** The roles of a fill and the text on it: `color-success` and `color-success-foreground`. */
const filledColors = (at: string, role: string): Colors => ({
  [`${at}-fill`]: role,
  [`${at}-text`]: `${role}-foreground`,
});

const LOOKS: Readonly<Record<string, Look>> = {
  Avatar: {
    base: {
      root: {
        color: "$avatar-text",
        fill: "$avatar-fill",
        fontSize: "0.875rem",
        fontWeight: 500,
        height: "2.5rem",
        radius: ROUND,
        width: "2.5rem",
      },
    },
    colors: filledColors("avatar", "color-secondary"),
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
        color: "$badge-text",
        fill: "$badge-fill",
        fontSize: "0.75rem",
        fontWeight: 600,
        gap: "0.25rem",
        padding: pad("0.125rem", "0.625rem"),
        radius: ROUND,
      },
    },
    colors: {
      ...filledColors("badge", "color-primary"),
      ...filledColors("badge-destructive", "color-destructive"),
      ...filledColors("badge-info", "color-info"),
      "badge-outline-border": "color-border",
      "badge-outline-text": "color-foreground",
      ...filledColors("badge-secondary", "color-secondary"),
      ...filledColors("badge-success", "color-success"),
      ...filledColors("badge-warning", "color-warning"),
    },
    variants: {
      variant: {
        destructive: filledWith("badge-destructive"),
        info: filledWith("badge-info"),
        outline: {
          root: {
            border: { color: "$badge-outline-border" },
            color: "$badge-outline-text",
            fill: "transparent",
          },
        },
        secondary: filledWith("badge-secondary"),
        success: filledWith("badge-success"),
        warning: filledWith("badge-warning"),
      },
    },
  },
  Button: {
    base: {
      root: {
        border: line("transparent"),
        color: "$button-text",
        fill: "$button-fill",
        fontSize: "0.875rem",
        fontWeight: 500,
        gap: "0.5rem",
        height: "2.25rem",
        padding: pad(0, "1rem"),
        radius: "$radius-md",
      },
    },
    colors: {
      ...filledColors("button", "color-primary"),
      "button-fill-hover": "color-primary-hover",
      ...filledColors("button-destructive", "color-destructive"),
      "button-destructive-fill-hover": "color-destructive-hover",
      ...accentColors("button-ghost", "hover"),
      "button-ghost-text": "color-foreground",
      "button-link-text": "color-primary",
      ...accentColors("button-outline", "hover"),
      "button-outline-border": "color-input",
      "button-outline-fill": "color-background",
      "button-outline-text": "color-foreground",
      ...filledColors("button-secondary", "color-secondary"),
      "button-secondary-fill-hover": "color-secondary-hover",
    },
    states: { disabled: { root: UNUSABLE } },
    // Each variant's hover of its own: a filled one in its hover role, a quiet one accented, a
    // link none. A ghost one is accented while its popup is open, as a menu's trigger.
    variantStates: {
      variant: {
        destructive: {
          hover: { root: { fill: "$button-destructive-fill-hover" } },
        },
        ghost: {
          hover: { root: accented("button-ghost", "hover") },
          open: { root: accented("button-ghost", "hover") },
        },
        outline: { hover: { root: accented("button-outline", "hover") } },
        primary: { hover: { root: { fill: "$button-fill-hover" } } },
        secondary: {
          hover: { root: { fill: "$button-secondary-fill-hover" } },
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
        destructive: filledWith("button-destructive"),
        ghost: { root: { color: "$button-ghost-text", fill: "transparent" } },
        link: {
          root: {
            color: "$button-link-text",
            fill: "transparent",
            height: "auto",
            padding: 0,
          },
        },
        outline: {
          root: {
            border: { color: "$button-outline-border" },
            color: "$button-outline-text",
            fill: "$button-outline-fill",
          },
        },
        secondary: filledWith("button-secondary"),
      },
    },
  },
  Card: {
    base: {
      "card-content": { gap: "0.75rem", padding: pad(0, "1.5rem") },
      "card-description": {
        color: "$card-description-text",
        fontSize: "0.875rem",
      },
      "card-footer": { gap: "0.5rem", padding: pad(0, "1.5rem") },
      "card-header": { gap: "0.375rem", padding: pad(0, "1.5rem") },
      "card-title": { fontSize: "1rem", fontWeight: 600 },
      root: {
        border: line("$card-border"),
        color: "$card-text",
        fill: "$card-fill",
        gap: "1.5rem",
        padding: pad("1.5rem", 0),
        radius: "$radius-lg",
        shadow: "$shadow-sm",
      },
    },
    colors: {
      "card-border": "color-border",
      "card-description-text": "color-muted-foreground",
      ...filledColors("card", "color-card"),
    },
  },
  Checkbox: {
    base: {
      checkbox: {
        border: line("$checkbox-border"),
        color: "$checkbox-check",
        fill: "transparent",
        height: "1rem",
        radius: "0.25rem",
        width: "1rem",
      },
      root: { fontSize: "0.875rem", gap: "0.5rem" },
    },
    colors: {
      "checkbox-border": "color-input",
      "checkbox-border-checked": "color-primary",
      "checkbox-check": "color-primary-foreground",
      "checkbox-fill-checked": "color-primary",
    },
    states: {
      checked: {
        checkbox: {
          border: { color: "$checkbox-border-checked" },
          fill: "$checkbox-fill-checked",
        },
      },
      disabled: { checkbox: UNUSABLE },
    },
  },
  Dialog: {
    base: {
      dialog: {
        border: line("$dialog-border"),
        color: "$dialog-text",
        fill: "$dialog-fill",
        gap: "1rem",
        padding: "1.5rem",
        radius: "$radius-lg",
        shadow: POPUP_SHADOW,
      },
      "dialog-backdrop": { fill: "rgb(0 0 0 / 0.5)" },
      "dialog-close": {
        color: "$dialog-close-text",
        fill: "transparent",
        height: "1.75rem",
        radius: "$radius-sm",
        width: "1.75rem",
      },
      "dialog-content": { gap: "0.75rem" },
      "dialog-description": {
        color: "$dialog-description-text",
        fontSize: "0.875rem",
      },
      "dialog-footer": { gap: "0.5rem" },
      "dialog-header": { gap: "0.5rem" },
      "dialog-title": { fontSize: "1.125rem", fontWeight: 600 },
    },
    colors: {
      "dialog-border": "color-border",
      ...accentColors("dialog-close", "hover"),
      "dialog-close-text": "color-muted-foreground",
      "dialog-description-text": "color-muted-foreground",
      "dialog-fill": "color-background",
      "dialog-text": "color-foreground",
    },
    states: { hover: { "dialog-close": accented("dialog-close", "hover") } },
  },
  Input: {
    base: {
      "field-label": label("input"),
      input: {
        ...field("input"),
        height: "2.25rem",
        padding: pad(0, "0.75rem"),
      },
      // The placeholder's colour: an icon tinted `currentColor` takes it.
      "input-icon": { color: "$input-icon-text" },
      root: { gap: "0.375rem" },
    },
    colors: {
      ...fieldColors("input"),
      "input-icon-text": "color-muted-foreground",
    },
    states: {
      disabled: { input: UNUSABLE, "input-icon": UNUSABLE },
      focus: { input: ring("input") },
      invalid: { input: wrong("input") },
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
      "menu-popup": { ...popup("menu"), padding: "0.25rem" },
      "menu-separator": { fill: "$menu-separator", height: "1px" },
    },
    colors: {
      ...accentColors("menu-item"),
      ...popupColors("menu"),
      "menu-separator": "color-border",
    },
    states: { highlighted: { "menu-item": accented("menu-item") } },
  },
  Popover: {
    base: {
      popover: { ...popup("popover"), padding: "1rem", width: "18rem" },
      "popover-content": { gap: "0.5rem" },
      "popover-title": { fontSize: "0.9375rem", fontWeight: 600 },
    },
    colors: popupColors("popover"),
  },
  // Each option a circle edged in the input's role; the checked one edged in the primary's, its dot of it.
  RadioGroup: {
    base: {
      "field-label": label("radio-group"),
      radio: {
        border: line("$radio-group-border"),
        fill: "transparent",
        height: "1rem",
        radius: ROUND,
        width: "1rem",
      },
      "radio-group": { direction: "column", gap: "0.5rem" },
      "radio-indicator": {
        fill: "$radio-group-dot",
        height: "0.5rem",
        radius: ROUND,
        width: "0.5rem",
      },
      "radio-item": { gap: "0.5rem" },
      "radio-label": {
        color: "$radio-group-option-text",
        fontSize: "0.875rem",
      },
      root: { gap: "0.75rem" },
    },
    colors: {
      "radio-group-border": "color-input",
      "radio-group-border-checked": "color-primary",
      "radio-group-dot": "color-primary",
      "radio-group-label-text": "color-foreground",
      "radio-group-option-text": "color-foreground",
      "radio-group-ring": "color-ring",
    },
    states: {
      checked: { radio: { border: { color: "$radio-group-border-checked" } } },
      disabled: { radio: UNUSABLE, "radio-label": UNUSABLE },
      focus: { radio: ring("radio-group") },
    },
    variants: {
      orientation: {
        horizontal: { "radio-group": { direction: "row", gap: "1rem" } },
      },
    },
  },
  Select: {
    base: {
      "field-label": label("select"),
      root: { gap: "0.375rem" },
      "select-item": {
        ...item,
        padding: { ...pad("0.375rem", "0.5rem"), left: "1.75rem" },
      },
      "select-popup": { ...popup("select-popup"), padding: "0.25rem" },
      "select-trigger": {
        ...field("select"),
        gap: "0.5rem",
        height: "2.25rem",
        padding: pad(0, "0.75rem"),
      },
    },
    colors: {
      "select-border": "color-input",
      ...accentColors("select-item"),
      "select-label-text": "color-foreground",
      ...popupColors("select-popup"),
      "select-ring": "color-ring",
      "select-text": "color-foreground",
    },
    states: {
      disabled: { "select-trigger": UNUSABLE },
      focus: { "select-trigger": ring("select") },
      highlighted: { "select-item": accented("select-item") },
      open: { "select-trigger": ring("select") },
    },
  },
  Separator: {
    base: { root: { fill: "$separator-fill" } },
    colors: { "separator-fill": "color-border" },
  },
  Spinner: {
    base: { root: { height: "1rem", width: "1rem" } },
    colors: {},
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
        fill: "$switch-fill",
        height: "1.25rem",
        padding: "2px",
        radius: ROUND,
        width: "2.25rem",
      },
      "switch-thumb": {
        fill: "$switch-thumb",
        height: "1rem",
        radius: ROUND,
        shadow: "$shadow-sm",
        width: "1rem",
      },
    },
    colors: {
      "switch-fill": "color-input",
      "switch-fill-checked": "color-primary",
      "switch-thumb": "color-background",
    },
    states: {
      checked: { switch: { fill: "$switch-fill-checked" } },
      disabled: { switch: UNUSABLE },
    },
  },
  Tabs: {
    base: {
      root: { gap: "1rem" },
      tab: {
        color: "$tabs-text",
        fontSize: "0.875rem",
        fontWeight: 500,
        padding: pad("0.5rem", "0.75rem"),
      },
      "tab-panel": { gap: "0.75rem" },
      "tabs-indicator": { fill: "$tabs-indicator", height: "2px" },
      "tabs-list": {
        border: { color: "$tabs-border", width: "0 0 1px 0" },
        gap: "0.25rem",
      },
    },
    colors: {
      "tabs-border": "color-border",
      "tabs-indicator": "color-primary",
      "tabs-text": "color-muted-foreground",
      "tabs-text-active": "color-foreground",
      "tabs-text-hover": "color-foreground",
    },
    states: {
      active: { tab: { color: "$tabs-text-active" } },
      hover: { tab: { color: "$tabs-text-hover" } },
    },
  },
  Textarea: {
    base: {
      "field-label": label("textarea"),
      root: { gap: "0.375rem" },
      textarea: { ...field("textarea"), padding: pad("0.5rem", "0.75rem") },
    },
    colors: fieldColors("textarea"),
    states: {
      disabled: { textarea: UNUSABLE },
      focus: { textarea: ring("textarea") },
      invalid: { textarea: wrong("textarea") },
    },
  },
  Toast: {
    base: {
      root: {
        border: line("$toast-border"),
        color: "$toast-text",
        fill: "$toast-fill",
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
    colors: {
      ...popupColors("toast"),
      ...filledColors("toast-destructive", "color-destructive"),
    },
    variants: {
      variant: {
        destructive: {
          root: {
            border: { color: "transparent" },
            color: "$toast-destructive-text",
            fill: "$toast-destructive-fill",
          },
        },
      },
    },
  },
  Tooltip: {
    base: {
      tooltip: {
        color: "$tooltip-text",
        fill: "$tooltip-fill",
        fontSize: "0.75rem",
        padding: pad("0.375rem", "0.625rem"),
        radius: "$radius-sm",
      },
    },
    colors: filledColors("tooltip", "color-primary"),
  },
};

const fileOf = (meta: SystemComponentMeta): SystemComponentFile => {
  const look = LOOKS[meta.name] ?? { base: {}, colors: {} };
  return {
    base: look.base,
    ...(Object.keys(look.colors).length > 0 && { colors: look.colors }),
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
 * axis (ADR 0015): Badge's statuses. A look written before one came styles its base over the
 * default look's layer, so it would draw the new member in the base's colours.
 */
const LATER_MEMBERS: Readonly<
  Record<string, Readonly<Record<string, readonly string[]>>>
> = {
  Badge: { variant: ["warning", "success", "info"] },
};

/**
 * A look's variant styles, with each later member it does not style as the default look styles
 * it (ADR 0015): a look that never styled `warning` draws it in the warning role, as a project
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
 * member each axis starts in as the file's members make it (ADR 0015), the later members it
 * does not style as the default look draws them (ADR 0015), and the role each colour variable
 * points at, the default look's where the file points none (ADR 0013). Undefined for a name that
 * is no system component.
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
    colors: { ...defaultLookOf(file.name)?.colors, ...file.colors },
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
