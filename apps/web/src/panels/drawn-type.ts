/**
 * The type a text is drawn in where nothing on it sets it: what its frame's page, its components
 * and the browser give it, for its fields to show in place of the value they do not have.
 */
import type { TextStyleSetting } from "@ultrapaint/contracts/design-system";
import { useCallback, useSyncExternalStore } from "react";
import { elementOf, frameRoot } from "../animations/drawn.ts";
import { frameOf } from "../canvas/editor-frame.ts";
import { sharedValue, shownAs } from "../lib/shared-value.ts";
import { usualName } from "../lib/token-options.tsx";

type Drawn = Partial<Record<TextStyleSetting | "color", string>>;

const NOTHING: Drawn = {};

/** A number as a field writes it: two decimals at the most. */
const short = (value: number) => String(Math.round(value * 100) / 100);

/** A length against the text's size, as line height and tracking are written: `1.5`, `-0.02em`. */
const ratio = (length: string, size: number) =>
  size > 0 ? Number.parseFloat(length) / size : 0;

/** What a text's computed style says, each setting as its field writes it. */
export const typeOf = (
  style: Pick<
    CSSStyleDeclaration,
    | "color"
    | "fontFamily"
    | "fontSize"
    | "fontWeight"
    | "letterSpacing"
    | "lineHeight"
  >
): Drawn => {
  const size = Number.parseFloat(style.fontSize);
  const [family = ""] = style.fontFamily.split(",");
  const tracking = ratio(style.letterSpacing, size);
  return {
    color: style.color,
    font: family.trim().replaceAll(/["']/g, ""),
    lineHeight:
      style.lineHeight === "normal"
        ? "Auto"
        : short(ratio(style.lineHeight, size)),
    size: short(size),
    // Normal tracking is no length, and none at all.
    tracking: tracking ? `${short(tracking)}em` : "0",
    weight: usualName("fontWeight", style.fontWeight),
  };
};

/** What several texts are drawn in: a setting they differ in is `Mixed`. */
const sharedType = (types: readonly Drawn[]): Drawn => {
  const [first] = types;
  if (!first) {
    return NOTHING;
  }
  const shared = Object.keys(first).map((key) => {
    const { placeholder, value } = shownAs(
      sharedValue(types.map((type) => type[key as keyof Drawn]))
    );
    return [key, value ?? placeholder];
  });
  return Object.fromEntries(shared);
};

const read = (frame: string, ids: readonly string[]): Drawn => {
  const root = frameRoot(frame);
  return sharedType(
    ids.flatMap((id) => {
      const element = root && elementOf(root, id);
      return element ? [typeOf(getComputedStyle(element))] : [];
    })
  );
};

/** What the texts are drawn in in their frame, read again each time it draws them. */
export const useDrawnType = (frame: string, ids: readonly string[]): Drawn => {
  const subscribe = useCallback(
    (changed: () => void) =>
      frameOf(frame).listen({ ready: changed, rendered: changed }),
    [frame]
  );
  // As text, which is the same one while the texts are drawn the same.
  const drawn = useSyncExternalStore(subscribe, () =>
    JSON.stringify(read(frame, ids))
  );
  return JSON.parse(drawn) as Drawn;
};
