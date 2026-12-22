/**
 * What a project's server asks of the desktop app that started it with `--picture-window` (ADR
 * 0008): a hidden window of the app's own on the editor's picture page, to draw pictures with
 * while no editor is open. Each request is one line of JSON on the server's stdout, a pipe that
 * only the app reads, so that no other program and no page can ask for a window. The app does not
 * answer: the server sees the page connect to it, or not.
 */
import { Schema } from "effect";

export const PictureWindowRequest = Schema.Struct({
  /** `open` replaces the window the server had, if any; `close` lets it go. */
  pictureWindow: Schema.Literals(["open", "close"]),
});
export type PictureWindowRequest = typeof PictureWindowRequest.Type;

const Line = Schema.fromJsonString(PictureWindowRequest);

/** The request as the line the server writes. */
export const pictureWindowLine = Schema.encodeSync(Line);

/** The request a line of the server's stdout is; none for any other line. */
export const readPictureWindowLine = Schema.decodeUnknownOption(Line);
