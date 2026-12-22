import type {
  PictureLayers,
  ScreenshotRequest,
} from "@ultrapaint/contracts/screenshots";
import { Effect, Stream } from "effect";
import { PictureBrowser } from "../services/picture-browser.ts";
import { Screenshots } from "../services/screenshots.ts";

/** A 1×1 PNG, as a page delivers it. */
export const TINY_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/**
 * The server's browser in a test: started at once, and never stopping by itself. Its picture
 * page is `aPicturePage`, which the test opens.
 */
export const aServersBrowser = PictureBrowser.layerWith(
  Effect.succeed({ stopped: Effect.never })
);

/**
 * The server's browser's picture page (ADR 0008): it draws a tiny picture of every request it is
 * served, and keeps the requests, in order. Asked where the layers are, it says what `layersIn`
 * does, and nothing without it, as an editor that does not read them.
 */
export const aPicturePageWith = Effect.fnUntraced(function* (
  layersIn?: (request: ScreenshotRequest) => PictureLayers
) {
  const screenshots = yield* Screenshots;
  const served: ScreenshotRequest[] = [];
  yield* Effect.forkScoped(
    screenshots.pictureRequests.pipe(
      Stream.runForEach((request) =>
        Effect.suspend(() => {
          served.push(request);
          return screenshots.deliver({
            dataUrl: `data:image/png;base64,${TINY_PNG}`,
            requestId: request.requestId,
            ...(layersIn &&
              request.layers === true && { layers: layersIn(request) }),
          });
        })
      )
    ),
    { startImmediately: true }
  );
  return served;
});

/** The picture page of an editor that does not say where the layers are. */
export const aPicturePage = aPicturePageWith();
