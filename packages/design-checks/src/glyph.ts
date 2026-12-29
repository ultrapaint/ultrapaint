/**
 * What the picture an element shows is drawn from, for the build check to tell one icon from
 * another (ADR 0017).
 */

/**
 * What a picture is drawn from: each of these that its element, its file or its styles tell. Its
 * colour is none of them: an icon in another colour is the same picture.
 */
export interface Glyph {
  /** What part of its file shows, where its styles show no more than a part: a sheet's icon. */
  readonly at?: string;
  /** The name of its file, or a digest of the address that holds it. */
  readonly file?: string;
  /** A digest of the shapes of an SVG, inline or in a file that was read. */
  readonly shape?: string;
  /** The sign its styles write. */
  readonly sign?: string;
  /** How it is turned or mirrored, by its own styles and by what holds it; absent when upright. */
  readonly turn?: string;
}

/** Tags of elements that are a picture themselves, whatever box they draw. */
export const PICTURES: ReadonlySet<string> = new Set([
  "audio",
  "canvas",
  "embed",
  "iframe",
  "img",
  "object",
  "svg",
  "video",
]);

/** Whether an element is a picture: an icon, an image, a drawing or a control. */
export const isPicture = (e: {
  readonly cutOut?: true;
  readonly picture?: true;
  readonly tag: string;
}) => e.cutOut === true || e.picture === true || PICTURES.has(e.tag);

/** What a bundler puts in a name: a word as long has no digit in it, and no second capital. */
const DIGEST = /^[-.](?=.*(\d|[A-Z].*[A-Z]))[\w-]{8,}$/;

/** Whether `built` is the file named `drawn`, or that file with a bundler's digest in its name. */
const isSameFile = (built: string, drawn: string) => {
  // Most files are another by their length alone, and a page of photos compares each with each.
  if (built.length <= drawn.length) {
    return built === drawn;
  }
  const dot = drawn.lastIndexOf(".");
  const [stem, ending] = [drawn.slice(0, dot), drawn.slice(dot)];
  return (
    dot > 0 &&
    built.startsWith(stem) &&
    built.endsWith(ending) &&
    DIGEST.test(built.slice(stem.length, -ending.length))
  );
};

/**
 * Whether the build's picture is surely the design's: one drawing, whatever draws it, in one turn.
 * Two that cannot be compared, a photo beside an inline drawing, are not.
 */
export const isSamePicture = (
  built: Glyph | undefined,
  drawn: Glyph | undefined
): boolean => {
  if (!(built && drawn) || built.turn !== drawn.turn) {
    return false;
  }
  if (
    built.at !== undefined &&
    drawn.at !== undefined &&
    built.at !== drawn.at
  ) {
    return false;
  }
  if (built.shape !== undefined && drawn.shape !== undefined) {
    return built.shape === drawn.shape;
  }
  if (built.file !== undefined && drawn.file !== undefined) {
    return isSameFile(built.file, drawn.file);
  }
  return built.sign !== undefined && built.sign === drawn.sign;
};

/**
 * Whether the build's picture is not the design's, as far as the two can be compared: two drawings,
 * two files or two parts of one. One turned another way may be the same in another state.
 */
export const isOtherPicture = (
  built: Glyph | undefined,
  drawn: Glyph | undefined
): boolean => {
  if (!(built && drawn)) {
    return false;
  }
  const canCompare = (["shape", "file", "sign"] as const).some(
    (by) => built[by] !== undefined && drawn[by] !== undefined
  );
  return canCompare && !isSamePicture({ ...built, turn: drawn.turn }, drawn);
};

/**
 * Whether nothing but the names of their files tells the two apart. One photo may be in both: in
 * two sizes, as the one shown where there is none, or in a light and a dark version.
 */
export const isToldByName = (
  built: Glyph | undefined,
  drawn: Glyph | undefined
): boolean =>
  built?.file !== undefined &&
  drawn?.file !== undefined &&
  !isSameFile(built.file, drawn.file) &&
  (built.shape === undefined || drawn.shape === undefined);

/**
 * The source of each SVG file the page draws under `root`, by its address, for `recordInBrowser`
 * to tell what it draws: a design's icon is a file where a build's is often inline. A file the
 * page may not read, or not in time, is left out and told by its name. It runs in the page, as
 * `recordInBrowser` does.
 */
export const drawingsInBrowser = async (
  root: Element | ShadowRoot
): Promise<Record<string, string>> => {
  const LIMIT = 300;
  const WAIT_MS = 2000;
  /** The most letters a file has that is read as an icon. */
  const LONGEST = 500_000;
  const addresses = new Set<string>();
  const add = (address: string) => {
    if (/^data:image\/svg|\.svg\b/gi.test(address)) {
      addresses.add(address);
    }
  };
  for (const el of root.querySelectorAll("*")) {
    if (el instanceof HTMLImageElement) {
      add(el.currentSrc || el.src);
    }
    for (const side of [undefined, "::before", "::after"]) {
      const { backgroundImage, content, maskImage } = getComputedStyle(
        el,
        side
      );
      const drawn = `${maskImage} ${backgroundImage} ${content}`;
      for (const url of drawn.match(/url\("[^"\\]*(\\.[^"\\]*)*"\)/g) ?? []) {
        add(url.slice(5, -2).replaceAll(/\\(.)/g, "$1"));
      }
    }
  }
  /** What an address that holds its file says, read here: the page's rules may forbid a request. */
  const held = (address: string) => {
    const comma = address.indexOf(",");
    const body = address.slice(comma + 1);
    if (!address.slice(0, comma).endsWith(";base64")) {
      return decodeURIComponent(body.replaceAll(/%(?![\da-f]{2})/gi, "%25"));
    }
    const bytes = atob(decodeURIComponent(body));
    return new TextDecoder().decode(
      Uint8Array.from(bytes, (byte) => byte.codePointAt(0) ?? 0)
    );
  };
  /** What a file's server answers in time, whether or not the page's own `fetch` heeds the signal. */
  const asked = (address: string) => {
    const signal = AbortSignal.timeout(WAIT_MS);
    const late = new Promise<string>((resolve) => {
      signal.addEventListener("abort", () => resolve(""));
    });
    const answered = fetch(address, { signal }).then((answer) =>
      answer.ok ? answer.text() : ""
    );
    return Promise.race([answered, late]);
  };
  const read = await Promise.all(
    [...addresses].slice(0, LIMIT).map(async (address) => {
      try {
        const source = address.startsWith("data:")
          ? held(address)
          : await asked(address);
        return [address, source] as const;
      } catch {
        // The page's own rules or the file's server keep it from being read, or its address is broken.
        return [address, ""] as const;
      }
    })
  );
  return Object.fromEntries(
    read.filter(([, { length }]) => length > 0 && length <= LONGEST)
  );
};
