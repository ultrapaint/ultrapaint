/**
 * Where the project has the faces its fonts name (ADR 0013), for the scan to record as each
 * font's `source`, so the editor loads the face the code draws in. In order: an `@font-face` that
 * declares it in a stylesheet the code reads (a package's, as its name, or the repository's, by
 * its path); a Google Fonts stylesheet the stylesheets or the application's page link; a
 * fontsource package the project depends on (`Figtree Variable` from
 * `@fontsource-variable/figtree`, `Inter` from `@fontsource/inter`).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { FontFamily } from "@ultrapaint/contracts/design-system";
import {
  faceOf,
  facesDeclaredIn,
  googleFamiliesOf,
  needsSource,
} from "@ultrapaint/contracts/font-source";
import { toPosix } from "@ultrapaint/shared/path";

const GOOGLE_URL_RE = /https:\/\/fonts\.googleapis\.com\/css2?\?[^"')\s<>]+/g;
/**
 * A file inside a package, by the last `node_modules` on its path (pnpm's store keeps each
 * package in one of its own): the package and the rest.
 */
const IN_PACKAGE_RE = /^(?:.*\/)?node_modules\/((?:@[^/]+\/)?[^/]+)\/(.+)$/;
const VARIABLE_RE = / variable$/i;
const SPACES_RE = /\s+/g;
const HTML_AMP_RE = /&amp;/g;

const readText = (file: string): string | null => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    // Not there, or not readable: it has no face to give.
    return null;
  }
};

/** The source a stylesheet is to a font: its package's name, or its path in the repository. */
const sourceOfStylesheet = (file: string, root: string): string | null => {
  const posix = toPosix(file);
  const inPackage: RegExpExecArray | null = IN_PACKAGE_RE.exec(posix);
  if (inPackage !== null) {
    const [, name = "", rest = ""] = inPackage;
    // A package's main stylesheet is the package; another is named after it.
    return rest === "index.css" ? name : `${name}/${rest}`;
  }
  const rel = toPosix(path.relative(root, file));
  return rel.startsWith("../") || path.isAbsolute(rel) ? null : rel;
};

/** The packages a manifest depends on, by name. */
const dependenciesOf = (dir: string): Set<string> => {
  const text = readText(path.join(dir, "package.json"));
  if (text === null) {
    return new Set();
  }
  try {
    const manifest = JSON.parse(text) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    return new Set([
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.devDependencies ?? {}),
    ]);
  } catch {
    // A manifest that does not read depends on nothing the scan can tell.
    return new Set();
  }
};

/** The fontsource package that publishes a face, by fontsource's names. */
const fontsourceOf = (face: string): string => {
  const variable = VARIABLE_RE.test(face);
  const slug = face
    .replace(VARIABLE_RE, "")
    .trim()
    .toLowerCase()
    .replace(SPACES_RE, "-");
  return variable ? `@fontsource-variable/${slug}` : `@fontsource/${slug}`;
};

export interface FontSourcesContext {
  /** The package the pages resolve their imports from. */
  readonly anchorDir: string;
  /** Every stylesheet the code reads, absolute, in the order the scan read them. */
  readonly files: readonly string[];
  readonly root: string;
}

/**
 * The fonts with the source the project has their face from, where the font names a face of its
 * own and gives none; the others as they are.
 */
export const withFontSources = (
  fonts: readonly FontFamily[],
  ctx: FontSourcesContext
): FontFamily[] => {
  if (!fonts.some((f) => f.source === undefined && needsSource(f.value))) {
    return [...fonts];
  }
  const declared = ctx.files.flatMap((file) => {
    const css = readText(file);
    const source = css === null ? null : sourceOfStylesheet(file, ctx.root);
    return css === null || source === null
      ? []
      : [{ faces: facesDeclaredIn(css), source }];
  });
  const dirs = [...new Set([ctx.anchorDir, ctx.root])];
  const pages = dirs.map((dir) => path.join(dir, "index.html"));
  const google = [...ctx.files, ...pages].flatMap((file) =>
    [
      ...(readText(file)?.replace(HTML_AMP_RE, "&") ?? "").matchAll(
        GOOGLE_URL_RE
      ),
    ].map(([url]) => ({ families: googleFamiliesOf(url), url }))
  );
  const dependencies = new Set(dirs.flatMap((dir) => [...dependenciesOf(dir)]));

  const sourceOf = (face: string): string | undefined => {
    const lower = face.toLowerCase();
    return (
      declared.find((d) => d.faces.has(lower))?.source ??
      google.find((g) => g.families.includes(lower))?.url ??
      (dependencies.has(fontsourceOf(face)) ? fontsourceOf(face) : undefined)
    );
  };

  return fonts.map((font) => {
    const face = faceOf(font.value);
    if (
      font.source !== undefined ||
      face === null ||
      !needsSource(font.value)
    ) {
      return font;
    }
    const source = sourceOf(face);
    return source === undefined ? font : { ...font, source };
  });
};
