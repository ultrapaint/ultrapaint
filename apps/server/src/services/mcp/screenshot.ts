/**
 * `get_screenshot`: a picture of a page or a node, so an agent can see what it made and fix it;
 * with `saveTo`, a canvas's screens written as PNG files at 2× into a folder of the repository,
 * as the editor's Export screens… takes them (ADR 0008); with `at`, the layers at a point of the
 * picture it was given, in words.
 *
 * Every other tool answers with JSON, which the toolkit turns into text. A picture has to reach
 * the agent as an image, so this one is answered by hand (`rawTool`).
 */
import { ownThemeOf } from "@ultrapaint/contracts/canvas-layout";
import {
  EXPORT_SCALE,
  type ExportedScreen,
  screensOf,
} from "@ultrapaint/contracts/screen-export";
import { Effect, FileSystem, Path, Schema } from "effect";
import { McpSchema, Tool } from "effect/ai";
import { makeWriteAtomic } from "../../atomic-write.ts";
import { readPngText, withPngText } from "../../png-text.ts";
import { PagesService } from "../pages.ts";
import { ProjectPaths } from "../project-paths.ts";
import { Screenshots, whatItShows } from "../screenshots.ts";
import { makeDrawings } from "./drawings.ts";
import { makeLayersAt } from "./layers-at.ts";
import { type Given, makeLookup } from "./lookup.ts";
import { makeSourcePageLookup } from "./source-page-lookup.ts";
import {
  doing,
  missing,
  opt,
  rawTool,
  reported,
  said,
  within,
} from "./tool-helpers.ts";

export const GetScreenshot = Tool.make("get_screenshot", {
  description:
    'A page or node as drawn, at its frame\'s size or width: look after a change. node may be a reference; loose: true for a loose one. at: "x,y" in pixels of your last picture of it: the layers there. saveTo: a repo folder for 2× PNGs, all pages without route, all widths without width.',
  parameters: Schema.Struct({
    /**
     * A point of the picture last given of the same thing, in its own pixels, `120,40`: the layers
     * there instead of a picture (ADR 0008).
     */
    at: opt(Schema.String),
    /** Needed only when the project has several canvases. */
    canvas: opt(Schema.String),
    /** Picture a node placed on the canvas beside the pages; `node` says which. */
    loose: opt(Schema.Boolean),
    /** Id of the node to crop to; the whole page when left out. */
    node: opt(Schema.String),
    /** URL or file of the page; leave out with `loose: true`. */
    route: opt(Schema.String),
    /**
     * A folder of the repository the screens are written into as PNG files at 2×, as the
     * editor's Export screens… names them, instead of a picture: the page's, or with no `route`
     * every page's of the canvas (ADR 0008).
     */
    saveTo: opt(Schema.String),
    /** A theme of the design system it is drawn in, a view's (ADR 0011); the page's own when absent. */
    theme: opt(Schema.String),
    /** Viewport width in CSS pixels, for a page: 390 for a phone, 1440 for a desktop. */
    width: opt(within(200, 4000)),
  }),
  /*
   * A read, though `saveTo` writes (ADR 0008): a client that asks before any other tool would ask
   * before every picture an agent looks at. What it writes is only asked for, inside the
   * repository, and never over a file it did not export.
   */
}).annotateMerge(doing("read"));

/** The text chunk an exported PNG is marked with: one without it is never written over. */
const EXPORTED = "ultrapaint-export";

/** What `saveTo` refuses, with why: a folder the server may write. */
const OUTSIDE =
  "saveTo is a folder of the repository, where the server can write: name one there, then move or zip the files yourself";

/** `get_screenshot`, answered with the picture and a line on what it shows. */
export const screenshotTool = Effect.gen(function* () {
  const screenshots = yield* Screenshots;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const writeAtomic = makeWriteAtomic(fs, path);
  const {
    canvasOf,
    documents,
    pagesOf,
    project,
    readable,
    themesKnown,
    where,
    withheld,
    withheldWhy,
  } = yield* makeLookup;
  const sources = yield* makeSourcePageLookup;
  const { noPicture } = yield* makeDrawings;
  const { drawn: drawnFor, layersAt } = yield* makeLayersAt;

  /** A screen drawn at 2×, or why it is not: the page is not a valid one. */
  const drawScreen = Effect.fnUntraced(function* (
    screen: ExportedScreen,
    theme: string | undefined
  ) {
    const state = yield* documents((d) => d.get(screen.page.id));
    if (state.problem !== undefined || state.root?.type !== "page") {
      return `not a valid page: ${state.problem ?? "it is empty"}`;
    }
    return yield* screenshots.capture({
      canvas: screen.page.canvas,
      height: screen.height,
      mode: "page",
      root: state.root,
      scale: EXPORT_SCALE,
      width: screen.width,
      ...(theme !== undefined && { theme }),
    });
  });

  /** The screens `saveTo` writes: the page's, or with no `route` every page's of the canvas. */
  const screensAsked = Effect.fnUntraced(function* (
    width: number | undefined,
    given: Given,
    asked: string | undefined
  ) {
    if (given.node !== undefined || given.loose !== undefined) {
      return yield* missing(
        "saveTo writes whole pages: leave out node and loose"
      );
    }
    const page =
      given.route === undefined
        ? null
        : (yield* readable(yield* where(given))).page;
    const canvas = page?.canvas ?? (yield* canvasOf(given.canvas));
    const { pages } = yield* reported(pagesOf);
    const layout = yield* reported(
      project.use(
        Effect.flatMap(PagesService, (service) => service.readCanvas(canvas))
      )
    );
    const screens = screensOf(
      pages.filter((p) => p.canvas === canvas),
      layout.frames,
      { pages: page ? [page.id] : undefined, width }
    );
    // Each screen in the theme asked for, else its page's own, as its frame draws it (ADR 0011).
    return screens.length > 0
      ? screens.map((screen) => ({
          screen,
          theme: asked ?? ownThemeOf(layout.frames[screen.page.path], null),
        }))
      : yield* missing(`the canvas ${JSON.stringify(canvas)} has no pages`);
  });

  /**
   * The screens of the page, or of every page of the canvas, written into `saveTo` (ADR 0008).
   * A picture that cannot be had fails the call, as it would every other: an open editor's
   * preview is not drawing, or with none open the server has no browser to draw with. A page that
   * could not be drawn is named, and the rest written.
   * A file of the same name is written over only when it is an export too.
   */
  const save = Effect.fnUntraced(function* (
    saveTo: string,
    width: number | undefined,
    { theme, ...given }: Given & { readonly theme?: string | undefined }
  ) {
    yield* themesKnown([theme]);
    const screens = yield* screensAsked(width, given, theme);
    const paths = yield* reported(project.use(ProjectPaths));
    /** Where a file of `saveTo` goes, refused outside the repository. */
    const inFolder = (name: string) =>
      paths
        .resolve(path.join(saveTo, name))
        .pipe(
          Effect.catchTag("ForbiddenPath", (refused) =>
            missing(`${OUTSIDE} (${refused.message})`)
          )
        );
    // Refused before any picture is asked.
    yield* inFolder("");
    /** A file there that an export did not write: a person's, never written over. */
    const someoneElses = (file: string) =>
      fs.readFile(file).pipe(
        Effect.map((bytes) => readPngText(bytes, EXPORTED) === null),
        // Nothing there, or nothing that reads: written as usual, or refused by the write.
        Effect.orElseSucceed(() => false)
      );
    const written: string[] = [];
    /** What a picture was told beside it: a browser downloaded to draw it. */
    const notes = new Set<string>();
    // A Fresh round's original is not drawn for its chat (ADR 0021), and named as not drawn.
    const withheldDocs = yield* withheld;
    const isWithheld = (asked: (typeof screens)[number]) =>
      withheldDocs.has(asked.screen.page.id);
    const missed = screens
      .filter(isWithheld)
      .map(({ screen }) => `${screen.file}: ${withheldWhy(screen.page.file)}`);
    for (const { screen, theme: drawnIn } of screens.filter(
      (asked) => !isWithheld(asked)
    )) {
      const file = yield* inFolder(screen.file);
      if (yield* someoneElses(file)) {
        missed.push(
          `${screen.file}: a file Ultrapaint did not export has this name; name another folder`
        );
        continue;
      }
      const drawn = yield* drawScreen(screen, drawnIn).pipe(
        Effect.catchTag("ScreenshotFailure", (failure) =>
          failure.drawsOthers === true
            ? Effect.succeed(failure.message)
            : noPicture(failure)
        )
      );
      if (typeof drawn === "string") {
        missed.push(`${screen.file}: ${drawn}`);
        continue;
      }
      yield* writeAtomic(file, withPngText(drawn.png, EXPORTED, "2x")).pipe(
        Effect.catchTag("PlatformError", (error) =>
          missing(`could not write ${paths.relative(file)}: ${error.message}`)
        )
      );
      written.push(paths.relative(file));
      if (drawn.note !== undefined) {
        notes.add(drawn.note);
      }
    }
    const notDrawn = `Not drawn:\n${missed.join("\n")}`;
    if (written.length === 0) {
      return yield* missing(`No screen was written. ${notDrawn}`);
    }
    return [
      `Wrote ${written.length} PNG${written.length === 1 ? "" : "s"} at 2×, in the canvas's order:\n${written.join("\n")}`,
      ...(missed.length > 0 ? [notDrawn] : []),
      ...notes,
    ].join("\n");
  });

  /** Where it is, by the one rule every tool reads it by (`where`): a reference says it all. */
  const placeOf = Effect.fnUntraced(function* ({
    theme,
    ...given
  }: Given & { readonly theme?: string | undefined }) {
    yield* themesKnown([theme]);
    // Before anything is said of it, a point of a picture given earlier too (ADR 0021).
    const place = yield* readable(yield* where(given));
    yield* sources.worked(place);
    return place;
  });

  return rawTool(
    GetScreenshot,
    Effect.fnUntraced(function* ({ at, saveTo, theme, width, ...given }) {
      if (saveTo !== undefined) {
        return at === undefined
          ? said(yield* save(saveTo, width, { ...given, theme }))
          : yield* missing(
              "at reads a picture you were given, saveTo writes files: ask one, then the other"
            );
      }
      const place = yield* placeOf({ ...given, theme });
      if (at !== undefined) {
        return said(yield* layersAt(at, place, width, theme));
      }
      const { picture, what } = yield* drawnFor(place, width, theme);
      return new McpSchema.CallToolResult({
        content: [
          { data: picture.png, mimeType: "image/png", type: "image" },
          { text: whatItShows(what, picture), type: "text" },
        ],
        isError: false,
      });
    })
  );
});
