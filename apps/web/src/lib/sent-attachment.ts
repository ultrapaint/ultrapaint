/**
 * What a sent prompt had attached, read back from the label its transcript keeps (ADR 0019): a
 * page's file, a layer with the page it is on, a picture, a file, or a pick from a board of the
 * design system. A picture is kept as its file, which the chat shows (`sentPictureUrl`).
 */
import { SENT_PICTURE_ROUTE } from "@ultrapaint/contracts/threads";
import { pageNameOf } from "@ultrapaint/shared/route";
import { serverAddress } from "../platform.ts";

export type SentKind = "file" | "image" | "layer" | "page" | "pick";

interface SentAttachment {
  readonly kind: SentKind;
  readonly name: string;
}

const PAGE_FILE = ".page.json";
const IMAGE = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i;
const FILE = /\.[a-z0-9]{1,8}$/i;
/** A layer's name, then the document it is in; a name may hold an @ of its own. */
const LAYER = /^(.+) @ [^@]*\.json$/;

const baseOf = (path: string) => path.split("/").at(-1) ?? path;

export const sentAttachment = (label: string): SentAttachment => {
  const layer: RegExpExecArray | null = LAYER.exec(label);
  if (layer) {
    return { kind: "layer", name: layer[1] ?? label };
  }
  if (label.endsWith(PAGE_FILE)) {
    return { kind: "page", name: pageNameOf(label) };
  }
  if (IMAGE.test(label) || label.endsWith(" screenshot")) {
    return { kind: "image", name: baseOf(label) };
  }
  return FILE.test(label)
    ? { kind: "file", name: baseOf(label) }
    : { kind: "pick", name: label };
};

/** Where a picture sent with a prompt is drawn from: the editor's server, which kept its file. */
export const sentPictureUrl = (threadId: string, file: string) =>
  serverAddress(
    `${SENT_PICTURE_ROUTE}?${new URLSearchParams({ file, thread: threadId })}`
  );
