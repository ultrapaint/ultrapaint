/**
 * The addresses of the photos under `root` whose files can hold nothing clear, for
 * `recordInBrowser` to tell what is hidden behind them (ADR 0017): a JPEG, or a WebP that says it
 * has no alpha channel, which a simple lossless one does not. It is told by how the file starts: an
 * address may name no kind of file, or another's. Only those are asked for that have a fill or a
 * shadow behind them, and the browser has them already. A file the page may not read, or not in
 * time, is left out. It runs in the page, as `recordInBrowser` does.
 */
export const opaqueInBrowser = async (
  root: Element | ShadowRoot
): Promise<string[]> => {
  const LIMIT = 300;
  const WAIT_MS = 2000;
  /** How many bytes from its start tell the kind of a file. */
  const START = 24;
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
  /** How a file starts that its address holds, read here: the page's rules may forbid a request. */
  const held = (address: string) => {
    const comma = address.indexOf(",");
    if (!address.slice(0, comma).endsWith(";base64")) {
      return [];
    }
    const letters = (START / 3) * 4;
    const body = address.slice(comma + 1, comma + 1 + 3 * letters);
    const start = decodeURIComponent(body.replaceAll(/%.?$/g, ""));
    return [...atob(start.slice(0, letters))].map(
      (byte) => byte.codePointAt(0) ?? 0
    );
  };
  /** How the file a server has at `address` starts, in time or not at all: the rest is not read. */
  const asked = async (address: string) => {
    const signal = AbortSignal.timeout(WAIT_MS);
    const late = new Promise<undefined>((resolve) => {
      signal.addEventListener("abort", () => resolve(undefined));
    });
    const answer = await Promise.race([
      fetch(address, { cache: "force-cache", signal }),
      late,
    ]);
    const reader = answer?.ok ? answer.body?.getReader() : undefined;
    const startOf = async (
      before: readonly number[]
    ): Promise<readonly number[]> => {
      const read = await Promise.race([reader?.read(), late]);
      const all = [...before, ...(read?.value?.subarray(0, START) ?? [])];
      return read?.value && all.length < START ? startOf(all) : all;
    };
    const bytes = await startOf([]);
    // What is left of it is not waited for, and nothing hangs on how it ends.
    reader?.cancel().catch(() => undefined);
    return bytes;
  };
  const isOpaque = (bytes: readonly number[]) => {
    const said = (from: number, to: number) =>
      String.fromCodePoint(...bytes.slice(from, to));
    if (said(0, 3) === "\u00FF\u00D8\u00FF") {
      return true;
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
  const read = await Promise.all(
    [...addresses].slice(0, LIMIT).map(async (address) => {
      try {
        const start = address.startsWith("data:")
          ? held(address)
          : await asked(address);
        return isOpaque(start) ? [address] : [];
      } catch {
        // The page's own rules or the file's server keep it from being read, or its address is broken.
        return [];
      }
    })
  );
  return read.flat();
};
