/**
 * A vector as an SVG file (ADR 0027): put on the clipboard as markup any design tool or code
 * editor pastes, or saved as a `.svg` file. Its paint is written as plain values, a token as the
 * design system's value, so the file draws the same wherever it goes.
 */
import type { VectorNode } from "@ultrapaint/contracts/document";
import {
  isToken,
  makeTokenResolver,
  tokenName,
} from "@ultrapaint/design-document/tokens";
import { vectorSvgFile } from "@ultrapaint/design-document/vector-svg";
import { toast } from "@/components/ui/toast";
import { frameOf } from "../canvas/editor-frame.ts";
import { useDesignSystem } from "../state/design-system.ts";
import type { Selection } from "../state/editor.ts";
import { reportError } from "../state/project.ts";
import { putOnClipboard } from "./clipboard-write.ts";
import { nodeContext, selected } from "./node-actions.ts";

/** The vector a menu acts on, when it is one. */
export const vectorAt = (target: Selection): VectorNode | null => {
  const node = selected(nodeContext(target))?.node;
  return node?.type === "vector" ? node : null;
};

/** The size a vector's file takes: its box as the frame draws it, else its own numbers. */
const sizeOf = (target: Selection, node: VectorNode) => {
  const drawn = frameOf(target.frame).measure([node.id])[node.id];
  if (drawn && drawn.width > 0 && drawn.height > 0) {
    return { height: drawn.height, width: drawn.width };
  }
  return {
    height: typeof node.height === "number" ? node.height : 24,
    width: typeof node.width === "number" ? node.width : 24,
  };
};

/** The vector's SVG file, its tokens written as their values. */
export const svgFileOf = (target: Selection, node: VectorNode) => {
  const resolver = makeTokenResolver(useDesignSystem.getState().designSystem);
  const css = (value: string | number) =>
    isToken(value)
      ? (resolver.valueOf(tokenName(value)) ?? resolver.css(value))
      : String(value);
  return `${vectorSvgFile(node, sizeOf(target, node), css)}\n`;
};

/** Copies the vector the menu acts on as SVG markup, and says so. */
export const copySvg = async (target: Selection) => {
  const node = vectorAt(target);
  if (!node) {
    return;
  }
  try {
    await putOnClipboard(
      "text/plain",
      Promise.resolve(svgFileOf(target, node))
    );
    toast.success("SVG copied");
  } catch (error) {
    reportError(error);
  }
};

/** Saves the vector the menu acts on as a `.svg` file, named as the layer. */
export const saveSvg = (target: Selection) => {
  const node = vectorAt(target);
  if (!node) {
    return;
  }
  const url = URL.createObjectURL(
    new Blob([svgFileOf(target, node)], { type: "image/svg+xml" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${node.name ?? "vector"}.svg`;
  link.click();
  URL.revokeObjectURL(url);
};
