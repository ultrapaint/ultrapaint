import { type Look, pad } from "../looks-kit.ts";

export const NAVIGATION_LOOKS: Readonly<Record<string, Look>> = {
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
};
