/**
 * The faces a design system names, where the project has them (ADR 0013): a package installed in
 * the project or a file of the repository, served to the editor at `GET /api/font?source=&file=`
 * (`FontRoute`) since nothing of the repository is loaded into the editor's page otherwise
 * (ADR 0008); and the faces it names that cannot be loaded, which the Design system page lists.
 */

import type {
  DesignSystem,
  FaceProblem,
} from "@ultrapaint/contracts/design-system";
import {
  type FontSource,
  faceOf,
  faceRulesOf,
  facesDeclaredIn,
  fontAddress,
  fontFileType,
  fontSourceOf,
  googleFamiliesOf,
  isFaceFileSource,
  isStylesheet,
  needsSource,
} from "@ultrapaint/contracts/font-source";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Schema,
} from "effect";
import { toPosix } from "../hash.ts";
import { ProjectPaths } from "./project-paths.ts";
import { readFileWithin, withinProject } from "./read-within.ts";

/** What a face's file or a stylesheet of faces is answered with. */
export interface ServedFont {
  readonly bytes: Uint8Array;
  readonly type: string;
}

const COMMENT_RE = /\/\*[\s\S]*?\*\//g;
const IMPORT_RE = /@import\s+(?:url\(\s*)?(["']?)([^"')\s;]+)\1\s*\)?[^;]*;/g;
const URL_RE = /url\(\s*(["']?)([^"')]+)\1\s*\)/g;
/** An address of its own: on the web, or the data itself. */
const ABSOLUTE_RE = /^(?:[a-z][\w+.-]*:|\/\/|#)/i;
/** Where an address's query or fragment starts. */
const QUERY_RE = /[?#]/;

/**
 * A stylesheet's `@font-face` rules, and the stylesheets it imports, with every file they name
 * asked of the route (`addressOf`, from the file's path beside the stylesheet's): the rest of it
 * is the code's look, which the editor's page never takes.
 */
const facesOfStylesheet = (
  css: string,
  addressOf: (rel: string) => string
): string => {
  const local = (url: string) => ABSOLUTE_RE.test(url) === false;
  const imports = [...css.replace(COMMENT_RE, "").matchAll(IMPORT_RE)]
    .map(([, , url = ""]) => url)
    .filter((url) => local(url) && isStylesheet(url))
    .map((url) => `@import url("${addressOf(url)}");`);
  const faces = faceRulesOf(css).map((rule) =>
    rule.replace(URL_RE, (whole, _quote: string, url: string) =>
      local(url) ? `url("${addressOf(url.split(QUERY_RE)[0] ?? url)}")` : whole
    )
  );
  return [...imports, ...faces].join("\n");
};

/** What a package's manifest says of its stylesheet. */
const Manifest = Schema.Struct({
  exports: Schema.optional(Schema.Unknown),
  main: Schema.optional(Schema.Unknown),
  style: Schema.optional(Schema.Unknown),
});
const readManifest = Schema.decodeUnknownOption(
  Schema.fromJsonString(Manifest)
);

/** A field of a manifest's object (`exports["."]`, a condition's `style`); none of anything else. */
const fieldOf = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;

/** The faces of the open project's design system, served and checked. */
export class FontFaces extends Context.Service<
  FontFaces,
  {
    /**
     * What the editor is answered for a source (`FONT_ROUTE`): a package's stylesheet (its main
     * one, or the one the source names) or a file inside the package (`file`), a face's file of
     * the repository, or a stylesheet of the repository. A stylesheet is answered with its
     * `@font-face` rules alone. Null for anything else: a Google Fonts stylesheet (the editor
     * links it itself), a package not installed, a path outside the repository or the package,
     * a file that is no face nor stylesheet.
     */
    readonly served: (
      source: string,
      file: string | null
    ) => Effect.Effect<ServedFont | null>;
    /** The faces the design system names that cannot be loaded, in its order. */
    readonly problems: (
      designSystem: DesignSystem
    ) => Effect.Effect<readonly FaceProblem[]>;
  }
>()("ultrapaint/server/FontFaces") {
  static readonly layer = Layer.effect(
    FontFaces,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const paths = yield* ProjectPaths;
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();

      /**
       * The real folder of a package installed for the pages: found as Node finds it, from the
       * package they resolve imports from up to the file system's root.
       */
      const packageDir = Effect.fnUntraced(function* (name: string) {
        for (let dir = paths.anchorDir; ; dir = path.dirname(dir)) {
          const candidate = path.join(dir, "node_modules", name);
          if (
            yield* fs.exists(path.join(candidate, "package.json")).pipe(
              // A folder that can't be looked into has no package for the pages either.
              Effect.orElseSucceed(() => false)
            )
          ) {
            // Gone between the look and the real path: not installed after all.
            return yield* Effect.option(fs.realPath(candidate));
          }
          if (path.dirname(dir) === dir) {
            return Option.none<string>();
          }
        }
      });

      /** The package's main stylesheet: its `exports`' `.`, `style` or `main` when a stylesheet. */
      const mainStylesheet = Effect.fnUntraced(function* (dir: string) {
        // A manifest that is not there or does not read names no stylesheet: `index.css`, as
        // fontsource's.
        const text = yield* Effect.option(
          fs.readFileString(path.join(dir, "package.json"))
        );
        const manifest = Option.getOrUndefined(
          Option.flatMap(text, readManifest)
        );
        const exported = manifest?.exports;
        const dot =
          typeof exported === "string" ? exported : fieldOf(exported, ".");
        const named = [
          dot,
          fieldOf(dot, "style"),
          fieldOf(dot, "default"),
          manifest?.style,
          manifest?.main,
        ].find(
          (entry): entry is string =>
            typeof entry === "string" && isStylesheet(entry)
        );
        return named ?? "index.css";
      });

      /** Inside a folder, by the real path of the file a handle has open. */
      const insideOf = (dir: string) => (real: string) =>
        Effect.succeed(real.startsWith(`${dir}${path.sep}`));

      const inProject = withinProject(paths);

      /** A stylesheet's or a face's bytes as served: a stylesheet's faces alone. */
      const servedFile = (
        rel: string,
        bytes: Uint8Array,
        addressOf: (url: string) => string
      ): ServedFont | null => {
        const type = fontFileType(rel);
        if (type === undefined) {
          return null;
        }
        return isStylesheet(rel)
          ? {
              bytes: encoder.encode(
                facesOfStylesheet(decoder.decode(bytes), addressOf)
              ),
              type,
            }
          : { bytes, type };
      };

      /** The file `rel` inside the package `name`, or its main stylesheet. */
      const fromPackage = Effect.fnUntraced(function* (
        name: string,
        rel: string
      ) {
        const dir = yield* packageDir(name);
        if (Option.isNone(dir)) {
          return null;
        }
        const wanted = rel === "" ? yield* mainStylesheet(dir.value) : rel;
        const abs = path.resolve(dir.value, wanted);
        if (!(abs.startsWith(`${dir.value}${path.sep}`) && fontFileType(abs))) {
          return null;
        }
        const bytes = yield* readFileWithin(path, abs, insideOf(dir.value));
        if (bytes === null) {
          return null;
        }
        const from = path.dirname(abs);
        return servedFile(abs, bytes, (url) =>
          fontAddress(
            name,
            toPosix(path.relative(dir.value, path.resolve(from, url)))
          )
        );
      });

      /** A face's file or a stylesheet of the repository, by its path from the root. */
      const fromRepository = Effect.fnUntraced(function* (rel: string) {
        // A path the repository refuses (outside it) is no font of its.
        const abs = yield* Effect.option(paths.resolve(rel));
        if (Option.isNone(abs) || !fontFileType(abs.value)) {
          return null;
        }
        const bytes = yield* readFileWithin(path, abs.value, inProject);
        if (bytes === null) {
          return null;
        }
        const from = path.dirname(abs.value);
        return servedFile(abs.value, bytes, (url) =>
          fontAddress(
            toPosix(path.relative(paths.root, path.resolve(from, url)))
          )
        );
      });

      const served = Effect.fn("FontFaces.served")(function* (
        source: string,
        file: string | null
      ) {
        const named: FontSource | null = fontSourceOf(source);
        if (named?.kind === "package") {
          return yield* fromPackage(named.name, file ?? named.stylesheet);
        }
        if (named?.kind === "file" && file === null) {
          return yield* fromRepository(named.path);
        }
        return null;
      });

      /** Whether a file of the repository is there, by its path from the root. */
      const inRepository = Effect.fnUntraced(function* (rel: string) {
        // A path the repository refuses (outside it) is no file of its.
        const abs = yield* Effect.option(paths.resolve(rel));
        return (
          Option.isSome(abs) &&
          (yield* fs.stat(abs.value).pipe(
            Effect.map((info) => info.type === "File"),
            // A file that can't be looked at can't be served either.
            Effect.orElseSucceed(() => false)
          ))
        );
      });

      /** Whether a stylesheet served declares the face, or imports another that may. */
      const declares = (sheet: ServedFont, lower: string) => {
        const css = decoder.decode(sheet.bytes);
        return css.includes("@import") || facesDeclaredIn(css).has(lower);
      };

      /** Why a face cannot be loaded from a package's or a repository file's stylesheet. */
      const stylesheetReason = Effect.fnUntraced(function* (
        named: FontSource,
        source: string,
        lower: string
      ) {
        const sheet = yield* served(source, null);
        if (sheet === null) {
          return named.kind === "package"
            ? ("not-installed" as const)
            : ("missing-file" as const);
        }
        return declares(sheet, lower) ? null : ("not-in-source" as const);
      });

      /**
       * Why `face` cannot be loaded from `source`, or null when it can: the source is had, as
       * `served` has it, and declares the face. A stylesheet that imports others may declare it
       * in one of them, which is not looked into: it is taken to.
       */
      const reasonOf = Effect.fnUntraced(function* (
        face: string,
        source: string | undefined
      ) {
        const trimmed = source?.trim() ?? "";
        if (trimmed === "") {
          return "no-source" as const;
        }
        const named = fontSourceOf(trimmed);
        if (named === null) {
          return "unknown-source" as const;
        }
        const lower = face.toLowerCase();
        if (named.kind === "google") {
          return googleFamiliesOf(named.url).includes(lower)
            ? null
            : ("not-in-source" as const);
        }
        if (isFaceFileSource(named)) {
          // The editor declares a face's file under the font's face itself: it need only be there.
          return (yield* inRepository(trimmed))
            ? null
            : ("missing-file" as const);
        }
        return yield* stylesheetReason(named, trimmed, lower);
      });

      const problems = Effect.fn("FontFaces.problems")(function* (
        designSystem: DesignSystem
      ) {
        const found: FaceProblem[] = [];
        for (const font of designSystem.typography.fonts) {
          const face = faceOf(font.value);
          if (face === null || !needsSource(font.value)) {
            continue;
          }
          const reason = yield* reasonOf(face, font.source);
          if (reason !== null) {
            found.push({
              face,
              font: font.name,
              reason,
              ...(reason !== "no-source" && { source: font.source?.trim() }),
            });
          }
        }
        return found;
      });

      return FontFaces.of({ problems, served });
    })
  );
}
