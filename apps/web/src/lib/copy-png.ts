/**
 * Copy as PNG (ADR 0174): the elements a menu acts on, pictured by their frame on the canvas, as
 * the designer sees them, at 2× (`EXPORT_SCALE`, ADR 0169), and put on the clipboard as one PNG.
 * Several are cut out as one, the smallest box holding the outermost of them. The clipboard's
 * write opens with the click, its picture a promise (`putOnClipboard`); a picture that can't be
 * drawn writes nothing.
 */
import { EXPORT_SCALE } from "@ultrapaint/contracts/screen-export";
import { toast } from "sonner";
import { frameOf } from "../canvas/editor-frame.ts";
import type { Selection } from "../state/editor.ts";
import { reportError } from "../state/project.ts";
import { putOnClipboard, takesPictures } from "./clipboard-write.ts";
import { actedOn, outermost } from "./node-actions.ts";
import { pngBytesOf } from "./png.ts";

/** Said where the clipboard takes no picture: no `ClipboardItem`, or not a secure context. */
const NO_PICTURES =
  "This browser cannot copy a picture here. Use Export screens… on the page’s menu to download PNGs.";

/** Said when the frame gives no picture: it has not drawn, or the elements draw nothing. */
const notDrawn = (count: number) =>
  `${count > 1 ? "The elements" : "The element"} could not be drawn, so nothing was copied. Show ${count > 1 ? "them" : "it"} on the canvas and try again.`;

/** Copies a picture of the elements `target`'s menu acts on, and says so. */
export const copyPng = async (target: Selection) => {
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
  const picture = frameOf(first.frame)
    .screenshot(
      nodes.map((n) => n.nodeId),
      EXPORT_SCALE
    )
    .then((drawn) => {
      const bytes = drawn && pngBytesOf(drawn.dataUrl);
      if (!bytes) {
        throw new Error(notDrawn(nodes.length));
      }
      return {
        blob: new Blob([bytes], { type: "image/png" }),
        undrawn: drawn.undrawn,
      };
    });
  try {
    await putOnClipboard(
      "image/png",
      picture.then((p) => p.blob)
    );
    const { undrawn } = await picture;
    if (undrawn.length === 0) {
      toast.success("PNG copied", { id: progress });
    } else {
      toast.warning("PNG copied", {
        description: `Some images couldn’t be drawn and are grey or clear in it: ${undrawn.join(", ")}.`,
        id: progress,
      });
    }
  } catch (error) {
    toast.dismiss(progress);
    reportError(error);
  }
};
