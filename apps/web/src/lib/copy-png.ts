/**
 * Copy as PNG (ADR 0010): the elements a menu acts on, pictured by their frame on the canvas, as
 * the designer sees them, at the scale the menu's item names (`PNG_SCALES`), and put on the
 * clipboard as one PNG. Several are cut out as one, the smallest box holding the outermost of
 * them. The clipboard's write opens with the click, its picture a promise (`putOnClipboard`); a
 * picture that can't be drawn writes nothing. The toast says the picture's size in pixels.
 */
import { toast } from "@/components/ui/toast";
import { frameOf } from "../canvas/editor-frame.ts";
import type { Selection } from "../state/editor.ts";
import { reportError } from "../state/project.ts";
import { putOnClipboard, takesPictures } from "./clipboard-write.ts";
import { facesDeclared } from "./fonts.ts";
import { type PngScale, sizeText } from "./menu-model.ts";
import { actedOn, outermost } from "./node-actions.ts";
import { pngBytesOf } from "./png.ts";

/** Said where the clipboard takes no picture: no `ClipboardItem`, or not a secure context. */
const NO_PICTURES =
  "This browser cannot copy a picture here. Use Export screens… on the page’s menu to download PNGs.";

/** Said when the frame gives no picture: it has not drawn, or the elements draw nothing. */
const notDrawn = (count: number) =>
  `${count > 1 ? "The elements" : "The element"} could not be drawn, so nothing was copied. Show ${count > 1 ? "them" : "it"} on the canvas and try again.`;

/**
 * A PNG's width and height, read from its header (`IHDR`, after the 8-byte signature and the
 * chunk's length and type); null when the bytes are too few to hold one.
 */
const sizeOf = (bytes: Uint8Array<ArrayBuffer>) => {
  if (bytes.length < 24) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { height: view.getUint32(20), width: view.getUint32(16) };
};

/**
 * Copies a picture of the elements `target`'s menu acts on, at `scale` image pixels to a CSS
 * pixel, and says so.
 */
export const copyPng = async (target: Selection, scale: PngScale) => {
  const nodes = outermost(actedOn(target));
  const [first] = nodes;
  if (!first) {
    return;
  }
  if (!takesPictures()) {
    reportError(new Error(NO_PICTURES));
    return;
  }
  const progress = toast.loading("Drawing the PNG…");
  // Asked now, in the click: the write opens before it is drawn.
  const picture = facesDeclared()
    .then(() =>
      frameOf(first.frame).screenshot(
        nodes.map((n) => n.nodeId),
        scale
      )
    )
    .then((drawn) => {
      const bytes = drawn && pngBytesOf(drawn.dataUrl);
      if (!bytes) {
        throw new Error(notDrawn(nodes.length));
      }
      return {
        blob: new Blob([bytes], { type: "image/png" }),
        size: sizeOf(bytes),
        undrawn: drawn.undrawn,
      };
    });
  try {
    await putOnClipboard(
      "image/png",
      picture.then((p) => p.blob)
    );
    const picked = await picture;
    const { undrawn } = picked;
    const size = picked.size && `${sizeText(picked.size)} px`;
    if (undrawn.length === 0) {
      toast.success("PNG copied", {
        ...(size && { description: size }),
        id: progress,
      });
    } else {
      const missing = `Some images couldn’t be drawn and are grey or clear in it: ${undrawn.join(", ")}.`;
      toast.warning("PNG copied", {
        description: size ? `${size}. ${missing}` : missing,
        id: progress,
      });
    }
  } catch (error) {
    toast.dismiss(progress);
    reportError(error);
  }
};
