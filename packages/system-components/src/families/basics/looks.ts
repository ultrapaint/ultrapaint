import {
  accentColors,
  accented,
  filledColors,
  filledWith,
  type Look,
  line,
  pad,
  ROUND,
  UNUSABLE,
} from "../looks-kit.ts";

export const BASICS_LOOKS: Readonly<Record<string, Look>> = {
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
};
