/**
 * What the Vibe toolbar offers for a node, and in which order. Only what the design system has:
 * a component's own variants, a text's styles, and the colour, radius, spacing and shadow tokens
 * of a container, whose padding and margin share one popover. At most two props of a component
 * show; the rest wait behind "+ n".
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { TokenFieldName } from "./node-fields.ts";

export type Control =
  | {
      readonly kind: "prop";
      readonly name: string;
      readonly options: readonly string[];
    }
  | { readonly kind: "textStyle" }
  | { readonly kind: "align" }
  | { readonly kind: "spacing" }
  /** A field of `node-fields`, which says which tokens it offers. */
  | { readonly field: TokenFieldName; readonly kind: "token" };

/** A component's props the toolbar shows before "+ n". */
export const SHOWN_PROPS = 2;

const token = (field: TokenFieldName): Control => ({ field, kind: "token" });

export const controlsOf = (
  node: DesignNode,
  variants: Readonly<Record<string, readonly string[]>> | undefined
): {
  readonly more: readonly Control[];
  readonly shown: readonly Control[];
} => {
  switch (node.type) {
    case "instance": {
      const props: Control[] = Object.entries(variants ?? {})
        .filter(([, options]) => options.length > 1)
        .map(([name, options]) => ({ kind: "prop", name, options }));
      return {
        more: props.slice(SHOWN_PROPS),
        shown: props.slice(0, SHOWN_PROPS),
      };
    }
    case "text":
      return {
        more: [],
        shown: [{ kind: "textStyle" }, token("color"), { kind: "align" }],
      };
    case "image":
      return {
        more: [],
        shown: [token("tint"), token("radius")],
      };
    // A vector's paint (ADR 0027); its radius is a number of pixels, never a token.
    case "vector":
      return {
        more: [],
        shown: [token("fill"), token("stroke")],
      };
    case "group":
      return {
        more: [],
        shown: [
          token("fill"),
          token("radius"),
          { kind: "spacing" },
          token("shadow"),
        ],
      };
    default:
      return {
        more: [],
        shown: [
          token("fill"),
          token("radius"),
          { kind: "spacing" },
          token("gap"),
          token("shadow"),
        ],
      };
  }
};

/**
 * The value a prop shows: what the node sets, else the variant a component falls back on —
 * `default` when it has one, which is cva's convention — else the first.
 */
export const propValue = (
  props: Readonly<Record<string, JsonValue>> | undefined,
  name: string,
  options: readonly string[]
): string => {
  const set = props?.[name];
  if (typeof set === "string" || typeof set === "number") {
    return String(set);
  }
  return options.includes("default") ? "default" : (options[0] ?? "");
};
