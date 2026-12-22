/**
 * A picture asked for, drawn with the preview (ADR 0008): by an open editor, or by the server's
 * own picture page while none is open. Both answer with this, so their pictures are the same.
 */
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type {
  ScreenshotRequest,
  ScreenshotResult,
} from "@ultrapaint/contracts/screenshots";
import { drawPicture } from "./specimens.ts";

/** What answers a request: the picture, or why there is none. */
export type PictureAnswer = Omit<ScreenshotResult, "requestId">;

/**
 * The picture asked for, the images it could not draw (ADR 0008), and with `checks` what the
 * checks measured on it (ADR 0020): the review's picture of a page; with `elements`, every element
 * of the page drawn, for the build check (ADR 0017). A drawing that throws is
 * answered with its message, so the server is not left waiting.
 */
export const answerPicture = async (
  request: ScreenshotRequest,
  designSystem: DesignSystem | null
): Promise<PictureAnswer> => {
  try {
    const {
      elements,
      findings,
      picture: dataUrl,
      undrawn,
    } = await drawPicture(request.root, designSystem, {
      canvas: request.canvas,
      height: request.height,
      measure: request.checks === true,
      mode: request.mode,
      record: request.elements === true,
      width: request.width,
      ...(request.nodeId !== undefined && { nodeId: request.nodeId }),
      ...(request.scale !== undefined && { scale: request.scale }),
      ...(request.theme !== undefined && { theme: request.theme }),
    });
    return dataUrl
      ? {
          dataUrl,
          ...(elements !== undefined && { elements }),
          ...(findings !== undefined && { findings }),
          ...(undrawn.length > 0 && { undrawn }),
        }
      : {
          problem:
            "the preview could not draw it: it did not render in time, or the node draws nothing",
        };
  } catch (error) {
    return { problem: error instanceof Error ? error.message : String(error) };
  }
};
