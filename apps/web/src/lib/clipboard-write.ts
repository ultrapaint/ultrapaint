/**
 * The clipboard's write for what an element's menu copies (Copy as, ADR 0150 and 0174), opened
 * while the click's gesture holds: a browser that asks for the gesture (Safari) would refuse a
 * write made once the content is ready. The write opens at once with a `ClipboardItem` whose
 * content is a promise; content that fails takes the whole write down, so nothing half written
 * reaches the clipboard.
 */

/** Said when the browser refuses the write: the editor's window lost focus, or no permission. */
export const CLIPBOARD_REFUSED =
  "The browser refused the clipboard, so nothing was copied. Click in the editor and try again.";

/** The clipboard, where it takes an item of any type: Clipboard API, in a secure context. */
const itemClipboard = () => {
  const clipboard = navigator.clipboard as Clipboard | undefined;
  return clipboard?.write && typeof ClipboardItem !== "undefined"
    ? clipboard
    : null;
};

/** Whether the clipboard takes a picture here; text has a fallback, a picture none. */
export const takesPictures = () => itemClipboard() !== null;

/** Waits for the write, a refusal turned into `CLIPBOARD_REFUSED`. */
const writeOrRefuse = async (write: Promise<void>) => {
  try {
    await write;
  } catch (cause) {
    throw new Error(CLIPBOARD_REFUSED, { cause });
  }
};

/**
 * The clipboard's write opened now, holding `type`, whatever `content` settles to. Content that
 * fails is the failure reported; only text falls back to `writeText` without `ClipboardItem`.
 */
export const putOnClipboard = async (
  type: "image/png" | "text/plain",
  content: Promise<Blob | string>
) => {
  // A content that failed is reported once, by the `await content` below, whatever the write
  // does first: never left unhandled.
  content.catch(() => undefined);
  const clipboard = itemClipboard();
  if (clipboard) {
    const blob = content.then((c) =>
      typeof c === "string" ? new Blob([c], { type }) : c
    );
    // The clipboard reads it, or it fails with the content: handled either way.
    blob.catch(() => undefined);
    const written = clipboard.write([new ClipboardItem({ [type]: blob })]);
    // The write fails with the content: the content's failure is the one reported.
    written.catch(() => undefined);
    await content;
    await writeOrRefuse(written);
    return;
  }
  const held = await content;
  const plain = navigator.clipboard as Clipboard | undefined;
  if (!(plain && typeof held === "string")) {
    throw new Error(
      "This browser cannot use the clipboard here, so nothing was copied."
    );
  }
  await writeOrRefuse(plain.writeText(held));
};
