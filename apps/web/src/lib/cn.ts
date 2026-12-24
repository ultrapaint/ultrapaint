/**
 * The editor's `cn`: the `cn` package's merge, told the type tokens of `styles.css` (ADR 0023,
 * 0072). The tokens are one group, so a later token replaces an earlier one, `cn("font-body",
 * "font-heading-xsmall")` the heading alone, as it would replace any of Tailwind's own type
 * utilities, which the editor's theme draws nothing for. A control's and a row's heights are spacing
 * steps, so `cn("h-control", "h-full")` keeps `h-full`.
 */
import { createCn } from "cn/config";

/** The type tokens, as `styles.css` defines them. */
export const TYPE_TOKENS = [
  "heading-xxlarge",
  "heading-xlarge",
  "heading-large",
  "heading-medium",
  "heading-small",
  "heading-xsmall",
  "heading-xxsmall",
  "body-large",
  "body",
  "body-medium",
  "body-semibold",
  "body-small",
  "body-small-medium",
  "control",
  "field",
  "code",
] as const;

/** A control's heights and a row's, as `styles.css` defines them in its spacing (`h-control`). */
export const HEIGHTS = ["control", "control-sm", "control-lg", "row"] as const;

export const cn = createCn({
  extend: {
    classGroups: { "type-token": [{ font: [...TYPE_TOKENS] }] },
    conflictingClassGroups: {
      "type-token": [
        "font-family",
        "font-size",
        "font-weight",
        "leading",
        "tracking",
      ],
    },
    theme: { spacing: [...HEIGHTS] },
  },
});
