/**
 * The faces a design system names, where the project has them (ADR 0013): a package installed in
 * the project or a file of the repository, served to the editor at `GET /api/font?source=&file=`
 * (`FontRoute`) since nothing of the repository is loaded into the editor's page otherwise
 * (ADR 0008); the faces it names that cannot be loaded, which the Design system page lists; and
 * which rules of the others have their file (`FaceRule`).
 */

import type {
  DesignSystem,
  FaceProblem,
  FaceRule,
} from "@ultrapaint/contracts/design-system";
import {
  type FontSource,
  faceOf,
  faceRulesOf,
  fontAddress,
  fontFileType,
  fontSourceOf,
  googleFamiliesOf,
  isFaceFileSource,
  isStylesheet,
  needsSource,
  ruleAddress,
  rulesDeclaring,
} from "@ultrapaint/contracts/font-source";
import {
  Context,
  Effect,
  FiberHandle,
  FileSystem,
  Layer,
  Option,
  Path,
  PubSub,
  Schema,
  Stream,
} from "effect";
import { type FollowedPath, followPaths } from "../follow-paths.ts";
import { makeExists } from "../fs-exists.ts";
import { hashContent, toPosix } from "../hash.ts";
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

/** Whether an address is a file's beside the stylesheet that names it. */
const isLocal = (url: string) => !ABSOLUTE_RE.test(url);
/** The file an address names, its query and fragment left out. */
const fileOf = (url: string) => url.split(QUERY_RE)[0] ?? url;

/** The stylesheets a stylesheet imports by a path from its own. */
const importsOf = (css: string): string[] =>
  [...css.replace(COMMENT_RE, "").matchAll(IMPORT_RE)]
    .map(([, , url = ""]) => url)
    .filter((url) => isLocal(url) && isStylesheet(url));

/** What a WOFF or WOFF2 file starts with, and where its header says how long the file is. */
const WEB_FONT_RE = /^wOF[F2]$/;
const LENGTH_AT = 8;
const HEADER_BYTES = 12;

/** Whether a file of `size` bytes is all there: a web font's header says its length. */
const isWhole = (header: Uint8Array, size: bigint): boolean => {
  const isWebFont =
    header.length >= HEADER_BYTES &&
    WEB_FONT_RE.test(String.fromCharCode(...header.subarray(0, 4)));
  return (
    size > 0n &&
    (!isWebFont ||
      BigInt(
        new DataView(header.buffer, header.byteOffset).getUint32(LENGTH_AT)
      ) <= size)
  );
};

type AddressOf = (rel: string, rule: string | null) => string;

const QUOTE_RE = /["']/g;
const SPACES_RE = /\s+/g;
const SPACED_MARK_RE = / ?([{}:;,()]) ?/g;

/**
 * An `@font-face` rule's id, made of what it says: one edited is another, and one only laid out
 * anew, as a formatter does, is the same, whose file is not asked for again.
 */
const ruleIdFrom = (rule: string): string =>
  hashContent(
    rule
      .replace(QUOTE_RE, "")
      .replace(SPACES_RE, " ")
      .replace(SPACED_MARK_RE, "$1")
      .replace(";}", "}")
  );

/**
 * A stylesheet's `@font-face` rules, and the stylesheets it imports, with every file they name
 * asked of the route (`addressOf`, from the file's path beside the stylesheet's and the rule that
 * names it, null for an import): the rest of it is the code's look, which the editor's page never
 * takes.
 */
const facesOfStylesheet = (css: string, addressOf: AddressOf): string => {
  const imports = importsOf(css).map(
    (url) => `@import url("${addressOf(url, null)}");`
  );
  const faces = faceRulesOf(css).map((rule) =>
    rule.replace(URL_RE, (whole, _quote: string, url: string) =>
      isLocal(url) ? `url("${addressOf(fileOf(url), rule)}")` : whole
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

/** A stylesheet as it is on disk, and the folder its files must be in. */
interface Sheet {
  readonly abs: string;
  readonly css: string;
  /** The package's real folder, or the repository's. */
  readonly folder: string;
}

/** What the sources of a design system's faces have of them. */
export interface FacesFound {
  /** The faces that cannot be loaded, in the design system's order. */
  readonly problems: readonly FaceProblem[];
  /** The rules of the faces had from a stylesheet of the repository, each with its file or not. */
  readonly rules: readonly FaceRule[];
}

/** The design system followed, by its fonts, and what is known of its faces. */
interface Followed {
  readonly fonts: string;
  /** Its faces as they are, the last time their sources were quiet. */
  now: FacesFound;
  /** Its faces as the editors were told of them. */
  told: FacesFound;
}

const sameFound = (a: FacesFound, b: FacesFound): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** Why a face cannot be loaded, if it cannot, and the paths that would change what is had of it. */
interface Look {
  readonly file?: string;
  readonly paths: readonly FollowedPath[];
  readonly reason: FaceProblem["reason"] | null;
  /** The rules a stylesheet of the repository has for it, when it is had from one. */
  readonly rules?: readonly Pick<FaceRule, "had" | "id">[];
}

/** The faces of the open project's design system, served, checked and followed. */
export class FontFaces extends Context.Service<
  FontFaces,
  {
    /**
     * Tells that what is had of the faces of the design system followed is no longer what was
     * told: a package was installed or removed, a face's file or its stylesheet came or went, or
     * one weight's file or rule.
     */
    readonly changes: Stream.Stream<void>;
    /**
     * Follows the sources of this design system in place of the last one's, and answers with what
     * they have of its faces now, for whoever tells the editors of it: it is what is told from
     * here on.
     */
    readonly follow: (
      designSystem: DesignSystem | null
    ) => Effect.Effect<FacesFound>;
    /**
     * What the sources have of the design system's faces. Of the one followed, what was told
     * last: an editor opened halfway through an install, or a picture's key, says of the faces
     * what every open editor draws, and changes with them.
     */
    readonly found: (designSystem: DesignSystem) => Effect.Effect<FacesFound>;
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
  }
>()("ultrapaint/server/FontFaces") {
  static readonly layer = Layer.effect(
    FontFaces,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const paths = yield* ProjectPaths;
      const context = yield* Effect.context<
        FileSystem.FileSystem | Path.Path
      >();
      const exists = makeExists(fs);
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();

      /**
       * The folders whose `node_modules` a package is looked for in, as Node looks: from the
       * package the pages resolve imports from up to the file system's root.
       */
      const lookedIn: string[] = [paths.anchorDir];
      for (
        let dir = paths.anchorDir;
        path.dirname(dir) !== dir;
        dir = path.dirname(dir)
      ) {
        lookedIn.push(path.dirname(dir));
      }

      /** The real folder of a package installed for the pages. */
      const packageDir = Effect.fnUntraced(function* (name: string) {
        for (const dir of lookedIn) {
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
        }
        return Option.none<string>();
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
        addressOf: AddressOf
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

      /** The file `rel` inside a package's real folder, or its main stylesheet; null for no face's. */
      const inPackage = Effect.fnUntraced(function* (
        folder: string,
        rel: string
      ) {
        const abs = path.resolve(
          folder,
          rel === "" ? yield* mainStylesheet(folder) : rel
        );
        return abs.startsWith(`${folder}${path.sep}`) && fontFileType(abs)
          ? abs
          : null;
      });

      /** The file `rel` inside the package `name`, or its main stylesheet. */
      const fromPackage = Effect.fnUntraced(function* (
        name: string,
        rel: string
      ) {
        const dir = yield* packageDir(name);
        if (Option.isNone(dir)) {
          return null;
        }
        const folder = dir.value;
        const abs = yield* inPackage(folder, rel);
        const bytes =
          abs === null
            ? null
            : yield* readFileWithin(path, abs, insideOf(folder));
        if (abs === null || bytes === null) {
          return null;
        }
        const from = path.dirname(abs);
        return servedFile(abs, bytes, (url) =>
          fontAddress(
            name,
            toPosix(path.relative(folder, path.resolve(from, url)))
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
        return servedFile(abs.value, bytes, (url, rule) => {
          const file = toPosix(
            path.relative(paths.root, path.resolve(from, url))
          );
          return rule === null
            ? fontAddress(file)
            : ruleAddress(file, ruleIdFrom(rule));
        });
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

      /**
       * Whether a face's file or a stylesheet is there to be served, all of it: inside `folder`,
       * and in the repository by its real path when that is the folder. One that can't be looked at
       * can't be served either.
       */
      const isHad = Effect.fnUntraced(
        function* (abs: string, folder: string) {
          if (!(abs.startsWith(`${folder}${path.sep}`) && fontFileType(abs))) {
            return false;
          }
          if (folder === paths.root) {
            yield* paths.resolve(abs);
          }
          const { size, type } = yield* fs.stat(abs);
          if (type !== "File") {
            return false;
          }
          const file = yield* fs.open(abs);
          const header = yield* file.readAlloc(HEADER_BYTES);
          return isWhole(
            Option.getOrElse(header, () => new Uint8Array()),
            size
          );
        },
        Effect.scoped,
        Effect.orElseSucceed(() => false)
      );

      /**
       * The files a stylesheet needs for a face: of each group, one, with the rule that names them,
       * null for an import's. Null when it has no such face.
       */
      const filesNeeded = (css: string, face: string, inAPackage: boolean) => {
        const rules = rulesDeclaring(css, face);
        if (rules.length > 0) {
          return rules.map((rule) => ({
            rule,
            urls: [...rule.matchAll(URL_RE)].map(([, , url = ""]) => url),
          }));
        }
        // One of the stylesheets it imports may declare the face, which is not looked into: it is
        // taken to. A package's own come with it, so they are waited for.
        return css.includes("@import")
          ? (inAPackage ? importsOf(css) : []).map((url) => ({
              rule: null,
              urls: [url],
            }))
          : null;
      };

      /**
       * What a stylesheet there gives of a face. A package is published whole, so every rule for
       * the face needs its file: one missing is an install halfway through, and a face declared
       * then would fail for good. The repository's needs one that loads: a weight whose file is
       * not there leaves the others drawn, and is said by its rule.
       */
      const lookInSheet = Effect.fnUntraced(function* (
        { abs, css, folder }: Sheet,
        face: string
      ): Effect.fn.Return<Look> {
        const inAPackage = folder !== paths.root;
        const needed = filesNeeded(css, face, inAPackage);
        if (needed === null) {
          return { paths: [], reason: "not-in-source" };
        }
        const from = path.dirname(abs);
        const followed: FollowedPath[] = [];
        const missing: string[] = [];
        const rules: Pick<FaceRule, "had" | "id">[] = [];
        for (const { rule, urls } of needed) {
          const files = urls
            .filter(isLocal)
            .map((url) => path.resolve(from, fileOf(url)));
          followed.push(
            ...files
              .filter((to) => to.startsWith(`${folder}${path.sep}`))
              .map((to) => ({ from: folder, to }))
          );
          const there = yield* Effect.forEach(files, (one) =>
            isHad(one, folder)
          );
          const [first] = files;
          // A rule naming no file beside it draws a face of the web's, or the machine's.
          const had =
            files.length < urls.length ||
            first === undefined ||
            there.includes(true);
          if (!had) {
            missing.push(first);
          }
          if (rule !== null && first !== undefined) {
            rules.push({ had, id: ruleIdFrom(rule) });
          }
        }
        const [file] = missing;
        if (
          file === undefined ||
          (!inAPackage && missing.length < needed.length)
        ) {
          return {
            paths: followed,
            reason: null,
            ...(!inAPackage && { rules }),
          };
        }
        return {
          file: toPosix(path.relative(folder, file)),
          paths: followed,
          reason: inAPackage ? "not-installed" : "missing-file",
        };
      });

      /** The `node_modules` above the repository that were there once, and may be made again. */
      const seenAbove = new Set<string>();

      /** Where a package is looked for, there or not. */
      const packagePlaces = Effect.fnUntraced(function* (name: string) {
        const places: FollowedPath[] = [];
        let inside = true;
        for (const dir of lookedIn) {
          const modules = path.join(dir, "node_modules");
          const to = path.join(modules, name, "package.json");
          if (inside) {
            places.push({ from: dir, to });
          } else if (yield* exists(modules)) {
            // Above the repository, only where packages are installed already.
            seenAbove.add(modules);
            places.push({ from: modules, to });
          } else if (seenAbove.has(modules)) {
            places.push({ from: dir, to });
          }
          inside &&= dir !== paths.root;
        }
        return places;
      });

      const lookInPackage = Effect.fnUntraced(function* (
        name: string,
        rel: string,
        face: string
      ): Effect.fn.Return<Look> {
        const places = yield* packagePlaces(name);
        const dir = yield* packageDir(name);
        if (Option.isNone(dir)) {
          return { paths: places, reason: "not-installed" };
        }
        const folder = dir.value;
        const abs = yield* inPackage(folder, rel);
        if (abs === null) {
          return { paths: places, reason: "not-installed" };
        }
        const followed = [...places, { from: folder, to: abs }];
        const bytes = yield* readFileWithin(path, abs, insideOf(folder));
        if (bytes === null) {
          return { paths: followed, reason: "not-installed" };
        }
        const css = decoder.decode(bytes);
        const found = yield* lookInSheet({ abs, css, folder }, face);
        return { ...found, paths: [...followed, ...found.paths] };
      });

      const lookInRepository = Effect.fnUntraced(function* (
        named: FontSource & { readonly kind: "file" },
        face: string
      ): Effect.fn.Return<Look> {
        const rel = named.path;
        const folder = paths.root;
        const to = path.resolve(folder, rel);
        const followed = to.startsWith(`${folder}${path.sep}`)
          ? [{ from: folder, to }]
          : [];
        if (isFaceFileSource(named)) {
          // The editor declares a face's file under the font's face itself: it need only be there.
          return {
            paths: followed,
            reason: (yield* isHad(to, folder)) ? null : "missing-file",
          };
        }
        // A path the repository refuses (outside it) is no stylesheet of its.
        const abs = yield* Effect.option(paths.resolve(rel));
        const bytes = Option.isNone(abs)
          ? null
          : yield* readFileWithin(path, abs.value, inProject);
        if (Option.isNone(abs) || bytes === null) {
          return { paths: followed, reason: "missing-file" };
        }
        const css = decoder.decode(bytes);
        const found = yield* lookInSheet({ abs: abs.value, css, folder }, face);
        return { ...found, paths: [...followed, ...found.paths] };
      });

      /** Why `face` cannot be loaded from `source`, if it cannot: the source is had, and has it. */
      const lookAt = (face: string, source: string): Effect.Effect<Look> => {
        if (source === "") {
          return Effect.succeed({ paths: [], reason: "no-source" });
        }
        const named = fontSourceOf(source);
        if (named === null) {
          return Effect.succeed({ paths: [], reason: "unknown-source" });
        }
        if (named.kind === "google") {
          const has = googleFamiliesOf(named.url).includes(face.toLowerCase());
          return Effect.succeed({
            paths: [],
            reason: has ? null : "not-in-source",
          });
        }
        return named.kind === "package"
          ? lookInPackage(named.name, named.stylesheet, face)
          : lookInRepository(named, face);
      };

      /** What the sources have of the faces, and every path they are had at. */
      const lookAtAll = Effect.fnUntraced(function* (
        fonts: DesignSystem["typography"]["fonts"]
      ) {
        const problems: FaceProblem[] = [];
        const rules: FaceRule[] = [];
        const followed: FollowedPath[] = [];
        for (const font of fonts) {
          const face = faceOf(font.value);
          if (face === null || !needsSource(font.value)) {
            continue;
          }
          const source = font.source?.trim() ?? "";
          const look = yield* lookAt(face, source);
          const { file, reason } = look;
          followed.push(...look.paths);
          // Two fonts may name one face, a rule may be written twice: each is said once.
          for (const { had, id } of look.rules ?? []) {
            if (
              !rules.some(
                (r) => r.id === id && r.face === face && r.source === source
              )
            ) {
              rules.push({ face, had, id, source });
            }
          }
          if (reason !== null) {
            problems.push({
              face,
              font: font.name,
              reason,
              ...(file !== undefined && { file }),
              ...(reason !== "no-source" && { source }),
            });
          }
        }
        return { paths: followed, value: { problems, rules } };
      });

      const lookNow = (designSystem: DesignSystem | null) =>
        Effect.map(
          lookAtAll(designSystem?.typography.fonts ?? []),
          ({ value }) => value
        );
      const fontsOf = (designSystem: DesignSystem | null) =>
        JSON.stringify(designSystem?.typography.fonts ?? []);

      const changed = yield* PubSub.unbounded<void>();
      const following = yield* FiberHandle.make<never>();
      let followed: Followed | null = null;

      const found = Effect.fn("FontFaces.found")(function* (
        designSystem: DesignSystem
      ) {
        return followed?.fonts === fontsOf(designSystem)
          ? followed.told
          : yield* lookNow(designSystem);
      });

      const follow = Effect.fn("FontFaces.follow")(function* (
        designSystem: DesignSystem | null
      ) {
        const fonts = fontsOf(designSystem);
        // The design system changes often; its faces seldom do.
        if (followed?.fonts === fonts) {
          followed.told = followed.now;
          return followed.told;
        }
        const first = yield* lookNow(designSystem);
        const next: Followed = { fonts, now: first, told: first };
        followed = next;
        yield* FiberHandle.run(
          following,
          followPaths(
            lookAtAll(designSystem?.typography.fonts ?? []),
            Effect.fnUntraced(function* (now: FacesFound) {
              next.now = now;
              if (!sameFound(now, next.told)) {
                yield* PubSub.publish(changed, undefined);
              }
            })
          ).pipe(Effect.provideContext(context))
        );
        return first;
      });

      return FontFaces.of({
        changes: Stream.fromPubSub(changed),
        follow,
        found,
        served,
      });
    })
  );
}
