/**
 * Where a design system's face is had (ADR 0013): a font's `source` names a Google Fonts
 * stylesheet, a package installed in the project (`@fontsource-variable/figtree`), or a file of
 * the repository, from its root: the face itself (`.woff2`, `.woff`, `.ttf`, `.otf`) or a
 * stylesheet whose `@font-face` rules declare it. The editor links a Google Fonts stylesheet as it
 * is, and asks the server for the others at `GET /api/font?source=&file=` (`FONT_ROUTE`), since
 * nothing of the repository is loaded into the editor's page otherwise (ADR 0008).
 */

export const FONT_ROUTE = "/api/font";

export type FontSource =
  | { readonly kind: "google"; readonly url: string }
  | {
      readonly kind: "package";
      readonly name: string;
      /** The stylesheet inside it the source names (`400.css`); empty for its main one. */
      readonly stylesheet: string;
    }
  | { readonly kind: "file"; readonly path: string };

const GOOGLE_RE = /^https:\/\/fonts\.googleapis\.com\/css2?\?/;
const STYLESHEET_TYPE = "text/css; charset=utf-8";

/** The content type of the files a source is had from, by extension: a face's, a stylesheet's. */
const FONT_FILE_TYPES: Readonly<Record<string, string>> = {
  ".css": STYLESHEET_TYPE,
  ".otf": "font/otf",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

/** A face's or a stylesheet's content type, by the file's extension; undefined for any other file. */
export const fontFileType = (file: string): string | undefined => {
  const dot = file.lastIndexOf(".");
  return dot === -1
    ? undefined
    : FONT_FILE_TYPES[file.slice(dot).toLowerCase()];
};

/** Whether the file is a stylesheet, by its extension. */
export const isStylesheet = (file: string): boolean =>
  fontFileType(file) === STYLESHEET_TYPE;

/** Whether the file is a face's own, by its extension. */
const isFaceFile = (file: string): boolean =>
  fontFileType(file)?.startsWith("font/") === true;
/** An npm package's name, scoped or not, and what follows it. */
const PACKAGE_RE =
  /^((?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*)(?:\/([^\s?#]+))?$/i;
const SCOPED_RE = /^@/;
const SCHEME_RE = /^[a-z][\w+.-]*:/i;

/** What a font's `source` names, or null when it is none of the kinds the editor loads. */
export const fontSourceOf = (source: string): FontSource | null => {
  if (GOOGLE_RE.test(source)) {
    return { kind: "google", url: source };
  }
  // Another address on the web is no file of the repository's, nor a package.
  if (SCHEME_RE.test(source)) {
    return null;
  }
  // An unscoped name with a file's extension is a file of the repository (`fonts/Brand.woff2`);
  // a scoped one is always a package's.
  const scoped = SCOPED_RE.test(source);
  if (!scoped && fontFileType(source) !== undefined) {
    return { kind: "file", path: source };
  }
  const named: RegExpExecArray | null = PACKAGE_RE.exec(source);
  if (named === null) {
    return null;
  }
  const [, name = "", stylesheet = ""] = named;
  // A package that is a word with no mark of one (`system`) is told from a word by its dash or
  // scope, as every font package is named (`typeface-lato`, `@fontsource/inter`).
  if (!(scoped || name.includes("-"))) {
    return null;
  }
  if (stylesheet !== "" && !isStylesheet(stylesheet)) {
    return null;
  }
  return { kind: "package", name, stylesheet };
};

const CSS_MARK_RE = /['()]/g;

/** Written for a `url()`: a folder's `(` or `'` would end it for what draws a picture. */
const encoded = (text: string) =>
  encodeURIComponent(text).replace(
    CSS_MARK_RE,
    (mark) => `%${mark.charCodeAt(0).toString(16)}`
  );

/** Where the editor asks the server for a source, or for a file inside it (`file`). */
export const fontAddress = (source: string, file?: string): string =>
  `${FONT_ROUTE}?source=${encoded(source)}${
    file === undefined ? "" : `&file=${encoded(file)}`
  }`;

/**
 * The address of a file an `@font-face` rule of a stylesheet of the repository names, with the
 * rule's id (`FaceRule`) as its fragment: the id is never sent, and the browser keeps it in the
 * rule, so the editor finds there the rule the server speaks of.
 */
export const ruleAddress = (source: string, id: string): string =>
  `${fontAddress(source)}#rule-${id}`;

const RULE_ID_RE = /\/api\/font\?[^"')\s]*#rule-([0-9a-z]+)/;

/** The id of an `@font-face` rule as served; null for one that names no file of the repository. */
export const ruleIdOf = (rule: string): string | null => {
  const named: RegExpExecArray | null = RULE_ID_RE.exec(rule);
  return named?.[1] ?? null;
};

/** Whether a file of the repository is the face itself, which the editor declares on its own. */
export const isFaceFileSource = (source: FontSource): boolean =>
  source.kind === "file" && isFaceFile(source.path);

const COMMENT_RE = /\/\*[\s\S]*?\*\//g;
const FACE_RULE_RE = /@font-face\s*\{[^}]*\}/g;
const FAMILY_RE = /font-family\s*:\s*([^;}]+)/i;

/** A stylesheet's `@font-face` rules, its comments left out. */
export const faceRulesOf = (css: string): string[] =>
  [...css.replace(COMMENT_RE, "").matchAll(FACE_RULE_RE)].map(([rule]) => rule);

/** The face an `@font-face` rule declares, lowercased; null for one that names none. */
const faceDeclaredBy = (rule: string): string | null => {
  const family: RegExpExecArray | null = FAMILY_RE.exec(rule);
  return family?.[1] === undefined
    ? null
    : (faceOf(family[1])?.toLowerCase() ?? null);
};

/** The faces a stylesheet's `@font-face` rules declare, lowercased. */
export const facesDeclaredIn = (css: string): Set<string> =>
  new Set(
    faceRulesOf(css).flatMap((rule) => {
      const face = faceDeclaredBy(rule);
      return face === null ? [] : [face];
    })
  );

/** A stylesheet's `@font-face` rules that declare `face`, whatever its case. */
export const rulesDeclaring = (css: string, face: string): string[] =>
  faceRulesOf(css).filter(
    (rule) => faceDeclaredBy(rule) === face.toLowerCase()
  );

const PLUS_RE = /\+/g;

/** A query's value as a form writes it: `+` a space, `%xx` its character; as it is if malformed. */
const formValue = (value: string): string => {
  const spaced = value.replace(PLUS_RE, " ");
  try {
    return decodeURIComponent(spaced);
  } catch {
    // A `%` with no character after it: the value as written.
    return spaced;
  }
};

/** The families a Google Fonts stylesheet's address loads (`family=`, `|` apart in `css`), lowercased. */
export const googleFamiliesOf = (url: string): string[] => {
  const query = url.includes("?") ? (url.split("?")[1] ?? "") : "";
  return (
    query
      .split("#")[0]
      ?.split("&")
      .filter((param) => param.startsWith("family="))
      .flatMap((param) => formValue(param.slice("family=".length)).split("|"))
      .map((family) => (family.split(":")[0] ?? "").trim().toLowerCase()) ?? []
  );
};

/** A font-family list's families, each unquoted, in order. */
const familiesOf = (value: string): string[] => {
  const families: string[] = [];
  let current = "";
  let quote: string | null = null;
  for (const char of value) {
    if (quote) {
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ",") {
      families.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  families.push(current.trim());
  return families.filter((family) => family !== "");
};

/** The face a font's value names first, as `@font-face` declares it; null for no family. */
export const faceOf = (value: string): string | null =>
  familiesOf(value)[0] ?? null;

/**
 * Faces drawn without a source: CSS's generic families, the system's own, and the faces macOS or
 * Windows ship, which a font names as the platform's own (`Menlo` before `Consolas`). Any other
 * face is drawn in a fallback where it is not installed.
 */
const SYSTEM_FACES = new Set(
  [
    "serif",
    "sans-serif",
    "monospace",
    "cursive",
    "fantasy",
    "math",
    "emoji",
    "fangsong",
    "system-ui",
    "ui-serif",
    "ui-sans-serif",
    "ui-monospace",
    "ui-rounded",
    "-apple-system",
    "BlinkMacSystemFont",
    "Arial",
    "Helvetica",
    "Helvetica Neue",
    "Times",
    "Times New Roman",
    "Georgia",
    "Courier",
    "Courier New",
    "Verdana",
    "Tahoma",
    "Trebuchet MS",
    "Segoe UI",
    "Segoe UI Variable",
    "Segoe UI Emoji",
    "Apple Color Emoji",
    "Noto Color Emoji",
    "SF Pro",
    "SF Pro Display",
    "SF Pro Text",
    "SF Mono",
    "Menlo",
    "Monaco",
    "Consolas",
    "Lucida Console",
    "Cascadia Code",
    "Cascadia Mono",
  ].map((face) => face.toLowerCase())
);

/** Whether a font's value needs a source to be drawn the same everywhere: its first face is no system's. */
export const needsSource = (value: string): boolean => {
  const face = faceOf(value);
  return face !== null && !SYSTEM_FACES.has(face.toLowerCase());
};
