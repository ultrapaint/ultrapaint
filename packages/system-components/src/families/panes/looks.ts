import type { PartStyle } from "@ultrapaint/contracts/components";
import {
  accentColors,
  accented,
  focused,
  type Look,
  line,
  ROUND,
  UNUSABLE,
} from "../looks-kit.ts";

/** An arrow of a carousel: a round button as tall as a small control. */
const arrow: PartStyle = {
  border: line("$carousel-border"),
  color: "$carousel-text",
  height: "2rem",
  radius: ROUND,
  width: "2rem",
};
/** The same style on both of its arrows. */
const arrows = (style: PartStyle) => ({
  "carousel-next": style,
  "carousel-previous": style,
});
/** What is said of a panel, on either side of the handle. */
const panel: PartStyle = { gap: "0.75rem", padding: "1rem" };

export const PANES_LOOKS: Readonly<Record<string, Look>> = {
  Carousel: {
    base: {
      ...arrows(arrow),
      "carousel-content": { gap: "1rem" },
      "carousel-controls": { gap: "0.75rem" },
      "carousel-indicator": {
        fill: "$carousel-dot",
        height: "0.5rem",
        radius: ROUND,
        width: "0.5rem",
      },
      "carousel-indicators": { gap: "0.5rem" },
      root: { gap: "1rem" },
    },
    colors: {
      ...accentColors("carousel", "hover"),
      "carousel-border": "color-border",
      "carousel-dot": "color-border",
      "carousel-dot-active": "color-primary",
      "carousel-dot-hover": "color-muted-foreground",
      "carousel-ring": "color-ring",
      "carousel-text": "color-foreground",
    },
    states: {
      active: { "carousel-indicator": { fill: "$carousel-dot-active" } },
      disabled: arrows(UNUSABLE),
      focus: {
        ...arrows(focused("carousel")),
        "carousel-indicator": focused("carousel"),
        "carousel-viewport": focused("carousel"),
      },
      hover: {
        ...arrows(accented("carousel", "hover")),
        "carousel-indicator": { fill: "$carousel-dot-hover" },
      },
    },
    variants: {
      orientation: {
        vertical: {
          "carousel-controls": { direction: "column" },
          "carousel-indicators": { direction: "column" },
          root: { direction: "row", height: "20rem" },
        },
      },
    },
  },
  Resizable: {
    base: {
      "resizable-end": panel,
      "resizable-grip": {
        fill: "$resizable-grip",
        height: "1.5rem",
        radius: ROUND,
        width: "0.25rem",
      },
      "resizable-handle": { fill: "$resizable-border", width: "1px" },
      "resizable-start": panel,
      root: {
        border: line("$resizable-border"),
        height: "12rem",
        radius: "$radius-lg",
      },
    },
    colors: {
      "resizable-border": "color-border",
      "resizable-grip": "color-muted-foreground",
      "resizable-handle-active": "color-primary",
      "resizable-handle-hover": "color-muted-foreground",
      "resizable-ring": "color-ring",
    },
    states: {
      active: {
        "resizable-grip": { fill: "$resizable-handle-active" },
        "resizable-handle": { fill: "$resizable-handle-active" },
      },
      disabled: { "resizable-grip": UNUSABLE },
      focus: { "resizable-handle": focused("resizable") },
      hover: { "resizable-handle": { fill: "$resizable-handle-hover" } },
    },
    variants: {
      orientation: {
        vertical: {
          "resizable-grip": { height: "0.25rem", width: "1.5rem" },
          "resizable-handle": { height: "1px", width: "auto" },
          root: { height: "20rem" },
        },
      },
    },
  },
  ScrollArea: {
    base: {
      root: { height: "10rem" },
      "scroll-area-content": {
        fontSize: "0.875rem",
        gap: "0.75rem",
        padding: { right: "0.875rem" },
      },
      "scroll-area-scrollbar": { padding: "0.125rem" },
      "scroll-area-thumb": { fill: "$scroll-area-thumb", radius: ROUND },
    },
    colors: {
      "scroll-area-ring": "color-ring",
      "scroll-area-thumb": "color-border",
      "scroll-area-thumb-active": "color-foreground",
      "scroll-area-thumb-hover": "color-muted-foreground",
    },
    states: {
      active: { "scroll-area-thumb": { fill: "$scroll-area-thumb-active" } },
      focus: { "scroll-area-viewport": focused("scroll-area") },
      hover: { "scroll-area-thumb": { fill: "$scroll-area-thumb-hover" } },
    },
    variants: {
      orientation: {
        both: {
          "scroll-area-content": {
            padding: { bottom: "0.875rem", right: "0.875rem" },
          },
        },
        horizontal: {
          root: { height: "auto" },
          "scroll-area-content": {
            direction: "row",
            padding: { bottom: "0.875rem", right: 0 },
          },
        },
      },
    },
  },
};
