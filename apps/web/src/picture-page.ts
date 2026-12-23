/**
 * The server's own picture page (ADR 0008): what the server's browser shows while no editor is
 * open, the desktop app's picture window included. It draws each picture the server serves it with the code an editor draws with, in
 * the design's look as the server has it then, and answers with `screenshots.deliver`. It follows
 * no event, so it is never sent an editor's requests.
 */
import type { Connection } from "@ultrapaint/client-runtime/connection";
import { componentsIn } from "@ultrapaint/contracts/components";
import type { Preview } from "@ultrapaint/preview-core/preview";
import { designCss } from "@ultrapaint/system-components/look";
import { answerPicture } from "./canvas/picture-answer.ts";
import { provideCanvasDefaults } from "./canvas/specimens.ts";
import { loadFonts } from "./lib/fonts.ts";

type PictureConnection = Pick<Connection, "follow" | "request">;

/**
 * Draws the pictures `connection` is served, one at a time, until what it returns is called. The
 * look is read again for each and set on `preview` only when it changed: setting it draws every
 * frame again.
 */
export const servePictures = (
  connection: PictureConnection,
  preview: Pick<Preview, "setLook">
): (() => void) => {
  provideCanvasDefaults(async (canvas) =>
    canvas === ""
      ? undefined
      : (await connection.request("canvas.get", { canvas })).defaults
  );
  let lookKey: string | null = null;
  /** The design system now, its look set on the preview when it changed. */
  const lookNow = async () => {
    const [{ designSystem, faceRules, faces }, { components: entries }] =
      await Promise.all([
        connection.request("designSystem.get", undefined),
        connection.request("components.list", undefined),
      ]);
    const key = JSON.stringify([designSystem, entries]);
    if (key !== lookKey) {
      const components = componentsIn(entries);
      preview.setLook({ components, css: designCss(components, designSystem) });
      lookKey = key;
    }
    // Every time: a face's source may be had now with the design system as it was.
    loadFonts(designSystem, faces, faceRules);
    return designSystem;
  };
  let queue: Promise<unknown> = Promise.resolve();
  return connection.follow("pictures.serve", () => undefined, {
    onError: (error) => console.error("[ultrapaint] pictures", error),
    onItem: (request) => {
      queue = queue
        .then(lookNow)
        .then((designSystem) => answerPicture(request, designSystem))
        .catch((error: unknown) => ({
          problem: error instanceof Error ? error.message : String(error),
        }))
        .then((answer) =>
          connection.request("screenshots.deliver", {
            requestId: request.requestId,
            ...answer,
          })
        )
        // The request is gone when the server stopped waiting; there is nobody left to tell.
        .catch(() => undefined);
    },
  });
};
