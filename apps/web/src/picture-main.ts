import { Connection } from "@ultrapaint/client-runtime/connection";
import { PICTURE_SOCKET } from "@ultrapaint/contracts/screenshots";
import { thePreview } from "./canvas/preview-module.ts";
import { servePictures } from "./picture-page.ts";
import { platform } from "./platform.ts";

// Its own socket, which follows no event: the server does not count it as an editor (ADR 0008).
servePictures(
  new Connection({
    events: [],
    url: `${platform().serverUrl}?${PICTURE_SOCKET}`,
  }),
  thePreview()
);
