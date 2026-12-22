/**
 * The build check (ADR 0017): a page as the editor draws it, held against the running build
 * that implements it. The editor's drawing gives the design's elements, each with its layer's
 * id; the check's browser opens the build at the frame's width and theme, and at each view's,
 * and reads its elements; `checkBuild` pairs the two without ids and says every difference by
 * the design's layer, with a side-by-side picture of the two, the differences numbered on both.
 * Given a picture of the build instead of its address, as for a build behind a login the check
 * cannot reach, it compares the pictures alone and says so.
 */

import { pictureFrameOf } from "@ultrapaint/contracts/canvas-layout";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { FrameLayout, Page } from "@ultrapaint/contracts/pages";
import { isDarkTheme } from "@ultrapaint/contracts/themes";
import {
  type CheckBox,
  checkBuild,
  checkText,
  type DesignLayers,
} from "@ultrapaint/design-checks/build-check";
import {
  comparePicturesInBrowser,
  type PictureMark,
  sideBySideInBrowser,
} from "@ultrapaint/design-checks/pictures";
import { nodeLabel } from "@ultrapaint/design-document/tree";
import { Effect, FileSystem } from "effect";
import { BuildBrowser, type CheckBrowser } from "../build-browser.ts";
import { PagesService } from "../pages.ts";
import { ProjectPaths } from "../project-paths.ts";
import { type RecordedPicture, Screenshots } from "../screenshots.ts";
import { TOOLS } from "../threads/agent-ways.ts";
import { makeLookup } from "./lookup.ts";
import { missing, reported } from "./tool-helpers.ts";

/** What a check is asked. */
export interface CheckAsked {
  readonly canvas?: string | undefined;
  /** The page: its URL, its file, or a link to it or a node of it. */
  readonly target?: string | undefined;
  /** One of the frame's themes, else every one. */
  readonly theme?: string | undefined;
  /** The build's address; or a PNG file of the build, which compares pictures only. */
  readonly url?: string | undefined;
  /** One of the frame's widths, else every one. */
  readonly width?: number | undefined;
}

/** A check's answer: the report, and one side-by-side picture for each view checked. */
export interface Checked {
  readonly pictures: readonly Uint8Array[];
  readonly text: string;
}

/** A view of the page the build is checked at. */
interface View {
  readonly height: number;
  readonly theme: string | undefined;
  readonly width: number;
}

/** The widest a side-by-side picture is, in pixels. */
const PICTURE_WIDTH = 2400;

/** The design's layers by id, as the check reads them: name, type, sizing and layout. */
export const layersOf = (root: DesignNode): DesignLayers => {
  const layers: Record<string, DesignLayers[string]> = {};
  const walk = (node: DesignNode) => {
    const laid = node as {
      readonly align?: string;
      readonly crossAlign?: string;
      readonly direction?: string;
      readonly height?: number | string;
      readonly width?: number | string;
    };
    layers[node.id] = {
      name: nodeLabel(node),
      type: node.type,
      ...(laid.width !== undefined && { width: laid.width }),
      ...(laid.height !== undefined && { height: laid.height }),
      ...(laid.direction !== undefined && { direction: laid.direction }),
      ...(laid.align !== undefined && { align: laid.align }),
      ...(laid.crossAlign !== undefined && { crossAlign: laid.crossAlign }),
    };
    for (const child of ("children" in node ? node.children : undefined) ??
      []) {
      walk(child);
    }
  };
  walk(root);
  return layers;
};

/**
 * The views a page is checked at: its frame and each of its views, in its own theme, or those
 * of the width and the theme asked. A width no view has is checked at the frame's height.
 */
export const viewsOf = (
  saved: FrameLayout | undefined,
  width: number | undefined,
  theme: string | undefined
): View[] => {
  const { frame, theme: own } = pictureFrameOf(saved);
  const all = [
    { height: frame.height, theme: own, width: frame.width },
    ...(saved?.views ?? []).map((v) => ({
      height: v.height,
      theme: v.theme ?? own,
      width: v.width,
    })),
  ];
  const kept = all.filter(
    (v, i) =>
      (width === undefined || v.width === width) &&
      all.findIndex((w) => w.width === v.width && w.theme === v.theme) === i
  );
  const atWidth =
    kept.length > 0
      ? kept
      : [{ height: frame.height, theme: own, width: width ?? frame.width }];
  const themed = atWidth.map((v) =>
    theme === undefined ? v : { ...v, theme }
  );
  return themed.filter(
    (v, i) =>
      themed.findIndex((w) => w.width === v.width && w.theme === v.theme) === i
  );
};

/** Whether two addresses are one page: the same but for a fragment or a closing slash. */
const sameAddress = (a: string, b: string) => {
  const page = (address: string) => {
    // Not an address a URL reads: compared as it is written.
    if (!URL.canParse(address)) {
      return address;
    }
    const at = new URL(address);
    return `${at.origin}${at.pathname.replace(TRAILING_SLASH, "")}${at.search}`;
  };
  return page(a) === page(b);
};
const TRAILING_SLASH = /\/+$/;

/** How a report that found nothing starts, which `ultrapaint check` exits 0 on. */
export const NO_DIFFERENCES = "No differences";

/** An address the check's browser reads; anything else names a picture of the build. */
const ADDRESS = /^(https?|file):\/\//i;

const dataUrl = (png: Uint8Array) =>
  `data:image/png;base64,${Buffer.from(png).toString("base64")}`;

/** A PNG's width and height, from its header; undefined for a file that is not one. */
export const pngSize = (bytes: Uint8Array) => {
  const signature = [0x89, 0x50, 0x4e, 0x47];
  if (bytes.length < 24 || signature.some((b, i) => bytes[i] !== b)) {
    return;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { height: view.getUint32(20), width: view.getUint32(16) };
};

/** A view's line over its report, when more than one is checked. */
const viewLine = (view: View) =>
  `At ${view.width}×${view.height}${view.theme === undefined ? "" : `, ${view.theme}`}:`;

/** The smallest of the design's layers holding a box, by its name and id. */
const layerAt = (
  elements: RecordedPicture["elements"],
  layers: DesignLayers,
  box: CheckBox
) => {
  const [holding] = elements
    .filter(
      (e) =>
        e.id !== undefined &&
        layers[e.id] !== undefined &&
        e.x <= box.x + 2 &&
        e.y <= box.y + 2 &&
        e.x + e.width >= box.x + box.width - 2 &&
        e.y + e.height >= box.y + box.height - 2
    )
    .sort((a, b) => a.width * a.height - b.width * b.height);
  const id = holding?.id;
  const layer = id === undefined ? undefined : layers[id];
  return id === undefined || layer === undefined
    ? "the page"
    : `*${layer.name}* (${id})`;
};

/** The whole report: its count, what it checked, and each view's differences. */
export const reportText = (report: {
  readonly differences: number;
  readonly pictureOnly: boolean;
  readonly reports: readonly string[];
  readonly what: string;
}) => {
  const { differences, what } = report;
  const plural = differences === 1 ? "" : "s";
  return [
    differences === 0
      ? `${NO_DIFFERENCES}: ${what}.`
      : `${differences} difference${plural}: ${what}.`,
    ...(report.pictureOnly
      ? [
          "Pictures only: given a picture of the build, not its address, the check compared the two pictures and cannot say what differs in each place (a text, a fill, a spacing).",
        ]
      : []),
    ...report.reports,
    "The picture: the design on the left, the build on the right, the differences numbered on both.",
  ].join("\n");
};

/** What a check needs: the project's pages, the editor's pictures and the check's browser. */
export const makeBuildCheck = Effect.gen(function* () {
  const { documents, project, readable, themesKnown, where } =
    yield* makeLookup;
  const screenshots = yield* Screenshots;
  const builds = yield* BuildBrowser;
  const fs = yield* FileSystem.FileSystem;

  /** The page as the editor draws it at a view, with its elements. */
  const drawn = (page: Page, root: DesignNode, view: View) =>
    screenshots
      .captureElements({
        canvas: page.canvas,
        height: view.height,
        mode: "page",
        root,
        width: view.width,
        ...(view.theme !== undefined && { theme: view.theme }),
      })
      .pipe(
        Effect.catchTag("ScreenshotFailure", (failure) =>
          missing(
            failure.noBrowser === true
              ? `no editor is open, and the server has no browser to draw the design with: ${failure.message}`
              : failure.message
          )
        )
      );

  const browserFailure = (failure: { readonly message: string }) =>
    missing(failure.message);

  /** The build at its address, against the design at one view. */
  const againstBuild = Effect.fnUntraced(function* (
    browser: CheckBrowser,
    url: string,
    design: RecordedPicture,
    layers: DesignLayers,
    view: View
  ) {
    const build = yield* browser
      .read(url, {
        // A dark theme reaches the build as the one thing it can be asked for: a dark colour scheme.
        dark: view.theme !== undefined && isDarkTheme(view.theme),
        height: view.height,
        width: view.width,
      })
      .pipe(
        Effect.catchTags({
          BrowserUnavailable: browserFailure,
          BuildUnreachable: browserFailure,
        })
      );
    const check = checkBuild(design.elements, build.elements, layers);
    const went = sameAddress(build.url, url)
      ? []
      : [
          `The build went to ${build.url}, not the address asked: its differences are that page's. A sign-in page is passed with \`ultrapaint login <url>\`.`,
        ];
    const marks: PictureMark[] = check.differences.map((d, i) => ({
      n: i + 1,
      ...(d.designBox !== undefined && { design: d.designBox }),
      ...(d.buildBox !== undefined && { build: d.buildBox }),
    }));
    const picture = yield* browser
      .run(sideBySideInBrowser, {
        build: dataUrl(build.png),
        buildScale: 1,
        design: dataUrl(design.png),
        designScale: 1,
        marks,
        maxWidth: PICTURE_WIDTH,
      })
      .pipe(Effect.catchTag("BrowserUnavailable", browserFailure));
    return {
      count: check.differences.length + went.length,
      picture,
      text: [...went, checkText(check)].join("\n"),
    };
  });

  /** A picture of the build, against the design's at one view: the places they differ. */
  const againstPicture = Effect.fnUntraced(function* (
    browser: CheckBrowser,
    png: Uint8Array,
    design: RecordedPicture,
    layers: DesignLayers,
    view: View
  ) {
    const built = dataUrl(png);
    const compared = yield* browser
      .run(comparePicturesInBrowser, {
        build: built,
        design: dataUrl(design.png),
        designScale: 1,
      })
      .pipe(Effect.catchTag("BrowserUnavailable", browserFailure));
    const { regions } = compared;
    const scale = (pngSize(png)?.width ?? view.width) / view.width;
    const picture = yield* browser
      .run(sideBySideInBrowser, {
        build: built,
        buildScale: scale,
        design: dataUrl(design.png),
        designScale: 1,
        marks: regions.map((r, i) => ({ build: r, design: r, n: i + 1 })),
        maxWidth: PICTURE_WIDTH,
      })
      .pipe(Effect.catchTag("BrowserUnavailable", browserFailure));
    const taller =
      Math.abs(compared.buildHeight - compared.height) > 8
        ? [
            `The build's picture is ${compared.buildHeight} px tall at ${view.width} wide, the design ${compared.height}.`,
          ]
        : [];
    const lines = regions.map(
      (r, i) =>
        `${i + 1}. ${layerAt(design.elements, layers, r)}: the pictures differ at ${r.x},${r.y}, ${r.width}×${r.height}`
    );
    const count = regions.length + taller.length;
    return {
      count,
      picture,
      text: [
        count === 0
          ? `${NO_DIFFERENCES}.`
          : `${regions.length} place${regions.length === 1 ? "" : "s"} differ.`,
        ...taller,
        ...lines,
      ].join("\n"),
    };
  });

  /** The views a picture of the build is checked at: the one of its width, at 1× or 2×. */
  const pictureViews = (views: View[], png: Uint8Array) => {
    const size = pngSize(png);
    const found = views.find(
      (v) =>
        size !== undefined &&
        (v.width === size.width || v.width * 2 === size.width)
    );
    return [found ?? views[0]].filter((v) => v !== undefined);
  };

  /** The page a check names, its drawn root and layers, and the views it is checked at. */
  const pageOf = Effect.fnUntraced(function* (
    asked: CheckAsked,
    target: string
  ) {
    yield* themesKnown([asked.theme]);
    const { page } = yield* readable(
      yield* where({
        route: target,
        ...(asked.canvas !== undefined && { canvas: asked.canvas }),
      })
    );
    if (page === null) {
      return yield* missing(
        `check takes a page, not the nodes beside them; ${TOOLS.read_canvas} lists those`
      );
    }
    const state = yield* documents((d) => d.get(page.id));
    const { root } = state;
    if (state.problem !== undefined || !root) {
      return yield* missing(
        `${page.file} is not a valid page: ${state.problem ?? "it is empty"}`
      );
    }
    const layout = yield* reported(
      project.use(
        Effect.flatMap(PagesService, (pages) => pages.readCanvas(page.canvas))
      )
    );
    const views = viewsOf(layout.frames[page.path], asked.width, asked.theme);
    return { layers: layersOf(root), page, root, views };
  });

  /** A PNG file of the build, by its path or one relative to the project. */
  const pictureFile = Effect.fnUntraced(function* (url: string) {
    const paths = yield* reported(project.use(ProjectPaths));
    const file = url.startsWith("/") ? url : `${paths.root}/${url}`;
    const bytes = yield* fs
      .readFile(file)
      .pipe(
        Effect.catchTag("PlatformError", () =>
          missing(
            `url is neither an address (http://…) nor a PNG file that can be read: ${url}`
          )
        )
      );
    return pngSize(bytes) === undefined
      ? yield* missing(`${url} is not a PNG file`)
      : bytes;
  });

  return Effect.fnUntraced(function* (asked: CheckAsked) {
    if (!asked.target) {
      return yield* missing(
        "say which page with target: its URL, file or link"
      );
    }
    const { url } = asked;
    if (!url) {
      return yield* missing(
        "say where the build runs with url (http://localhost:5173/orders), or give a PNG file of it"
      );
    }
    const {
      layers,
      page,
      root,
      views: all,
    } = yield* pageOf(asked, asked.target);
    const picture = ADDRESS.test(url) ? undefined : yield* pictureFile(url);
    const views = picture === undefined ? all : pictureViews(all, picture);
    const browser = yield* builds.open.pipe(
      Effect.catchTag("BrowserUnavailable", browserFailure)
    );
    const reports: string[] = [];
    const pictures: Uint8Array[] = [];
    let differences = 0;
    for (const view of views) {
      const design = yield* drawn(page, root, view);
      const one =
        picture === undefined
          ? yield* againstBuild(browser, url, design, layers, view)
          : yield* againstPicture(browser, picture, design, layers, view);
      differences += one.count;
      reports.push(
        views.length > 1 ? `${viewLine(view)}\n${one.text}` : one.text
      );
      pictures.push(
        new Uint8Array(Buffer.from(one.picture.split(",")[1] ?? "", "base64"))
      );
    }
    return {
      pictures,
      text: reportText({
        differences,
        pictureOnly: picture !== undefined,
        reports,
        what: `${page.route ?? page.file} against ${url}`,
      }),
    } satisfies Checked;
  }, Effect.scoped);
});
