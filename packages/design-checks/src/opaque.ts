/**
 * The addresses of the photos under `root` whose files can hold nothing clear, for
 * `recordInBrowser` to tell what is hidden behind them (ADR 0017): a JPEG, a WebP that says it has
 * no alpha channel, which a simple lossless one does not, or a PNG whose first 64 KB say that it has
 * neither one nor a clear colour and is not animated. It is told by how the file starts: an address
 * may name no kind of file, or another's. Only those are asked for that have a fill or a shadow
 * behind them, and the browser has them already. A file the page may not read, or not in time, is
 * left out. It runs in the page, as `recordInBrowser` does.
 */
export const opaqueInBrowser = async (
  root: Element | ShadowRoot
): Promise<string[]> => {
  const LIMIT = 300;
  const WAIT_MS = 2000;
  /** How many bytes from its start tell the kind of a file. */
  const START = 26;
  /** Within how many a PNG has to come to its image data, to be sure of what it holds. */
  const PNG_START = 65_536;
  const hasBehind = ({
    backgroundColor,
    backgroundImage,
    boxShadow,
  }: CSSStyleDeclaration) =>
    !/^(transparent|rgba\(.*, 0\))$/g.test(backgroundColor) ||
    backgroundImage.includes("gradient") ||
    boxShadow.includes("inset");
  /** Whether an image, or a box no larger inside its border, has something behind the picture. */
  const isLaidOnSome = (el: Element) => {
    const { height, width } = el.getBoundingClientRect();
    for (let at: Element | null = el; at; at = at.parentElement) {
      const box = at.getBoundingClientRect();
      const style = getComputedStyle(at);
      const across =
        Number.parseFloat(style.borderLeftWidth) +
        Number.parseFloat(style.borderRightWidth);
      const down =
        Number.parseFloat(style.borderTopWidth) +
        Number.parseFloat(style.borderBottomWidth);
      if (box.width > width + across + 1 || box.height > height + down + 1) {
        return false;
      }
      if (hasBehind(style)) {
        return true;
      }
      if (at === root) {
        return false;
      }
    }
    return false;
  };
  const addresses = new Set<string>();
  for (const el of root.querySelectorAll("*")) {
    if (el instanceof HTMLImageElement) {
      if (isLaidOnSome(el)) {
        addresses.add(el.currentSrc || el.src);
      }
      continue;
    }
    const { backgroundImage } = getComputedStyle(el);
    if (backgroundImage.includes("url(") && isLaidOnSome(el)) {
      for (const url of backgroundImage.match(
        /url\("[^"\\]*(\\.[^"\\]*)*"\)/g
      ) ?? []) {
        addresses.add(url.slice(5, -2).replaceAll(/\\(.)/g, "$1"));
      }
    }
  }
  /**
   * Whether a PNG that starts with `bytes` can hold nothing clear, which its colour type and the
   * parts before its image data say: undefined where they do not come to that. An animated one may
   * be clear between its pictures.
   */
  const isOpaquePng = (bytes: Uint8Array) => {
    const { buffer, byteOffset, length } = bytes;
    const view = new DataView(buffer, byteOffset, length);
    const [GREY, COLOUR, PALETTE] = [0, 2, 3];
    if (
      String.fromCodePoint(...bytes.subarray(12, 16)) !== "IHDR" ||
      ![GREY, COLOUR, PALETTE].includes(view.getUint8(25))
    ) {
      return false;
    }
    // Each part has its length, its name, as many bytes as it says, and a sum of 4.
    for (let at = 8; at + 8 <= length; at += view.getUint32(at) + 12) {
      const name = String.fromCodePoint(...bytes.subarray(at + 4, at + 8));
      if (name === "IDAT") {
        return true;
      }
      if (name === "tRNS" || name === "acTL") {
        return false;
      }
    }
  };
  /** Whether a file that starts with `bytes` can hold nothing clear: undefined where more would tell. */
  const isOpaque = (bytes: Uint8Array) => {
    if (bytes.length < START) {
      return;
    }
    const said = (from: number, to: number) =>
      String.fromCodePoint(...bytes.subarray(from, to));
    if (said(0, 3) === "\u00FF\u00D8\u00FF") {
      return true;
    }
    if (said(0, 8) === "\u0089PNG\r\n\u001A\n") {
      return isOpaquePng(bytes);
    }
    // A WebP says in its extended header whether it has an alpha channel, and a simple one has none.
    const ALPHA = 16;
    return (
      said(0, 4) === "RIFF" &&
      said(8, 12) === "WEBP" &&
      (said(12, 16) === "VP8 " ||
        (said(12, 16) === "VP8X" &&
          Math.floor((bytes[20] ?? ALPHA) / ALPHA) % 2 === 0))
    );
  };
  /** The same of a file its address holds, read here: the page's rules may forbid a request. */
  const isHeldOpaque = (address: string) => {
    const comma = address.indexOf(",");
    if (!address.slice(0, comma).endsWith(";base64")) {
      return false;
    }
    const isOpaqueBy = (most: number) => {
      const letters = Math.ceil(most / 3) * 4;
      const body = address.slice(comma + 1, comma + 1 + 3 * letters);
      // It may be written in lines.
      const start = decodeURIComponent(body.replaceAll(/%.?$/g, "")).replaceAll(
        /\s/g,
        ""
      );
      const whole = Math.min(letters, start.length - (start.length % 4));
      return isOpaque(
        Uint8Array.from(
          atob(start.slice(0, whole)),
          (byte) => byte.codePointAt(0) ?? 0
        ).subarray(0, most)
      );
    };
    // Few files need more than 1 KB to tell, and there may be hundreds.
    return isOpaqueBy(1024) ?? isOpaqueBy(PNG_START);
  };
  /** The same of the file a server has at `address`, in time or not at all: the rest is not read. */
  const isServedOpaque = async (address: string) => {
    const signal = AbortSignal.timeout(WAIT_MS);
    const late = new Promise<undefined>((resolve) => {
      signal.addEventListener("abort", () => resolve(undefined));
    });
    const answer = await Promise.race([
      fetch(address, { cache: "force-cache", signal }),
      late,
    ]);
    const reader = answer?.ok ? answer.body?.getReader() : undefined;
    const isOpaqueAfter = async (
      before: Uint8Array
    ): Promise<boolean | undefined> => {
      const read = await Promise.race([reader?.read(), late]);
      if (!read?.value) {
        return;
      }
      const part = read.value.subarray(0, PNG_START - before.length);
      const all = new Uint8Array(before.length + part.length);
      all.set(before);
      all.set(part, before.length);
      const isSolid = isOpaque(all);
      return isSolid === undefined && all.length < PNG_START
        ? isOpaqueAfter(all)
        : isSolid;
    };
    const isSolid = await isOpaqueAfter(new Uint8Array());
    // What is left of it is not waited for, and nothing hangs on how it ends.
    reader?.cancel().catch(() => undefined);
    return isSolid;
  };
  const read = await Promise.all(
    [...addresses].slice(0, LIMIT).map(async (address) => {
      try {
        const isSolid = address.startsWith("data:")
          ? isHeldOpaque(address)
          : await isServedOpaque(address);
        return isSolid ? [address] : [];
      } catch {
        // The page's own rules or the file's server keep it from being read, or its address is broken.
        return [];
      }
    })
  );
  return read.flat();
};
