import { pictureFrameOf } from "@ultrapaint/contracts/canvas-layout";
import type { ComponentFile } from "@ultrapaint/contracts/components";
import {
  type DesignSystem,
  type DesignSystemState,
  drawnWithout,
  facesNotHad,
  ruleIdsOf,
} from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { ForbiddenPath } from "@ultrapaint/contracts/errors";
import type { CanvasLayout, Page } from "@ultrapaint/contracts/pages";
import {
  defaultTheme,
  themesOf,
  themeWord,
} from "@ultrapaint/contracts/themes";
import { allTokens } from "@ultrapaint/contracts/token-table";
import {
  componentFilesDrawn,
  componentsPlaced,
} from "@ultrapaint/design-document/app-components";
import {
  breakpointAt,
  breakpointsOf,
  resolveAtBreakpoint,
} from "@ultrapaint/design-document/breakpoints";
import { onDarkPaper } from "@ultrapaint/design-document/paper";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Stream,
} from "effect";
import { makeWriteAtomic } from "../atomic-write.ts";
import type { PagePicture } from "../drawn-layers.ts";
import { makeStamp } from "../file-stamp.ts";
import { componentLookHash, hashContent } from "../hash.ts";
import { LAYERS_CHUNK, layerMapOf, layerMapText } from "../layer-map.ts";
import { readPngText, withPngText } from "../png-text.ts";
import { textColourMoved } from "../text-colour.ts";
import { ComponentService } from "./components.ts";
import { DesignSystemService } from "./design-system.ts";
import { drawnThemeOf } from "./drawn-views.ts";
import {
  type CompanionsRemoved,
  companionOf,
  followDesigns,
  keepOnly,
  makeCompanions,
  makePageReads,
  PNG_SUFFIX,
} from "./page-companions.ts";
import { PagesService } from "./pages.ts";
import { ProjectPaths } from "./project-paths.ts";
import { pageShown, Screenshots } from "./screenshots.ts";

/** The text chunk a page's PNG says what it was drawn from in. */
const KEYWORD = "ultrapaint";
/** Bumped when what goes into the key, or how a page is drawn, changes: every PNG is redrawn. */
const DRAWING = "3";
/**
 * The text chunk a page's PNG says in which weights it was drawn in: the ids of the rules its
 * faces had then from the repository's stylesheets (`FaceRule`), empty for none. A PNG of a
 * version before it has no such chunk. It is no part of the key, since what to do when the two
 * differ depends on which rules are there now.
 */
const RULES_CHUNK = "ultrapaint-rules";
/** Between two ids in it. */
const RULES_SEPARATOR = " ";

/** What a PNG carries: its key, null for none, and the rules it was drawn in, null for not said. */
interface Carried {
  readonly key: string | null;
  readonly rules: readonly string[] | null;
}

const sameRules = (a: readonly string[], b: readonly string[]) =>
  a.join(RULES_SEPARATOR) === b.join(RULES_SEPARATOR);

/**
 * Whether a picture drawn in the rules `drawnIn` may lose one of its faces or weights drawn in
 * what is had now. The rules of a face not had are not told, and one edited is another rule: any
 * may be the one lost.
 */
const mayLose = (
  drawnIn: readonly string[],
  rulesHad: readonly string[],
  faces: DesignSystemState["faces"]
) =>
  facesNotHad(faces).length > 0 || drawnIn.some((id) => !rulesHad.includes(id));

/** What one pass did. */
interface PngRefresh {
  readonly drawn: readonly string[];
  readonly removed: readonly string[];
  /** Pages whose PNG is out of date and could not be drawn: nothing could draw them. */
  readonly stale: readonly string[];
}

/** What a page's file says of its picture: its hash, its tree and the components it places, by name. */
interface PageRead {
  readonly hash: string;
  readonly placed: ReadonlySet<string>;
  readonly root: DesignNode;
}

const pageRead = ({
  hash,
  root,
}: {
  readonly hash: string;
  readonly root: DesignNode;
}): PageRead => ({ hash, placed: componentsPlaced(root), root });

/**
 * The default theme as a PNG's key says it, for a page that is in it because neither the page nor
 * its canvas names one; undefined where version 1.0.0, which drew such a page in `light`, drew the
 * same picture. So only a PNG drawn in the wrong theme is drawn again (ADR 0011): where the design
 * system has `light` values beside its default's, or its default is `dark`, which the default look
 * has other colours for.
 */
const keyedDefault = (
  designSystem: DesignSystem | null
): string | undefined => {
  if (!designSystem) {
    return;
  }
  const first = defaultTheme(designSystem);
  const hasLight =
    themesOf(designSystem).includes("light") ||
    allTokens(designSystem).some((t) => t.values?.light !== undefined);
  return first !== "light" && (themeWord(first) === "dark" || hasLight)
    ? first
    : undefined;
};

/**
 * What a PNG's key says of how the page is drawn in `theme` that version 1.0.0 drew otherwise
 * (ADR 0011): on dark paper, and in the text colour of its theme. Empty for every other page, whose
 * PNG stays.
 */
const redrawnFor = (page: PagePicture, theme: string): string => {
  const { defaults, designSystem, root, width } = page;
  const breakpoints = breakpointsOf(designSystem);
  const drawn = resolveAtBreakpoint(
    root,
    breakpoints,
    breakpointAt(breakpoints, width)?.name ?? null
  );
  return [
    onDarkPaper(drawn, defaults, theme) ? ":paper" : "",
    textColourMoved(page, theme) ? ":text" : "",
  ].join("");
};

const NOTHING: PngRefresh = { drawn: [], removed: [], stale: [] };

/**
 * What every page is drawn in, hashed: the design system, and the faces and the weights whose
 * source is not had, so that a page drawn without one is drawn again once it is (ADR 0013). With
 * all of them had, the key says nothing of them.
 */
const contextOf = ({
  designSystem,
  ...had
}: Pick<DesignSystemState, "designSystem" | "faceRules" | "faces">): string => {
  const notHad = drawnWithout(had);
  return hashContent(
    JSON.stringify([
      DRAWING,
      designSystem,
      ...(notHad.length > 0 ? [notHad] : []),
    ])
  );
};

/**
 * A PNG of every page beside its file, when the project's `pagePngs` setting says so: a picture
 * of each screen that anyone browsing the repository sees, and that a pull request shows as an
 * image diff.
 *
 * The pictures are drawn by an open editor's preview, else by the server's browser (ADR 0008),
 * at the size of the page's frame, with the design's look (its components and design system). Each PNG
 * carries the key of what it was drawn from — the page's file, the components it draws, the design
 * system, the faces it could not have, the frame's size and the theme — and is drawn again only
 * when that changes: a page that did not change is never rewritten, so it never shows up as a
 * change. One drawn in every face stays when a face is lost, and one drawn in a fallback is
 * drawn again once the face is had. Each also says which `@font-face` rules of the repository's
 * stylesheets it was drawn in, and is drawn again when those had are others, unless something is
 * missing now that it may have been drawn in. One that does not say, of a version before, is
 * taken as drawn in the rules there when this service first looks at it, on each start. A page
 * changed when nothing can draw it keeps its old picture until an editor opens. A PNG this
 * service wrote whose page is gone is removed; a PNG it did not write is never touched.
 *
 * Each also carries its layer map (`layer-map.ts`), in a text chunk of its own, for
 * `ultrapaint inspect` to answer from the file alone. A PNG drawn by an editor that does not say
 * where its layers are has none.
 *
 * A pass follows every change to the designs, so it reads only what was written since the one
 * before: a page's file and a PNG are each known by their stamp (`makeStamp`), and one that was
 * not written costs a `stat`.
 */
export class PagePngs extends Context.Service<
  PagePngs,
  {
    /** Draws the pages whose PNG is missing or out of date, and removes those of pages gone. */
    readonly refresh: Effect.Effect<PngRefresh, ForbiddenPath>;
    /** Removes every PNG this service wrote: what is asked once the setting is off. */
    readonly remove: Effect.Effect<CompanionsRemoved, ForbiddenPath>;
    /** The PNGs this service wrote, whatever the setting says now. */
    readonly written: Effect.Effect<readonly string[], ForbiddenPath>;
  }
>()("ultrapaint/server/PagePngs") {
  static readonly layer = Layer.effect(
    PagePngs,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const paths = yield* ProjectPaths;
      const pages = yield* PagesService;
      const componentFiles = yield* ComponentService;
      const designSystem = yield* DesignSystemService;
      const screenshots = yield* Screenshots;
      const writeAtomic = makeWriteAtomic(fs, path);
      const { settings } = paths;

      const stampOf = makeStamp(fs);
      /**
       * What each PNG carries, as it was read when the file had this stamp. One that does not say
       * its rules is given here those it is taken to be drawn in, once it is looked at.
       */
      const carriedRead = new Map<
        string,
        Carried & { readonly stamp: string }
      >();
      const reads = yield* makePageReads(pageRead);

      const carriedBy = Effect.fnUntraced(function* (absPng: string) {
        // Stamped before it is read: a write made meanwhile is seen by the next pass.
        const stamp = yield* stampOf([absPng]);
        const known = carriedRead.get(absPng);
        if (known?.stamp === stamp) {
          return known;
        }
        const bytes = yield* Effect.option(fs.readFile(absPng));
        const textOf = (keyword: string) =>
          Option.isSome(bytes) ? readPngText(bytes.value, keyword) : null;
        const carried = {
          key: textOf(KEYWORD),
          rules: textOf(RULES_CHUNK)?.split(RULES_SEPARATOR) ?? null,
          stamp,
        };
        carriedRead.set(absPng, carried);
        return carried;
      });

      /** The PNGs this service wrote: those that carry a key. */
      const pngs = yield* makeCompanions(PNG_SUFFIX, (abs) =>
        Effect.map(carriedBy(abs), ({ key }) => key !== null)
      );

      const refresh = Effect.fn("PagePngs.refresh")(function* () {
        if (!settings.pagePngs) {
          return NOTHING;
        }
        const { pages: all } = yield* pages.list;
        const system = yield* designSystem.get;
        const context = contextOf(system);
        /** The same with every face and weight had, as another machine may have them. */
        const allHad = contextOf({ designSystem: system.designSystem });
        const rulesHad = ruleIdsOf(system.faceRules?.filter(({ had }) => had));
        const components = yield* componentFiles.components;
        /** Each component's file, hashed the first time a page of this pass draws it. */
        const hashes = new Map<string, string>();
        const hashOf = (file: ComponentFile) => {
          const hash = hashes.get(file.name) ?? componentLookHash(file);
          hashes.set(file.name, hash);
          return hash;
        };
        const componentsOf = (placed: ReadonlySet<string>) =>
          componentFilesDrawn(placed, components).map(hashOf).sort().join();
        const layouts = new Map<string, CanvasLayout | null>();
        const layoutOf = Effect.fnUntraced(function* (canvas: string) {
          if (!layouts.has(canvas)) {
            const read = yield* Effect.option(pages.readCanvas(canvas));
            layouts.set(canvas, Option.getOrNull(read));
          }
          return layouts.get(canvas) ?? null;
        });

        /** The size the page is drawn at, and the key of a PNG drawn from its file as read. */
        const drawingOf = Effect.fnUntraced(function* (page: Page) {
          const layout = yield* layoutOf(page.canvas);
          // In the page's own theme, else its canvas's, else the design system's default, which
          // the preview answers (ADR 0011).
          const { frame, theme } = pictureFrameOf(layout?.frames[page.path]);
          // The canvas's page defaults draw on every page of it (its fill, its type).
          const inDefault =
            theme === undefined && layout?.defaults?.theme === undefined;
          const keyed = inDefault ? keyedDefault(system.designSystem) : theme;
          const drawnTheme = drawnThemeOf(
            system.designSystem,
            layout ?? undefined,
            theme
          );
          const keyFor = (
            { hash, placed, root }: PageRead,
            drawnIn = context
          ) => {
            const redrawn = redrawnFor(
              {
                components,
                defaults: layout?.defaults,
                designSystem: system.designSystem,
                root,
                width: frame.width,
              },
              drawnTheme
            );
            return hashContent(
              `${drawnIn}:${hash}:${componentsOf(placed)}:${frame.width}x${frame.height}:${JSON.stringify(layout?.defaults ?? null)}${keyed === undefined ? "" : `:${keyed}`}${redrawn}`
            );
          };
          return { defaults: layout?.defaults, frame, keyFor, theme };
        });

        /** How the page's PNG is drawn, when it is not of the page as it is; null when it is. */
        const outdated = Effect.fnUntraced(function* (
          page: Page,
          absPng: string
        ) {
          const read = yield* reads.read(page);
          if (read === null) {
            return null;
          }
          const drawing = yield* drawingOf(page);
          const carried = yield* carriedBy(absPng);
          const inWhatIsHad = carried.key === drawing.keyFor(read);
          if (!inWhatIsHad && carried.key !== drawing.keyFor(read, allHad)) {
            return drawing;
          }
          if (carried.rules === null) {
            // Of a version that did not say the rules: only a change seen from here on tells.
            if (inWhatIsHad) {
              carriedRead.set(absPng, { ...carried, rules: rulesHad });
            }
            return null;
          }
          // One drawn in every face and weight is kept when one is lost: the fallback says less of
          // the page, and a clone with nothing installed yet would write every PNG over.
          return sameRules(carried.rules, rulesHad) ||
            (!inWhatIsHad && mayLose(carried.rules, rulesHad, system.faces))
            ? null
            : drawing;
        });

        /** Draws the page into its PNG: whether it was, or no picture came (`stale`). */
        const draw = Effect.fnUntraced(function* (
          page: Page,
          absPng: string,
          {
            defaults,
            frame,
            keyFor,
            theme,
          }: Effect.Success<ReturnType<typeof drawingOf>>
        ) {
          // Read as it is drawn: the picture and its key are of the same file.
          const now = yield* reads.now(page);
          if (Option.isNone(now)) {
            return "kept" as const;
          }
          const picture = yield* Effect.option(
            screenshots.captureLayers({
              canvas: page.canvas,
              height: frame.height,
              mode: "page",
              root: now.value.root,
              width: frame.width,
              ...(theme !== undefined && { theme }),
            })
          );
          if (Option.isNone(picture)) {
            return "stale" as const;
          }
          const { layers, png } = picture.value;
          const keyed = withPngText(
            withPngText(png, RULES_CHUNK, rulesHad.join(RULES_SEPARATOR)),
            KEYWORD,
            keyFor(pageRead(now.value))
          );
          yield* Effect.orDie(
            writeAtomic(
              absPng,
              layers === undefined
                ? keyed
                : withPngText(
                    keyed,
                    LAYERS_CHUNK,
                    layerMapText(
                      layerMapOf(layers, {
                        components,
                        defaults,
                        designSystem: system.designSystem,
                        of: pageShown(page, frame.width, theme),
                        root: now.value.root,
                        width: frame.width,
                      })
                    )
                  )
            )
          );
          return "drawn" as const;
        });

        reads.keep(all);
        const wanted = new Set<string>();
        const drawn: string[] = [];
        const stale: string[] = [];
        for (const page of all) {
          const absPng = yield* paths.resolve(
            companionOf(page.file, PNG_SUFFIX)
          );
          wanted.add(absPng);
          if (yield* pngs.isTheirs(absPng)) {
            continue;
          }
          const drawing = yield* outdated(page, absPng);
          if (drawing === null) {
            continue;
          }
          // Whatever stopped one page from being drawn stops the rest: they wait for the next pass.
          const outcome =
            stale.length > 0 ? "stale" : yield* draw(page, absPng, drawing);
          if (outcome === "stale") {
            stale.push(page.file);
          } else if (outcome === "drawn") {
            drawn.push(companionOf(page.file, PNG_SUFFIX));
          }
        }
        const { removed, there } = yield* pngs.removeBut(wanted);
        keepOnly(carriedRead, new Set([...wanted, ...there]));
        return { drawn, removed, stale } satisfies PngRefresh;
      });

      if (settings.pagePngs) {
        yield* followDesigns({
          // An editor arriving can draw what is waiting.
          also: [Stream.filter(screenshots.editors, (n) => n > 0)],
          name: "page PNGs",
          pass: refresh(),
        });
      }

      return PagePngs.of({
        refresh: refresh(),
        remove: pngs.remove,
        written: pngs.written,
      });
    })
  );
}
