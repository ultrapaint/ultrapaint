/**
 * The preview the editor draws its frames with (ADR 0015): the editor's system components, on
 * ui-sdk, drawn by the editor's own React in every frame. Nothing is loaded from the repository: a
 * project with no code at all draws the same.
 */

import layerCss from "@ui-sdk/core/layer.css?inline";
import { REMOTE_FILE_ROUTE } from "@ultrapaint/contracts/screenshots";
import { createPreview } from "@ultrapaint/preview-core/frame";
import type { Preview } from "@ultrapaint/preview-core/preview";
import { renderToCanvas } from "@ultrapaint/renderer-react/render";
import { SYSTEM_COMPONENTS_CSS } from "@ultrapaint/system-components/look";
import { serverAddress } from "../platform.ts";
import { previewLoaded } from "./from-frame.ts";

/**
 * Where the server answers which file an image of a canvas is: on its own address, as the app's
 * own editor is served elsewhere (ADR 0005).
 */
export const assetsAddress = () => serverAddress("/api/asset");

let preview: Preview | null = null;

/** The one preview of the editor's page, made the first time it is asked for: what draws outside React (pictures, the look) asks for it here. */
export const thePreview = (): Preview => {
  if (!preview) {
    preview = createPreview(renderToCanvas, {
      assets: assetsAddress(),
      // The document's stylesheets reach no frame: ui-sdk's own rules go in with the look.
      css: `${layerCss}\n${SYSTEM_COMPONENTS_CSS}`,
      remoteFiles: serverAddress(REMOTE_FILE_ROUTE),
      theme: "light",
    });
    previewLoaded(preview);
  }
  return preview;
};

/** The preview the frames draw with. */
export const usePreview = (): Preview => thePreview();
