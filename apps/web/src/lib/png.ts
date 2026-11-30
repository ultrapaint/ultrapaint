/**
 * A PNG as the preview pictures one, a data URL, and the bytes it holds: decoded here, since
 * `fetch(dataUrl)` is refused in the desktop app, whose pages connect to their own servers only
 * (ADR 0100).
 */

const PNG_DATA_URL = "data:image/png;base64,";

/** A PNG data URL's bytes; null for anything else. */
export const pngBytesOf = (dataUrl: string): Uint8Array<ArrayBuffer> | null =>
  dataUrl.startsWith(PNG_DATA_URL)
    ? Uint8Array.from(atob(dataUrl.slice(PNG_DATA_URL.length)), (c) =>
        c.charCodeAt(0)
      )
    : null;
