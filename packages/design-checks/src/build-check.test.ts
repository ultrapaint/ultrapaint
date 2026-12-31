/**
 * The build check on pages of this repository's own designs, as the editor drew them
 * (`fixtures/`): each page recorded as the design, then built again in a browser with another
 * structure and no layer ids, clean or with one mistake planted. A clean build shows no
 * difference; each mistake is found once, on its layer, whatever follows from it listed under it.
 *
 * `projects-tabs` was kept out while the matching rules were written, its mistakes chosen before
 * the check first ran on it: it measures the rules on a page they were not fitted to.
 *
 * Layout needs a real browser: the test drives this machine's Chrome, and is skipped where there
 * is none.
 */
import { existsSync, readFileSync } from "node:fs";
import { type Browser, chromium, type Page } from "playwright-core";
import { afterAll, assert, beforeAll, describe, it } from "vitest";
import {
  checkBuild,
  checkText,
  type DesignLayers,
  type Difference,
} from "./build-check.ts";
import { drawingsInBrowser } from "./glyph.ts";
import { opaqueInBrowser } from "./opaque.ts";
import { type RecordedElement, recordInBrowser } from "./record.ts";

/**
 * The cap on a test that drives the browser, and on opening and closing it: starting it, laying a page
 * out and closing it take seconds on a loaded machine, and the cap catches one that hangs.
 */
const BROWSER_TIMEOUT = 30_000;

/** The line of a box or a picture the build adds, and what follows its size and its place. */
const ADDED = / in it, .+ is not in the design$/;
const ADDED_WITH_FILL = /(, fill #\w+)?, is not in the design$/;
const CARD_IN_GROUP =
  /^1\. \*Group\* \(group\): a box in it, \d+×\d+ at 0, \d+, fill #f4f4f5, is not in the design$/;
const LINE_NUMBER = /^\d+\. /;
/** The tag an element opens with, without its attributes. */
const OPENING = /^<\w+/;
/** A drawn page's frame size, as its HTML sets it. */
const FRAME_SIZE = /width:(\d+)px;height:(\d+)px/;

const CHROME = [
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((file) => existsSync(file));

const fixture = (name: string) => ({
  html: readFileSync(
    new URL(`../fixtures/${name}.html`, import.meta.url),
    "utf8"
  ),
  layers: JSON.parse(
    readFileSync(
      new URL(`../fixtures/${name}.layers.json`, import.meta.url),
      "utf8"
    )
  ) as DesignLayers,
});

/** A mistake planted in the design before it is built again. */
type Mistake =
  | { readonly op: "remove"; readonly id: string }
  | { readonly op: "text"; readonly id: string; readonly text: string }
  | {
      readonly op: "style";
      readonly id: string;
      readonly style: Readonly<Record<string, string>>;
    }
  | { readonly op: "swap"; readonly id: string; readonly before: string };

/** Plants a mistake on the layer it names, in the page. Sent to the page as its source. */
const plantInBrowser = (mistake: Mistake) => {
  const el = document.querySelector(
    `[data-ed-node="${mistake.id}"]`
  ) as HTMLElement | null;
  if (!el) {
    throw new Error(`no layer ${mistake.id}`);
  }
  if (mistake.op === "remove") {
    el.remove();
  } else if (mistake.op === "text") {
    for (const node of el.childNodes) {
      if (node.nodeType === 3 && (node.textContent ?? "").trim() !== "") {
        node.textContent = mistake.text;
      }
    }
  } else if (mistake.op === "style") {
    for (const [prop, value] of Object.entries(mistake.style)) {
      el.style.setProperty(prop, value, "important");
    }
  } else {
    const other = document.querySelector(`[data-ed-node="${mistake.before}"]`);
    other?.before(el);
  }
};

/**
 * The page built again as a developer might: other tags, a padded box and its one text drawn as
 * one element, a flex gap written as margins on the children, padding on an inner wrapper that takes the layout, some texts in inline spans, the
 * text set a little wider, and no layer ids. Sent to the page as its source.
 */
const restructureInBrowser = () => {
  const all = (selector: string) => [
    ...document.querySelectorAll<HTMLElement>(selector),
  ];
  const host = document.querySelector(".ed-host") as HTMLElement;
  // A drawn, padded box holding one text drawn as one element, as a button holding its label is:
  // the text's words moved into the box, set as they were.
  for (const el of all(".ed-host [data-ed-node]")) {
    const s = getComputedStyle(el);
    const only =
      el.children.length === 1 ? (el.children[0] as HTMLElement) : null;
    const padded =
      Number.parseFloat(s.paddingTop) > 0 &&
      Number.parseFloat(s.paddingLeft) > 0;
    if (
      !(only && padded) ||
      s.display !== "flex" ||
      s.backgroundColor === "rgba(0, 0, 0, 0)" ||
      only.children.length > 0 ||
      (only.textContent ?? "").trim() === "" ||
      [...el.childNodes].some(
        (c) => c.nodeType === 3 && (c.textContent ?? "").trim() !== ""
      )
    ) {
      continue;
    }
    const t = getComputedStyle(only);
    for (const prop of [
      "color",
      "font-family",
      "font-size",
      "font-weight",
      "line-height",
      "letter-spacing",
      "text-transform",
      "white-space",
    ]) {
      el.style.setProperty(prop, t.getPropertyValue(prop));
    }
    el.replaceChildren(...only.childNodes);
  }
  // Padding moved onto an inner wrapper, which takes the outer box's layout.
  let n = 0;
  for (const el of all(".ed-host *")) {
    const s = getComputedStyle(el);
    const padded = ["Top", "Right", "Bottom", "Left"].some(
      (side) => Number.parseFloat(s[`padding${side}` as "paddingTop"]) > 0
    );
    if (
      s.display !== "flex" ||
      !padded ||
      s.overflow !== "visible" ||
      s.flexDirection.endsWith("reverse") ||
      el.children.length === 0
    ) {
      continue;
    }
    n += 1;
    if (n % 3 !== 1) {
      continue;
    }
    const inner = document.createElement("div");
    inner.style.cssText = [
      "display:flex",
      `flex-direction:${s.flexDirection}`,
      `flex-wrap:${s.flexWrap}`,
      `gap:${s.rowGap} ${s.columnGap}`,
      `align-items:${s.alignItems}`,
      `justify-content:${s.justifyContent}`,
      `padding:${s.padding}`,
      "flex:1 1 auto",
      "align-self:stretch",
      "min-width:0",
      "min-height:0",
      "box-sizing:border-box",
    ].join(";");
    inner.append(...el.childNodes);
    el.append(inner);
    el.style.setProperty("padding", "0");
    el.style.setProperty("align-items", "stretch");
    el.style.setProperty("justify-content", "flex-start");
    el.style.setProperty("gap", "0");
  }
  // Gaps written as margins on the children after the first.
  for (const el of all(".ed-host *")) {
    const s = getComputedStyle(el);
    const row = s.flexDirection === "row";
    const gap = Number.parseFloat(row ? s.columnGap : s.rowGap) || 0;
    if (
      s.display !== "flex" ||
      gap === 0 ||
      s.flexWrap !== "nowrap" ||
      s.flexDirection.endsWith("reverse") ||
      !["normal", "flex-start", "start"].includes(s.justifyContent)
    ) {
      continue;
    }
    const kids = [...el.children].filter((k) => {
      const ks = getComputedStyle(k);
      return (
        ks.display !== "none" &&
        ks.position !== "absolute" &&
        ks.position !== "fixed"
      );
    }) as HTMLElement[];
    el.style.setProperty(row ? "column-gap" : "row-gap", "0");
    for (const k of kids.slice(1)) {
      const side = row ? "margin-left" : "margin-top";
      const had =
        Number.parseFloat(
          getComputedStyle(k)[row ? "marginLeft" : "marginTop"]
        ) || 0;
      k.style.setProperty(side, `${had + gap}px`);
    }
  }
  // Other tags, drawn as before; every fourth text in an inline span of its own.
  let t = 0;
  for (const el of all(".ed-host [data-ed-node]")) {
    const own = [...el.childNodes].filter(
      (c) => c.nodeType === 3 && (c.textContent ?? "").trim() !== ""
    );
    t += own.length > 0 ? 1 : 0;
    if (own.length > 0 && t % 4 === 1) {
      const span = document.createElement("span");
      span.append(...el.childNodes);
      el.append(span);
    }
    if (el.tagName === "P" || el.tagName === "DIV") {
      const s = getComputedStyle(el);
      const swapped = document.createElement(
        el.tagName === "P" ? "span" : "section"
      );
      for (const attribute of el.attributes) {
        swapped.setAttribute(attribute.name, attribute.value);
      }
      swapped.style.setProperty("display", s.display);
      swapped.style.setProperty("margin", s.margin);
      swapped.append(...el.childNodes);
      el.replaceWith(swapped);
    }
  }
  for (const el of all(".ed-host [data-ed-node]")) {
    el.removeAttribute("data-ed-node");
  }
  host.style.setProperty("letter-spacing", "0.02em");
};

let browser: Browser | undefined;

beforeAll(async () => {
  if (CHROME !== undefined) {
    browser = await chromium.launch({ executablePath: CHROME });
  }
}, BROWSER_TIMEOUT);

afterAll(async () => {
  await browser?.close();
}, BROWSER_TIMEOUT);

/** Runs a function of this module in the page, sent as its source. */
const inPage = <A, R>(page: Page, fn: (arg: A) => R, arg: A): Promise<R> =>
  page.evaluate(`(${fn.toString()})(${JSON.stringify(arg)})`) as Promise<R>;

/** The icons drawn, by name: the last folder of an address `http://icons.test/` serves is one. */
const SERVED = {
  bin: "M2 4h12v10H2z",
  next: "M4 0l8 8-8 8z",
  plus: "M7 0h2v16H7z",
};
const serveIcons = (page: Page) =>
  page.route("http://icons.test/**", (route) => {
    const shape = new URL(route.request().url()).pathname.split("/").at(-2);
    return route.fulfill({
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="${SERVED[shape as keyof typeof SERVED]}"/></svg>`,
      contentType: "image/svg+xml",
      headers: { "access-control-allow-origin": "*" },
    });
  });

/** The pictures `http://photos.test/` serves, by the first folder of the address. */
const PHOTO_FILES = {
  jpeg: "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAFA3PEY8MlBGQUZaVVBfeMiCeG5uePWvuZHI////////////////////////////////////////////////////wAALCAAIAAgBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z",
  png: "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAIBAMAAAA2IaO4AAAAD1BMVEUAAAB8Ou0AAAAAAAAAAABml76hAAAABHRSTlMA/wAADQtSdwAAABVJREFUeNpjYEAAQUEGJgYGBiQCAQAERwApVL884wAAAABJRU5ErkJggg==",
  webp: "UklGRjYAAABXRUJQVlA4ICoAAABwAQCdASoIAAgAAsBMJaACdAFAAAD+6Di/+cS/+gX/gLvx3SfqfygAAAA=",
  "webp-clear":
    "UklGRloAAABXRUJQVlA4WAoAAAAQAAAABwAABwAAQUxQSAwAAAABDzD/ERFieCL6HzxWUDggKAAAAFABAJ0BKggACAACwEwlAF2AKAAA/ug4vA4/8wHz4S/4CZW2MksAAAA=",
  "webp-extended":
    "UklGRkgAAABXRUJQVlA4WAoAAAAAAAAABwAABwAAVlA4ICoAAABwAQCdASoIAAgAAsBMJaACdAFAAAD+6Di/+cS/+gX/gLvx3SfqfygAAAA=",
  "webp-lossless": "UklGRiAAAABXRUJQVlA4TBQAAAAvB8ABEA8wOsM37fMf8BieiP4HDw==",
};
const servePhotos = (page: Page) =>
  page.route("http://photos.test/**", (route) => {
    const { pathname, search } = new URL(route.request().url());
    // One that is kept from the page is still drawn.
    if (search === "?kept" && route.request().resourceType() === "fetch") {
      return route.abort();
    }
    const files: Readonly<Record<string, string>> = PHOTO_FILES;
    const file = files[pathname.split("/")[1] ?? ""];
    return file === undefined
      ? route.abort()
      : route.fulfill({
          body: Buffer.from(file, "base64"),
          contentType: "application/octet-stream",
        });
  });

/** The page drawn, with a mistake planted and built again when asked: its records. */
const recorded = async (
  html: string,
  build: { readonly mistake?: Mistake } | undefined
): Promise<RecordedElement[]> => {
  const size: RegExpExecArray | null = FRAME_SIZE.exec(html);
  const width = size?.[1] ?? "1440";
  const height = size?.[2] ?? "900";
  const page = await (browser as Browser).newPage({
    viewport: { height: Number(height), width: Number(width) },
  });
  try {
    if (html.includes("http://icons.test/")) {
      await serveIcons(page);
    }
    if (html.includes("http://photos.test/")) {
      await servePhotos(page);
    }
    await page.setContent(html);
    if (build?.mistake) {
      await inPage(page, plantInBrowser, build.mistake);
    }
    if (build) {
      await inPage(page, restructureInBrowser, undefined);
    }
    return (await page.evaluate(
      `((root) => Promise.all([(${drawingsInBrowser.toString()})(root), (${opaqueInBrowser.toString()})(root)]).then(([drawings, opaque]) => (${recordInBrowser.toString()})(root, { drawings, opaque })))((host => host.shadowRoot ?? host)(document.querySelector(".ed-host")))`
    )) as RecordedElement[];
  } finally {
    await page.close();
  }
};

/** The mistakes planted on a page, and the difference each is found as. */
interface Planted {
  readonly kind: Difference["kind"];
  readonly mistake: Mistake;
  /** The layer it is found on, when that is not the one planted on. */
  readonly on?: string;
  readonly what?: string;
}

const PAGES: Readonly<Record<string, readonly Planted[]>> = {
  "chat-running": [
    { kind: "missing", mistake: { id: "img_zoh17i9u", op: "remove" } },
    { kind: "text", mistake: { id: "t_zoh1820u", op: "text", text: "Opus 6" } },
    {
      kind: "look",
      mistake: {
        id: "r_zoh1mpi4",
        op: "style",
        style: { background: "#2a2a2e" },
      },
      what: "fill",
    },
    {
      kind: "look",
      mistake: {
        id: "c_zoh1cp11",
        op: "style",
        style: { "border-radius": "4px" },
      },
      what: "radius",
    },
    {
      kind: "look",
      mistake: {
        id: "t_zog7kqh",
        op: "style",
        style: { "font-weight": "700" },
      },
      what: "weight",
    },
    {
      kind: "inset",
      mistake: { id: "r_sgf", op: "style", style: { "padding-left": "2px" } },
      what: "inset left",
    },
    {
      kind: "gap",
      mistake: {
        id: "c_sin",
        op: "style",
        style: { gap: "4px", "row-gap": "4px" },
      },
    },
    {
      kind: "order",
      mistake: { before: "t_zoh1d7mi", id: "t_zoh1ebut", op: "swap" },
      on: "r_zoh1g48v",
    },
  ],
  "projects-tabs": [
    { kind: "missing", mistake: { id: "r_00019", op: "remove" } },
    { kind: "text", mistake: { id: "t_00062", op: "text", text: "Helpers" } },
    {
      kind: "look",
      mistake: { id: "r_00051", op: "style", style: { background: "#3a3a40" } },
      what: "fill",
    },
    {
      kind: "look",
      mistake: {
        id: "c_00069",
        op: "style",
        style: { "border-radius": "6px" },
      },
      what: "radius",
    },
    {
      kind: "look",
      mistake: { id: "t_00048", op: "style", style: { "font-weight": "700" } },
      what: "weight",
    },
    {
      kind: "inset",
      mistake: { id: "r_00066", op: "style", style: { "padding-left": "4px" } },
      what: "inset left",
    },
    {
      kind: "gap",
      mistake: { id: "r_00077", op: "style", style: { "column-gap": "8px" } },
    },
    {
      kind: "order",
      mistake: { before: "r_00003", id: "r_00004", op: "swap" },
      on: "r_00006",
    },
  ],
  "settings-general": [
    { kind: "missing", mistake: { id: "r_s4c", op: "remove" } },
    { kind: "text", mistake: { id: "t_2iq29tlz", op: "text", text: "Common" } },
    {
      kind: "look",
      mistake: {
        id: "r_2ip1cu5",
        op: "style",
        style: { background: "#3a3a40" },
      },
      what: "fill",
    },
    {
      kind: "look",
      mistake: {
        id: "r_2iq177nm",
        op: "style",
        style: { "border-radius": "0" },
      },
      what: "radius",
    },
    {
      kind: "look",
      mistake: {
        id: "t_2ipb513",
        op: "style",
        style: { "font-weight": "700" },
      },
      what: "weight",
    },
    {
      kind: "inset",
      mistake: {
        id: "r_2iq126a4",
        op: "style",
        style: { "padding-left": "2px" },
      },
      what: "inset left",
    },
    {
      kind: "gap",
      mistake: {
        id: "r_2iq177nm",
        op: "style",
        style: { "column-gap": "14px" },
      },
    },
    {
      kind: "order",
      mistake: { before: "r_2iq1an7u", id: "r_2iq1d3p4", op: "swap" },
      on: "c_2iq27w9x",
    },
  ],
  vibe: [
    { kind: "missing", mistake: { id: "r_8628xuc", op: "remove" } },
    { kind: "text", mistake: { id: "t_m6bt8j", op: "text", text: "State" } },
    {
      kind: "look",
      mistake: {
        id: "r_4vcmkv",
        op: "style",
        style: { background: "#f4f4f5" },
      },
      what: "fill",
    },
    {
      kind: "look",
      mistake: {
        id: "r_mkk546",
        op: "style",
        style: { "border-radius": "999px" },
      },
      what: "radius",
    },
    {
      kind: "look",
      mistake: { id: "t_zm98gj", op: "style", style: { "font-weight": "500" } },
      what: "weight",
    },
    {
      kind: "inset",
      mistake: {
        id: "r_8622y7u",
        op: "style",
        style: { "padding-left": "2px" },
      },
      what: "inset left",
    },
    {
      kind: "gap",
      mistake: {
        id: "r_8632z8js",
        op: "style",
        style: { "column-gap": "16px" },
      },
    },
    {
      kind: "order",
      mistake: { before: "r_4vcmkv", id: "r_mkk546", op: "swap" },
      on: "r_2cgxfe",
    },
  ],
};

describe.skipIf(CHROME === undefined)(
  "a build checked against its design",
  () => {
    for (const [name, planted] of Object.entries(PAGES)) {
      describe(name, () => {
        const { html, layers } = fixture(name);
        let design: RecordedElement[] = [];
        beforeAll(async () => {
          design = await recorded(html, undefined);
        }, BROWSER_TIMEOUT);

        it(
          "finds no difference in a build with another structure",
          async () => {
            const check = checkBuild(design, await recorded(html, {}), layers);
            assert.deepStrictEqual(check.differences, [], checkText(check));
            assert.isAbove(check.paired / check.layers, 0.9, checkText(check));
          },
          BROWSER_TIMEOUT
        );

        for (const { kind, mistake, on, what } of planted) {
          it(
            `finds ${mistake.op === "style" ? (what ?? kind) : kind} on ${on ?? mistake.id} once`,
            async () => {
              const check = checkBuild(
                design,
                await recorded(html, { mistake }),
                layers
              );
              const report = checkText(check);
              assert.lengthOf(check.differences, 1, report);
              const [found] = check.differences as [Difference];
              assert.strictEqual(found.kind, kind, report);
              assert.strictEqual(found.layer?.id, on ?? mistake.id, report);
              if (what !== undefined) {
                assert.strictEqual(found.what, what, report);
              }
            },
            BROWSER_TIMEOUT
          );
        }
      });
    }
  }
);

/** A page of one button, its label set on a line no taller than its letters (`line-height: 1`). */
const buttonPage = (label: string) =>
  `<body style="margin:0"><div class="ed-host" data-ed-node="root" style="display:flex;width:1440px;height:900px;padding:16px;box-sizing:border-box;align-items:flex-start;font:24px/1 sans-serif"><button data-ed-node="pause" style="all:unset;display:flex;background:#2563eb;padding:9px 16px">${label}</button></div></body>`;
const BUTTON_LAYERS: DesignLayers = {
  label: { name: "Pause", type: "text" },
  pause: { name: "Button", type: "row" },
  root: { name: "Page", type: "page" },
};

describe.skipIf(CHROME === undefined)("a label with tight lines", () => {
  it(
    "is found at the insets its box has, held by the box itself or in an element of its own",
    async () => {
      const design = await recorded(
        buttonPage('<span data-ed-node="label">Pause</span>'),
        undefined
      );
      const build = await recorded(buttonPage("Pause"), undefined);
      const check = checkBuild(design, build, BUTTON_LAYERS);
      assert.deepStrictEqual(check.differences, [], checkText(check));
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("a page with no fill", () => {
  it(
    "records none on the dark paper its frame lays it on, which is the editor's own",
    async () => {
      const body = (paper: string) =>
        `<div ${paper} style="background:#09090b;color:#fafafa;width:1440px;height:900px"><div data-ed-node="root"><h1 data-ed-node="title">Moorings</h1></div></div>`;
      // As a frame has it: in a shadow root, the paper on the body around the page.
      const frame = (paper: string) =>
        `<template shadowrootmode="open">${body(paper)}</template>`;
      const fillsOf = async (inside: string) =>
        (
          await recorded(
            `<body style="margin:0"><div class="ed-host">${inside}</div></body>`,
            undefined
          )
        ).flatMap((e) => e.fill ?? []);
      assert.deepStrictEqual(await fillsOf(frame("data-ed-paper")), []);
      assert.deepStrictEqual(await fillsOf(frame("")), ["#09090b"]);
      // A build has no paper, whatever its elements are marked with.
      assert.deepStrictEqual(await fillsOf(body("data-ed-paper")), ["#09090b"]);
    },
    BROWSER_TIMEOUT
  );
});

/** A picture 40 px square, a file of its own. */
const SAIL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cpath d='M0 0h40v40H0z' fill='%23dc2626'/%3E%3C/svg%3E";

describe.skipIf(CHROME === undefined)("what is drawn and read nowhere", () => {
  /** The places recorded as `unread`, and the colours as `edged`, of each element that has any. */
  const marksOf = async (html: string) =>
    (
      await recorded(
        `<body style="margin:0"><div class="ed-host">${html}</div></body>`,
        undefined
      )
    ).flatMap((e) => {
      const places = (e.unread ?? []).map(
        (at) => `${at.width}×${at.height} at ${at.x}, ${at.y}`
      );
      const marks = [...places, ...(e.edged ?? [])];
      return marks.length > 0 ? [`${e.tag}: ${marks.join("; ")}`] : [];
    });
  const AT =
    "box-sizing:border-box;display:block;margin:0;width:100px;height:40px;";
  const chosen = (css: string) =>
    `<select style="${AT}${css}"><option>North pier</option></select>`;
  const typed = (attributes: string) => `<input ${attributes} style="${AT}">`;
  const list = (css: string) =>
    `<ul style="margin:0;padding:0 40px;width:100px;${css}"><li style="height:40px">Pier</li></ul>`;
  const long = (css: string) =>
    `<div style="${AT}overflow:auto;${css}"><p style="margin:0;width:90px;height:90px">North pier</p></div>`;
  /** A box of 100 by 40 px with `before` before what it holds. */
  const styled = (before: string, css = "") =>
    `<style>b::before { content: ""; ${before} }</style><b style="${AT}position:relative;${css}">Paid</b>`;
  const box = (css: string) => `<b style="${AT}${css}">Paid</b>`;

  it.each([
    ["the arrow of a select, at its end", chosen(""), "select: 50×40 at 50, 0"],
    [
      "the arrow of a select read from the right, at its left",
      chosen("direction:rtl"),
      "select: 50×40 at 0, 0",
    ],
    ["the button of a date", typed('type="date"'), "input: 50×40 at 50, 0"],
    ["the button of a number", typed('type="number"'), "input: 50×40 at 50, 0"],
    ["the thumb of a slider", typed('type="range"'), "input: 100×40 at 0, 0"],
    [
      "the thumb its styles draw of a slider",
      `<input type="range" style="${AT}appearance:none">`,
      "input: 100×40 at 0, 0",
    ],
    [
      "the corner of a text area",
      `<textarea style="${AT}"></textarea>`,
      "textarea: 24×24 at 76, 16",
    ],
    [
      "the controls of a video",
      `<video controls style="${AT}"></video>`,
      "video: 100×40 at 0, 0",
    ],
    ["the marker of a list", list(""), "li: 48×40 at 16, 0"],
    [
      "the marker of a summary",
      `<details><summary style="width:100px;height:40px">Fees</summary></details>`,
      "summary: 48×40 at -24, 0",
    ],
    ["the bar of what scrolls down", long(""), "div: 24×40 at 76, 0"],
    [
      "the bar of what scrolls across",
      long("overflow:auto hidden;width:80px"),
      "div: 80×24 at 0, 16",
    ],
    [
      "a mark its styles draw before its words",
      styled('content:"\\2713"'),
      "b: 100×40 at 0, 0",
    ],
    [
      "a mark its styles place in it",
      styled(
        "position:absolute;right:10px;bottom:4px;width:8px;height:6px;background:#18181b"
      ),
      "b: 8×6 at 82, 30",
    ],
    [
      "a mark its styles place with a move of its own and an edge",
      styled(
        "position:absolute;left:50%;top:50%;width:8px;height:6px;border:1px solid #18181b;transform:translate(-50%,-50%)"
      ),
      "b: 10×8 at 45, 16",
    ],
    [
      "a frame its styles draw around it",
      styled("position:absolute;inset:0;border:1px solid #18181b"),
      "b: #18181b",
    ],
    [
      "a line a shadow draws at its edge",
      box("box-shadow:inset 0 -1px 0 #18181b"),
      "b: #18181b",
    ],
    ["an outline", box("outline:1px solid #18181b"), "b: #18181b"],
    [
      "a shadow that fills it",
      box("box-shadow:inset 0 0 0 99px #18181b"),
      "b: 100×40 at 0, 0",
    ],
    [
      "a gradient over its fill",
      box("background:linear-gradient(#18181b,#18181b) 0/40px no-repeat #eee"),
      "b: 100×40 at 0, 0",
    ],
    [
      "a filter over a picture",
      `<img alt="" src="${SAIL}" style="${AT}filter:brightness(.6)">`,
      "img: 100×40 at 0, 0",
    ],
  ])(
    "is recorded where it is: %s",
    async (_, html, said) => {
      assert.deepStrictEqual(await marksOf(html), [said]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["words alone", box("")],
    ["a select its styles draw whole", chosen("appearance:none")],
    [
      "a list of options",
      `<select multiple style="${AT}"><option>North pier</option></select>`,
    ],
    ["an input for words", typed("")],
    [
      "a text area no one resizes",
      `<textarea style="${AT}resize:none"></textarea>`,
    ],
    ["a video with no controls", `<video style="${AT}"></video>`],
    ["a list with no marker", list("list-style:none")],
    ["a box as long as what it holds", long("height:90px")],
    ["a box that hides what is longer", long("overflow:hidden")],
    ["a box whose bar its styles hide", long("scrollbar-width:none")],
    ["a box its styles draw nothing in", styled("position:absolute;inset:0")],
    ["a blurred shadow", box("box-shadow:0 1px 3px #00000033")],
    ["a filter over words", box("filter:brightness(.6)")],
  ])(
    "is recorded of nothing else: %s",
    async (_, html) => {
      assert.deepStrictEqual(await marksOf(html), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["the page's", `<style>html { background:url("${SAIL}") }</style>`, "body"],
    [
      "one its styles put in the place of what it holds",
      `<b style="${AT}content:url(&quot;${SAIL}&quot;)"></b>`,
      "b",
    ],
  ])(
    "is no picture, which is recorded as one: %s",
    async (_, html, tag) => {
      const page = await recorded(
        `<body class="ed-host">${html}</body>`,
        undefined
      );
      assert.deepStrictEqual(
        page.filter((e) => e.picture).map((e) => e.tag),
        [tag]
      );
    },
    BROWSER_TIMEOUT
  );
});

/** A page of one empty field showing its placeholder, drawn as `css` says. */
const searchPage = (css: string) =>
  `<style>input::placeholder { ${css} }</style><body style="margin:0"><div class="ed-host" data-ed-node="root" style="display:flex;width:1440px;height:900px;padding:16px;box-sizing:border-box;align-items:flex-start"><input data-ed-node="search" placeholder="Boat or berth" style="all:unset;color:#111827;font:14px/20px sans-serif;width:240px"></div></body>`;
const SEARCH_LAYERS: DesignLayers = {
  root: { name: "Page", type: "page" },
  search: { name: "Search", type: "instance" },
};

const FIELD_BOX =
  "box-sizing:border-box;border:1px solid #e4e4e7;height:36px;width:";
/** An empty field with `attributes`, drawn as `css` says. */
const emptyField = (css: string, attributes = "") =>
  `<input ${attributes} placeholder="Boat or berth" style="all:unset;display:block;color:#111827;font:14px/20px sans-serif;${css}">`;
/** An empty field `wide` px wide, filling the label the editor draws around it. */
const labelled = (wide = 240) =>
  `<label data-ed-node="search" style="display:flex">${emptyField(`${FIELD_BOX}${wide}px`)}</label>`;
/** A box `wide` px wide around a field that fills it and an icon laid over the field. */
const withIcon = (wide = 240) =>
  `<div data-ed-node="search" style="position:relative;${FIELD_BOX}${wide}px"><i data-ed-node="icon" style="position:absolute;left:8px;top:9px;width:16px;height:16px;background:#71717a"></i>${emptyField("height:34px;width:100%;box-sizing:border-box;padding-left:32px")}</div>`;

/** What a page holding `field` under a heading is recorded as. */
const recordedWith = (field: string) =>
  recorded(
    `<body style="margin:0"><div class="ed-host" data-ed-node="root" style="display:flex;flex-direction:column;align-items:flex-start;gap:16px;width:1440px;height:900px;padding:24px;box-sizing:border-box"><h1 data-ed-node="title" style="margin:0;font:700 24px/36px sans-serif">Moorings</h1>${field}</div></body>`,
    undefined
  );

/** What the check says of the `built` records where the design's are `drawn`, `layers` its own. */
const reported = (
  drawn: readonly RecordedElement[],
  built: readonly RecordedElement[],
  layers: DesignLayers = {}
) => {
  const check = checkBuild(drawn, built, {
    box: {
      crossAlign: "center",
      height: 36,
      name: "Box",
      type: "row",
      width: 240,
    },
    button: { crossAlign: "center", name: "Button", type: "row", width: 24 },
    card: { name: "Card", type: "column", width: 272 },
    field: { name: "Field", type: "instance", width: "fill" },
    group: { crossAlign: "center", name: "Group", type: "row" },
    hint: { name: "Hint", type: "text" },
    icon: { name: "Icon", type: "image" },
    inner: { crossAlign: "center", name: "Inner", type: "row" },
    root: { crossAlign: "start", name: "Page", type: "page" },
    search: { name: "Search", type: "instance", width: 240 },
    title: { name: "Title", type: "text" },
    ...layers,
  });
  return checkText(check).split("\n");
};

/** What the check says of a build drawing `built` where the design draws `drawn`, `layers` its own. */
const against = async (drawn: string, built: string, layers?: DesignLayers) =>
  reported(await recordedWith(drawn), await recordedWith(built), layers);

describe.skipIf(CHROME === undefined)("a field the design labels", () => {
  it(
    "is a build's bare field",
    async () => {
      assert.deepStrictEqual(
        await against(labelled(), emptyField(`${FIELD_BOX}240px`)),
        ["No differences. 3 of 3 layers found in the build (100%)."]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "has the bare field's size and border held to its own",
    async () => {
      const wide = await against(labelled(), emptyField(`${FIELD_BOX}300px`));
      assert.deepStrictEqual(wide.slice(1), [
        "1. *Search* (search): size 240×36 → 300×36",
      ]);
      const red = await against(
        labelled(),
        emptyField(`${FIELD_BOX}240px;border-color:#dc2626`)
      );
      assert.deepStrictEqual(red.slice(1), [
        "1. *Search* (search): border 1 #e4e4e7 → 1 #dc2626",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is the build's own box where it has one, whatever its size",
    async () => {
      assert.deepStrictEqual(
        (await against(labelled(), labelled(300))).slice(1),
        ["1. *Search* (search): size 240×36 → 300×36"]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is the build's same field, with its name above it and a text laid over it",
    async () => {
      const named = `<label data-ed-node="search" style="display:flex;flex-direction:column;gap:6px;width:240px"><span style="font:14px/20px sans-serif">Berth</span><span style="position:relative;display:flex;flex-direction:column"><span style="position:absolute;top:0;bottom:0;left:12px;display:flex;align-items:center;font:12px/16px sans-serif"><span data-ed-node="hint">Ctrl K</span></span>${emptyField(`${FIELD_BOX}100%;padding-left:59px`)}</span></label>`;
      assert.deepStrictEqual(await against(named, named), [
        "No differences. 4 of 4 layers found in the build (100%).",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not the field of a box that holds an icon too",
    async () => {
      assert.deepStrictEqual(await against(withIcon(), withIcon()), [
        "No differences. 4 of 4 layers found in the build (100%).",
      ]);
      assert.deepStrictEqual(
        (await against(withIcon(), withIcon(900))).slice(1),
        ["1. *Search* (search): size 240×36 → 900×36"]
      );
    },
    BROWSER_TIMEOUT
  );
});

const BOX_LOOKS =
  "box-sizing:border-box;height:36px;border:1px solid #e4e4e7;border-radius:6px";
/** An icon 16 px square, placed as `css` says. */
const icon = (id: string, css = "") =>
  `<i ${id} style="flex:none;width:16px;height:16px;background:#71717a;${css}"></i>`;
/** The design's box: `inside` in a row 12 px from its edges, 8 px between them. */
const boxed = (inside: string, css = "") =>
  `<div data-ed-node="box" style="display:flex;align-items:center;gap:8px;width:240px;padding:0 11px;${BOX_LOOKS};${css}">${inside}</div>`;
const FIELD = 'data-ed-node="field"';
const BARE = emptyField("flex:1;min-width:0", FIELD);
const BOXED = boxed(BARE);
const BOXED_WITH_ICON = boxed(icon('data-ed-node="icon"') + BARE);
/** A field with the box's looks and padding. */
const padded = (css = "", attributes = "") =>
  emptyField(`width:240px;padding:0 11px;${BOX_LOOKS};${css}`, attributes);
/** The same page as a build has it, its elements without layer ids. */
const unnamed = (html: string) => html.replaceAll(/data-ed-node="\w+"/g, "");
/** What the check says of a box whose build has no border: nothing is left with corners. */
const LOST_BORDER = [
  "1. *Box* (box): border 1 #e4e4e7 → none",
  "2. *Box* (box): radius 6 → 0",
];
/** The build's padded input with an icon laid over its start, in a wrapper that draws nothing. */
const overlaid = ({ field = "", over = "left:12px" } = {}) =>
  `<div style="position:relative;width:240px">${icon("", `position:absolute;top:10px;${over}`)}${padded(`padding-left:35px;${field}`)}</div>`;

/** A card 272 px wide around what it holds, 16 px from it but for what `css` says. */
const card = (id: string, fill: string, inside: string, css = "") =>
  `<section ${id} style="box-sizing:border-box;width:272px;padding:16px;background:${fill};${css}">${inside}</section>`;

/**
 * Whether something of an element is on screen, whatever it holds. Said here apart from the check's
 * own rule, so a mistake in that one is not repeated.
 */
const isSeen = (e: RecordedElement) =>
  e.text !== "" ||
  e.fill !== undefined ||
  e.border !== undefined ||
  e.picture === true ||
  ["canvas", "iframe", "img", "svg", "video"].includes(e.tag);
/** The places in `records` of all but the element at `at` and what it holds. */
const without = (records: readonly RecordedElement[], at: number) => {
  const kept = new Set<number>();
  records.forEach((e, i) => {
    if (i !== at && (e.parent < 0 || kept.has(e.parent))) {
      kept.add(i);
    }
  });
  return kept;
};
/** The elements of `records` at `kept`, as a build has them: with no layer ids. */
const renumbered = (
  records: readonly RecordedElement[],
  kept: ReadonlySet<number>
): RecordedElement[] => {
  const places = [...kept];
  return places.map((i) => {
    const { id: _, ...e } = records[i] as RecordedElement;
    return { ...e, parent: places.indexOf(e.parent) };
  });
};

const ICON = icon('data-ed-node="icon"');
/** A button 24 px square that draws nothing around `inside`. */
const button = (inside: string, css = "") =>
  `<span data-ed-node="button" style="flex:none;display:flex;align-items:center;justify-content:center;width:24px;height:24px;${css}">${inside}</span>`;
/** A group that draws nothing around what it holds, 4 px between them. */
const group = (inside: string) =>
  `<span data-ed-node="group" style="flex:none;display:flex;align-items:center;gap:4px">${inside}</span>`;
/** A mark 12 px square, in a colour of its own. */
const mark = (id: string) =>
  icon(id, "width:12px;height:12px;background:#dc2626");
const INNER = 'data-ed-node="inner"';
/** An icon 16 px square that is a drawing, with no box of its own. */
const drawing = (id: string, css = "") =>
  `<svg ${id} viewBox="0 0 16 16" style="flex:none;width:16px;height:16px;${css}"><path d="M4 6l4 4 4-4" stroke="#71717a" fill="none"/></svg>`;
const DRAWING = drawing('data-ed-node="icon"');
/** An element of the build's that draws nothing around `inside`. */
const bare = (inside: string, css = "") =>
  `<span style="flex:none;display:flex;${css}">${inside}</span>`;
/** What a check lists of the boxes and the pictures the design has not. */
const addedIn = (lines: readonly string[]) =>
  lines.filter((line) => ADDED.test(line));

/** The lines that say what is missing. */
const missingIn = (lines: readonly string[]) =>
  lines.filter((line) => line.endsWith("is missing"));

describe.skipIf(CHROME === undefined)("what a build leaves out", () => {
  it(
    "is listed on the button that draws nothing around its icon",
    async () => {
      const lost = [
        "1 difference. 4 of 6 layers found in the build (66%).",
        "1. *Button* (button) is missing",
      ];
      const drawn = boxed(BARE + button(ICON));
      assert.deepStrictEqual(await against(drawn, BOXED), lost);
      // The same with the box and the field drawn as one.
      assert.deepStrictEqual(await against(drawn, padded()), lost);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed on a button around an icon that is no layer",
    async () => {
      assert.deepStrictEqual(
        await against(boxed(BARE + button(icon(""))), BOXED),
        [
          "1 difference. 4 of 5 layers found in the build (80%).",
          "1. *Button* (button) is missing",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed once, on the group that draws nothing around all of it",
    async () => {
      assert.deepStrictEqual(
        await against(boxed(BARE + group(mark(INNER) + button(ICON))), BOXED),
        [
          "1 difference. 4 of 8 layers found in the build (50%).",
          "1. *Group* (group) is missing",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed by itself where the rest of its group is in the build",
    async () => {
      assert.deepStrictEqual(
        (
          await against(
            boxed(BARE + group(mark(INNER) + button(ICON))),
            boxed(BARE + bare(mark(""), "margin-right:28px"))
          )
        ).slice(1),
        ["1. *Button* (button) is missing"]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed beside one of the same looks, whatever the build has around that",
    async () => {
      assert.deepStrictEqual(
        (
          await against(
            boxed(BARE + icon(INNER) + ICON),
            boxed(BARE + bare(icon("")))
          )
        ).slice(1),
        ["1. *Inner* (inner) is missing"]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not a button that draws nothing, where the build has its icon",
    async () => {
      assert.deepStrictEqual(
        await against(
          boxed(BARE + button(ICON)),
          boxed(BARE + icon("", "margin:4px"))
        ),
        ["No differences. 5 of 6 layers found in the build (83%)."]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not a button no larger than its icon, where the build has the icon",
    async () => {
      assert.deepStrictEqual(
        await against(
          boxed(BARE + button(ICON, "width:16px;height:16px")),
          boxed(BARE + icon(""))
        ),
        ["No differences. 5 of 6 layers found in the build (83%)."]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not a button whose icon is no layer, where the build has the icon",
    async () => {
      assert.deepStrictEqual(
        await against(
          boxed(BARE + button(icon(""))),
          boxed(BARE + icon("", "margin:4px"))
        ),
        ["No differences. 4 of 5 layers found in the build (80%)."]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not a button beside others, where the build has its icon by itself",
    async () => {
      const other = (id: string) =>
        `<span data-ed-node="${id}" style="flex:none;display:flex;padding:4px">${drawing(`data-ed-node="${id}Icon"`)}</span>`;
      const row = (last: string) =>
        boxed(other("first") + group(button(drawing("")) + mark(INNER)) + last);
      assert.deepStrictEqual(
        missingIn(
          await against(
            row(other("last")),
            unnamed(row(drawing("", "margin:4px")))
          )
        ),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not an icon in another colour, where the build has nothing around it",
    async () => {
      assert.deepStrictEqual(
        (
          await against(
            boxed(`${BARE}<span ${INNER}>${button(ICON)}</span>`),
            boxed(BARE + icon("", "margin:4px;background:#dc2626"))
          )
        ).slice(1),
        ["1. *Icon* (icon): fill #71717a → #dc2626"]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed on a button beside one whose icon is no layer",
    async () => {
      const beside = `<span ${INNER} style="flex:none;display:flex;padding:4px">${drawing("")}</span>`;
      assert.deepStrictEqual(
        (
          await against(
            boxed(BARE + beside + button(DRAWING)),
            boxed(BARE + unnamed(beside) + bare("", "width:24px"))
          )
        ).slice(1),
        ["1. *Button* (button) is missing"]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed on a button beside a filled one, where the build draws its icons as drawings",
    async () => {
      const filled = (inside: string) =>
        `<span ${INNER} style="flex:none;display:flex;padding:4px;background:#f4f4f5">${inside}</span>`;
      const lines = await against(
        boxed(filled(icon("")) + button(ICON)),
        unnamed(boxed(filled(drawing(""))))
      );
      assert.deepStrictEqual(missingIn(lines), [
        "1. *Button* (button) is missing",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed beside a drawing the build has in an element of its own",
    async () => {
      const lines = await against(
        boxed(BARE + group(DRAWING + drawing(INNER))),
        boxed(BARE + bare(drawing(""), "margin-right:20px"))
      );
      assert.deepStrictEqual(missingIn(lines), [
        "1. *Inner* (inner) is missing",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["a drawing", DRAWING],
    [
      "a background",
      `<i data-ed-node="icon" style="flex:none;width:16px;height:16px;background-image:url(data:image/gif;base64,R0lGODlhAQABAAAAACw=)"></i>`,
    ],
    [
      "what its styles draw before it",
      `<style>.mark::before { content: "\\2713" }</style><i data-ed-node="icon" class="mark" style="flex:none;width:16px;height:16px;font:16px/16px sans-serif"></i>`,
    ],
    [
      "what its styles draw before words only a reader is told",
      `<style>.mark::before { content: "\\2713" }</style><i data-ed-node="icon" class="mark" style="flex:none;width:16px;height:16px;font:16px/16px sans-serif"><!-- Done --><b></b><b style="position:absolute;width:1px;height:1px;overflow:hidden">Done</b></i>`,
    ],
    [
      "an object",
      `<object data-ed-node="icon" type="image/svg+xml" data="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E" style="flex:none;width:16px;height:16px"></object>`,
    ],
    [
      "a control the browser draws",
      `<input data-ed-node="icon" type="checkbox" style="flex:none;width:16px;height:16px;margin:0">`,
    ],
  ])(
    "is a picture that is %s, where the build keeps its place empty",
    async (_, picture) => {
      const drawn = boxed(BARE + picture);
      assert.deepStrictEqual(await against(drawn, unnamed(drawn)), [
        "No differences. 5 of 5 layers found in the build (100%).",
      ]);
      assert.deepStrictEqual(
        (
          await against(drawn, boxed(BARE + bare("", "width:16px;height:16px")))
        ).slice(1),
        ["1. *Icon* (icon) is missing"]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    "content: ' '",
    "content: '\\2713'; display: none",
    "content: '\\2713'; visibility: hidden",
  ])(
    "is not an element whose styles draw nothing before it: %s",
    async (css) => {
      const empty = `<style>.mark::before { ${css} }</style><i data-ed-node="icon" class="mark" style="flex:none;width:16px;height:16px"></i>`;
      assert.deepStrictEqual(await against(boxed(BARE + empty), BOXED), [
        "No differences. 4 of 5 layers found in the build (80%).",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["a drawing", drawing("")],
    ["a mask", icon("")],
  ])(
    "is listed on a button whose icon is no layer, %s, where the build keeps it empty",
    async (_, picture) => {
      const close = "width:20px;height:20px";
      const drawn = boxed(BARE + button(picture, close));
      assert.deepStrictEqual(
        (await against(drawn, boxed(BARE + unnamed(button("", close))))).slice(
          1
        ),
        ["1. *Button* (button) is missing"]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["a border", "border:1px solid #e4e4e7", "border 1 #e4e4e7 → none"],
    ["a fill", "background:#f4f4f5", "fill #f4f4f5 → none"],
  ])(
    "is not a button that lost %s, nor its icon, nearly as large",
    async (_, css, line) => {
      const large = (id: string) => drawing(id, "width:20px;height:20px");
      const look = `box-sizing:border-box;${css}`;
      assert.deepStrictEqual(
        (
          await against(
            boxed(BARE + button(large('data-ed-node="icon"'), look)),
            boxed(BARE + unnamed(button(large(""))))
          )
        ).slice(1),
        [`1. *Button* (button): ${line}`]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not one of two icons beside a text, where the build has no row around them",
    async () => {
      const inside = `${ICON}${icon(INNER)}<span data-ed-node="hint" style="font:12px/16px sans-serif">Ctrl K</span>`;
      const row = `<span data-ed-node="group" style="display:flex;align-items:center;gap:8px">${inside}</span>`;
      const lines = await against(boxed(row), unnamed(boxed(inside)));
      assert.include(lines[0], "7 of 7 layers found in the build");
      assert.deepStrictEqual(missingIn(lines), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not an icon the build draws outside the row its text is in",
    async () => {
      const hint =
        '<span data-ed-node="hint" style="font:12px/16px sans-serif">Ctrl K</span>';
      const lines = await against(
        boxed(BARE + group(ICON + hint)),
        boxed(BARE + icon("", "margin-right:-4px") + unnamed(hint))
      );
      assert.include(lines[0], "7 of 7 layers found in the build");
      assert.deepStrictEqual(missingIn(lines), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not listed where nothing of it is seen",
    async () => {
      assert.deepStrictEqual(await against(boxed(BARE + button("")), BOXED), [
        "No differences. 4 of 5 layers found in the build (80%).",
      ]);
      assert.deepStrictEqual(
        await against(boxed(BARE + group(button(""))), BOXED),
        ["No differences. 4 of 6 layers found in the build (66%)."]
      );
    },
    BROWSER_TIMEOUT
  );

  // Over a second on the largest page: it is checked once for each of its layers, some 400, in
  // about 5 ms each, and only leaving out every one shows that none is passed over.
  it.each(Object.keys(PAGES))(
    "is never passed over on %s, whichever layer it is",
    async (name) => {
      const { html, layers } = fixture(name);
      const design = await recorded(html, undefined);
      const passedOver = design.flatMap((layer, at) => {
        const kept = without(design, at);
        const seen = design.some((e, i) => !kept.has(i) && isSeen(e));
        const check = checkBuild(design, renumbered(design, kept), layers);
        return layer.id !== undefined &&
          layer.parent >= 0 &&
          seen &&
          check.differences.length === 0
          ? [layer.id]
          : [];
      });
      assert.deepStrictEqual(passedOver, []);
    },
    BROWSER_TIMEOUT
  );
});

/** A component's instance on the page, 240 by 36 px: a text, and what is `inside` at its end. */
const picker = (inside: string, css = "") =>
  `<div data-ed-node="picker" style="position:relative;display:flex;align-items:center;justify-content:space-between;width:240px;padding:0 11px;${BOX_LOOKS};${css}"><span style="font:14px/20px sans-serif">North pier</span>${inside}</div>`;
/** An instance 200 px wide around a control's parts. */
const control = (inside: string) =>
  `<div data-ed-node="control" style="position:relative;display:flex;align-items:center;gap:8px;width:200px;height:24px">${inside}</div>`;
/** A picture with 4 px of room around it, as `rowsOf` writes it. */
const PADDED_PICTURE = /<(?:svg|img).*?padding:4px;"(?:>.*?<\/svg>|>)/;
const FOLLOWS_AT_RIGHT =
  /follows from it: \*Page\* \(root\): inset right \d+ → \d+$/;
/** The looks of a photo behind what an element holds. */
const PHOTO = `background-image:url(&quot;${SAIL}&quot;)`;
const photo = (css = "width:100%;height:100%") =>
  `<img alt="" src="${SAIL}" style="display:block;${css}">`;
const avatar = (css: string, inside = "") =>
  `<div data-ed-node="avatar" style="width:40px;height:40px;border-radius:999px;overflow:hidden;background-color:#f4f4f5;${css}">${inside}</div>`;
const banner = (css: string, inside = "") =>
  `<div data-ed-node="banner" style="position:relative;width:600px;height:200px;background-color:#f4f4f5;${css}">${inside}<h2 data-ed-node="hint" style="position:relative;margin:0;padding:24px;font:700 20px/28px sans-serif">Open day</h2></div>`;
const PARTS: DesignLayers = {
  avatar: { height: 40, name: "Avatar", type: "instance", width: 40 },
  banner: { height: 200, name: "Banner", type: "instance", width: 600 },
  control: { height: 24, name: "Control", type: "instance", width: 200 },
  picker: { height: 36, name: "Picker", type: "instance", width: 240 },
  titled: { height: "hug", name: "Titled", type: "instance", width: 200 },
};
/** What the check says of `built`, which has no layers of its own, against `drawn`. */
const partsOf = async (drawn: string, built: string) =>
  (await against(drawn, unnamed(built), PARTS)).slice(1);
const LOST_ICON =
  "1. *Picker* (picker): a picture in it, 16×16 at 212, 10, is missing";

describe.skipIf(CHROME === undefined)("what a build adds", () => {
  const LABEL =
    '<span data-ed-node="hint" style="width:80px;font:14px/20px sans-serif">Berth log</span>';
  /** A row 240 px wide around `inside`, 8 px between what it holds. */
  const row = (...inside: string[]) =>
    `<div data-ed-node="group" style="position:relative;display:flex;align-items:center;gap:8px;width:240px;height:36px">${inside.join("")}</div>`;
  const DRAWN = row(DRAWING, LABEL);
  const RED = "background:#dc2626";
  /** An element around `inside` drawn as `css` says, `out` px larger on each side, that moves nothing. */
  const around = (inside: string, out: number, css: string) =>
    bare(
      inside,
      `box-sizing:border-box;padding:${out}px;margin:-${out}px;${css}`
    );
  const DOT = icon(
    "",
    "width:8px;height:8px;border-radius:99px;background:#dc2626"
  );
  /** A box laid over what is around it, as `css` places and draws it. */
  const over = (css: string, inside = "") =>
    `<div style="position:absolute;${css}">${inside}</div>`;
  const RULE = "border-bottom:1px solid #d4d4d8";
  /** A row of five cells, each 48 px wide and drawn as `cell` says. */
  const week = (css: string, cell: string) =>
    `<div data-ed-node="group" style="box-sizing:border-box;display:flex;width:240px;height:36px;${css}">${[
      "Mon",
      "Tue",
      "Wed",
      "Thu",
      "Fri",
    ]
      .map(
        (day, k) =>
          `<div style="box-sizing:border-box;width:48px;height:36px;${cell}"><span data-ed-node="day${k}" style="display:block;font:14px/20px sans-serif">${day}</span></div>`
      )
      .join("")}</div>`;
  /** An instance with a red dot 8 px square, `left` px from its edge. */
  const dotted = (...left: number[]) =>
    control(
      left
        .map((x) => over(`left:${x}px;top:8px;width:8px;height:8px;${RED}`))
        .join("")
    );
  /** What is recorded of a page drawn as `css` says around `inside`, and of what is `beside` it. */
  const windowOf = (inside: string, beside: string, css = "") =>
    recorded(
      `<body class="ed-host" style="margin:0"><div data-ed-node="root" style="position:relative;width:1440px;height:900px;${css}">${inside}</div>${beside}</body>`,
      undefined
    );
  /** What the check lists of a build that has `built` where the design has the row. */
  const added = async (built: string, drawn = DRAWN) =>
    (await against(drawn, unnamed(built), PARTS)).slice(1);
  const TILE =
    "1. *Group* (group): a box in it, 24×24 at -4, 6, fill #dc2626, is not in the design";

  it(
    "is listed once, on the layer around it: a box behind an icon or around a text",
    async () => {
      assert.deepStrictEqual(
        await added(row(around(DRAWING, 4, "background:#dc2626"), LABEL)),
        [TILE]
      );
      assert.deepStrictEqual(
        await added(
          row(
            DRAWING,
            bare(LABEL, "border:1px solid #dc2626;padding:4px;margin:-5px")
          )
        ),
        [
          "1. *Group* (group): a box in it, 90×30 at 19, 3, border 1 #dc2626, is not in the design",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "a box with a fill and a border",
      icon(
        "",
        "box-sizing:border-box;width:20px;height:12px;background:#fef2f2;border:2px solid #dc2626"
      ),
      "a box in it, 20×12 at 112, 12, fill #fef2f2, border 2 #dc2626,",
    ],
    ["a drawing", drawing(""), "a picture in it, 16×16 at 112, 10,"],
    [
      "an image",
      photo("width:24px;height:24px"),
      "a picture in it, 24×24 at 112, 6,",
    ],
  ])(
    "is listed as what it is, with its size, its place and its looks: %s",
    async (_, inside, line) => {
      assert.deepStrictEqual(await added(row(DRAWING, LABEL, inside)), [
        `1. *Group* (group): ${line} is not in the design`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed on the outermost of the boxes added one in the other",
    async () => {
      const tile = around(DRAWING, 4, "background:#dc2626");
      const inner = around(
        tile + LABEL,
        4,
        "gap:4px;border:1px solid #2563eb;background:#dbeafe"
      );
      const [line, ...others] = await added(
        row(around(inner, 0, "background:#f4f4f5;padding:4px 12px"))
      );
      assert.match(line ?? "", CARD_IN_GROUP);
      assert.deepStrictEqual(
        others.filter((other) => other.endsWith("is not in the design")),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "a dot at the end of the row",
      row(DRAWING, LABEL, DOT.replace("flex:none", "margin-left:auto")),
      "*Group* (group): a box in it, 8×8 at 232, 14, fill #dc2626,",
    ],
    [
      "a line under the row",
      row(
        DRAWING,
        LABEL,
        '<i style="position:absolute;left:0;right:0;bottom:0;height:1px;background:#d4d4d8"></i>'
      ),
      "*Group* (group): a box in it, 240×1 at 0, 35, fill #d4d4d8,",
    ],
    [
      "an icon beside the label",
      row(DRAWING, LABEL, drawing("")),
      "*Group* (group): a picture in it, 16×16 at 112, 10,",
    ],
    [
      "a card behind the whole row, on the page",
      `<div style="box-sizing:border-box;padding:12px;margin:-12px;background:#f4f4f5">${row(DRAWING, LABEL)}</div>`,
      "*Page* (root): a box in it, 264×60 at 12, 64, fill #f4f4f5,",
    ],
  ])(
    "is listed beside what is designed, which keeps its place: %s",
    async (_, built, line) => {
      assert.deepStrictEqual(await added(built), [
        `1. ${line} is not in the design`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["draws nothing", "", ""],
    ["is filled as what is behind it", "background:#ffffff", ""],
    [
      "is filled as the row it is on",
      "background:#f4f4f5",
      "background:#f4f4f5",
    ],
  ])(
    "is no wrapper that %s, but is one in another colour",
    async (_, css, behind) => {
      const on = (html: string) =>
        html.replace("position:relative", `position:relative;${behind}`);
      const built = (looks: string) =>
        on(row(around(DRAWING, 4, looks), LABEL));
      assert.deepStrictEqual(await added(built(css), on(DRAWN)), []);
      assert.deepStrictEqual(
        await added(built("background:#dc2626"), on(DRAWN)),
        [TILE]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["the page", "#ffffff", ""],
    ["the row it is on", "#f4f4f5", "background:#f4f4f5"],
  ])(
    "is no wrapper of a layer's own size filled as %s, but fills the layer in another colour",
    async (_, same, behind) => {
      const on = (html: string) =>
        html.replace("position:relative", `position:relative;${behind}`);
      const built = (fill: string) =>
        on(row(around(DRAWING, 0, `background:${fill}`), LABEL));
      assert.deepStrictEqual(await added(built(same), on(DRAWN)), []);
      assert.deepStrictEqual(await added(built("#dc2626"), on(DRAWN)), [
        "1. *Icon* (icon): fill none → #dc2626",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    // One of another colour is compared with the row's border, and is no line of its shadow's.
    ["its border", RULE, 0],
    ["its shadow", "box-shadow:inset 0 -1px #d4d4d8", 5],
  ])(
    "is no line of a row that its cells draw between them: %s",
    async (_, css, others) => {
      const cells = async (row_: string, cell: string) =>
        addedIn(await added(week(row_, cell), week(css, "")));
      assert.deepStrictEqual(await cells("", RULE), []);
      assert.lengthOf(
        await cells("", "border-bottom:1px solid #dc2626"),
        others
      );
      // Nor is one beside the row's own a line of the design's.
      assert.lengthOf(await cells(css, RULE), 5);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["a slide beside it", "width:240px;height:36px", "margin-left:240px"],
    ["what it folds away", "width:240px;height:0", ""],
  ])(
    "is nothing its holder clips away: %s",
    async (_, holder, css) => {
      const clipping = (overflow: string) =>
        `${DRAWN}<div style="position:absolute;left:24px;top:200px;${holder};overflow:${overflow}"><div style="width:120px;height:36px;background:#fee2e2;${css}"></div></div>`;
      assert.deepStrictEqual(await added(clipping("hidden")), []);
      assert.lengthOf(addedIn(await added(clipping("visible"))), 1);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    "transform:translateX(0)",
    "translate:0 1px",
    "rotate:360deg",
    "scale:1.01",
    "perspective:400px",
    "filter:brightness(1)",
    "backdrop-filter:blur(1px)",
    "will-change:transform",
    "contain:layout",
  ])(
    "is nothing clipped away by the holder it is fixed in, by its %s",
    async (css) => {
      const clipping = (overflow: string) =>
        `${DRAWN}<div style="position:absolute;left:24px;top:200px;width:240px;height:36px;overflow:${overflow};${css}"><div style="position:fixed;left:260px;top:0;width:120px;height:36px;background:#fee2e2"></div></div>`;
      assert.deepStrictEqual(await added(clipping("hidden")), []);
      assert.lengthOf(addedIn(await added(clipping("visible"))), 1);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is no wrapper in the colour a translucent row is seen in, but is one in the colour it is set in",
    async () => {
      const on = (html: string) =>
        html.replace(
          "position:relative",
          "position:relative;background:#ff000080"
        );
      const built = (fill: string) =>
        on(row(around(DRAWING, 4, `background:${fill}`), LABEL));
      assert.deepStrictEqual(await added(built("#ff7f7f"), on(DRAWN)), []);
      assert.lengthOf(addedIn(await added(built("#ff0000"), on(DRAWN))), 1);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is a white box on a photo, and no wrapper as white as the card on the photo it is in",
    async () => {
      const on = (inside: string) =>
        `<div data-ed-node="group" style="position:relative;width:240px;height:120px;${PHOTO}">${inside}</div>`;
      const sheet = (inside: string) =>
        `<div data-ed-node="card" style="position:absolute;left:20px;top:20px;width:160px;height:80px;background:#ffffff">${inside}</div>`;
      const box =
        '<div style="position:absolute;left:10px;top:10px;width:24px;height:24px;background:#ffffff"></div>';
      assert.deepStrictEqual(await added(on(sheet(box)), on(sheet(""))), []);
      assert.lengthOf(addedIn(await added(on(box), on(""))), 1);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is one line for two drawings at one place",
    async () => {
      const star = (css: string) =>
        drawing("", `position:absolute;left:24px;top:200px;${css}`);
      assert.lengthOf(
        addedIn(await added(DRAWN + star("color:#d4d4d8") + star(""))),
        1
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is no second photo over the one a component of the design draws",
    async () => {
      const at = photo(
        "position:absolute;left:8px;top:8px;width:24px;height:24px"
      );
      const holder = (inside: string) =>
        `<div data-ed-node="avatar" style="position:relative;width:240px;height:40px">${inside}</div>`;
      assert.deepStrictEqual(await added(holder(at + at), holder(at)), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is one photo where another as large is under it",
    async () => {
      const at = (css: string) =>
        photo(
          `position:absolute;left:24px;top:200px;width:24px;height:24px;${css}`
        );
      assert.deepStrictEqual(await added(DRAWN + at("") + at("")), [
        "1. *Page* (root): a picture in it, 24×24 at 24, 200, is not in the design",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "a box",
      icon("", "width:16px;height:16px;background:#dc2626"),
      "a box in it, 16×16 at 24, 10, fill #dc2626,",
    ],
    ["an icon", drawing(""), "a picture in it, 16×16 at 24, 10,"],
  ])(
    "is listed between an icon as large and the label, the space it moved under it: %s",
    async (_, inside, line) => {
      assert.deepStrictEqual(await added(row(DRAWING, inside, LABEL)), [
        `1. *Group* (group): ${line} is not in the design`,
        "   - follows from it: *Group* (group): gap 8 → 32",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "has no size under it that it did not make larger",
    async () => {
      const built = row(DRAWING, LABEL, DOT);
      const sized = async (width: number) =>
        (
          await against(
            DRAWN,
            unnamed(built.replace("width:240px", `width:${width}px`)),
            {
              group: {
                crossAlign: "center",
                name: "Group",
                type: "row",
                width: 240,
              },
            }
          )
        ).slice(1);
      const dot =
        "*Group* (group): a box in it, 8×8 at 112, 14, fill #dc2626, is not in the design";
      assert.deepStrictEqual(await sized(200), [
        `1. ${dot}`,
        "2. *Group* (group): size 240×36 → 200×36",
      ]);
      assert.deepStrictEqual(await sized(280), [
        `1. ${dot}`,
        "   - follows from it: *Group* (group): size 240×36 → 280×36",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "the page's own background, which the design leaves to the application",
      `<div style="position:absolute;inset:0;background:#fafafa"></div>${DRAWN}`,
      DRAWN,
    ],
    [
      "a backdrop as large as the page",
      `${DRAWN}<div style="position:fixed;inset:0;background:#00000080"></div>`,
      DRAWN,
    ],
    [
      "the empty star under a star, at one place",
      row(
        `<span style="position:relative;display:flex">${drawing("", "position:absolute;left:0;top:0;color:#d4d4d8")}${DRAWING}</span>`,
        LABEL
      ),
      DRAWN,
    ],
    [
      "a checkbox kept for a reader alone, a pixel large",
      row(
        DRAWING,
        LABEL,
        '<input type="checkbox" style="margin:0;width:1px;height:1px;clip-path:inset(50%)">'
      ),
      DRAWN,
    ],
    [
      "a bar with nothing to show yet",
      row(DRAWING, LABEL, icon("", "width:0;height:4px")),
      DRAWN,
    ],
    [
      "a drawing with nothing in it",
      row(
        DRAWING,
        LABEL,
        '<svg style="flex:none;width:16px;height:16px"></svg>'
      ),
      DRAWN,
    ],
    [
      "a box its photo covers whole",
      avatar("", photo()),
      `<img data-ed-node="avatar" src="${SAIL}" style="width:40px;height:40px;border-radius:999px">`,
    ],
    [
      "a second photo over the first",
      bare(
        photo("width:80px;height:60px") +
          photo("width:80px;height:60px;margin-left:-80px;opacity:0.5")
      ),
      photo("width:80px;height:60px").replace(
        "<img",
        '<img data-ed-node="icon"'
      ),
    ],
    [
      "a canvas laid over the page",
      `${DRAWN}<canvas style="position:absolute;inset:0;width:1440px;height:900px"></canvas>`,
      DRAWN,
    ],
    [
      "the background of the application's main part, beside its sidebar",
      `${over("inset:0 0 0 260px;background:#fafafa")}${DRAWN}`,
      DRAWN,
    ],
    [
      "a link kept above the page",
      DRAWN + over(`left:0;top:-60px;width:120px;height:40px;${RED}`),
      DRAWN,
    ],
    [
      "a box kept far to the left of the page",
      DRAWN + over(`left:-9999px;top:60px;width:120px;height:40px;${RED}`),
      DRAWN,
    ],
    [
      "a panel closed to the right of the page",
      DRAWN + over(`left:1440px;top:0;width:320px;height:300px;${RED}`),
      DRAWN,
    ],
    [
      "a divider, as the border of what it is under",
      `<div style="padding-bottom:16px;width:240px;${RULE}">${DRAWN}</div>`,
      `${DRAWN}<div data-ed-node="line" style="width:240px;height:1px;background:#d4d4d8"></div>`,
    ],
    [
      "a component's box in another size and colour",
      control(
        over("left:2px;top:6px;width:14px;height:12px;background:#2563eb")
      ),
      dotted(4),
    ],
    ["a component's box in another place", dotted(180), dotted(4)],
    [
      "a component's icon drawn much larger",
      control(drawing("", "width:40px;height:40px")),
      control(drawing("")),
    ],
    [
      "a stripe on a card whose gradient the build lost",
      card(
        'data-ed-node="card"',
        "none",
        DRAWN + over(`left:0;top:0;width:4px;height:68px;${RED}`),
        "position:relative"
      ),
      card(
        'data-ed-node="card"',
        "linear-gradient(90deg,#fecaca,#bfdbfe)",
        DRAWN
      ),
    ],
  ])(
    "is not %s",
    async (_, built, drawn) => {
      assert.deepStrictEqual(addedIn(await added(built, drawn)), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "a border on the application's main part",
      over("inset:0 0 0 260px;border:1px solid #dc2626") + DRAWN,
      DRAWN,
      ["*Page* (root): a box in it, 1180×900 at 260, 0, border 1 #dc2626,"],
    ],
    [
      "a photo as large as the application's main part",
      photo("position:absolute;left:260px;top:0;width:1180px;height:900px") +
        DRAWN,
      DRAWN,
      ["*Page* (root): a picture in it, 1180×900 at 260, 0,"],
    ],
    [
      "a drawing with nothing in it, on a fill",
      row(
        DRAWING,
        LABEL,
        `<svg style="flex:none;width:16px;height:16px;${RED}"></svg>`
      ),
      DRAWN,
      ["*Group* (group): a picture in it, 16×16 at 112, 10,"],
    ],
    [
      "a photo, for the frame it covers too",
      row(
        DRAWING,
        LABEL,
        bare(
          photo("flex:none;width:24px;height:24px;margin:-3px"),
          "box-sizing:border-box;width:20px;height:20px;border:1px solid #dc2626"
        )
      ),
      DRAWN,
      ["*Group* (group): a picture in it, 24×24 at 110, 6,"],
    ],
    [
      "a box with a border, filled as the page",
      row(
        bare(
          DRAWING,
          "padding:4px;margin:-5px;background:#ffffff;border:1px solid #dc2626"
        ),
        LABEL
      ),
      DRAWN,
      ["*Group* (group): a box in it, 26×26 at -5, 5, border 1 #dc2626,"],
    ],
    [
      "one of two, where one is a component's in another place",
      dotted(100, 180),
      dotted(4),
      ["*Control* (control): a box in it, 8×8 at 180, 8, fill #dc2626,"],
    ],
    [
      "a box behind a component's icon, though it lost one like it",
      control(
        over(`display:flex;left:0;top:0;padding:4px;${RED}`, drawing(""))
      ),
      control(
        over("display:flex;left:4px;top:4px", drawing("")) +
          over(`left:170px;top:0;width:24px;height:24px;${RED}`)
      ),
      ["*Control* (control): a box in it, 24×24 at 0, 0, fill #dc2626,"],
    ],
    [
      "a box on a component's part, placed in the component",
      control(
        over(
          "left:100px;top:0;width:60px;height:24px;background:#f4f4f5",
          over(`left:4px;top:8px;width:8px;height:8px;${RED}`)
        )
      ),
      control(
        over("left:100px;top:0;width:60px;height:24px;background:#f4f4f5")
      ),
      ["*Control* (control): a box in it, 8×8 at 104, 8, fill #dc2626,"],
    ],
    [
      "a box with a border in the colour of a line lost elsewhere",
      week("", "") +
        over(
          "left:600px;top:300px;width:40px;height:40px;border:1px solid #d4d4d8"
        ),
      week(RULE, ""),
      ["*Page* (root): a box in it, 42×42 at 600, 300, border 1 #d4d4d8,"],
    ],
    [
      "an icon where a component's wider box was",
      control(over("left:4px;top:4px", drawing(""))),
      control(over(`left:4px;top:4px;width:40px;height:16px;${RED}`)),
      ["*Control* (control): a picture in it, 16×16 at 4, 4,"],
    ],
  ])(
    "is still listed: %s",
    async (_, built, drawn, lines) => {
      assert.deepStrictEqual(
        addedIn(await added(built, drawn)).map((line) =>
          line.replace(LINE_NUMBER, "")
        ),
        lines.map((line) => `${line} is not in the design`)
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed beside what is missing, each once",
    async () => {
      const label = '1. Text "Berth log" is missing (*Hint* (hint))';
      const red = "2. *Control* (control): a box in it, 40×16 at 150, 4,";
      assert.deepStrictEqual(
        await added(
          `<div style="box-sizing:border-box;padding:12px;margin:-12px;background:#f4f4f5">${row(DRAWING)}</div>`
        ),
        [
          label,
          "2. *Page* (root): a box in it, 264×60 at 12, 64, fill #f4f4f5, is not in the design",
        ]
      );
      // What is drawn where the label was may stand for it.
      assert.deepStrictEqual(
        await added(row(DRAWING, icon("", "width:40px;height:12px"))),
        [label]
      );
      assert.deepStrictEqual(
        await added(
          control(over(`left:150px;top:4px;width:40px;height:16px;${RED}`)),
          dotted(4)
        ),
        [
          "1. *Control* (control): a box in it, 8×8 at 4, 8, is missing",
          `${red} fill #dc2626, is not in the design`,
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told by its texts, where the design has none of them",
    async () => {
      assert.deepStrictEqual(
        await added(
          row(
            DRAWING,
            LABEL,
            bare(
              '<span style="font:12px/16px sans-serif">New</span>',
              `padding:2px 8px;${RED}`
            )
          )
        ),
        ['1. Text "New" is not in the design (in *Group* (group))']
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed beside a gradient lost behind it, as one mistake is not the other",
    async () => {
      const gradient = "linear-gradient(90deg,#fecaca,#bfdbfe)";
      const beside = over(`left:600px;top:300px;width:8px;height:8px;${RED}`);
      assert.deepStrictEqual(
        reported(
          await windowOf(DRAWN, "", `background:${gradient}`),
          await windowOf(unnamed(DRAWN) + beside, "")
        ).slice(1),
        [
          "1. *Page* (root): fill gradient → none",
          "2. *Page* (root): a box in it, 8×8 at 600, 300, fill #dc2626, is not in the design",
        ]
      );
      assert.deepStrictEqual(
        await added(
          card('data-ed-node="card"', "none", row(DRAWING, LABEL, DOT)),
          card('data-ed-node="card"', gradient, DRAWN)
        ),
        [
          "1. *Card* (card): fill gradient → none",
          "2. *Group* (group): a box in it, 8×8 at 112, 14, fill #dc2626, is not in the design",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed in a component beside the fill its own box lost",
    async () => {
      const filled = (css: string) =>
        `<div data-ed-node="picker" style="width:240px;height:36px"><div style="${css}"><span style="font:14px/20px sans-serif">North pier</span></div></div>`;
      assert.deepStrictEqual(
        await added(
          filled(`width:200px;height:30px;${RED}`),
          filled("width:240px;height:36px;background:#f4f4f5")
        ),
        [
          "1. *Picker* (picker): fill #f4f4f5 → none",
          "2. *Picker* (picker): a box in it, 200×30 at 0, 0, fill #dc2626, is not in the design",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  const VIEW = `background-size:cover;${PHOTO}`;
  const TINT = "background-color:#f4f4f5";
  const onRow = (css: string, html = DRAWN) =>
    html.replace("position:relative", `position:relative;${css}`);
  const ITS_AVATAR =
    "1. *Avatar* (avatar): its picture, 40×40, is not in the design";
  const ITS_PICTURE =
    "1. *Group* (group): its picture, 240×36, is not in the design";

  it.each([
    ["behind the whole layer", onRow(VIEW), DRAWN, [ITS_PICTURE]],
    [
      "over the fill of the layer",
      onRow(`${TINT};${VIEW}`),
      onRow(TINT),
      [ITS_PICTURE],
    ],
    [
      "in the place of the fill",
      onRow(VIEW),
      onRow(TINT),
      [
        ITS_PICTURE,
        "   - follows from it: *Group* (group): fill #f4f4f5 → none",
      ],
    ],
    [
      "on a wrapper of the layer's size, and on the layer",
      `<div style="width:240px;${VIEW}">${onRow(`border-radius:8px;${VIEW}`)}</div>`,
      DRAWN,
      [ITS_PICTURE],
    ],
    [
      "with another fill behind it",
      onRow(`${RED};${VIEW}`),
      onRow(TINT),
      [
        "1. *Group* (group): fill #f4f4f5 → #dc2626",
        "2. *Group* (group): its picture, 240×36, is not in the design",
      ],
    ],
    [
      "that another layer lost",
      avatar("") + onRow(VIEW),
      avatar(VIEW) + DRAWN,
      [
        "1. *Avatar* (avatar): its picture, 40×40, is missing",
        "2. *Group* (group): its picture, 240×36, is not in the design",
      ],
    ],
    [
      "beside a dot added in the layer",
      onRow(VIEW, row(DRAWING, LABEL, DOT)),
      DRAWN,
      [
        ITS_PICTURE,
        "2. *Group* (group): a box in it, 8×8 at 112, 14, fill #dc2626, is not in the design",
      ],
    ],
    [
      "an image that fills a component's box",
      avatar("", photo()),
      avatar(""),
      [ITS_AVATAR],
    ],
  ])(
    "is a layer's own picture where the design has the layer without one: %s",
    async (_, built, drawn, lines) => {
      assert.deepStrictEqual(await added(built, drawn), lines);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["the design's, drawn as an image", avatar("", photo()), avatar(VIEW)],
    [
      "the design's, on a box in the layer",
      avatar(VIEW),
      avatar("", bare("", `width:40px;height:40px;${VIEW}`)),
    ],
    [
      "one the design's styles draw over the layer",
      onRow(VIEW),
      `<style>.view::before { content:""; position:absolute; inset:0; ${VIEW.replaceAll("&quot;", '"')} }</style>${DRAWN.replace("<div", '<div class="view"')}`,
    ],
    [
      "covered by what is over it",
      `<div style="width:240px;${VIEW}">${onRow("background:#ffffff")}</div>`,
      DRAWN,
    ],
  ])(
    "is no picture of a layer's when it is %s",
    async (_, built, drawn) => {
      assert.deepStrictEqual(await added(built, drawn), []);
    },
    BROWSER_TIMEOUT
  );

  const second = (css: string) => avatar(css).replace("avatar", "hint");

  it.each([
    ["on a layer", avatar("") + second(VIEW), avatar(VIEW) + second("")],
    [
      "in a box of its own",
      avatar("") + bare("", `width:40px;height:40px;${VIEW}`),
      avatar(VIEW),
    ],
  ])(
    "is no picture added when it may be the one another layer lost, moved %s",
    async (_, built, drawn) => {
      assert.deepStrictEqual(await added(built, drawn), [
        "1. *Avatar* (avatar): its picture, 40×40, is missing",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is added beside a photo another layer lost when it is a drawing of its size",
    async () => {
      const chevron = `<div style="position:absolute;left:200px;top:-2px">${drawing("").replaceAll("16px", "40px")}</div>`;
      assert.deepStrictEqual(
        await added(
          avatar("") + row(DRAWING, LABEL, chevron),
          avatar(VIEW) + DRAWN
        ),
        [
          "1. *Avatar* (avatar): its picture, 40×40, is missing",
          "2. *Group* (group): a picture in it, 40×40 at 200, -2, is not in the design",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  // What styles draw in an element is in a sheet: no `style` attribute says it.
  const withAfter = (rule: string, html: string) =>
    `<style>.own { position:relative } .own::after { ${rule} }</style>${html.replace("<div", '<div class="own"')}`;
  const DROP = `content:"";position:absolute;`;
  const THUMB =
    "position:absolute;left:18px;top:2px;width:16px;height:16px;border-radius:99px;background:#ffffff";
  const track = (inside = "") =>
    `<div data-ed-node="control" style="position:relative;width:36px;height:20px;border-radius:99px;background:#2563eb">${inside}</div>`;
  const bars = [40, 70, 30]
    .map((height, k) =>
      bare(
        "",
        `position:absolute;bottom:0;left:${20 + k * 70}px;width:40px;height:${height}px;background:#2563eb`
      )
    )
    .join("");
  const chart = (inside: string) =>
    `<div data-ed-node="banner" style="position:relative;width:240px;height:100px">${inside}</div>`;
  const markAt = (at: string) =>
    `${TINT};${PHOTO};background-repeat:no-repeat;background-position:${at};background-size:12px`;
  const bordered = (css: string) =>
    `<div data-ed-node="chip" style="box-sizing:border-box;width:240px;height:80px;${css}"></div>`;

  it.each([
    [
      "a part its styles draw after it",
      withAfter(`content:"";${THUMB}`, track()),
      track(bare("", THUMB)),
      [],
    ],
    [
      "an edge its styles draw after it",
      withAfter(`${DROP}inset:0;border:1px solid #a1a1aa`, bordered(TINT)),
      bordered(`${TINT};box-shadow:inset 0 0 0 1px #a1a1aa`),
      [],
    ],
    [
      "a canvas that draws its parts",
      chart('<canvas style="display:block;width:240px;height:100px"></canvas>'),
      chart(bars),
      [],
    ],
    ["a picture of its parts", chart(photo()), chart(bars), []],
    [
      "a canvas over it, which may be seen through",
      avatar(
        TINT,
        '<canvas style="display:block;width:40px;height:40px"></canvas>'
      ),
      avatar(TINT),
      [],
    ],
    [
      "a shimmer its styles draw over it",
      withAfter(
        `${DROP}inset:0;background:linear-gradient(90deg,transparent,#ffffff,transparent)`,
        avatar(TINT)
      ),
      avatar(TINT),
      [],
    ],
    [
      "a small one the design's styles draw in it",
      onRow(markAt("right 12px center")),
      withAfter(
        `${DROP}right:14px;top:12px;width:7px;height:7px;background:#71717a`,
        onRow(TINT)
      ),
      [],
    ],
    [
      "the sign it lost",
      onRow(markAt("right 12px center")),
      onRow(
        TINT,
        row(
          DRAWING,
          LABEL,
          '<b style="position:absolute;right:12px;top:8px;font:14px/20px sans-serif">×</b>'
        )
      ),
      ['1. Text "×" is missing (*Group* (group))'],
    ],
    [
      "the border it lost",
      bordered(VIEW),
      bordered("border:1px dashed #a1a1aa"),
      ["1. *chip* (chip): border 1 #a1a1aa → none"],
    ],
    [
      "clipped away with its layer",
      `<div style="overflow:hidden;width:240px;height:40px"><div style="margin-left:240px">${avatar(VIEW)}</div></div>`,
      `<div style="overflow:hidden;width:240px;height:40px"><div style="margin-left:240px">${avatar("")}</div></div>`,
      [],
    ],
  ])(
    "is no picture of a layer's that may be drawn otherwise in the design: %s",
    async (_, built, drawn, lines) => {
      assert.deepStrictEqual(await added(built, drawn), lines);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "a filter over it",
      avatar("", photo("width:100%;height:100%;filter:grayscale(1)")),
      avatar(""),
      [ITS_AVATAR],
    ],
    [
      "a border of another colour",
      bordered(`border:1px solid #dc2626;${VIEW}`),
      bordered("border:1px solid #a1a1aa"),
      [
        "1. *chip* (chip): border 1 #a1a1aa → 1 #dc2626",
        "2. *chip* (chip): its picture, 240×80, is not in the design",
      ],
    ],
    [
      "the border another layer lost",
      avatar(VIEW) + bordered(""),
      avatar("") + bordered("border:1px solid #a1a1aa"),
      [
        "1. *chip* (chip): border 1 #a1a1aa → none",
        "2. *Avatar* (avatar): its picture, 40×40, is not in the design",
      ],
    ],
    [
      "the photo it lies on, which both have",
      onRow(VIEW, row(avatar(VIEW), LABEL)),
      onRow(VIEW, row(avatar(""), LABEL)),
      [ITS_AVATAR],
    ],
    [
      "another layer whose styles draw after it in the design",
      avatar(VIEW) + DRAWN,
      avatar("") +
        withAfter(
          `${DROP}left:8px;top:8px;width:16px;height:16px;background:#71717a`,
          DRAWN
        ),
      [ITS_AVATAR],
    ],
  ])(
    "is a layer's own picture beside %s",
    async (_, built, drawn, lines) => {
      assert.deepStrictEqual(await added(built, drawn), lines);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed for the second of two where the design lost one",
    async () => {
      const at = (top: number, height: number, colour: string) =>
        `<div style="position:absolute;left:180px;top:${top}px;width:40px;height:${height}px;background:${colour}"></div>`;
      const lines = await added(
        row(DRAWING, LABEL, at(4, 12, "#dc2626"), at(16, 12, "#16a34a")),
        row(DRAWING, LABEL, at(4, 24, "#2563eb"))
      );
      assert.deepStrictEqual(
        lines.filter((line) => line.includes("is not in the design")),
        [
          "1. *Group* (group): a box in it, 40×12 at 180, 16, fill #16a34a, is not in the design",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is on the part of a layer that shows it, with its place there",
    async () => {
      const framed = (size: number, css: string) =>
        bare(
          "",
          `box-sizing:border-box;width:${size}px;height:${size}px;border:1px solid #71717a;${css}`
        );
      const holding = (css: string, view: string) =>
        `<div data-ed-node="card" style="box-sizing:border-box;width:272px;padding:16px;${css}">${framed(40, view)}${LABEL}${framed(60, view)}</div>`;
      assert.deepStrictEqual(
        await added(holding("", VIEW), holding(TINT, "")),
        [
          "1. *Card* (card): fill #f4f4f5 → none",
          "2. *Card* (card): a picture in it, 40×40 at 16, 16, is not in the design",
          "3. *Card* (card): a picture in it, 60×60 at 16, 76, is not in the design",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is no picture added when it is the design's own, drawn at another place",
    async () => {
      const moved = `<div style="padding:25px 0 0 60px">${avatar("", photo())}</div>`;
      const lines = await added(moved, avatar("", photo()));
      assert.deepStrictEqual(
        lines.filter((line) => line.includes("its picture")),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is no picture told of beside a gradient's or a box's own fill, nor on the page itself",
    async () => {
      assert.deepStrictEqual(
        await added(
          onRow(VIEW),
          onRow("background-image:linear-gradient(90deg,#dc2626,#2563eb)")
        ),
        ["1. *Group* (group): fill gradient → none"]
      );
      assert.deepStrictEqual(
        await added(
          row(drawing(""), LABEL),
          row(icon('data-ed-node="icon"'), LABEL)
        ),
        ["1. *Icon* (icon): fill #71717a → none"]
      );
      assert.deepStrictEqual(
        reported(
          await windowOf(DRAWN, "", ""),
          await windowOf(unnamed(DRAWN), "", VIEW)
        ).slice(1),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is no panel over the window, beside the page, unless it holds what is designed",
    async () => {
      const panel = (inside: string, css = "background:#fee2e2") =>
        `<div style="position:fixed;left:400px;top:80px;width:120px;height:40px;${css}">${inside}</div>`;
      const listed = async (built: [string, string], drawn: [string, string]) =>
        reported(
          await windowOf(...drawn),
          await windowOf(unnamed(built[0]), unnamed(built[1]))
        ).slice(1);
      assert.deepStrictEqual(await listed([DRAWN, panel("")], [DRAWN, ""]), []);
      assert.deepStrictEqual(
        await listed([DRAWN, panel(LABEL)], [DRAWN, panel(LABEL, "")]),
        [
          "1. *Page* (root): a box in it, 120×40 at 400, 80, fill #fee2e2, is not in the design",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "has the space it moved listed under it",
    async () => {
      assert.deepStrictEqual(
        await added(
          row(DRAWING, bare(LABEL, "background:#dc2626;padding:8px"))
        ),
        [
          "1. *Group* (group): a box in it, 96×36 at 24, 0, fill #dc2626, is not in the design",
          "   - follows from it: *Group* (group): gap 8 → 16",
        ]
      );
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("an icon a build adds to a row", () => {
  /** The design's four icons, by the letter a test orders them by, and `n`, which it has nowhere. */
  const SHAPES = {
    a: "M2 2h12v12H2z",
    b: "M8 2v12M2 8h12",
    c: "M2 14L8 2l6 12z",
    d: "M3 8h10M9 4l4 4-4 4",
    n: "M2 5h12M2 11h12",
  };
  type Letter = keyof typeof SHAPES;
  /** An icon, `more` added to its drawing where another library draws it a little differently. */
  const glyph = (k: Letter, css = "", more = "") =>
    `<svg data-ed-node="${k}" viewBox="0 0 16 16" style="display:block;flex:none;width:16px;height:16px;fill:none;stroke:#18181b;${css}"><path d="${SHAPES[k]}${more}"/></svg>`;
  const boxedAs = (css: string) => (k: Letter) =>
    `<button data-ed-node="${k}_button" style="box-sizing:border-box;display:flex;flex:none;align-items:center;justify-content:center;width:32px;height:32px;padding:0;border:0;background:none;${css}">${glyph(k)}</button>`;
  const BORDERED = "border:1px solid #a1a1aa;border-radius:6px";
  /** What draws one icon of a row, by its letter. */
  type Drawn = (k: Letter) => string;
  const lineOf = (order: string, drawn: Drawn, css = "") =>
    `<div data-ed-node="bar" style="display:flex;align-items:center;gap:8px;${css}">${([...order] as Letter[]).map(drawn).join("")}</div>`;
  const page = (inside: string) =>
    `<div style="display:flex;flex-direction:column;align-items:flex-start;gap:16px"><h1 data-ed-node="title" style="margin:0;font:700 24px/36px sans-serif">Moorings</h1>${inside}<p data-ed-node="foot" style="margin:0;font:16px/24px sans-serif">Back at noon</p></div>`;
  const LAYERS: DesignLayers = {
    ...Object.fromEntries(
      Object.keys(SHAPES).flatMap((k) => [
        [k, { name: `Icon ${k}`, type: "image" }],
        [`${k}_button`, { name: `Button ${k}`, type: "row" }],
      ])
    ),
    bar: { name: "Bar", type: "row" },
    foot: { name: "Foot", type: "text" },
    title: { name: "Title", type: "text" },
    tools: { name: "Tools", type: "row" },
  };
  const COLUMN: DesignLayers = {
    ...LAYERS,
    bar: { name: "Bar", type: "column" },
  };
  const listed = async (drawn: string, built: string, layers = LAYERS) =>
    (await against(page(drawn), unnamed(page(built)), layers)).slice(1);
  const DOWN = "flex-direction:column";
  /** What is listed of `what` the build adds, and of what the space it takes `moved`, if it did. */
  const added = (what: string, moved = "", around = "*Bar* (bar)") => [
    `1. ${around}: ${what}, is not in the design`,
    ...(moved === "" ? [] : [`   - follows from it: ${around}: ${moved}`]),
  ];
  const icon16 = (at: string, moved?: string) =>
    added(`a picture in it, 16×16 at ${at}`, moved);

  it.each([
    ["at its start", "nabcd", icon16("0, 0", "inset left 0 → 24")],
    ["between two others", "abncd", icon16("48, 0", "gap 8 → 32")],
    ["before the last", "abcnd", icon16("72, 0", "gap 8 → 32")],
    ["at its end", "abcdn", icon16("96, 0")],
  ])(
    "is named where it stands: %s",
    async (_, order, lines) => {
      const inRow = (letters: string) => lineOf(letters, (k) => glyph(k));
      assert.deepStrictEqual(await listed(inRow("abcd"), inRow(order)), lines);
    },
    BROWSER_TIMEOUT
  );

  it(
    "tells nothing else of a row that fills the page in the design, and is as wide as its buttons in the build",
    async () => {
      const filling = (order: string, css = "") =>
        `<div data-ed-node="main" style="display:flex;flex-direction:column;gap:16px;width:100%;${css}">${lineOf(order, boxedAs(BORDERED))}<p data-ed-node="foot" style="margin:0;font:16px/24px sans-serif">Back at noon</p></div>`;
      const lines = await against(
        filling("abcd"),
        unnamed(filling("nabcd", "align-items:flex-start")),
        { ...LAYERS, main: { name: "Main", type: "column" } }
      );
      assert.deepStrictEqual(lines.slice(1), [
        "1. *Main* (main): a box in it, 32×32 at 0, 0, border 1 #a1a1aa, is not in the design",
        "   - follows from it: *Bar* (bar): inset left 0 → 40",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is named where it stands in a row a component draws, whose icons are no layers",
    async () => {
      const inRow = (letters: string) => lineOf(letters, (k) => glyph(k));
      assert.deepStrictEqual(
        await listed(
          inRow("abcd").replaceAll(/<svg data-ed-node="\w"/g, "<svg"),
          inRow("abncd")
        ),
        icon16("48, 0", "gap 8 → 32")
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is named where it stands in a column",
    async () => {
      const inColumn = (letters: string) =>
        lineOf(letters, (k) => glyph(k), DOWN);
      assert.deepStrictEqual(
        await listed(inColumn("abcd"), inColumn("anbcd"), COLUMN),
        icon16("0, 24", "gap 8 → 32")
      );
    },
    BROWSER_TIMEOUT
  );

  describe.each([
    ["a border", BORDERED, "border 1 #a1a1aa"],
    ["a fill", "background:#e4e4e7", "fill #e4e4e7"],
  ])("is named with its button's box, which has %s", (_, css, looks) => {
    it.each([
      ["at its start", "nabcd", "0, 0", "inset left 0 → 40"],
      ["between two others", "abncd", "80, 0", "gap 8 → 48"],
      ["at its end", "abcdn", "160, 0", ""],
    ])(
      "%s",
      async (_where, order, at, moved) => {
        const inRow = (letters: string) => lineOf(letters, boxedAs(css));
        assert.deepStrictEqual(
          await listed(inRow("abcd"), inRow(order)),
          added(`a box in it, 32×32 at ${at}, ${looks}`, moved)
        );
      },
      BROWSER_TIMEOUT
    );
  });

  it(
    "is named where it stands in a button that draws nothing",
    async () => {
      const inRow = (letters: string) => lineOf(letters, boxedAs(""));
      assert.deepStrictEqual(
        await listed(inRow("abcd"), inRow("abncd")),
        icon16("88, 8", "gap 8 → 48")
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    // The row is no larger than its icon: the box around it is told of.
    [
      "one",
      "a",
      "na",
      added(
        "a picture in it, 16×16 at 24, 128",
        "inset left 24 → 48",
        "*Page* (root)"
      ),
    ],
    ["two", "ab", "nab", icon16("0, 0", "inset left 0 → 24")],
    ["three", "abc", "nabc", icon16("0, 0", "inset left 0 → 24")],
  ])(
    "is named where it stands in a row of %s",
    async (_, drawn, built, lines) => {
      const inRow = (letters: string) => lineOf(letters, (k) => glyph(k));
      assert.deepStrictEqual(await listed(inRow(drawn), inRow(built)), lines);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["at the start", "nabcd", icon16("0, 4", "inset left 0 → 24")],
    ["between two others", "abncd", icon16("56, 4", "gap 8 → 32")],
  ])(
    "leaves the sizes, the gaps and the order of the others right, among two sizes: %s",
    async (_, order, lines) => {
      const inRow = (letters: string) =>
        lineOf(letters, (k) =>
          glyph(k, "bd".includes(k) ? "width:24px;height:24px" : "")
        );
      assert.deepStrictEqual(await listed(inRow("abcd"), inRow(order)), lines);
    },
    BROWSER_TIMEOUT
  );

  it(
    "leaves another's wrong colour on that one",
    async () => {
      const red: Drawn = (k) => glyph(k, k === "c" ? "stroke:#dc2626" : "");
      assert.deepStrictEqual(
        await listed(
          lineOf("abcd", (k) => glyph(k)),
          lineOf("nabcd", red)
        ),
        [
          "1. *Icon c* (c): colour #18181b → #dc2626",
          "2. *Bar* (bar): a picture in it, 16×16 at 0, 0, is not in the design",
          "   - follows from it: *Bar* (bar): inset left 0 → 24",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["at its start", "nabcd", "0, 0", "inset left 0 → 24"],
    ["between two others", "abncd", "48, 0", "gap 8 → 32"],
  ])(
    "leaves another's wrong size on that one, and the space it takes under itself: %s",
    async (_, order, at, moved) => {
      const larger: Drawn = (k) =>
        glyph(k, k === "c" ? "width:20px;height:20px" : "");
      assert.deepStrictEqual(
        await listed(
          lineOf("abcd", (k) => glyph(k), "align-items:flex-start"),
          lineOf(order, larger, "align-items:flex-start")
        ),
        [...icon16(at, moved), "2. *Icon c* (c): size 16×16 → 20×20"]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "leaves the space another's wrong size takes under that one",
    async () => {
      const atEnd = (letters: string, css = "") =>
        lineOf(
          letters,
          (k) => glyph(k, k === "c" ? css : ""),
          "justify-content:flex-end;width:400px"
        );
      assert.deepStrictEqual(
        await listed(atEnd("abcd"), atEnd("nabcd", "width:14px;height:14px")),
        [
          "1. *Bar* (bar): a picture in it, 16×16 at 290, 0, is not in the design",
          "2. *Icon c* (c): size 16×16 → 14×14",
          "   - follows from it: *Bar* (bar): inset left 312 → 314",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is named beside one so large that the two are hardly larger than it",
    async () => {
      const large: Drawn = (k) =>
        glyph(
          k,
          `width:${k === "n" ? 12 : 64}px;height:${k === "n" ? 12 : 64}px`
        );
      assert.deepStrictEqual(
        await listed(lineOf("ab", large), lineOf("anb", large)),
        [
          "1. *Bar* (bar): a picture in it, 12×12 at 72, 26, is not in the design",
          "   - follows from it: *Bar* (bar): gap 8 → 28",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "leaves another's icon its own where it is of another size in a holder that moved",
    async () => {
      const held =
        (margin: number, size: number): Drawn =>
        (k) =>
          `<button data-ed-node="${k}_button" style="box-sizing:border-box;display:flex;flex:none;width:128px;height:120px;padding:0;background:none;${BORDERED}"><span data-ed-node="${k}_holder" style="box-sizing:border-box;display:flex;align-items:center;justify-content:center;width:48px;height:48px;margin:${margin}px 0 0 ${margin}px;border:1px solid #2563eb">${glyph(k, k === "b" ? `width:${size}px;height:${size}px` : "")}</span></button>`;
      const holders = Object.fromEntries(
        [..."abc"].map((k) => [
          `${k}_holder`,
          { name: `Holder ${k}`, type: "row" as const },
        ])
      );
      const lines = await listed(
        lineOf("abc", held(0, 16)),
        lineOf("nabc", held(60, 14)),
        { ...LAYERS, ...holders }
      );
      assert.deepStrictEqual(
        lines.filter((line) => !line.includes("inset")),
        [
          "1. *Bar* (bar): a box in it, 128×120 at 0, 0, border 1 #a1a1aa, is not in the design",
          "2. *Icon b* (b): size 16×16 → 14×14",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["of its first", "aabcd", icon16("24, 0", "gap 8 → 32")],
    ["of one further in", "abcbd", icon16("72, 0", "gap 8 → 32")],
  ])(
    "is named alone where it is a second copy %s",
    async (_, order, lines) => {
      const inRow = (letters: string) => lineOf(letters, (k) => glyph(k));
      assert.deepStrictEqual(await listed(inRow("abcd"), inRow(order)), lines);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "in another colour",
      "stroke:#dc2626",
      icon16("0, 0", "inset left 0 → 24"),
    ],
    [
      "of another size",
      "width:24px;height:24px",
      [
        "1. *Bar* (bar): a picture in it, 24×24 at 0, 0, is not in the design",
        "   - follows from it: *Bar* (bar): inset top 0 → 4",
        "   - follows from it: *Bar* (bar): inset bottom 0 → 4",
        "   - follows from it: *Bar* (bar): inset left 0 → 32",
      ],
    ],
  ])(
    "is, of two that show the same picture, the one %s",
    async (_, css, lines) => {
      let copies = 0;
      const first: Drawn = (k) => {
        copies += k === "a" ? 1 : 0;
        return glyph(k, k === "a" && copies === 1 ? css : "");
      };
      assert.deepStrictEqual(
        await listed(
          lineOf("abcd", (k) => glyph(k)),
          lineOf("aabcd", first)
        ),
        lines
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not what the design draws as one icon with the one beside it",
    async () => {
      const wide = `<svg data-ed-node="a" viewBox="0 0 16 16" style="display:block;flex:none;width:40px;height:16px;fill:none;stroke:#18181b"><path d="${SHAPES.a}"/></svg>`;
      const lines = await listed(
        lineOf("abcd", (k) => (k === "a" ? wide : glyph(k))),
        lineOf("nabcd", (k) => glyph(k))
      );
      assert.notInclude(lines.join("\n"), "16×16 at 0, 0, is not");
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["beside a label", "", "51, 128", "inset left 51 → 91"],
    [
      "at the end of a header",
      "margin-left:200px",
      "251, 128",
      "inset left 251 → 291",
    ],
  ])(
    "is named beside the only button of a row: %s",
    async (_, css, at, moved) => {
      const buttons = (letters: string) =>
        `<div style="display:flex"><p data-ed-node="note" style="margin:0;font:14px/32px sans-serif">Tide</p>${lineOf(letters, boxedAs(BORDERED), css)}</div>`;
      assert.deepStrictEqual(
        await listed(buttons("a"), buttons("na"), {
          ...LAYERS,
          note: { name: "Note", type: "text" },
        }),
        added(
          `a box in it, 32×32 at ${at}, border 1 #a1a1aa`,
          moved,
          "*Page* (root)"
        )
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["at its start", "nabcd", "flex-end", "end", icon16("288, 0")],
    [
      "between two others",
      "abncd",
      "center",
      "center",
      icon16("192, 0", "gap 8 → 32"),
    ],
  ] as const)(
    "is named where it stands in a row that shares out its space: %s",
    async (_, order, justify, align, lines) => {
      const inRow = (letters: string) =>
        lineOf(
          letters,
          (k) => glyph(k),
          `width:400px;justify-content:${justify}`
        );
      assert.deepStrictEqual(
        await listed(inRow("abcd"), inRow(order), {
          ...LAYERS,
          bar: { align, name: "Bar", type: "row" },
        }),
        lines
      );
    },
    BROWSER_TIMEOUT
  );

  /** Two groups of icons or buttons, side by side or one under the other. */
  const twoGroups = (first: string, second: string, css = "") =>
    `<div data-ed-node="tools" style="display:flex;gap:24px;${css}">${first}${second}</div>`;
  const groupOf = (letters: string, drawn: Drawn) =>
    `<div style="display:flex;gap:8px">${([...letters] as Letter[]).map(drawn).join("")}</div>`;
  it.each([
    ["one icon", "c", (k: Letter) => glyph(k), "*Bar* (bar)", "0, 0", ""],
    ["one button", "c", boxedAs(BORDERED), "*Tools* (tools)", "0, 8", ""],
    ["buttons", "cd", boxedAs(BORDERED), "*Bar* (bar)", "0, 8", ""],
    [
      "one button, under it",
      "c",
      boxedAs(BORDERED),
      "*Bar* (bar)",
      "0, 0",
      DOWN,
    ],
  ])(
    "is named in its group, and nothing in one of %s beside it",
    async (_, second, drawn, around, at, css) => {
      const groups = (letters: string) =>
        twoGroups(
          lineOf(letters, (k) => glyph(k)),
          groupOf(second, drawn),
          css
        );
      const layers: DesignLayers = {
        ...LAYERS,
        tools: { name: "Tools", type: css === "" ? "row" : "column" },
      };
      assert.deepStrictEqual(
        await listed(groups("ab"), groups("nab"), layers),
        added(`a picture in it, 16×16 at ${at}`, "inset left 0 → 24", around)
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["at its start", "nab", icon16("0, 0", "inset left 0 → 24")],
    ["at its end", "abn", icon16("48, 0")],
  ])(
    "is named in its group, and nothing in the group beside it: %s",
    async (_, first, lines) => {
      const groups = (letters: string) =>
        twoGroups(
          lineOf(letters, (k) => glyph(k)),
          groupOf("cd", (k) => glyph(k))
        );
      assert.deepStrictEqual(await listed(groups("ab"), groups(first)), lines);
    },
    BROWSER_TIMEOUT
  );

  it(
    "has the gaps of a row it breaks further on listed under it",
    async () => {
      const inRow = (letters: string) =>
        lineOf(letters, (k) => glyph(k), "flex-wrap:wrap;width:88px");
      assert.deepStrictEqual(
        await listed(inRow("abcd"), inRow("abncd")),
        icon16("48, 0", "gap 8 → 32")
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is counted, and none of the others told of, where they are another library's",
    async () => {
      const other: Drawn = (k) => glyph(k, "", "M1 1h.5");
      assert.deepStrictEqual(
        await listed(
          lineOf("abcd", (k) => glyph(k)),
          lineOf("nabcd", other)
        ),
        icon16("96, 0")
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not told of in a row that has as many as the design",
    async () => {
      const inRow = (letters: string) => lineOf(letters, (k) => glyph(k));
      assert.deepStrictEqual(await listed(inRow("abcd"), inRow("nabc")), []);
      assert.deepStrictEqual(await listed(inRow("abcd"), inRow("abcd")), []);
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("what the cells of a row draw", () => {
  const FILL = "background:#f4f4f5";
  const BLUE = "background:#dbeafe";
  const under = (css: string) => `border-bottom:${css}`;
  const RULE = under("1px solid #d4d4d8");
  const OVER = "border-top:1px solid #d4d4d8";
  const ROUND = "border:1px solid #d4d4d8;border-radius:12px";
  interface Looks {
    /** What every cell is drawn as. */
    readonly cell?: string;
    /** What a cell is drawn as besides, by its place. */
    readonly nth?: Readonly<Record<number, string>>;
    readonly row?: string;
  }
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  /** A row of five cells 48 px wide, or `down` a column of five 36 px high, each around its day. */
  const days = ({ cell = "", nth = {}, row = "" }: Looks, down = false) =>
    `<div data-ed-node="group" style="box-sizing:border-box;display:flex;width:240px;${down ? "flex-direction:column" : "height:36px"};${row}">${DAYS.map(
      (day, k) =>
        `<div data-ed-node="cell${k}" style="box-sizing:border-box;width:${down ? 240 : 48}px;height:36px;${cell};${nth[k] ?? ""}"><span data-ed-node="day${k}" style="display:block;font:14px/20px sans-serif">${day}</span></div>`
    ).join("")}</div>`;
  /** The same with cells that are no layers, as a component's are. */
  const plain = (looks: Looks, down = false) =>
    days(looks, down).replaceAll(/data-ed-node="cell\d"/g, "");
  /** What the check lists of `built` against `drawn`, one text on either side of it. */
  const listed = async (drawn: string, built: string) => {
    const page = (inside: string) =>
      `<div data-ed-node="stack" style="display:flex;flex-direction:column;gap:16px;width:240px;padding:24px"><p data-ed-node="top" style="margin:0">Berths</p>${inside}<p data-ed-node="end" style="margin:0">Tides</p></div>`;
    return (await against(page(drawn), unnamed(page(built)))).slice(1);
  };
  const ALL = "*cell0* (cell0) and 4 more like it (cell1, cell2, cell3, cell4)";
  /** What is listed on the row where the build draws none of its look. */
  const LOST_FILL = "*Group* (group): fill #f4f4f5 → none";
  const LOST_LINE = "*Group* (group): border 1 #d4d4d8 → none";

  describe.each([
    ["cells that are layers", days],
    ["cells that are no layers", plain],
  ])("%s", (_, design) => {
    it.each<[string, Looks, Looks]>([
      ["the line under it", { row: RULE }, { cell: RULE }],
      [
        "the lines above and under it",
        { row: `${OVER};${RULE}` },
        { cell: `${OVER};${RULE}` },
      ],
      ["its fill", { row: FILL }, { cell: FILL }],
      [
        "its fill and its line",
        { row: `${FILL};${RULE}` },
        { cell: `${FILL};${RULE}` },
      ],
      [
        "a fill seen through",
        { row: "background:#18181b14" },
        { cell: "background:#18181b14" },
      ],
      [
        "a frame",
        { row: "border:1px solid #d4d4d8" },
        {
          cell: `${OVER};${RULE}`,
          nth: {
            0: "border-left:1px solid #d4d4d8",
            4: "border-right:1px solid #d4d4d8",
          },
        },
      ],
      [
        "a fill with round ends",
        { row: `${FILL};border-radius:8px` },
        {
          cell: FILL,
          nth: {
            0: "border-radius:8px 0 0 8px",
            4: "border-radius:0 8px 8px 0",
          },
        },
      ],
      [
        "a fill the row cuts at its corners",
        { row: `${FILL};border-radius:8px` },
        { cell: FILL, row: "border-radius:8px;overflow:hidden" },
      ],
      [
        "a fill the row cuts at the corners of its border",
        { row: `${FILL};${ROUND}` },
        { cell: FILL, row: `${ROUND};overflow:hidden` },
      ],
      [
        "a fill as round at its ends as the border around it",
        { row: `${FILL};${ROUND}` },
        {
          cell: `${FILL};height:34px`,
          nth: {
            0: "border-radius:11px 0 0 11px",
            4: "border-radius:0 11px 11px 0",
          },
          row: ROUND,
        },
      ],
    ])(
      "draw %s as the row does, and the row as they do",
      async (_name, asRow, asCells) => {
        assert.deepStrictEqual(await listed(design(asRow), days(asCells)), []);
        assert.deepStrictEqual(await listed(design(asCells), days(asRow)), []);
      },
      BROWSER_TIMEOUT
    );

    it.each<[string, Looks, Looks, string]>([
      ["fill", { row: FILL }, { cell: BLUE }, "fill #f4f4f5 → #dbeafe"],
      ["fill", { cell: FILL }, { row: BLUE }, "fill #f4f4f5 → #dbeafe"],
      [
        "line",
        { row: RULE },
        { cell: under("1px solid #dc2626") },
        "border 1 #d4d4d8 → 1 #dc2626",
      ],
      [
        "line",
        { cell: RULE },
        { row: under("3px solid #d4d4d8") },
        "border 1 #d4d4d8 → 3 #d4d4d8",
      ],
    ])(
      "have another %s listed once, on the row",
      async (_name, drawn, built, said) => {
        assert.deepStrictEqual(await listed(design(drawn), days(built)), [
          `1. *Group* (group): ${said}`,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each<[string, Looks, Looks, string | null, string]>([
      [
        "8 px are between them",
        { row: `${FILL};gap:8px` },
        { cell: `${FILL};flex:1`, row: "gap:8px" },
        `${ALL}: fill none → #f4f4f5`,
        LOST_FILL,
      ],
      [
        "1 px is between them, which is seen as a line",
        { row: FILL },
        { cell: `${FILL};flex:1`, row: "gap:1px" },
        `${ALL}: fill none → #f4f4f5`,
        LOST_FILL,
      ],
      [
        "only some are filled",
        { row: FILL },
        { nth: { 0: FILL, 1: FILL, 2: FILL } },
        "*cell0* (cell0) and 2 more like it (cell1, cell2): fill none → #f4f4f5",
        LOST_FILL,
      ],
      [
        "one is lower than the row",
        { row: FILL },
        { cell: FILL, nth: { 1: "height:28px" } },
        `${ALL}: fill none → #f4f4f5`,
        LOST_FILL,
      ],
      [
        "they run out under it",
        { row: FILL },
        { cell: `${FILL};height:60px` },
        `${ALL}: fill none → #f4f4f5`,
        LOST_FILL,
      ],
      [
        "one is faded",
        { row: FILL },
        { cell: FILL, nth: { 2: "opacity:0.3" } },
        `${ALL}: fill none → #f4f4f5`,
        LOST_FILL,
      ],
      [
        "each has corners of its own",
        { row: FILL },
        { cell: `${FILL};border-radius:8px` },
        `${ALL}: fill none → #f4f4f5`,
        LOST_FILL,
      ],
      [
        "they paint over the round corners of its border",
        { row: `${FILL};${ROUND}` },
        { cell: FILL, row: ROUND },
        `${ALL}: fill none → #f4f4f5`,
        LOST_FILL,
      ],
      [
        "their line is above",
        { row: RULE },
        { cell: OVER },
        `${ALL}: border none → 1 #d4d4d8`,
        LOST_LINE,
      ],
      [
        "the last has no line",
        { row: RULE },
        { cell: RULE, nth: { 4: "border:0" } },
        null,
        LOST_LINE,
      ],
      [
        "they draw one line of two",
        { row: `${OVER};${RULE}` },
        { cell: RULE },
        null,
        "*Group* (group): border top 1 #d4d4d8 → none",
      ],
    ])(
      "are not the row's where %s",
      async (_name, drawn, built, onCells, onRow) => {
        assert.deepStrictEqual(
          await listed(design(drawn), days(built)),
          design === days && onCells !== null
            ? [`1. ${onCells}`, `2. ${onRow}`]
            : [`1. ${onRow}`]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["has round corners and cuts nothing at them", "border-radius:8px"],
      ["has none", ""],
    ])(
      "are square where the row %s",
      async (_name, row) => {
        assert.deepStrictEqual(
          await listed(
            design({ row: `${FILL};border-radius:8px` }),
            days({ cell: FILL, row })
          ),
          ["1. *Group* (group): radius 8 → 0"]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each<[string, Looks, Looks, string]>([
      ["the cells fill the row", { row: FILL }, { cell: FILL }, BLUE],
      ["the row fills the cells", { cell: FILL }, { row: FILL }, BLUE],
      [
        "that one is a gradient",
        { row: FILL },
        { cell: FILL },
        "background:linear-gradient(#dbeafe,#bfdbfe)",
      ],
      [
        "that one has a line of its own",
        { row: RULE },
        { cell: RULE },
        under("3px solid #2563eb"),
      ],
    ])(
      "leave the one the design draws itself to be compared on its own, where %s",
      async (_name, drawn, built, own) => {
        const chosen = { nth: { 2: own } };
        assert.deepStrictEqual(
          await listed(
            design({ ...drawn, ...chosen }),
            days({ ...built, ...chosen })
          ),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each<[string, Looks, Looks, Looks]>([
      ["rows its fill", { row: FILL }, { cell: FILL }, { cell: BLUE }],
      [
        "rows the lines at its sides",
        { row: "border:solid #d4d4d8;border-width:0 1px" },
        { cell: "border:solid #d4d4d8;border-width:0 1px" },
        { cell: "border:solid #dc2626;border-width:0 1px" },
      ],
    ])(
      "are read the same way in a column that gives its %s",
      async (_name, asColumn, asRows, asOthers) => {
        assert.deepStrictEqual(
          await listed(design(asColumn, true), days(asRows, true)),
          []
        );
        assert.deepStrictEqual(
          await listed(design(asRows, true), days(asColumn, true)),
          []
        );
        assert.lengthOf(
          await listed(design(asColumn, true), days(asOthers, true)),
          1
        );
      },
      BROWSER_TIMEOUT
    );
  });

  it.each<[string, Looks, Looks]>([
    ["the row", { row: FILL }, { cell: FILL }],
    ["the cells", { cell: FILL }, { row: FILL }],
  ])(
    "leave a selected one to be compared on its own where the build's cells hold their words themselves and the design fills %s",
    async (_, drawn, built) => {
      const chosen = { nth: { 2: BLUE } };
      const cells = days({ ...built, ...chosen });
      assert.deepStrictEqual(
        await listed(
          days({ ...drawn, ...chosen }),
          `<div style="font:14px/20px sans-serif">${cells.replaceAll(/<\/?span[^>]*>/g, "")}</div>`
        ),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  const BESIDE = "border-right:1px solid #d4d4d8";
  const between = { 0: BESIDE, 1: BESIDE, 2: BESIDE, 3: BESIDE };
  it.each<[string, Looks, Looks, string[]]>([
    [
      "listed nowhere where the build has them",
      { nth: between, row: RULE },
      { cell: RULE, nth: between },
      [],
    ],
    [
      "missing where it has none",
      { nth: between, row: RULE },
      { cell: RULE },
      [
        "1. *cell0* (cell0) and 3 more like it (cell1, cell2, cell3): border 1 #d4d4d8 → none",
      ],
    ],
    [
      "added where only it has one",
      { row: RULE },
      { cell: RULE, nth: { 1: BESIDE } },
      ["1. *cell1* (cell1): border none → 1 #d4d4d8"],
    ],
  ])(
    "keep the lines between them, %s",
    async (_name, drawn, built, lines) => {
      assert.deepStrictEqual(await listed(days(drawn), days(built)), lines);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "fill",
      FILL,
      [
        `1. ${ALL}: fill none → #f4f4f5`,
        "2. *Group* (group): fill #f4f4f5 → none",
      ],
    ],
    ["line", RULE, ["1. *cell4* (cell4): border none → 1 #d4d4d8"]],
  ])(
    "are not the row's where the last runs out beside it with its %s",
    async (_name, look, told) => {
      assert.deepStrictEqual(
        await listed(
          days({ cell: "flex:0 0 55px", row: look }),
          days({ cell: `flex:0 0 55px;${look}` })
        ),
        told
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["lines above and under them", `${OVER};${RULE}`],
    ["a thick line under them", under("3px solid #d4d4d8")],
  ])(
    "are as high with %s as the row is with its own",
    async (_name, look) => {
      const row = (own: string, cell: string) =>
        `<div data-ed-node="group" style="display:flex;width:240px;${own}">${DAYS.map(
          (day, k) =>
            `<div style="flex:1;padding:8px 0;${cell}"><span data-ed-node="day${k}" style="display:block;font:14px/20px sans-serif">${day}</span></div>`
        ).join("")}</div>`;
      assert.deepStrictEqual(await listed(row(look, ""), row("", look)), []);
      assert.deepStrictEqual(await listed(row("", look), row(look, "")), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "do not hide a fill seen through that the build draws twice",
    async () => {
      const VEIL = "background:#18181b14";
      assert.deepStrictEqual(
        await listed(days({ cell: VEIL }), days({ cell: VEIL, row: VEIL })),
        ["1. *Group* (group): fill none → #1a1a1a14"]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "have the one in another colour listed on it alone, where the design fills it itself",
    async () => {
      assert.deepStrictEqual(
        await listed(
          days({ nth: { 2: BLUE }, row: FILL }),
          days({ cell: FILL })
        ),
        ["1. *cell2* (cell2): fill #dbeafe → #f4f4f5"]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are found in what the build wraps them in",
    async () => {
      const wrapped = (cell: string) =>
        days({ cell })
          .replaceAll(
            /<div data-ed-node="cell/g,
            '<div style="display:flex"><div data-ed-node="cell'
          )
          .replaceAll("</span></div>", "</span></div></div>");
      assert.deepStrictEqual(
        await listed(days({ row: FILL }), wrapped(FILL)),
        []
      );
      assert.deepStrictEqual(await listed(days({ row: FILL }), wrapped(BLUE)), [
        "1. *Group* (group): fill #f4f4f5 → #dbeafe",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "are the cells of a table, whose words they hold themselves",
    async () => {
      const table = (row: string, cell: string) =>
        `<table data-ed-node="group" style="width:240px;border-spacing:0;font:14px/20px sans-serif"><tbody>${[
          ["Pier", "Quay"],
          ["Dock", "Slip"],
        ]
          .map(
            (words, r) =>
              `<tr data-ed-node="row${r}" style="${r === 0 ? row : ""}">${words.map((word, c) => `<td data-ed-node="word${r}${c}" style="padding:8px;${r === 0 ? cell : ""}">${word}</td>`).join("")}</tr>`
          )
          .join("")}</tbody></table>`;
      assert.deepStrictEqual(
        await listed(table(FILL, ""), table("", FILL)),
        []
      );
      assert.deepStrictEqual(
        await listed(table("", FILL), table(FILL, "")),
        []
      );
      assert.deepStrictEqual(await listed(table(FILL, ""), table("", BLUE)), [
        "1. *row0* (row0): fill #f4f4f5 → #dbeafe",
      ]);
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)(
  "a text in a box that draws nothing",
  () => {
    it.each([
      ["it is in the same place there", 0, []],
      [
        "it is lower there",
        8,
        [
          "1. *Group* (group): inset top 0 → 8",
          "2. *Group* (group): inset bottom 16 → 8",
        ],
      ],
    ] as const)(
      "is held to its place in that box where the build has the box too: %s",
      async (_name, over, lines) => {
        const row = (top: number) =>
          `<div data-ed-node="group" style="display:flex;width:240px"><div style="box-sizing:border-box;height:36px;padding-top:${top}px"><span data-ed-node="day" style="display:block;font:14px/20px sans-serif">Monday</span></div></div>`;
        const answer = await against(row(0), unnamed(row(over)), {
          day: { name: "Day", type: "text" },
          group: { name: "Group", type: "group" },
        });
        assert.deepStrictEqual(answer.slice(1), [...lines]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["as far from its edges", 8, []],
      [
        "nearer to them",
        4,
        [
          "1. *Group* (group): inset top 8 → 4",
          "2. *Group* (group): inset bottom 8 → 4",
        ],
      ],
    ] as const)(
      "is held to its words in that box where the build writes them straight in it, %s",
      async (_name, pad, lines) => {
        const row = (padding: number, words: string) =>
          `<div data-ed-node="group" style="display:flex;width:240px"><div style="padding:${padding}px 0;font:14px/20px sans-serif">${words}</div></div>`;
        const answer = await against(
          row(
            8,
            '<span data-ed-node="day" style="display:block">Monday</span>'
          ),
          row(pad, "<span>Monday</span>"),
          {
            day: { name: "Day", type: "text" },
            group: { name: "Group", type: "group" },
          }
        );
        assert.deepStrictEqual(answer.slice(1), [...lines]);
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)("a photo's frame", () => {
  /** The frame, `width` px of a line in a colour around corners of 8 px. */
  const borderCss = (width = 2, colour = "#2563eb") =>
    `border:${width}px solid ${colour};border-radius:${8 + width}px`;
  const SIZE = "width:40px;height:40px";
  const CORNERS = `${SIZE};border-radius:8px`;
  const OUTER = "box-sizing:border-box;width:44px;height:44px";
  const PLACED = "position:absolute;inset:0;width:100%;height:100%";
  /** The photo, 40 px square but for what `css` says. */
  const sail = (css: string, id = "photo") =>
    `<img data-ed-node="${id}" alt="" src="${SAIL}" style="display:block;flex:none;${css}">`;
  const framed = (css: string, inside: string, id = "frame") =>
    `<div data-ed-node="${id}" style="display:flex;${css}">${inside}</div>`;
  const block = (tag: string, inside: string, css = "") =>
    `<${tag} style="display:block;${css}">${inside}</${tag}>`;
  /** What `inside` lays over one another in a box the size of the photo with its frame. */
  const over = (...inside: string[]) =>
    block("span", inside.join(""), "position:relative;width:44px;height:44px");
  /** The row the photo is in, a name beside it. */
  const crew = (inside: string) =>
    `<div data-ed-node="group" style="display:flex;align-items:center;gap:12px;padding:16px">${inside}<p data-ed-node="hint" style="margin:0;font:14px/20px sans-serif">Mara Quay</p></div>`;
  const ON_BOX = framed(borderCss(), sail(CORNERS));
  const ON_IMAGE = sail(`${SIZE};${borderCss()}`);
  const NARROW = framed(borderCss(1), sail(CORNERS));
  const RING = "box-shadow:0 0 0 2px #2563eb;border-radius:8px";
  const RINGED = framed(RING, sail(CORNERS));
  /** The design's photo, as large as its frame leaves it or, with a border of its own, out to it. */
  const layersOf = (drawn: string): DesignLayers => {
    const size = drawn === ON_IMAGE ? 44 : 40;
    return {
      frame: { name: "Frame", type: "row" },
      photo: { height: size, name: "Photo", type: "image", width: size },
    };
  };
  const said = async (drawn: string, built: string, layers?: DesignLayers) =>
    (
      await against(
        crew(drawn),
        unnamed(crew(built)),
        layers ?? layersOf(drawn)
      )
    ).slice(1);
  const RIGHT = {
    "a background with the border": `<div style="box-sizing:content-box;${SIZE};${borderCss()};${PHOTO};background-size:cover;background-origin:padding-box"></div>`,
    "a border over it": over(
      sail(`position:absolute;left:2px;top:2px;${CORNERS}`),
      block("span", "", `position:absolute;inset:0;${borderCss()}`)
    ),
    "a border over the edge of a larger one": over(
      sail(`${PLACED};border-radius:10px`),
      block("span", "", `position:absolute;inset:0;${borderCss()}`)
    ),
    "a box": ON_BOX,
    "a box around a link": framed(borderCss(), block("a", sail(CORNERS))),
    "a box that clips it": framed(`${borderCss()};overflow:hidden`, sail(SIZE)),
    "a box the photo fills": framed(
      `${borderCss()};position:relative;${SIZE}`,
      sail(`${PLACED};border-radius:8px`)
    ),
    "an outline inside a larger one": sail(
      "width:44px;height:44px;border-radius:10px;outline:2px solid #2563eb;outline-offset:-2px"
    ),
    "the image": ON_IMAGE,
    "the image in a link": block("a", ON_IMAGE),
    "the image in a picture": block("picture", ON_IMAGE),
    "the image over a placed box": over(
      sail(`${PLACED};box-sizing:border-box;${borderCss()}`)
    ),
    "the image, its size with the border": sail(`${OUTER};${borderCss()}`),
  };
  const rights = Object.entries(RIGHT);

  it.each(rights)(
    "of a box of the design's is the build's: %s",
    async (_, built) => {
      assert.deepStrictEqual(await said(ON_BOX, built), []);
    },
    BROWSER_TIMEOUT
  );

  it.each(rights)(
    "of the design's image itself is the build's: %s",
    async (_, built) => {
      assert.deepStrictEqual(await said(ON_IMAGE, built), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["the corners of the frame", "border-radius:9px"],
    ["the corners of the photo", "border-radius:8px"],
  ])(
    "of 1 px is the image's own with %s",
    async (_, css) => {
      const built = sail(`${SIZE};border:1px solid #2563eb;${css}`);
      assert.deepStrictEqual(await said(NARROW, built), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["a border", `${OUTER};border:2px solid #2563eb;border-radius:50%`],
    [
      "a border seen through",
      `${OUTER};border:2px solid #2563eb80;border-radius:50%`,
      "#2563eb80",
    ],
  ])(
    "is around a round photo as %s",
    async (_, css, colour = "#2563eb") => {
      const drawn = framed(
        `border:2px solid ${colour};border-radius:22px`,
        sail(`${SIZE};border-radius:20px`)
      );
      assert.deepStrictEqual(await said(drawn, sail(css)), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["a ring of the image", sail(`${CORNERS};${RING}`)],
    ["an outline of the image", sail(`${CORNERS};outline:2px solid #2563eb`)],
    ["a ring of a box", RINGED],
  ])(
    "drawn outside what is laid out moves the photo, and no more: %s",
    async (_, built) => {
      assert.deepStrictEqual(await said(RINGED, built), []);
      assert.deepStrictEqual(await said(ON_BOX, built), [
        "1. *Group* (group): inset left 16 → 14",
        "2. *Group* (group): gap 12 → 10",
      ]);
    },
    BROWSER_TIMEOUT
  );

  const [FRAME, IMAGE] = ["*Frame* (frame)", "*Photo* (photo)"];
  const BLUE = "2 #2563eb";
  it.each([
    ["in another colour", 2, "#dc2626"],
    ["narrower", 1, "#2563eb"],
    ["wider", 4, "#2563eb"],
  ])(
    "is told once where the build draws it %s",
    async (_, width, colour) => {
      const css = borderCss(width, colour);
      const [box, image] = [framed(css, sail(CORNERS)), sail(`${SIZE};${css}`)];
      const told = `border ${BLUE} → ${width} ${colour}`;
      assert.deepStrictEqual(
        [
          await said(ON_BOX, image),
          await said(ON_BOX, box),
          await said(ON_IMAGE, box),
          await said(ON_IMAGE, image),
        ],
        [FRAME, FRAME, IMAGE, IMAGE].map((of) => [`1. ${of}: ${told}`])
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told once where the build has none",
    async () => {
      const missing = [`1. ${FRAME} is missing`];
      const none = [`1. ${IMAGE}: border ${BLUE} → none`];
      const alone = sail(CORNERS);
      const larger = sail("width:44px;height:44px;border-radius:10px");
      // The name beside the photo has moved with the frame that is gone.
      assert.deepStrictEqual(await said(ON_BOX, alone), [
        ...missing,
        "   - follows from it: *Group* (group): inset left 72 → 68",
      ]);
      assert.deepStrictEqual(await said(ON_BOX, larger), missing);
      assert.deepStrictEqual(await said(RINGED, alone), missing);
      assert.deepStrictEqual(await said(ON_IMAGE, alone), none);
      assert.deepStrictEqual(await said(ON_IMAGE, larger), none);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told once where the build's box has lost its line",
    async () => {
      const plain = framed("border-radius:10px", sail(CORNERS));
      assert.deepStrictEqual(await said(ON_BOX, plain), [
        `1. ${FRAME}: border ${BLUE} → none`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not a line on fewer sides than the design's",
    async () => {
      const bottom = "border-bottom:2px solid #2563eb";
      const image = sail(`${SIZE};${bottom}`);
      const box = framed(bottom, sail(SIZE));
      assert.deepStrictEqual(
        await said(
          sail(`${SIZE};border:2px solid #2563eb`),
          image,
          layersOf(ON_IMAGE)
        ),
        [`1. ${IMAGE}: border top, right, left 2 #2563eb → none`]
      );
      assert.include(await said(ON_BOX, image), `1. ${FRAME} is missing`);
      // On the same side it is one line again, whichever draws it.
      assert.deepStrictEqual(await said(box, image), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "leaves a fill the build's box adds to be told where it shows",
    async () => {
      const filled = (css: string) =>
        framed(`${borderCss()};background:#dc2626`, sail(css));
      assert.deepStrictEqual(await said(ON_IMAGE, filled(CORNERS)), []);
      assert.deepStrictEqual(
        await said(ON_IMAGE, filled(`${SIZE};border-radius:50%`)),
        [`1. ${IMAGE}: fill none → #dc2626`, `2. ${IMAGE}: radius 8 → 999`]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is around a photo beside an element that shows nothing",
    async () => {
      const built = framed(borderCss(), `${sail(CORNERS)}<span></span>`);
      assert.deepStrictEqual(await said(ON_IMAGE, built), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["smaller", 32],
    ["larger", 56],
  ])(
    "leaves the size of a photo that is %s in it to be told",
    async (_, size) => {
      const css = `width:${size}px;height:${size}px`;
      const [box, image] = [
        framed(borderCss(), sail(`${css};border-radius:8px`)),
        sail(`${css};${borderCss()}`),
      ];
      const inside = [`1. ${IMAGE}: size 40×40 → ${size}×${size}`];
      const outTo = [`1. ${IMAGE}: size 44×44 → ${size + 4}×${size + 4}`];
      assert.deepStrictEqual(await said(ON_BOX, image), inside);
      assert.deepStrictEqual(await said(ON_BOX, box), inside);
      assert.deepStrictEqual(await said(ON_IMAGE, box), outTo);
      assert.deepStrictEqual(await said(ON_IMAGE, image), outTo);
    },
    BROWSER_TIMEOUT
  );

  it(
    "leaves the size of a photo that does not fill it to be told",
    async () => {
      const loose = framed(
        `${OUTER};${borderCss()}`,
        sail("width:36px;height:36px;margin:2px;border-radius:6px")
      );
      assert.deepStrictEqual(await said(ON_IMAGE, loose), [
        `1. ${IMAGE}: size 44×44 → 40×40`,
        "   - follows from it: *Group* (group): inset left 16 → 18",
        "   - follows from it: *Group* (group): gap 12 → 14",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "leaves the size of a smaller photo in a ring to be told",
    async () => {
      const small = sail(`width:36px;height:36px;${RING}`);
      assert.deepStrictEqual(await said(ON_IMAGE, small), [
        `1. ${IMAGE}: size 44×44 → 40×40`,
        "   - follows from it: *Group* (group): inset left 16 → 14",
        "   - follows from it: *Group* (group): gap 12 → 10",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told by its line on one side where that is wider and the widest is not",
    async () => {
      const [drawn, built] = ["2px 4px", "4px 4px 2px"].map(
        (widths) => `border:solid #2563eb;border-width:${widths}`
      ) as [string, string];
      const layers: DesignLayers = {
        ...layersOf(ON_BOX),
        photo: { height: 44, name: "Photo", type: "image", width: 48 },
      };
      const [image, wider] = [drawn, built].map((css) =>
        sail(`${SIZE};${css}`)
      ) as [string, string];
      assert.deepStrictEqual(await said(image, wider, layers), [
        `1. ${IMAGE}: border top ${BLUE} → 4 #2563eb`,
      ]);
      const box = framed(drawn, sail(SIZE));
      const border = [`1. ${FRAME}: border top ${BLUE} → 4 #2563eb`];
      assert.deepStrictEqual(await said(box, wider), border);
      assert.deepStrictEqual(
        await said(box, framed(built, sail(SIZE))),
        border
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "hides no space the build adds on a side its line is as wide",
    async () => {
      const line = "border:solid #2563eb;border-width:2px";
      const drawn = framed(line, sail(SIZE));
      const border = `1. ${FRAME}: border right ${BLUE} → 4 #2563eb`;
      const right = `${line} 4px 2px 2px`;
      assert.deepStrictEqual(await said(drawn, framed(right, sail(SIZE))), [
        border,
      ]);
      assert.deepStrictEqual(
        await said(drawn, framed(`${right};padding-left:2px`, sail(SIZE))),
        [border, `2. ${FRAME}: inset left 2 → 4`]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "tells of its line alone in a frame of the design's size",
    async () => {
      const inside = sail("width:100%;height:100%");
      const drawn = framed(`${OUTER};border:2px solid #2563eb`, inside);
      const wider = framed(`${OUTER};border:4px solid #2563eb`, inside);
      assert.deepStrictEqual(await said(drawn, wider), [
        `1. ${FRAME}: border ${BLUE} → 4 #2563eb`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "has its corners held to the design's",
    async () => {
      const square = "border:2px solid #2563eb";
      const boxes = framed(square, sail(SIZE));
      const image = sail(`${SIZE};${square}`);
      const [frame, photoed] = [FRAME, IMAGE].map((of) => [
        `1. ${of}: radius 10 → 0`,
      ]);
      assert.deepStrictEqual(await said(ON_BOX, image), frame);
      assert.deepStrictEqual(await said(ON_BOX, boxes), frame);
      assert.deepStrictEqual(await said(ON_IMAGE, boxes), photoed);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is one of two that differ, each compared with its own",
    async () => {
      const RED = "border:2px solid #dc2626;border-radius:12px";
      const both = framed(RED, ON_BOX, "box");
      const one = framed(RED, ON_IMAGE);
      assert.deepStrictEqual(await said(both, one), []);
      const layers = layersOf(ON_IMAGE);
      assert.deepStrictEqual(await said(one, both, layers), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told where the build adds a second",
    async () => {
      const twice = framed(borderCss(), ON_IMAGE);
      assert.deepStrictEqual(await said(ON_BOX, twice), [
        `1. ${IMAGE}: border none → ${BLUE}`,
      ]);
      const red = framed(
        "border:2px solid #dc2626;border-radius:12px",
        ON_IMAGE
      );
      const told = await said(ON_BOX, red);
      assert.include(told[0], "a box in it, 48×48 at 16, 16, border 2 #dc2626");
      assert.isTrue(
        told.slice(1).every((line) => line.includes("follows from it"))
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not a card's that holds more than the photo",
    async () => {
      const berth = (css: string) =>
        framed(
          `flex-direction:column;width:200px;border:1px solid #2563eb;border-radius:9px;${css}`,
          `${sail("width:200px;height:100px")}<p style="margin:0;padding:12px;font:14px/20px sans-serif">Berth 4</p>`
        );
      const drawn = berth("");
      const layers: DesignLayers = {
        ...layersOf(ON_BOX),
        photo: { height: 100, name: "Photo", type: "image", width: 200 },
      };
      assert.deepStrictEqual(await said(drawn, drawn, layers), []);
      assert.deepStrictEqual(
        await said(drawn, berth("border-color:#dc2626"), layers),
        [`1. ${FRAME}: border 1 #2563eb → 1 #dc2626`]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is that of each photo in a grid",
    async () => {
      const PLACES = [0, 1, 2, 3, 4, 5];
      const grid = (cell: (n: number) => string) =>
        `<div data-ed-node="box" style="display:grid;grid-template-columns:repeat(3,max-content);gap:12px">${PLACES.map(cell).join("")}</div>`;
      const drawn = grid((n) =>
        framed(borderCss(), sail(CORNERS, `photo${n}`), `frame${n}`)
      );
      const layers: DesignLayers = Object.fromEntries(
        PLACES.flatMap((n) => [
          [`frame${n}`, { name: `Frame ${n}`, type: "row" }],
          [
            `photo${n}`,
            { height: 40, name: `Photo ${n}`, type: "image", width: 40 },
          ],
        ])
      );
      const built = (third: string) =>
        grid((n) => (n === 3 ? third : ON_IMAGE));
      assert.deepStrictEqual(await said(drawn, built(ON_IMAGE), layers), []);
      const red = sail(`${SIZE};${borderCss(2, "#dc2626")}`);
      assert.deepStrictEqual(await said(drawn, built(red), layers), [
        "1. *Frame 3* (frame3): border 2 #2563eb → 2 #dc2626",
      ]);
      const plain = built(sail(CORNERS));
      assert.deepStrictEqual(await said(drawn, plain, layers), [
        "1. *Frame 3* (frame3) is missing",
      ]);
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("the corners of a photo", () => {
  const SIZE = "width:40px;height:40px";
  const CLIPS = "overflow:hidden";
  /** The photo, 40 px square but for what `css` says. */
  const sail = (css = "", id = "photo") =>
    `<img data-ed-node="${id}" alt="" src="${SAIL}" style="display:block;flex:none;${SIZE};${css}">`;
  const holding = (css: string, ...inside: string[]) =>
    `<div style="flex:none;box-sizing:border-box;${css}">${inside.join("")}</div>`;
  const named = (id: string, css: string, ...inside: string[]) =>
    holding(css, ...inside).replace("<div", `<div data-ed-node="${id}"`);
  /** A row of `inside` with a name beside it. */
  const crew = (inside: string) =>
    `<div data-ed-node="group" style="display:flex;align-items:center;gap:12px;padding:16px">${inside}<p data-ed-node="hint" style="margin:0;font:14px/20px sans-serif">Mara Quay</p></div>`;
  const LAYERS: DesignLayers = {
    ...PARTS,
    frame: { name: "Frame", type: "row" },
    photo: { height: 40, name: "Photo", type: "image", width: 40 },
  };
  const said = async (
    drawn: string,
    built: string,
    layers: DesignLayers = LAYERS
  ) => (await against(crew(drawn), unnamed(crew(built)), layers)).slice(1);
  const IMAGE = "*Photo* (photo)";
  const told = (design: number, build: number, of = IMAGE) => [
    `1. ${of}: radius ${design} → ${build}`,
  ];
  const ROUND = sail("border-radius:50%");
  const CIRCLE = `${SIZE};border-radius:50%`;
  const FILLS = "position:absolute;inset:0;width:100%;height:100%";

  it.each([
    ["square", "", 0],
    ["with corners of 8 px", "border-radius:8px", 8],
    ["with one square corner", "border-radius:50% 50% 50% 0", 0],
  ])(
    "are told of once where a round one is built %s",
    async (_, css, radius) => {
      assert.deepStrictEqual(await said(ROUND, sail(css)), told(999, radius));
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["in a box with none", holding(SIZE, sail())],
    ["in a round box that does not cut it", holding(CIRCLE, sail())],
    [
      "over a round box it is placed in",
      holding(`position:relative;${CIRCLE}`, sail(FILLS)),
    ],
    [
      "placed out of the round box that cuts what it holds",
      holding(`${CIRCLE};${CLIPS}`, sail("position:absolute")),
    ],
    [
      "in a round box that cuts it further out",
      holding(
        "width:80px;height:40px;margin-right:-40px;border-radius:0 20px 20px 0;overflow:hidden",
        sail()
      ),
    ],
  ])(
    "are told of on it where it is square %s",
    async (_, built) => {
      assert.deepStrictEqual(await said(ROUND, built), told(999, 0));
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["a box that cuts it", holding(`${CIRCLE};${CLIPS}`, sail())],
    [
      "a box that cuts it with no way to scroll it",
      holding(`${CIRCLE};overflow:clip`, sail()),
    ],
    [
      "a box around the box it is in",
      holding(`${CIRCLE};${CLIPS}`, holding(SIZE, sail())),
    ],
    [
      "two boxes",
      holding(
        `${CIRCLE};${CLIPS}`,
        holding(`${SIZE};border-radius:8px;${CLIPS}`, sail())
      ),
    ],
    [
      "a box around a picture element",
      holding(`${CIRCLE};${CLIPS}`, `<picture>${sail()}</picture>`),
    ],
    [
      "a box that cuts it, placed in it",
      holding(`position:relative;${CIRCLE};${CLIPS}`, sail(FILLS)),
    ],
    [
      "a box as round as itself",
      holding(CIRCLE, sail("border-radius:inherit")),
    ],
    ["a shape it is cut to", sail("clip-path:circle(50%)")],
    [
      "a box that contains what it paints",
      holding(`${CIRCLE};contain:paint`, sail()),
    ],
    [
      "a box that contains it out of view",
      holding(`${CIRCLE};content-visibility:auto`, sail()),
    ],
  ])(
    "are right where it is rounded by %s",
    async (_, built) => {
      assert.deepStrictEqual(await said(ROUND, built), []);
    },
    BROWSER_TIMEOUT
  );

  describe("with a padding of its own", () => {
    const UNSIZED = { ...LAYERS, photo: { name: "Photo", type: "image" } };
    const padding = (radius: number) =>
      `box-sizing:border-box;width:48px;height:48px;padding:4px;border-radius:${radius}px`;

    it.each([
      ["as round as its picture is", 24, 20, []],
      ["that is square", 24, 0, told(999, 0)],
      ["that is square where its picture hardly is round", 6, 0, []],
    ] as const)(
      "are its picture's in a box around a photo %s",
      async (_, around, own, lines) => {
        const built = holding(padding(around), sail(`border-radius:${own}px`));
        assert.deepStrictEqual(
          await said(sail(padding(around)), built, UNSIZED),
          lines
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "are its fill's where it has one",
      async () => {
        const filled = (radius: number) =>
          sail(`${padding(radius)};background:#e2e8f0`);
        assert.deepStrictEqual(
          await said(filled(6), filled(0), UNSIZED),
          told(6, 0)
        );
      },
      BROWSER_TIMEOUT
    );
  });

  it(
    "are told of over the letters of a name, where it is square",
    async () => {
      const lettered = (css: string) =>
        holding(
          `position:relative;${CIRCLE}`,
          '<p data-ed-node="letters" style="margin:0;font:14px/40px sans-serif;text-align:center">MQ</p>',
          sail(`${FILLS};${css}`)
        );
      const drawn = lettered("border-radius:50%");
      assert.deepStrictEqual(await said(drawn, drawn), []);
      assert.deepStrictEqual(await said(drawn, lettered("")), told(999, 0));
    },
    BROWSER_TIMEOUT
  );

  it(
    "are told of beside another size, which is what moves the rest",
    async () => {
      const inFrame = (image: string) =>
        named("frame", "width:80px;height:80px;background:#f1f5f9", image);
      assert.deepStrictEqual(
        await said(inFrame(ROUND), inFrame(sail("width:48px;height:48px"))),
        [
          ...told(999, 0),
          "2. *Photo* (photo): size 40×40 → 48×48",
          "   - follows from it: *Frame* (frame): inset bottom 40 → 32",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are not known where the photo leaves part of its box empty",
    async () => {
      const fitted = (css: string) =>
        sail(`width:64px;object-fit:contain;${css}`);
      assert.deepStrictEqual(
        await said(fitted("border-radius:8px"), fitted(""), {
          ...LAYERS,
          photo: { height: 40, name: "Photo", type: "image", width: 64 },
        }),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["none", 40],
    ["scale-down", 40],
    ["scale-down", 24],
    ["none", 24],
  ])(
    "are known with the fit %s where the picture of 40 px fills %i px",
    async (fit, size) => {
      const fitted = (css: string) =>
        sail(`width:${size}px;height:${size}px;object-fit:${fit};${css}`);
      assert.deepStrictEqual(
        await said(fitted("border-radius:50%"), fitted(""), {
          ...LAYERS,
          photo: { height: size, name: "Photo", type: "image", width: size },
        }),
        told(999, 0)
      );
    },
    BROWSER_TIMEOUT
  );

  it.each(["none", "scale-down"])(
    "are not known with the fit %s where the picture is smaller than its box",
    async (fit) => {
      const fitted = (css: string) =>
        sail(`width:64px;height:64px;object-fit:${fit};${css}`);
      assert.deepStrictEqual(
        await said(fitted("border-radius:50%"), fitted(""), {
          ...LAYERS,
          photo: { height: 64, name: "Photo", type: "image", width: 64 },
        }),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  describe("turned or mirrored", () => {
    const TAB = "border-radius:12px 4px 0 0";
    const wide = "width:60px;height:40px";
    const layers: DesignLayers = {
      ...LAYERS,
      photo: { height: 40, name: "Photo", type: "image", width: 60 },
    };
    const drawn = sail(`${wide};${TAB}`);

    it.each([
      [
        "mirrored",
        sail(`${wide};border-radius:4px 12px 0 0;transform:scaleX(-1)`),
      ],
      [
        "mirrored by its scale",
        sail(`${wide};border-radius:4px 12px 0 0;scale:-1 1`),
      ],
      ["upside down", sail(`${wide};border-radius:0 0 12px 4px;rotate:180deg`)],
      [
        "on its side",
        sail(
          "width:40px;height:60px;margin:-10px 10px;border-radius:0 12px 4px 0;rotate:-90deg"
        ),
      ],
      [
        "in a mirrored box",
        holding(
          "transform:scaleX(-1)",
          sail(`${wide};border-radius:4px 12px 0 0`)
        ),
      ],
      [
        "in a mirrored box that cuts it",
        holding(
          `transform:scaleX(-1);border-radius:4px 12px 0 0;${CLIPS}`,
          sail(wide)
        ),
      ],
      [
        "mirrored twice",
        holding(
          "transform:scaleX(-1)",
          sail(`${wide};${TAB};transform:scaleX(-1)`)
        ),
      ],
    ])(
      "are right where they are seen as the design's: %s",
      async (_, built) => {
        assert.deepStrictEqual(await said(drawn, built, layers), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "are its fill's too, where they are seen as the design's",
      async () => {
        const FILL = "background:#e2e8f0";
        const mirrored = `${wide};${FILL};border-radius:4px 12px 0 0;transform:scaleX(-1)`;
        assert.deepStrictEqual(
          await said(sail(`${wide};${FILL};${TAB}`), sail(mirrored), layers),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "are its own where it is turned askew",
      async () => {
        const askew = (css: string) =>
          sail(`${wide};${css};background:#e2e8f0;rotate:45deg`);
        assert.deepStrictEqual(await said(askew(TAB), askew(TAB), layers), []);
        assert.include(
          (await said(askew(TAB), askew(""), layers)).join(),
          "radius 12 → 0"
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "are told of where they are seen at other corners",
      async () => {
        assert.deepStrictEqual(
          await said(
            drawn,
            sail(`${wide};${TAB};transform:scaleX(-1)`),
            layers
          ),
          told(12, 4)
        );
      },
      BROWSER_TIMEOUT
    );
  });

  describe("with a fill", () => {
    const FILL = "background:#e2e8f0";
    const filled = sail(`border-radius:50%;${FILL}`);
    const cut = (radius: string) =>
      holding(`${SIZE};border-radius:${radius};${CLIPS}`, sail(FILL));

    it.each([
      ["the photo", filled, cut("50%")],
      ["a box", cut("50%"), filled],
    ])(
      "are its fill's too, where the design's are cut by %s",
      async (_, drawn, built) => {
        assert.deepStrictEqual(await said(drawn, built), []);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["cut by a sharper box", cut("8px"), 8],
      ["square", sail(FILL), 0],
      [
        "over a square fill",
        holding(`${SIZE};${FILL}`, sail("border-radius:50%")),
        0,
      ],
    ])(
      "are told of once where the photo is %s",
      async (_, built, radius) => {
        assert.deepStrictEqual(await said(filled, built), told(999, radius));
      },
      BROWSER_TIMEOUT
    );
  });

  it.each(["50%", "9999px", "20px", "1.25rem", "32px", "calc(infinity * 1px)"])(
    "are fully round with any radius of half its side or more: %s",
    async (radius) => {
      assert.deepStrictEqual(
        await said(ROUND, sail(`border-radius:${radius}`)),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are told of where the design's are square",
    async () => {
      const cut = holding(`${SIZE};border-radius:8px;${CLIPS}`, sail());
      assert.deepStrictEqual(await said(sail(), ROUND), told(0, 999));
      assert.deepStrictEqual(await said(sail(), cut), told(0, 8));
      assert.deepStrictEqual(await said(sail(), sail()), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "are told of once where the photo is square in a right frame",
    async () => {
      const LINE = "border:2px solid #2563eb;border-radius:50%";
      const drawn = named("frame", LINE, ROUND);
      assert.deepStrictEqual(await said(drawn, holding(LINE, ROUND)), []);
      assert.deepStrictEqual(
        await said(drawn, holding(LINE, sail())),
        told(999, 0)
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are told of where the photo is square over a thick line",
    async () => {
      const LINE = "border:8px solid #2563eb;border-radius:16px";
      const drawn = named("frame", LINE, sail("border-radius:8px"));
      assert.deepStrictEqual(
        await said(drawn, holding(LINE, sail())),
        told(8, 0)
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are told of on the frame alone where both are wrong",
    async () => {
      const LINE = "border:2px solid #2563eb";
      const drawn = named("frame", `${LINE};border-radius:50%`, ROUND);
      assert.deepStrictEqual(
        await said(drawn, holding(LINE, sail())),
        told(999, 0, "*Frame* (frame)")
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["its frame inside", "border-radius:8px"],
    ["its frame outside", "border-radius:12px"],
  ])(
    "are right where they are as round as %s",
    async (_, css) => {
      const LINE = "border:4px solid #2563eb;border-radius:12px";
      const cut = named("frame", `${LINE};${CLIPS}`, sail());
      const drawn = named("frame", LINE, sail("border-radius:8px"));
      const built = holding(LINE, sail(css));
      assert.deepStrictEqual(
        [await said(cut, built), await said(drawn, built)],
        [[], []]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are those of the box that cuts a larger photo",
    async () => {
      const larger = sail("width:60px;height:60px;margin:-10px 0 0 -10px");
      assert.deepStrictEqual(
        await said(ROUND, holding(`${CIRCLE};${CLIPS}`, larger)),
        [
          "1. *Photo* (photo): size 40×40 → 60×60",
          "   - follows from it: *Group* (group): inset left 16 → 6",
          "   - follows from it: *Group* (group): gap 12 → 2",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are those of the card that cuts it, told of on the card",
    async () => {
      const berth = (css: string, picture = sail("width:200px;height:100px")) =>
        named(
          "frame",
          `width:200px;border:1px solid #e4e4e7;background:#fafafa;${css}`,
          picture,
          '<p style="margin:0;padding:12px;font:14px/20px sans-serif">Berth 4</p>'
        );
      const layers: DesignLayers = {
        ...LAYERS,
        photo: { height: 100, name: "Photo", type: "image", width: 198 },
      };
      const wide = "width:198px;height:100px";
      const drawn = berth(`border-radius:12px;${CLIPS}`, sail(wide));
      const byItself = berth(
        "border-radius:12px",
        sail(`${wide};border-radius:11px 11px 0 0`)
      );
      const sharper = berth(`border-radius:4px;${CLIPS}`, sail(wide));
      const uncut = berth("border-radius:12px", sail(wide));
      assert.deepStrictEqual(await said(drawn, byItself, layers), []);
      assert.deepStrictEqual(
        await said(drawn, sharper, layers),
        told(12, 4, "*Frame* (frame)")
      );
      assert.deepStrictEqual(await said(drawn, uncut, layers), told(11, 0));
    },
    BROWSER_TIMEOUT
  );

  describe("at the edge of a box that is not the photo's", () => {
    const WIDE = "width:200px;height:100px";
    const layers: DesignLayers = {
      ...LAYERS,
      frame: { name: "Berths", type: "column" },
      photo: { height: 100, name: "Photo", type: "image", width: 200 },
      root: { name: "Berths", type: "page" },
    };
    const caption = (text: string) =>
      `<p style="margin:0;padding:12px;font:14px/20px sans-serif">${text}</p>`;
    const onCard = (image: string, below = caption("Berth 4")) =>
      `<div data-ed-node="group" style="width:200px;background:#fafafa">${image}${below}</div>`;
    const answer = async (drawn: string, built: string) =>
      (await against(drawn, unnamed(built), layers)).slice(1);

    describe("which is what an application shows the page in", () => {
      const berthPage = (image: string) =>
        `<div data-ed-node="root" style="width:200px;background:#fafafa">${image}${caption("Berth 4")}</div>`;
      const inShell = (css: string, inside: string) =>
        `<div style="padding:8px;background:#e4e4e7"><main style="width:200px;border-radius:12px;${css}">${inside}</main></div>`;
      const drawnBerths = berthPage(sail(WIDE));
      const onPage = async (built: string, drawn = drawnBerths) => {
        const [design, build] = await Promise.all(
          [drawn, unnamed(built)].map((html) =>
            recorded(
              `<body style="margin:0"><div class="ed-host">${html}</div></body>`,
              undefined
            )
          )
        );
        return reported(design ?? [], build ?? [], layers).slice(1);
      };

      it.each([
        ["cuts", CLIPS],
        ["scrolls", "height:120px;overflow:auto"],
      ])(
        "are not those of one that %s it",
        async (_, css) => {
          assert.deepStrictEqual(await onPage(inShell(css, drawnBerths)), []);
        },
        BROWSER_TIMEOUT
      );

      it.each([
        ["cuts", CLIPS],
        ["scrolls", "height:120px;overflow:auto"],
      ])(
        "are its own where it has a fill in one that %s it",
        async (_, css) => {
          const filled = berthPage(
            sail(`${WIDE};border-radius:8px;background:#f1f5f9`)
          );
          assert.deepStrictEqual(
            await onPage(inShell(css, filled), filled),
            []
          );
        },
        BROWSER_TIMEOUT
      );

      describe("on a page without words", () => {
        const photos = (first: string) =>
          `${first}<div style="height:12px"></div>${sail(WIDE, "photo1")}`;
        const piers = (first: string) =>
          `<div data-ed-node="root" style="width:200px;height:212px;background:#fafafa">${photos(first)}</div>`;
        const drawn = piers(sail(WIDE));

        it.each([
          ["around it", inShell(CLIPS, drawn)],
          [
            "that is the page",
            drawn.replace(
              "width:200px",
              `border-radius:12px;${CLIPS};width:200px`
            ),
          ],
          ["around its photos alone", inShell(CLIPS, photos(sail(WIDE)))],
        ])(
          "are not those of one %s",
          async (_, built) => {
            assert.deepStrictEqual(
              (await onPage(built, drawn)).filter(
                (l) => !l.includes("*Berths*")
              ),
              []
            );
          },
          BROWSER_TIMEOUT
        );

        it(
          "are told of in a box of its own",
          async () => {
            const own = piers(
              holding(`border-radius:12px;${CLIPS}`, sail(WIDE))
            );
            assert.deepStrictEqual(
              (await onPage(inShell("", own), drawn)).filter((l) =>
                l.includes("*Photo*")
              ),
              ["2. *Photo* (photo): radius 0 → 12"]
            );
          },
          BROWSER_TIMEOUT
        );
      });

      it(
        "are told of by another corner than the one it scrolls",
        async () => {
          const rounded = berthPage(sail(`${WIDE};border-radius:8px`));
          assert.deepStrictEqual(
            await onPage(
              inShell("height:120px;overflow:auto", drawnBerths),
              rounded
            ),
            told(8, 0)
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "are told of where the photo itself is round",
        async () => {
          const rounded = berthPage(sail(`${WIDE};border-radius:12px`));
          assert.deepStrictEqual(
            await onPage(inShell("", rounded)),
            told(0, 12)
          );
        },
        BROWSER_TIMEOUT
      );
    });

    it(
      "are not those of a panel it scrolls in",
      async () => {
        const PLACES = [0, 1, 2, 3];
        const piers = PLACES.map(
          (n) => sail(WIDE, `photo${n}`) + caption(`Pier ${n}`)
        ).join("");
        const scrolled = (css: string) =>
          onCard("", named("frame", `width:200px;${css}`, piers));
        assert.deepStrictEqual(
          (
            await against(
              scrolled(""),
              unnamed(
                scrolled("height:240px;border-radius:12px;overflow:auto")
              ),
              {
                ...layers,
                ...Object.fromEntries(
                  PLACES.map((n) => [
                    `photo${n}`,
                    {
                      height: 100,
                      name: `Photo ${n}`,
                      type: "image",
                      width: 200,
                    },
                  ])
                ),
              }
            )
          ).filter((l) => l.includes("radius")),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    const matted = (css: string, own = "") =>
      onCard(
        "",
        named(
          "frame",
          `width:208px;padding:4px;border-radius:16px;background:#e4e4e7;${css}`,
          sail(`${WIDE};${own}`)
        ) + caption("Berth 4")
      );

    it(
      "are not those of a card around it that hardly reaches it",
      async () => {
        assert.deepStrictEqual(await answer(matted(CLIPS), matted("")), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "are told of where it is square in such a card",
      async () => {
        assert.deepStrictEqual(
          await answer(matted(CLIPS, "border-radius:12px"), matted(CLIPS)),
          told(12, 0)
        );
      },
      BROWSER_TIMEOUT
    );

    const sheet = `<div style="position:relative;margin-top:-20px;background:#ffffff;border-radius:20px 20px 0 0">${caption("Berth 4")}</div>`;

    it(
      "are not compared under a sheet drawn over them",
      async () => {
        assert.deepStrictEqual(
          await answer(
            onCard(sail(WIDE), sheet),
            onCard(sail(`${WIDE};border-radius:0 0 12px 12px`), sheet)
          ),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "are told of beside such a sheet",
      async () => {
        assert.deepStrictEqual(
          await answer(
            onCard(sail(WIDE), sheet),
            onCard(sail(`${WIDE};border-radius:12px`), sheet)
          ),
          told(0, 12)
        );
      },
      BROWSER_TIMEOUT
    );
  });

  it(
    "are told of on the one wrong photo of a list",
    async () => {
      const PLACES = [0, 1, 2, 3];
      const list = (at: (n: number) => string) =>
        `<div data-ed-node="box" style="display:flex;gap:8px">${PLACES.map(at).join("")}</div>`;
      const layers: DesignLayers = {
        ...LAYERS,
        ...Object.fromEntries(
          PLACES.map((n) => [
            `photo${n}`,
            { height: 40, name: `Photo ${n}`, type: "image", width: 40 },
          ])
        ),
      };
      const drawn = list((n) => sail("border-radius:50%", `photo${n}`));
      const built = list((n) =>
        n === 2 ? sail() : holding(`${CIRCLE};${CLIPS}`, sail())
      );
      assert.deepStrictEqual(
        await said(drawn, built, layers),
        told(999, 0, "*Photo 2* (photo2)")
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are told of on the instance that is the photo",
    async () => {
      const whole = named("avatar", SIZE, unnamed(ROUND));
      assert.deepStrictEqual(await said(whole, whole), []);
      assert.deepStrictEqual(
        await said(whole, sail()),
        told(999, 0, "*Avatar* (avatar)")
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are told of in the instance the photo is a part of",
    async () => {
      const lined = (inside: string) =>
        `<div data-ed-node="control" style="display:flex;align-items:center;gap:8px;width:200px;height:40px">${inside}<span style="font:14px/20px sans-serif">Pier 9</span></div>`;
      const part = lined(unnamed(ROUND));
      assert.deepStrictEqual(await said(part, part), []);
      assert.deepStrictEqual(await said(part, lined(sail())), [
        "1. *Control* (control): a picture in it, 40×40 at 0, 0: radius 999 → 0",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "are not those of an icon",
    async () => {
      const shaped = (css: string) =>
        DRAWING.replace('style="', `style="border-radius:${css};`);
      assert.include(shaped("8px"), "border-radius:8px");
      assert.deepStrictEqual(await said(shaped("50%"), shaped("0")), []);
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("what a photo covers", () => {
  /** A file that holds no transparency, and one that is clear around what it draws. */
  const OPAQUE = `data:image/jpeg;base64,${PHOTO_FILES.jpeg}`;
  const CUT_OUT = `data:image/png;base64,${PHOTO_FILES.png}`;
  const SIZE = "width:40px;height:40px";
  const GREY = "background:#f4f4f5";
  const SAND = "background:#fde68a";
  const FADE = "background:linear-gradient(#dddddd,#bbbbbb)";
  const RING = "0 0 0 2px #2563eb";
  const INSET = `box-shadow:inset ${RING}`;
  const ROUND = "border-radius:50%";
  const OVER = "position:absolute;inset:0";
  /** The photo of `file`, 40 px square but for what `css` says. */
  const picture = (file: string, css = "") =>
    `<img data-ed-node="photo" alt="" src="${file}" style="display:block;flex:none;box-sizing:border-box;${SIZE};object-fit:cover;${css}">`;
  const shot = (css = "") => picture(OPAQUE, css);
  const cutOut = (css = "") => picture(CUT_OUT, css);
  const holding = (css: string, ...inside: string[]) =>
    `<div style="flex:none;box-sizing:border-box;${SIZE};${css}">${inside.join("")}</div>`;
  const named = (id: string, css: string, ...inside: string[]) =>
    holding(css, ...inside).replace("<div", `<div data-ed-node="${id}"`);
  /** A row of `inside` with a name beside it. */
  const crew = (inside: string) =>
    `<div data-ed-node="group" style="display:flex;align-items:center;gap:12px;padding:16px">${inside}<p data-ed-node="hint" style="margin:0;font:14px/20px sans-serif">Mara Quay</p></div>`;
  const LAYERS: DesignLayers = {
    ...PARTS,
    frame: { name: "Frame", type: "row" },
    photo: { height: 40, name: "Photo", type: "image", width: 40 },
  };
  const said = async (drawn: string, built: string) =>
    (await against(crew(drawn), unnamed(crew(built)), LAYERS)).slice(1);
  const fill = (design: string, build: string, of = "*Photo* (photo)") => [
    `1. ${of}: fill ${design} → ${build}`,
  ];
  const LOST_RING = "*Photo* (photo): border 2 #2563eb → none";

  it.each([
    ["it", shot(GREY)],
    ["it, as a gradient", shot(FADE)],
    ["the box it fills", holding(GREY, shot())],
    ["the box it fills, as a gradient", holding(FADE, shot())],
    ["both", holding(GREY, shot(SAND))],
    [
      "a box around the box it fills",
      holding(GREY, `<a style="display:block">${shot()}</a>`),
    ],
    [
      "a box it fills through a picture element",
      holding(GREY, `<picture>${shot()}</picture>`),
    ],
    [
      "a box it is placed over",
      holding(`position:relative;${GREY}`, shot(OVER)),
    ],
  ])(
    "is no difference where a build fills %s",
    async (_, built) => {
      assert.deepStrictEqual(await said(shot(), built), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is no difference where it is the picture of a box's own background",
    async () => {
      const drawn = (css: string) =>
        named("photo", `${css} url(${OPAQUE}) center/cover`);
      assert.deepStrictEqual(await said(drawn("background:"), drawn(GREY)), []);
      assert.deepStrictEqual(await said(shot(), drawn(GREY)), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["is centred", "center/cover no-repeat"],
    ["is laid at its end", "right bottom/cover no-repeat"],
    ["is repeated", "20px 0/contain"],
  ])(
    "is no difference where a background's picture %s in a wider box",
    async (_, laid) => {
      const drawn = (css: string) =>
        named("photo", `width:80px;${css} url(${OPAQUE}) ${laid}`);
      assert.deepStrictEqual(await said(drawn(GREY), drawn(SAND)), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not the fill around a smaller picture of a box's own background",
    async () => {
      const small = (css: string) =>
        named("photo", `${css} url(${OPAQUE}) center/20px 20px no-repeat`);
      assert.deepStrictEqual(
        await said(small(GREY), small(SAND)),
        fill("#f4f4f5", "#fde68a")
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "reaches out of it and is cut by it",
      "overflow:hidden",
      shot("width:60px;height:60px;margin:-10px"),
    ],
    [
      "fills it inside its border",
      "border:1px solid #18181b",
      shot("width:38px;height:38px"),
    ],
    [
      "lies behind what it holds",
      "position:relative;isolation:isolate",
      shot(`${OVER};z-index:-1`),
    ],
  ])(
    "is no difference where the photo %s",
    async (_, css, inside) => {
      assert.deepStrictEqual(
        await said(
          named("frame", css, inside),
          holding(`${css};${GREY}`, inside)
        ),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["its corners", "border-radius:8px", "border-radius:8px"],
    ["corners a little inside it", "border-radius:8px", "border-radius:9px"],
    ["corners a little outside it", "border-radius:8px", "border-radius:7px"],
    ["a round box's corners", ROUND, ROUND],
  ])(
    "is no difference where the box behind a rounded one has %s",
    async (_, own, around) => {
      assert.deepStrictEqual(
        await said(shot(own), holding(`${GREY};${around}`, shot(own))),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["it", shot(GREY), shot()],
    ["it, in another colour", shot(GREY), shot(SAND)],
    ["the box it fills", named("frame", GREY, shot()), holding("", shot())],
    [
      "the box it fills, in another colour",
      named("frame", GREY, shot()),
      holding(SAND, shot()),
    ],
    [
      "the box it fills inside its border",
      named(
        "frame",
        `border:2px solid #18181b;${GREY}`,
        shot("width:36px;height:36px")
      ),
      holding("border:2px solid #18181b", shot("width:36px;height:36px")),
    ],
  ])(
    "is no difference where a design fills %s",
    async (_, drawn, built) => {
      assert.deepStrictEqual(await said(drawn, built), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is no difference where the design's box with a fill is not built",
    async () => {
      const own = "border-radius:8px";
      assert.deepStrictEqual(
        await said(
          named("frame", `background:#ffffff;${own}`, shot(own)),
          shot(own)
        ),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["the fill", "background:#ffffff"],
    ["the ring", INSET],
  ])(
    "is no difference where the card around the box not built has %s of it",
    async (_, css) => {
      const inCard = (inside: string) =>
        `<div data-ed-node="group" style="display:flex;flex-direction:column;gap:12px;width:200px;padding:16px;box-sizing:border-box;${css}">${inside}<p data-ed-node="hint" style="margin:0;font:14px/20px sans-serif">Mara Quay</p></div>`;
      const drawn = inCard(named("frame", css, shot()));
      const built = unnamed(inCard(shot()));
      const told = await against(drawn, built, LAYERS);
      assert.deepStrictEqual(told.slice(1), []);
    },
    BROWSER_TIMEOUT
  );

  const inBackground = (css: string, laid: string) =>
    holding(
      `width:80px;${css}`,
      `<div data-ed-node="photo" style="width:80px;height:40px;background:url(${OPAQUE}) ${laid} no-repeat"></div>`
    );
  it.each([
    [
      "is held off its box by padding",
      (css: string) => shot(`padding:6px;${css}`),
    ],
    [
      "keeps its ratio in a wider box",
      (css: string) => shot(`width:80px;object-fit:contain;${css}`),
    ],
    [
      "is smaller than its box",
      (css: string) => holding(css, shot("width:32px;height:32px;margin:4px")),
    ],
    ["is rounder than its box", (css: string) => holding(css, shot(ROUND))],
    [
      "is moved out of a part of its box",
      (css: string) => holding(css, shot("object-position:20px 0")),
    ],
    [
      "is moved up in its box",
      (css: string) => holding(css, shot("object-position:0 -10px")),
    ],
    [
      "is cut to a part of its box",
      (css: string) =>
        holding(
          `position:relative;${css}`,
          shot(`${OVER};clip:rect(0,20px,40px,0)`)
        ),
    ],
    [
      "is a background held off its box by padding",
      (css: string) =>
        holding(
          css,
          `<div data-ed-node="photo" style="box-sizing:border-box;${SIZE};padding:6px;background:url(${OPAQUE}) center/cover padding-box content-box"></div>`
        ),
    ],
    [
      "is a background that keeps its ratio in a wider box",
      (css: string) => inBackground(css, "center/contain"),
    ],
    [
      "is a background moved out of a part of its box",
      (css: string) => inBackground(css, "20px 0/cover"),
    ],
    [
      "is a background moved a little off its middle",
      (css: string) => inBackground(css, "calc(50% + 10px) 0/cover"),
    ],
    [
      "is a background held off the end of its box",
      (css: string) => inBackground(css, "right 10px top 0/cover"),
    ],
    [
      "has a border that is clear in parts",
      (css: string) =>
        holding(
          css,
          shot(
            "border:6px solid #18181b;border-image:linear-gradient(#18181b,transparent) 6"
          )
        ),
    ],
    ["is seen through", (css: string) => holding(css, shot("opacity:0.5"))],
    [
      "is blended with it",
      (css: string) => holding(css, shot("mix-blend-mode:multiply")),
    ],
    [
      "is faded by a mask",
      (css: string) =>
        holding(css, shot("mask-image:linear-gradient(#000,transparent)")),
    ],
  ])(
    "is not the fill that shows where the photo %s",
    async (_, on) => {
      const drawn = on(GREY).replace("<div", '<div data-ed-node="frame"');
      const lines = await said(drawn, on(SAND));
      assert.lengthOf(lines, 1);
      assert.include(lines[0], "fill #f4f4f5 → #fde68a");
      assert.include((await said(on(""), on(SAND))).join(), "#fde68a");
    },
    BROWSER_TIMEOUT
  );

  it.each(["skewX(45deg)", "skewY(45deg)", "rotate(20deg)"])(
    "is not the fill beside a photo that is slanted or turned by %s, but is its own",
    async (transform) => {
      const askew = (css = "") => shot(`transform:${transform};${css}`);
      assert.deepStrictEqual(
        await said(named("frame", GREY, askew()), holding(SAND, askew())),
        fill("#f4f4f5", "#fde68a", "*Frame* (frame)")
      );
      assert.deepStrictEqual(await said(askew(GREY), askew(SAND)), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "in another colour",
      cutOut(GREY),
      cutOut(SAND),
      fill("#f4f4f5", "#fde68a"),
    ],
    ["left out", cutOut(GREY), cutOut(), fill("#f4f4f5", "none")],
    [
      "in another colour, on its box",
      named("frame", GREY, cutOut()),
      holding(SAND, cutOut()),
      fill("#f4f4f5", "#fde68a", "*Frame* (frame)"),
    ],
    ["built", cutOut(GREY), cutOut(GREY), []],
  ])(
    "is still told of where the file can be clear and the design draws it on a fill, %s",
    async (_, design, build, lines) => {
      assert.deepStrictEqual(await said(design, build), lines);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not told of where the file can be clear and only the build fills it",
    async () => {
      assert.deepStrictEqual(await said(cutOut(), cutOut(GREY)), []);
      assert.deepStrictEqual(await said(cutOut(), holding(GREY, cutOut())), []);
    },
    BROWSER_TIMEOUT
  );

  describe.each([
    ["a photo", shot],
    ["a picture that can be clear", cutOut],
  ])("a ring drawn inside %s", (_, of) => {
    it(
      "is unseen where the design has none",
      async () => {
        assert.deepStrictEqual(await said(of(), of(INSET)), []);
        assert.deepStrictEqual(await said(of(), holding(INSET, of())), []);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["ring", `box-shadow:${RING}`],
      ["border", "border:2px solid #2563eb"],
    ])(
      "is not the %s the design draws, which is told of once",
      async (_kind, drawn) => {
        const lost = [`1. ${LOST_RING}`];
        assert.deepStrictEqual(await said(of(drawn), of(INSET)), lost);
        assert.deepStrictEqual(
          await said(of(drawn), holding(INSET, of())),
          lost
        );
      },
      BROWSER_TIMEOUT
    );
  });

  it.each([
    ["a JPEG", "jpeg/1.jpg", false],
    ["a JPEG whose address names another kind", "jpeg/1.png?w=80", false],
    ["a WebP", "webp/1", false],
    ["a WebP whose header says it has no alpha", "webp-extended/1", false],
    ["a WebP whose header says it has alpha", "webp-clear/1", true],
    ["a lossless WebP", "webp-lossless/1", true],
    ["a PNG whose address names another kind", "png/1.jpg", true],
    ["a JPEG its server keeps from the page", "jpeg/1.jpg?kept", true],
  ])(
    "is held to what the file can hold: %s",
    async (_, address, isTold) => {
      const of = (css: string) => picture(`http://photos.test/${address}`, css);
      assert.deepStrictEqual(
        await said(of(GREY), of("")),
        isTold ? fill("#f4f4f5", "none") : []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is still told of the ring a design draws inside a picture that can be clear",
    async () => {
      const lined = (css: string) =>
        holding(
          "border:1px solid #18181b",
          cutOut(`width:38px;height:38px;${css}`)
        );
      const RED = "box-shadow:inset 0 0 0 1px #dc2626";
      const other = ["1. *Photo* (photo): border 2 #2563eb → 1 #dc2626"];
      assert.deepStrictEqual(await said(cutOut(INSET), cutOut(INSET)), []);
      assert.deepStrictEqual(await said(cutOut(INSET), cutOut(RED)), other);
      assert.deepStrictEqual(await said(lined(INSET), lined(INSET)), []);
      assert.deepStrictEqual(await said(lined(INSET), lined(RED)), other);
      assert.deepStrictEqual(await said(cutOut(INSET), cutOut()), [
        `1. ${LOST_RING}`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is held to the ring of its own picture, not another's",
    async () => {
      const two = (css: string) =>
        cutOut(css).replace("photo", "logo").replace(CUT_OUT, `${CUT_OUT}#2`);
      const drawn = cutOut(INSET) + two("");
      assert.deepStrictEqual(await said(drawn, cutOut(INSET) + two(INSET)), []);
      assert.deepStrictEqual(await said(drawn, cutOut() + two(INSET)), [
        `1. ${LOST_RING}`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["square", "border:1px solid #e4e4e7"],
    ["round", `border:1px solid #e4e4e7;${ROUND}`],
  ])(
    "is no difference in a box that a %s photo with a border fills",
    async (_, own) => {
      const box = `${GREY};${own.split(";")[1] ?? ""}`;
      const alone = shot(own);
      assert.deepStrictEqual(await said(alone, holding(box, alone)), []);
      assert.deepStrictEqual(await said(named("frame", box, alone), alone), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is no difference in a box around the box with a border it fills",
    async () => {
      const lined = named(
        "frame",
        "border:1px solid #18181b",
        shot("width:38px;height:38px")
      );
      assert.deepStrictEqual(await said(lined, holding(GREY, lined)), []);
    },
    BROWSER_TIMEOUT
  );

  const LATE = "http://photos.test/none/1";
  it.each([
    ["the fill of a picture", cutOut(GREY), shot(GREY)],
    ["the fill of a photo", shot(GREY), cutOut(GREY)],
    [
      "the fill of a picture's box",
      named("frame", GREY, cutOut()),
      holding(GREY, shot()),
    ],
    ["the ring of a picture", cutOut(INSET), shot(INSET)],
    ["the ring of a photo", shot(INSET), cutOut(INSET)],
    ["the fill of a photo not loaded yet", shot(GREY), picture(LATE, GREY)],
    [
      "the fill of a photo's box, the photo not loaded yet",
      named("frame", GREY, shot()),
      holding(GREY, picture(LATE)),
    ],
  ])(
    "is no difference where both sides draw %s and their files differ in kind",
    async (_, drawn, built) => {
      assert.deepStrictEqual(await said(drawn, built), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "is not built",
      named("frame", SAND, shot()),
      holding(SAND),
      ["1. *Photo* (photo): its picture, 40×40, is missing"],
    ],
    [
      "is built smaller",
      named("frame", SAND, shot()),
      holding(SAND, shot("width:20px;height:20px")),
      ["1. *Photo* (photo): size 40×40 → 20×20"],
    ],
    [
      "is built round",
      named("frame", SAND, shot()),
      holding(SAND, shot(ROUND)),
      ["1. *Photo* (photo): radius 0 → 999"],
    ],
  ])(
    "is no second difference where the photo %s in a box with the design's fill",
    async (_, drawn, built, lines) => {
      assert.deepStrictEqual(await said(drawn, built), lines);
    },
    BROWSER_TIMEOUT
  );

  const DRIFT = "<style>@keyframes drift{to{scale:1.02}}</style>";
  describe.each([
    ["is seen through", "opacity:0.5"],
    ["is blended with it", "mix-blend-mode:multiply"],
    ["is faded by a mask", "mask-image:linear-gradient(#000,transparent)"],
    ["is cut to a circle", "clip-path:circle(10px)"],
    ["is moved out of a part of its box", "object-position:20px 0"],
    ["has a filter that changes nothing", "filter:blur(0)"],
    [
      "is moved without end",
      "will-change:transform;animation:drift 20s infinite alternate",
    ],
  ])("where one side's photo %s", (_, css) => {
    it.each([
      ["fill", SAND],
      ["ring", INSET],
    ])(
      "is no difference where both sides draw the same %s",
      async (__, own) => {
        const still = named("frame", own, shot());
        const other = named("frame", own, shot(css)) + DRIFT;
        assert.deepStrictEqual(await said(still, unnamed(other)), []);
        assert.deepStrictEqual(await said(other, unnamed(still)), []);
      },
      BROWSER_TIMEOUT
    );
  });

  it(
    "is no difference where both sides draw the same and the build shows a video's poster",
    async () => {
      const video = `<video poster="${OPAQUE}" style="display:block;${SIZE};object-fit:cover"></video>`;
      assert.deepStrictEqual(
        await said(named("frame", SAND, shot()), holding(SAND, video)),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is no second difference where only the borders around the same fill differ",
    async () => {
      const box = `box-sizing:content-box;${SAND};border:1px solid`;
      assert.deepStrictEqual(
        await said(
          named("frame", `${box} #d4d4d8`, shot()),
          holding(`${box} #0000001a`, shot())
        ),
        ["1. *Frame* (frame): border 1 #d4d4d8 → 1 #0000001a"]
      );
    },
    BROWSER_TIMEOUT
  );

  const placeholder = (css = "") =>
    named(
      "frame",
      "position:relative",
      `<span data-ed-node="veil" style="${OVER};${GREY};${css}"></span>`,
      shot("position:relative")
    );

  it.each([
    ["the box it fills", holding(GREY, shot())],
    ["it", shot(GREY)],
  ])(
    "is no layer missing where the design has it under the photo and the build on %s",
    async (_, built) => {
      assert.deepStrictEqual(await said(placeholder(), built), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is a layer missing where the design's is seen around the photo",
    async () => {
      assert.deepStrictEqual(
        await said(placeholder("inset:-6px"), holding(GREY, shot())),
        ["1. *veil* (veil) is missing"]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["ring", INSET, "border 2 #2563eb"],
    ["fill", "background:#00000066", "fill #00000066"],
  ])(
    "is not the same %s laid over the design's photo, which is told of as missing",
    async (_, css, lost) => {
      const over = (own: string) => `<span style="${OVER};${own}"></span>`;
      const drawn = named(
        "frame",
        "position:relative",
        shot(),
        over(css).replace("<span", '<span data-ed-node="veil"')
      );
      const built = holding(`position:relative;${css}`, shot(), over(""));
      const lines = await said(drawn, built);
      assert.lengthOf(lines, 1);
      assert.include(lines[0], `${lost} → none`);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["border", "border:2px solid #2563eb;box-sizing:border-box"],
    ["ring", INSET],
  ])(
    "is not the %s laid over a design's picture where the build draws its ring behind it",
    async (_, css) => {
      const drawn = named(
        "frame",
        "position:relative",
        cutOut(),
        `<span data-ed-node="veil" style="${OVER};${css}"></span>`
      );
      const missing = ["1. *veil* (veil) is missing"];
      assert.deepStrictEqual(await said(drawn, cutOut(INSET)), missing);
      assert.deepStrictEqual(
        await said(drawn, holding("", cutOut(INSET))),
        missing
      );
      assert.deepStrictEqual(await said(drawn, holding(INSET, cutOut())), [
        "1. *veil* (veil): border 2 #2563eb → none",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is no frame of a picture that has the design's around it",
    async () => {
      const line = "border:2px solid #2563eb";
      const inside = `width:36px;height:36px;${INSET.replace("#2563eb", "#dc2626")}`;
      assert.deepStrictEqual(
        await said(cutOut(line), holding(line, cutOut(inside))),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["cut", "clip:rect(0,20px,40px,0)"],
    ["lowered", "z-index:-1"],
  ])(
    "is no difference behind a photo in its place that styles only seem to have %s",
    async (_, css) => {
      assert.deepStrictEqual(await said(shot(), holding(GREY, shot(css))), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not the fill beside a round picture, whatever fill the picture has",
    async () => {
      assert.deepStrictEqual(
        await said(cutOut(ROUND), holding(SAND, cutOut(`${ROUND};${GREY}`))),
        fill("none", "#fde68a")
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told by the file of a photo the page made",
    async () => {
      const made = (css: string) =>
        `${shot(css).replace(OPAQUE, "")}<script>document.querySelector("img").src=URL.createObjectURL(new Blob([Uint8Array.from(atob("${PHOTO_FILES.jpeg}"),(c)=>c.charCodeAt(0))]))</script>`;
      assert.deepStrictEqual(await said(made(GREY), made("")), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not a ring laid over the photo, which is the border the design draws",
    async () => {
      const over = holding(
        "position:relative",
        shot(),
        `<span style="${OVER};${INSET}"></span>`
      );
      const drawn = shot("border:2px solid #2563eb");
      assert.deepStrictEqual(await said(drawn, over), []);
    },
    BROWSER_TIMEOUT
  );

  /** An instance that draws `inside` in a box with a border and `css`. */
  const lined = (css: string, inside: string) =>
    `<div data-ed-node="control" style="display:flex;align-items:center;gap:8px;width:200px;height:40px">${unnamed(holding(`border:1px solid #18181b;${css}`, inside))}<span style="font:14px/20px sans-serif">Pier 9</span></div>`;

  it(
    "is no difference in the instance the photo is a part of",
    async () => {
      const own = "width:38px;height:38px";
      assert.deepStrictEqual(
        await said(lined("", shot(own)), lined(GREY, shot(own))),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["on both sides", cutOut, cutOut],
    ["in the design", cutOut, shot],
    ["in the build", shot, cutOut],
  ])(
    "is no difference in an instance that has it on both sides, behind a picture that can be clear %s",
    async (_, drawn, built) => {
      const own = "width:38px;height:38px";
      assert.deepStrictEqual(
        await said(lined(GREY, drawn(own)), lined(GREY, built(own))),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is still told of in an instance whose picture can be clear, in another colour",
    async () => {
      const own = "width:38px;height:38px";
      assert.deepStrictEqual(
        await said(lined(GREY, cutOut(own)), lined(SAND, cutOut(own))),
        [
          "1. *Control* (control): a box in it, 40×40 at 0, 0: fill #f4f4f5 → #fde68a",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not the fill around a smaller photo in an instance",
    async () => {
      const own = "width:24px;height:24px";
      assert.deepStrictEqual(
        await said(lined("", shot(own)), lined(GREY, shot(own))),
        [
          "1. *Control* (control): a box in it, 40×40 at 0, 0: fill none → #f4f4f5",
        ]
      );
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("a border drawn as a ring", () => {
  /** The box with `css` for its border, its words where they were. */
  const looking = (css: string) =>
    boxed(BARE, `border:0;padding:0 12px;${css}`);
  /** The box smaller by a line of 1 px on each side, which `css` draws around it. */
  const inner = (css: string) =>
    boxed(
      BARE,
      `border:0;width:238px;height:34px;margin:1px;border-radius:5px;${css}`
    );
  /** A tile a component draws, 24 px square, with `css` for its border. */
  const tile = (css: string) =>
    control(
      `<span style="flex:none;box-sizing:border-box;width:24px;height:24px;border-radius:6px;background:#f4f4f5;${css}"></span>`
    );
  const TILE = tile("border:1px solid #e4e4e7");
  const GREY = "0 0 0 1px #e4e4e7";
  const RED = "0 0 0 1px #dc2626";
  const ON_TILE =
    "1. *Control* (control): a box in it, 24×24 at 0, 0: border 1 #e4e4e7";
  /** A tile `size` px wide in 24 px, with a ring of 2 px drawn as the shadow `inset` or around it. */
  const tileOf = (size: number, inset: string) =>
    tile(
      `width:${size}px;height:${size}px;margin:${(24 - size) / 2}px;border-radius:${(size - 12) / 2}px;box-shadow:${inset}0 0 0 2px #2563eb`
    );
  /** The dot on an avatar, 12 px wide with the line around it. */
  const dot = (css: string) =>
    avatar(
      "position:relative;overflow:visible",
      `<i data-ed-node="icon" style="position:absolute;box-sizing:border-box;border-radius:999px;background:#22c55e;${css}"></i>`
    );
  const DOTS = {
    bordered: dot(
      "right:0;bottom:0;width:12px;height:12px;border:2px solid #ffffff"
    ),
    ringed: dot(
      "right:2px;bottom:2px;width:8px;height:8px;box-shadow:0 0 0 2px #ffffff"
    ),
  };
  const said = async (drawn: string, built: string) =>
    (await against(drawn, unnamed(built), PARTS)).slice(1);

  it.each([
    ["a shadow inside its box", looking(`box-shadow:inset ${GREY}`)],
    ["a shadow around a smaller box", inner(`box-shadow:${GREY}`)],
    [
      "a shadow around a smaller box that keeps its corners",
      inner(`border-radius:6px;box-shadow:${GREY}`),
    ],
    [
      "an outline inside its box",
      looking("outline:1px solid #e4e4e7;outline-offset:-1px"),
    ],
    ["an outline around a smaller box", inner("outline:1px solid #e4e4e7")],
    [
      "a ring beside a soft shadow",
      looking(`box-shadow:inset ${GREY},0 1px 3px #0000001a`),
    ],
    [
      "a ring among shadows that draw nothing",
      looking(`box-shadow:0 0 #0000,inset ${GREY},0 0 #0000`),
    ],
    [
      "a ring beside the one of its focus",
      inner(`box-shadow:${GREY},0 0 0 4px #bfdbfe`),
    ],
    [
      "a ring as the page is seen through it",
      looking("box-shadow:inset 0 0 0 1px #09090b1c"),
    ],
  ])(
    "is that border on a layer: %s",
    async (_, built) => {
      assert.deepStrictEqual(await said(BOXED, built), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["inside its box", tile(`box-shadow:inset ${GREY}`)],
    [
      "around a smaller box",
      tile(`width:22px;height:22px;margin:1px;box-shadow:${GREY}`),
    ],
  ])(
    "is that border on a part of a component: %s",
    async (_, built) => {
      assert.deepStrictEqual(await said(TILE, built), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "inside, of another colour",
      looking(`box-shadow:inset ${RED}`),
      "1 #dc2626",
    ],
    ["around it, of another colour", inner(`box-shadow:${RED}`), "1 #dc2626"],
    [
      "inside, of another width",
      looking("box-shadow:inset 0 0 0 2px #e4e4e7"),
      "2 #e4e4e7",
    ],
    [
      "around it, of another width",
      inner("box-shadow:0 0 0 3px #e4e4e7"),
      "3 #e4e4e7",
    ],
  ])(
    "is held to the border of a layer: %s",
    async (_, built, border) => {
      assert.deepStrictEqual(await said(BOXED, built), [
        `1. *Box* (box): border 1 #e4e4e7 → ${border}`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["of another colour", tile(`box-shadow:inset ${RED}`), "1 #dc2626"],
    [
      "of another width",
      tile("box-shadow:inset 0 0 0 3px #e4e4e7"),
      "3 #e4e4e7",
    ],
  ])(
    "is held to the border of a part: %s",
    async (_, built, border) => {
      assert.deepStrictEqual(await said(TILE, built), [
        `${ON_TILE} → ${border}`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["inside its box", looking(`box-shadow:inset ${GREY}`)],
    ["around a smaller box", inner(`box-shadow:${GREY}`)],
  ])(
    "is the build's border where the design draws the ring: %s",
    async (_, drawn) => {
      assert.deepStrictEqual(await said(drawn, BOXED), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["of another colour", looking(`box-shadow:inset ${RED}`), "1 #dc2626"],
    ["that is lost", looking(""), "none"],
  ])(
    "is the design's ring held to one of the build %s",
    async (_, built, border) => {
      const [line] = await said(looking(`box-shadow:inset ${GREY}`), built);
      assert.strictEqual(line, `1. *Box* (box): border 1 #e4e4e7 → ${border}`);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["nothing at all", ""],
    ["a soft shadow", "box-shadow:0 0 4px 1px #00000033"],
    ["a shadow that is off to one side", "box-shadow:2px 2px 0 1px #e4e4e7"],
    [
      "an outline away from its box",
      "outline:1px solid #e4e4e7;outline-offset:2px",
    ],
  ])(
    "is lost where the build has no line there: %s",
    async (_, css) => {
      assert.deepStrictEqual(await said(BOXED, looking(css)), LOST_BORDER);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is lost on a part where the build has a soft shadow alone",
    async () => {
      assert.deepStrictEqual(
        await said(TILE, tile("box-shadow:0 0 4px 1px #00000033")),
        [`${ON_TILE} → none`]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["the ring of its focus", "box-shadow:0 0 0 3px #bfdbfe"],
    ["a line inside it", "box-shadow:inset 0 0 0 1px #ffffff"],
  ])(
    "is not read on a box that has a border of its own: %s",
    async (_, css) => {
      assert.deepStrictEqual(await said(BOXED, boxed(BARE, css)), []);
      assert.deepStrictEqual(
        await said(BOXED, boxed(BARE, `border-color:#dc2626;${css}`)),
        ["1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626"]
      );
    },
    BROWSER_TIMEOUT
  );

  /** The box with a fill and no border, and `css`. */
  const filled = (css = "") => looking(`background:#f4f4f5;${css}`);

  it.each([
    ["a soft shadow", "box-shadow:0 1px 3px #0000001a"],
    ["a soft shadow that is spread", "box-shadow:0 0 4px 1px #0000001a"],
    ["a ring in the colour of the page", "box-shadow:0 0 0 2px #ffffff"],
    [
      "the hairline of a shadow",
      "box-shadow:0 0 0 1px #0000000d,0 1px 2px #0000001a",
    ],
  ])(
    "is not what a build adds with %s",
    async (_, css) => {
      assert.deepStrictEqual(await said(filled(), filled(css)), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is what a build adds with a ring where the design has no line",
    async () => {
      assert.deepStrictEqual(
        await said(filled(), filled(`box-shadow:inset ${RED}`)),
        ["1. *Box* (box): border none → 1 #dc2626"]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["of its own colour", "", []],
    [
      "of another colour",
      "border-color:#dc2626",
      ["1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626"],
    ],
  ])(
    "is that of a box %s, not the ring of what is around it",
    async (_, css, lines) => {
      const around = bare(
        boxed(BARE, css),
        "width:240px;border-radius:6px;box-shadow:0 0 0 3px #bfdbfe"
      );
      assert.deepStrictEqual(await said(BOXED, around), lines);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is compared inside a ring that both sides draw as a gap",
    async () => {
      const gap = (css: string) =>
        `<div data-ed-node="group" style="width:240px;border-radius:6px;box-shadow:0 0 0 2px #ffffff"><p data-ed-node="hint" style="box-sizing:border-box;margin:0;padding:7px;border-radius:6px;font:14px/20px sans-serif;border:1px solid #e4e4e7;${css}">Berth log</p></div>`;
      assert.deepStrictEqual(await said(gap(""), gap("border-color:#dc2626")), [
        "1. *Hint* (hint): border 1 #e4e4e7 → 1 #dc2626",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not read from the ring that says a field in it has the focus",
    async () => {
      const search = (css: string, focus: string) =>
        `<style>.search:focus-within { box-shadow: 0 0 0 2px #2563eb }</style><div data-ed-node="box" class="search" style="display:flex;align-items:center;gap:8px;width:240px;${BOX_LOOKS};border:0;padding:0 12px;background:#f4f4f5;${css}">${BARE}</div>${focus}`;
      const FOCUS =
        "<script>document.querySelector('.search input').focus()</script>";
      assert.deepStrictEqual(await said(search("", ""), search("", FOCUS)), []);
      assert.deepStrictEqual(
        await said(search("", ""), search("background:#dbeafe", FOCUS)),
        ["1. *Box* (box): fill #f4f4f5 → #dbeafe"]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["inside", "outside", tileOf(24, "inset "), tileOf(20, "")],
    ["outside", "inside", tileOf(20, ""), tileOf(24, "inset ")],
  ])(
    "is one where the design draws a part's ring %s its box and the build %s",
    async (_, __, drawn, built) => {
      assert.deepStrictEqual(await said(drawn, built), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["the ring", "the border", DOTS.ringed, DOTS.bordered],
    ["the border", "the ring", DOTS.bordered, DOTS.ringed],
  ])(
    "tells a dot by its size with the line around it, %s in the design and %s in the build",
    async (_, __, drawn, built) => {
      assert.deepStrictEqual(await said(drawn, built), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is the line an element around a photo draws for its ring",
    async () => {
      const design = avatar(
        `${PHOTO};background-size:cover;margin:2px;box-shadow:0 0 0 2px #2563eb`
      );
      const build = bare(
        avatar(`${PHOTO};background-size:cover`),
        "width:40px;border:2px solid #2563eb;border-radius:999px"
      );
      assert.deepStrictEqual(await said(design, build), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not lost where the build draws the design's ring with its styles' box",
    async () => {
      const styled = `<style>.lined { position:relative } .lined::after { content:""; position:absolute; inset:0; border:1px solid #e4e4e7; border-radius:6px }</style>${looking("").replace("<div", '<div class="lined"')}`;
      assert.deepStrictEqual(
        await said(looking(`box-shadow:inset ${GREY}`), styled),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not read where what is around the box clips it away",
    async () => {
      const clipped = (overflow: string) =>
        `<div style="width:238px;height:34px;margin:1px;overflow:${overflow}">${inner(`margin:0;box-shadow:${GREY}`)}</div>`;
      assert.deepStrictEqual(await said(BOXED, clipped("visible")), []);
      assert.deepStrictEqual(await said(BOXED, clipped("hidden")), [
        ...LOST_BORDER,
      ]);
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("the ring a record has", () => {
  const ringOf = async (css: string, around = "") => {
    const records = await recordedWith(
      `<div style="${around}"><b data-ed-node="b" style="display:block;width:100px;height:40px;${css}"></b></div>`
    );
    return records.find((e) => e.id === "b")?.ring;
  };

  it.each([
    ["box-shadow:inset 0 0 0 1px #18181b", "1 #18181b", "inside"],
    ["box-shadow:0 0 0 2px #18181b", "2 #18181b", "outside"],
    ["outline:1px solid #18181b", "1 #18181b", "outside"],
    ["outline:2px solid #18181b;outline-offset:-2px", "2 #18181b", "inside"],
  ])(
    "is a line all around its edge: %s",
    async (css, line, side) => {
      assert.deepStrictEqual(await ringOf(css), { line, side });
    },
    BROWSER_TIMEOUT
  );

  it.each([
    "box-shadow:0 0 1px 1px #18181b",
    "box-shadow:1px 0 0 1px #18181b",
    "box-shadow:0 0 0 0 #18181b",
    "box-shadow:0 0 0 1px transparent",
    "outline:1px solid #18181b;outline-offset:2px",
    "border:1px solid #18181b;box-shadow:0 0 0 1px #18181b",
  ])(
    "is no other shadow, outline, nor one beside a border: %s",
    async (css) => {
      assert.isUndefined(await ringOf(css));
    },
    BROWSER_TIMEOUT
  );

  it(
    "is none where what is around it clips it away",
    async () => {
      const holder = "width:100px;height:40px;overflow:hidden";
      assert.isUndefined(await ringOf("box-shadow:0 0 0 1px #18181b", holder));
      assert.isDefined(
        await ringOf("box-shadow:inset 0 0 0 1px #18181b", holder)
      );
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("where a picture is drawn", () => {
  const drawnIn = async (css: string, around = "") => {
    const records = await recordedWith(
      `<div style="${around}">${drawing('data-ed-node="b"', `display:block;box-sizing:border-box;width:40px;height:30px;padding:1px 2px 3px 4px;${css}`)}</div>`
    );
    return records.find((e) => e.id === "b")?.drawn;
  };

  it.each([
    ["inside its padding", "", { height: 26, width: 34, x: 28, y: 77 }],
    [
      "turned by a right angle",
      "transform:rotate(90deg)",
      { height: 34, width: 26, x: 32, y: 75 },
    ],
    [
      "drawn half as large",
      "scale:0.5",
      { height: 13, width: 17, x: 36, y: 84 },
    ],
    [
      "under a shadow and an outline nobody sees",
      "box-shadow:0 0 0 2px transparent;outline:2px solid transparent",
      { height: 26, width: 34, x: 28, y: 77 },
    ],
    [
      "under a shadow and an outline of no width",
      "box-shadow:0 0 0 0 #18181b;outline:0 solid #18181b",
      { height: 26, width: 34, x: 28, y: 77 },
    ],
  ])(
    "is %s",
    async (_, css, place) => {
      assert.deepStrictEqual(await drawnIn(css), place);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    "padding:0",
    "padding:0 20px",
    "background:#e4e4e7",
    "border:1px solid #e4e4e7",
    "box-shadow:0 1px 2px #18181b",
    "outline:1px solid #18181b",
    `mask-image:url(&quot;${SAIL}&quot;)`,
  ])(
    "is its element's box: %s",
    async (css) => {
      assert.deepStrictEqual(await drawnIn(css), {
        height: 30,
        width: 40,
        x: 24,
        y: 76,
      });
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("the box a record's styles draw", () => {
  /** What is recorded as drawn before what a box of 100 by 40 px holds, its styles saying `css`. */
  const drawnBefore = async (
    css: string,
    { around = "", inside = "", own = "" } = {}
  ) => {
    const records = await recordedWith(
      `<style>.b{position:relative;width:100px;height:40px;background:#a1a1aa;${own}}.b::before{content:"";position:absolute;background:#ffffff;${css}}</style><div style="background:#f4f4f5;${around}"><div data-ed-node="b" class="b">${inside}</div></div>`
    );
    // What drew it is told only of what is read as a layer too.
    return records
      .find((e) => e.id === "b")
      ?.unread?.map(({ by: _, ...place }) => place);
  };
  const INSIDE = { height: 38, width: 98, x: 25, y: 77 };
  const AROUND = { height: 42, width: 102, x: 23, y: 75 };
  const BEHIND = "inset:-1px;z-index:-1";

  it(
    "has its fill and its corners where it is about as large, over it or seen behind it",
    async () => {
      const looks = { corners: [5, 5, 5, 5], fill: "#ffffff" };
      assert.deepStrictEqual(await drawnBefore("inset:1px;border-radius:5px"), [
        { ...INSIDE, ...looks },
      ]);
      assert.deepStrictEqual(
        await drawnBefore(`${BEHIND};border-radius:5px`, {
          around: "isolation:isolate",
        }),
        [{ ...AROUND, ...looks }]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["behind the fill of its element", "inset:1px;z-index:-1", INSIDE],
    ["behind the fill of what is around it", BEHIND, AROUND],
    ["with a line of its own", "inset:1px;border:1px solid #18181b", INSIDE],
    ["seen through", "inset:1px;opacity:.5", INSIDE],
    ["cut out", "inset:1px;clip-path:inset(50%)", INSIDE],
    [
      "under a mask",
      "inset:1px;mask-image:linear-gradient(transparent,transparent)",
      INSIDE,
    ],
    ["drawn smaller", "inset:1px;transform:scale(.5)", INSIDE],
    ["turned", "inset:1px;rotate:30deg", INSIDE],
    [
      "in more than one colour",
      "inset:1px;background:linear-gradient(#fff,#000)",
      INSIDE,
    ],
    [
      "much smaller",
      "left:10px;top:10px;width:20px;height:20px",
      { height: 20, width: 20, x: 34, y: 86 },
    ],
  ])(
    "is only a place %s",
    async (_, css, place) => {
      assert.deepStrictEqual(await drawnBefore(css), [place]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "has its fill where what the element holds is over it, or is not seen",
    async () => {
      const own = "isolation:isolate";
      const under = "inset:1px;z-index:-1";
      const word = (css: string) => `<i style="${css}">Berth</i>`;
      const isRead = async (css: string, inside: string) => {
        const [at] = (await drawnBefore(css, { inside, own })) ?? [];
        return at?.fill === "#ffffff";
      };
      assert.isTrue(await isRead("inset:1px", word("display:none")));
      assert.isTrue(await isRead("inset:1px", word("position:relative")));
      assert.isTrue(await isRead(under, word("")));
      assert.isFalse(await isRead("inset:1px", word("")));
      assert.isFalse(await isRead(under, word("position:absolute;z-index:-2")));
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("the space before a text", () => {
  it(
    "is told once, by its words, where the build pads them in a box of their own or in the text",
    async () => {
      const row = (space: number, inside: string) =>
        `<div data-ed-node="group" style="box-sizing:border-box;width:200px;height:32px;padding:6px ${space}px">${inside}</div>`;
      const hint = (css = "") =>
        `<p data-ed-node="hint" style="margin:0;font:14px/20px sans-serif;${css}">Berth log</p>`;
      const wrapped = (space: number) =>
        `<div style="padding:0 ${space}px">${hint()}</div>`;
      const drawn = row(12, hint());
      const heldTo = async (inside: string) =>
        (await against(drawn, unnamed(row(4, inside)))).slice(1);
      assert.deepStrictEqual(await heldTo(wrapped(8)), []);
      assert.deepStrictEqual(await heldTo(hint("padding:0 8px")), []);
      const IS_CLOSER = ["1. *Group* (group): inset left 12 → 8"];
      assert.deepStrictEqual(await heldTo(wrapped(4)), IS_CLOSER);
      assert.deepStrictEqual(await heldTo(hint("padding:0 4px")), IS_CLOSER);
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)(
  "a border drawn as two filled boxes",
  () => {
    interface Look {
      readonly corner?: number;
      readonly fill?: string;
      readonly line?: string;
      readonly size?: number;
      readonly width?: number;
    }
    const AS_ICON = 'data-ed-node="icon"';
    const square = (size: number, css: string, inside = "", id = "") =>
      `<div ${id} style="box-sizing:border-box;flex:none;width:${size}px;height:${size}px;${css}">${inside}</div>`;
    /** How round the inside of a corner is, `width` px in from its edge. */
    const inward = (corner: number, width: number) =>
      corner === 999 ? corner : Math.max(0, corner - width);
    const CIRCLE = {
      corner: 999,
      fill: "#ffffff",
      line: "#a1a1aa",
      size: 16,
      width: 1,
    } satisfies Look;
    /** The circle as one box with a border, but for what the look says. */
    const lined = (
      look: Look = {},
      { css = "", id = "", inside = "" } = {}
    ) => {
      const { corner, fill, line, size, width } = { ...CIRCLE, ...look };
      return square(
        size,
        `border:${width}px solid ${line};border-radius:${corner}px;background:${fill};${css}`,
        inside,
        id
      );
    };
    /** The same look drawn as a box of the line's colour around one of the fill's. */
    const doubled = (
      look: Look = {},
      { css = "", id = "", inside = "" } = {}
    ) => {
      const { corner, fill, line, size, width } = { ...CIRCLE, ...look };
      return square(
        size,
        `padding:${width}px;border-radius:${corner}px;background:${line};${css}`,
        square(
          size - 2 * width,
          `border-radius:${inward(corner, width)}px;background:${fill}`,
          inside
        ),
        id
      );
    };
    /** One element that is the outer box or the inner one, its styles drawing the other. */
    const styled = (own: string, drawn: string) =>
      `<style>.rim{box-sizing:border-box;flex:none;position:relative;border-radius:999px;${own}}.rim::before{content:"";position:absolute;border-radius:999px;${drawn}}</style><div class="rim"></div>`;
    const DOT = `<i style="display:block;position:relative;left:4px;top:4px;width:6px;height:6px;border-radius:999px;background:#18181b"></i>`;
    const FOCUS = "box-shadow:0 0 0 2px #ffffff,0 0 0 4px #2563eb";
    const said = (drawn: string, built: string) =>
      partsOf(control(drawn), control(built));

    describe.each<[string, string, string]>([
      ["a circle", lined(), doubled()],
      [
        "a circle with a line of 2 px",
        lined({ line: "#2563eb", size: 24, width: 2 }),
        doubled({ line: "#2563eb", size: 24, width: 2 }),
      ],
      [
        "a square with round corners",
        lined({ corner: 4 }),
        doubled({ corner: 4 }),
      ],
      [
        "a dark circle with a mark in it",
        lined({ fill: "#fafafa", line: "#3f3f46" }, { inside: DOT }),
        doubled({ fill: "#fafafa", line: "#3f3f46" }, { inside: DOT }),
      ],
      [
        "a circle with its focus around it",
        lined({}, { css: FOCUS }),
        doubled({}, { css: FOCUS }),
      ],
    ])("is that border on a part of a component: %s", (_look, one, two) => {
      it.each([
        ["in the build", one, two],
        ["in the design", two, one],
        ["on both sides", two, two],
      ])(
        "%s",
        async (_, drawn, built) => {
          assert.deepStrictEqual(await said(drawn, built), []);
        },
        BROWSER_TIMEOUT
      );
    });

    it(
      "is that border under a dot that lies over its edge",
      async () => {
        const AVATAR: Look = { line: "#e4e4e7", size: 24 };
        const dotted = (circle: string) =>
          `<div style="position:relative;display:flex">${circle}<b style="position:absolute;right:-2px;bottom:-2px;width:8px;height:8px;border-radius:999px;background:#22c55e"></b></div>`;
        const [one, two] = [lined(AVATAR), doubled(AVATAR)].map(dotted) as [
          string,
          string,
        ];
        assert.deepStrictEqual(await said(one, two), []);
        assert.deepStrictEqual(await said(two, one), []);
        const parts = [
          square(22, "border-radius:999px;background:#ffffff"),
          '<b style="position:absolute;right:-2px;bottom:-2px;width:8px;height:8px;border-radius:999px;background:#22c55e"></b>',
        ];
        const dottedAs = (inside: readonly string[]) =>
          square(
            24,
            "position:relative;padding:1px;border-radius:999px;background:#e4e4e7",
            inside.join("")
          );
        const DOTTED = dottedAs(parts);
        assert.deepStrictEqual(await said(one, DOTTED), []);
        assert.deepStrictEqual(await said(DOTTED, one), []);
        const DOT_FIRST = dottedAs(parts.toReversed());
        assert.deepStrictEqual(await said(one, DOT_FIRST), []);
        assert.deepStrictEqual(await said(DOT_FIRST, one), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is no border where a side of it has no line",
      async () => {
        const look = { corner: 0 };
        const twoSides = square(
          16,
          "padding:0 0 1px 1px;background:#a1a1aa",
          square(15, "background:#ffffff")
        );
        assert.deepStrictEqual(await said(lined(look), doubled(look)), []);
        assert.notDeepEqual(await said(lined(look), twoSides), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is that border in a colour seen through where the same is under both",
      async () => {
        const look = { line: "#00000080" };
        const on = (page: string, drawn: string) =>
          square(24, `padding:4px;background:${page}`, drawn);
        const heldTo = (page: string) =>
          said(on(page, lined(look)), on(page, doubled(look)));
        assert.deepStrictEqual(await heldTo("#ffffff"), []);
        assert.notDeepEqual(await heldTo("#2563eb"), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of where the build has no line, in a colour seen through too",
      async () => {
        const own = "width:20px;height:20px;background:#f4f4f5";
        const alone = (inside: string) =>
          square(24, "isolation:isolate;padding:2px", inside);
        const drawn = (line: string) =>
          alone(styled(own, `inset:-2px;z-index:-1;background:${line}`));
        const plain = alone(`<div style="border-radius:999px;${own}"></div>`);
        const IS_LOST = "1. *Control* (control): a box in it, 20×20 at 2, 2:";
        assert.deepStrictEqual(await said(drawn("#777777"), plain), [
          `${IS_LOST} border 2 #777777 → none`,
        ]);
        assert.deepStrictEqual(await said(drawn("#777777e6"), plain), [
          `${IS_LOST} border 2 #777777e6 → none`,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      [
        "with the inner box laid over it",
        square(
          16,
          "position:relative;border-radius:999px;background:#a1a1aa",
          '<b style="position:absolute;inset:1px;border-radius:999px;background:#ffffff"></b>'
        ),
      ],
      [
        "with a box between them that draws nothing",
        square(
          16,
          "padding:1px;border-radius:999px;background:#a1a1aa",
          square(14, "", square(14, "border-radius:999px;background:#ffffff"))
        ),
      ],
      [
        "with the inner box beside it",
        square(
          16,
          "position:relative",
          ["inset:0;background:#a1a1aa", "inset:1px;background:#ffffff"]
            .map(
              (css) =>
                `<b style="position:absolute;border-radius:999px;${css}"></b>`
            )
            .join("")
        ),
      ],
      [
        "with the inner box drawn by its styles",
        styled(
          "width:16px;height:16px;background:#a1a1aa",
          "inset:1px;background:#ffffff"
        ),
      ],
      [
        "with the outer box drawn by its styles",
        styled(
          "width:14px;height:14px;margin:1px;background:#ffffff",
          "inset:-1px;z-index:-1;background:#a1a1aa"
        ),
      ],
    ])(
      "is that border however the build lays them: %s",
      async (_, built) => {
        assert.deepStrictEqual(await said(lined(), built), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of where the build's styles draw it in other colours",
      async () => {
        const drawn = control(lined({}, { id: AS_ICON }));
        const heldTo = async (own: string, inside: string) => {
          const built = styled(
            `width:16px;height:16px;background:${own}`,
            `inset:1px;background:${inside}`
          );
          return (await against(drawn, control(built), PARTS)).slice(1);
        };
        assert.deepStrictEqual(await heldTo("#a1a1aa", "#ffffff"), []);
        assert.deepStrictEqual(await heldTo("#dc2626", "#ffffff"), [
          "1. *Icon* (icon): border 1 #a1a1aa → 1 #dc2626",
        ]);
        assert.deepStrictEqual(await heldTo("#a1a1aa", "#fef9c3"), [
          "1. *Icon* (icon): fill #ffffff → #fef9c3",
        ]);
      },
      BROWSER_TIMEOUT
    );

    describe.each<[string, (line: string, inside: string) => string]>([
      [
        "the inner box",
        (line, inside) =>
          styled(
            `width:16px;height:16px;background:${line}`,
            `inset:1px;background:${inside}`
          ),
      ],
      [
        "the outer box",
        (line, inside) =>
          styled(
            `width:14px;height:14px;margin:1px;background:${inside}`,
            `inset:-1px;z-index:-1;background:${line}`
          ),
      ],
    ])(
      "is one line where the design draws two boxes and the build's styles draw %s",
      (_drawn, built) => {
        const inner = `<div data-ed-node="group" style="width:14px;height:14px;border-radius:999px;background:#ffffff"></div>`;
        const asLayers = square(
          16,
          "padding:1px;border-radius:999px;background:#a1a1aa",
          inner,
          AS_ICON
        );

        it.each<[string, string, string, string[]]>([
          ["the same", "#a1a1aa", "#ffffff", []],
          [
            "a line of another colour",
            "#dc2626",
            "#ffffff",
            ["border 1 #a1a1aa → 1 #dc2626"],
          ],
          ["another inside", "#a1a1aa", "#fef9c3", ["fill #ffffff → #fef9c3"]],
        ])(
          "%s",
          async (_look, line, inside, told) => {
            const build = built(line, inside);
            assert.deepStrictEqual(
              await said(doubled(), build),
              told.map(
                (what) =>
                  `1. *Control* (control): a box in it, 16×16 at 0, 4: ${what}`
              )
            );
            assert.deepStrictEqual(
              (await against(control(asLayers), control(build), PARTS)).slice(
                1
              ),
              told.map((what) => `1. *Icon* (icon): ${what}`)
            );
          },
          BROWSER_TIMEOUT
        );
      }
    );

    it.each<[string, Look, Look, string]>([
      [
        "a line of another colour",
        {},
        { line: "#dc2626" },
        "1. *Control* (control): a box in it, 16×16 at 0, 4: border 1 #a1a1aa → 1 #dc2626",
      ],
      [
        "a wider line",
        {},
        { width: 2 },
        "1. *Control* (control): a box in it, 16×16 at 0, 4: border 1 #a1a1aa → 2 #a1a1aa",
      ],
      [
        "another inside",
        {},
        { fill: "#fef9c3" },
        "1. *Control* (control): a box in it, 16×16 at 0, 4: fill #ffffff → #fef9c3",
      ],
      [
        "corners that are not as round",
        { corner: 8, size: 24 },
        { corner: 4, size: 24 },
        "1. *Control* (control): a box in it, 24×24 at 0, 0: radius 8 → 4",
      ],
    ])(
      "is told of once where it differs, whichever side draws two: %s",
      async (_, design, build, line) => {
        assert.deepStrictEqual(await said(lined(design), doubled(build)), [
          line,
        ]);
        assert.deepStrictEqual(await said(doubled(design), lined(build)), [
          line,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of where the build has no line",
      async () => {
        const plain = square(16, "border-radius:999px;background:#ffffff");
        assert.deepStrictEqual(await said(doubled(), plain), [
          "1. *Control* (control): a box in it, 16×16 at 0, 4: border 1 #a1a1aa → none",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of on the layer that has it",
      async () => {
        const one = control(lined({}, { id: AS_ICON }));
        const two = (look: Look = {}) =>
          control(doubled(look, { id: AS_ICON }));
        assert.deepStrictEqual(await partsOf(one, two()), []);
        assert.deepStrictEqual(await partsOf(two(), one), []);
        assert.deepStrictEqual(await partsOf(one, two({ line: "#dc2626" })), [
          "1. *Icon* (icon): border 1 #a1a1aa → 1 #dc2626",
        ]);
        assert.deepStrictEqual(await partsOf(two({ line: "#dc2626" }), one), [
          "1. *Icon* (icon): border 1 #dc2626 → 1 #a1a1aa",
        ]);
      },
      BROWSER_TIMEOUT
    );

    describe("around words", () => {
      interface Sheet {
        readonly fill?: string;
        readonly line?: string;
        readonly width?: number;
      }
      const WHITE_SHEET = { fill: "#ffffff", line: "#e4e4e7", width: 1 };
      const WORDS =
        '<p data-ed-node="hint" style="margin:0;font:14px/20px sans-serif">Berth log</p>';
      const sheet = (css: string, inside: string) =>
        `<section data-ed-node="box" style="box-sizing:border-box;width:240px;border-radius:8px;${css}">${inside}</section>`;
      /** What holds the words, `width` px inside the sheet. */
      const panel = (width: number, css: string, id = "") =>
        `<div ${id} style="border-radius:${8 - width}px;padding:${12 - width}px;${css}">${WORDS}</div>`;
      const AS_PANEL = 'data-ed-node="group"';
      const bordered = (look: Sheet = {}) => {
        const { fill, line, width } = { ...WHITE_SHEET, ...look };
        return sheet(
          `border:${width}px solid ${line};background:${fill};padding:${12 - width}px`,
          WORDS
        );
      };
      const nested = (look: Sheet = {}, id = "") => {
        const { fill, line, width } = { ...WHITE_SHEET, ...look };
        return sheet(
          `padding:${width}px;background:${line}`,
          panel(width, `background:${fill}`, id)
        );
      };
      const nestedLayer = (look: Sheet = {}) => nested(look, AS_PANEL);
      /** A box with a border, and in it a layer in the box's own fill. */
      const holding = (look: Sheet = {}) => {
        const { fill, line, width } = { ...WHITE_SHEET, ...look };
        return sheet(
          `border:${width}px solid ${line};background:${fill}`,
          panel(width, `background:${fill}`, AS_PANEL)
        );
      };
      /** A box that is only a border, and in it a layer that fills it. */
      const hollow = (look: Sheet = {}) => {
        const { fill, line, width } = { ...WHITE_SHEET, ...look };
        return sheet(
          `border:${width}px solid ${line}`,
          panel(width, `background:${fill}`, AS_PANEL)
        );
      };
      type Drawn = (look?: Sheet) => string;
      const heldTo = async (drawn: string, built: string) =>
        (await against(drawn, unnamed(built))).slice(1);

      it.each<[string, Drawn, Drawn, string]>([
        ["in the build", bordered, nested, "*Box* (box)"],
        ["in the design", nested, bordered, "*Box* (box)"],
        [
          "in the design, the inner one a layer",
          nestedLayer,
          bordered,
          "*Box* (box)",
        ],
        [
          "in the build, for a box that holds one of its own fill",
          holding,
          nestedLayer,
          "*Group* (group)",
        ],
        [
          "in the design, for a box that holds one of its own fill",
          nestedLayer,
          holding,
          "*Group* (group)",
        ],
        [
          "in the build, for a border around the box in it",
          hollow,
          nestedLayer,
          "*Group* (group)",
        ],
        [
          "in the design, for a border around the box in it",
          nestedLayer,
          hollow,
          "*Group* (group)",
        ],
      ])(
        "is that border: %s",
        async (_, drawn, built, filledLayer) => {
          assert.deepStrictEqual(await heldTo(drawn(), built()), []);
          assert.deepStrictEqual(
            await heldTo(drawn(), built({ line: "#dc2626" })),
            ["1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626"]
          );
          assert.deepStrictEqual(
            await heldTo(drawn(), built({ fill: "#fef9c3" })),
            [`1. ${filledLayer}: fill #ffffff → #fef9c3`]
          );
          // A line wider than the boxes are off each other's place by.
          const WIDE = { width: 3 };
          assert.deepStrictEqual(await heldTo(drawn(WIDE), built(WIDE)), []);
          assert.deepStrictEqual(
            await heldTo(drawn(WIDE), built({ line: "#dc2626", width: 3 })),
            ["1. *Box* (box): border 3 #e4e4e7 → 3 #dc2626"]
          );
        },
        BROWSER_TIMEOUT
      );

      it.each<[string, Drawn]>([
        ["a border", bordered],
        ["two boxes", nested],
        ["two boxes, the inner one a layer", nestedLayer],
      ])(
        "is told of where the build has no line and is lower without it: %s",
        async (_, drawn) => {
          const plain = (width: number) =>
            sheet(`background:#ffffff;padding:${12 - width}px`, WORDS);
          assert.deepStrictEqual(await heldTo(drawn(), plain(1)), [
            "1. *Box* (box): border 1 #e4e4e7 → none",
            "2. *Box* (box): size 240×44 → 240×42",
          ]);
          const wider = await heldTo(drawn({ width: 2 }), plain(2));
          assert.deepStrictEqual(wider.slice(0, 2), [
            "1. *Box* (box): border 2 #e4e4e7 → none",
            "2. *Box* (box): size 240×44 → 240×40",
          ]);
        },
        BROWSER_TIMEOUT
      );

      it.each([
        [
          "its styles draw over them",
          `<style>.rim{position:relative}.rim::before{content:"";position:absolute;inset:1px;border-radius:7px;background:#ffffff}</style>${nested().replace("<section", '<section class="rim"').replace("background:#ffffff", "")}`,
        ],
        [
          "is laid over them",
          sheet(
            "position:relative;padding:12px;background:#e4e4e7",
            `${WORDS}<div style="position:absolute;inset:1px;border-radius:7px;background:#ffffff"></div>`
          ),
        ],
      ])(
        "is no border where the inner box hides them: one %s",
        async (_, built) => {
          assert.deepStrictEqual(await heldTo(bordered(), built), [
            "1. *Box* (box): fill #ffffff → #e4e4e7",
            "2. *Box* (box): border 1 #e4e4e7 → none",
          ]);
        },
        BROWSER_TIMEOUT
      );

      it(
        "is that border where its styles draw the inner box under them",
        async () => {
          const under = (css: string, words: string) =>
            `<style>.rim{position:relative;${css}}.rim::before{content:"";position:absolute;inset:1px;border-radius:7px;background:#ffffff}</style>${sheet("padding:12px;background:#e4e4e7", words).replace("<section", '<section class="rim"')}`;
          const RAISED = WORDS.replace(
            "margin:0",
            "margin:0;position:relative"
          );
          assert.deepStrictEqual(
            await heldTo(bordered(), under("", RAISED)),
            []
          );
          assert.deepStrictEqual(
            await heldTo(
              bordered(),
              under("isolation:isolate", WORDS).replace(
                'content:""',
                'content:"";z-index:-1'
              )
            ),
            []
          );
        },
        BROWSER_TIMEOUT
      );

      it.each([
        ["that fills it", 0, ""],
        ["with room around it", 3, "a box in it, 120×34 at 3, 3: "],
      ])(
        "is that border in a part of a component %s",
        async (_, room, place) => {
          const part = (css: string, inside: string) =>
            `<div data-ed-node="box" style="box-sizing:border-box;width:126px;height:40px;padding:${room}px"><div style="box-sizing:border-box;width:100%;height:100%;border-radius:8px;${css}">${inside}</div></div>`;
          const MIDDLE =
            "display:flex;align-items:center;justify-content:center";
          const one = (line = "#2563eb") =>
            part(
              `border:2px solid ${line};background:#ffffff;${MIDDLE}`,
              WORDS
            );
          const two = (line = "#2563eb") =>
            part(
              `padding:2px;background:${line}`,
              `<div style="height:100%;border-radius:6px;background:#ffffff;${MIDDLE}">${WORDS}</div>`
            );
          const RED = "#dc2626";
          assert.deepStrictEqual(await partsOf(one(), two()), []);
          assert.deepStrictEqual(await partsOf(two(), one()), []);
          const IS_RED = [
            `1. *Box* (box): ${place}border 2 #2563eb → 2 #dc2626`,
          ];
          assert.deepStrictEqual(await partsOf(one(), two(RED)), IS_RED);
          assert.deepStrictEqual(await partsOf(two(), one(RED)), IS_RED);
        },
        BROWSER_TIMEOUT
      );
    });

    describe("around a field", () => {
      /** A field that fills the box of the line's colour around it. */
      const framed = (width = 1, line = "#e4e4e7", id = "") =>
        `<div ${id} style="box-sizing:border-box;width:240px;height:36px;padding:${width}px;border-radius:6px;background:${line}">${emptyField(`box-sizing:border-box;width:100%;height:100%;border:0;border-radius:${6 - width}px;padding:0 ${12 - width}px;background:#ffffff`, id && FIELD)}</div>`;
      const heldTo = async (drawn: string, built: string) =>
        (await against(drawn, unnamed(built))).slice(1);

      it.each([
        ["a field in its box", BOXED, "*Box* (box)"],
        ["a field that is its own box", padded("", FIELD), "*Field* (field)"],
      ])(
        "is the border of %s",
        async (_, drawn, layer) => {
          assert.deepStrictEqual(await heldTo(drawn, framed()), []);
          assert.deepStrictEqual(await heldTo(drawn, framed(2)), [
            `1. ${layer}: border 1 #e4e4e7 → 2 #e4e4e7`,
          ]);
          assert.deepStrictEqual(await heldTo(drawn, framed(1, "#dc2626")), [
            `1. ${layer}: border 1 #e4e4e7 → 1 #dc2626`,
          ]);
        },
        BROWSER_TIMEOUT
      );

      it(
        "is the border of a box that pads its field, whichever side draws two",
        async () => {
          const EMPTY = emptyField(
            "width:100%;height:20px;border:0;padding:0;background:none"
          );
          const AS_BOX = 'data-ed-node="box"';
          const PADS =
            "box-sizing:border-box;display:flex;align-items:center;padding:0 12px";
          const one = (line = "#e4e4e7") =>
            `<div ${AS_BOX} style="${PADS};width:240px;height:40px;border:1px solid ${line};border-radius:8px;background:#ffffff">${EMPTY}</div>`;
          const two = (line = "#e4e4e7") =>
            `<div ${AS_BOX} style="box-sizing:border-box;width:240px;height:40px;padding:1px;border-radius:8px;background:${line}"><div style="${PADS};height:100%;border-radius:7px;background:#ffffff">${EMPTY}</div></div>`;
          const RED = "#dc2626";
          assert.deepStrictEqual(await heldTo(one(), two()), []);
          assert.deepStrictEqual(await heldTo(two(), one()), []);
          const IS_RED = ["1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626"];
          assert.deepStrictEqual(await heldTo(one(), two(RED)), IS_RED);
          assert.deepStrictEqual(await heldTo(two(), one(RED)), IS_RED);
        },
        BROWSER_TIMEOUT
      );

      it(
        "is the border of the build's field in the design",
        async () => {
          const WHITE = "background:#ffffff";
          const drawn = framed(1, "#e4e4e7", 'data-ed-node="box"');
          assert.deepStrictEqual(await heldTo(drawn, padded(WHITE)), []);
          assert.deepStrictEqual(
            await heldTo(drawn, padded(`${WHITE};border-color:#dc2626`)),
            ["1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626"]
          );
        },
        BROWSER_TIMEOUT
      );
    });

    describe("is no border", () => {
      const filled = (inside: string, id = "") =>
        square(
          24,
          "position:relative;border-radius:999px;background:#2563eb",
          inside,
          id
        );
      const inner = (css: string) =>
        `<b style="position:absolute;border-radius:999px;background:#ffffff;${css}"></b>`;
      const MARK = `<i style="position:absolute;left:1px;top:8px;width:2px;height:8px;background:#ffffff"></i>`;
      const DOTTED = filled(inner("inset:8px"));
      const THUMB = filled(inner("left:4px;top:4px;width:16px;height:16px"));

      it.each([
        [
          "a dot",
          DOTTED,
          filled(inner("inset:8px;background:#dc2626")),
          "1. *Control* (control): a box in it, 8×8 at 8, 8: fill #ffffff → #dc2626",
        ],
        [
          "a dot the build leaves out",
          DOTTED,
          filled(""),
          "1. *Control* (control): a box in it, 8×8 at 8, 8, is missing",
        ],
        [
          "a thumb the build leaves out",
          THUMB,
          filled(""),
          "1. *Control* (control): a box in it, 16×16 at 4, 4, is missing",
        ],
        [
          "the part of a bar that is filled",
          square(
            12,
            "width:200px;padding:2px;border-radius:999px;background:#e4e4e7",
            square(8, "width:80px;border-radius:999px;background:#2563eb")
          ),
          square(
            12,
            "width:200px;border:2px solid #e4e4e7;border-radius:999px;background:#2563eb"
          ),
          "1. *Control* (control): a box in it, 200×12 at 0, 6: fill #e4e4e7 → #2563eb",
          "2. *Control* (control): a box in it, 200×12 at 0, 6: border none → 2 #e4e4e7",
        ],
        [
          "a box with a mark beside the one in it",
          square(
            24,
            "position:relative;padding:4px;background:#2563eb",
            square(16, "background:#ffffff") + MARK
          ),
          lined(
            { corner: 0, line: "#2563eb", size: 24, width: 4 },
            { css: "position:relative", inside: MARK.replace("1px", "-3px") }
          ),
          "1. *Control* (control): a box in it, 24×24 at 0, 0: fill #2563eb → #ffffff",
        ],
        [
          "an inside the outer box is seen through",
          doubled({ fill: "#ffffff80", line: "#2563eb", size: 24, width: 2 }),
          lined({ fill: "#ffffff80", line: "#2563eb", size: 24, width: 2 }),
          "1. *Control* (control): a box in it, 24×24 at 0, 0: fill #2563eb → #ffffff80",
        ],
      ])(
        "%s",
        async (_, drawn, built, ...lines) => {
          assert.deepStrictEqual(await said(drawn, built), lines);
        },
        BROWSER_TIMEOUT
      );
    });
  }
);

describe.skipIf(CHROME === undefined)(
  "a lattice, the grid of cells that one line parts,",
  () => {
    interface Grid {
      /** How many cells a row has. */
      readonly across?: number;
      /** What each cell has of its own. */
      readonly cell?: (i: number) => string;
      readonly columns?: string;
      readonly count?: number;
      readonly css?: string;
      /** What is in each cell after its text. */
      readonly inside?: (i: number) => string;
      readonly line?: string;
      /** The text of each cell. */
      readonly names?: readonly string[];
      readonly wide?: number;
      readonly width?: number;
    }
    const NAMES = ["Berths", "Cranes", "Pilots", "Tides", "Buoys", "Locks"];
    const SQUARE = {
      across: 2,
      columns: "1fr 1fr",
      count: 4,
      css: "",
      line: "#d4d4d8",
      wide: 400,
      width: 1,
    } satisfies Grid;
    const LAYERS: DesignLayers = {
      ...Object.fromEntries(
        NAMES.map((_, i) => [`c${i}`, { name: `C${i}`, type: "column" }])
      ),
      grid: { name: "Grid", type: "grid" },
    };
    /** The cells of a grid, which `drawn` says the lines of. */
    const cellsOf = (
      {
        cell = () => "",
        count = SQUARE.count,
        inside = () => "",
        names = NAMES,
      }: Grid,
      drawn: (i: number) => string = () => ""
    ) =>
      names
        .slice(0, count)
        .map(
          (name, i) =>
            `<div data-ed-node="c${i}" style="box-sizing:border-box;padding:12px;background:#ffffff;font:14px/20px sans-serif;${drawn(i)};${cell(i)}"><p style="margin:0">${name}</p>${inside(i)}</div>`
        );
    const gridOf = (
      { columns = SQUARE.columns, css = "", wide = SQUARE.wide }: Grid,
      drawn: string,
      inside: readonly string[]
    ) =>
      `<div data-ed-node="grid" style="box-sizing:border-box;display:grid;grid-template-columns:${columns};width:${wide}px;${drawn};${css}">${inside.join("")}</div>`;
    /** A grid whose cells have a border each, one laid over the next. */
    const over = (grid: Grid = {}) => {
      const { line, width } = { ...SQUARE, ...grid };
      return gridOf(
        grid,
        `padding:0 ${width}px ${width}px 0`,
        cellsOf(
          grid,
          () =>
            `border:${width}px solid ${line};margin:0 -${width}px -${width}px 0`
        )
      );
    };
    /** The same as a box of the line's colour, which is seen between its cells and around them. */
    const filled = (grid: Grid = {}, more: readonly string[] = []) => {
      const { line, width } = { ...SQUARE, ...grid };
      return gridOf(
        grid,
        `gap:${width}px;padding:${width}px;background:${line}`,
        [...cellsOf(grid), ...more]
      );
    };
    /** The same in a box with a border, each cell with the line on its right and under it. */
    const sided = (grid: Grid = {}, css?: string) => {
      const { across, count, line, width } = { ...SQUARE, ...grid };
      return gridOf(
        grid,
        css ?? `border:${width}px solid ${line}`,
        cellsOf(
          grid,
          (i) =>
            `border:0 solid ${line};border-right-width:${(i + 1) % across ? width : 0}px;border-bottom-width:${i < count - across ? width : 0}px`
        )
      );
    };
    const said = async (drawn: string, built: string) =>
      (await against(drawn, unnamed(built), LAYERS)).slice(1);
    /** A ring on the second cell, as the day that is chosen has. */
    const ringed = (shadow: string) => (i: number) =>
      i === 1 ? `position:relative;box-shadow:${shadow}` : "";
    const DIV_END = "</div>";
    /** A grid with `more` on it, after its cells. */
    const withMore = (grid: string, more: string) =>
      `${grid.slice(0, -DIV_END.length)}${more}${DIV_END}`;
    /** What the check says of each as a build of the other. */
    const bothWays = async (one: string, two: string) => [
      ...(await said(one, two)),
      ...(await said(two, one)),
    ];

    /** What the check says of each of `grids` as a build of each other, by their places. */
    const amongAll = async (grids: readonly string[]) => {
      const drawn = await Promise.all(grids.map(recordedWith));
      const built = await Promise.all(
        grids.map((grid) => recordedWith(unnamed(grid)))
      );
      return drawn.flatMap((design, d) =>
        built.flatMap((build, b) =>
          reported(design, build, LAYERS)
            .slice(1)
            .map((line) => `${d} ← ${b}: ${line}`)
        )
      );
    };

    it.each<[string, Grid]>([
      ["a grid", {}],
      ["a grid with a line of 2 px", { width: 2 }],
      ["a row", { columns: "repeat(4, 1fr)" }],
      ["a column", { columns: "1fr" }],
      ["a grid as wide as a phone", { columns: "1fr", wide: 342 }],
      ["cells of other widths", { columns: "2fr 1fr" }],
      [
        "a cell that spans two columns",
        { cell: (i) => (i ? "" : "grid-column:span 2"), count: 5 },
      ],
      ["cells that fall on fractions", { columns: "repeat(3, 1fr)", count: 6 }],
      ["cells of a set height", { cell: () => "height:80px" }],
      [
        "square cells of a set size",
        {
          cell: () => "height:80px;width:80px",
          columns: "repeat(2, max-content)",
          css: "width:max-content",
        },
      ],
      ["dark cells", { cell: () => "background:#18181b", line: "#3f3f46" }],
      [
        "a cell of another fill",
        { cell: (i) => (i === 1 ? "background:#eff6ff" : "") },
      ],
      ["a cell with a ring in it", { cell: ringed("inset 0 0 0 2px #2563eb") }],
      ["a cell with a ring around it", { cell: ringed("0 0 0 2px #2563eb") }],
    ])(
      "is those cells with borders that share their lines: %s",
      async (_, grid) => {
        assert.deepStrictEqual(await bothWays(over(grid), filled(grid)), []);
      },
      BROWSER_TIMEOUT
    );

    const ROUND = "border-radius:12px;overflow:hidden";
    const BETWEEN = "gap:1px;background:#d4d4d8";
    const AROUND = "border:1px solid #d4d4d8";
    const DIVIDED = { columns: "1fr", count: 4 } satisfies Grid;
    it.each<[string, string, string]>([
      ["with the line on two sides of a cell", sided(), filled()],
      [
        "with a border around, not a padding",
        over(),
        gridOf({}, `${BETWEEN};${AROUND}`, cellsOf({})),
      ],
      [
        "with round corners that the box cuts",
        sided({ css: ROUND }),
        filled({ css: ROUND }),
      ],
      [
        "with round corners that a box around it cuts",
        sided({ css: ROUND }),
        `<div style="box-sizing:border-box;width:400px;${AROUND};${ROUND}">${gridOf({ wide: 398 }, BETWEEN, cellsOf({}))}</div>`,
      ],
      [
        "with lines between the cells only",
        sided({}, ""),
        gridOf({}, BETWEEN, cellsOf({})),
      ],
      [
        "with a list's rows parted by a line",
        gridOf(
          DIVIDED,
          "background:#ffffff",
          cellsOf(DIVIDED, (i) => (i ? "border-top:1px solid #d4d4d8" : ""))
        ),
        gridOf(DIVIDED, BETWEEN, cellsOf(DIVIDED)),
      ],
      [
        "with cells that have no fill on a white box",
        sided({ cell: () => "background:none", css: "background:#ffffff" }),
        filled(),
      ],
      [
        "with an empty cell where the last row has fewer",
        over({ count: 5, css: "grid-template-columns:repeat(3, 1fr)" }),
        filled({ count: 5, css: "grid-template-columns:repeat(3, 1fr)" }, [
          '<div style="background:#ffffff"></div>',
        ]),
      ],
      [
        "with a box around each row",
        gridOf(
          { columns: "1fr" },
          "padding:0 1px 1px 0",
          [0, 2].map(
            (at) =>
              `<div style="display:flex">${cellsOf(
                {},
                () => `flex:1;${AROUND};margin:0 -1px -1px 0`
              )
                .slice(at, at + 2)
                .join("")}</div>`
          )
        ),
        gridOf(
          { columns: "1fr" },
          `${BETWEEN};padding:1px`,
          [0, 2].map(
            (at) =>
              `<div style="display:flex;gap:1px">${cellsOf({}, () => "flex:1")
                .slice(at, at + 2)
                .join("")}</div>`
          )
        ),
      ],
    ])(
      "is those cells however either is drawn: %s",
      async (_, one, two) => {
        assert.deepStrictEqual(await bothWays(one, two), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is those cells under what is laid over some of them",
      async () => {
        const bar = (grid: string) =>
          withMore(
            grid,
            '<div style="position:absolute;left:150px;top:6px;width:120px;height:8px;background:#2563eb"></div>'
          );
        const on = { css: "position:relative" };
        assert.deepStrictEqual(
          await bothWays(bar(over(on)), bar(filled(on))),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the room in its cells held to the design's without the line",
      async () => {
        const ends = (html: string) =>
          html.replaceAll(
            /<p style="margin:0">(\w+)<\/p>/gu,
            '$&<p style="margin:0">$1 log</p>'
          );
        const high = (css: string): Grid => ({
          cell: () =>
            `height:80px;display:flex;flex-direction:column;justify-content:space-between;${css}`,
        });
        const [bordered, box] = [ends(over(high(""))), ends(filled(high("")))];
        assert.deepStrictEqual(await bothWays(bordered, box), []);
        assert.deepStrictEqual(
          await said(bordered, ends(filled(high("padding-top:15px")))),
          [0, 1, 2, 3].map(
            (i) => `${i + 1}. *C${i}* (c${i}): inset top 13 → 16`
          )
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has words that moved in a cell told of where neither it nor its grid is a layer",
      async () => {
        const slotted = (grid: string) =>
          `<div data-ed-node="page" style="padding:14px;width:440px">${unnamed(
            grid
          ).replaceAll(
            /<p style="margin:0">(\w)/gu,
            '<p data-ed-node="$1" style="margin:0">$1'
          )}</div>`;
        const layers: DesignLayers = {
          ...Object.fromEntries(
            NAMES.map(([at = ""]) => [at, { name: at, type: "text" }])
          ),
          page: { name: "Page", type: "column" },
        };
        const toldOf = async (drawn: string, built: string) =>
          (
            await against(slotted(drawn), unnamed(slotted(built)), layers)
          ).slice(1);
        const moved: Grid = {
          cell: (i) => (i === 1 ? "padding-left:24px" : ""),
        };
        const line = ["1. *Page* (page): inset left 227 → 239"];
        assert.deepStrictEqual(await toldOf(over(), filled()), []);
        assert.deepStrictEqual(await toldOf(over(), filled(moved)), line);
        assert.deepStrictEqual(await toldOf(filled(), over(moved)), line);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a ring told of that a cell on its box has and the other side's has not",
      async () => {
        const chosen = filled({ cell: ringed("inset 0 0 0 2px #2563eb") });
        assert.deepStrictEqual(await said(chosen, over()), [
          "1. *C1* (c1): border 2 #2563eb → none",
        ]);
        assert.deepStrictEqual(await said(over(), chosen), [
          "1. *C1* (c1): border none → 2 #2563eb",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is the same grid where the line around is its padding on one side and a border on the other",
      async () => {
        const lined = (line: string) =>
          gridOf(
            {},
            `gap:1px;background:${line};border:1px solid ${line}`,
            cellsOf({})
          );
        assert.deepStrictEqual(await bothWays(filled(), lined("#d4d4d8")), []);
        assert.deepStrictEqual(await said(filled(), lined("#ef4444")), [
          "1. *Grid* (grid): border 1 #d4d4d8 → 1 #ef4444",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its line told of once, for the grid, in another colour",
      async () => {
        const IS_RED = ["1. *Grid* (grid): border 1 #d4d4d8 → 1 #ef4444"];
        const red = { line: "#ef4444" };
        assert.deepStrictEqual(await said(over(), filled(red)), IS_RED);
        assert.deepStrictEqual(await said(filled(), over(red)), IS_RED);
        assert.deepStrictEqual(await said(filled(), sided(red)), IS_RED);
        const thirds = { columns: "repeat(3, 1fr)", count: 6, wide: 401 };
        assert.deepStrictEqual(
          await said(over(thirds), filled({ ...thirds, ...red })),
          IS_RED
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its line told of once, for the grid, at another width",
      async () => {
        const IS_WIDER = ["1. *Grid* (grid): border 1 #d4d4d8 → 2 #d4d4d8"];
        assert.deepStrictEqual(
          await said(over(), filled({ width: 2 })),
          IS_WIDER
        );
        assert.deepStrictEqual(
          await said(filled(), over({ width: 2 })),
          IS_WIDER
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its line told of once where the build has none",
      async () => {
        const none = gridOf({}, "", cellsOf({}));
        assert.deepStrictEqual(await said(over(), none), [
          "1. *C0* (c0) and 3 more like it (c1, c2, c3): border 1 #d4d4d8 → none",
        ]);
        assert.deepStrictEqual(await said(filled(), none), [
          "1. *Grid* (grid): fill #d4d4d8 → none",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its line told of once where the build has it between the cells only",
      async () => {
        assert.deepStrictEqual(
          await said(over(), gridOf({}, BETWEEN, cellsOf({}))),
          ["1. *Grid* (grid): border 1 #d4d4d8 → none"]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["a filled box", over, filled, "201×80 → 201×98"],
      ["cells with borders", filled, over, "199×80 → 199×94"],
    ] as const)(
      "has its cells told of where they are higher than the line makes them, built as %s",
      async (_, design, build, size) => {
        const high = (px: number): Grid => ({ cell: () => `height:${px}px` });
        const sized: DesignLayers = Object.fromEntries(
          Object.entries(LAYERS).map(([id, layer]) => [
            id,
            id === "grid" ? layer : { ...layer, height: 80 },
          ])
        );
        const saidOf = async (px: number) =>
          (
            await against(design(high(80)), unnamed(build(high(px))), sized)
          ).slice(1);
        assert.deepStrictEqual(await saidOf(80), []);
        assert.deepStrictEqual(
          await saidOf(96),
          [0, 1, 2, 3].map((i) => `${i + 1}. *C${i}* (c${i}): size ${size}`)
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the one cell of another fill told of",
      async () => {
        const amber: Grid = {
          cell: (i) => (i === 2 ? "background:#fef3c7" : ""),
        };
        const IS_AMBER = ["1. *C2* (c2): fill #ffffff → #fef3c7"];
        assert.deepStrictEqual(await said(over(), filled(amber)), IS_AMBER);
        assert.deepStrictEqual(await said(filled(), over(amber)), IS_AMBER);
      },
      BROWSER_TIMEOUT
    );

    it.each<[string, string, string, readonly string[]]>([
      ["round in the build", "0", "12px", ["1. *C0* (c0): radius 0 → 12"]],
      ["square in the build", "12px", "0", ["1. *C0* (c0): radius 12 → 0"]],
      [
        "less round in the build",
        "16px",
        "4px",
        ["1. *C0* (c0): radius 16 → 4"],
      ],
      ["alike", "12px", "12px", []],
    ])(
      "has a cell at its corner told of by how round that is: %s",
      async (_, design, build, lines) => {
        const round = (css: string): Grid => ({
          cell: (i) => (i ? "" : `border-top-left-radius:${css}`),
        });
        const [drawn, built] = [round(design), round(build)];
        assert.deepStrictEqual(await said(filled(drawn), sided(built)), lines);
        assert.deepStrictEqual(await said(sided(drawn), filled(built)), lines);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has room that its box leaves under its cells told of",
      async () => {
        const high = (px: number, rows: string): Grid => ({
          css: `align-content:start;grid-template-rows:${rows};height:${px}px`,
        });
        const design = filled(high(83, "40px 40px"));
        const build = (px: number) => sided(high(px, "41px 40px"));
        assert.deepStrictEqual(await said(design, build(83)), []);
        assert.deepStrictEqual(await said(design, build(87)), [
          "1. *Grid* (grid): inset bottom 1 → 5",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a box in the line's own colour told of where it is laid over a cell, not where one is laid over it",
      async () => {
        const on = {
          cell: () => "position:relative",
          css: "position:relative",
        };
        const bar = (css: string) =>
          `<div style="position:absolute;background:#d4d4d8;${css}"></div>`;
        const over40 = bar("left:30px;top:10px;width:40px;height:24px");
        const [bordered, box] = [sided(on), filled(on)];
        assert.deepStrictEqual(await said(bordered, withMore(box, over40)), [
          "1. *Grid* (grid): a box in it, 40×24 at 30, 10, fill #d4d4d8, is not in the design",
        ]);
        assert.deepStrictEqual(
          await bothWays(withMore(bordered, over40), withMore(box, over40)),
          []
        );
        const behind = filled(on).replace(
          '<div data-ed-node="c0"',
          `${bar("inset:0")}$&`
        );
        assert.deepStrictEqual(await bothWays(bordered, behind), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the one cell that is missing told of",
      async () => {
        const LACKS_ONE = ['1. Text "Tides" is missing (*C3* (c3))'];
        const three = { count: 3 };
        assert.deepStrictEqual(await said(over(), filled(three)), LACKS_ONE);
        assert.deepStrictEqual(await said(filled(), over(three)), LACKS_ONE);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is those cells on a part of a component, whose line is told of once",
      async () => {
        const pad = (css: string, inside: string) =>
          `<div style="box-sizing:border-box;display:grid;grid-template-columns:repeat(3, 1fr);width:97px;${css}">${inside}</div>`;
        const keys = (css: string) =>
          ["7", "8", "9"]
            .map(
              (key) =>
                `<b style="box-sizing:border-box;background:#ffffff;font:12px/22px sans-serif;text-align:center;${css}">${key}</b>`
            )
            .join("");
        const lined = control(
          pad("padding:0 1px 1px 0", keys(`${AROUND};margin:0 -1px -1px 0`))
        );
        const boxOf = (line: string) =>
          control(pad(`gap:1px;padding:1px;background:${line}`, keys("")));
        assert.deepStrictEqual(await partsOf(lined, boxOf("#d4d4d8")), []);
        assert.deepStrictEqual(await partsOf(boxOf("#d4d4d8"), lined), []);
        const red = await partsOf(lined, boxOf("#ef4444"));
        assert.deepStrictEqual(red, [
          "1. *Control* (control): a box in it, 97×24 at 0, 0: border 1 #d4d4d8 → 1 #ef4444",
        ]);
      },
      BROWSER_TIMEOUT
    );

    /** A grid in a box with a border on its top and left, each cell with one on its right and under it. */
    const cornered = (grid: Grid = {}) => {
      const { line, width } = { ...SQUARE, ...grid };
      return gridOf(
        grid,
        `border:0 solid ${line};border-width:${width}px 0 0 ${width}px`,
        cellsOf(
          grid,
          () => `border:0 solid ${line};border-width:0 ${width}px ${width}px 0`
        )
      );
    };
    /** A grid in a box that has the border, each cell with one where it has a neighbour. */
    const wrapped = (grid: Grid = {}) => {
      const { line, wide, width } = { ...SQUARE, ...grid };
      return `<div style="box-sizing:border-box;width:${wide}px;border:${width}px solid ${line}">${sided({ ...grid, wide: wide - 2 * width }, "")}</div>`;
    };
    const THREE = { across: 3, columns: "repeat(3, 1fr)", count: 6 };
    const ROWS = { across: 1, columns: "1fr", count: 3 };
    const CHOSEN = "border:1px solid #2563eb;position:relative";

    it.each<[string, Grid]>([
      ["a grid", THREE],
      ["a grid with a line of 2 px", { width: 2 }],
      ["a strip", { across: 4, columns: "repeat(4, 1fr)" }],
      ["a list's rows, as wide as a phone", { ...ROWS, wide: 342 }],
      ["cells that fall on fractions", { ...THREE, wide: 397.5 }],
      ["cells of a set height", { cell: () => "height:80px" }],
      [
        "cells sized without their border",
        { cell: () => "box-sizing:content-box" },
      ],
      ["dark cells", { cell: () => "background:#18181b", line: "#3f3f46" }],
      ["cells with no fill", { cell: () => "background:none" }],
      [
        "a cell of another fill",
        { cell: (i) => (i === 1 ? "background:#eff6ff" : "") },
      ],
      ["a cell with a ring in it", { cell: ringed("inset 0 0 0 2px #2563eb") }],
    ])(
      "is those cells whichever boxes have the borders between them: %s",
      async (_, grid) => {
        const forms = [over, sided, cornered, wrapped].map((form) =>
          form(grid)
        );
        assert.deepStrictEqual(await amongAll(forms), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is those cells whichever boxes have the borders, in a last row with fewer",
      async () => {
        const five = { ...THREE, count: 5 };
        // The empty place has a line on two sides in the first two, and all around the grid in the others.
        assert.deepStrictEqual(
          await amongAll([over(five), cornered(five)]),
          []
        );
        assert.deepStrictEqual(
          await amongAll([sided(five), wrapped(five)]),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is those cells whichever boxes have the borders, where one spans two columns",
      async () => {
        const spans: Grid = {
          ...THREE,
          cell: (i) => (i === 4 ? "grid-column:span 2" : ""),
          count: 5,
        };
        const around = `<div style="box-sizing:border-box;width:400px;border:0 solid #d4d4d8;border-width:1px 0 0 1px">${cornered({ ...spans, css: "border:0", wide: 399 })}</div>`;
        assert.deepStrictEqual(
          await amongAll([over(spans), cornered(spans), around]),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is those cells whichever boxes have the borders, under round corners that cut them",
      async () => {
        const cut = { css: ROUND };
        const around = `<div style="box-sizing:border-box;width:400px;${AROUND};${ROUND}">${sided({ wide: 398 }, "")}</div>`;
        assert.deepStrictEqual(await amongAll([sided(cut), around]), []);
      },
      BROWSER_TIMEOUT
    );

    it.each<[string, Grid, string, string]>([
      ["in another colour", THREE, "#ef4444", "border 1 #d4d4d8 → 1 #ef4444"],
      [
        "at another width",
        { ...THREE, width: 2 },
        "#d4d4d8",
        "border 1 #d4d4d8 → 2 #d4d4d8",
      ],
      [
        "in another colour, in a list",
        ROWS,
        "#ef4444",
        "border 1 #d4d4d8 → 1 #ef4444",
      ],
    ])(
      "has its borders told of once, for the grid, %s",
      async (_, grid, line, told) => {
        const lines = await Promise.all(
          [over, sided, cornered].flatMap((design, _d, forms) =>
            forms
              .filter((form) => form !== design)
              .map((build) =>
                said(design({ ...grid, width: 1 }), build({ ...grid, line }))
              )
          )
        );
        assert.deepStrictEqual(
          lines,
          lines.map(() => [`1. *Grid* (grid): ${told}`])
        );
      },
      BROWSER_TIMEOUT
    );

    type Draws = (grid?: Grid) => string;
    /** Ways to draw a grid's borders, each with another that its build has. */
    const WAYS: readonly (readonly [Draws, Draws])[] = [
      [over, cornered],
      [sided, over],
      [cornered, sided],
      [wrapped, over],
      [over, wrapped],
    ];
    /** What the check says of each of `WAYS`, its build with `mistake`. */
    const eachWay = (mistake: Grid) =>
      Promise.all(
        WAYS.map(([design, build]) =>
          said(design(THREE), build({ ...THREE, ...mistake }))
        )
      );
    /** The line around the grid is not of its cells' in the second and the fourth. */
    const IS_BOXED = [false, true, false, true, false];

    it.each<
      [string, Grid, (isBoxed: boolean, at: number) => readonly string[]]
    >([
      [
        "of another fill",
        { cell: (i) => (i === 2 ? "background:#fef3c7" : "") },
        () => ["1. *C2* (c2): fill #ffffff → #fef3c7"],
      ],
      [
        "with a border of its own",
        { cell: (i) => (i === 4 ? CHOSEN : "") },
        () => ["1. *C4* (c4): border 1 #d4d4d8 → 1 #2563eb"],
      ],
      [
        "rounder at the corner",
        { cell: (i) => (i ? "" : "border-top-left-radius:12px") },
        (isBoxed) => [
          `1. ${isBoxed ? "*Grid* (grid)" : "*C0* (c0)"}: radius 0 → 12`,
        ],
      ],
      [
        "with more room in it",
        { cell: (i) => (i === 1 ? "padding-left:20px" : "") },
        (_, at) => [
          `1. *C1* (c1): inset left ${WAYS[at]?.[0] === over ? "13 → 21" : "12 → 20"}`,
        ],
      ],
      [
        "the last is missing",
        { count: 5 },
        () => ['1. Text "Locks" is missing (*C5* (c5))'],
      ],
      [
        "one is missing, and those after it move up",
        { count: 5, names: NAMES.filter((name) => name !== "Pilots") },
        (_, at) => [
          '1. Text "Pilots" is missing (*C2* (c2))',
          ...(WAYS[at]?.[0] === over
            ? []
            : ["   - follows from it: *Grid* (grid): gap 0 → -45"]),
        ],
      ],
    ])(
      "has the one cell told of whichever boxes have the borders: %s",
      async (_, mistake, lines) => {
        assert.deepStrictEqual(await eachWay(mistake), IS_BOXED.map(lines));
      },
      BROWSER_TIMEOUT
    );

    it(
      "has room under its cells told of whichever boxes have the borders",
      async () => {
        assert.deepStrictEqual(
          await eachWay({ css: "padding-bottom:9px" }),
          [0, 1, 0, 0, 0].map((px) => [
            `1. *Grid* (grid): inset bottom ${px} → 9`,
          ])
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a box over a cell told of whichever boxes have the borders",
      async () => {
        const on = { ...THREE, css: "position:relative" };
        const bar =
          '<div style="position:absolute;left:30px;top:10px;width:40px;height:24px;background:#d4d4d8"></div>';
        assert.deepStrictEqual(await said(sided(on), withMore(over(on), bar)), [
          "1. *Grid* (grid): a box in it, 40×24 at 30, 10, fill #d4d4d8, is not in the design",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has all its borders told of where the build has none",
      async () => {
        const none = gridOf(THREE, "", cellsOf(THREE));
        const lost = "border 1 #d4d4d8 → none";
        assert.deepStrictEqual(await said(over(THREE), none), [
          `1. *C0* (c0) and 5 more like it (c1, c2, c3, c4, c5): ${lost}`,
        ]);
        assert.deepStrictEqual(await said(sided(THREE), none), [
          `1. *C0* (c0) and 5 more like it (c1, c2, c3, c4, grid): ${lost}`,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its borders told of once, for the box right around it that draws none",
      async () => {
        const clip = (inside: string) =>
          `<div data-ed-node="grid" style="width:400px;overflow:hidden">${inside}</div>`;
        const named = clip(over(THREE).replace(' data-ed-node="grid"', ""));
        assert.deepStrictEqual(await bothWays(named, sided(THREE)), []);
        const red = { ...THREE, line: "#ef4444" };
        const forms = [sided, cornered, wrapped];
        assert.deepStrictEqual(
          await Promise.all(forms.map((form) => said(named, form(red)))),
          forms.map(() => ["1. *Grid* (grid): border 1 #d4d4d8 → 1 #ef4444"])
        );
        assert.deepStrictEqual(await said(sided(red), named), [
          "1. *Grid* (grid): border 1 #ef4444 → 1 #d4d4d8",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the line around it told of apart from those between its cells",
      async () => {
        const between = sided(THREE, "");
        const forms = [over, cornered, wrapped];
        assert.deepStrictEqual(
          await Promise.all(forms.map((form) => said(form(THREE), between))),
          forms.map(() => ["1. *Grid* (grid): border 1 #d4d4d8 → none"])
        );
        assert.deepStrictEqual(
          await Promise.all(forms.map((form) => said(between, form(THREE)))),
          forms.map(() => ["1. *Grid* (grid): border none → 1 #d4d4d8"])
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([0, 1, 2])(
      "has the one of three told of that is chosen, the first after %i others",
      async (at) => {
        const row = { ...THREE, count: 3 };
        const chosen: Grid = {
          ...row,
          cell: (i) => (i === at ? CHOSEN : ""),
        };
        const told = [`1. *C${at}* (c${at}): border 1 #d4d4d8 → 1 #2563eb`];
        assert.deepStrictEqual(await said(cornered(row), sided(chosen)), told);
        assert.deepStrictEqual(await said(over(row), wrapped(chosen)), told);
        assert.deepStrictEqual(await said(sided(row), over(chosen)), told);
        assert.deepStrictEqual(await bothWays(over(chosen), sided(chosen)), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is no grid of borders where boxes stand apart",
      async () => {
        const cards = gridOf(
          {},
          "gap:12px",
          cellsOf({}, () => AROUND)
        );
        assert.deepStrictEqual(await said(cards, over()), [
          "1. *Grid* (grid): gap 12 → -1",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the lines between the parts of a bar told of where the build has none",
      async () => {
        const strip = (css: string) =>
          `<div data-ed-node="grid" style="display:flex;width:400px;background:#ffffff;border-bottom:1px solid #d4d4d8">${cellsOf({}, (i) => `flex:1;background:none;${i ? css : ""}`).join("")}</div>`;
        const parted = strip("border-left:1px solid #d4d4d8");
        assert.deepStrictEqual(await bothWays(parted, parted), []);
        assert.deepStrictEqual(await said(parted, strip("")), [
          "1. *C1* (c1) and 2 more like it (c2, c3): border 1 #d4d4d8 → none",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the lines told of that the build has on one axis only",
      async () => {
        const NO_RIGHT = "border-right-width:0";
        const NO_BOTTOM = "border-bottom-width:0";
        const lacking = (css: string) => sided({ ...THREE, cell: () => css });
        const forms = [over, sided, cornered, wrapped];
        const [columns, rows] = await Promise.all(
          [NO_RIGHT, NO_BOTTOM].map((css) =>
            Promise.all(forms.map((form) => said(form(THREE), lacking(css))))
          )
        );
        const COLUMNS = "*C0* (c0) and 3 more like it (c1, c3, c4)";
        const ROWS_OF = "*C0* (c0) and 2 more like it (c1, c2)";
        const lost = "border 1 #d4d4d8 → none";
        assert.deepStrictEqual(
          columns,
          forms.map(() => [`1. ${COLUMNS}: ${lost}`])
        );
        assert.deepStrictEqual(
          rows,
          forms.map(() => [`1. ${ROWS_OF}: ${lost}`])
        );
        assert.deepStrictEqual(await said(lacking(NO_RIGHT), over(THREE)), [
          "1. *C1* (c1) and 3 more like it (c2, c4, c5): border none → 1 #d4d4d8",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the line around it told of beside those between its cells, where both are others",
      async () => {
        const red = "border 1 #d4d4d8 → 1 #ef4444";
        const cells = `*C0* (c0) and 5 more like it (c1, c2, c3, c4, c5): ${red}`;
        const RED = { ...THREE, line: "#ef4444" };
        const saysOf = (css: string) =>
          Promise.all(
            [over, cornered, wrapped].map(async (form) =>
              (await said(form(THREE), sided(RED, css))).map((line) =>
                line.slice(3)
              )
            )
          );
        const grid = "*Grid* (grid): border 1 #d4d4d8";
        const told = [
          ["border:1px solid #2563eb", [`${grid} → 1 #2563eb`]],
          ["", [`${grid} → none`]],
          [AROUND, []],
        ] as const;
        const lines = await Promise.all(told.map(([css]) => saysOf(css)));
        assert.deepStrictEqual(
          lines.map((forms) => forms.map((form) => form.toSorted())),
          told.map(([, around]) => [0, 1, 2].map(() => [cells, ...around]))
        );
      },
      BROWSER_TIMEOUT
    );

    it.each<[string, Grid, readonly number[]]>([
      [
        "one of two",
        { ...THREE, across: 2, columns: "1fr 1fr", count: 2 },
        [0],
      ],
      ["two of four", {}, [0, 3]],
      ["two of six", THREE, [0, 4]],
    ])(
      "has the cells told of that are chosen, %s",
      async (_, grid, at) => {
        const chosen: Grid = {
          ...grid,
          cell: (i) => (at.includes(i) ? CHOSEN : ""),
        };
        const rest = at.length > 1 ? ` and 1 more like it (c${at[1]})` : "";
        const told = [`1. *C0* (c0)${rest}: border 1 #d4d4d8 → 1 #2563eb`];
        const forms = [over, sided, cornered, wrapped];
        const lines = await Promise.all(
          forms.flatMap((design) =>
            forms
              .filter((form) => form !== design)
              .map((build) => said(design(grid), build(chosen)))
          )
        );
        assert.deepStrictEqual(
          lines,
          lines.map(() => told)
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a ring in one of its cells told of by no more than the ring",
      async () => {
        const two = { ...ROWS, count: 2 };
        const chosen = { ...two, cell: ringed("inset 0 0 0 2px #2563eb") };
        const told = ["1. *C1* (c1): border none → 2 #2563eb"];
        const lines = await Promise.all(
          [wrapped, sided].flatMap((design) =>
            [wrapped, sided].map((build) => said(design(two), build(chosen)))
          )
        );
        assert.deepStrictEqual(
          lines,
          lines.map(() => told)
        );
      },
      BROWSER_TIMEOUT
    );

    /** A bordered box with two parts, each with its own styles. */
    const parted = (one: string, two: string, inside = "Cranes") =>
      `<div data-ed-node="grid" style="box-sizing:border-box;width:400px;background:#ffffff;${AROUND};font:14px/20px sans-serif"><div data-ed-node="c0" style="padding:12px;${one}">Berths</div><div data-ed-node="c1" style="padding:12px;${two}">${inside}</div></div>`;

    it(
      "is no grid of borders where the line between two parts is shorter in the build",
      async () => {
        const under = parted("border-bottom:1px solid #d4d4d8", "");
        const LINE_OVER = "border-top:1px solid #d4d4d8";
        assert.deepStrictEqual(
          await bothWays(under, parted("", LINE_OVER)),
          []
        );
        assert.deepStrictEqual(
          await said(
            under,
            parted("", `${LINE_OVER};margin:0 12px;padding:12px 0`)
          ),
          ["1. *C0* (c0): border 1 #d4d4d8 → none"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is those cells where all that one holds is a box in it",
      async () => {
        const box =
          '<div data-ed-node="c2" style="padding:12px"><p data-ed-node="c3" style="margin:0">Cranes</p><p data-ed-node="c4" style="margin:0">Pilots</p></div>';
        assert.deepStrictEqual(
          await bothWays(
            parted("border-bottom:1px solid #d4d4d8", "padding:0", box),
            parted("", "border-top:1px solid #d4d4d8;padding:0", box)
          ),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is no table, each of whose cells is held to its own line",
      async () => {
        const table = (line: string) =>
          `<table data-ed-node="grid" style="width:400px;table-layout:fixed;border-collapse:collapse"><tbody>${[
            0, 2,
          ]
            .map(
              (at) =>
                `<tr>${["Berths", "Cranes", "Pilots", "Tides"]
                  .map(
                    (word, i) =>
                      `<td data-ed-node="c${i}" style="padding:12px;border:1px solid ${line};font:14px/20px sans-serif">${word}</td>`
                  )
                  .slice(at, at + 2)
                  .join("")}</tr>`
            )
            .join("")}</tbody></table>`;
        assert.deepStrictEqual(await said(table("#d4d4d8"), table("#ef4444")), [
          "1. *C0* (c0) and 3 more like it (c1, c2, c3): border 1 #d4d4d8 → 1 #ef4444",
        ]);
      },
      BROWSER_TIMEOUT
    );

    /** A list whose rows, of two cells each, have the line between them. */
    const inRows = (line = "#d4d4d8") =>
      `<div data-ed-node="grid" style="box-sizing:border-box;width:400px;border:1px solid ${line}">${[
        0, 2, 4,
      ]
        .map(
          (at) =>
            `<div style="display:grid;grid-template-columns:1fr 1fr;${at ? `border-top:1px solid ${line}` : ""}">${cellsOf(
              { count: 6 },
              (i) => (i % 2 ? `border-left:1px solid ${line}` : "")
            )
              .slice(at, at + 2)
              .join("")}</div>`
        )
        .join("")}</div>`;

    it(
      "is those cells where their rows have the borders between them",
      async () => {
        const grid = { count: 6 };
        assert.deepStrictEqual(
          await amongAll([over(grid), sided(grid), inRows()]),
          []
        );
        assert.deepStrictEqual(await said(over(grid), inRows("#ef4444")), [
          "1. *Grid* (grid): border 1 #d4d4d8 → 1 #ef4444",
        ]);
      },
      BROWSER_TIMEOUT
    );

    /** Cells in `parts`, each in a box of its own, in a box with a border around them that is `css`. */
    const inParts = (
      css: string,
      cells: readonly string[],
      parts: readonly (readonly number[])[]
    ) =>
      `<div data-ed-node="grid" style="box-sizing:border-box;width:400px;border:1px solid #d4d4d8;${css}">${parts
        .map(
          (part, k) =>
            `<div data-ed-node="part${k}">${part.map((i) => cells[i] ?? "").join("")}</div>`
        )
        .join("")}</div>`;

    it(
      "is those cells where boxes hold some of a list's rows each",
      async () => {
        const list = { ...ROWS, count: 6 };
        const rows = cellsOf(list, (i) =>
          i < 5 ? "border-bottom:1px solid #d4d4d8" : ""
        );
        const forms = [
          over(list),
          sided(list),
          inParts("", rows, [
            [0, 1, 2],
            [3, 4, 5],
          ]),
          inParts("", rows, [
            [0, 1],
            [2, 3],
            [4, 5],
          ]),
        ];
        assert.deepStrictEqual(await amongAll(forms), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is those cells where its columns hold them, and one of these is a cell short",
      async () => {
        const three = { across: 3, columns: "repeat(3, 1fr)", count: 6 };
        const columns = `display:grid;grid-template-columns:${three.columns}`;
        const parts = [
          [0, 3],
          [1, 4],
          [2, 5],
        ];
        const forms = [
          [
            columns,
            cellsOf(
              three,
              (i) =>
                `border:0 solid #d4d4d8;border-right-width:${i % 3 < 2 ? 1 : 0}px;border-bottom-width:${i < 3 ? 1 : 0}px`
            ),
          ],
          [
            `${columns};border-width:0;padding:0 1px 1px 0`,
            cellsOf(
              three,
              () => "border:1px solid #d4d4d8;margin:0 -1px -1px 0"
            ),
          ],
        ] as const;
        const whole = [over(three), sided(three)];
        const inColumns = forms.map(([css, cells]) =>
          inParts(css, cells, parts)
        );
        assert.deepStrictEqual(await amongAll([...whole, ...inColumns]), []);
        const short = forms.map(([css, cells]) =>
          inParts(css, cells.slice(0, 5), parts)
        );
        const told = await Promise.all(
          whole.flatMap((grid) => short.map((build) => said(grid, build)))
        );
        assert.deepStrictEqual(
          told,
          told.map(() => ['1. Text "Locks" is missing (*C5* (c5))'])
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is no other grid where rows of one cell have a border as wide in both",
      async () => {
        const rows = (line: string) =>
          `<div data-ed-node="grid" style="box-sizing:border-box;width:400px;border:2px solid ${line}">${cellsOf(
            ROWS,
            () => ""
          )
            .map(
              (cell, i) =>
                `<div style="${i ? `border-top:2px solid ${line}` : ""}">${cell}</div>`
            )
            .join("")}</div>`;
        assert.deepStrictEqual(
          await said(rows("#d4d4d8"), rows("#d4d4d8")),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is those cells under a header that has the line between it and them",
      async () => {
        const headed = (header: string, list: string) =>
          `<div style="box-sizing:border-box;width:400px;${AROUND}"><div data-ed-node="c5" style="padding:12px;font:14px/20px sans-serif;${header}">Harbour</div>${sided({ ...ROWS, wide: 398 }, list)}</div>`;
        const ofHeader = headed("border-bottom:1px solid #d4d4d8", "");
        const ofList = headed("", "border-top:1px solid #d4d4d8");
        assert.deepStrictEqual(await bothWays(ofHeader, ofList), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its other line told of once, not a chosen cell that stays as it is in that colour",
      async () => {
        const chosen: Grid = { ...THREE, cell: (i) => (i === 4 ? CHOSEN : "") };
        const blue = { ...THREE, line: "#2563eb" };
        const [toBlue, toGrey] = [
          "border 1 #d4d4d8 → 1 #2563eb",
          "border 1 #2563eb → 1 #d4d4d8",
        ];
        const rest = "1. *C0* (c0) and 4 more like it (c1, c2, c3, c5)";
        assert.deepStrictEqual(await said(over(chosen), over(blue)), [
          `${rest}: ${toBlue}`,
        ]);
        assert.deepStrictEqual(await said(over(blue), over(chosen)), [
          `${rest}: ${toGrey}`,
        ]);
        const forms = [sided, cornered, wrapped];
        assert.deepStrictEqual(
          await Promise.all(
            forms.map((form) => bothWays(over(chosen), form(blue)))
          ),
          forms.map(() => [
            `1. *Grid* (grid): ${toBlue}`,
            `1. *Grid* (grid): ${toGrey}`,
          ])
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a wider border told of that is seen through its clear cells",
      async () => {
        const clear = "background:none";
        const drawn = over({ ...THREE, cell: () => clear });
        /** The cells laid over a border on what holds them, and `out` beyond it. */
        const under = (width: number, colour: string, out = 0) =>
          over({
            ...THREE,
            cell: () =>
              `${clear};position:relative;left:-${width + out}px;top:-${width + out}px`,
            columns: "repeat(3, 133px)",
            css: `border:${width}px solid ${colour};padding:0;height:${91 - 2 * out}px;width:${400 - 2 * out}px`,
          });
        assert.deepStrictEqual(await said(drawn, under(1, "#d4d4d8")), []);
        assert.deepStrictEqual(await said(drawn, under(2, "#d4d4d8")), [
          "1. *Grid* (grid): border 1 #d4d4d8 → 2 #d4d4d8",
        ]);
        assert.deepStrictEqual(await said(drawn, under(2, "#ef4444")), [
          "1. *Grid* (grid): border none → 2 #ef4444",
        ]);
        const ring = `<div data-ed-node="grid" style="box-sizing:border-box;width:400.4px;margin:-0.2px;padding:0.2px;box-shadow:inset 0 0 0 1.6px #d4d4d8">${drawn.replace(' data-ed-node="grid"', "")}</div>`;
        assert.deepStrictEqual(await said(drawn, ring), [
          "1. *Grid* (grid): border 1 #d4d4d8 → 1.6 #d4d4d8",
        ]);
        assert.deepStrictEqual(await said(drawn, under(1, "#ef4444", 6)), [
          "1. *Grid* (grid): border none → 1 #ef4444",
          "2. *Grid* (grid): inset top 0 → -6",
          "3. *Grid* (grid): inset right 0 → -6",
          "4. *Grid* (grid): inset bottom 0 → -6",
          "5. *Grid* (grid): inset left 0 → -6",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the lines between its cells told of on these, where the box has its own further out",
      async () => {
        const css = `padding:8px;${AROUND}`;
        const before = gridOf(
          ROWS,
          css,
          cellsOf(ROWS, (i) => (i ? "border-top:1px solid #d4d4d8" : ""))
        );
        assert.deepStrictEqual(await bothWays(before, sided(ROWS, css)), []);
        assert.deepStrictEqual(
          await said(before, sided({ ...ROWS, line: "#ef4444" }, css)),
          [
            "1. *C0* (c0) and 2 more like it (c1, c2): border 1 #d4d4d8 → 1 #ef4444",
          ]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is those cells over a filled box where the border is on what holds the grid",
      async () => {
        assert.deepStrictEqual(
          await bothWays(wrapped(THREE), filled(THREE)),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    /** The style of each cell of a grid: `css` on those `at` a place, as the days that are chosen have. */
    const chosenIn =
      (at: readonly number[] = [1], css = CHOSEN) =>
      (i: number) =>
        at.includes(i) ? css : "";
    it.each<[string, Grid]>([
      ["a grid", THREE],
      ["the one at a corner", { ...THREE, cell: chosenIn([0]) }],
      ["the last one", { ...THREE, cell: chosenIn([5]) }],
      ["two side by side", { ...THREE, cell: chosenIn([1, 2]) }],
      ["the last of two", { count: 2 }],
      ["the first of two", { cell: chosenIn([0]), count: 2 }],
      [
        "the first of two, one over the other",
        { across: 1, cell: chosenIn([0]), columns: "1fr", count: 2 },
      ],
      [
        "cells of a set height",
        { ...THREE, cell: (i) => `height:80px;${chosenIn()(i)}` },
      ],
      ["cells that fall on fractions", { ...THREE, wide: 397.5 }],
      ["a list's rows", ROWS],
      [
        "a round one",
        { ...THREE, cell: chosenIn([1], `${CHOSEN};border-radius:8px`) },
      ],
      [
        "one of another fill",
        { ...THREE, cell: chosenIn([1], `${CHOSEN};background:#eff6ff`) },
      ],
      [
        "one with a wider border",
        {
          ...THREE,
          cell: chosenIn([4], "border:2px solid #2563eb;position:relative"),
        },
      ],
    ])(
      "is those cells over a filled box where some have a border of their own: %s",
      async (_, grid) => {
        const cell = grid.cell ?? chosenIn();
        const chosen = { ...grid, cell };
        const overLine = {
          ...grid,
          cell: (i: number) =>
            cell(i).includes(CHOSEN) ? `${cell(i)};margin:-1px` : cell(i),
        };
        assert.deepStrictEqual(
          await amongAll([over(chosen), filled(chosen)]),
          []
        );
        assert.deepStrictEqual(
          await amongAll([sided(chosen), filled(chosen)]),
          []
        );
        assert.deepStrictEqual(
          await bothWays(over(chosen), filled(overLine)),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    /** A list whose rows are each in a box, which has the line above them: `lineOn` that of each. */
    const inBoxes = (list: Grid, lineOn?: (i: number) => string) => {
      const { line, wide, width } = { ...SQUARE, ...list };
      const rows = cellsOf(list)
        .map(
          (row, i) =>
            `<div style="${i ? `border-top:${width}px solid ${lineOn?.(i) ?? line}` : ""}">${row}</div>`
        )
        .join("");
      return `<div data-ed-node="grid" style="box-sizing:border-box;width:${wide}px;border:${width}px solid ${line}">${rows}</div>`;
    };
    const DAY = { ...THREE, cell: chosenIn() } satisfies Grid;
    const BLUE = "1 #2563eb";
    const GREY = "1 #d4d4d8";
    const RED = "1 #ef4444";
    /** A chosen day, and `mistake`, in each design whose borders its build has as a filled box, and back. */
    const eachOnFill = (mistake: Grid) =>
      Promise.all(
        [
          [over, filled],
          [sided, filled],
          [filled, over],
          [filled, sided],
        ].map(([design = over, build = over]) =>
          said(design(DAY), build({ ...DAY, ...mistake }))
        )
      );
    it.each<[string, Grid, readonly string[]]>([
      [
        "the chosen one has no border of its own",
        { cell: () => "" },
        [`1. *C1* (c1): border ${BLUE} → ${GREY}`],
      ],
      [
        "the chosen one has another colour",
        { cell: chosenIn([1], CHOSEN.replace("#2563eb", "#ef4444")) },
        [`1. *C1* (c1): border ${BLUE} → ${RED}`],
      ],
      [
        "the chosen one has a wider border",
        { cell: chosenIn([1], `${CHOSEN};border-width:2px;padding:11px`) },
        [`1. *C1* (c1): border ${BLUE} → 2 #2563eb`],
      ],
      [
        "another is chosen",
        { cell: chosenIn([4]) },
        [
          `1. *C1* (c1): border ${BLUE} → ${GREY}`,
          `2. *C4* (c4): border ${GREY} → ${BLUE}`,
        ],
      ],
      [
        "one more is chosen",
        { cell: chosenIn([1, 4]) },
        [`1. *C4* (c4): border ${GREY} → ${BLUE}`],
      ],
      [
        "the line has another colour",
        { line: "#ef4444" },
        [`1. *Grid* (grid): border ${GREY} → ${RED}`],
      ],
      [
        "the line has the chosen one's colour",
        { cell: () => "", line: "#2563eb" },
        [`1. *Grid* (grid): border ${GREY} → ${BLUE}`],
      ],
      [
        "another has another fill",
        { cell: (i) => (i === 3 ? "background:#fef3c7" : chosenIn()(i)) },
        ["1. *C3* (c3): fill #ffffff → #fef3c7"],
      ],
    ])(
      "has only what is wrong told of over a filled box where one is chosen: %s",
      async (_, mistake, told) => {
        assert.deepStrictEqual(await eachOnFill(mistake), [
          told,
          told,
          told,
          told,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a wider line told of for the grid where one is chosen, and the words that moves",
      async () => {
        const wide = "1. *Grid* (grid): border 1 #d4d4d8 → 2 #d4d4d8";
        assert.deepStrictEqual(await eachOnFill({ width: 2 }), [
          [wide],
          [wide],
          // The border of the chosen one lies over the wider line, and its words 2 px further up.
          [wide, "2. *C1* (c1): inset top 13 → 11"],
          [wide],
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the line told of where the build has none beside the chosen one's",
      async () => {
        const none = gridOf(THREE, "", cellsOf(DAY));
        const cells = "*C0* (c0) and 4 more like it";
        assert.deepStrictEqual(await said(over(DAY), none), [
          `1. ${cells} (c2, c3, c4, c5): border 1 #d4d4d8 → none`,
        ]);
        assert.deepStrictEqual(await said(filled(DAY), none), [
          "1. *Grid* (grid): fill #d4d4d8 → none",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each([[[0]], [[1]], [[3]], [[1, 2]]])(
      "is a list whose rows are in boxes with the line above them, over a filled box where some are chosen: %j",
      async (on) => {
        const list = { ...ROWS, cell: chosenIn(on), count: 5 };
        assert.deepStrictEqual(await bothWays(inBoxes(list), filled(list)), []);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      [2, 1],
      [3, 0],
      [3, 1],
      [3, 2],
      [5, 1],
    ])(
      "has nothing told of in a list of %i whose rows are in boxes with the line above them, where the build has it too and row %i is chosen",
      async (count, on) => {
        const list = inBoxes({ ...ROWS, cell: chosenIn([on]), count });
        assert.deepStrictEqual(await said(list, list), []);
      },
      BROWSER_TIMEOUT
    );

    const LIST = { ...ROWS, cell: chosenIn() } satisfies Grid;
    it.each<[string, string, readonly string[]]>([
      [
        "the chosen row's border",
        inBoxes({
          ...ROWS,
          cell: chosenIn([1], CHOSEN.replace("#2563eb", "#ef4444")),
        }),
        [`1. *C1* (c1): border ${BLUE} → ${RED}`],
      ],
      [
        "the line of the list",
        inBoxes({ ...LIST, line: "#ef4444" }),
        [`1. *Grid* (grid): border ${GREY} → ${RED}`],
      ],
      [
        "the line under the chosen row alone",
        inBoxes(LIST, (i) => (i === 2 ? "#ef4444" : "#d4d4d8")),
        [`1. *C2* (c2): border ${GREY} → ${RED}`],
      ],
    ])(
      "has only what is wrong told of in a list whose rows are in boxes with the line above them: %s",
      async (_, build, told) => {
        assert.deepStrictEqual(await said(inBoxes(LIST), build), told);
      },
      BROWSER_TIMEOUT
    );

    it.each([3, 5])(
      "has a line in another colour told of for the grid in a list of %i whose rows are in boxes with the line above them, the first of them chosen",
      async (count) => {
        const list = { ...ROWS, cell: chosenIn([0]), count };
        assert.deepStrictEqual(
          await said(inBoxes(list), inBoxes({ ...list, line: "#ef4444" })),
          [`1. *Grid* (grid): border ${GREY} → ${RED}`]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each(["top", "right", "bottom", "left"])(
      "has a chosen cell told of by its border, and no other, where what fills it has that at the %s alone",
      async (side) => {
        const built = filled({
          ...THREE,
          cell: chosenIn([1], "padding:0"),
          names: NAMES.map((name, i) =>
            i === 1
              ? `<span style="display:block;padding:12px;border-${side}:1px solid #2563eb">${name}</span>`
              : name
          ),
        });
        const told = [`1. *C1* (c1): border ${BLUE} → ${GREY}`];
        assert.deepStrictEqual(await said(over(DAY), built), told);
        assert.deepStrictEqual(await said(sided(DAY), built), told);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["top", "right, bottom, left"],
      ["right", "top, bottom, left"],
      ["bottom", "top, right, left"],
      ["left", "top, right, bottom"],
    ])(
      "has a chosen one's own border that is at the %s alone told of on it by its other sides, and no other cell",
      async (side, others) => {
        const built = filled({
          ...THREE,
          cell: chosenIn([1], `border-${side}:1px solid #2563eb`),
        });
        const told = await Promise.all(
          [over(DAY), sided(DAY)].map((design) => said(design, built))
        );
        const line = `1. *C1* (c1): border ${others} ${BLUE} → none`;
        assert.deepStrictEqual(told, [[line], [line]]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "does not have a chosen cell's border told of as lost where two boxes that fill it have its sides between them",
      async () => {
        const halves = (outer: string, inner: string) =>
          filled({
            ...THREE,
            cell: chosenIn([1], "padding:0"),
            names: NAMES.map((name, i) =>
              i === 1
                ? `<span style="display:block;border:solid #2563eb;border-width:${outer}"><span style="display:block;padding:12px;border:solid #2563eb;border-width:${inner}">${name}</span></span>`
                : name
            ),
          });
        const builds = [
          halves("1px 0", "0 1px"),
          halves("1px 1px 0 0", "0 0 1px 1px"),
        ];
        const told = await Promise.all(
          builds.map((build) => said(over(DAY), build))
        );
        assert.deepStrictEqual(
          told.flat().filter((line) => line.includes("*C1* (c1): border")),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    const ACCENT = "border-left:2px solid #2563eb";
    it.each<[string, number, readonly number[], string]>([
      ["one of two rows", 2, [0], CHOSEN],
      ["two of three rows", 3, [0, 2], CHOSEN],
      ["two of three rows, by a line on the left", 3, [0, 1], ACCENT],
    ])(
      "has the line in another colour told of, for the grid or its one row, in a list whose rows are in boxes where what is chosen is %s",
      async (_, count, on, css) => {
        const list = { ...ROWS, cell: chosenIn(on, css), count };
        const whole = [`1. *Grid* (grid): border ${GREY} → ${RED}`];
        assert.deepStrictEqual(
          await said(inBoxes(list), inBoxes({ ...list, line: "#ef4444" })),
          whole
        );
        const one = inBoxes(list, (i) => (i === 1 ? "#ef4444" : "#d4d4d8"));
        assert.deepStrictEqual(await said(inBoxes(list), one), [
          `1. *C1* (c1): border ${GREY} → ${RED}`,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the line in another colour told of for the grid in a list of two whose chosen row's border is that of what fills it",
      async () => {
        const list = { ...ROWS, count: 2 };
        const build = inBoxes({
          ...list,
          cell: chosenIn([0], "padding:0"),
          line: "#ef4444",
          names: NAMES.map((name, i) =>
            i === 0
              ? `<span style="display:block;padding:12px;border:1px solid #2563eb">${name}</span>`
              : name
          ),
        });
        assert.deepStrictEqual(
          await said(inBoxes({ ...list, cell: chosenIn([0]) }), build),
          [`1. *Grid* (grid): border ${GREY} → ${RED}`]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the one of two chosen rows told of that has lost its border, in a list whose rows are in boxes",
      async () => {
        const design = inBoxes({ ...ROWS, cell: chosenIn([0, 1]), count: 3 });
        const build = inBoxes({ ...ROWS, cell: chosenIn([1]), count: 3 });
        assert.deepStrictEqual(await said(design, build), [
          `1. *C0* (c0): border ${BLUE} → none`,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["none", "", 4, [2, 3]],
      ["a line", undefined, 6, [2, 3, 4]],
    ] as const)(
      "has a lost line above a row that is all chosen told of on each cell above it, with %s around the grid",
      async (_, css, count, on) => {
        const chosen = chosenIn(on);
        const lost = (i: number) => `border-bottom-width:0;${chosen(i)}`;
        assert.deepStrictEqual(
          await said(
            sided({ cell: chosen, count }, css),
            sided({ cell: lost, count }, css)
          ),
          [
            `1. *C0* (c0): border bottom ${GREY} → none`,
            `2. *C1* (c1): border ${GREY} → none`,
          ]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["the first", 0, "border-top:1px solid #2563eb"],
      ["the last", 2, "border-bottom:1px solid #2563eb"],
      ["the last", 2, "border-left:1px solid #2563eb"],
    ] as const)(
      "has a wider line told of once, for the grid, in a list whose rows are in boxes and %s of them, row %i, is chosen by %s",
      async (_, row, css) => {
        const list = { ...ROWS, cell: chosenIn([row], css) };
        assert.deepStrictEqual(
          await said(inBoxes(list), inBoxes({ ...list, width: 2 })),
          ["1. *Grid* (grid): border 1 #d4d4d8 → 2 #d4d4d8"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the line and the chosen row's border told of once each where both are in one other colour",
      async () => {
        const red = CHOSEN.replace("#2563eb", "#ef4444");
        const build = { ...ROWS, cell: chosenIn([0], red), line: "#ef4444" };
        assert.deepStrictEqual(
          await said(
            inBoxes({ ...ROWS, cell: chosenIn([0]), count: 3 }),
            inBoxes({ ...build, count: 3 })
          ),
          [
            `1. *C0* (c0): border ${BLUE} → ${RED}`,
            `2. *Grid* (grid): border ${GREY} → ${RED}`,
          ]
        );
      },
      BROWSER_TIMEOUT
    );

    /** A grid's cells, the second with a border of `colour` on what `css` lays over it. */
    const laidOver = (css: string, colour = "#2563eb") => ({
      ...THREE,
      cell: (i: number) => (i === 1 ? "position:relative" : ""),
      inside: (i: number) =>
        i === 1
          ? `<span style="position:absolute;border:1px solid ${colour};${css}"></span>`
          : "",
    });
    it.each([
      ["at its edges", "inset:0"],
      ["over the line around it", "inset:-1px"],
    ])(
      "is those cells over a filled box where what is in the chosen one has its border, %s",
      async (_, css) => {
        const built = filled(laidOver(css));
        assert.deepStrictEqual(await bothWays(over(DAY), built), []);
        assert.deepStrictEqual(await bothWays(sided(DAY), built), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the border of what is in the chosen cell told of once where it has another colour",
      async () => {
        const built = filled(laidOver("inset:0", "#ef4444"));
        const told = [`1. *C1* (c1): border ${BLUE} → ${RED}`];
        assert.deepStrictEqual(await said(over(DAY), built), told);
        assert.deepStrictEqual(await said(sided(DAY), built), told);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["borders", (grid: Grid) => over(grid)],
      ["a filled box", (grid: Grid) => filled(grid)],
    ])(
      "is those cells where one at a corner is chosen and round, and the build shows %s",
      async (name, build) => {
        const day = {
          ...THREE,
          cell: chosenIn([0], `${CHOSEN};border-radius:8px`),
        };
        const design = name === "borders" ? filled(day) : over(day);
        assert.deepStrictEqual(await said(design, build(day)), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is those cells over a filled box where the chosen one is round and has a ring",
      async () => {
        const day = {
          ...THREE,
          cell: chosenIn([1], `${CHOSEN};border-radius:8px`),
        };
        const ring = {
          ...THREE,
          cell: chosenIn(
            [1],
            "position:relative;border-radius:8px;box-shadow:inset 0 0 0 1px #2563eb"
          ),
        };
        assert.deepStrictEqual(await bothWays(over(day), filled(ring)), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has one cell in another colour told of by itself in a grid of four",
      async () => {
        const one = {
          cell: chosenIn([0], "border-color:#ef4444;position:relative"),
        };
        assert.deepStrictEqual(await said(over(), over(one)), [
          `1. *C0* (c0): border ${GREY} → ${RED}`,
        ]);
        assert.deepStrictEqual(await said(filled(), over(one)), [
          `1. *C0* (c0): border ${GREY} → ${RED}`,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has both told of where the other of two is chosen",
      async () => {
        const two = (at: number): Grid => ({ cell: chosenIn([at]), count: 2 });
        assert.deepStrictEqual(await said(sided(two(1)), filled(two(0))), [
          `1. *C0* (c0): border ${GREY} → ${BLUE}`,
          `2. *C1* (c1): border ${BLUE} → ${GREY}`,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the line told of for the grid where the first of two is chosen",
      async () => {
        const two = { cell: chosenIn([0]), count: 2 } satisfies Grid;
        const told = [`1. *Grid* (grid): border ${GREY} → ${RED}`];
        const red = filled({ ...two, line: "#ef4444" });
        assert.deepStrictEqual(await said(over(two), red), told);
        assert.deepStrictEqual(await said(sided(two), red), told);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is that grid whether the chosen one's border is inside it or over a line of 2 px, where both show a filled box",
      async () => {
        const border = "border:2px solid #2563eb;position:relative";
        const on = (css: string) =>
          filled({
            ...THREE,
            cell: chosenIn([1], `${border};${css}`),
            width: 2,
          });
        assert.deepStrictEqual(
          await bothWays(on("padding:10px"), on("margin:-2px")),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a box in the line's colour told of where it is laid over the chosen one",
      async () => {
        const on = { ...DAY, css: "position:relative" };
        const bar =
          '<div style="position:absolute;left:160px;top:10px;width:40px;height:24px;background:#d4d4d8"></div>';
        const told = [
          "1. *Grid* (grid): a box in it, 40×24 at 160, 10, fill #d4d4d8, is not in the design",
        ];
        assert.deepStrictEqual(
          await said(over(on), withMore(filled(on), bar)),
          told
        );
        assert.deepStrictEqual(
          await said(sided(on), withMore(filled(on), bar)),
          told
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a ring told of on the cell beside the chosen one, where both show a filled box",
      async () => {
        const two = (css = ""): Grid => ({
          cell: (i) => (i ? css : `${CHOSEN};margin:-1px`),
          count: 2,
        });
        assert.deepStrictEqual(
          await said(
            filled(two()),
            filled(two("box-shadow:inset 0 0 0 2px #2563eb"))
          ),
          ["1. *C1* (c1): border none → 2 #2563eb"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a list answered whose rows are boxes with a wide line, the first and the last of them chosen",
      async () => {
        const list = {
          across: 1,
          cell: chosenIn([0, 3]),
          columns: "1fr",
          count: 4,
          width: 2,
        } satisfies Grid;
        const design = inBoxes(list);
        const build = gridOf(
          list,
          "padding:2px 0 0 2px",
          cellsOf(list, () => "border:2px solid #d4d4d8;margin:-2px 0 0 -2px")
        );
        assert.deepStrictEqual(await said(design, build), [
          "1. *C0* (c0): border 2 #d4d4d8 → none",
          "2. *C1* (c1) and 1 more like it (c2): border none → 2 #d4d4d8",
          "3. *Grid* (grid): a box in it, 396×48 at 2, 140: border 2 #d4d4d8 → 1 #2563eb",
          "4. *Grid* (grid): a box in it, 396×48 at 2, 140: size 396×48 → 398×46",
          "5. *C1* (c1): inset top 12 → 14",
          "6. *C2* (c2): inset top 12 → 14",
        ]);
      },
      BROWSER_TIMEOUT
    );

    const HAS_FILL = "*Grid* (grid): fill none → #d4d4d8";
    const HAS_NONE = "*Grid* (grid): fill #d4d4d8 → none";
    /** Lays cells out as cards on a panel. */
    const ON_PANEL = "gap:12px;padding:12px;background:#e4e4e7";
    it.each<[string, string, string, readonly string[]]>([
      [
        "a wider gap",
        sided({}, ""),
        gridOf({}, "gap:12px;background:#d4d4d8", cellsOf({})),
        [
          "1. *C0* (c0): border 1 #d4d4d8 → none",
          "   - follows from it: *Grid* (grid): gap 0 → 12",
          "2. *C1* (c1) and 1 more like it (c2): border 1 #d4d4d8 → none",
          `3. ${HAS_FILL}`,
        ],
      ],
      [
        "a place left empty",
        over({ columns: "repeat(3, 1fr)", count: 5 }),
        filled({ columns: "repeat(3, 1fr)", count: 5 }),
        [
          "1. *C0* (c0) and 4 more like it (c1, c2, c3, c4): border 1 #d4d4d8 → none",
          `2. ${HAS_FILL}`,
        ],
      ],
      [
        "a clear cell",
        over(),
        filled({ cell: (i) => (i === 3 ? "background:none" : "") }),
        [
          "1. *C0* (c0) and 3 more like it (c1, c2, c3): border 1 #d4d4d8 → none",
          "2. *Grid* (grid): fill #ffffff → #d4d4d8",
        ],
      ],
      [
        "a line that is not the same between any of its cells",
        filled(),
        over({
          cell: (i) =>
            `border-color:${["#ef4444", "#22c55e", "#2563eb", "#d4d4d8"][i]}`,
        }),
        [
          "1. *C0* (c0): border none → 1 #ef4444",
          "   - follows from it: *Grid* (grid): gap 1 → -1",
          "2. *C1* (c1): border none → 1 #22c55e",
          "3. *C2* (c2): border none → 1 #2563eb",
          "4. *C3* (c3): border none → 1 #d4d4d8",
          `5. ${HAS_NONE}`,
        ],
      ],
      [
        "most of its cells with a border of their own",
        over({ ...THREE, cell: chosenIn([0, 1, 2, 3]) }),
        filled({ ...THREE, cell: chosenIn([0, 1, 2, 3]) }),
        [
          "1. *C4* (c4) and 1 more like it (c5): border 1 #d4d4d8 → none",
          `2. ${HAS_FILL}`,
        ],
      ],
      [
        "most of its cells with a ring",
        over({ ...THREE, cell: chosenIn([0, 1, 2, 3]) }),
        filled({
          ...THREE,
          cell: chosenIn(
            [0, 1, 2, 3],
            "position:relative;box-shadow:inset 0 0 0 1px #2563eb"
          ),
        }),
        [
          "1. *C4* (c4) and 1 more like it (c5): border 1 #d4d4d8 → none",
          `2. ${HAS_FILL}`,
        ],
      ],
      [
        "a chosen cell larger than its place",
        over({ ...THREE, cell: chosenIn() }),
        filled({ ...THREE, cell: chosenIn([1], `${CHOSEN};margin:-5px`) }),
        [
          "1. *C0* (c0): border 1 #d4d4d8 → none",
          "   - follows from it: *Grid* (grid): inset top 0 → -4",
          "2. *C2* (c2) and 3 more like it (c3, c4, c5): border 1 #d4d4d8 → none",
          `3. ${HAS_FILL}`,
        ],
      ],
      [
        "cards with a border each",
        gridOf(
          THREE,
          ON_PANEL,
          cellsOf(THREE, () => AROUND)
        ),
        gridOf(
          THREE,
          ON_PANEL,
          cellsOf(THREE, () => "border:1px solid #ef4444")
        ),
        [
          "1. *C0* (c0) and 5 more like it (c1, c2, c3, c4, c5): border 1 #d4d4d8 → 1 #ef4444",
        ],
      ],
      [
        "cards with a border each, one of them chosen",
        gridOf(
          THREE,
          ON_PANEL,
          cellsOf(THREE, () => AROUND)
        ),
        gridOf(
          DAY,
          ON_PANEL,
          cellsOf(DAY, () => AROUND)
        ),
        ["1. *C1* (c1): border 1 #d4d4d8 → 1 #2563eb"],
      ],
      [
        "a line that some of its cells have not",
        filled(),
        over({ cell: (i) => (i === 0 ? "border-color:transparent" : "") }),
        [
          "1. *C1* (c1): border none → 1 #d4d4d8",
          "   - follows from it: *Grid* (grid): gap 1 → -1",
          "2. *C2* (c2) and 1 more like it (c3): border none → 1 #d4d4d8",
          `3. ${HAS_NONE}`,
        ],
      ],
      [
        "cards on a panel",
        gridOf({}, ON_PANEL, cellsOf({})),
        gridOf({}, "gap:12px;padding:12px;background:#ccfbf1", cellsOf({})),
        ["1. *Grid* (grid): fill #e4e4e7 → #ccfbf1"],
      ],
      [
        "the same grid on both sides",
        filled(),
        filled({ line: "#ef4444" }),
        ["1. *Grid* (grid): fill #d4d4d8 → #ef4444"],
      ],
    ])(
      "is a box with a fill, not a line: %s",
      async (_, drawn, built, lines) => {
        assert.deepStrictEqual(await said(drawn, built), lines);
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)(
  "the space beside the words of a card",
  () => {
    it(
      "is told of once where another box pads them by less",
      async () => {
        const words = (css: string) =>
          `<div style="${css}"><p data-ed-node="hint" style="margin:0;font:14px/20px sans-serif">Berth log</p></div>`;
        const sheet = (css: string, inside: string) =>
          `<section data-ed-node="box" style="box-sizing:border-box;width:240px;border:1px solid #e4e4e7;background:#ffffff;${css}">${inside}</section>`;
        assert.deepStrictEqual(
          (
            await against(
              sheet("padding:12px", words("")),
              unnamed(sheet("", words("padding:12px 8px")))
            )
          ).slice(1),
          ["1. *Box* (box): inset left 13 → 9"]
        );
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)("a text nobody sees", () => {
  const FACE = "margin:0;font:14px/20px sans-serif";
  const EDGE = "border:1px solid #e4e4e7;border-radius:8px";
  const RULES = `<p data-ed-node="rules" style="${FACE};padding:0 12px 12px">Keep a light on at night</p>`;
  const FOOT = `<p data-ed-node="foot" style="${FACE};margin-top:16px">Quay office</p>`;
  const MISSING =
    '1. Text "Keep a light on at night" is missing (*Rules* (rules))';
  const LAYERS: DesignLayers = {
    foot: { name: "Foot", type: "text" },
    inner: { name: "Inner", type: "column" },
    rules: { name: "Rules", type: "text" },
  };
  /** A page 1440 by 900 px holding `inside` under a heading, its body drawn as `css` says. */
  const page = (inside: string, css = "") =>
    recorded(
      `<!doctype html><body class="ed-host" style="margin:0;${css}"><div data-ed-node="root" style="position:relative;box-sizing:border-box;width:1440px;min-height:900px;padding:24px"><h1 data-ed-node="title" style="margin:0 0 16px;font:700 24px/36px sans-serif">Moorings</h1>${inside}</div></body>`,
      undefined
    );
  /** What the check says of a build drawing `built`, its body as `css` says, for `drawn`. */
  const said = async (drawn: string, built: string, css = "") =>
    reported(await page(drawn), await page(unnamed(built), css), LAYERS);
  const listed = async (drawn: string, built: string, css = "") =>
    (await said(drawn, built, css)).slice(1);
  const missedIn = async (drawn: string, built: string, css = "") =>
    (await listed(drawn, built, css)).filter((x) => x.includes("is missing"));
  /** A section 600 px wide drawn as `css` says: its title, and `inside` under it. */
  const section = (inside: string, css = EDGE) =>
    `<div data-ed-node="card" style="width:600px;${css}"><div data-ed-node="hint" style="${FACE};padding:8px 12px">Berth rules</div>${inside}</div>${FOOT}`;
  const folded = `<div style="height:0;overflow:hidden">${RULES}</div>`;
  const FOLDS: [string, string][] = [
    ["a box 0 px high", folded],
    [
      "a grid row of 0fr",
      `<div style="display:grid;grid-template-rows:0fr"><div style="min-height:0;overflow:hidden">${RULES}</div></div>`,
    ],
    [
      "a closed details",
      `<details style="height:0"><summary style="display:none"></summary>${RULES}</details>`,
    ],
  ];
  /** A panel 300 by 200 px, placed as `css` says, holding the rules. */
  const panel = (css: string, inside = RULES) =>
    `<div style="box-sizing:border-box;height:200px;width:300px;padding:24px;background:#ffffff;${EDGE};${css}">${inside}</div>`;
  /** Boxes 120 px wide in a row, in one 240 px wide drawn as `css` says. */
  const rail = (css: string, moved = "") =>
    `<div data-ed-node="group" style="width:240px;${css}"><div style="display:flex;width:max-content;${moved}">${[
      "Anchor",
      "Beacon",
      "Cleat",
      "Dinghy",
    ]
      .map(
        (name, k) =>
          `<span data-ed-node="day${k}" style="${FACE};flex:none;width:120px">${name}</span>`
      )
      .join("")}</div></div>${FOOT}`;

  it.each(FOLDS)(
    "is not one the build adds: a section closed in %s",
    async (_, fold) => {
      assert.deepStrictEqual(await listed(section(""), section(fold)), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["on the left", "position:fixed;top:0;left:0;transform:translateX(-100%)"],
    ["on the right", "position:fixed;top:0;right:0;transform:translateX(100%)"],
    ["past the right, where the page scrolls", "position:absolute;left:1440px"],
    ["above", "position:absolute;left:0;top:-200px"],
    ["under the window", "position:fixed;left:0;top:100%"],
    [
      "under the window, its text in a list that scrolls",
      "position:fixed;left:0;top:100%",
      `<div style="height:80px;overflow-y:auto">${RULES}</div>`,
    ],
    [
      "where the page scrolls to it, its text in a list that scrolls",
      "position:absolute;left:1440px",
      `<div style="height:80px;overflow-y:auto">${RULES}</div>`,
    ],
  ])(
    "is not one the build adds: a panel waiting outside the page, %s",
    async (_, css, inside = RULES) => {
      assert.deepStrictEqual(await listed(FOOT, FOOT + panel(css, inside)), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([...FOLDS, ["nothing at all", ""]])(
    "is missing where the design shows it, and is the only line: closed in %s",
    async (_, fold) => {
      assert.deepStrictEqual(await listed(section(RULES), section(fold)), [
        MISSING,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "waits on the left",
      "position:absolute;left:0;top:300px",
      "transform:translateX(-110%)",
    ],
    [
      "waits under the window",
      "position:fixed;left:0;bottom:0",
      "transform:translateY(100%)",
    ],
  ])(
    "is missing where the design shows its panel, which %s",
    async (_, at, away) => {
      assert.deepStrictEqual(
        await listed(FOOT + panel(at), FOOT + panel(`${at};${away}`)),
        [MISSING]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is missing where its section is closed and only its colour is changing",
    async () => {
      const glowing = `<style>@keyframes glow { from { background-color:#fff } to { background-color:#fef08a } }</style>${section(folded.replace('style="', 'style="animation:glow 99s;'))}`;
      assert.deepStrictEqual(await listed(section(RULES), glowing), [MISSING]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is missing where its section is closed and all the page is moving",
    async () => {
      const moving = `<style>@keyframes rise { from { transform:none } to { transform:translateY(.1px) } }</style><div style="animation:rise 99s">${section(folded)}</div>`;
      assert.deepStrictEqual(await listed(section(RULES), moving), [MISSING]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "leaves the box around it compared with the design's own",
    async () => {
      const wide = `padding:8px;${EDGE}`;
      const red = wide.replace("#e4e4e7", "#dc2626");
      assert.deepStrictEqual(
        await listed(section("", wide), section(folded, red)),
        ["1. *Card* (card): border 1 #e4e4e7 → 1 #dc2626"]
      );
      assert.deepStrictEqual(
        await listed(section(RULES), section(folded, "")),
        [
          MISSING,
          "   - follows from it: *Card* (card): size 602×70 → 600×36",
          "2. *Card* (card): border 1 #e4e4e7 → none",
          "3. *Card* (card): radius 8 → 0",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  const inner = `<div data-ed-node="inner" style="height:0;overflow:hidden">${RULES}</div>`;
  const details = `<details data-ed-node="inner" style="height:0"><summary style="display:none"></summary>${RULES}</details>`;
  it.each([
    ["the build keeps it too", inner, folded],
    ["the build has none", inner, ""],
    ["the build has none for a closed details", details, ""],
    ["the build shows it", inner, RULES],
    ["the build shows it for a closed details", details, RULES],
  ])(
    "is found with all the design's layers, its own hidden as well: %s",
    async (_, drawn, built) => {
      assert.deepStrictEqual(await said(section(drawn), section(built)), [
        "No differences. 7 of 7 layers found in the build (100%).",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "does not make its box one that is found, where the box is seen",
    async () => {
      const close = `<div data-ed-node="btn" style="width:40px;height:40px;background:#dc2626;overflow:hidden;text-indent:-9999px">Close</div>`;
      const [score, line] = await said(close + FOOT, FOOT);
      assert.include(score, "3 of 4 layers found in the build (75%)");
      assert.include(line, "(btn) is missing");
    },
    BROWSER_TIMEOUT
  );

  it(
    "is no text its box cuts short, which is compared as any other",
    async () => {
      const name = (css: string) =>
        `<p data-ed-node="hint" style="${FACE};width:120px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;${css}">Harbour master of the <b data-ed-node="rules" style="font-weight:400">northern quays</b></p>${FOOT}`;
      assert.deepStrictEqual(
        await listed(name(""), name("letter-spacing:.1em")),
        await listed(
          name("").replaceAll("hidden", "visible"),
          name("letter-spacing:.1em").replaceAll("hidden", "visible")
        )
      );
      assert.deepStrictEqual(await listed(name(""), name("color:#dc2626")), [
        '1. Text "Harbour master of the" (hint): colour #000000 → #dc2626',
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["drawn whole", "", "overflow-x:auto"],
    ["cut", "overflow:hidden", "overflow-x:auto"],
    ["that scrolls", "overflow-x:auto", "overflow-x:auto"],
  ])(
    "is no row of a list a person scrolls, whose design is one %s",
    async (_, drawn, built) => {
      assert.deepStrictEqual(await listed(rail(drawn), rail(built)), []);
      assert.deepStrictEqual(
        await listed(rail(drawn), rail(built).replace("Beacon", "Buoy")),
        ['1. Text "Beacon" → "Buoy" (day1)']
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is one a slider leaves out, which the design cuts as well",
    async () => {
      const cut = rail("overflow:hidden");
      const shown = cut.replace(/<span data-ed-node="day[23]".*?<\/span>/g, "");
      assert.deepStrictEqual(await listed(cut, shown), []);
    },
    BROWSER_TIMEOUT
  );

  /** The rules at `top` in a page's column, out of its flow. */
  const placed = (top: number) =>
    `<div style="position:absolute;left:24px;top:${top}px">${RULES}</div>`;
  const line = (inside: string, css = "") =>
    `<p data-ed-node="hint" style="${FACE};width:150px;overflow:hidden;${css}">${inside}</p>${FOOT}`;
  const cut = "white-space:nowrap";
  const wide = "letter-spacing:.3em";
  const badge = `Harbour master <span data-ed-node="rules" style="display:inline-block">north</span>`;
  const tag = `Harbour master <span style="display:inline-flex"><span data-ed-node="rules">north</span></span>`;
  const clamped = (css: string) =>
    `<div style="width:150px;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;${css}"><p data-ed-node="hint" style="${FACE}">Harbour master</p><p data-ed-node="rules" style="${FACE}">South quay</p></div>`;
  it.each([
    [
      "words that are moving",
      section(RULES),
      `<style>@keyframes open { from { height:0 } to { height:.1px } }</style>${section(folded.replace("height:0", "height:0;animation:open 99s"))}`,
    ],
    [
      "words that wait to be moved into their line",
      `<div style="overflow:hidden">${RULES}</div>${FOOT}`,
      `<div style="overflow:hidden"><div style="transform:translateY(100%)">${RULES}</div></div>${FOOT}`,
    ],
    [
      "words of a popover that is open over the box it is written in",
      FOOT + placed(200),
      `${FOOT}<div style="position:absolute;inset:0 0 auto;height:40px;overflow:hidden"><div popover style="position:absolute;inset:200px auto auto 24px;margin:0;border:0;padding:0">${RULES}</div></div><script>document.querySelector("[popover]").showPopover()</script>`,
    ],
    [
      "words of a details its styles hold open",
      section(RULES),
      `<style>details::details-content { content-visibility:visible }</style>${section(`<details><summary style="display:none"></summary>${RULES}</details>`)}`,
    ],
    [
      "the end of a line its box cuts, in a wider face",
      line(badge, cut),
      line(badge, `${cut};${wide}`),
    ],
    [
      "the end of a line cut short, in a wider face",
      line(tag, `${cut};text-overflow:ellipsis`),
      line(tag, `${cut};text-overflow:ellipsis;${wide}`),
    ],
    [
      "the last of a text cut to its first lines, in a wider face",
      clamped(""),
      clamped(wide),
    ],
  ])(
    "is none of these: %s",
    async (_, drawn, built) => {
      assert.deepStrictEqual(await listed(drawn, built), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "is not what they are placed in",
      "display:flow-root;height:0",
      "overflow:hidden",
    ],
    ["only cuts across", "position:relative;height:0", "overflow-x:clip"],
    [
      "still shows what is in its margin",
      "position:relative;height:190px",
      "overflow:clip;overflow-clip-margin:80px",
    ],
  ])(
    "is none that stands out of a box which %s",
    async (_, box, hiding) => {
      const built = (css: string) =>
        `<div style="${css}">${placed(200)}</div>${FOOT}`;
      const drawn = FOOT + placed(200);
      assert.deepStrictEqual(
        await listed(drawn, built(`${box};${hiding}`)),
        await listed(drawn, built(box))
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is none under the first screen, of a page that is not scrolled for now",
    async () => {
      const tall = `<div style="height:1200px"></div>${FOOT}`;
      assert.deepStrictEqual(
        await listed(tall, tall.replace("Quay", "Pier"), "overflow:hidden"),
        ['1. Text "Quay office" → "Pier office" (foot)']
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is none past the right of a page whose body is what scrolls",
    async () => {
      const own = "<style>html { overflow:hidden }</style>";
      const past = placed(200).replace("left:24px", "left:1600px");
      assert.deepStrictEqual(
        await listed(
          own + FOOT + placed(200),
          own + FOOT + past,
          "height:100vh;overflow:auto"
        ),
        ["1. *Page* (root): inset left 36 → 1612"]
      );
    },
    BROWSER_TIMEOUT
  );

  /** A list 80 px high that scrolls both ways, as `css` says, and what is `aside` in it. */
  const scroller = (aside: string, css = "") =>
    `<div style="position:relative;width:300px;height:80px;overflow:auto;${css}"><div style="width:900px;height:400px"></div><div style="position:absolute;width:200px;${aside}">${RULES}</div></div>${FOOT}`;
  it.each([
    ["left of its start", scroller("top:0;left:-400px")],
    ["above its start", scroller("top:-200px;left:0")],
    [
      "right of its start, read from the right",
      scroller("top:0;right:-400px", "direction:rtl"),
    ],
  ])(
    "is not one the build adds: where no list that scrolls gets to, %s",
    async (_, built) => {
      const empty = built.replace(RULES, "");
      assert.deepStrictEqual(await listed(empty, built), []);
    },
    BROWSER_TIMEOUT
  );

  const back = (left: number, top: number) =>
    `<script>document.querySelector(".list").scrollTo(${left}, ${top})</script>`;
  const list = (aside: string, css = "") =>
    scroller(aside, css).replace("<div", '<div class="list"');
  it.each([
    ["scrolled past it across", list("top:0;left:0") + back(500, 0)],
    ["scrolled past it down", list("top:0;left:0") + back(0, 300)],
    [
      "read from the right and scrolled past it",
      list("top:0;right:0", "direction:rtl") + back(-500, 0),
    ],
    [
      "that starts at its end",
      `<div style="display:flex;flex-direction:column-reverse;width:300px;height:80px;overflow:auto"><div style="flex:none;height:400px"></div>${RULES}</div>${FOOT}`,
    ],
  ])(
    "is one the build adds, in a list %s",
    async (_, built) => {
      assert.include(
        (await listed(FOOT, built)).join("\n"),
        "is not in the design"
      );
    },
    BROWSER_TIMEOUT
  );

  const upside = "scale:1 -1";
  it.each([
    ["drawn upside down", `<div style="${upside}">${RULES}</div>`],
    [
      "drawn upside down, in a box of its own that scrolls",
      `<div style="${upside}"><div style="overflow:auto">${RULES}</div></div>`,
    ],
  ])(
    "is none a person scrolls up to in a list %s",
    async (_, last) => {
      const css = "width:300px;height:80px;overflow:auto";
      const drawn = `<div style="display:flex;flex-direction:column-reverse;${css}"><div style="flex:none;height:200px"></div>${RULES}</div>${FOOT}`;
      const built = `<div style="${upside};${css}"><div style="height:200px"></div>${last}</div>${FOOT}`;
      assert.deepStrictEqual(await missedIn(drawn, built), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is none a person scrolls back to in a list drawn larger",
    async () => {
      const drawn = `<div style="zoom:1.5">${list("top:0;left:0")}</div>`;
      assert.deepStrictEqual(await missedIn(drawn, drawn + back(0, 300)), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "is laid out from its end",
      "display:flex;flex-direction:row-reverse",
      placed(200).replace("left:24px", "left:-400px"),
    ],
    [
      "is narrower than the window",
      "width:600px;margin:0 auto",
      placed(200).replace("left:24px", "left:1100px"),
    ],
  ])(
    "is none of a page whose body is what scrolls, and %s",
    async (_, css, past) => {
      const own = "<style>html { overflow:hidden }</style>";
      assert.deepStrictEqual(
        await missedIn(
          FOOT + placed(200),
          own + FOOT + past,
          `height:100vh;overflow:auto;${css}`
        ),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  /** A field that says the rules, placed as `css` says. */
  const field = (css: string) =>
    `<input data-ed-node="rules" value="Berth 4" style="${FACE};box-sizing:border-box;width:200px;height:36px;padding:0;border:0;${css}">`;
  it.each([
    ["itself", field("position:fixed;left:24px;top:100vh")],
    [
      "in a panel",
      `<div style="position:fixed;left:24px;top:100vh">${field("")}</div>`,
    ],
  ])(
    "is missing where a field that says it waits under the window, %s",
    async (_, built) => {
      const at = "position:absolute;left:24px;top:200px";
      assert.include(
        (await listed(FOOT + field(at), FOOT + built)).join("\n"),
        "is missing"
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is none a field says under the first screen, where the page scrolls to it",
    async () => {
      const at = "position:absolute;left:24px;top:1600px";
      assert.deepStrictEqual(
        await listed(FOOT + field(at), FOOT + field(at)),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is none past the left of a page that is read from the right, which scrolls there",
    async () => {
      const rtl = "<style>body { direction:rtl }</style>";
      const inside = placed(200).replace(
        "left:24px",
        "direction:ltr;width:300px;left:24px"
      );
      const past = inside.replace("left:24px", "left:-400px");
      assert.deepStrictEqual(
        await listed(rtl + FOOT + inside, rtl + FOOT + past),
        ["1. *Page* (root): inset left 24 → -400"]
      );
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)(
  "a box and the text that fills it",
  () => {
    const FACE = "box-sizing:border-box;margin:0;font:14px/20px sans-serif";
    const CORNERS = "border-radius:8px";
    const EDGE = `border:1px solid #d4d4d8;${CORNERS}`;
    const FILL = `background:#f4f4f5;${CORNERS}`;
    const RED = EDGE.replace("#d4d4d8", "#dc2626");
    const SPACE = `<div style="height:6px"></div>`;
    const LAYERS: DesignLayers = {
      card: { name: "Card", type: "instance" },
      foot: { name: "Foot", type: "text" },
      q: { name: "Question", type: "text" },
    };
    /** The card's title, 12 px from its edges but for what `css` says. */
    const title = (css = "") =>
      `<p data-ed-node="q" style="${FACE};padding:12px;${css}">How deep is it?</p>`;
    /** A card 300 px wide drawn as `css` says, a line of text under it. */
    const box = (css: string, inside = title()) =>
      `<div data-ed-node="card" style="box-sizing:border-box;width:300px;${css}">${inside}</div><p data-ed-node="foot" style="${FACE};margin-top:16px">Quay office</p>`;
    /** The same card and its title built as one element drawn as `css` says. */
    const one = (css: string) =>
      box("", title(`width:300px;${css}`)).replaceAll(/<\/?div[^>]*>/g, "");
    /** The card of `drawn`, without the line of text under it, in a box drawn as `css` says. */
    const within = (css: string, drawn: string) => {
      const foot = drawn.indexOf('<p data-ed-node="foot"');
      return `<div style="${css}">${drawn.slice(0, foot)}</div>${drawn.slice(foot)}`;
    };
    const page = (inside: string) =>
      recorded(
        `<!doctype html><body class="ed-host" style="margin:0"><div data-ed-node="root" style="box-sizing:border-box;width:1440px;min-height:900px;padding:24px">${inside}</div></body>`,
        undefined
      );
    /** What the check lists of a build drawing `built` for `drawn`. */
    const listed = async (drawn: string, built: string) =>
      reported(await page(drawn), await page(unnamed(built)), LAYERS).slice(1);

    it.each([
      ["an empty box", EDGE, SPACE, ["1. *Card* (card): inset bottom 13 → 19"]],
      [
        "a section closed to its first pixels",
        EDGE,
        `<div style="height:4px;overflow:hidden"><p style="${FACE}">Ask the harbour</p></div>`,
        ["1. *Card* (card): inset bottom 13 → 17"],
      ],
      [
        "a bar of colour",
        EDGE,
        `<div style="height:4px;background:#22c55e"></div>`,
        [
          "1. *Card* (card): a box in it, 298×4 at 1, 45, fill #22c55e, is not in the design",
          "   - follows from it: *Card* (card): inset bottom 13 → 17",
        ],
      ],
      [
        "an empty box, the card with a fill",
        FILL,
        SPACE,
        ["1. *Card* (card): inset bottom 12 → 18"],
      ],
    ])(
      "is told of what is under the text on the box alone: %s",
      async (_, css, under, told) => {
        assert.deepStrictEqual(
          await listed(box(css), box(css, title() + under)),
          told
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["no line", EDGE, "", ["border 1 #d4d4d8 → none", "radius 8 → 0"]],
      ["another colour", EDGE, RED, ["border 1 #d4d4d8 → 1 #dc2626"]],
      [
        "a wider line",
        EDGE,
        EDGE.replace("1px", "2px"),
        ["border 1 #d4d4d8 → 2 #d4d4d8"],
      ],
      ["square corners", EDGE, EDGE.replace(CORNERS, ""), ["radius 8 → 0"]],
      ["no fill", FILL, "", ["fill #f4f4f5 → none", "radius 8 → 0"]],
      [
        "another fill",
        FILL,
        FILL.replace("#f4f4f5", "#bfdbfe"),
        ["fill #f4f4f5 → #bfdbfe"],
      ],
    ])(
      "is told of the box's looks on the box, once: %s",
      async (_, css, built, told) => {
        const lines = await listed(box(css), box(built, title() + SPACE));
        assert.deepStrictEqual(
          lines.filter((line) => !line.includes("inset bottom")),
          told.map((what, k) => `${k + 1}. *Card* (card): ${what}`)
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      [
        "in a wrapper of its own",
        box(EDGE),
        box(EDGE, `<div>${title()}</div>`),
      ],
      [
        "with its line as a ring",
        box(EDGE),
        box(
          `box-shadow:inset 0 0 0 1px #d4d4d8;${CORNERS}`,
          title("padding:13px")
        ),
      ],
      [
        "with its fill on the text and its line around it",
        box(`${EDGE};background:#f4f4f5`),
        box(EDGE, title("background:#f4f4f5;border-radius:7px")),
      ],
      [
        "with its padding, drawn on the text, on the box",
        box(EDGE),
        box(`${EDGE};padding:12px`, title("padding:0")),
      ],
      [
        "with its padding, drawn on the box, on the text",
        box(`${EDGE};padding:12px`, title("padding:0")),
        box(EDGE),
      ],
    ])(
      "is the box and the text a build draws another way: %s",
      async (_, drawn, built) => {
        assert.deepStrictEqual(await listed(drawn, built), []);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["the card and its text one element", one(EDGE), []],
      ["the same with a fill", one(FILL), [], FILL],
      [
        "the same in a wrapper as wide as the page",
        one(EDGE).replace("<p", "<div><p").replace("</p>", "</p></div>"),
        [],
      ],
      [
        "one element with another line",
        one(RED),
        ["1. *Card* (card): border 1 #d4d4d8 → 1 #dc2626"],
      ],
      [
        "one element with no line",
        one("padding:13px"),
        [
          "1. *Card* (card): border 1 #d4d4d8 → none",
          "2. *Card* (card): radius 8 → 0",
        ],
      ],
      [
        "one element with its line as a ring around it",
        within(
          "padding:1px",
          one("width:298px;border-radius:7px;box-shadow:0 0 0 1px #d4d4d8")
        ),
        [],
      ],
    ])(
      "is held to the one element a build draws both with: %s",
      async (_, built, told, css = EDGE) => {
        assert.deepStrictEqual(await listed(box(css), built), told);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["right", one(`${EDGE};background:#f4f4f5`), []],
      [
        "in another fill",
        one(`${EDGE};background:#bfdbfe`),
        ["1. *Question* (q): fill #f4f4f5 → #bfdbfe"],
      ],
      [
        "with no line",
        one(`padding:13px;${CORNERS};background:#f4f4f5`),
        ["1. *Card* (card): border 1 #d4d4d8 → none"],
      ],
      [
        "with more padding",
        one(`padding:16px;${EDGE};background:#f4f4f5`),
        [
          "1. *Card* (card): inset top 13 → 17",
          "2. *Card* (card): inset bottom 13 → 17",
          "3. *Card* (card): inset left 13 → 17",
        ],
      ],
    ])(
      "is told of the fill of the text apart from its own line, both one element in the build: %s",
      async (_, built, told) => {
        const drawn = box(EDGE, title("background:#f4f4f5;border-radius:7px"));
        assert.deepStrictEqual(await listed(drawn, built), told);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["the padding on the frame", "padding:12px", "padding:0"],
      ["the padding on the text", "", ""],
    ])(
      "is one element with the text and a bare frame between them: %s",
      async (_, frame, words) => {
        const drawn = box(EDGE, `<div style="${frame}">${title(words)}</div>`);
        assert.deepStrictEqual(await listed(drawn, one(EDGE)), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the space beside words at its right measured there",
      async () => {
        const drawn = box(EDGE, title("text-align:right"));
        const built = box(EDGE, title("text-align:right;padding-right:20px"));
        assert.deepStrictEqual(await listed(drawn, built), [
          "1. *Card* (card): inset right 13 → 21",
        ]);
      },
      BROWSER_TIMEOUT
    );

    describe.each([
      ["a line", "border:1px solid #d4d4d8;border-radius:12px"],
      ["a fill", "background:#f4f4f5;border-radius:12px"],
    ])("close in a panel with %s", (_, look) => {
      const panel = (pad: number, inside: string) =>
        within(
          `box-sizing:border-box;width:340px;padding:${pad}px;${look}`,
          inside
        );

      it.each([2, 6])(
        "is one element with its text: %i px in",
        async (pad) => {
          const drawn = panel(pad, box(EDGE));
          assert.deepStrictEqual(
            await listed(drawn, panel(pad, one(EDGE))),
            []
          );
        },
        BROWSER_TIMEOUT
      );

      it.each([
        [2, "two elements", box("", title("padding:13px"))],
        [2, "one element", one("padding:13px")],
        [6, "two elements", box("", title("padding:13px"))],
        [6, "one element", one("padding:13px")],
      ])(
        "is told of its lost line on itself: %i px in, as %s",
        async (pad, _built, built) => {
          const drawn = panel(pad, box(EDGE));
          assert.deepStrictEqual(await listed(drawn, panel(pad, built)), [
            "1. *Card* (card): border 1 #d4d4d8 → none",
            "2. *Card* (card): radius 8 → 0",
          ]);
        },
        BROWSER_TIMEOUT
      );
    });
  }
);

describe.skipIf(CHROME === undefined)(
  "the space under a text on several lines",
  () => {
    const FACE = "box-sizing:border-box;margin:0;font:14px/20px sans-serif";
    const SPACE = "padding:12px";
    const MORE = "padding:12px 12px 52px";
    const LAYERS: DesignLayers = {
      act: { name: "Action", type: "instance" },
      body: { name: "Body", type: "instance" },
      card: { name: "Card", type: "instance" },
      foot: { name: "Foot", type: "text" },
      grid: { name: "Grid", type: "instance" },
      other: { name: "Other", type: "instance" },
      q: { name: "Question", type: "text" },
      r: { name: "Reply", type: "text" },
      row: { name: "Row", type: "row" },
      s: { name: "Sounding", type: "text" },
      third: { name: "Third", type: "instance" },
    };
    /** Three lines in a card 300 px wide. */
    const WORDS =
      "The harbour is deep enough for boats that draw up to three metres at the lowest tide, and the pilot comes out to meet them.";
    const LONG = `${WORDS} ${WORDS}`;
    const text = (css = "", words = WORDS, id = "q") =>
      `<p data-ed-node="${id}" style="${FACE};${css}">${words}</p>`;
    const framed = (css = SPACE, inside = text(), id = "card") =>
      `<div data-ed-node="${id}" style="box-sizing:border-box;width:300px;border:1px solid #d4d4d8;${css}">${inside}</div>`;
    const other = (css = SPACE, words = LONG) =>
      framed(css, text("", words, "r"), "other");
    /** A text that ends in a link so many px wide. */
    const linked = (width: number) =>
      text(
        "",
        `${WORDS.replace(" comes out to meet them", "")} <a data-ed-node="act" style="display:inline-flex;width:${width}px">Hours</a>`
      );
    const row = (inside: string, css = "display:flex;gap:16px", id = "row") =>
      `<div data-ed-node="${id}" style="${css}">${inside}</div>`;
    const CLAMP =
      "display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden";
    /** What the check lists of a build drawing `built` for `drawn`, a line of text under each. */
    const listed = async (drawn: string, built: string) => {
      const [design, build] = await Promise.all(
        [drawn, unnamed(built)].map((inside) =>
          recorded(
            `<!doctype html><body class="ed-host" style="margin:0"><div data-ed-node="root" style="box-sizing:border-box;width:1440px;min-height:900px;padding:24px">${inside}<p data-ed-node="foot" style="${FACE};margin-top:16px">Quay office</p></div></body>`,
            undefined
          )
        )
      );
      return reported(design ?? [], build ?? [], LAYERS).slice(1);
    };
    const TOLD = "1. *Card* (card): inset bottom 13 → 53";

    it.each([
      ["more padding", framed(), framed(MORE), TOLD],
      [
        "none",
        framed(),
        framed("padding:12px 12px 0"),
        "1. *Card* (card): inset bottom 13 → 1",
      ],
      [
        "an empty box under it",
        framed(),
        framed(SPACE, `${text()}<div style="height:40px"></div>`),
        TOLD,
      ],
      [
        "more padding of the text's own",
        framed(),
        framed("", text(MORE)),
        TOLD,
      ],
      [
        "more padding, the design's on the text",
        framed("", text(SPACE)),
        framed(MORE),
        TOLD,
      ],
      [
        "more padding, cut to two lines in both",
        framed(SPACE, text(CLAMP)),
        framed(MORE, text(CLAMP)),
        TOLD,
      ],
      [
        "more padding, a title over it",
        framed(SPACE, text("", "Depth", "r") + text()),
        framed(MORE, text("", "Depth", "r") + text()),
        TOLD,
      ],
      [
        "more padding, a short text beside it",
        framed(
          `${SPACE};display:flex;gap:8px`,
          text("flex:none", "Depth", "r") + text("flex:1")
        ),
        framed(
          `${MORE};display:flex;gap:8px`,
          text("flex:none", "Depth", "r") + text("flex:1")
        ),
        TOLD,
      ],
    ])(
      "is told of once, on the box: %s",
      async (_, drawn, built, told) => {
        assert.deepStrictEqual(await listed(drawn, built), [told]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of on the box that has it, not on those around it",
      async () => {
        const nested = (css: string) =>
          framed(SPACE, framed(`${css};width:auto`, text(), "body"));
        assert.deepStrictEqual(await listed(nested(SPACE), nested(MORE)), [
          "1. *Body* (body): inset bottom 13 → 53",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["the padding on the text", framed(), framed("", text(SPACE))],
      ["the padding on the box", framed("", text(SPACE)), framed()],
      [
        "a margin around it",
        framed(),
        framed("display:flow-root", text("margin:12px")),
      ],
      [
        "higher lines in less padding",
        framed(),
        framed("padding:10px 12px", text("line-height:24px")),
      ],
      ["a wider face", framed(), framed(SPACE, text("letter-spacing:.05px"))],
      [
        "a line break at its end",
        framed(),
        framed(SPACE, text("", `${WORDS}<br>`)),
      ],
      [
        "words cut to two lines another way",
        framed(SPACE, text(CLAMP)),
        framed(SPACE, text("max-height:40px;overflow:hidden")),
      ],
      [
        "a height of its own for words that scroll",
        framed(SPACE, text("max-height:50px;overflow:auto")),
        framed(SPACE, text("height:50px;overflow:auto")),
      ],
      [
        "a height that shows room under it",
        framed(`${SPACE};height:200px`),
        framed(`${SPACE};min-height:200px`),
      ],
    ])(
      "is none in a build with %s",
      async (_, drawn, built) => {
        assert.deepStrictEqual(await listed(drawn, built), []);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["a line more", framed(), framed(MORE, text("letter-spacing:1.5px"))],
      ["a line less", framed(), framed(MORE, text("letter-spacing:-2px"))],
      ["the lines the design cuts", framed(SPACE, text(CLAMP)), framed(MORE)],
      [
        "a link on a line of its own",
        framed(SPACE, linked(120)),
        framed(SPACE, linked(240)),
      ],
    ])(
      "is not compared where the build shows %s",
      async (_, drawn, built) => {
        assert.deepStrictEqual(await listed(drawn, built), []);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["on as many lines", 600, [TOLD]],
      ["on one more", 300, []],
    ])(
      "is compared at the widths where the build stands %s: %i px",
      async (_, width, told) => {
        const wide = (css: string, words = text()) =>
          framed(`${css};width:${width}px`, words);
        const built = wide(MORE, text("letter-spacing:1.5px"));
        assert.deepStrictEqual(await listed(wide(SPACE), built), told);
      },
      BROWSER_TIMEOUT
    );

    const GRID = "display:grid;grid-template-columns:300px 300px;gap:16px";
    const grown = `${SPACE};display:flex;flex-direction:column`;
    const body = `<div data-ed-node="body" style="flex:1">${text()}</div>`;
    const action = `<button data-ed-node="act" style="height:36px;padding:0 16px;border:0;font:14px/20px sans-serif">Moor</button>`;
    /** A card with a button at its foot, or an icon at its start. */
    const footed = framed(grown, body + action);
    const iconed = framed(
      `${SPACE};display:flex;gap:8px`,
      `<i style="flex:none;height:24px;width:24px;background:#18181b"></i>${body}`
    );
    const spaced = (inside: string) =>
      inside.replace('style="', 'style="margin-bottom:24px;');
    const HOLDS = "position:relative;padding-left:316px";
    const held = framed(`${SPACE};position:absolute;left:0;top:0;bottom:0`);
    /** A card that fills what a heading leaves of a column. */
    const column = (heading: string) =>
      `<div data-ed-node="row" style="display:flex;flex-direction:column;gap:16px;height:400px;width:300px">${heading}${framed(`${SPACE};flex:1`)}</div>`;
    /** A card with a button right under its words. */
    const ended = (css: string) =>
      framed(css, text("", LONG, "r") + action, "other");
    /** A card beside two, one under the other. */
    const tall = framed(`${SPACE};grid-row:span 2`);
    const third = framed(SPACE, text("", "Depth", "s"), "third");
    const wider = (inside = "") =>
      framed(grown, text("letter-spacing:1.5px", LONG, "r") + inside, "other");
    const PANELS = `${SPACE};display:flex;gap:16px;width:660px`;
    const shorter = framed(
      SPACE,
      text("letter-spacing:-1.2px", LONG, "r"),
      "other"
    );
    it.each([
      ["a card of a row", row(framed() + other()), row(framed() + other(MORE))],
      [
        "a card of a grid",
        row(framed() + other(), GRID),
        row(framed() + other(MORE), GRID),
      ],
      [
        "a card of a row, both as high in the design",
        row(framed() + other(SPACE, WORDS)),
        row(framed() + other(MORE, WORDS)),
      ],
      [
        "a card in a link of its own",
        row(`<div style="display:flex">${framed()}</div>${other()}`),
        row(`<div style="display:flex">${framed()}</div>${other(MORE)}`),
      ],
      [
        "what grows in a card, over a button",
        row(footed + other()),
        row(footed + other(MORE)),
      ],
      [
        "what stands beside an icon in a card",
        row(iconed + other()),
        row(iconed + other(MORE)),
      ],
      [
        "a card beside one with a button at its foot",
        row(framed() + ended(SPACE)),
        row(framed() + ended(MORE)),
      ],
      [
        "a card over two rows of a grid",
        row(tall + other() + third, GRID, "grid"),
        row(tall + other(MORE) + third, GRID, "grid"),
      ],
    ])(
      "is not told of where what is beside it sets the height: %s",
      async (_, drawn, built) => {
        assert.deepStrictEqual(await listed(drawn, built), [
          "1. *Other* (other): inset bottom 13 → 53",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["a card", row(framed() + other()), row(framed() + wider()), []],
      [
        "a card as high in the design",
        row(framed() + other(SPACE, WORDS)),
        row(
          framed() +
            framed(SPACE, text("letter-spacing:1.5px", WORDS, "r"), "other")
        ),
        [],
      ],
      [
        "a card beside one with a button at its foot",
        row(framed() + framed(grown, text("", LONG, "r") + action, "other")),
        row(framed() + wider(action)),
        [],
      ],
      [
        "what grows in a card",
        row(footed + other()),
        row(footed + wider()),
        [],
      ],
      [
        "what stands beside an icon",
        row(iconed + other()),
        row(iconed + wider()),
        [],
      ],
      [
        "a card that fills what is left of a column",
        column(text("", LONG, "r")),
        column(text("letter-spacing:1.5px", LONG, "r")),
        ["1. *Row* (row): inset top 136 → 156"],
      ],
      [
        "a card over two rows of a grid",
        row(tall + other() + third, GRID, "grid"),
        row(tall + wider() + third, GRID, "grid"),
        [],
      ],
      [
        "a card as high as its cell at least",
        row(`<div>${framed(`${SPACE};min-height:100%`)}</div>${other()}`, GRID),
        row(`<div>${framed(`${SPACE};min-height:100%`)}</div>${wider()}`, GRID),
        [],
      ],
      [
        "a card beside one with a margin under it",
        row(framed() + spaced(other())),
        row(framed() + spaced(wider())),
        [],
      ],
      [
        "a card whose words leave what is left under them",
        row(framed(grown, text("margin-bottom:auto")) + other()),
        row(framed(grown, text("margin-bottom:auto")) + wider()),
        [],
      ],
      [
        "a card held at its top and its bottom",
        row(held + other(), HOLDS),
        row(held + wider(), HOLDS),
        [],
      ],
      [
        "a card whose last margin shows under what is around it",
        row(
          framed("padding:12px 12px 0", text("margin-bottom:24px")) + other()
        ),
        row(
          framed(
            "padding:12px 12px 0",
            `<div>${text("margin-bottom:24px")}</div>`
          ) + wider()
        ),
        [],
      ],
      [
        "a text beside a panel, in one card",
        framed(PANELS, text("width:300px") + other()),
        framed(PANELS, text("width:300px") + shorter),
        [],
      ],
    ])(
      "is as the layout leaves it where a text by it has a line more or less: %s",
      async (_, drawn, built, told) => {
        assert.deepStrictEqual(await listed(drawn, built), told);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      [
        "so much more that it sets the height",
        framed("padding:12px 12px 152px") + other(),
        ["1. *Card* (card): inset bottom 13 → 153"],
      ],
      [
        "less, beside one with a line more",
        framed("padding:12px 12px 4px") + wider(),
        ["1. *Card* (card): inset bottom 13 → 5"],
      ],
      [
        "what the build adds under its text",
        framed(
          SPACE,
          `${text()}<i style="display:block;height:24px;width:24px;background:#18181b"></i>`
        ) + wider(),
        [
          "1. *Card* (card): a box in it, 24×24 at 13, 73, fill #18181b, is not in the design",
          "   - follows from it: *Card* (card): inset bottom 13 → 37",
        ],
      ],
    ])(
      "is told of as the card's own, without what the layout leaves there: %s",
      async (_, built, told) => {
        assert.deepStrictEqual(
          await listed(row(framed() + other()), row(built)),
          told
        );
      },
      BROWSER_TIMEOUT
    );

    const TALL = '<i style="flex:none;height:200px;width:80px"></i>';
    /** A card whose body, a box with a line, takes what is left of its height. */
    const bodied = (css: string) =>
      framed(
        `${css};display:flex;flex-direction:column`,
        framed(`${SPACE};width:auto;flex:1`, text(), "body")
      );
    it.each([
      ["more", MORE, TOLD],
      ["none", "padding:12px 12px 0", "1. *Card* (card): inset bottom 13 → 1"],
    ])(
      "is as seen under a box that grows in the card: %s",
      async (_, css, told) => {
        assert.deepStrictEqual(
          await listed(row(bodied(SPACE) + TALL), row(bodied(css) + TALL)),
          [told]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is the card's own where its styles hide what they draw under the text",
      async () => {
        const hiding = `<style>.hiding::after{content:"";display:none;height:40px}</style>${framed().replace("<div", '<div class="hiding"')}`;
        assert.deepStrictEqual(
          await listed(row(framed() + other()), row(hiding + wider())),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      [
        "a height of its own",
        row(framed() + other(SPACE, WORDS)),
        row(framed(`${SPACE};min-height:200px`) + other(SPACE, WORDS)),
        [],
      ],
      [
        "the height of its row, which the design leaves it without",
        row(framed() + TALL, "display:flex;gap:16px;align-items:flex-start"),
        row(framed() + TALL),
        ["   - follows from it: *Row* (row): inset bottom 114 → 0"],
      ],
      [
        "its row's height, beside one as high in the design",
        row(
          framed() + other(SPACE, WORDS) + TALL,
          "display:flex;gap:16px;align-items:flex-start"
        ),
        row(
          framed() +
            `<div style="align-self:flex-start">${other(SPACE, WORDS)}</div>` +
            TALL
        ),
        ["   - follows from it: *Row* (row): inset bottom 114 → 0"],
      ],
    ])(
      "is told of where the build gives a card %s",
      async (_, drawn, built, following) => {
        assert.deepStrictEqual(await listed(drawn, built), [
          "1. *Card* (card): inset bottom 13 → 127",
          ...following,
        ]);
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)("the space at the end of a stack", () => {
  const FACE = "box-sizing:border-box;margin:0;font:14px/20px sans-serif";
  const LAYERS: DesignLayers = {
    body: { name: "Body", type: "text" },
    box: { name: "Box", type: "box" },
    card: { name: "Card", type: "column" },
    day: { name: "Day", type: "text" },
    foot: { name: "Foot", type: "text" },
    icon: { name: "Icon", type: "box" },
    inner: { name: "Inner", type: "column" },
    other: { name: "Other", type: "column" },
    root: { crossAlign: "start", name: "Page", type: "page" },
    row: { name: "Row", type: "row" },
    tag: { crossAlign: "center", name: "Tag", type: "row" },
    title: { name: "Title", type: "text" },
  };
  const text = (id: string, words: string, css = "") =>
    `<p data-ed-node="${id}" style="${FACE};${css}">${words}</p>`;
  const block = (id: string, css: string) =>
    `<div data-ed-node="${id}" style="box-sizing:border-box;flex:none;background:#dbeafe;${css}"></div>`;
  const TITLE = text("title", "Berth 12");
  const TEXTS = TITLE + text("body", "Two boats are in");
  const BOX = block("box", "height:80px");
  const WIDE_BOX = block("box", "height:80px;width:80px");
  const SPACE = "padding:12px";
  /** A column 300 px wide with a line around it. */
  const stacked = (css = SPACE, inside = TEXTS, id = "card") =>
    `<div data-ed-node="${id}" style="box-sizing:border-box;display:flex;flex-direction:column;width:300px;border:1px solid #d4d4d8;${css}">${inside}</div>`;
  /** A word with an icon at its end, in a row as wide as they are. */
  const tagged = (css = SPACE, inside?: string) =>
    `<div data-ed-node="tag" style="box-sizing:border-box;display:flex;align-items:center;gap:8px;border:1px solid #d4d4d8;${css}">${inside ?? text("title", "Moored") + block("icon", "height:20px;width:20px")}</div>`;
  const inner = (css = SPACE) =>
    stacked(`width:auto;${css}`, text("body", "Two boats are in"), "inner");
  const HIGH = "height:120px";
  /** Another card, whose box and line are as high as the first one's two lines. */
  const other = (css = SPACE, high = "height:20px") =>
    stacked(css, block("box", high) + text("day", "Wednesday"), "other");
  const row = (inside: string, css = "") =>
    `<div data-ed-node="row" style="display:flex;gap:16px;${css}">${inside}</div>`;
  /** What the check lists of a build drawing `built` for `drawn`, a line of text under each. */
  const listed = async (
    drawn: string,
    built: string,
    {
      foot = text("foot", "Quay office"),
      layers = LAYERS,
      page = ["", ""],
    } = {}
  ) => {
    const [design, build] = await Promise.all(
      [drawn, unnamed(built)].map((inside, i) =>
        recorded(
          `<!doctype html><body class="ed-host" style="margin:0"><div data-ed-node="root" style="box-sizing:border-box;display:flex;flex-direction:column;align-items:flex-start;gap:16px;width:1440px;min-height:900px;padding:24px;${page[i]}">${inside}${foot}</div></body>`,
          undefined
        )
      )
    );
    return reported(design ?? [], build ?? [], layers).slice(1);
  };
  const bottom = (space: number, name = "Card") =>
    `1. *${name}* (${name.toLowerCase()}): inset bottom 13 → ${space}`;

  it.each([
    ["none, under a text", TEXTS, "padding:12px 12px 0", 1],
    ["twice as much, under a text", TEXTS, "padding:12px 12px 24px", 25],
    ["four times as much, under a text", TEXTS, "padding:12px 12px 52px", 53],
    ["none, under a box", TITLE + BOX, "padding:12px 12px 0", 1],
    ["twice as much, under a box", TITLE + BOX, "padding:12px 12px 24px", 25],
  ])(
    "is told of once, on a column with other padding at its bottom: %s",
    async (_, inside, css, space) => {
      assert.deepStrictEqual(
        await listed(stacked(SPACE, inside), stacked(css, inside)),
        [bottom(space)]
      );
    },
    BROWSER_TIMEOUT
  );

  const MARK = block("icon", "height:20px;width:20px");
  const WORD = text("title", "Moored");
  it.each([
    ["none, after an icon", WORD + MARK, "padding:12px 0 12px 12px", 1],
    [
      "twice as much, after an icon",
      WORD + MARK,
      "padding:12px 24px 12px 12px",
      25,
    ],
    [
      "four times as much, after an icon",
      WORD + MARK,
      "padding:12px 52px 12px 12px",
      53,
    ],
    [
      "twice as much, after a box",
      WIDE_BOX + MARK,
      "padding:12px 24px 12px 12px",
      25,
    ],
  ])(
    "is told of once, on a row with other padding at its right: %s",
    async (_, inside, css, space) => {
      assert.deepStrictEqual(
        await listed(tagged(SPACE, inside), tagged(css, inside)),
        [`1. *Tag* (tag): inset right 13 → ${space}`]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "the inner one",
      stacked(SPACE, TITLE + inner("padding:12px 12px 24px")),
      "Inner",
    ],
    [
      "the outer one",
      stacked("padding:12px 12px 24px", TITLE + inner()),
      "Card",
    ],
  ])(
    "is told of on the one of two stacks that has it wrong: %s",
    async (_, built, name) => {
      assert.deepStrictEqual(
        await listed(stacked(SPACE, TITLE + inner()), built),
        [bottom(25, name)]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "one among cards as high, which makes the row higher",
      other(),
      stacked("padding:12px 12px 52px") + other(),
      53,
    ],
    [
      "one beside a higher card, so much more that it is the highest",
      other(SPACE, HIGH),
      stacked("padding:12px 12px 152px") + other(SPACE, HIGH),
      153,
    ],
  ])(
    "is told of on the card that makes its row as high: %s",
    async (_, beside, built, space) => {
      assert.deepStrictEqual(
        await listed(row(stacked() + beside), row(built)),
        [bottom(space)]
      );
    },
    BROWSER_TIMEOUT
  );

  const HIGHER = other("padding:12px 12px 52px");
  it.each([
    ["with nothing in it", stacked()],
    [
      "that a box with nothing in it takes",
      stacked(SPACE, `${TEXTS}<div style="flex:1"></div>`),
    ],
    [
      "that pushes a box with nothing in it down",
      stacked(SPACE, `${TEXTS}<div style="margin-top:auto"></div>`),
    ],
    [
      "that pushes a line nobody sees down",
      stacked(
        SPACE,
        `${TEXTS}<p style="margin-top:auto;visibility:hidden">Gone</p>`
      ),
    ],
    [
      "that what its styles draw after it takes",
      `<style>.after::after{content:"";flex:1}</style>${stacked().replace("<div", '<div class="after"')}`,
    ],
    [
      "that pushes a box with nothing in it down, over what its styles draw with no height",
      `<style>.clear::after{content:"";display:table}</style>${stacked(SPACE, `${TEXTS}<div style="margin-top:auto"></div>`).replace("<div", '<div class="clear"')}`,
    ],
  ])(
    "is not told of on a card that a higher one beside it leaves room: %s",
    async (_, built) => {
      assert.deepStrictEqual(
        await listed(row(stacked() + other()), row(built + HIGHER)),
        [bottom(53, "Other")]
      );
    },
    BROWSER_TIMEOUT
  );
  it(
    "is not told of on a card that a higher one beside it leaves room, over what stands at its bottom",
    async () => {
      const last = text("body", "Two boats are in", "margin-top:auto");
      const built = row(stacked(SPACE, TITLE + last) + HIGHER);
      assert.deepStrictEqual(await listed(row(stacked() + other()), built), [
        "1. *Card* (card): gap 0 → 40",
        `2. ${bottom(53, "Other").slice(3)}`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  const LINED = "width:300px;border:1px solid #d4d4d8";
  /** An element of the build alone. */
  const held = (css: string, inside: string) =>
    `<div style="box-sizing:border-box;${css}">${inside}</div>`;
  it.each([
    ["the padding of a box in it", held(LINED, held(SPACE, TEXTS))],
    [
      "a margin around what it holds",
      held(`${LINED};display:flow-root`, held("margin:12px", TEXTS)),
    ],
    [
      "a margin under the last text",
      held(
        `${LINED};padding:12px 12px 0`,
        TITLE + text("body", "Two boats are in", "margin-bottom:12px")
      ),
    ],
    [
      "a box with nothing in it",
      held(`${LINED};padding:12px 12px 0`, TEXTS + held("height:12px", "")),
    ],
    ["a height of its own that is as large", stacked(`${SPACE};height:66px`)],
    [
      "its padding, over a line nobody sees",
      stacked(SPACE, `${TEXTS}<p style="display:none">Gone</p>`),
    ],
    [
      "its padding, under a badge out of its corner",
      stacked(
        `${SPACE};position:relative`,
        `${TEXTS}<i style="position:absolute;right:0;bottom:-40px;width:1px;height:1px"></i>`
      ),
    ],
  ])(
    "is as drawn where the build makes it of %s",
    async (_, built) => {
      assert.deepStrictEqual(await listed(stacked(), built), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "a gap over what is at its end",
      stacked(
        "padding:12px 12px 24px",
        TITLE + text("body", "Two boats are in", "margin-top:-12px")
      ),
      "gap",
    ],
    [
      "the space at its start, by as much",
      stacked("padding:24px 12px", TEXTS),
      "inset top",
    ],
    [
      "the space at its start, by as much the other way",
      stacked("padding:24px 12px 0", TEXTS),
      "inset top",
    ],
    [
      "the space at the start of one text alone, by as much",
      stacked("padding:24px 12px", TITLE),
      "inset top",
      stacked(SPACE, TITLE),
    ],
  ])(
    "is not told of again where another line tells of it: %s",
    async (_, built, line, drawn = stacked()) => {
      const lines = await listed(drawn, built);
      assert.lengthOf(lines, 1);
      assert.include(lines[0], line);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not told of again where a gap before it tells of it, beside another wrong one",
    async () => {
      const three = (css: string, body = "", day = "") =>
        stacked(
          `gap:8px;${css}`,
          TITLE +
            text("body", "Two boats are in", body) +
            text("day", "Wednesday", day)
        );
      const built = three(
        "padding:12px 12px 20px",
        "margin-top:6px",
        "margin-top:-8px"
      );
      assert.deepStrictEqual(await listed(three(SPACE), built), [
        "1. *Card* (card): gap 8, 8 → 14, 0",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told of under a row whose gap is less by as much, which is another way",
    async () => {
      const pair = (css: string) =>
        tagged(`align-items:flex-start;${css}`, WIDE_BOX + MARK);
      const layers: DesignLayers = {
        ...LAYERS,
        tag: { crossAlign: "start", name: "Tag", type: "row" },
      };
      const lines = await listed(
        pair(`${SPACE};gap:24px`),
        pair("padding:12px 12px 24px;gap:12px"),
        { layers }
      );
      assert.include(lines.join("\n"), "*Tag* (tag): gap 24 → 12");
      assert.include(lines.join("\n"), "*Tag* (tag): inset bottom 13 → 25");
    },
    BROWSER_TIMEOUT
  );

  const LARGER = `${SPACE};height:200px`;
  it.each([
    [
      "a height",
      stacked(LARGER),
      stacked("padding:12px 12px 2px;height:200px"),
    ],
    [
      "a least height",
      stacked(LARGER),
      stacked("padding:12px 12px 2px;min-height:200px"),
    ],
    [
      "a width",
      tagged(`${SPACE};width:200px`),
      tagged("padding:12px 2px 12px 12px;width:200px"),
    ],
  ])(
    "is not compared in a stack that has %s larger than what it holds",
    async (_, drawn, built) => {
      assert.deepStrictEqual(await listed(drawn, built), []);
    },
    BROWSER_TIMEOUT
  );

  const LONG =
    "The pilot comes out to meet every boat that draws more than three metres at low tide";
  it.each([
    [
      "on another number of lines",
      stacked(SPACE, TITLE + text("body", LONG)),
      stacked(
        "padding:12px 12px 24px",
        TITLE + text("body", LONG, "letter-spacing:1.5px")
      ),
    ],
    [
      "wider, at the end of a row",
      tagged(SPACE, MARK + WORD),
      tagged(
        "padding:12px 24px 12px 12px",
        MARK + text("title", "Moored", "letter-spacing:2px")
      ),
    ],
  ])(
    "is not compared after a text that is %s",
    async (_, drawn, built) => {
      assert.deepStrictEqual(await listed(drawn, built), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["alone", SPACE, []],
    [
      "with no padding under them",
      "padding:12px 12px 0",
      ["1. *Card* (card): inset bottom 13 → 4"],
    ],
  ])(
    "is not told of for the higher lines of its last text: %s",
    async (_, css, told) => {
      const lined = text(
        "body",
        "Two boats are in",
        "font-size:16px;line-height:24px"
      );
      const lines = await listed(stacked(), stacked(css, TITLE + lined));
      assert.deepStrictEqual(
        lines.filter((line) => line.includes("inset")).map((l) => l.slice(3)),
        told.map((l) => l.slice(3))
      );
    },
    BROWSER_TIMEOUT
  );

  const PILE =
    "display:flex;flex-direction:column;align-items:flex-start;gap:4px";
  const LISTS: DesignLayers = {
    ...LAYERS,
    pile: { name: "Pile", type: "column" },
  };
  it.each([
    ["grows into it", "flex:1"],
    ["it pushes on", "margin-left:auto"],
  ])(
    "is not told of on a row that a wider one leaves room, which a box with nothing in it that %s takes",
    async (_, css) => {
      const pile = (inside: string, spaced = "") =>
        `<div data-ed-node="pile" style="${PILE};align-items:stretch">${tagged(`${SPACE};gap:0`, WORD + MARK + inside)}${text("day", "Wednesday", spaced)}</div>`;
      assert.deepStrictEqual(
        await listed(
          pile(""),
          pile(`<div style="${css}"></div>`, "letter-spacing:12px"),
          { layers: LISTS }
        ),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not told of for the higher lines of the last text of a group the build leaves out",
    async () => {
      const last = (css = "") =>
        text("body", "Two boats are in") + text("day", "Wednesday", css);
      const pile = `<div data-ed-node="pile" style="${PILE};gap:0">${last()}</div>`;
      assert.deepStrictEqual(
        await listed(
          stacked(SPACE, TITLE + pile),
          stacked(SPACE, TITLE + last("line-height:28px")),
          { layers: LISTS }
        ),
        ["1. *Pile* (pile): gap 0 → 4"]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told of on a row before the page's own, which follows from it",
    async () => {
      const { root: _, ...layers } = LAYERS;
      const [own, page] = await listed(
        tagged(),
        tagged("padding:12px 32px 12px 12px"),
        { layers: { ...layers, root: { name: "Page", type: "page" } } }
      );
      assert.strictEqual(own, "1. *Tag* (tag): inset right 13 → 33");
      assert.match(page ?? "", FOLLOWS_AT_RIGHT);
    },
    BROWSER_TIMEOUT
  );

  const TALL = stacked(`${SPACE};height:1200px`);
  it(
    "is told of on a page as long as what it holds",
    async () => {
      const page = ["", "padding-bottom:64px"];
      assert.deepStrictEqual(await listed(TALL, TALL, { page }), [
        "1. *Page* (root): inset bottom 24 → 64",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not told of on a page whose last bar the build fixes to the window",
    async () => {
      const bar = (css = "") => tagged(`${SPACE};width:300px;${css}`);
      const drawn = TALL + bar();
      const fixed = TALL + bar("position:fixed;bottom:0");
      const lines = await listed(drawn, fixed, {
        foot: "",
        page: ["", "padding-bottom:84px"],
      });
      assert.notInclude(lines.join(), "inset bottom");
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told of beside the space at its start, where the two are wrong by other amounts",
    async () => {
      const css = "padding:4px 12px 24px";
      const told = [
        "1. *Card* (card): inset top 13 → 5",
        `2. ${bottom(25).slice(3)}`,
      ];
      assert.deepStrictEqual(await listed(stacked(), stacked(css)), told);
      const alone = [stacked(SPACE, TITLE), stacked(css, TITLE)] as const;
      assert.deepStrictEqual(await listed(...alone), told);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "a margin under the last text and the padding under that",
      held(
        `${LINED};padding:12px 12px 4px`,
        TITLE + text("body", "Two boats are in", "margin-bottom:8px")
      ),
    ],
    [
      "padding that a margin under the last text draws in",
      held(
        `${LINED};padding:12px 12px 20px`,
        TITLE + text("body", "Two boats are in", "margin-bottom:-8px")
      ),
    ],
    [
      "the padding of the last text itself",
      held(
        `${LINED};padding:12px 12px 0`,
        TITLE + text("body", "Two boats are in", "padding-bottom:12px")
      ),
    ],
  ])(
    "is as drawn where the build's comes to as much: %s",
    async (_, built) => {
      assert.deepStrictEqual(await listed(stacked(), built), []);
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("the edge of a text", () => {
  const LAYERS: DesignLayers = {
    foot: { name: "Foot", type: "text" },
    q: { name: "Question", type: "text" },
    tag: { name: "Tag", type: "instance" },
  };
  const FACE = "box-sizing:border-box;margin:0;font:14px/20px sans-serif";
  const line = (width: number, colour = "#e4e4e7") =>
    `border:${width}px solid ${colour};border-radius:6px`;
  const foot = `<p data-ed-node="foot" style="${FACE};margin-top:16px">Quay office</p>`;
  /** A text 8 px over and under its words and 13 px beside them, but for what `css` says. */
  const text = (css: string) =>
    `<p data-ed-node="q" style="${FACE};width:200px;padding:8px 13px;${css}">How deep is it?</p>`;
  const own = (width: number, css = "") =>
    text(`padding:${8 - width}px ${13 - width}px;${line(width)};${css}`);
  /** The text in a box that has the line, as wide as the text and the line are. */
  const around = (width: number, inside: number, css = line(width), id = "") =>
    `<div ${id} style="box-sizing:border-box;width:200px;${css}">${text(`width:${200 - 2 * width}px;padding:${8 - inside}px ${13 - inside}px`)}</div>`;
  const listed = async (drawn: string, built: string) => {
    const [design, build] = [drawn, built].map((inside) =>
      recorded(
        `<!doctype html><body class="ed-host" style="margin:0"><div data-ed-node="root" style="box-sizing:border-box;width:1440px;min-height:900px;padding:24px">${inside}${foot}</div></body>`,
        undefined
      )
    ) as [ReturnType<typeof recorded>, ReturnType<typeof recorded>];
    return reported(await design, await build, LAYERS).slice(1);
  };
  it.each([
    [
      "a wider line",
      around(3, 3),
      ["1. *Question* (q): border 1 #e4e4e7 → 3 #e4e4e7"],
    ],
    [
      "a wider line of another colour",
      around(3, 3, line(3, "#dc2626")),
      ["1. *Question* (q): border 1 #e4e4e7 → 3 #dc2626"],
    ],
    [
      "a wider line, which makes it larger",
      around(3, 1, `${line(3)};width:204px`).replace("194px", "198px"),
      ["1. *Question* (q): border 1 #e4e4e7 → 3 #e4e4e7"],
    ],
    [
      "none",
      around(0, 0, ""),
      [
        "1. *Question* (q): border 1 #e4e4e7 → none",
        "2. *Question* (q): radius 6 → 0",
      ],
    ],
  ])(
    "is compared with that of the box a build draws around it: %s",
    async (_, built, told) => {
      assert.deepStrictEqual(await listed(own(1), unnamed(built)), told);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["drawn by the text, built around it", own(3), around(3, 3)],
    [
      "drawn around the text, built on it",
      around(3, 3, line(3), 'data-ed-node="tag"'),
      own(3),
    ],
    [
      "a fill, the build's padding on the box around the words",
      text("background:#18181b;color:#ffffff;border-radius:6px"),
      `<div style="box-sizing:border-box;width:200px;padding:8px 13px;background:#18181b;color:#ffffff;border-radius:6px"><span style="${FACE}">How deep is it?</span></div>`,
    ],
  ])(
    "is the same on the text and on a box around it: %s",
    async (_, drawn, built) => {
      assert.deepStrictEqual(await listed(drawn, unnamed(built)), []);
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("a box that fills another", () => {
  const GREY = "#e4e4e7";
  const RED = "#dc2626";
  const LAYERS: DesignLayers = {
    inner: { name: "Inner", type: "instance" },
    outer: { name: "Outer", type: "instance" },
    words: { name: "Words", type: "text" },
  };
  const border = (colour: string) => `border:1px solid ${colour};`;
  const inset = (colour: string) =>
    `box-shadow:inset 0 0 0 1px ${colour};padding:1px;`;
  const around = (colour: string) =>
    `border-radius:7px;box-shadow:0 0 0 1px ${colour};`;
  /** A line around the outer box, which is that much smaller. */
  const outerAround = (colour: string) =>
    `${around(colour)}width:198px;margin:1px;`;
  const ROOM = "padding:1px;";
  /** Two boxes, the one inside the line of the other, each drawn as it is told, `inside` in them. */
  const two = (outer: string, inner: string, inside: string) =>
    `<div data-ed-node="outer" style="box-sizing:border-box;width:200px;border-radius:8px;${outer}"><div data-ed-node="inner" style="box-sizing:border-box;display:flow-root;border-radius:8px;font:14px/20px sans-serif;${inner}">${inside}</div></div>`;
  const text = (words: string, css = "") =>
    `<p data-ed-node="words" style="margin:0;${css}">${words}</p>`;
  const FILLING = text("Tide", "padding:12px");
  const SPACED = text("Tide", "margin:12px");
  /** What the two boxes hold in the design, and in the build. */
  const HELD = {
    "a text that fills them": [FILLING, FILLING],
    "a text with space around it": [SPACED, SPACED],
    "a text with space around it, the inner box's own in the build": [
      SPACED,
      "Tide",
    ],
    "two texts": [
      text("Anchor") + text("Beacon"),
      text("Anchor") + text("Beacon"),
    ],
  };
  const listed = async (outer: string, inner: string) => {
    const under = async ([drawn = "", built = ""]: readonly string[]) => {
      const space = inner.includes("padding:1px") ? 13 : 12;
      const css = built === "Tide" ? `${inner}padding:${space}px;` : inner;
      const design = two(border(GREY), border(GREY), drawn);
      const build = unnamed(two(outer, css, built));
      return (await against(design, build, LAYERS)).slice(1);
    };
    const all = Object.entries(HELD).map(
      async ([held, sides]) => [held, await under(sides)] as const
    );
    return Object.fromEntries(await Promise.all(all));
  };
  const always = (lines: readonly string[]) =>
    Object.fromEntries(Object.keys(HELD).map((held) => [held, lines]));
  const told = (name: string, line: string) =>
    `*${name}* (${name.toLowerCase()}): border 1 ${GREY} → ${line}`;

  it.each([
    ["both right", border(GREY), border(GREY), []],
    ["both right, as rings", inset(GREY), inset(GREY), []],
    [
      "the outer in another colour",
      border(RED),
      border(GREY),
      [`1. ${told("Outer", `1 ${RED}`)}`],
    ],
    [
      "the inner in another colour",
      border(GREY),
      border(RED),
      [`1. ${told("Inner", `1 ${RED}`)}`],
    ],
    [
      "the outer ring in another colour",
      inset(RED),
      inset(GREY),
      [`1. ${told("Outer", `1 ${RED}`)}`],
    ],
    [
      "the inner ring in another colour",
      inset(GREY),
      inset(RED),
      [`1. ${told("Inner", `1 ${RED}`)}`],
    ],
    [
      "the outer without one",
      "padding:1px;",
      border(GREY),
      [`1. ${told("Outer", "none")}`],
    ],
    [
      "both right, as rings around them",
      `${outerAround(GREY)}${ROOM}`,
      around(GREY),
      [],
    ],
    [
      "the ring around the outer in another colour",
      `${outerAround(RED)}${ROOM}`,
      around(GREY),
      [`1. ${told("Outer", `1 ${RED}`)}`],
    ],
    [
      "the ring around the inner in another colour",
      `${outerAround(GREY)}${ROOM}`,
      around(RED),
      [`1. ${told("Inner", `1 ${RED}`)}`],
    ],
    [
      "a ring around the outer alone, in another colour",
      outerAround(RED),
      border(GREY),
      [`1. ${told("Outer", `1 ${RED}`)}`],
    ],
    [
      "a ring around the inner alone, the outer in another colour",
      `${border(RED)}${ROOM}`,
      around(GREY),
      [`1. ${told("Outer", `1 ${RED}`)}`],
    ],
  ])(
    "has its own line compared, and the other its own: %s",
    async (_, outer, inner, lines) => {
      assert.deepStrictEqual(await listed(outer, inner), always(lines));
    },
    BROWSER_TIMEOUT
  );

  it(
    "has its line held to a ring at its place, not to the line of a box inside that",
    async () => {
      const drawn = two(border(GREY), border(GREY), FILLING);
      const built = `<div style="${border(RED)}">${FILLING}</div>`;
      const build = unnamed(
        two(`${border(GREY)}${ROOM}`, around("#2563eb"), built)
      );
      assert.include(
        (await against(drawn, build, LAYERS)).join("\n"),
        told("Inner", "1 #2563eb")
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told to have lost its line, and its corners where the text that fills it shows them",
    async () => {
      const lost = `1. ${told("Inner", "none")}`;
      assert.deepStrictEqual(await listed(border(GREY), ROOM), {
        ...always([lost]),
        "a text that fills them": [lost, "2. *Inner* (inner): radius 8 → 0"],
      });
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["that touch, as one as wide as both", "", 2, []],
    ["over one another, as one as wide", "margin:-1px", 1, []],
    [
      "over one another, as one twice as wide",
      "margin:-1px",
      2,
      [`border 1 ${GREY} → 2 ${GREY}`],
    ],
    [
      "with a gap between them, as one as wide as both",
      "margin:1px",
      2,
      [`border 1 ${GREY} → 2 ${GREY}`],
    ],
  ])(
    "has two lines of one colour held to what is seen: %s",
    async (_, css, width, lines) => {
      const design = two(border(GREY), `${border(GREY)}${css}`, FILLING);
      const build = `<div style="box-sizing:border-box;width:200px;border:${width}px solid ${GREY};border-radius:8px;font:14px/20px sans-serif">${FILLING}</div>`;
      const answer = (await against(design, build, LAYERS)).join("\n");
      assert.deepStrictEqual(
        [...answer.matchAll(/border 1 \S+ → \d.*/g)].map(([line]) => line),
        lines
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["inside it in the build", outerAround(GREY), inset(GREY), 198],
    ["around it in the build", inset(GREY), outerAround(GREY), 200],
  ])(
    "is as large as it is seen where its ring is drawn %s, beside a border",
    async (_, drawn, built, width) => {
      const inner = border(GREY);
      const layers: DesignLayers = {
        ...LAYERS,
        outer: { name: "Outer", type: "frame", width },
      };
      assert.deepStrictEqual(
        (
          await against(
            two(drawn, inner, FILLING),
            unnamed(two(built, inner, FILLING)),
            layers
          )
        ).slice(1),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  const FILLED = `${border(GREY)}background:#f4f4f5;`;
  it(
    "has its own fill and corners compared around one that is as large as its text",
    async () => {
      const design = two(FILLED, border(GREY), FILLING);
      const build = two(
        `${border(GREY)}background:#fecaca;border-radius:0;`,
        border(GREY),
        FILLING
      );
      assert.deepStrictEqual(
        (await against(design, unnamed(build), LAYERS)).slice(1),
        [
          "1. *Outer* (outer): fill #f4f4f5 → #fecaca",
          "2. *Outer* (outer): radius 8 → 0",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "has nothing listed where it is as large as its text and built as it is drawn",
    async () => {
      const design = two(FILLED, border(GREY), FILLING);
      assert.deepStrictEqual(
        (await against(design, unnamed(design), LAYERS)).slice(1),
        []
      );
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)(
  "a part of a component a build leaves out",
  () => {
    it(
      "is listed once, on the instance, with its size and its place there",
      async () => {
        assert.deepStrictEqual(
          await against(picker(drawing("")), unnamed(picker("")), PARTS),
          ["1 difference. 3 of 3 layers found in the build (100%).", LOST_ICON]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["a box", icon("", "border-radius:999px")],
      ["a picture", photo("width:16px")],
    ])(
      "is told as %s where it is one",
      async (kind, inside) => {
        assert.deepStrictEqual(await partsOf(picker(inside), picker("")), [
          `1. *Picker* (picker): ${kind} in it, 16×16 at 212, 10, is missing`,
        ]);
      },
      BROWSER_TIMEOUT
    );

    const chip = (inside: string) =>
      `<span style="flex:none;display:flex;padding:4px;background:#f4f4f5">${inside}</span>`;
    it.each([
      ["both, on the outermost", "", "a box in it, 24×24 at 204, 6,"],
      [
        "what the box held, when the box is built",
        chip(bare("", "width:16px;height:16px")),
        "a picture in it, 16×16 at 208, 10,",
      ],
      [
        "the box alone, when what it held is built",
        drawing("", "margin:4px"),
        "a box in it, 24×24 at 204, 6,",
      ],
    ])(
      "of two, one in the other, is %s",
      async (_, inside, what) => {
        assert.deepStrictEqual(
          await partsOf(picker(chip(drawing(""))), picker(inside)),
          [`1. *Picker* (picker): ${what} is missing`]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is the tick alone, when its box, of about its size, is built in another colour",
      async () => {
        const box = (css: string, inside = "") =>
          `<span style="display:flex;box-sizing:border-box;width:16px;height:16px;padding:1px;border-radius:4px;${css}">${inside}</span>`;
        const tick = drawing("", "color:#fafafa;width:14px;height:14px");
        assert.deepStrictEqual(
          await partsOf(
            control(box("background:#18181b", tick)),
            control(box("background:#e4e4e7"))
          ),
          ["1. *Control* (control): a picture in it, 14×14 at 1, 5, is missing"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is each of two that are beside one another",
      async () => {
        const two = drawing("", "margin-left:auto") + drawing("");
        assert.deepStrictEqual(await partsOf(picker(two), picker("")), [
          "1. *Picker* (picker): a picture in it, 16×16 at 196, 10, is missing",
          "2. *Picker* (picker): a picture in it, 16×16 at 212, 10, is missing",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is one of two at the same place, one over the other",
      async () => {
        const both = `<span style="position:relative;display:flex">${drawing("")}${drawing("", "position:absolute;left:0;top:0")}</span>`;
        assert.deepStrictEqual(await partsOf(picker(both), picker("")), [
          LOST_ICON,
        ]);
        assert.deepStrictEqual(
          missingIn(await partsOf(picker(both), picker(drawing("")))),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is listed over a photo the build draws as an image",
      async () => {
        const view = photo("position:absolute;inset:0;width:100%;height:100%");
        const flag = drawing("", "position:absolute;right:24px;top:24px");
        assert.deepStrictEqual(
          await partsOf(banner(PHOTO, flag), banner("", view)),
          [
            "1. *Banner* (banner): a picture in it, 16×16 at 560, 24, is missing",
          ]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is listed beside what the styles of both draw",
      async () => {
        const dashed =
          '<style>.mark::after { content: \'\'; display:block; border-left:1px dashed #71717a; height:100% }</style><i class="mark" style="position:absolute;right:28px;top:0;bottom:0;width:0"><b style="display:block;width:4px;height:4px"></b></i>';
        assert.deepStrictEqual(
          missingIn(
            await partsOf(
              picker(dashed + drawing("")),
              picker(dashed + bare("", "width:16px"))
            )
          ),
          [LOST_ICON]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is not listed where a line lists what holds it",
      async () => {
        const [first, ...more] = await partsOf(
          picker(drawing("")),
          '<p style="margin:0;height:36px"></p>'
        );
        assert.strictEqual(
          first,
          '1. Text "North pier" is missing (*Picker* (picker))'
        );
        assert.deepStrictEqual(missingIn(more), []);
        assert.deepStrictEqual(
          await partsOf(
            picker("") + avatar("", drawing("")),
            picker("") + bare("", "height:40px")
          ),
          ["1. *Avatar* (avatar) is missing"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is not a backdrop its component draws on the page, outside its instance",
      async () => {
        const backdrop =
          '<div style="position:absolute;inset:0;background:#00000080"></div>';
        assert.deepStrictEqual(
          await partsOf(backdrop + picker(""), picker("")),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["a mask", icon("", "mask:linear-gradient(#000,#000)")],
      ["an image", photo("width:16px")],
      ["a background", bare("", `width:16px;height:16px;${PHOTO}`)],
      [
        "what its styles draw after its text",
        "<style>.mark::after { content: '\\2713'; margin-left:auto }</style><i class=\"mark\"></i>",
      ],
      [
        "a drawing with space of its own",
        drawing("", "padding:4px;margin:-4px"),
      ],
      ["a drawing elsewhere in it", drawing("", "margin-right:120px")],
      [
        "a mark its styles shape out of a box",
        bare("", "width:8px;height:8px;margin:4px;border:1px solid #71717a"),
      ],
    ])(
      "is not an icon the build draws as %s",
      async (_, built) => {
        assert.deepStrictEqual(
          missingIn(await partsOf(picker(drawing("")), picker(built))),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is not an icon the build writes as a sign, which is a text of its own",
      async () => {
        const sign =
          '<span style="width:16px;font:16px/16px sans-serif">×</span>';
        assert.deepStrictEqual(
          await partsOf(picker(drawing("")), picker(sign)),
          ['1. Text "×" is not in the design (in *Picker* (picker))']
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is not a line the build draws as a border, unless of another colour",
      async () => {
        const line = (colour: string) =>
          `<i style="position:absolute;left:0;bottom:-1px;width:238px;height:1px;background:${colour}"></i>`;
        const inside = (css: string, rest = "") =>
          `<div data-ed-node="control" style="position:relative;width:240px;height:36px;${css}"><span style="font:14px/20px sans-serif">North pier</span>${rest}</div>`;
        const ruled = (colour: string) =>
          inside(`border-bottom:1px solid ${colour};box-sizing:content-box`);
        const drawn = inside("", line("#18181b"));
        assert.deepStrictEqual(
          missingIn(await partsOf(drawn, ruled("#18181b"))),
          []
        );
        assert.deepStrictEqual(
          missingIn(await partsOf(drawn, ruled("#e4e4e7"))),
          ["1. *Control* (control): a box in it, 238×1 at 0, 36, is missing"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is not a fill that is seen nowhere, in the colour behind it",
      async () => {
        const white = icon("", "background:#ffffff");
        assert.deepStrictEqual(await partsOf(picker(white), picker("")), []);
        assert.deepStrictEqual(
          await partsOf(
            picker(white, "background:#18181b;color:#ffffff"),
            picker("", "background:#18181b;color:#ffffff")
          ),
          ["1. *Picker* (picker): a box in it, 16×16 at 212, 10, is missing"]
        );
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)(
  "parts a build draws another way than the design",
  () => {
    const FULL = "position:absolute;inset:0;width:100%;height:100%;";
    const over = (css: string, inside = "") =>
      `<i style="position:absolute;display:block;${css}">${inside}</i>`;
    const DOT = over(
      "right:0;top:4px;width:8px;height:8px;border-radius:999px;background:#dc2626"
    );
    const VEIL = over("inset:0;background:#00000066");
    const LINE = over("left:0;right:0;bottom:0;height:3px;background:#2563eb");
    const FRAME = over(`${FULL}box-sizing:border-box;border:1px solid #2563eb`);
    const wide = (css: string) => drawing("", `display:block;${css}`);
    const instance = (css: string, inside = "") =>
      `<div data-ed-node="control" style="position:relative;box-sizing:border-box;width:200px;height:24px;${css}">${inside}</div>`;
    const DIALOG =
      '<div style="position:fixed;inset:0;background:#00000080"></div>';
    const row = (...of: string[]) =>
      `<div style="position:relative;display:flex;gap:8px">${of.join("")}</div>`;
    const TILE = "position:absolute;left:0;top:0;width:24px;height:24px;";
    const TALL = '<div style="height:36px"></div>';
    const GRID = "background:linear-gradient(#ffffff80,transparent)";
    const ROUND = `${TILE}border-radius:99px`;
    const UNDER = "position:absolute;left:99px;top:4px;width:24px;height:24px";
    /** An icon cut out of its fill, in the middle of what is `UNDER` it. */
    const OVER = `<i data-ed-node="icon" style="position:absolute;left:106px;top:11px;width:10px;height:10px;background:#71717a;mask:url(&quot;${SAIL}&quot;)"></i>`;
    /** `inside` on a page larger than it is. */
    const beside = (inside: string) =>
      `${inside}<p style="margin:0;width:400px;height:100px"></p>`;

    const ON_PAGE = "a backdrop on the page itself, outside the instance";
    /** Each part, as one of the two draws it and as the other may. */
    const ANOTHER_WAY: [string, string, string][] = [
      [
        "an icon and its dot as one drawing",
        instance("", wide("width:200px;height:24px") + DOT),
        instance("", wide("width:200px;height:24px")),
      ],
      [
        "two drawings as one",
        instance("display:flex", drawing("") + wide("width:180px;height:24px")),
        instance("", wide("width:200px;height:24px")),
      ],
      [
        "a fallback under a photo, never seen, as the photo alone",
        instance("", over(`${TILE}background:#e4e4e7`) + photo(TILE)),
        instance("", photo(TILE)),
      ],
      [
        "an icon as what the styles of an element around two of them draw",
        row(picker(drawing("")), picker("")),
        `<style>.row::before { content: ""; position:absolute; left:212px; top:10px; width:16px; height:16px; background:conic-gradient(#71717a,#ffffff) }</style>${row(picker(""), picker("")).replace("<div", '<div class="row"')}`,
      ],
      [
        "a veil over a photo as a filter",
        banner(PHOTO, VEIL),
        banner(`${PHOTO};filter:brightness(.6)`),
      ],
      [
        "a veil over a photo as a shadow",
        banner(PHOTO, VEIL),
        banner(`${PHOTO};box-shadow:inset 0 0 0 999px #00000066`),
      ],
      [
        "a veil over a photo as a gradient",
        banner(PHOTO, VEIL),
        banner(PHOTO.replace(":", ":linear-gradient(#00000066,#00000066),")),
      ],
      [
        "a bar as a gradient over a fill",
        instance(
          "background:#e4e4e7",
          over("left:0;top:0;width:80px;height:24px;background:#18181b")
        ),
        instance(
          "background:linear-gradient(#18181b,#18181b) 0/80px no-repeat #e4e4e7"
        ),
      ],
      [
        "a line as a shadow",
        picker(LINE),
        picker("", "box-shadow:inset 0 -3px 0 #2563eb"),
      ],
      [
        "a frame as a shadow",
        picker(FRAME, "border:0;padding:0 12px"),
        picker(
          "",
          "border:0;padding:0 12px;box-shadow:inset 0 0 0 1px #2563eb"
        ),
      ],
      [
        "a frame as the box's own border",
        picker(FRAME, "border:0;padding:0 12px"),
        picker("", "border-color:#2563eb"),
      ],
      [
        "a frame as an outline",
        picker(FRAME),
        picker("", "outline:1px solid #2563eb;outline-offset:-2px"),
      ],
      [
        "an icon as the word an icon's face draws",
        picker(drawing("")),
        picker(
          '<span style="width:16px;font:12px/16px Harbour Icons">go</span>'
        ),
      ],
      [
        "a backdrop as large as the page, outside it",
        `<div data-ed-node="group">${DIALOG}${picker("")}</div>`,
        picker(""),
      ],
      [
        ON_PAGE,
        `<div style="position:absolute;left:0;top:0;width:120px;height:90px;background:#00000080"></div>${beside(picker(""))}`,
        beside(picker("")),
      ],
      [
        "the thumb and the track of a slider, as styles draw them",
        instance(
          "background:#f4f4f5",
          over("left:0;top:10px;width:200px;height:4px;background:#e4e4e7") +
            over("left:92px;top:4px;width:16px;height:16px;background:#18181b")
        ),
        '<input data-ed-node="control" type="range" style="appearance:none;display:block;margin:0;width:200px;height:24px;background:#f4f4f5">',
      ],
      [
        "the corner of a text area",
        instance(
          "height:80px",
          `<textarea placeholder="Note" style="all:unset;${FULL}"></textarea>${over("right:2px;bottom:2px", wide("width:10px;height:10px"))}`
        ),
        '<textarea data-ed-node="control" placeholder="Note" style="display:block;box-sizing:border-box;margin:0;border:0;width:200px;height:80px"></textarea>',
      ],
      [
        "the controls of a video",
        instance(
          "height:120px",
          `<video style="${FULL}"></video>${over("left:80px;top:40px;width:40px;height:40px;background:#18181b")}`
        ),
        instance("height:120px", `<video controls style="${FULL}"></video>`),
      ],
    ];
    it.each(ANOTHER_WAY)(
      "are not missing: %s",
      async (_, drawn, built) => {
        assert.deepStrictEqual(missingIn(await partsOf(drawn, built)), []);
      },
      BROWSER_TIMEOUT
    );

    const TALLER =
      "an icon in a control with a gradient, which is shorter without it";
    /** Each part that one of the two draws and the other does not, with its size and its place. */
    const DRAWN_ONCE: [string, string, string, string][] = [
      [
        "a dot over a photo, which draws no dot",
        avatar("", `${photo()}${DOT}`).replace(
          "overflow",
          "position:relative;overflow"
        ),
        avatar("", photo()),
        "*Avatar* (avatar): a box in it, 8×8 at 32, 4,",
      ],
      [
        "an icon away from what the styles draw",
        picker(drawing("")),
        `<style>.mark::before { content: ""; position:absolute; left:0; top:0; width:8px; height:8px; background:#dc2626 }</style>${picker("").replace("<div", '<div class="mark"')}`,
        "*Picker* (picker): a picture in it, 16×16 at 212, 10,",
      ],
      [
        "a line of another colour than the shadow",
        picker(LINE),
        picker("", "box-shadow:inset 0 -3px 0 #dc2626"),
        "*Picker* (picker): a box in it, 238×3 at 1, 32,",
      ],
      [
        "a line where the design's shadow is the one built",
        picker(LINE, "box-shadow:inset 0 3px 0 #2563eb"),
        picker("", "box-shadow:inset 0 3px 0 #2563eb"),
        "*Picker* (picker): a box in it, 238×3 at 1, 32,",
      ],
      [
        "an icon in an instance on a card with a gradient",
        row(picker(drawing("")), picker("")),
        row(picker(""), picker("")).replace(
          "gap",
          "background:linear-gradient(#eee,#fff);gap"
        ),
        LOST_ICON.slice(3, -" is missing".length),
      ],
      [
        "a square tile behind a round photo",
        instance("", over(`${TILE}background:#e4e4e7`) + photo(ROUND)),
        instance("", photo(ROUND)),
        "*Control* (control): a box in it, 24×24 at 0, 0,",
      ],
      [
        "a photo under a grid both draw as a gradient",
        instance("", photo(TILE) + over(`${TILE}${GRID}`)),
        instance("", over(`${TILE}${GRID}`)),
        "*Control* (control): a picture in it, 24×24 at 0, 0,",
      ],
      [
        TALLER,
        instance(`height:auto;${GRID}`, wide("width:12px;height:12px") + TALL),
        instance(`height:auto;${GRID}`, TALL),
        "*Control* (control): a picture in it, 12×12 at 0, 0,",
      ],
      [
        "a photo under a smaller icon that is a layer",
        picker(photo(UNDER) + OVER),
        picker(OVER),
        "*Picker* (picker): a picture in it, 24×24 at 100, 5,",
      ],
      [
        "a mark over a gradient both have",
        instance("background:linear-gradient(#eee,#fff)", DOT),
        instance("background:linear-gradient(#eee,#fff)"),
        "*Control* (control): a box in it, 8×8 at 192, 4,",
      ],
    ];
    it.each(DRAWN_ONCE)(
      "are missing where nothing may draw them: %s",
      async (_, drawn, built, line) => {
        assert.deepStrictEqual(missingIn(await partsOf(drawn, built)), [
          `1. ${line} is missing`,
        ]);
      },
      BROWSER_TIMEOUT
    );

    // One a component draws on the page is not missed there; one a build draws there is added.
    it.each(ANOTHER_WAY.filter(([what]) => what !== ON_PAGE))(
      "are not added where the design draws them another way: %s",
      async (_, built, drawn) => {
        assert.deepStrictEqual(addedIn(await partsOf(drawn, built)), []);
      },
      BROWSER_TIMEOUT
    );

    // Built taller than designed, the control is told by its gradient, which its rows have not.
    it.each(DRAWN_ONCE.filter(([what]) => what !== TALLER))(
      "are added where nothing of the design may draw them: %s",
      async (_, built, drawn, line) => {
        assert.deepStrictEqual(
          addedIn(await partsOf(drawn, built)).map((one) =>
            one.replace(LINE_NUMBER, "").replace(ADDED_WITH_FILL, ",")
          ),
          [line]
        );
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)(
  "a part of a component a build draws in other looks",
  () => {
    const part = (css: string, inside = "") =>
      `<span style="flex:none;display:block;box-sizing:border-box;${css}">${inside}</span>`;
    /** A checkbox's box, not ticked. */
    const box = (css = "") =>
      part(
        `width:16px;height:16px;border:1px solid #18181b;border-radius:4px;background:#ffffff;${css}`
      );
    /** A switch's track, with `inside` for its thumb. */
    const bareTrack = (inside: string, css = "") =>
      part(
        `position:relative;width:36px;height:20px;border-radius:999px;background:#18181b;${css}`,
        inside
      );
    /** A switch's track, with its thumb at the end of it. */
    const track = (css = "", thumb = "", inside = "") =>
      bareTrack(
        part(
          `position:absolute;left:18px;top:2px;width:16px;height:16px;border-radius:999px;background:#ffffff;${thumb}`,
          inside
        ),
        css
      );
    const BOX = "1. *Control* (control): a box in it, 16×16 at 0, 4: ";
    const TRACK = "1. *Control* (control): a box in it, 36×20 at 0, 2: ";
    const THUMB = "1. *Control* (control): a box in it, 16×16 at 18, 4: ";
    const IN_PICKER =
      "1. *Picker* (picker): a picture in it, 16×16 at 212, 10: ";
    /** What opens a list, as wide as its instance: its words, then its icon. */
    const field = (css = "", rest = drawing("")) =>
      part(
        `display:flex;align-items:center;justify-content:space-between;width:200px;height:24px;padding:0 7px;border:1px solid #e4e4e7;border-radius:6px;background:#ffffff;${css}`,
        `<span style="font:14px/20px sans-serif">North pier</span>${rest}`
      );
    /** A field that fills a row up to what is `beside` it. */
    const rowed = (beside: string) =>
      `<div style="display:flex;align-items:center;gap:8px;width:200px">${field("flex:1;width:auto")}${beside}</div>`;
    /** Words in a box that is in another, which has a fill of its own. */
    const nested = (css: string) =>
      part(
        "padding:8px;background:#f4f4f5",
        part(`height:24px;font:14px/20px sans-serif;${css}`, "<b>Pier</b>")
      );
    /** An instance with a fill of its own. */
    const filled = (inside: string) =>
      `<div data-ed-node="control" style="box-sizing:border-box;display:flex;width:200px;height:24px;padding:0 8px;background:#f4f4f5;font:14px/20px sans-serif">${inside}</div>`;
    /** An instance as large as `control`, in other styles. */
    const inPlate = (css: string, inside: string) =>
      control(inside).replace(
        "position:relative;",
        `position:relative;${css};`
      );
    /** A checkbox's box in the corner of its instance. */
    const cornered = (css = "") => box(`position:absolute;left:0;top:0;${css}`);
    /** An instance that writes what it is for over its field. */
    const titled = (inside: string) =>
      `<div data-ed-node="titled" style="width:200px"><p style="margin:0;font:700 14px/20px sans-serif">Berth</p>${inside}</div>`;
    const FIELD_IN = "1. *Titled* (titled): a box in it, 200×24 at 0, 20: ";
    /** A tick over the middle of a box. */
    const TICK = drawing("", "display:block;width:12px;height:12px;margin:1px");
    const ticked = (css = "") =>
      box(`background:#18181b;${css}`).replace("</span>", `${TICK}</span>`);

    const option = (css: string, words: string) =>
      part(
        `padding:4px 8px;border-radius:4px;font:14px/20px sans-serif;${css}`,
        `<b>${words}</b>`
      );
    /** Words and the icon after them, both in `colour`. */
    const inked = (colour: string) =>
      `<p style="display:flex;margin:0;font:14px/20px sans-serif;color:${colour}"><b>Pier</b>${drawing("").replace("#71717a", colour)}</p>`;
    /** An instance that lays two fields out side by side. */
    const paired = (width: number) =>
      `<div data-ed-node="titled" style="display:flex;gap:8px;width:${width}px">${field("flex:1;width:auto").repeat(2)}</div>`;
    /** An instance with a fill of its own and `room` around its field. */
    const roomy = (room: number) =>
      titled(field("width:auto")).replace(
        "width:200px",
        `box-sizing:border-box;width:200px;padding:${room}px;background:#f4f4f5`
      );
    /** A button that writes its words in its box. */
    const pierButton = (css = "", words = "Pier") =>
      part(
        `display:flex;align-items:center;justify-content:center;width:120px;height:24px;border-radius:6px;background:#18181b;color:#ffffff;font:14px/20px sans-serif;${css}`,
        words
      );
    /** A button in a row, before one that fills the rest of it. */
    const before = (width: number) =>
      titled(
        `<div style="display:flex;gap:8px">${pierButton(`width:${width}px`)}${pierButton("flex:1;background:#71717a", "Quay")}</div>`
      );
    /** An instance with `room` around a box that is in another. */
    const boxInBox = (room: number) =>
      roomy(room).replace(
        field("width:auto"),
        part(
          "padding:4px;border:1px solid #18181b;background:#ffffff",
          part("height:24px;border:1px solid #52525b;background:#a1a1aa")
        )
      );
    /** A dot in `colour`, and the state it stands for in words. */
    const state = (colour: string, words: string) =>
      `<p style="display:flex;align-items:center;gap:8px;margin:0;font:14px/20px sans-serif">${part(`width:8px;height:8px;border-radius:999px;background:${colour}`)}<b>${words}</b></p>`;
    /** The styles that draw the thumb of a track that is on. */
    const THUMB_STYLES =
      ".track::before { content:''; position:absolute; left:18px; top:2px; width:16px; height:16px; border-radius:999px; background:#ffffff }";
    const styled = (css: string, html: string) =>
      `<style>${css}</style>${html}`;
    /** A track whose thumb its styles draw. */
    const styledTrack = (css: string) =>
      styled(
        THUMB_STYLES,
        part(
          `position:relative;width:36px;height:20px;border-radius:999px;${css}`
        ).replace("<span", '<span class="track"')
      );
    /** The two compared, each in a `control` where it is no instance itself. */
    const heldTo = (drawn: string, built: string) => {
      const [mine, theirs] = [drawn, built].map((html) =>
        html.startsWith("<div") ? html : control(html)
      );
      return partsOf(mine as string, theirs as string);
    };

    it.each<[string, string, string, ...string[]]>([
      [
        "a box in another fill",
        box(),
        box("background:#dc2626"),
        `${BOX}fill #ffffff → #dc2626`,
      ],
      [
        "a box with another border",
        box(),
        box("border-color:#dc2626"),
        `${BOX}border 1 #18181b → 1 #dc2626`,
      ],
      [
        "a box with one side of its border in another colour",
        box(),
        box("border-bottom-color:#dc2626"),
        `${BOX}border bottom 1 #18181b → 1 #dc2626`,
      ],
      [
        "a box without one side of its border",
        box(),
        box("border-left-width:0"),
        `${BOX}border left 1 #18181b → none`,
      ],
      [
        "a box with a wider border",
        box(),
        box("border-width:3px"),
        `${BOX}border 1 #18181b → 3 #18181b`,
      ],
      [
        "a box with other corners",
        box(),
        box("border-radius:0"),
        `${BOX}radius 4 → 0`,
      ],
      [
        "a box over a photo, in another fill",
        inPlate(PHOTO, box()),
        inPlate(PHOTO, box("background:#dc2626")),
        `${BOX}fill #ffffff → #dc2626`,
      ],
      [
        "a box with other corners, at the side of a layer that is round elsewhere",
        inPlate("border-radius:4px", box()),
        inPlate("border-radius:4px", box("border-radius:0")),
        `${BOX}radius 4 → 0`,
      ],
      [
        "a box with other corners, in the corner of a layer that is less round",
        inPlate("border-radius:1px;overflow:hidden", cornered()),
        inPlate(
          "border-radius:1px;overflow:hidden",
          cornered("border-radius:0")
        ),
        "1. *Control* (control): a box in it, 16×16 at 0, 0: radius 4 → 0",
      ],
      [
        "a track in another fill",
        track(),
        track("background:#dc2626"),
        `${TRACK}fill #18181b → #dc2626`,
      ],
      [
        "a thumb in another fill",
        track(),
        track("", "background:#dc2626"),
        `${THUMB}fill #ffffff → #dc2626`,
      ],
      [
        "a thumb that is smaller",
        track(),
        track("", "width:12px;height:12px"),
        `${THUMB}size 16×16 → 12×12`,
      ],
      [
        "a track that is larger",
        track(),
        track("width:44px;height:24px", "left:26px;top:4px"),
        `${TRACK}size 36×20 → 44×24`,
        "   - follows from it: *Control* (control): inset top 2 → 0",
        "   - follows from it: *Control* (control): inset right 164 → 156",
        "   - follows from it: *Control* (control): inset bottom 2 → 0",
      ],
      [
        "a field with another border",
        titled(field()),
        titled(field("border-color:#dc2626")),
        `${FIELD_IN}border 1 #e4e4e7 → 1 #dc2626`,
      ],
      [
        "a field in another fill",
        titled(field()),
        titled(field("background:#dc2626")),
        `${FIELD_IN}fill #ffffff → #dc2626`,
      ],
      [
        "a track in another fill, its thumb drawn by its styles",
        track(),
        styledTrack("background:#dc2626"),
        `${TRACK}fill #18181b → #dc2626`,
      ],
      [
        "a ticked box in another fill, its tick drawn by its styles",
        ticked(),
        styled(
          `.ticked::before { content:''; position:absolute; left:1px; top:1px; width:12px; height:12px; background:url("${SAIL}") }`,
          box("position:relative;background:#dc2626").replace(
            "<span",
            '<span class="ticked"'
          )
        ),
        `${BOX}fill #18181b → #dc2626`,
      ],
      [
        "a fill around all the words of a layer with one of its own",
        filled(part("height:24px;background:#dc2626", "<b>Pier</b>")),
        filled(part("height:24px", "<b>Pier</b>")),
        "1. *Control* (control): a box in it, 27×24 at 8, 0: fill #dc2626 → none",
      ],
      [
        "a track and its thumb that are larger",
        track(),
        track("width:44px;height:24px", "left:22px;width:20px;height:20px"),
        `${TRACK}size 36×20 → 44×24`,
        "   - follows from it: *Control* (control): a box in it, 16×16 at 18, 4: size 16×16 → 20×20",
        "   - follows from it: *Control* (control): inset top 2 → 0",
        "   - follows from it: *Control* (control): inset right 164 → 156",
        "   - follows from it: *Control* (control): inset bottom 2 → 0",
      ],
      [
        "a box with a larger one beside a field that fills the row",
        titled(rowed(box())),
        titled(rowed(box("width:20px;height:20px"))),
        "1. *Titled* (titled): a box in it, 16×16 at 184, 24: size 16×16 → 20×20",
      ],
      [
        "a fill inside another, around the same words",
        titled(nested("background:#dc2626")),
        titled(nested("")),
        "1. *Titled* (titled): a box in it, 184×24 at 8, 28: fill #dc2626 → none",
      ],
      [
        "a field as wide as its words",
        titled(field()),
        titled(field("width:max-content", drawing("", "margin-left:8px"))),
        `${FIELD_IN}size 200×24 → 102×24`,
      ],
      [
        "a field that is lower",
        titled(field()),
        titled(field("height:20px")),
        `${FIELD_IN}size 200×24 → 200×20`,
        "   - follows from it: *Titled* (titled): inset bottom 2 → 0",
        "   - follows from it: *Titled* (titled): gap 2 → 0",
      ],
      [
        "fields that share the width of a layer that is wider",
        paired(200),
        paired(300),
        "1. *Titled* (titled): size 200×24 → 300×24",
        "   - follows from it: *Titled* (titled): a box in it, 96×24 at 0, 0: size 96×24 → 146×24",
        "   - follows from it: *Titled* (titled): a box in it, 96×24 at 104, 0: size 96×24 → 146×24",
        "   - follows from it: *Titled* (titled): gap 43 → 93",
      ],
      [
        "a field that more padding of its layer leaves less room",
        roomy(8),
        roomy(16),
        "1. *Titled* (titled): inset top 8 → 16",
        "2. *Titled* (titled): inset bottom 10 → 18",
        "3. *Titled* (titled): inset left 8 → 16",
        "   - follows from it: *Titled* (titled): a box in it, 184×24 at 8, 28: size 184×24 → 168×24",
      ],
      [
        "a button in another fill",
        titled(pierButton()),
        titled(pierButton("background:#dc2626")),
        "1. *Titled* (titled): a box in it, 120×24 at 0, 20: fill #18181b → #dc2626",
      ],
      [
        "a button of another size",
        titled(pierButton()),
        titled(pierButton("width:80px;height:32px")),
        "1. *Titled* (titled): a box in it, 120×24 at 0, 20: size 120×24 → 80×32",
      ],
      [
        "one of two buttons in another fill",
        titled(pierButton() + pierButton("margin-top:8px", "Quay")),
        titled(
          pierButton() + pierButton("margin-top:8px;background:#dc2626", "Quay")
        ),
        "1. *Titled* (titled): a box in it, 120×24 at 0, 52: fill #18181b → #dc2626",
      ],
      [
        "a button that is wider, where the next one fills the rest of the row",
        before(80),
        before(100),
        "1. *Titled* (titled): a box in it, 80×24 at 0, 20: size 80×24 → 100×24",
      ],
      [
        "the room around a box in a box, each side of it",
        boxInBox(8),
        boxInBox(16),
        "1. *Titled* (titled): inset top 8 → 16",
        "2. *Titled* (titled): inset bottom 8 → 16",
        "3. *Titled* (titled): inset left 8 → 16",
        "   - follows from it: *Titled* (titled): a box in it, 184×34 at 8, 28: size 184×34 → 168×34",
        "   - follows from it: *Titled* (titled): a box in it, 174×24 at 13, 33: size 174×24 → 158×24",
      ],
      [
        "a dot beside words that say another state, under them",
        titled(state("#16a34a", "Online")),
        titled(state("#a1a1aa", "Offline")),
        '1. Text "Online" → "Offline" (titled)',
        "   - follows from it: *Titled* (titled): a box in it, 8×8 at 0, 26: fill #16a34a → #a1a1aa",
      ],
    ])(
      "is listed once, on the instance, with both values: %s",
      async (_, drawn, built, ...lines) => {
        assert.deepStrictEqual(await heldTo(drawn, built), lines);
      },
      BROWSER_TIMEOUT
    );

    it.each<[string, string, ...string[]]>([
      [
        "in another colour",
        drawing("").replace("#71717a", "#dc2626"),
        `${IN_PICKER}colour #71717a → #dc2626`,
      ],
      [
        "that is larger",
        drawing("", "width:20px;height:20px"),
        `${IN_PICKER}size 16×16 → 20×20`,
        "   - follows from it: *Picker* (picker): gap 139 → 135",
      ],
    ])(
      "is listed where it is an icon %s",
      async (_, built, ...lines) => {
        assert.deepStrictEqual(
          await partsOf(picker(drawing("")), picker(built)),
          lines
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is listed with the fill the build lost under a mark it kept",
      async () => {
        assert.deepStrictEqual(
          await partsOf(
            control(ticked()),
            control(ticked("background:none;border:0;padding:1px"))
          ),
          [`${BOX}fill #18181b → none`]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is listed with the looks the build lost around its words",
      async () => {
        assert.deepStrictEqual(
          await heldTo(
            titled(field()),
            titled(field("background:none;border:0;padding:0 8px"))
          ),
          [`${FIELD_IN}border 1 #e4e4e7 → none`]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of one line for all the instances it is alike in",
      async () => {
        const three = (css: string) =>
          ["control", "picker", "avatar"]
            .map((id) => control(box(css)).replace('"control"', `"${id}"`))
            .join("");
        const lines = await partsOf(
          three(""),
          three("background:#dc2626;border-radius:0")
        );
        assert.deepStrictEqual(lines, [
          `${BOX.replace("):", ") and 2 more like it (picker, avatar):")}fill #ffffff → #dc2626`,
          `${BOX.replace("1.", "2.").replace("):", ") and 2 more like it (picker, avatar):")}radius 4 → 0`,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of one line that names none where several buttons of an instance are alike",
      async () => {
        const two = (css = "") =>
          titled(pierButton(css) + pierButton(`margin-top:8px;${css}`, "Quay"));
        assert.deepStrictEqual(await heldTo(two(), two("background:#dc2626")), [
          "1. *Titled* (titled) and 1 more like it (titled): fill #18181b → #dc2626",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of once where it is missing",
      async () => {
        assert.deepStrictEqual(
          await partsOf(
            control(box() + track()),
            control(box() + part("width:36px;height:20px"))
          ),
          ["1. *Control* (control): a box in it, 36×20 at 24, 2, is missing"]
        );
      },
      BROWSER_TIMEOUT
    );

    /** A mark in the middle of a box, which the styles of the box draw. */
    const DOT =
      ".marked::before { content:''; position:absolute; left:4px; top:4px; width:6px; height:6px; background:#ffffff }";
    const MARKED = '<span class="marked"';
    /** The box of a radio that is chosen. */
    const dotted = (css: string, size = 6) =>
      box(css).replace(
        "</span>",
        `<i style="display:block;width:${size}px;height:${size}px;margin:${(14 - size) / 2}px;border-radius:999px;background:#2563eb"></i></span>`
      );
    /** What lies over the first 24 px of a control. */
    const COVER =
      '<i style="position:absolute;left:0;top:0;width:24px;height:24px;background:#e4e4e7"></i>';
    /** How far something is, as a bar in its track. */
    const rail = (css: string, bar: string) =>
      part(
        `width:120px;height:8px;border-radius:999px;background:#e4e4e7;${css}`,
        part(`width:120px;height:8px;background:#18181b;${bar}`)
      );
    /** A tile, and what draws a line 3 px wide around a smaller one. */
    const plate = (css: string) =>
      part(
        `width:40px;height:40px;border-radius:7px;background:#ffffff;${css}`
      );
    const ringed = (inside: string) =>
      part(
        "width:40px;height:40px;padding:3px;border-radius:7px;box-shadow:inset 0 0 0 3px #18181b",
        inside
      );
    /** A checkbox's box as one drawing. */
    const drawnBox =
      '<svg viewBox="0 0 16 16" style="display:block;width:16px;height:16px"><rect x="0.5" y="0.5" width="15" height="15" rx="3.5" fill="#ffffff" stroke="#18181b"/></svg>';
    /** A box, and a drawing that fills the rest of the row. */
    const strip = (gap: string) =>
      part(
        `display:flex;gap:${gap};width:200px;height:24px`,
        `${box()}${drawing("", "flex:1;width:auto;height:24px")}`
      );
    /** `html` in the one cell of a grid. */
    const laid = (html: string) => html.replace("flex:none", "grid-area:1/1");
    /** Words at `size`, and an icon as large as they are. */
    const sized = (size: string) =>
      `<p style="display:flex;align-items:center;margin:0;font:${size}/28px sans-serif"><b>Pier</b>${drawing("", "width:1em;height:1em")}</p>`;
    /** Two boxes, one right under the other. */
    const ruled = (upper: string, lower: string) =>
      [upper, lower]
        .map((css) => part(`width:200px;height:40px;background:#f4f4f5;${css}`))
        .join("");
    const inRow = (of: string[]) =>
      part("display:flex;gap:8px;width:max-content", of.join(""));
    /** Words in `face`, and the two fields that share what they leave of a row. */
    const besideWords = (face: string) =>
      `<div data-ed-node="titled" style="display:flex;gap:8px;width:400px;font:14px/20px ${face}"><b>The north end</b>${field("flex:1;width:auto", "").repeat(2)}</div>`;
    /** Words in a box `width` px wide, in the colour of what is around it. */
    const label = (width: number, colour: string) =>
      part(
        `width:${width}px;background:${colour};font:14px/20px sans-serif`,
        "<b>Pier</b>"
      );
    /** The two cells of a row, whose words stand at its ends. */
    const cells = (width: number, css: string) =>
      titled(
        `<div style="display:flex">${part(`width:${width}px;height:24px;font:14px/24px sans-serif;${css}`, "<b>Pier</b>")}${part(`flex:1;height:24px;font:14px/24px sans-serif;text-align:right;${css}`, "<b>Quay</b>")}</div>`
      );
    /** Two rows in one fill, whose words stay where the line between them moves. */
    const rows = (height: number) =>
      titled(
        [
          part(`height:${height}px;padding-top:10px`, "<b>Pier</b>"),
          part(
            `height:${80 - height}px;padding-top:${50 - height}px`,
            "<b>Quay</b>"
          ),
        ]
          .join("")
          .replaceAll(
            "box-sizing:border-box;",
            "box-sizing:border-box;background:#f4f4f5;font:14px/20px sans-serif;"
          )
      );
    /** How many of three steps are done. */
    const steps = (done: number) =>
      inRow(
        [0, 1, 2].map((k) =>
          part(
            `width:40px;height:4px;background:${k < done ? "#18181b" : "#e4e4e7"}`
          )
        )
      );
    /** How many of four stars are given. */
    const stars = (given: number) =>
      inRow(
        [0, 1, 2, 3].map((k) =>
          drawing("").replace("#71717a", k < given ? "#f59e0b" : "#e4e4e7")
        )
      );
    /** A button as wide as its words, which sit in its box. */
    const badge = part(
      "width:max-content;padding:0 8px;background:#f4f4f5;font:14px/20px sans-serif",
      "Pier"
    );
    it.each<[string, string, string, ...string[]]>([
      ["the same box in other elements", box(), box().replaceAll("span", "b")],
      [
        "the browser's own checkbox",
        box(),
        '<input type="checkbox" style="margin:0">',
        "1. *Control* (control): inset right 184 → 187",
      ],
      [
        "the browser's own checkbox, given looks it does not draw",
        box(),
        '<input type="checkbox" style="width:16px;height:16px;margin:0;border:1px solid #d4d4d8;background:#f4f4f5">',
      ],
      [
        "a border as a shadow",
        box(),
        box("border:0;box-shadow:inset 0 0 0 1px #18181b"),
      ],
      [
        "a border as a shadow around it",
        box(),
        box(
          "border:0;width:14px;height:14px;margin:1px;box-shadow:0 0 0 1px #18181b"
        ),
      ],
      [
        "a border as an outline",
        box(),
        box("border:0;outline:1px solid #18181b;outline-offset:-1px"),
      ],
      [
        "a border as the fill around another",
        box(),
        part(
          "width:16px;height:16px;padding:1px;border-radius:4px;background:#18181b",
          part("height:14px;border-radius:3px;background:#ffffff")
        ),
      ],
      ["a thumb its styles draw", track(), styledTrack("background:#18181b")],
      [
        "a fill an element around it has",
        box(),
        part("border-radius:4px;background:#ffffff", box("background:none")),
      ],
      [
        "a fill on the element in it",
        box(),
        part("width:16px;height:16px;border-radius:4px", box("")),
      ],
      [
        "a border in the colour of its fill, as a fill alone",
        box("background:#18181b"),
        box("background:#18181b;border:0"),
      ],
      [
        "a switch that is off where the design's is on",
        track(),
        track("background:#e4e4e7", "left:2px"),
      ],
      [
        "a box that is ticked where the design's is not",
        box(),
        ticked(),
        "1. *Control* (control): a picture in it, 12×12 at 2, 6, is not in the design",
      ],
      [
        "a ring around the one in focus",
        box(),
        box("box-shadow:0 0 0 3px #93c5fd"),
      ],
      [
        "a colour faded as the design's seen over white",
        box("background:#8c8c8e;border-color:#8c8c8e"),
        box("background:#18181b80;border-color:transparent"),
      ],
      [
        "a colour its opacity fades",
        box("background:#8c8c8d;border:0"),
        box("background:#18181b;border:0;opacity:.5"),
      ],
      [
        "an icon as a mask",
        drawing(""),
        icon("", `mask:url(&quot;${SAIL}&quot;)`),
      ],
      [
        "an icon its opacity fades",
        drawing("").replace("#71717a", "#8c8c8d"),
        drawing("", "opacity:.5").replace("#71717a", "#18181b"),
      ],
      [
        "an icon of another set",
        drawing(""),
        '<svg viewBox="0 0 24 24" style="flex:none;width:16px;height:16px" fill="#71717a"><path d="M4 8h16l-8 8z"/></svg>',
      ],
      [
        "the wrapper of an icon as large as a button",
        drawing(""),
        bare(drawing(""), "padding:4px;margin:-4px"),
      ],
      [
        "a bar its track cuts, as one that is shorter",
        part(
          "width:120px;height:8px;overflow:hidden;background:#e4e4e7",
          part("height:8px;background:#18181b;transform:translateX(-24px)")
        ),
        part(
          "width:120px;height:8px;background:#e4e4e7",
          part("width:96px;height:8px;background:#18181b")
        ),
      ],
      [
        "a part as wide as its words in another face",
        part(
          "padding:0 6px;background:#f4f4f5;font:14px/20px sans-serif",
          "<b>North pier</b>"
        ),
        part(
          "padding:0 6px;background:#f4f4f5;font:14px/20px monospace",
          "<b>North pier</b>"
        ),
        '1. Text "North pier" (control): face sans-serif → monospace',
      ],
      [
        "a field in elements of its own",
        titled(field()),
        titled(part("width:200px", part("", field()))),
      ],
      [
        "a field the browser lays its list out for",
        titled(field()),
        titled(
          `<div style="position:relative"><select style="appearance:none;width:200px;height:24px;padding:0 7px;border:1px solid #e4e4e7;border-radius:6px;background:#ffffff;font:14px/20px sans-serif"><option>North pier</option></select>${drawing("", "position:absolute;right:8px;top:4px")}</div>`
        ),
      ],
      [
        "an option of a list that is no longer the one pointed at",
        titled(option("background:#f4f4f5", "Pier") + option("", "Quay")),
        titled(option("", "Pier") + option("", "Quay")),
      ],
      [
        "another option of a list as the one pointed at",
        titled(option("background:#f4f4f5", "Pier") + option("", "Quay")),
        titled(option("", "Pier") + option("background:#f4f4f5", "Quay")),
        "1. *Titled* (titled): a box in it, 200×28 at 0, 48, fill #f4f4f5, is not in the design",
      ],
      [
        "an icon in the colour of its words, which are listed",
        titled(inked("#71717a")),
        titled(inked("#dc2626")),
        '1. Text "Pier" (titled): colour #71717a → #dc2626',
      ],
      [
        "a field whose border is a ring",
        titled(field()),
        titled(
          field("border:0;padding:0 8px;box-shadow:inset 0 0 0 1px #e4e4e7")
        ),
      ],
      [
        "a switch that is off, whose thumb is in another fill then",
        track(),
        track("", "left:2px;background:#a1a1aa"),
      ],
      [
        "a switch that is off, its thumb drawn by its styles",
        track(),
        styled(
          ".off::before { content:''; position:absolute; left:2px; top:2px; width:16px; height:16px; border-radius:999px; background:#ffffff }",
          part(
            "position:relative;width:36px;height:20px;border-radius:999px;background:#e4e4e7"
          ).replace("<span", '<span class="off"')
        ),
      ],
      [
        "a box that is not ticked where the design's is",
        ticked(),
        box(),
        "1. *Control* (control): a picture in it, 12×12 at 2, 6, is missing",
      ],
      [
        "a radio that is chosen where the design's is not",
        box("border-radius:999px"),
        dotted("border-radius:999px;border-color:#2563eb"),
        "1. *Control* (control): a box in it, 6×6 at 5, 9, fill #2563eb, is not in the design",
      ],
      [
        "a mark its styles draw where the design has none",
        box(),
        styled(
          DOT,
          box("position:relative;background:#18181b").replace("<span", MARKED)
        ),
      ],
      [
        "what something over it hides",
        box() + COVER,
        box("background:#dc2626") + COVER,
      ],
      [
        "a line under it as an element of its own",
        part(
          "width:80px;height:24px;background:#f4f4f5;border-bottom:1px solid #18181b"
        ),
        part(
          "position:relative;width:80px;height:24px;background:#f4f4f5",
          part(
            "position:absolute;left:0;bottom:0;width:80px;height:1px;background:#18181b"
          )
        ),
      ],
      [
        "a line under it as an element after it",
        part(
          "width:80px;height:24px;background:#f4f4f5;border-bottom:1px solid #18181b"
        ),
        part(
          "width:80px",
          part("height:23px;background:#f4f4f5") +
            part("height:1px;background:#18181b")
        ),
      ],
      [
        "a bar with the corners of the track that cuts it",
        rail("overflow:hidden", "width:80px;border-radius:999px"),
        rail("overflow:hidden", "width:80px"),
      ],
      [
        "corners that an element around it cuts",
        box("border:0;background:#18181b"),
        part(
          "border-radius:4px;overflow:hidden",
          box("border:0;border-radius:0;background:#18181b")
        ),
      ],
      [
        "a box that its layer cuts away",
        inPlate("overflow:hidden", box("position:absolute;left:200px")),
        inPlate(
          "overflow:hidden",
          box("position:absolute;left:200px;background:#dc2626")
        ),
      ],
      [
        "words in a box that their layer cuts away",
        inPlate("overflow:hidden", pierButton("position:absolute;left:200px")),
        inPlate(
          "overflow:hidden",
          pierButton("position:absolute;left:200px;width:100px")
        ),
      ],
      [
        "the fill of a box of words that their layer cuts away",
        inPlate("overflow:hidden", pierButton("position:absolute;left:200px")),
        inPlate(
          "overflow:hidden",
          pierButton("position:absolute;left:200px;background:#dc2626")
        ),
      ],
      [
        "corners that the layer it is in the corner of cuts",
        inPlate("border-radius:4px;overflow:hidden", cornered()),
        inPlate(
          "border-radius:4px;overflow:hidden",
          cornered("border-radius:0")
        ),
      ],
      [
        "a faded fill over a photo, as another that may look the same",
        inPlate(PHOTO, box("border:0;background:#18181b80")),
        inPlate(PHOTO, box("border:0;background:#52525b")),
      ],
      [
        "a switch that is faded, as one that is disabled is",
        track(),
        track("opacity:.5"),
      ],
      [
        "a colour as a gradient",
        box("background:#18181b;border:0"),
        box("background:linear-gradient(#18181b, #18181b);border:0"),
      ],
      [
        "a border faded as the design's seen over its fill",
        box("border-color:#8c8c8d"),
        box("border-color:#18181b80;background-clip:padding-box"),
      ],
      [
        "a faded fill over another, which is listed",
        `<div data-ed-node="control" style="width:200px;height:24px;background:#ffffff">${box("border:0;background:#18181b80")}</div>`,
        `<div style="width:200px;height:24px;background:#dc2626">${box("border:0;background:#18181b80")}</div>`,
        "1. *Control* (control): fill #ffffff → #dc2626",
      ],
      [
        "two icons over each other in another order",
        part(
          "display:grid",
          `${laid(drawing(""))}${laid(drawing("").replace("#71717a", "#dc2626"))}`
        ),
        part(
          "display:grid",
          `${laid(drawing("").replace("#71717a", "#dc2626"))}${laid(drawing(""))}`
        ),
      ],
      [
        "an icon in a gradient",
        drawing(""),
        `<svg viewBox="0 0 16 16" style="flex:none;width:16px;height:16px"><linearGradient id="sheen"><stop stop-color="#71717a"/><stop offset="1" stop-color="#71717a"/></linearGradient><path d="M4 6l4 4 4-4" stroke="url(#sheen)" fill="none"/></svg>`,
      ],
      [
        "no fill behind a photo that hides it",
        part("width:24px;height:24px;background:#f4f4f5", photo()),
        part("width:24px;height:24px", photo()),
      ],
      [
        "a fill its styles lay over it",
        box("background:#f4f4f5"),
        styled(
          ".laid { position:relative } .laid::before { content:''; position:absolute; inset:0; background:#f4f4f5 }",
          box().replace("<span", '<span class="laid"')
        ),
      ],
      [
        "a field whose border is drawn beside its words",
        titled(field()),
        titled(
          `<div style="position:relative">${field("border:0;background:none;padding:0 8px")}<i style="position:absolute;inset:0;border:1px solid #e4e4e7;border-radius:6px"></i></div>`
        ),
      ],
      [
        "an icon as large as its words, which are listed",
        titled(sized("14px")),
        titled(sized("18px")),
        '1. Text "Pier" (titled): size 14 → 18',
      ],
      [
        "a photo cut to the same place",
        avatar("", photo()),
        avatar("", photo("width:48px;height:48px;margin:-4px")),
      ],
      [
        "an icon with less room around its drawing",
        drawing("", "width:24px;height:24px"),
        drawing("", "width:20px;height:17px"),
        "1. *Control* (control): inset top 0 → 4",
        "2. *Control* (control): inset right 176 → 180",
        "3. *Control* (control): inset bottom 0 → 4",
      ],
      [
        "a wide border as a shadow of an element around it",
        plate("border:3px solid #18181b"),
        ringed(plate("width:34px;height:34px;border-radius:4px")),
      ],
      [
        "a wide border the design has as a shadow of an element around it",
        ringed(plate("width:34px;height:34px;border-radius:4px")),
        plate("border:3px solid #18181b"),
      ],
      [
        "a mark the browser draws in the design",
        '<input type="checkbox" style="width:16px;height:16px;margin:0;border:1px solid #d4d4d8;background:#f4f4f5">',
        box(),
      ],
      [
        "what it is drawn over as its layer, which is listed",
        `<div data-ed-node="control" style="display:flex;width:200px;height:24px;background:#f4f4f5">${part("width:200px;height:24px;background:#f4f4f5")}</div>`,
        `<div style="display:flex;width:200px;height:24px;background:#dc2626">${part("width:200px;height:24px;border-radius:4px;background:#dc2626")}</div>`,
        "1. *Control* (control): fill #f4f4f5 → #dc2626",
        "2. *Control* (control): radius 0 → 4",
      ],
      ["a box as a drawing", box(), part("width:16px;height:16px", drawnBox)],
      [
        "a border as a drawing over its fill",
        box(),
        box("position:relative;border:0").replace(
          "</span>",
          `${drawnBox}</span>`
        ),
        "1. *Control* (control): a picture in it, 16×16 at 0, 4, is not in the design",
      ],
      [
        "a gradient as one colour",
        box("background:linear-gradient(#18181b, #18181b);border:0"),
        box("background:#18181b;border:0"),
      ],
      [
        "a gradient under a mark that styles draw on both",
        styled(DOT, box("position:relative").replace("<span", MARKED)),
        styled(
          DOT,
          box(
            "position:relative;background:linear-gradient(#ffffff, #ffffff)"
          ).replace("<span", MARKED)
        ),
      ],
      [
        "a box the design has as a drawing",
        part("width:16px;height:16px;background:#f4f4f5", drawnBox),
        box(),
        "1. *Control* (control): a picture in it, 16×16 at 0, 4, is missing",
      ],
      [
        "an icon as a mask over a gradient",
        drawing(""),
        icon(
          "",
          `background:linear-gradient(#71717a, #71717a);mask:url(&quot;${SAIL}&quot;)`
        ),
      ],
      [
        "an icon where the design's is not shown yet",
        drawing("").replace("#71717a", "transparent"),
        drawing(""),
      ],
      [
        "a field whose border is a ring beside its words",
        titled(field()),
        titled(
          `<div style="position:relative">${field("border:0;background:none;padding:0 8px")}<i style="position:absolute;inset:0;border-radius:6px;box-shadow:inset 0 0 0 1px #e4e4e7"></i></div>`
        ),
      ],
      [
        "a picture in the room that a wider gap leaves it",
        strip("8px"),
        strip("20px"),
        "1. *Control* (control): gap 8 → 20",
      ],
      [
        "a field in the room that a lost one left",
        titled(rowed(box())),
        titled(rowed("")),
        "1. *Titled* (titled): a box in it, 16×16 at 184, 24, is missing",
      ],
      [
        "a wide fill around another as its border",
        box("border-width:2px"),
        part(
          "width:16px;height:16px;padding:2px;border-radius:4px;background:#18181b",
          part("height:12px;border-radius:2px;background:#ffffff")
        ),
      ],
      [
        "a line under one box as the line over the next",
        ruled("border-bottom:1px solid #18181b", ""),
        ruled("", "border-top:1px solid #18181b"),
      ],
      [
        "a thumb with a clear edge around its fill",
        track(),
        track(
          "",
          "left:16px;top:0;box-sizing:border-box;width:20px;height:20px;border:2px solid transparent;background-clip:padding-box"
        ),
      ],
      [
        "a tile whose fill stops at its padding",
        plate("border-radius:0;background:#18181b"),
        part(
          "width:48px;height:48px;margin:-4px;padding:4px;background:#18181b content-box"
        ),
        "1. *Control* (control): inset top -8 → -12",
        "2. *Control* (control): inset right 160 → 156",
        "3. *Control* (control): inset bottom -8 → -12",
        "4. *Control* (control): inset left 0 → -4",
      ],
      [
        "a faded switch in the colours that are seen",
        track("opacity:.5", "background:#a1a1aa"),
        track("background:#8c8c8d", "background:#d0d0d5"),
      ],
      [
        "fields beside words in another face",
        besideWords("sans-serif"),
        besideWords("monospace"),
        '1. Text "The north end" (titled): face sans-serif → monospace',
        "   - follows from it: *Titled* (titled): gap 92 → 84",
      ],
      [
        "a narrower box around words in the colour of the page",
        titled(label(160, "#ffffff")),
        titled(label(120, "#ffffff")),
      ],
      [
        "a narrower box around words in the colour of its instance",
        filled(label(160, "#f4f4f5")),
        filled(label(120, "#f4f4f5")),
      ],
      [
        "cells in one fill that share their row another way",
        cells(140, "background:#f4f4f5"),
        cells(100, "background:#f4f4f5"),
      ],
      [
        "cells over one line that share their row another way",
        cells(140, "border-bottom:1px solid #e4e4e7"),
        cells(100, "border-bottom:1px solid #e4e4e7"),
      ],
      [
        "rows in one fill that share their height another way",
        rows(40),
        rows(50),
      ],
      [
        "the line around two fields as the lines of each",
        titled(
          part(
            "display:flex;width:200px;height:24px;border:1px solid #e4e4e7",
            part(
              "width:39px;border-right:1px solid #e4e4e7;background:#f4f4f5"
            ) + part("flex:1")
          )
        ),
        titled(
          part(
            "display:flex;width:200px;height:24px",
            part("width:40px;border:1px solid #e4e4e7;background:#f4f4f5") +
              part("flex:1;border:1px solid #e4e4e7;border-left:0")
          )
        ),
      ],
      ["more of the steps as done", steps(1), steps(2)],
      ["fewer stars as given", stars(3), stars(2)],
      [
        "a button as wide as its words in an element of its own",
        titled(badge),
        titled(part("", badge)),
      ],
    ])(
      "is not listed where the build draws %s",
      async (_, drawn, built, ...lines) => {
        assert.deepStrictEqual(await heldTo(drawn, built), lines);
      },
      BROWSER_TIMEOUT
    );

    /** The place of an icon 24 px wide, with `inside` in the middle of it. */
    const seat = (inside: string) =>
      part(
        "display:flex;align-items:center;justify-content:center;width:24px;height:24px",
        inside
      );
    /** A person's round picture, and the dot in its corner. */
    const badged = (css = "") =>
      part(
        "position:relative;width:24px;height:24px;border-radius:999px;background:#d4d4d8",
        part(
          `position:absolute;right:0;bottom:0;width:8px;height:8px;border-radius:999px;background:#16a34a;${css}`
        )
      );
    /** The handle of a slider, and the halo around it. */
    const handle = (css = "", halo = "") =>
      part(
        "position:relative;width:24px;height:24px",
        part(
          `position:absolute;left:0;top:0;width:24px;height:24px;border-radius:999px;background:#dbeafe;${halo}`
        ) +
          part(
            `position:absolute;left:4px;top:4px;width:16px;height:16px;border-radius:999px;background:#2563eb;${css}`
          )
      );
    /** An instance 24 px wide and high, with `inside` in the middle of it. */
    const square = (inside: string, css = "") =>
      `<div data-ed-node="control" style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;${css}">${inside}</div>`;
    const disc = (size: number, css = "", inside = "") =>
      part(
        `display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:999px;background:#2563eb;${css}`,
        inside
      );
    /** What clips `inside` at its sides alone. */
    const narrow = (inside: string) =>
      part(
        "display:flex;align-items:center;justify-content:center;overflow:hidden;width:20px;height:32px",
        inside
      );
    /** A dot `size` px wide, in the middle of its place. */
    const dot = (size: number) =>
      part(
        "display:flex;align-items:center;justify-content:center;width:16px;height:16px",
        part(
          `width:${size}px;height:${size}px;border-radius:999px;background:#18181b`
        )
      );
    const dots = (sizes: number[]) =>
      part(
        "display:flex;align-items:center;gap:4px;width:80px",
        sizes.map(dot).join("")
      );
    /** Two instances side by side, each a dot of its size. */
    const dotLayers = (first: number, last: number, more = "") =>
      `<div data-ed-node="group" style="display:flex;align-items:center;gap:8px;width:80px"><div data-ed-node="avatar">${dot(first)}</div><div data-ed-node="banner" style="${more}">${dot(last)}</div></div>`;
    /** An icon, and a smaller one alike over it. */
    const doubled = (over: string) =>
      seat(
        part(
          "position:relative;display:flex",
          drawing("") +
            (over && drawing("", `position:absolute;left:4px;top:4px;${over}`))
        )
      );
    /** The icon of `drawing`, `size` px wide in the middle of the box it is cut from. */
    const masked = (wide: number, size: number) =>
      part(
        `width:${wide}px;height:${wide}px;background:#71717a;mask:url(&quot;${SAIL}&quot;) center/${size}px ${size}px no-repeat`
      );
    const DOTTED = "1. *Control* (control): a box in it, 6×6 at 5, 9: ";
    const TICKED = "1. *Control* (control): a picture in it, 12×12 at 2, 6: ";
    const SEATED = "1. *Control* (control): a picture in it, 16×16 at 4, 4: ";
    const BADGE = "1. *Control* (control): a box in it, 8×8 at 16, 16: ";
    const squared = (size: number, css = "") =>
      `width:${size}px;height:${size}px;${css}`;
    /** The space around an icon in the middle of its seat, which its size changes. */
    const spaced = (more: number) => [
      `   - follows from it: *Control* (control): inset top 4 → ${4 + more}`,
      `   - follows from it: *Control* (control): inset right 180 → ${180 + more}`,
      `   - follows from it: *Control* (control): inset bottom 4 → ${4 + more}`,
      `   - follows from it: *Control* (control): inset left 4 → ${4 + more}`,
    ];

    it.each<[string, string, string, ...string[]]>([
      ...[11, 10, 8, 6].map((size): [string, string, string, string] => [
        `a thumb ${size} px wide`,
        track(),
        track("", squared(size)),
        `${THUMB}size 16×16 → ${size}×${size}`,
      ]),
      [
        "a thumb half as large, in the middle of its height at the end of its track",
        track(),
        track("", squared(8, "left:26px;top:6px")),
        `${THUMB}size 16×16 → 8×8`,
      ],
      [
        "a thumb half as large in an element of its place",
        track(),
        track("", "background:none", part(`${squared(8)};background:#ffffff`)),
        `${THUMB}size 16×16 → 8×8`,
      ],
      [
        "a thumb larger than its track",
        track(),
        track("", squared(24, "left:14px;top:-2px")),
        `${THUMB}size 16×16 → 24×24`,
      ],
      [
        "a whole switch half as large",
        track(),
        track(
          "width:18px;height:10px",
          "left:9px;top:1px;width:8px;height:8px"
        ),
        `${TRACK}size 36×20 → 18×10`,
        "   - follows from it: *Control* (control): a box in it, 16×16 at 18, 4: size 16×16 → 8×8",
        "   - follows from it: *Control* (control): inset top 2 → 7",
        "   - follows from it: *Control* (control): inset right 164 → 182",
        "   - follows from it: *Control* (control): inset bottom 2 → 7",
      ],
      [
        "the dot of a radio twice as large",
        dotted("border-radius:999px"),
        dotted("border-radius:999px", 12),
        `${DOTTED}size 6×6 → 12×12`,
      ],
      [
        "a tick half as large",
        ticked(),
        ticked().replace(
          "width:12px;height:12px;margin:1px",
          "width:6px;height:6px;margin:4px"
        ),
        `${TICKED}size 12×12 → 6×6`,
      ],
      [
        "an icon half as large",
        seat(drawing("")),
        seat(drawing("", squared(8))),
        `${SEATED}size 16×16 → 8×8`,
        ...spaced(4),
      ],
      [
        "an icon half as large again",
        seat(drawing("")),
        seat(drawing("", squared(24))),
        `${SEATED}size 16×16 → 24×24`,
        ...spaced(-4),
      ],
      [
        "an icon as large as the button it is in",
        square(drawing(""), "background:#e4e4e7"),
        square(drawing("", squared(24)), "background:#e4e4e7"),
        "1. *Control* (control): a picture in it, 16×16 at 4, 4: size 16×16 → 24×24",
        "   - follows from it: *Control* (control): inset top 4 → 0",
        "   - follows from it: *Control* (control): inset right 4 → 0",
        "   - follows from it: *Control* (control): inset bottom 4 → 0",
        "   - follows from it: *Control* (control): inset left 4 → 0",
      ],
      [
        "a dot half as large in the corner of what it is on",
        badged(),
        badged(squared(4)),
        `${BADGE}size 8×8 → 4×4`,
      ],
      [
        "a handle half as large in its halo",
        handle(),
        handle(squared(8, "left:8px;top:8px")),
        "1. *Control* (control): a box in it, 16×16 at 4, 4: size 16×16 → 8×8",
      ],
      [
        "a handle as large as its halo was, in a larger halo",
        handle(),
        handle(
          squared(24, "left:0;top:0"),
          "left:-3px;top:-3px;width:30px;height:30px"
        ),
        "1. *Control* (control): a box in it, 24×24 at 0, 0: size 24×24 → 30×30",
        "   - follows from it: *Control* (control): inset top 0 → -3",
        "   - follows from it: *Control* (control): inset right 176 → 173",
        "   - follows from it: *Control* (control): inset bottom 0 → -3",
        "   - follows from it: *Control* (control): inset left 0 → -3",
        "2. *Control* (control): a box in it, 16×16 at 4, 4: size 16×16 → 24×24",
      ],
      [
        "a thumb half as large, drawn by two elements",
        track(),
        track(
          "",
          squared(8),
          part("width:100%;height:100%;border-radius:999px;background:#ffffff")
        ),
        `${THUMB}size 16×16 → 8×8`,
      ],
      [
        "a thumb in a track that clips, which cuts nothing of it",
        track("overflow:hidden"),
        track("overflow:hidden", squared(8)),
        `${THUMB}size 16×16 → 8×8`,
      ],
      [
        "a thumb higher than its track, which clips it",
        track("overflow:hidden"),
        track("overflow:hidden", squared(24, "left:10px;top:-2px")),
        `${THUMB}size 16×16 → 24×24`,
      ],
      [
        "a disc wider than what holds it, which clips it",
        narrow(disc(16)),
        narrow(disc(24)),
        "1. *Control* (control): a box in it, 16×16 at 2, 4: size 16×16 → 24×24",
        "   - follows from it: *Control* (control): inset top 4 → 0",
        "   - follows from it: *Control* (control): inset right 182 → 178",
        "   - follows from it: *Control* (control): inset bottom 4 → 0",
        "   - follows from it: *Control* (control): inset left 2 → -2",
      ],
      [
        "an icon turned by a right angle",
        seat(drawing("", "transform:rotate(90deg)")),
        seat(drawing("", squared(24, "transform:rotate(90deg)"))),
        "1. *Control* (control): a picture in it, 16×16 at 4, 4: size 16×16 → 24×24",
        ...spaced(-4),
      ],
      [
        "a disc as large as its wrapper, under an icon",
        seat(disc(16, "", drawing("", squared(8)))),
        seat(disc(24, "", drawing("", squared(8)))),
        "1. *Control* (control): a box in it, 16×16 at 4, 4: size 16×16 → 24×24",
        ...spaced(-4),
      ],
      [
        "a dot as large as one of another layer, which is larger",
        dotLayers(12, 6, "padding:4px"),
        dotLayers(6, 6, "padding:4px"),
        "1. *Avatar* (avatar): a box in it, 12×12 at 2, 2: size 12×12 → 6×6",
        "   - follows from it: *Avatar* (avatar): inset top 2 → 5",
        "   - follows from it: *Avatar* (avatar): inset right 2 → 5",
        "   - follows from it: *Avatar* (avatar): inset bottom 2 → 5",
        "   - follows from it: *Avatar* (avatar): inset left 2 → 5",
      ],
      [
        "a thumb half as large and in another fill",
        track(),
        track("", squared(8, "background:#dc2626")),
        `${THUMB}fill #ffffff → #dc2626`,
        `${THUMB.replace("1.", "2.")}size 16×16 → 8×8`,
      ],
      [
        "an icon half as large again and in another colour",
        seat(drawing("")),
        seat(drawing("", squared(24)).replace("#71717a", "#dc2626")),
        `${SEATED}colour #71717a → #dc2626`,
        ...spaced(-4),
        `${SEATED.replace("1.", "2.")}size 16×16 → 24×24`,
      ],
    ])(
      "is listed once, with both sizes, however far they are apart: %s",
      async (_, drawn, built, ...lines) => {
        assert.deepStrictEqual(await heldTo(drawn, built), lines);
      },
      BROWSER_TIMEOUT
    );

    const LOST_THUMB = `${THUMB.slice(0, -2)}, is missing`;
    /** A small dot on a track, `css` saying where. */
    const speck = (css: string) =>
      part(
        `position:absolute;width:6px;height:6px;border-radius:999px;background:#ffffff;${css}`
      );
    it.each<[string, string, string, ...string[]]>([
      [
        "a dot elsewhere on the track",
        track(),
        bareTrack(speck("left:4px;top:7px")),
        LOST_THUMB,
        "2. *Control* (control): a box in it, 6×6 at 4, 9, fill #ffffff, is not in the design",
      ],
      [
        "a box twice as large, which the check calls missing",
        part(`${squared(8)};border:1px solid #18181b;background:#ffffff`),
        part(`${squared(16)};border:1px solid #18181b;background:#ffffff`),
        "1. *Control* (control): a box in it, 8×8 at 0, 8, is missing",
      ],
      [
        "an icon under the lost one, that has its own place",
        doubled(squared(8)),
        doubled(""),
      ],
      [
        "a dot off its corners and its middle",
        track(),
        bareTrack(speck("left:21px;top:5px")),
      ],
      [
        "two dots in its corners",
        track(),
        bareTrack(speck("left:18px;top:2px") + speck("left:28px;top:12px")),
      ],
      [
        "a line at its side",
        track(),
        bareTrack(speck("left:18px;top:2px;width:2px;height:16px")),
      ],
      [
        "an icon in its middle",
        track(),
        bareTrack(
          drawing(
            "",
            "position:absolute;left:22px;top:6px;width:8px;height:8px"
          )
        ),
        "1. *Control* (control): a picture in it, 8×8 at 22, 8, is not in the design",
      ],
      [
        "another icon in its middle",
        seat(drawing("")),
        seat(drawing("", squared(24)).replace("M4 6l4 4 4-4", "M3 8l4 4 6-8")),
      ],
      [
        "a dot on a plate the design has not",
        track(),
        bareTrack(
          part(
            "position:absolute;left:4px;top:2px;width:30px;height:16px;background:#dc2626",
            speck("left:19px;top:5px")
          )
        ),
      ],
      [
        "a dot with an icon in it",
        track(),
        bareTrack(
          speck("left:18px;top:2px;width:12px;height:12px").replace(
            "</span>",
            `${drawing("", squared(8))}</span>`
          )
        ),
        "1. *Control* (control): a picture in it, 8×8 at 18, 4, is not in the design",
      ],
      [
        "a plate around what is beside it",
        control(disc(12) + drawing("", squared(8))),
        control(
          disc(
            24,
            "background:#dc2626",
            drawing("", squared(8, "margin-left:14px"))
          )
        ),
        "1. *Control* (control): a box in it, 12×12 at 0, 6, is missing",
        "   - follows from it: *Control* (control): inset right 172 → 177",
        "   - follows from it: *Control* (control): inset left 20 → 15",
        "2. *Control* (control): a box in it, 24×24 at 0, 0, fill #dc2626, is not in the design",
      ],
      [
        "a disc as large as the instance",
        square(disc(16)),
        square(disc(24)),
        "1. *Control* (control): fill none → #2563eb",
      ],
      [
        "a wrapper with the fill of the instance",
        square(disc(16), "background:#fef3c7"),
        square(part("width:24px;height:24px;background:#fef3c7")),
        "1. *Control* (control): a box in it, 16×16 at 4, 4, is missing",
      ],
      [
        "a dot at its place, where one of two like it may be the part, which moved",
        track("width:140px"),
        bareTrack(
          speck("left:80px;top:2px;width:16px;height:16px") +
            speck("left:110px;top:2px;width:16px;height:16px") +
            speck("left:23px;top:7px"),
          "width:140px"
        ),
        "1. *Control* (control): a box in it, 16×16 at 110, 4, fill #ffffff, is not in the design",
      ],
      [
        "a plate around the dot beside it",
        control(disc(12) + disc(6, "background:#dc2626")),
        control(
          disc(
            16,
            "background:#e4e4e7",
            disc(6, "background:#dc2626;margin-left:8px")
          )
        ),
        "1. *Control* (control): inset right 174 → 185",
        "2. *Control* (control): inset left 20 → 9",
      ],
      [
        "a disc in the middle of the side of a ticked box",
        ticked(),
        disc(8, "margin-left:8px"),
      ],
      [
        "a dot in a halo the design has not",
        track(),
        track(
          "",
          "left:14px;top:-2px;width:24px;height:24px;background:#dbeafe",
          speck("left:8px;top:8px;width:8px;height:8px")
        ),
      ],
      [
        "a handle as large as its halo",
        handle(),
        handle(squared(24, "left:0;top:0")),
        "1. *Control* (control): a box in it, 24×24 at 0, 0: fill #dbeafe → #2563eb",
      ],
      [
        "a dot that may be either of the two parts it lost",
        handle(),
        part(
          "position:relative;width:24px;height:24px",
          part(
            "position:absolute;left:8px;top:8px;width:8px;height:8px;border-radius:999px;background:#2563eb"
          )
        ),
      ],
    ])(
      "takes no stranger near its place for a lost one: %s",
      async (_, drawn, built, ...lines) => {
        assert.deepStrictEqual(await heldTo(drawn, built), lines);
      },
      BROWSER_TIMEOUT
    );

    it.each<[string, string, string, ...string[]]>([
      [
        "an icon in a drawing with more room around it",
        seat(drawing("")),
        seat(drawing("", squared(24)).replace("0 0 16 16", "-4 -4 24 24")),
      ],
      [
        "an icon with padding of its own",
        seat(drawing("")),
        seat(drawing("", squared(24, "box-sizing:border-box;padding:4px"))),
      ],
      [
        "an icon without the padding the design's has",
        seat(drawing("", squared(24, "box-sizing:border-box;padding:4px"))),
        seat(drawing("")),
      ],
      [
        "an icon drawn half as large as it is built",
        seat(drawing("")),
        seat(drawing("", "transform:scale(0.5)")),
      ],
      [
        "an icon in a button drawn half as large as it is built",
        square(seat(drawing(""))),
        square(seat(drawing("")).replace("display", "scale:0.5;display")),
      ],
      [
        "a thumb that is growing",
        track(),
        `<style>@keyframes grow { from { width:8px } to { width:8.1px } }</style>${track("", "height:8px;animation:grow 99s")}`,
      ],
      [
        "a thumb cut to a disc",
        track(),
        track(
          "",
          "left:12px;top:-4px;width:28px;height:28px;clip-path:circle(8px)"
        ),
      ],
      [
        "a thumb cut to a disc by a mask that fades",
        track(),
        track(
          "",
          "left:12px;top:-4px;width:28px;height:28px;mask-image:radial-gradient(circle 8px,#000000 98%,transparent)"
        ),
      ],
      ...[
        "overflow:hidden;width:12px;height:12px",
        "clip-path:inset(6px)",
        "mask-image:radial-gradient(circle 6px,#000000 98%,transparent)",
      ].map((css): [string, string, string] => [
        `a disc cut by what holds it, by its ${css.split(":")[0]}`,
        seat(disc(12)),
        seat(part(`flex:none;${css}`, disc(24))),
      ]),
      [
        "a thumb turned by the half of a right angle",
        track(),
        track("", "transform:rotate(45deg)"),
      ],
      [
        "a disc in a box turned so",
        seat(disc(12)),
        seat(part("rotate:45deg", disc(12))),
      ],
      [
        "an icon with room around it in the box it is a mask of",
        seat(masked(16, 16)),
        seat(masked(24, 16)),
      ],
      [
        "a thumb with a halo as its border",
        track(),
        track(
          "",
          "left:14px;top:-2px;width:24px;height:24px;box-sizing:border-box;border:4px solid #a1a1aa"
        ),
      ],
      [
        "a radio that is chosen",
        disc(16, "background:#d4d4d8", disc(14, "background:#ffffff")),
        disc(16, "", disc(6, "background:#ffffff")),
        "1. *Control* (control): a box in it, 16×16 at 0, 4: fill #d4d4d8 → #2563eb",
      ],
      [
        "an icon in an element of the size of its place",
        control(drawing("", "margin:4px")),
        control(seat(drawing(""))),
      ],
      [
        "a larger icon turned the other way, as one that is open",
        seat(drawing("")),
        seat(drawing("", squared(24, "transform:rotate(180deg)"))),
      ],
      [
        "the browser's own checkbox, ticked",
        ticked(),
        `<input type="checkbox" checked style="width:16px;height:16px;margin:0">`,
      ],
      [
        "the browser's own radio, chosen",
        dotted("border-radius:999px"),
        `<input type="radio" checked style="width:16px;height:16px;margin:0">`,
      ],
      [
        "a switch that is off",
        track(),
        track("background:#e4e4e7", "left:2px"),
      ],
      ["a thumb on its way", track(), track("", "left:10px")],
      [
        "a thumb that is pressed, and wider",
        track(),
        track("", "left:10px;width:24px"),
      ],
      ["a thumb of its styles", track(), styledTrack("background:#18181b")],
      [
        "a halo behind the thumb",
        track(),
        track().replace(
          part(
            "position:absolute;left:18px;top:2px;width:16px;height:16px;border-radius:999px;background:#ffffff;"
          ),
          (thumb) =>
            part(
              "position:absolute;left:14px;top:-2px;width:24px;height:24px;border-radius:999px;background:#dbeafe"
            ) + thumb
        ),
        "1. *Control* (control): a box in it, 24×24 at 14, 0, fill #dbeafe, is not in the design",
      ],
      [
        "a spinner for the tick",
        ticked(),
        box("position:relative;background:#18181b").replace(
          "</span>",
          `${part("position:absolute;left:4px;top:4px;width:6px;height:6px;border:1px solid #ffffff;border-radius:999px")}</span>`
        ),
      ],
      [
        "a bar at another value, about as long as it is high",
        rail("", "width:12px"),
        rail("", "width:7px"),
      ],
      [
        "another of the dots as the large one",
        dots([12, 6, 6, 6]),
        dots([6, 6, 12, 6]),
        "1. *Control* (control): inset left 2 → 5",
        "2. *Control* (control): order span, span, span → span, span, span (the stretch that moved, 3 of 4 children)",
      ],
      [
        "none of the dots as the large one",
        dots([12, 6, 6, 6]),
        dots([6, 6, 6, 6]),
      ],
      [
        "the other of two dots as the large one, each an instance",
        dotLayers(12, 6),
        dotLayers(6, 12),
      ],
    ])(
      "is no size told of where the build draws %s",
      async (_, drawn, built, ...lines) => {
        assert.deepStrictEqual(await heldTo(drawn, built), lines);
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)(
  "a picture with a padding of its own",
  () => {
    const FILE = "http://icons.test/plus/icon.svg";
    /** An icon that is a file, `css` its size. */
    const image = (id: string, css = "") =>
      `<img ${id} alt="" src="${FILE}" style="flex:none;width:16px;height:16px;${css}">`;
    const KINDS = { drawing, image };
    const inside = (size: number, css: string) =>
      `box-sizing:border-box;width:${size}px;height:${size}px;${css}`;
    /** An instance 24 px square with a component's icon in the middle of it. */
    const seat = (held: string) =>
      `<div data-ed-node="control" style="display:flex;align-items:center;justify-content:center;width:24px;height:24px">${held}</div>`;
    /** A button 24 px square with an icon that is a layer in the middle of it. */
    const layer = (of: typeof drawing, css = "") =>
      button(of('data-ed-node="icon"', css));
    const LAYERS: DesignLayers = {
      button: { height: 24, name: "Button", type: "row", width: 24 },
      control: { height: 24, name: "Control", type: "instance", width: 24 },
      icon: { height: 16, name: "Icon", type: "image", width: 16 },
      photo: { height: 40, name: "Photo", type: "image", width: 40 },
      plate: { height: 24, name: "Plate", type: "image", width: 24 },
    };
    const heldTo = async (drawn: string, built: string) =>
      (await against(drawn, unnamed(built), LAYERS)).slice(1);
    /** The insets of an icon in the middle of 24 px, `space` where the design has 4 px. */
    const around = (name: string, space: number, sides: readonly string[]) =>
      sides.map(
        (side) => `   - follows from it: ${name}: inset ${side} 4 → ${space}`
      );
    const kinds = Object.entries(KINDS);

    const RIGHT = {
      "a clear border": inside(20, "border:2px solid transparent"),
      "a padding and a clear border": inside(
        24,
        "padding:3px;border:1px solid transparent"
      ),
      "a padding around its size": "box-sizing:content-box;padding:2px",
      "a padding as wide as the room": inside(24, "padding:4px"),
      "a padding at one side, where it moves nothing": inside(
        16,
        "width:20px;padding-left:4px;margin-left:-4px"
      ),
      "a padding in its size": inside(20, "padding:2px"),
    };
    const rights = Object.entries(RIGHT).flatMap(([name, css]) =>
      kinds.map(([kind, of]) => [name, kind, css, of] as const)
    );

    it.each(rights)(
      "is as large and where it is drawn: %s, on a component's %s",
      async (_, __, css, of) => {
        const [plain, roomy] = [seat(of("")), seat(of("", css))];
        assert.deepStrictEqual(await heldTo(plain, roomy), []);
        assert.deepStrictEqual(await heldTo(roomy, plain), []);
      },
      BROWSER_TIMEOUT
    );

    it.each(rights)(
      "is as large and where it is drawn: %s, on a layer's %s",
      async (_, __, css, of) => {
        const [plain, roomy] = [layer(of), layer(of, css)];
        assert.deepStrictEqual(await heldTo(plain, roomy), []);
        assert.deepStrictEqual(await heldTo(roomy, plain), []);
      },
      BROWSER_TIMEOUT
    );

    /** An icon 4 px into an instance that shows `width` px of it. */
    const cut = (of: typeof drawing, size: number, width: number) =>
      `<div data-ed-node="control" style="overflow:hidden;width:${width}px;height:24px">${of("", inside(size, "padding:4px"))}</div>`;

    it.each(kinds)(
      "is of no size where all it draws is cut away: %s",
      async (_, of) => {
        const [away, shown] = [
          await heldTo(cut(of, 24, 4), cut(of, 16, 4)),
          await heldTo(cut(of, 24, 12), cut(of, 16, 12)),
        ];
        assert.notInclude(away.join(), "size");
        assert.include(shown.join(), "size 16×16 → 8×8");
      },
      BROWSER_TIMEOUT
    );

    it(
      "moves nothing where all it draws is cut away",
      async () => {
        const [drawn, built] = [cut(drawing, 24, 4), cut(drawing, 16, 4)];
        assert.deepStrictEqual(await heldTo(drawn, built), []);
      },
      BROWSER_TIMEOUT
    );

    const PART = "*Control* (control): a picture in it, 16×16 at 4, 4";
    const ALL = ["top", "right", "bottom", "left"];
    it.each(kinds)(
      "is told of by the size it is drawn at, where that is larger: %s",
      async (_, of) => {
        const larger = inside(24, "padding:2px");
        assert.deepStrictEqual(
          await heldTo(seat(of("")), seat(of("", larger))),
          [
            `1. ${PART}: size 16×16 → 20×20`,
            ...around("*Control* (control)", 2, ALL),
          ]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each(kinds)(
      "is told of by the size it is drawn at, where that is smaller: %s",
      async (_, of) => {
        const smaller = inside(16, "padding:2px");
        assert.deepStrictEqual(await heldTo(layer(of), layer(of, smaller)), [
          "1. *Icon* (icon): size 16×16 → 12×12",
          ...around("*Button* (button)", 6, ["top", "bottom", "left"]),
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each(kinds)(
      "is told of where it is drawn at half the size: %s",
      async (_, of) => {
        const half = inside(12, "padding:2px");
        assert.deepStrictEqual(await heldTo(seat(of("")), seat(of("", half))), [
          `1. ${PART}: size 16×16 → 8×8`,
          ...around("*Control* (control)", 8, ALL),
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each(kinds)(
      "is told of by the space its padding changes: %s",
      async (_, of) => {
        const moved = "box-sizing:content-box;padding-left:4px";
        assert.deepStrictEqual(await heldTo(layer(of), layer(of, moved)), [
          "1. *Button* (button): inset left 4 → 6",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each(
      kinds.flatMap(([kind, of]) =>
        ["background:#e4e4e7", "border:1px solid #e4e4e7"].map(
          (css) => [kind, css, of] as const
        )
      )
    )(
      "is its whole box where it draws one: %s, %s",
      async (_, css, of) => {
        const plate = (size: number) =>
          of(
            'data-ed-node="plate"',
            inside(size, `padding:${(size - 12) / 2}px;${css}`)
          );
        assert.deepStrictEqual(await heldTo(plate(24), plate(28)), [
          "1. *Plate* (plate): size 24×24 → 28×28",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["with a fill", "padding:4px;background:#e4e4e7"],
      ["with a border", "border:1px solid #2563eb"],
      ["that turns", "animation:spin 1s linear infinite paused"],
      ["in its own size", "object-fit:none"],
    ])(
      "is itself beside a picture as large as its element, %s",
      async (_, css) => {
        const iconed = image('data-ed-node="icon"', inside(24, "padding:4px"));
        const beside = image('data-ed-node="plate"', inside(24, css));
        const both = `<style>@keyframes spin{to{rotate:360deg}}</style>${seat(iconed)}${seat(beside)}`;
        assert.deepStrictEqual(await heldTo(both, both), []);
      },
      BROWSER_TIMEOUT
    );

    it.each(kinds)(
      "is its whole box where its frame is on one side alone: %s",
      async (_, of) => {
        const roomy = (id: string, css = "") =>
          of(`data-ed-node="${id}"`, inside(24, `padding:4px;${css}`));
        const rowOf = (...held: string[]) =>
          `<div style="display:flex;gap:8px">${held.join("")}</div>`;
        const ghosts = rowOf(roomy("icon"), roomy("plate"));
        const chosen = rowOf(
          roomy("icon"),
          roomy("plate", "background:#e4e4e7")
        );
        assert.deepStrictEqual(await heldTo(chosen, ghosts), [
          "1. *Plate* (plate): fill #e4e4e7 → none",
        ]);
        assert.deepStrictEqual(await heldTo(ghosts, chosen), [
          "1. *Plate* (plate): fill none → #e4e4e7",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each(kinds)(
      "is itself beside a picture with a frame that another mistake is made on: %s",
      async (_, of) => {
        const framed = of(
          'data-ed-node="plate"',
          inside(24, "padding:4px;background:#e4e4e7")
        );
        const roomy = (space: number) =>
          of('data-ed-node="icon"', inside(24, `padding:${space}px`));
        const row = (held: string) =>
          `<div style="display:flex;gap:8px">${held}</div>`;
        const drawn = row(roomy(4) + framed);
        assert.deepStrictEqual(await heldTo(drawn, row(roomy(4))), [
          "1. *Plate* (plate) is missing",
        ]);
        assert.include(
          await heldTo(drawn, row(roomy(6) + framed)),
          "1. *Icon* (icon): size 16×16 → 12×12"
        );
      },
      BROWSER_TIMEOUT
    );

    it.each(kinds)(
      "is its whole box where frames of several sizes are lost at once: %s",
      async (_, of) => {
        const pair = (css: string) =>
          `<div style="display:flex;gap:8px">${of('data-ed-node="photo"', inside(40, css))}${of('data-ed-node="plate"', inside(32, css))}</div>`;
        const framed = pair("padding:3px;border:1px solid #2563eb");
        assert.deepStrictEqual(await heldTo(framed, pair("padding:4px")), [
          "1. *Photo* (photo) and 1 more like it (plate): border 1 #2563eb → none",
        ]);
        assert.deepStrictEqual(await heldTo(pair("padding:4px"), framed), [
          "1. *Photo* (photo) and 1 more like it (plate): border none → 1 #2563eb",
        ]);
      },
      BROWSER_TIMEOUT
    );

    const FILLED = "background:#e4e4e7;border-radius:6px";
    const ROW: DesignLayers = {
      extra: { name: "Extra", type: "image" },
      icon: { name: "Icon", type: "image" },
      more: { name: "More", type: "image" },
      plate: { name: "Plate", type: "image" },
      row: { name: "Row", type: "row" },
    };
    const SHAPES = { extra: "next", icon: "plus", plate: "bin" };
    /** `html` drawing a picture of its own for each `name`. */
    const pictured = (html: string, name: string) =>
      html
        .replace("plus", SHAPES[name as keyof typeof SHAPES])
        .replace("M4 6", `M4 6h${name.charCodeAt(0)}`);
    /** A picture 24 px large with 4 px of room, `css` its look. */
    const roomed = (of: typeof drawing, name: string, css = "") =>
      pictured(
        of(`data-ed-node="${name}"`, inside(24, `padding:4px;${css}`)),
        name
      );
    const rowOf = (held: readonly string[], css = "") =>
      `<div data-ed-node="row" style="display:flex;gap:8px;${css}">${held.join("")}</div>`;
    const rowTo = async (drawn: string, built: string) =>
      (await against(drawn, unnamed(built), ROW)).slice(1);

    it(
      "is itself beside one whose fill a box around it draws",
      async () => {
        const plain = roomed(drawing, "icon");
        const filled = rowOf([plain, roomed(drawing, "plate", FILLED)]);
        const wrapped = rowOf([
          plain,
          bare(
            pictured(drawing('data-ed-node="plate"'), "plate"),
            `padding:4px;${FILLED}`
          ),
        ]);
        assert.deepStrictEqual(await rowTo(filled, wrapped), []);
        assert.deepStrictEqual(await rowTo(wrapped, filled), [
          "1. *Plate* (plate) is missing",
        ]);
        const earlier = (await recordedWith(wrapped)).map(
          ({ drawn: _, ...e }): RecordedElement => e
        );
        const built = await recordedWith(unnamed(wrapped));
        assert.deepStrictEqual(reported(earlier, built, ROW).slice(1), []);
      },
      BROWSER_TIMEOUT
    );

    it.each(kinds)(
      "is held to the one it stands for where a frame is lost: %s",
      async (_, of) => {
        const [one, two, three] = [
          roomed(of, "icon"),
          roomed(of, "plate"),
          roomed(of, "extra"),
        ];
        const drawn = rowOf([one, roomed(of, "plate", FILLED), three]);
        const lost = [
          "1. *Plate* (plate): fill #e4e4e7 → none",
          "2. *Plate* (plate): radius 6 → 0",
        ];
        assert.deepStrictEqual(
          await rowTo(drawn, rowOf([roomed(of, "icon", FILLED), two, three])),
          [
            "1. *Icon* (icon): fill none → #e4e4e7",
            "2. *Plate* (plate): fill #e4e4e7 → none",
            "3. *Plate* (plate): radius 6 → 0",
          ]
        );
        assert.deepStrictEqual(
          await rowTo(drawn, rowOf([one, two, three], "margin-left:32px")),
          [...lost, "3. *Page* (root): inset left 24 → 56"]
        );
        const same = (name: string, css = "") =>
          of(`data-ed-node="${name}"`, inside(24, `padding:4px;${css}`));
        const rowOfOne = (plate: string, css = "") =>
          rowOf(
            [same("icon"), same("extra"), same("plate", plate), same("more")],
            css
          );
        assert.deepStrictEqual(
          await rowTo(rowOfOne(FILLED), rowOfOne("", "gap:24px")),
          [...lost, "3. *Row* (row): gap 16, 12, 12 → 32, 28, 28"]
        );
        assert.deepStrictEqual(await rowTo(drawn, rowOf([three, two, one])), [
          ...lost,
          "3. *Row* (row): order Icon, Plate, Extra → Extra, Plate, Icon",
        ]);
        const framedFirst = rowOf([roomed(of, "plate", FILLED), one, three]);
        assert.includeMembers(
          await rowTo(framedFirst, rowOf([one, three, two])),
          lost
        );
      },
      BROWSER_TIMEOUT
    );

    it.each(kinds)(
      "is held to the one it stands for where another is missing: %s",
      async (_, of) => {
        const [plate, extra] = [roomed(of, "plate"), roomed(of, "extra")];
        const filled = roomed(of, "plate", FILLED);
        const lost = [
          "*Plate* (plate): fill #e4e4e7 → none",
          "*Plate* (plate): radius 6 → 0",
        ];
        const linesOf = async (drawn: string[], built: string[]) =>
          (await rowTo(rowOf(drawn), rowOf(built)))
            .filter((line) => !line.startsWith(" "))
            .map((line) => line.slice(line.indexOf("*")));
        assert.deepStrictEqual(
          await linesOf([roomed(of, "icon"), filled, extra], [plate, extra]),
          ["*Icon* (icon) is missing", ...lost]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each(kinds)(
      "is the one with the frame where several rows have one picture: %s",
      async (_, of) => {
        const said = (name: string, words: string, css = "") =>
          `<div style="display:flex;gap:8px">${of(`data-ed-node="${name}"`, inside(24, `padding:4px;${css}`))}<span style="font:14px/20px sans-serif">${words}</span></div>`;
        const [quay, pier, dock] = [
          said("icon", "Quay"),
          said("plate", "Pier", FILLED),
          said("extra", "Dock"),
        ];
        const above = await rowTo(pier + dock, quay + pier + dock);
        const below = await rowTo(dock + pier, dock + pier + quay);
        for (const lines of [above, below]) {
          assert.include(lines[0], 'Text "Quay" is not in the design');
          assert.notInclude(lines.join(), "Plate");
          assert.notInclude(lines.join(), "Extra");
        }
      },
      BROWSER_TIMEOUT
    );

    describe("in rows that have one picture", () => {
      const NAMES = {
        extra: "Dock",
        icon: "Quay",
        more: "Mole",
        plate: "Pier",
      };
      const OF_ROWS: DesignLayers = {
        ...ROW,
        ...Object.fromEntries(
          Object.entries(NAMES).map(([name, words]) => [
            `row-${name}`,
            { name: `Row of ${words}`, type: "row" },
          ])
        ),
        list: { name: "List", type: "column" },
      };
      /** A row of the picture 24 px large, with 4 px of room, and its word. */
      const rowsOf =
        (of: typeof drawing) =>
        (name: keyof typeof NAMES, css = "", rowCss = "") =>
          `<div data-ed-node="row-${name}" style="display:flex;align-items:center;gap:8px;width:160px;${rowCss}">${of(`data-ed-node="${name}"`, inside(24, `padding:4px;${css}`))}<span style="font:14px/20px sans-serif">${NAMES[name]}</span></div>`;
      const listOf = (rows: readonly string[], css = "", id = "") =>
        `<div ${id} style="display:flex;flex-direction:column;gap:8px;${css}">${rows.join("")}</div>`;
      const LIST = 'data-ed-node="list"';
      const beside = (...columns: readonly string[]) =>
        `<div style="display:flex;gap:24px">${columns.join("")}</div>`;
      /** A photo, by another file on each side. */
      const photoOf =
        (colour: string): typeof drawing =>
        (id, css = "") =>
          `<img ${id} alt="" src="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><path d="M0 0h40v40H0z" fill="${colour}"/></svg>`)}" style="flex:none;${css}">`;
      const pictures = [
        ...kinds.map(([kind, of]) => [kind, of, of] as const),
        ["photo", photoOf("#dc2626"), photoOf("#dc2627")] as const,
      ];
      const linesOf = async (drawn: string, built: string) =>
        (await against(drawn, unnamed(built), OF_ROWS)).slice(1);
      const BEFORE = "order:-1";

      it.each(pictures)(
        "is itself where the build is written in another order: %s",
        async (_, ofDesign, ofBuild) => {
          const [d, b] = [rowsOf(ofDesign), rowsOf(ofBuild)];
          const columns = await linesOf(
            beside(
              listOf([d("icon"), d("plate")]),
              listOf([d("extra", FILLED)])
            ),
            beside(
              listOf([b("extra", FILLED)]),
              listOf([b("icon"), b("plate")], BEFORE)
            )
          );
          const rows = await linesOf(
            listOf([d("extra", FILLED), d("icon"), d("plate")]),
            listOf([b("icon"), b("plate"), b("extra", FILLED, BEFORE)])
          );
          const inBoxes = await linesOf(
            beside(
              listOf([d("icon"), d("plate")]),
              listOf([d("extra", FILLED)])
            ),
            beside(
              listOf([
                b("extra").replace(PADDED_PICTURE, (picture) =>
                  bare(
                    picture
                      .replaceAll("24px", "16px")
                      .replace("padding:4px;", ""),
                    `padding:4px;${FILLED}`
                  )
                ),
              ]),
              listOf([b("icon"), b("plate")], BEFORE)
            )
          );
          assert.deepStrictEqual([columns, rows, inBoxes], [[], [], []]);
        },
        BROWSER_TIMEOUT
      );

      it.each(pictures)(
        "is told of by the size it is drawn at, wherever the rows are: %s",
        async (_, ofDesign, ofBuild) => {
          const [d, b] = [rowsOf(ofDesign), rowsOf(ofBuild)];
          const drawn = listOf([d("icon"), d("plate", FILLED)]);
          const [plate, smaller] = [b("plate", FILLED), "padding:6px"];
          const inOrder = await linesOf(
            drawn,
            listOf([b("icon", smaller), plate])
          );
          const inAnother = await linesOf(
            drawn,
            listOf([plate, b("icon", smaller, BEFORE)])
          );
          assert.include(inOrder[0], "*Icon* (icon): size 16×16 → 12×12");
          assert.deepStrictEqual(inAnother, inOrder);
        },
        BROWSER_TIMEOUT
      );

      it.each(pictures)(
        "is itself where its row has moved: %s",
        async (_, ofDesign, ofBuild) => {
          const [d, b] = [rowsOf(ofDesign), rowsOf(ofBuild)];
          const lines = await linesOf(
            listOf([d("icon", FILLED), d("plate"), d("extra")], "", LIST),
            listOf([b("plate"), b("extra"), b("icon", FILLED)], "", LIST)
          );
          assert.deepStrictEqual(lines, [
            "1. *List* (list): order Row of Quay, Row of Pier, Row of Dock → Row of Pier, Row of Dock, Row of Quay",
          ]);
        },
        BROWSER_TIMEOUT
      );

      it.each(pictures)(
        "is the one that has lost its fill, wherever the rows are: %s",
        async (_, ofDesign, ofBuild) => {
          const [d, b] = [rowsOf(ofDesign), rowsOf(ofBuild)];
          const drawn = listOf(
            [d("icon"), d("plate", FILLED), d("extra"), d("more")],
            "",
            LIST
          );
          const reversed = [b("more"), b("extra"), b("plate"), b("icon")];
          const LOST = [
            "1. *Plate* (plate): fill #e4e4e7 → none",
            "2. *Plate* (plate): radius 6 → 0",
          ];
          assert.deepStrictEqual(
            await linesOf(drawn, listOf(reversed, "", LIST)),
            [
              ...LOST,
              "3. *List* (list): order Row of Quay, Row of Pier, Row of Dock, Row of Mole → Row of Mole, Row of Dock, Row of Pier, Row of Quay",
            ]
          );
          const [first, ...rest] = await linesOf(
            listOf([d("icon", FILLED), d("plate"), d("extra")], "", LIST),
            listOf([b("more"), b("icon"), b("plate"), b("extra")], "", LIST)
          );
          assert.include(first, 'Text "Mole" is not in the design');
          assert.deepStrictEqual(
            rest.filter((line) => !line.startsWith(" ")),
            [
              "2. *Icon* (icon): fill #e4e4e7 → none",
              "3. *Icon* (icon): radius 6 → 0",
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      const redrawn: typeof drawing = (id, css) =>
        drawing(id, css).replace("M4 6l4 4 4-4", "M3 3h10v10H3z");
      it.each([
        ["drawing", drawing, redrawn],
        ["photo", photoOf("#dc2626"), photoOf("#1d4ed8")],
      ] as const)(
        "is there where another picture is drawn in its place, its frame is lost and all has moved: %s",
        async (_, ofDesign, ofBuild) => {
          const [d, b] = [rowsOf(ofDesign), rowsOf(ofBuild)];
          const LOST = [
            "1. *Icon* (icon): fill #e4e4e7 → none",
            "2. *Icon* (icon): radius 6 → 0",
          ];
          const drawn = listOf(
            [d("icon", FILLED), d("plate", FILLED)],
            "",
            LIST
          );
          const rows = [b("icon"), b("plate", FILLED)];
          const spread = await linesOf(drawn, listOf(rows, "gap:20px", LIST));
          assert.deepStrictEqual(spread, [
            ...LOST,
            "3. *List* (list): gap 8 → 20",
          ]);
          const moved = await linesOf(
            drawn,
            listOf(rows, "gap:20px;margin-left:32px", LIST)
          );
          assert.deepStrictEqual(
            moved.filter((line) => !line.startsWith(" ")).slice(0, 2),
            LOST
          );
          assert.deepStrictEqual(missingIn(moved), []);
        },
        BROWSER_TIMEOUT
      );

      it.each(kinds)(
        "is itself below a row the build adds, in a design an earlier version recorded: %s",
        async (_, of) => {
          const row = rowsOf(of);
          const rows = [row("icon"), row("plate"), row("extra")];
          const earlier = (await recordedWith(listOf(rows))).map(
            ({ drawn: _drawn, unsized: _unsized, ...e }): RecordedElement => e
          );
          const built = unnamed(listOf([row("more"), ...rows]));
          const lines = reported(
            earlier,
            await recordedWith(built),
            OF_ROWS
          ).slice(1);
          assert.include(lines[0], 'Text "Mole" is not in the design');
          assert.deepStrictEqual(missingIn(lines), []);
        },
        BROWSER_TIMEOUT
      );
    });

    it.each(kinds)(
      "is held to its own size where one picture is there in many: %s",
      async (_, of) => {
        const rowIn = (sizes: readonly number[], css: string) =>
          rowOf(
            sizes.map((size, at) =>
              of(
                `data-ed-node="${["icon", "plate", "extra"][at] ?? `more${at}`}"`,
                inside(size, `padding:4px;${css}`)
              )
            )
          );
        const shrinking = [80, 72, 64, 56, 48, 40, 32, 24];
        const lines = await rowTo(
          rowIn(shrinking, "background:#e4e4e7"),
          rowIn(shrinking, "")
        );
        assert.lengthOf(lines, 1);
        assert.include(lines[0], "fill #e4e4e7 → none");
        const [three, four] = [
          [40, 40, 40],
          [40, 40, 40, 24],
        ];
        const added = await rowTo(
          rowIn(three, "background:#e4e4e7"),
          rowIn(four, "")
        );
        assert.include(added[0], "and 2 more like it");
        assert.include(added[0], "fill #e4e4e7 → none");
        assert.notInclude(added.join(), "size");
      },
      BROWSER_TIMEOUT
    );

    it.each(kinds)(
      "is itself where it is turned beside one whose frame is lost: %s",
      async (_, of) => {
        const turned = of('data-ed-node="icon"', "rotate:30deg;margin:4px");
        const drawn = rowOf([turned, roomed(of, "plate", FILLED)]);
        const built = rowOf([
          of('data-ed-node="icon"', inside(24, "padding:4px;rotate:30deg")),
          roomed(of, "plate"),
        ]);
        assert.deepStrictEqual(await rowTo(drawn, built), [
          "1. *Plate* (plate): fill #e4e4e7 → none",
          "2. *Plate* (plate): radius 6 → 0",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is a photo whose frame is held to the design's",
      async () => {
        const sail = (css: string) =>
          `<img data-ed-node="photo" alt="" src="${SAIL}" style="box-sizing:border-box;width:40px;height:40px;padding:3px;${css}">`;
        const framed = sail("border:1px solid #2563eb");
        assert.deepStrictEqual(await heldTo(framed, framed), []);
        assert.deepStrictEqual(
          await heldTo(framed, sail("border:2px solid #2563eb")),
          ["1. *Photo* (photo): border 1 #2563eb → 2 #2563eb"]
        );
        assert.deepStrictEqual(await heldTo(framed, sail("padding:4px")), [
          "1. *Photo* (photo): border 1 #2563eb → none",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["with room it does not say the size of", true, ""],
      ["with room, turned", true, "rotate:30deg"],
      ["as large as its box", undefined, ""],
    ])(
      "is its whole box where an earlier version recorded the design's %s",
      async (_, unsized, css) => {
        const roomy = seat(
          drawing('data-ed-node="icon"', inside(24, `padding:4px;${css}`))
        );
        const earlier = (await recordedWith(roomy)).map(
          ({ drawn, ...e }): RecordedElement =>
            drawn && unsized ? { ...e, unsized } : e
        );
        const built = await recordedWith(unnamed(roomy));
        assert.deepStrictEqual(reported(earlier, built, LAYERS).slice(1), []);
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)(
  "a control a build leaves to the browser",
  () => {
    const native = `<select style="width:240px;padding:0 8px;font:14px/20px sans-serif;background:#ffffff;${BOX_LOOKS}"><option>North pier</option></select>`;
    /** The lines about what is missing: its padding and its corners are the browser's. */
    const missing = async (drawn: string, built: string) =>
      missingIn(await partsOf(drawn, built));
    /** `html`, a control of the browser's own, as the design's `layer`. */
    const designed = (html: string, layer: string) =>
      html.replace(OPENING, (tag) => `${tag} data-ed-node="${layer}"`);

    it(
      "draws the arrow of a select, which is not missing",
      async () => {
        assert.deepStrictEqual(await missing(picker(drawing("")), native), []);
        const own = native.replace("width", "appearance:none;width");
        assert.deepStrictEqual(await missing(picker(drawing("")), own), [
          LOST_ICON,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "draws the arrow of a design's select, which a build does not add",
      async () => {
        const own = native.replace("width", "appearance:none;width");
        const added = async (select: string) =>
          addedIn(
            await partsOf(
              designed(select, "picker"),
              `<div style="position:relative;width:240px">${own}${drawing("", "position:absolute;right:12px;top:10px")}</div>`
            )
          );
        assert.deepStrictEqual(await added(native), []);
        assert.deepStrictEqual(await added(own), [
          "1. *Picker* (picker): a picture in it, 16×16 at 212, 10, is not in the design",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has one arrow: the icon before the words of a select is missing",
      async () => {
        const drawn = picker(drawing("")).replace(
          "<span",
          `${drawing("", "margin-right:8px")}<span`
        );
        assert.deepStrictEqual(await missing(drawn, native), [
          "1. *Picker* (picker): a picture in it, 16×16 at 12, 10, is missing",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "draws the arrow of no other component beside it",
      async () => {
        const row = (...of: string[]) =>
          `<div style="display:flex;gap:8px">${of.join("")}</div>`;
        const end = (inside: string) =>
          control(
            `<span style="flex:1;font:14px/20px sans-serif">South quay</span>${inside}`
          );
        assert.deepStrictEqual(
          await missing(
            row(end(drawing("")), picker(drawing(""))),
            row(end(bare("", "width:16px")), native)
          ),
          [
            "1. *Control* (control): a picture in it, 16×16 at 184, 4, is missing",
          ]
        );
      },
      BROWSER_TIMEOUT
    );

    /** Each control, as a component draws it and as the browser does. */
    const DRAWN_BY_BROWSER: [string, string, string][] = [
      [
        "the mark of a checkbox",
        `<span data-ed-node="control" style="display:flex;box-sizing:border-box;width:16px;height:16px;padding:1px;background:#18181b">${drawing("", "width:14px;height:14px")}</span>`,
        '<input type="checkbox" checked style="width:16px;height:16px;margin:0">',
      ],
      [
        "the thumb and the track of a slider",
        control(
          '<i style="position:absolute;left:0;top:10px;width:200px;height:4px;background:#e4e4e7"></i><i style="position:absolute;left:0;top:10px;width:80px;height:4px;background:#18181b"></i><i style="position:absolute;left:72px;top:4px;box-sizing:border-box;width:16px;height:16px;border:1px solid #18181b;background:#ffffff"></i>'
        ),
        '<input type="range" style="display:block;width:200px;height:24px;margin:0">',
      ],
      [
        "the bar of a meter",
        control(
          '<i style="position:absolute;left:0;top:8px;width:200px;height:8px;background:#e4e4e7"></i><i style="position:absolute;left:0;top:8px;width:80px;height:8px;background:#18181b"></i>'
        ),
        '<progress value="40" max="100" style="display:block;width:200px;height:24px"></progress>',
      ],
    ];
    it.each(DRAWN_BY_BROWSER)(
      "draws %s, which is not missing",
      async (_, drawn, built) => {
        assert.deepStrictEqual(await missing(drawn, built), []);
      },
      BROWSER_TIMEOUT
    );

    it.each(DRAWN_BY_BROWSER)(
      "draws %s of a design, which a build does not add",
      async (_, built, drawn) => {
        assert.deepStrictEqual(
          addedIn(await partsOf(designed(drawn, "control"), built)),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    /** An instance around a list that scrolls, drawn as `css` says, and the `bar` over it. */
    const list = (css: string, bar = "") =>
      `<div data-ed-node="control" style="position:relative;width:200px;height:80px"><div style="height:80px;overflow-y:auto;${css}"><p style="margin:0;height:300px;font:14px/20px sans-serif">North pier</p></div>${bar}</div>`;
    /** The bar of what scrolls, as a component draws it. */
    const THUMB =
      '<i style="position:absolute;right:2px;top:2px;width:6px;height:24px;background:#d4d4d8"></i>';
    const SCROLLED = list("scrollbar-width:none", THUMB);
    it(
      "draws the bar of what scrolls, which is not missing",
      async () => {
        assert.deepStrictEqual(await missing(SCROLLED, list("")), []);
        assert.deepStrictEqual(
          await missing(SCROLLED, list("scrollbar-width:none")),
          ["1. *Control* (control): a box in it, 6×24 at 192, 2, is missing"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "draws the bar of what scrolls in a design, which a build does not add",
      async () => {
        assert.deepStrictEqual(addedIn(await partsOf(list(""), SCROLLED)), []);
        assert.deepStrictEqual(
          addedIn(await partsOf(list("scrollbar-width:none"), SCROLLED)),
          [
            "1. *Control* (control): a box in it, 6×24 at 192, 2, fill #d4d4d8, is not in the design",
          ]
        );
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)("a picture a build loses", () => {
  const LOST_PHOTO = "1. *Avatar* (avatar): its picture, 40×40, is missing";
  const LOST_VIEW = "1. *Banner* (banner): its picture, 600×200, is missing";

  const VIEW = photo("position:absolute;inset:0;width:100%;height:100%");
  it.each([
    ["behind nothing", avatar(PHOTO), avatar(""), LOST_PHOTO],
    ["behind a text", banner(PHOTO), banner(""), LOST_VIEW],
    [
      "an image in the box",
      avatar("", photo()),
      avatar(""),
      "1. *Avatar* (avatar): a picture in it, 40×40 at 0, 0, is missing",
    ],
    [
      "an image under a text",
      banner("", VIEW),
      banner(""),
      "1. *Banner* (banner): a picture in it, 600×200 at 0, 0, is missing",
    ],
    [
      "a part's, around the texts it holds",
      `<div data-ed-node="control"><div style="width:600px;${PHOTO}">${banner("background:none")}</div></div>`,
      `<div><div style="width:600px">${banner("background:none")}</div></div>`,
      "1. *Control* (control): a picture in it, 600×200 at 0, 0, is missing",
    ],
  ])(
    "is listed once, on the layer whose box is kept: %s",
    async (_, drawn, built, line) => {
      assert.deepStrictEqual(await partsOf(drawn, built), [line]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed where another beside it is kept",
    async () => {
      assert.deepStrictEqual(
        await partsOf(
          avatar(PHOTO) + banner(PHOTO),
          avatar("") + banner(PHOTO)
        ),
        [LOST_PHOTO]
      );
      assert.deepStrictEqual(
        await partsOf(
          banner(
            PHOTO,
            `<div data-ed-node="icon">${avatar("", photo())}</div>`
          ),
          banner("", avatar("", photo()))
        ),
        [LOST_VIEW]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "has under it the fill the build put in its place",
    async () => {
      assert.deepStrictEqual(
        await partsOf(
          avatar(`${PHOTO};background-color:transparent`),
          avatar("background-color:#d4d4d8")
        ),
        [
          LOST_PHOTO,
          "   - follows from it: *Avatar* (avatar): fill none → #d4d4d8",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["a background, for an image", avatar("", photo()), avatar(PHOTO)],
    ["an image, for a background", avatar(PHOTO), avatar("", photo())],
    [
      "an image, for a background under a text",
      banner(PHOTO),
      banner("", VIEW),
    ],
    [
      "a background, for an image under a text",
      banner("", VIEW),
      banner(PHOTO),
    ],
    [
      "an image laid under its box",
      banner(`${PHOTO};background-color:transparent`),
      `<div style="position:relative">${photo("position:absolute;inset:0;width:600px;height:200px")}${banner("background-color:transparent")}</div>`,
    ],
    [
      "a background of what is around its box",
      banner(`${PHOTO};background-color:transparent`),
      `<div style="${PHOTO}">${banner("background-color:transparent")}</div>`,
    ],
    [
      "what its styles draw before what it holds",
      banner(PHOTO),
      `<style>.view::before { content: ""; position:absolute; inset:0; background-image:url("${SAIL}") }</style>${banner("").replace("<div", '<div class="view"')}`,
    ],
    [
      "what the styles of an element around it draw",
      banner(`${PHOTO};background-color:transparent`),
      `<style>.view::before { content: ""; position:absolute; left:0; top:0; width:600px; height:200px; background-image:url("${SAIL}") }</style><div class="view" style="position:relative;height:300px">${banner("background-color:transparent")}</div>`,
    ],
    [
      "a gradient over a fill",
      avatar(PHOTO),
      avatar("background:linear-gradient(#dc2626,#dc2626) #f4f4f5"),
    ],
    [
      "the fill of its own box, where it is a dot",
      `<svg data-ed-node="icon" viewBox="0 0 8 8" style="display:block;width:8px;height:8px"><circle cx="4" cy="4" r="4" fill="#dc2626"/></svg>`,
      bare("", "width:8px;height:8px;border-radius:99px;background:#dc2626"),
    ],
    [
      "a sign beside its words",
      picker("", `${PHOTO};background-size:16px`),
      picker('<span style="font:16px/16px sans-serif">★</span>'),
    ],
    [
      "a box its styles shape",
      avatar(PHOTO),
      avatar(
        "",
        bare("", "width:24px;height:24px;margin:8px;background:#dc2626")
      ),
    ],
    [
      "an image alone, with no box around it",
      avatar("background-color:transparent", photo()),
      photo("width:40px;height:40px;border-radius:999px"),
    ],
  ])(
    "is not one the build draws as %s",
    async (_, drawn, built) => {
      assert.deepStrictEqual(missingIn(await partsOf(drawn, built)), []);
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)(
  "a field a build draws as one with its box",
  () => {
    const FOUND = "No differences. 4 of 4 layers found in the build (100%).";
    const FOUND_WITH_ICON =
      "No differences. 5 of 5 layers found in the build (100%).";

    it(
      "is the box and the field, with no difference",
      async () => {
        assert.deepStrictEqual(await against(BOXED, padded()), [FOUND]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found under an icon laid over it",
      async () => {
        assert.deepStrictEqual(await against(BOXED_WITH_ICON, overlaid()), [
          FOUND_WITH_ICON,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found under an icon laid over it from outside the field's own wrapper",
      async () => {
        assert.deepStrictEqual(
          await against(
            BOXED_WITH_ICON,
            icon("", "position:absolute;left:36px;top:86px") +
              padded("padding-left:35px")
          ),
          [FOUND_WITH_ICON]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a lost border listed in a wrapper that draws nothing",
      async () => {
        const built = `<div style="width:240px">${padded("border-color:transparent")}</div>`;
        assert.deepStrictEqual(
          (await against(BOXED, built)).slice(1),
          LOST_BORDER
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found when the design's field is filled as the box is",
      async () => {
        const white = "background:#ffffff";
        assert.deepStrictEqual(
          await against(
            boxed(emptyField(`flex:1;min-width:0;${white}`, FIELD), white),
            padded(white)
          ),
          [FOUND]
        );
      },
      BROWSER_TIMEOUT
    );

    for (const [what, css, line] of [
      ["border", "border-color:#dc2626", "border 1 #e4e4e7 → 1 #dc2626"],
      ["corners", "border-radius:0", "radius 6 → 0"],
      ["fill", "background:#fef3c7", "fill none → #fef3c7"],
      ["size", "width:300px", "size 240×36 → 300×36"],
    ] as const) {
      it(
        `has the box's ${what} held to its own, once`,
        async () => {
          assert.deepStrictEqual((await against(BOXED, padded(css))).slice(1), [
            `1. *Box* (box): ${line}`,
          ]);
        },
        BROWSER_TIMEOUT
      );
    }

    it(
      "has its words held to where the box puts them",
      async () => {
        assert.deepStrictEqual(
          (await against(BOXED, padded("padding-left:3px"))).slice(1),
          ["1. *Box* (box): inset left 12 → 4"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its words held to their space from the icon",
      async () => {
        assert.deepStrictEqual(
          (
            await against(
              BOXED_WITH_ICON,
              overlaid({ field: "padding-left:47px" })
            )
          ).slice(1),
          ["1. *Box* (box): gap 8 → 20"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a missing icon listed",
      async () => {
        assert.deepStrictEqual(
          (await against(BOXED_WITH_ICON, padded("padding-left:35px"))).slice(
            1
          ),
          ["1. *Icon* (icon) is missing"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a missing icon listed when a text under it has one",
      async () => {
        const under = `<p style="display:flex;margin:0;font:12px/16px sans-serif">${icon("")}<span>Berths too</span></p>`;
        assert.include(
          await against(
            BOXED_WITH_ICON,
            `<div>${padded("padding-left:35px")}${under}</div>`
          ),
          "1. *Icon* (icon) is missing"
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has an icon on the other side of its words listed",
      async () => {
        assert.deepStrictEqual(
          (
            await against(
              BOXED_WITH_ICON,
              overlaid({ field: "padding:0 35px 0 11px", over: "right:12px" })
            )
          ).slice(1),
          ["1. *Box* (box): order Icon, Boat or berth → Boat or berth, Icon"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its words' size held to the field's",
      async () => {
        assert.deepStrictEqual(
          (await against(BOXED, padded("font-size:16px"))).slice(1),
          ['1. Text "Boat or berth" (field): size 14 → 16']
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a wrong space listed beside a wrong size of its words",
      async () => {
        assert.deepStrictEqual(
          (
            await against(
              BOXED_WITH_ICON,
              overlaid({ field: "padding-left:47px;font-size:16px" })
            )
          ).slice(1),
          [
            '1. Text "Boat or berth" (field): size 14 → 16',
            "2. *Box* (box): gap 8 → 20",
          ]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found by its place when it says something else",
      async () => {
        assert.deepStrictEqual(
          (
            await against(
              BOXED_WITH_ICON,
              overlaid().replace("Boat or berth", "Find a boat")
            )
          ).slice(1),
          ['1. Text "Boat or berth" → "Find a boat" (field)']
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the space in a row that draws nothing held to that row's",
      async () => {
        const drawn = boxed(
          `<div data-ed-node="inner" style="display:flex;flex:1;align-items:center;gap:8px">${icon('data-ed-node="icon"')}${BARE}</div>`
        );
        assert.deepStrictEqual(await against(drawn, overlaid()), [
          "No differences. 6 of 6 layers found in the build (100%).",
        ]);
        assert.deepStrictEqual(
          (
            await against(drawn, overlaid({ field: "padding-left:47px" }))
          ).slice(1),
          ["1. *Inner* (inner): gap 8 → 20"]
        );
      },
      BROWSER_TIMEOUT
    );

    const hint = (css = "") =>
      `<span data-ed-node="hint" style="box-sizing:border-box;width:40px;white-space:nowrap;font:12px/16px sans-serif;${css}">Ctrl K</span>`;
    const BOXED_WITH_HINT = boxed(BARE + hint());
    /** The build's padded input with that text laid over its end. */
    const hinted = (css = "") =>
      `<div style="position:relative;width:240px">${padded(`padding-right:59px;${css}`)}${unnamed(hint("position:absolute;right:12px;top:10px"))}</div>`;

    it(
      "is found with a text laid over its end",
      async () => {
        assert.deepStrictEqual(await against(BOXED_WITH_HINT, hinted()), [
          FOUND_WITH_ICON,
        ]);
      },
      BROWSER_TIMEOUT
    );

    /** The field with that text in an overlay as tall as the field, padded from its edge. */
    const overlay = (side: "left" | "right", inside: string, field = "") =>
      `<div style="position:relative;width:240px">${padded(`padding-${side}:59px;${field}`)}<span style="position:absolute;top:0;bottom:0;${side}:0;box-sizing:border-box;width:52px;padding-${side}:12px;display:flex;align-items:center;font:12px/16px sans-serif">${inside}</span></div>`;

    for (const [side, drawn] of [
      ["right", BOXED_WITH_HINT],
      ["left", boxed(hint() + BARE)],
    ] as const) {
      it(
        `is found with a text in an overlay as tall as it, at its ${side}`,
        async () => {
          const said = await Promise.all(
            ["Ctrl K", "<span>Ctrl K</span>"].map((inside) =>
              against(drawn, overlay(side, inside))
            )
          );
          assert.deepStrictEqual(said, [[FOUND_WITH_ICON], [FOUND_WITH_ICON]]);
        },
        BROWSER_TIMEOUT
      );
    }

    it(
      "has its words held to their space from a text in such an overlay",
      async () => {
        assert.deepStrictEqual(
          (
            await against(
              boxed(hint() + BARE),
              overlay("left", "Ctrl K", "padding-left:71px")
            )
          ).slice(1),
          ["1. *Box* (box): gap 8 → 20"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a missing text of the box listed",
      async () => {
        assert.deepStrictEqual(
          (await against(BOXED_WITH_HINT, padded("padding-right:59px"))).slice(
            1
          ),
          ['1. Text "Ctrl K" is missing (*Hint* (hint))']
        );
      },
      BROWSER_TIMEOUT
    );

    const CARD = 'data-ed-node="card"';
    const CLOSE = "width:246px;padding:2px;border:1px solid #e4e4e7";
    const BOXED_IN_CARD = card(CARD, "#f4f4f5", BOXED);

    it(
      "is told from a card around the box",
      async () => {
        assert.deepStrictEqual(
          await against(BOXED_IN_CARD, card("", "#f4f4f5", padded())),
          [FOUND_WITH_ICON]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the fill of a card around the box held to its own",
      async () => {
        assert.deepStrictEqual(
          (await against(BOXED_IN_CARD, card("", "#fee2e2", padded()))).slice(
            1
          ),
          ["1. *Card* (card): fill #f4f4f5 → #fee2e2"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a border it lacks listed on the box in a card",
      async () => {
        assert.deepStrictEqual(
          (
            await against(
              BOXED_IN_CARD,
              card("", "#f4f4f5", padded("border-color:transparent"))
            )
          ).slice(1),
          LOST_BORDER
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its words held to the box in a card drawn close around it",
      async () => {
        assert.deepStrictEqual(
          (
            await against(
              card(CARD, "#f4f4f5", BOXED, CLOSE),
              card("", "#f4f4f5", padded("padding-left:3px"), CLOSE)
            )
          ).slice(1),
          ["1. *Box* (box): inset left 12 → 4"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is held to its own box when the build leaves out the card around it",
      async () => {
        const lines = await against(
          card(CARD, "#f4f4f5", padded("", FIELD)),
          padded()
        );
        assert.include(lines, "1. *Card* (card): fill #f4f4f5 → none");
        // The lines on where the page is, as the card left out pairs with it, are another rule's.
        assert.notInclude(lines.join("\n"), "(field)");
        assert.notInclude(lines.join("\n"), "border");
      },
      BROWSER_TIMEOUT
    );

    it(
      "is without the border the build draws around a button beside it too",
      async () => {
        const border = "border:1px solid #e4e4e7;border-radius:6px";
        const row = (css: string, field: string) =>
          `<div style="display:flex;align-items:center;box-sizing:border-box;height:36px;width:300px;${css}">${field}<button data-ed-node="hint" style="all:unset;font:12px/16px sans-serif">Go</button></div>`;
        assert.deepStrictEqual(
          (
            await against(
              row("", BOXED),
              unnamed(row(border, padded("border-color:transparent")))
            )
          ).slice(1),
          LOST_BORDER
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is the label around the design's field too, its words held to that field's",
      async () => {
        const drawn = `<label data-ed-node="search" style="display:flex">${padded()}</label>`;
        assert.deepStrictEqual(
          (await against(drawn, padded("padding-left:3px"))).slice(1),
          ["1. *Search* (search): inset left 12 → 4"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "may be a text area, its lines held to where the box starts them",
      async () => {
        const area = (id: string, css: string) =>
          `<textarea ${id} placeholder="Boat or berth" style="all:unset;display:block;box-sizing:border-box;font:14px/20px sans-serif;color:#111827;${css}"></textarea>`;
        const drawn = `<div data-ed-node="card" style="box-sizing:border-box;width:272px;height:96px;padding:11px;border:1px solid #e4e4e7">${area('data-ed-node="field"', "width:100%;height:100%")}</div>`;
        const built = (padding: string) =>
          area(
            "",
            `width:272px;height:96px;padding:${padding};border:1px solid #e4e4e7`
          );
        assert.deepStrictEqual(await against(drawn, built("11px")), [FOUND]);
        assert.deepStrictEqual(
          (await against(drawn, built("4px 11px 11px"))).slice(1),
          ["1. *Card* (card): inset top 12 → 5"]
        );
      },
      BROWSER_TIMEOUT
    );

    for (const [what, field, over, ...lines] of [
      [
        "a missing icon",
        "padding-left:11px",
        "display:none",
        "1. *Icon* (icon) is missing",
        "   - follows from it: *Box* (box): inset left 36 → 12",
      ],
      [
        "an icon on the other side",
        "padding:0 35px 0 11px",
        "right:12px",
        "1. *Box* (box): order Icon, Boat or berth → Boat or berth, Icon",
      ],
      [
        "a wrong space from the icon",
        "padding-left:23px",
        "left:12px",
        "1. *Box* (box): gap 8 → -4",
      ],
    ] satisfies [string, string, string, ...string[]][]) {
      it(
        `has ${what} listed in a container that has padding of its own`,
        async () => {
          const said = await Promise.all(
            [12, 16, 24].map((padding) =>
              against(
                BOXED_WITH_ICON,
                `<div style="padding:0 ${padding}px">${overlaid({ field, over })}</div>`
              )
            )
          );
          for (const [, ...listed] of said) {
            assert.deepStrictEqual(listed, lines);
          }
        },
        BROWSER_TIMEOUT
      );
    }

    it(
      "has its size held to its own in a wrapper a little wider that draws nothing",
      async () => {
        assert.deepStrictEqual(
          (
            await against(
              BOXED,
              `<div style="width:240px">${padded("width:234px")}</div>`
            )
          ).slice(1),
          ["1. *Box* (box): size 240×36 → 234×36"]
        );
      },
      BROWSER_TIMEOUT
    );

    describe("filling a wrapper that has the border", () => {
      const filling = (css = "", wrapper = "") =>
        `<div style="width:240px;${BOX_LOOKS};${wrapper}">${emptyField(`box-sizing:border-box;width:100%;height:34px;padding:0 11px;${css}`)}</div>`;

      it(
        "is the box, with no difference",
        async () => {
          assert.deepStrictEqual(await against(BOXED, filling()), [FOUND]);
        },
        BROWSER_TIMEOUT
      );

      it(
        "is found under an icon laid over the two",
        async () => {
          assert.deepStrictEqual(
            await against(
              BOXED_WITH_ICON,
              `<div style="position:relative;width:240px">${icon("", "position:absolute;top:10px;left:12px")}${filling("padding-left:35px")}</div>`
            ),
            [FOUND_WITH_ICON]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "is the box when the fill is its own",
        async () => {
          const white = "background:#ffffff";
          assert.deepStrictEqual(
            await against(boxed(BARE, white), filling(white)),
            [FOUND]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has a second border inside the box's listed, on the field",
        async () => {
          const said = await Promise.all(
            ["#e4e4e7", "#dc2626"].map((colour) =>
              against(BOXED, filling(`border:1px solid ${colour}`))
            )
          );
          assert.deepStrictEqual(
            said.map((lines) => lines.slice(1)),
            [
              ["1. *Field* (field): border none → 1 #e4e4e7"],
              ["1. *Field* (field): border none → 1 #dc2626"],
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      for (const [what, css, wrapper, line] of [
        ["border", "", "border-color:#dc2626", "border 1 #e4e4e7 → 1 #dc2626"],
        ["size", "", "width:300px", "size 240×36 → 300×36"],
        ["space", "padding-left:3px", "", "inset left 12 → 4"],
      ] as const) {
        it(
          `has a wrong ${what} listed once, on the box`,
          async () => {
            assert.deepStrictEqual(
              (await against(BOXED, filling(css, wrapper))).slice(1),
              [`1. *Box* (box): ${line}`]
            );
          },
          BROWSER_TIMEOUT
        );
      }
    });

    it(
      "has its words held to where they start in a box that does not say how it is laid out",
      async () => {
        const drawn = BOXED_WITH_HINT.replace("box", "search");
        assert.deepStrictEqual(await against(drawn, hinted()), [
          FOUND_WITH_ICON,
        ]);
        assert.deepStrictEqual(
          (await against(drawn, hinted("padding-left:3px"))).slice(1),
          ["1. *Search* (search): inset left 12 → 4"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its words held to an icon laid over the design's own field",
      async () => {
        const drawn = `<div data-ed-node="search" style="position:relative;width:240px;${BOX_LOOKS}">${icon('data-ed-node="icon"', "position:absolute;left:11px;top:9px")}${emptyField("box-sizing:border-box;width:100%;height:34px;padding-left:35px", FIELD)}</div>`;
        assert.deepStrictEqual(await against(drawn, overlaid()), [
          FOUND_WITH_ICON,
        ]);
        assert.deepStrictEqual(
          (
            await against(drawn, overlaid({ field: "padding-left:47px" }))
          ).slice(1),
          ["1. *Search* (search): gap 8 → 20"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has an icon on the other side listed when what holds the two is a column",
      async () => {
        const drawn = `<div data-ed-node="card" style="position:relative;width:240px">${icon('data-ed-node="icon"', "position:absolute;left:12px;top:10px")}${padded("padding-left:35px", FIELD)}</div>`;
        assert.deepStrictEqual(await against(drawn, overlaid()), [
          FOUND_WITH_ICON,
        ]);
        assert.deepStrictEqual(
          (
            await against(
              drawn,
              overlaid({ field: "padding:0 35px 0 11px", over: "right:12px" })
            )
          ).slice(1),
          ["1. *Card* (card): order Icon, Boat or berth → Boat or berth, Icon"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is the design's own field in a wrapper that draws nothing, a text laid over it",
      async () => {
        const drawn = hinted()
          .replace("<div", '<div data-ed-node="search"')
          .replace("<input", `<input ${FIELD}`)
          .replace("<span", '<span data-ed-node="hint"');
        assert.deepStrictEqual(await against(drawn, hinted()), [
          FOUND_WITH_ICON,
        ]);
        assert.deepStrictEqual(
          (await against(drawn, hinted("border-color:#dc2626"))).slice(1),
          ["1. *Search* (search): border 1 #e4e4e7 → 1 #dc2626"]
        );
      },
      BROWSER_TIMEOUT
    );

    describe("in a wrapper that holds a text laid over it too", () => {
      const held = (wrapper: string, layer = "") =>
        `<div ${layer} style="position:relative;width:240px;${wrapper}">${padded("padding-right:59px;background:transparent", layer && FIELD)}${layer ? hint("position:absolute;right:12px;top:10px") : unnamed(hint("position:absolute;right:12px;top:10px"))}</div>`;
      const plain = held("", 'data-ed-node="card"');
      const filled = held("background:#fef3c7", 'data-ed-node="card"');
      const box = boxed(BARE + hint("flex:none"), "background:transparent");

      for (const [what, drawn, built, ...lines] of [
        ["nothing for the same look", plain, held("")],
        [
          "nothing for the same fill on both",
          filled,
          held("background:#fef3c7"),
        ],
        [
          "the wrapper's own fill",
          plain,
          held("background:#fee2e2"),
          "1. *Card* (card): fill none → #fee2e2",
        ],
        [
          "another fill on the wrapper",
          filled,
          held("background:#fee2e2"),
          "1. *Card* (card): fill #fef3c7 → #fee2e2",
        ],
        [
          "the wrapper's own border",
          plain,
          held("border-bottom:2px solid #dc2626"),
          "1. *Card* (card): border bottom 1 #e4e4e7 → 2 #dc2626",
        ],
        [
          "the wrapper's own border all round",
          plain,
          held("border:1px solid #dc2626"),
          "1. *Card* (card): border 1 #e4e4e7 → 1 #dc2626",
        ],
        [
          "the wrapper's own fill, where the design's box holds both",
          box,
          held("background:#fee2e2"),
          "1. *Box* (box): fill none → #fee2e2",
        ],
      ] as const) {
        it(
          `lists ${what}`,
          async () => {
            assert.deepStrictEqual(
              (await against(drawn, built)).slice(1),
              lines
            );
          },
          BROWSER_TIMEOUT
        );
      }
    });

    describe("in a component's instance with an icon laid over it", () => {
      const drawn = `<div data-ed-node="card" style="position:relative;width:240px">${icon('data-ed-node="icon"', "position:absolute;left:12px;top:10px")}<label data-ed-node="search" style="display:flex">${padded("padding-left:35px", FIELD)}</label></div>`;

      it(
        "is found with no difference",
        async () => {
          assert.deepStrictEqual(await against(drawn, overlaid()), [
            "No differences. 6 of 6 layers found in the build (100%).",
          ]);
        },
        BROWSER_TIMEOUT
      );

      for (const [what, built, ...lines] of [
        [
          "an icon at the other end, its words where they were",
          { over: "right:12px" },
          "inset left 12 → 36",
          "order Icon, Boat or berth → Boat or berth, Icon",
        ],
        ["a wrong space, once", { field: "padding-left:47px" }, "gap 8 → 20"],
      ] as const) {
        it(
          `has ${what} listed`,
          async () => {
            assert.deepStrictEqual(
              (await against(drawn, overlaid(built))).slice(1),
              lines.map((line, n) => `${n + 1}. *Card* (card): ${line}`)
            );
          },
          BROWSER_TIMEOUT
        );
      }
    });

    for (const [what, css, from, to] of [
      ["centred", "text-align:center", 60, 100],
      ["set at the end", "text-align:right", 120, 180],
    ] as const) {
      it(
        `has words ${what} listed`,
        async () => {
          // How wide the words are is the machine's own font's to say.
          const lines = await against(BOXED, padded(css));
          assert.lengthOf(lines, 2);
          const [said, start] = (lines[1] ?? "").split(" → ");
          assert.strictEqual(said, "1. *Box* (box): inset left 12");
          assert.isAbove(Number(start), from);
          assert.isBelow(Number(start), to);
        },
        BROWSER_TIMEOUT
      );
    }

    it(
      "has words set too low or too high in it listed",
      async () => {
        const said = await Promise.all([
          against(BOXED, padded("padding-top:8px")),
          against(BOXED_WITH_ICON, overlaid({ field: "padding-bottom:8px" })),
          against(BOXED, padded("padding-top:6px;padding-bottom:6px")),
        ]);
        assert.deepStrictEqual(
          said.map((lines) => lines.slice(1)),
          [
            ["1. *Box* (box): inset top 8 → 12"],
            ["1. *Box* (box): inset top 8 → 4"],
            [],
          ]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "may be a textarea, whose words start at its top",
      async () => {
        const area = (css: string) =>
          padded(css)
            .replace("<input", '<textarea rows="1"')
            .concat("</textarea>");
        const said = await Promise.all([
          against(BOXED, area("padding:7px 11px 0")),
          against(BOXED, area("padding:7px 11px 3px")),
          against(BOXED, area("padding:0 11px")),
        ]);
        assert.deepStrictEqual(
          said.map((lines) => lines.slice(1)),
          [[], [], ["1. *Box* (box): inset top 8 → 1"]]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has words off their line listed once, in the row or the column that holds them",
      async () => {
        const row = `<div data-ed-node="inner" style="display:flex;align-items:center;gap:8px;flex:1;min-width:0">${icon('data-ed-node="icon"') + BARE}</div>`;
        const column = `<div data-ed-node="card" style="flex:1;min-width:0"><span data-ed-node="hint" style="display:block;font:10px/12px sans-serif">Pier</span>${BARE}</div>`;
        const built = (field: string, label = 2) =>
          `<div style="position:relative;width:240px">${icon("", "position:absolute;top:10px;left:12px")}<span style="position:absolute;top:${label}px;left:36px;font:10px/12px sans-serif">Pier</span>${padded(`padding-left:35px;${field}`)}</div>`;
        const withLabel = boxed(icon('data-ed-node="icon"') + column);
        const said = await Promise.all([
          against(boxed(row), overlaid()),
          against(boxed(row), overlaid({ field: "padding-top:8px" })),
          against(withLabel, built("padding-top:12px")),
          against(withLabel, built("padding-top:24px")),
          against(withLabel, built("padding-top:20px", 6)),
        ]);
        assert.deepStrictEqual(
          said.map((lines) => lines.slice(1)),
          [
            [],
            ["1. *Box* (box): inset top 8 → 12"],
            [],
            ["1. *Card* (card): gap 0 → 6"],
            ["1. *Box* (box): inset top 2 → 6"],
          ]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its words measured as they are shown",
      async () => {
        const atEnd = "text-align:right";
        const end = (look: string) =>
          boxed(emptyField(`flex:1;min-width:0;${atEnd};${look}`, FIELD));
        const said = await Promise.all([
          // An indent in percent is of the field's width.
          against(BOXED, padded("padding-left:0;text-indent:5%")),
          // An empty field's words are its placeholder's, in a face of its own.
          against(
            end(""),
            `<style>.quay{font-size:28px !important}.quay::placeholder{font-size:14px}</style>${padded(atEnd, 'class="quay"')}`
          ),
          against(
            end("text-transform:uppercase"),
            padded(`${atEnd};text-transform:uppercase`).replace(
              "Boat or berth",
              "BOAT OR BERTH"
            )
          ),
          against(
            boxed(
              `<span ${FIELD} style="flex:1;${atEnd};color:#757575;font:14px/20px sans-serif;letter-spacing:4px">Boat or berth</span>`
            ),
            padded(`${atEnd};letter-spacing:4px`)
          ),
        ]);
        assert.deepStrictEqual(
          said.map((lines) => lines.slice(1)),
          [[], [], [], []]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "may indent its words rather than pad them",
      async () => {
        assert.deepStrictEqual(
          await against(BOXED, padded("padding-left:0;text-indent:11px")),
          [FOUND]
        );
      },
      BROWSER_TIMEOUT
    );
  }
);

/** An empty text area with `attributes`, drawn as `css` says. */
const textArea = (css: string, attributes = "") =>
  `<textarea ${attributes} placeholder="Boat or berth" style="all:unset;display:block;box-sizing:border-box;color:#111827;font:14px/20px sans-serif;${css}"></textarea>`;
const AREA_LOOKS =
  "box-sizing:border-box;width:240px;border:1px solid #e4e4e7;border-radius:6px";
/** The build's text area with the box's looks and padding, `inside` laid over it. */
const areaUnder = (inside: string, css = "") =>
  `<div style="position:relative;width:240px">${textArea(`${AREA_LOOKS};height:100px;padding:11px;${css}`)}${inside}</div>`;

/** The records of a page read before they said how high a line is. */
const withoutLines = (records: readonly RecordedElement[]) =>
  records.map(({ words, ...e }): RecordedElement => {
    if (!words) {
      return e;
    }
    const { line: _, ...held } = words;
    return { ...e, words: held };
  });

describe.skipIf(CHROME === undefined)(
  "a text area a build draws as one with its box",
  () => {
    /** What is listed for each of `builds`, under the line that says how much was found. */
    const listed = async (
      drawn: string,
      layers: DesignLayers,
      builds: readonly string[]
    ) => {
      const said = await Promise.all(
        builds.map((built) => against(drawn, built, layers))
      );
      return said.map((lines) => lines.slice(1));
    };

    describe("on one line", () => {
      const drawn = boxed(textArea("flex:1;min-width:0;height:20px", FIELD));
      const built = (css: string) =>
        textArea(`${AREA_LOOKS};height:36px;${css}`);

      it(
        "has words too low or too high listed, whatever its line height",
        async () => {
          assert.deepStrictEqual(
            await listed(drawn, {}, [
              built("padding:9px 11px 1px;line-height:24px"),
              built("padding:1px 11px;line-height:24px"),
              built("padding:13px 11px 0;line-height:normal"),
            ]),
            [
              ["1. *Box* (box): inset top 8 → 12"],
              ["1. *Box* (box): inset top 8 → 4"],
              ["1. *Box* (box): inset top 8 → 12"],
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has no difference with another line height and its words in place",
        async () => {
          assert.deepStrictEqual(
            await listed(drawn, {}, [
              built("padding:5px 11px;line-height:24px"),
              built("padding:9px 11px;line-height:normal"),
            ]),
            [[], []]
          );
        },
        BROWSER_TIMEOUT
      );
    });

    describe("at the top of its box, an icon beside it", () => {
      const layers: DesignLayers = {
        box: {
          crossAlign: "start",
          height: 100,
          name: "Box",
          type: "row",
          width: 240,
        },
      };
      const drawn = boxed(
        textArea("flex:1;min-width:0;height:20px", FIELD) + ICON,
        "height:100px;align-items:flex-start;padding:11px"
      );
      const built = ({ top = 11, over = 12 } = {}) =>
        areaUnder(
          icon("", `position:absolute;right:12px;top:${over}px`),
          `padding:${top}px 35px 11px 11px`
        );

      it(
        "has words too low or too high listed",
        async () => {
          assert.deepStrictEqual(
            await listed(drawn, layers, [
              built({ top: 17 }),
              built({ top: 5 }),
            ]),
            [
              ["1. *Box* (box): inset top 12 → 18"],
              ["1. *Box* (box): inset top 12 → 6"],
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has an icon too low or too high listed",
        async () => {
          assert.deepStrictEqual(
            await listed(drawn, layers, [
              built({ over: 18 }),
              built({ over: 6 }),
            ]),
            [
              ["1. *Box* (box): inset top 12 → 18"],
              ["1. *Box* (box): inset top 12 → 6"],
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has no difference in place when either record does not say how high a line is",
        async () => {
          const [build, short, tall] = await Promise.all([
            recordedWith(built()),
            recordedWith(drawn),
            recordedWith(drawn.replace("height:20px", "height:76px")),
          ]);
          assert.deepStrictEqual(
            [short, tall].map((design) => [
              reported(withoutLines(design), build, layers).slice(1),
              reported(design, withoutLines(build), layers).slice(1),
            ]),
            [
              [[], []],
              [[], []],
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "says how high its lines are, none at all too",
        async () => {
          const lineOf = async (css: string) =>
            (await recordedWith(textArea(`height:20px;${css}`))).find(
              (e) => e.tag === "textarea"
            )?.words?.line;
          assert.deepStrictEqual(
            [await lineOf("line-height:20px"), await lineOf("line-height:0")],
            [20, 0]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has words and icon moved together listed once",
        async () => {
          assert.deepStrictEqual(
            await listed(drawn, layers, [built({ over: 18, top: 17 })]),
            [["1. *Box* (box): inset top 12 → 18"]]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has no difference in place",
        async () => {
          assert.deepStrictEqual(await listed(drawn, layers, [built()]), [[]]);
        },
        BROWSER_TIMEOUT
      );

      it(
        "has an icon at the foot of the box held to that foot",
        async () => {
          const atFoot: DesignLayers = {
            box: { ...layers.box, crossAlign: "end", name: "Box", type: "row" },
          };
          const foot = boxed(
            textArea("flex:1;min-width:0;height:76px", FIELD) + ICON,
            "height:100px;align-items:flex-end;padding:11px"
          );
          const over = (bottom: number) =>
            areaUnder(
              icon("", `position:absolute;right:12px;bottom:${bottom}px`),
              "padding-right:35px"
            );
          assert.deepStrictEqual(
            await listed(foot, atFoot, [over(12), over(18), over(6)]),
            [
              [],
              ["1. *Box* (box): inset bottom 12 → 18"],
              ["1. *Box* (box): inset bottom 12 → 6"],
            ]
          );
        },
        BROWSER_TIMEOUT
      );
    });

    describe("filling its box, a button in a row under it", () => {
      const layers: DesignLayers = {
        button: { height: 24, name: "Button", type: "instance", width: 24 },
        card: { height: 100, name: "Card", type: "column", width: 240 },
        inner: { align: "end", name: "Inner", type: "row" },
      };
      const BUTTON = 'data-ed-node="button"';
      const LAID = "position:absolute;right:12px;";
      const send = (attributes: string, css = "") =>
        `<button ${attributes} style="all:unset;width:24px;height:24px;border-radius:4px;background:#111827;${css}"></button>`;
      const labelledSend = (attributes: string, css = "") =>
        `<button ${attributes} style="all:unset;box-sizing:border-box;height:24px;padding:4px 8px;border-radius:4px;background:#111827;color:#ffffff;font:12px/16px sans-serif;${css}">Send</button>`;
      const drawnWith = (inside: string) =>
        `<div data-ed-node="card" style="display:flex;flex-direction:column;gap:8px;height:100px;padding:11px;${AREA_LOOKS}">${textArea("flex:1;min-height:0;width:100%", FIELD)}<div ${INNER} style="display:flex;justify-content:flex-end">${inside}</div></div>`;
      const over = (bottom: number, css = "") =>
        areaUnder(send("", `${LAID}bottom:${bottom}px;${css}`));
      const labelledOver = (bottom: number, css = "") =>
        areaUnder(labelledSend("", `${LAID}bottom:${bottom}px`), css);

      it(
        "has a button higher or lower than the design's listed once",
        async () => {
          assert.deepStrictEqual(
            await listed(drawnWith(send(BUTTON)), layers, [over(18), over(6)]),
            [["1. *Card* (card): gap 8 → 2"], ["1. *Card* (card): gap 8 → 14"]]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has a missing button listed once",
        async () => {
          assert.deepStrictEqual(
            await listed(drawnWith(send(BUTTON)), layers, [areaUnder("")]),
            [["1. *Inner* (inner) is missing"]]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has a button further from the side listed",
        async () => {
          assert.deepStrictEqual(
            await listed(drawnWith(send(BUTTON)), layers, [
              over(12, "right:18px"),
            ]),
            [["1. *Inner* (inner): inset right 0 → 6"]]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has no difference with the button in place, whatever padding is under its words",
        async () => {
          assert.deepStrictEqual(
            await listed(drawnWith(send(BUTTON)), layers, [
              over(12),
              areaUnder(send("", `${LAID}bottom:12px`), "padding-bottom:43px"),
            ]),
            [[], []]
          );
        },
        BROWSER_TIMEOUT
      );

      const LABELLED: DesignLayers = {
        ...layers,
        button: { name: "Button", type: "row" },
      };

      it(
        "has a labelled button too high, too low or missing listed once",
        async () => {
          assert.deepStrictEqual(
            await listed(drawnWith(labelledSend(BUTTON)), LABELLED, [
              labelledOver(18),
              labelledOver(6),
              areaUnder(""),
            ]),
            [
              ["1. *Card* (card): gap 8 → 2"],
              ["1. *Card* (card): gap 8 → 14"],
              ['1. Text "Send" is missing (*Button* (button))'],
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has words too low over a labelled button listed once",
        async () => {
          assert.deepStrictEqual(
            await listed(drawnWith(labelledSend(BUTTON)), LABELLED, [
              labelledOver(12, "padding-top:17px"),
            ]),
            [["1. *Card* (card): inset top 12 → 18"]]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has no difference with a labelled button in place",
        async () => {
          assert.deepStrictEqual(
            await listed(drawnWith(labelledSend(BUTTON)), LABELLED, [
              labelledOver(12),
            ]),
            [[]]
          );
        },
        BROWSER_TIMEOUT
      );

      const straight = `<div data-ed-node="card" style="display:flex;flex-direction:column;gap:8px;height:100px;padding:11px;${AREA_LOOKS}">${textArea("flex:1;min-height:0;width:100%", FIELD)}${send(BUTTON, "align-self:flex-end")}</div>`;

      it(
        "has a button straight in the box listed once when it moved or is missing",
        async () => {
          assert.deepStrictEqual(
            await listed(straight, layers, [over(18), areaUnder("")]),
            [
              ["1. *Card* (card): gap 8 → 2"],
              ["1. *Button* (button) is missing"],
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has no difference with a button straight in the box in place",
        async () => {
          assert.deepStrictEqual(await listed(straight, layers, [over(12)]), [
            [],
          ]);
        },
        BROWSER_TIMEOUT
      );
    });

    describe("in a row of the box that centres what is beside it", () => {
      const layers: DesignLayers = {
        box: {
          crossAlign: "start",
          height: 60,
          name: "Box",
          type: "row",
          width: 240,
        },
        button: { height: 24, name: "Button", type: "instance", width: 24 },
        card: { height: 80, name: "Card", type: "column", width: 240 },
      };
      const BUTTON = 'data-ed-node="button"';
      const send = (attributes: string, css = "") =>
        `<button ${attributes} style="all:unset;flex:none;width:24px;height:24px;background:#111827;${css}"></button>`;
      const field = {
        input: (css: string, attributes = "") => emptyField(css, attributes),
        textarea: textArea,
      };
      const row = (tag: keyof typeof field) =>
        `<div ${INNER} style="display:flex;align-items:center;gap:8px;flex:1">${field[tag]("flex:1;min-width:0;height:20px", FIELD)}${send(BUTTON)}</div>`;
      const drawn = (tag: keyof typeof field) =>
        boxed(row(tag), "height:60px;align-items:flex-start;padding:11px");
      const built = (tag: keyof typeof field, top: number) =>
        `<div style="position:relative;width:240px">${field[tag](
          `${AREA_LOOKS};height:60px;padding:${tag === "input" ? "0 43px 11px 11px" : "13px 43px 0 11px"}`
        )}${send("", `position:absolute;right:12px;top:${top}px`)}</div>`;

      for (const tag of ["input", "textarea"] as const) {
        it(
          `has a button too high or too low beside ${tag === "input" ? "an input" : "a text area"} listed once`,
          async () => {
            assert.deepStrictEqual(
              await listed(drawn(tag), layers, [built(tag, 6), built(tag, 18)]),
              [
                ["1. *Box* (box): inset top 12 → 6"],
                ["1. *Box* (box): inset top 12 → 18"],
              ]
            );
          },
          BROWSER_TIMEOUT
        );

        it(
          `has no difference with a button in place beside ${tag === "input" ? "an input" : "a text area"}`,
          async () => {
            assert.deepStrictEqual(
              await listed(drawn(tag), layers, [built(tag, 12)]),
              [[]]
            );
          },
          BROWSER_TIMEOUT
        );
      }

      it(
        "has a label over the row listed once when it moved",
        async () => {
          const hint = (attributes: string, css = "") =>
            `<span ${attributes} style="display:block;font:12px/16px sans-serif;${css}">Pier</span>`;
          const design = `<div data-ed-node="card" style="display:flex;flex-direction:column;gap:4px;height:80px;padding:11px;${AREA_LOOKS}">${hint('data-ed-node="hint"')}${row("textarea").replace("flex:1", "flex:none")}</div>`;
          const build = (label: number) =>
            areaUnder(
              hint("", `position:absolute;left:12px;top:${label}px`) +
                send("", "position:absolute;right:12px;top:32px"),
              "height:80px;padding:33px 43px 0 11px"
            );
          assert.deepStrictEqual(
            await listed(design, layers, [build(12), build(17)]),
            [
              [],
              [
                "1. *Card* (card): gap 4 → -1",
                "   - follows from it: *Card* (card): inset top 12 → 17",
              ],
            ]
          );
        },
        BROWSER_TIMEOUT
      );
    });

    describe("beside two icons", () => {
      const layers: DesignLayers = {
        box: {
          crossAlign: "start",
          height: 60,
          name: "Box",
          type: "row",
          width: 240,
        },
        group: { crossAlign: "center", name: "Group", type: "row" },
      };
      const css = "height:60px;align-items:flex-start;padding:11px";
      const field = textArea("flex:1;min-width:0;height:20px", FIELD);
      const pair = icon('data-ed-node="icon"') + mark('data-ed-node="button"');
      const built = (left: string, right: string, end = 55) =>
        areaUnder(
          icon("", `position:absolute;${left}`) +
            icon(
              "",
              `width:12px;height:12px;background:#dc2626;position:absolute;${right}`
            ),
          `height:60px;padding:11px ${end}px 0 11px`
        );

      it(
        "has each that is off its place listed",
        async () => {
          const drawn = boxed(field + pair, css);
          assert.deepStrictEqual(
            await listed(drawn, layers, [
              built("right:32px;top:12px", "right:12px;top:12px"),
              built("right:32px;top:18px", "right:12px;top:18px"),
              built("right:32px;top:18px", "right:12px;top:6px"),
            ]),
            [
              [],
              ["1. *Box* (box): inset top 12 → 18"],
              [
                "1. *Box* (box): inset top 12 → 18",
                "2. *Box* (box): inset top 12 → 6",
              ],
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has one of a group moved towards the words listed once",
        async () => {
          const drawn = boxed(field + group(pair), css);
          assert.deepStrictEqual(
            await listed(drawn, layers, [
              built("right:28px;top:12px", "right:12px;top:14px", 51),
              built("right:34px;top:12px", "right:12px;top:14px", 51),
            ]),
            [
              [],
              [
                "1. *Group* (group): gap 4 → 10",
                "   - follows from it: *Group* (group): inset left 0 → -6",
              ],
            ]
          );
        },
        BROWSER_TIMEOUT
      );
    });

    describe("under a label", () => {
      const layers: DesignLayers = {
        box: {
          crossAlign: "center",
          height: 60,
          name: "Box",
          type: "row",
          width: 240,
        },
        card: { name: "Card", type: "column", width: "fill" },
      };
      const label = (attributes: string, css = "") =>
        `<span ${attributes} style="display:block;font:12px/16px sans-serif;${css}">Pier</span>`;
      const drawn = boxed(
        `<div data-ed-node="card" style="flex:1;min-width:0">${label('data-ed-node="hint"')}${textArea("width:100%;height:20px", FIELD)}</div>`,
        "height:60px;padding:11px"
      );
      const built = ({ top = 10, words = 27 } = {}) =>
        areaUnder(
          label(
            "",
            `position:absolute;left:12px;top:${top}px;line-height:20px`
          ),
          `height:60px;padding:${words}px 11px 0`
        );

      it(
        "has a label moved up or down listed once",
        async () => {
          assert.deepStrictEqual(
            await listed(drawn, layers, [
              built({ top: 15 }),
              built({ top: 5 }),
            ]),
            [
              [
                "1. *Card* (card): gap 0 → -5",
                "   - follows from it: *Box* (box): inset top 12 → 17",
              ],
              [
                "1. *Card* (card): gap 0 → 5",
                "   - follows from it: *Box* (box): inset top 12 → 7",
              ],
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has words moved away from the label listed once",
        async () => {
          assert.deepStrictEqual(
            await listed(drawn, layers, [built({ words: 32 })]),
            [["1. *Card* (card): gap 0 → 5"]]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has no difference when the label has another line height, its words in place",
        async () => {
          assert.deepStrictEqual(await listed(drawn, layers, [built()]), [[]]);
        },
        BROWSER_TIMEOUT
      );

      const straightCard: DesignLayers = {
        card: { height: 60, name: "Card", type: "column", width: 240 },
      };
      const straight = `<div data-ed-node="card" style="height:60px;padding:11px;${AREA_LOOKS}">${label('data-ed-node="hint"')}${textArea("width:100%;height:20px", FIELD)}</div>`;

      it(
        "has a label straight in the box listed once when it moved",
        async () => {
          assert.deepStrictEqual(
            await listed(straight, straightCard, [built({ top: 15 })]),
            [
              [
                "1. *Card* (card): gap 0 → -5",
                "   - follows from it: *Card* (card): inset top 12 → 17",
              ],
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "has no difference with a label straight in the box in place",
        async () => {
          assert.deepStrictEqual(
            await listed(straight, straightCard, [built()]),
            [[]]
          );
        },
        BROWSER_TIMEOUT
      );
    });
  }
);

describe.skipIf(CHROME === undefined)(
  "a field in a box of the build's own",
  () => {
    const OWN = unnamed(BOXED_WITH_ICON);
    /** The design's box and the field in it, both drawn as `look` says, `before` it in the row. */
    const filled = (before: string, look = "background:#ffffff") =>
      boxed(before + emptyField(`flex:1;min-width:0;${look}`, FIELD), look);
    const FOUND = "No differences. 5 of 5 layers found in the build (100%).";

    it(
      "is found with that box the same",
      async () => {
        assert.deepStrictEqual(await against(BOXED_WITH_ICON, OWN), [FOUND]);
      },
      BROWSER_TIMEOUT
    );

    for (const [what, from, to, lines] of [
      [
        "wrong border",
        "solid #e4e4e7",
        "solid #dc2626",
        ["1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626"],
      ],
      ["missing border", "solid #e4e4e7", "solid transparent", LOST_BORDER],
      [
        "wrong size",
        "width:240px",
        "width:300px",
        ["1. *Box* (box): size 240×36 → 300×36"],
      ],
    ] satisfies [string, string, string, string[]][]) {
      it(
        `has that box's ${what} listed`,
        async () => {
          assert.deepStrictEqual(
            (await against(BOXED_WITH_ICON, OWN.replace(from, to))).slice(1),
            lines
          );
        },
        BROWSER_TIMEOUT
      );
    }

    for (const [what, height, look] of [
      ["far taller", 90, ""],
      ["taller, the field filled as the box is", 66, "background:#ffffff"],
    ] as const) {
      it(
        `is held to that box when it is ${what}`,
        async () => {
          const drawn = filled("", look);
          assert.deepStrictEqual(
            (
              await against(
                drawn,
                unnamed(drawn).replace("height:36px", `height:${height}px`)
              )
            ).slice(1),
            [`1. *Box* (box): size 240×36 → 240×${height}`]
          );
        },
        BROWSER_TIMEOUT
      );
    }

    describe("with a text the design has none of", () => {
      const WITH_TEXT = unnamed(
        boxed(
          `${icon("")}${BARE}<button style="all:unset;font:12px/16px sans-serif">x</button>`
        )
      );
      const EXTRA = '1. Text "x" is not in the design (in *Box* (box))';

      it(
        "is held to that box, the text listed",
        async () => {
          assert.deepStrictEqual(
            (await against(BOXED_WITH_ICON, WITH_TEXT)).slice(1),
            [EXTRA]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "is held to that box when the text is wide and the field is filled as the box is",
        async () => {
          const drawn = filled(icon('data-ed-node="icon"'));
          const built = unnamed(drawn).replace(
            "</div>",
            '<span style="flex:none;width:80px;font:12px/16px sans-serif">x</span></div>'
          );
          assert.deepStrictEqual((await against(drawn, built)).slice(1), [
            EXTRA,
          ]);
        },
        BROWSER_TIMEOUT
      );

      it(
        "has that box's wrong border listed too",
        async () => {
          assert.deepStrictEqual(
            (
              await against(
                BOXED_WITH_ICON,
                WITH_TEXT.replace("solid #e4e4e7", "solid #dc2626")
              )
            ).slice(1),
            [EXTRA, "2. *Box* (box): border 1 #e4e4e7 → 1 #dc2626"]
          );
        },
        BROWSER_TIMEOUT
      );
    });

    it(
      "is not taken for the box when it has the box's fill and the card has lost its own",
      async () => {
        const drawn = card(
          'data-ed-node="card"',
          "#f4f4f5",
          filled(icon('data-ed-node="icon"'))
        );
        assert.deepStrictEqual(
          (
            await against(
              drawn,
              unnamed(drawn).replace("background:#f4f4f5", "")
            )
          ).slice(1),
          ["1. *Card* (card): fill #f4f4f5 → none"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is held to that box when the build leaves out the card around it",
      async () => {
        const drawn = card('data-ed-node="card"', "#f4f4f5", BOXED_WITH_ICON);
        const lines = await against(drawn, OWN);
        assert.include(lines, "1. *Card* (card): fill #f4f4f5 → none");
        // The lines on where the page is, as the card left out pairs with it, are another rule's.
        assert.notInclude(lines.join("\n"), "*Box*");
      },
      BROWSER_TIMEOUT
    );
  }
);

const SEARCH = 'data-ed-node="search"';
/** A field that shows no words: no value and no placeholder. */
const blank = (html: string) => html.replace('placeholder="Boat or berth"', "");
/** A field with words and one with none, each with what an order calls the one its layer names. */
const WORDED = [
  ["with words", (html: string) => html, () => "Boat or berth"],
  ["with no words", blank, (layer: string) => layer],
] as const;
/** The build's box with the looks and the padding, a bare field in it `before` and `after` others. */
const wrapped = ({ after = "", before = "", css = "", field = "" } = {}) =>
  unnamed(
    boxed(`${before}${emptyField(`flex:1;min-width:0;${field}`)}${after}`, css)
  );

describe.skipIf(CHROME === undefined)(
  "a field a build draws bare in a box where the design has one element",
  () => {
    const FOUND = "No differences. 3 of 3 layers found in the build (100%).";
    const LOST = LOST_BORDER.map((line) =>
      line.replace("Box* (box", "Search* (search")
    );

    describe.each([
      ["the field", padded("", SEARCH)],
      [
        "a label that draws nothing",
        `<label ${SEARCH} style="display:flex">${padded()}</label>`,
      ],
    ])("its layer %s", (_, drawn) => {
      for (const [words, shown] of WORDED) {
        it(
          `is that box ${words}, with no difference`,
          async () => {
            assert.deepStrictEqual(
              await against(shown(drawn), shown(wrapped())),
              [FOUND]
            );
          },
          BROWSER_TIMEOUT
        );

        for (const [what, built, ...lines] of [
          [
            "border",
            { css: "border-color:#dc2626" },
            "1. *Search* (search): border 1 #e4e4e7 → 1 #dc2626",
          ],
          ["missing border", { css: "border-color:transparent" }, ...LOST],
          [
            "corners",
            { css: "border-radius:0" },
            "1. *Search* (search): radius 6 → 0",
          ],
          [
            "fill",
            { css: "background:#fef3c7" },
            "1. *Search* (search): fill none → #fef3c7",
          ],
          [
            "fill on the field in it",
            { field: "background:#fef3c7" },
            "1. *Search* (search): fill none → #fef3c7",
          ],
          [
            "size",
            { css: "width:300px" },
            "1. *Search* (search): size 240×36 → 300×36",
          ],
          [
            "height",
            { css: "height:60px" },
            "1. *Search* (search): size 240×36 → 240×60",
          ],
          [
            "space before its words",
            { css: "padding-left:3px" },
            "1. *Search* (search): inset left 12 → 4",
          ],
          [
            "space before its words, on the field in it",
            { field: "padding-left:8px" },
            "1. *Search* (search): inset left 12 → 20",
          ],
          [
            "space over its words",
            { field: "padding-top:8px" },
            "1. *Search* (search): inset top 8 → 12",
          ],
        ] satisfies [string, object, ...string[]][]) {
          it(
            `has that box's wrong ${what} listed once, ${words}`,
            async () => {
              assert.deepStrictEqual(
                (await against(shown(drawn), shown(wrapped(built)))).slice(1),
                lines
              );
            },
            BROWSER_TIMEOUT
          );
        }
      }

      it(
        "is told from a card the build has around that box",
        async () => {
          const said = await Promise.all(
            [
              wrapped(),
              wrapped({ css: "border-color:#dc2626" }),
              wrapped({ css: "border-color:transparent" }),
              padded("border-color:transparent"),
            ].map((built) => against(drawn, card("", "#f4f4f5", built)))
          );
          assert.deepStrictEqual(
            said.map((lines) => lines.filter((l) => l.includes("*Search*"))),
            [
              [],
              ["1. *Search* (search): border 1 #e4e4e7 → 1 #dc2626"],
              LOST,
              LOST,
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "is told from a card both have around it, however close",
        async () => {
          const CARD = 'data-ed-node="card"';
          const close = "width:246px;padding:2px;border:1px solid #e4e4e7";
          const said = await Promise.all(
            ["", close].flatMap((css) =>
              [
                wrapped(),
                wrapped({ css: "border-color:#dc2626" }),
                wrapped({ css: "border-color:transparent" }),
              ].map((built) =>
                against(
                  card(CARD, "#f4f4f5", drawn, css),
                  card("", "#f4f4f5", built, css)
                )
              )
            )
          );
          const each = [
            [],
            ["1. *Search* (search): border 1 #e4e4e7 → 1 #dc2626"],
            LOST,
          ];
          assert.deepStrictEqual(
            said.map((lines) => lines.slice(1)),
            [...each, ...each]
          );
        },
        BROWSER_TIMEOUT
      );
    });

    describe("with an icon the design lays over it", () => {
      const over = (id: string, css: string) =>
        icon(id, `position:absolute;top:10px;${css}`);
      const drawn = `<div data-ed-node="card" style="position:relative;width:240px">${over('data-ed-node="icon"', "left:12px")}${padded("padding-left:35px", FIELD)}</div>`;

      for (const [words, shown, name] of WORDED) {
        for (const [what, built, ...lines] of [
          ["nothing when it is beside the field", { before: icon("") }],
          [
            "a missing icon",
            { css: "padding-left:35px" },
            "1. *Icon* (icon) is missing",
          ],
          [
            "a wrong space from the icon",
            { before: icon(""), css: "gap:20px" },
            "1. *Card* (card): gap 8 → 20",
          ],
        ] satisfies [string, object, ...string[]][]) {
          it(
            `lists ${what}, ${words}`,
            async () => {
              assert.deepStrictEqual(
                (await against(shown(drawn), shown(wrapped(built)))).slice(1),
                lines
              );
            },
            BROWSER_TIMEOUT
          );
        }

        it(
          `lists an icon on the other side, ${words}`,
          async () => {
            assert.deepStrictEqual(
              (
                await against(shown(drawn), shown(wrapped({ after: icon("") })))
              ).slice(1),
              [
                `1. *Card* (card): order Icon, ${name("Field")} → ${name("Field")}, Icon`,
              ]
            );
          },
          BROWSER_TIMEOUT
        );
      }
    });

    describe("with a text the design lays over it", () => {
      const text = (id: string, css = "") =>
        `<span ${id} style="display:block;flex:none;width:24px;font:14px/20px sans-serif;${css}">CHF</span>`;
      const drawn = `<div data-ed-node="card" style="position:relative;width:240px">${text('data-ed-node="hint"', "position:absolute;top:8px;left:12px")}${padded("padding-left:43px", SEARCH)}</div>`;

      for (const [words, shown, name] of WORDED) {
        for (const [what, built, ...lines] of [
          ["nothing when it is beside the field", { before: text("") }],
          [
            "a wrong border",
            { before: text(""), css: "border-color:#dc2626" },
            "1. *Card* (card): border 1 #e4e4e7 → 1 #dc2626",
          ],
          [
            "the text on the other side",
            { after: text("") },
            `1. *Card* (card): order CHF, ${name("Search")} → ${name("Search")}, CHF`,
          ],
        ] satisfies [string, object, ...string[]][]) {
          it(
            `lists ${what}, ${words}`,
            async () => {
              assert.deepStrictEqual(
                (await against(shown(drawn), shown(wrapped(built)))).slice(1),
                lines
              );
            },
            BROWSER_TIMEOUT
          );
        }
      }
    });
  }
);

describe.skipIf(CHROME === undefined)("a field that is its own box", () => {
  const FILLED = "border:0;background:#f4f4f5;padding:0 12px";

  for (const [words, shown] of WORDED) {
    for (const [what, css, ...lines] of [
      ["nothing for the same field", ""],
      [
        "a wrong size",
        "width:300px",
        "1. *Search* (search): size 240×36 → 300×36",
      ],
      [
        "a wrong space before its words",
        "padding-left:19px",
        "1. *Search* (search): inset left 12 → 20",
      ],
    ] satisfies [string, string, ...string[]][]) {
      it(
        `lists ${what}, ${words}`,
        async () => {
          assert.deepStrictEqual(
            (
              await against(shown(padded("", SEARCH)), shown(padded(css)))
            ).slice(1),
            lines
          );
        },
        BROWSER_TIMEOUT
      );
    }

    for (const [what, css, ...lines] of [
      ["nothing for a filled box with no border", ""],
      [
        "a wrong fill of a box with no border",
        ";background:#fef3c7",
        "1. *Search* (search): fill #f4f4f5 → #fef3c7",
      ],
      [
        "a missing fill of a box with no border",
        ";background:none",
        "1. *Search* (search): fill #f4f4f5 → none",
        "2. *Search* (search): radius 6 → 0",
      ],
    ] satisfies [string, string, ...string[]][]) {
      it(
        `lists ${what}, ${words}`,
        async () => {
          assert.deepStrictEqual(
            (
              await against(
                shown(padded(FILLED, SEARCH)),
                shown(wrapped({ css: FILLED + css }))
              )
            ).slice(1),
            lines
          );
        },
        BROWSER_TIMEOUT
      );
    }

    it(
      `has the space to its label measured from the box around it, ${words}`,
      async () => {
        const under = (id: string, title: string, field: string, gap = 8) =>
          `<div ${id} style="display:flex;flex-direction:column;align-items:flex-start;gap:${gap}px"><span ${title} style="font:12px/16px sans-serif">Berth</span>${field}</div>`;
        const drawn = under(
          'data-ed-node="card"',
          'data-ed-node="hint"',
          shown(padded("", SEARCH))
        );
        const said = await Promise.all(
          [8, 20].map((gap) =>
            against(drawn, under("", "", shown(wrapped()), gap))
          )
        );
        assert.deepStrictEqual(
          said.map((lines) => lines.slice(1)),
          [[], ["1. *Card* (card): gap 8 → 20"]]
        );
      },
      BROWSER_TIMEOUT
    );
  }

  it(
    "is found in a box around a bare text area, wherever its first line is",
    async () => {
      const looks =
        "box-sizing:border-box;width:240px;height:96px;padding:7px 11px;border:1px solid #e4e4e7;border-radius:6px";
      const area = (id: string, css: string) =>
        `<textarea ${id} placeholder="Notes" style="all:unset;display:block;white-space:pre-wrap;font:14px/20px sans-serif;${css}"></textarea>`;
      const said = await Promise.all(
        ["", "padding-top:19px", "height:140px"].map((css) =>
          against(
            area(SEARCH, looks),
            `<div style="display:flex;${looks};${css}">${area("", "flex:1;height:100%")}</div>`
          )
        )
      );
      assert.deepStrictEqual(
        said.map((lines) => lines.slice(1)),
        [
          [],
          ["1. *Search* (search): inset top 8 → 20"],
          ["1. *Search* (search): size 240×96 → 240×140"],
        ]
      );
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)(
  "a field with no words a build draws as one with its box",
  () => {
    const drawn = blank(BOXED_WITH_ICON);

    for (const [what, built, ...lines] of [
      ["nothing for the same look", {}],
      [
        "a wrong border",
        { field: "border-color:#dc2626" },
        "1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626",
      ],
      [
        "a missing border",
        { field: "border-color:transparent" },
        ...LOST_BORDER,
      ],
      [
        "wrong corners",
        { field: "border-radius:0" },
        "1. *Box* (box): radius 6 → 0",
      ],
      [
        "a wrong fill",
        { field: "background:#fef3c7" },
        "1. *Box* (box): fill none → #fef3c7",
      ],
      [
        "a wrong size",
        { field: "width:300px" },
        "1. *Box* (box): size 240×36 → 300×36",
      ],
      [
        "a wrong space from the icon",
        { field: "padding-left:47px" },
        "1. *Box* (box): gap 8 → 20",
      ],
      [
        "an icon on the other side",
        { field: "padding:0 35px 0 11px", over: "right:12px" },
        "1. *Box* (box): order Icon, Field → Field, Icon",
      ],
    ] satisfies [string, object, ...string[]][]) {
      it(
        `lists ${what}`,
        async () => {
          const said = await against(drawn, blank(overlaid(built)));
          assert.deepStrictEqual(said.slice(1), lines);
          assert.include(said[0], "5 of 5 layers found in the build (100%).");
        },
        BROWSER_TIMEOUT
      );
    }

    it(
      "lists a missing icon",
      async () => {
        assert.deepStrictEqual(
          (await against(drawn, blank(padded("padding-left:35px")))).slice(1),
          ["1. *Icon* (icon) is missing"]
        );
      },
      BROWSER_TIMEOUT
    );

    // Its words would be narrower and further in: none of their start, middle and end is near.
    const WIDE = "box-sizing:border-box;width:420px";
    const FAR = `${WIDE};padding:0 65px 0 250px`;
    const far = "inset left 12 → 251";
    for (const [what, design, built, line] of [
      [
        "a box and its field as one",
        boxed(BARE, WIDE),
        padded(FAR),
        `1. *Box* (box): ${far}`,
      ],
      [
        "a box and its field as two",
        boxed(BARE, WIDE),
        unnamed(boxed(BARE, FAR)),
        `1. *Box* (box): ${far}`,
      ],
      [
        "a field as one",
        padded(WIDE, FIELD),
        padded(FAR),
        `1. *Field* (field): ${far}`,
      ],
      [
        "a field as two",
        padded(WIDE, FIELD),
        unnamed(boxed(BARE, FAR)),
        `1. *Field* (field): ${far}`,
      ],
    ] satisfies [string, string, string, string][]) {
      it(
        `lists a space far too wide where the build has ${what}`,
        async () => {
          const said = await against(blank(design), blank(built));
          assert.deepStrictEqual(said.slice(1), [line]);
          assert.include(said[0], "(100%).");
        },
        BROWSER_TIMEOUT
      );
    }

    for (const [what, count, ...lines] of [
      ["is found by its place among others alike", 3],
      [
        "is missing when it is the one left out of others alike",
        2,
        "1. *Inner* (inner) is missing",
      ],
    ] satisfies [string, number, ...string[]][]) {
      it(
        what,
        async () => {
          const field = (id = "") => blank(padded("", id));
          assert.deepStrictEqual(
            (
              await against(
                [SEARCH, FIELD, INNER].map(field).join(""),
                field().repeat(count)
              )
            ).slice(1),
            lines
          );
        },
        BROWSER_TIMEOUT
      );
    }
  }
);

describe.skipIf(CHROME === undefined)("a field in a box on both sides", () => {
  /** The card a build adds around the box, padded, which moves the box from what is over it. */
  const CARD = [
    "*Page* (root): a box in it, 272×68 at 24, 76, fill #f4f4f5, is not in the design",
    "   - follows from it: *Page* (root): gap 16 → 32",
  ];
  const PADDED = "flex:1;min-width:0;height:34px;padding:0 11px";
  const inField = (id = "") =>
    boxed(emptyField(PADDED).replace("<input", `<input ${id}`), "padding:0");

  for (const [words, shown] of WORDED) {
    for (const [what, css, ...lines] of [
      ["the card alone", "", `1. ${CARD[0]}`, CARD[1]],
      [
        "its own wrong border",
        "border-color:#dc2626",
        "1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626",
        `2. ${CARD[0]}`,
        CARD[1],
      ],
      [
        "its own missing border",
        "border-color:transparent",
        ...LOST_BORDER,
        `3. ${CARD[0]}`,
        CARD[1],
      ],
    ] as [string, string, ...string[]][]) {
      it(
        `lists ${what} when the build has a card around the box, ${words}`,
        async () => {
          assert.deepStrictEqual(
            (
              await against(
                shown(BOXED),
                shown(card("", "#f4f4f5", wrapped({ css })))
              )
            ).slice(1),
            lines
          );
        },
        BROWSER_TIMEOUT
      );
    }

    for (const [what, css, ...lines] of [
      ["nothing", ""],
      [
        "a wrong border once",
        "border-color:#dc2626",
        "1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626",
      ],
    ] satisfies [string, string, ...string[]][]) {
      it(
        `lists ${what} for padding the design has on the field and the build on the box, ${words}`,
        async () => {
          assert.deepStrictEqual(
            (
              await against(shown(inField(FIELD)), shown(wrapped({ css })))
            ).slice(1),
            lines
          );
        },
        BROWSER_TIMEOUT
      );
    }
  }
});

describe.skipIf(CHROME === undefined)(
  "a padded field in a box of the build's own",
  () => {
    const HINT = 'data-ed-node="hint"';
    const BUTTON = 'data-ed-node="button"';
    const text = (id: string, css = "") =>
      `<span ${id} style="flex:none;font:12px/16px sans-serif;${css}">CHF</span>`;
    const square = (id: string) =>
      `<span ${id} style="flex:none;width:24px;height:24px;background:#71717a"></span>`;
    /** The build's box, a field with the padding filling it and `CHF` laid over the field. */
    const filled = (padding = "0 11px 0 43px", over = "left:11px", css = "") =>
      `<div style="position:relative;width:240px;${BOX_LOOKS};${css}">${text("", `position:absolute;top:9px;${over}`)}${emptyField(`box-sizing:border-box;width:100%;height:100%;padding:${padding}`)}</div>`;
    /** The build's box with a padded field in it and what is `beside` the field. */
    const row = (beside: string, padding = "0 8px 0 11px") =>
      unnamed(
        boxed(
          emptyField(`flex:1;min-width:0;height:34px;padding:${padding}`) +
            beside,
          "gap:0;padding:0 11px 0 0"
        )
      );
    // How wide the text is is the machine's own font's to say: 32 px wide, it is the same on all.
    const wide = "display:block;width:24px";
    const withText = boxed(text(HINT, wide) + BARE);
    const withButton = boxed(BARE + square(BUTTON));

    for (const [words, shown] of WORDED) {
      for (const [what, drawn, built, ...lines] of [
        ["nothing alone", BOXED, row("", "0 0 0 11px")],
        ["nothing with a text laid over it", withText, filled()],
        ["nothing beside a button", withButton, row(square(""))],
        [
          "nothing beside a button that is a text",
          boxed(BARE + text(HINT, wide)),
          row(text("", wide)),
        ],
        [
          "a wrong space alone",
          BOXED,
          row("", "0 0 0 3px"),
          "1. *Box* (box): inset left 12 → 4",
        ],
        [
          "a wrong space from a text laid over it",
          withText,
          filled("0 11px 0 55px"),
          "1. *Box* (box): gap 8 → 20",
        ],
        [
          "a wrong space from a button",
          withButton,
          row(square(""), "0 20px 0 11px"),
          "1. *Box* (box): gap 8 → 20",
        ],
        [
          "words off their line",
          BOXED,
          row("", "8px 0 0 11px"),
          "1. *Box* (box): inset top 8 → 12",
        ],
      ] satisfies [string, string, string, ...string[]][]) {
        it(
          `lists ${what}, ${words}`,
          async () => {
            assert.deepStrictEqual(
              (await against(shown(drawn), shown(built))).slice(1),
              lines
            );
          },
          BROWSER_TIMEOUT
        );
      }
    }

    for (const [words, shown, name] of WORDED) {
      it(
        `lists a text laid over the other end of it, ${words}`,
        async () => {
          assert.deepStrictEqual(
            (
              await against(
                shown(withText),
                shown(filled("0 43px 0 11px", "right:11px"))
              )
            ).slice(1),
            [
              `1. *Box* (box): order CHF, ${name("Field")} → ${name("Field")}, CHF`,
            ]
          );
        },
        BROWSER_TIMEOUT
      );
    }

    // A label that draws nothing around the design's field, as a component has one.
    const inLabel = `<label ${FIELD} style="display:flex;flex-direction:column;flex:1;min-width:0">${emptyField("width:100%")}</label>`;
    const labelWithText = boxed(text(HINT, wide) + inLabel);
    const looking = (css: string) => filled(undefined, undefined, css);
    for (const [words, shown] of WORDED) {
      for (const [what, drawn, built, ...lines] of [
        ["nothing alone", boxed(inLabel), row("", "0 0 0 11px")],
        ["nothing in a padded box", boxed(inLabel), wrapped()],
        ["nothing with a text laid over it", labelWithText, filled()],
        [
          "nothing beside a button",
          boxed(inLabel + square(BUTTON)),
          row(square("")),
        ],
        [
          "a wrong border once",
          labelWithText,
          looking("border-color:#dc2626"),
          "1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626",
        ],
        [
          "wrong corners once",
          labelWithText,
          looking("border-radius:12px"),
          "1. *Box* (box): radius 6 → 12",
        ],
        [
          "a wrong fill once",
          labelWithText,
          looking("background:#fef3c7"),
          "1. *Box* (box): fill none → #fef3c7",
        ],
        [
          "a wrong height once",
          labelWithText,
          looking("height:44px"),
          "1. *Box* (box): size 240×36 → 240×44",
        ],
        [
          "a wrong space once",
          labelWithText,
          filled("0 11px 0 55px"),
          "1. *Box* (box): gap 8 → 20",
        ],
        [
          "a text on its other side once",
          labelWithText,
          filled("0 43px 0 11px", "right:11px"),
          "1. *Box* (box): order CHF, Field → Field, CHF",
        ],
        [
          "a border the build's field draws in the box",
          boxed(inLabel),
          wrapped({ field: "border:1px solid #2563eb" }),
          "1. *Field* (field): border none → 1 #2563eb",
        ],
        [
          "a fill the build's field draws in the box",
          boxed(inLabel),
          wrapped({ field: "background:#fef3c7" }),
          "1. *Field* (field): fill none → #fef3c7",
        ],
      ] satisfies [string, string, string, ...string[]][]) {
        it(
          `lists ${what} where the design has it in a label, ${words}`,
          async () => {
            assert.deepStrictEqual(
              (await against(shown(drawn), shown(built))).slice(1),
              lines
            );
          },
          BROWSER_TIMEOUT
        );
      }
    }

    it(
      "is the same with a row that draws nothing between it and the box",
      async () => {
        const inner = (id: string, inside: string, css = "") =>
          `<div ${id} style="display:flex;flex:1;min-width:0;align-items:center;gap:8px;${css}">${inside}</div>`;
        const drawn = boxed(inner(INNER, icon('data-ed-node="icon"') + BARE));
        const built = (padding: string) =>
          unnamed(
            boxed(
              inner(
                "",
                icon("") +
                  emptyField(`flex:1;min-width:0;padding-left:${padding}`),
                "gap:0"
              )
            )
          );
        assert.deepStrictEqual(
          (await against(drawn, built("8px"))).slice(1),
          []
        );
        assert.deepStrictEqual((await against(drawn, built("20px"))).slice(1), [
          "1. *Inner* (inner): gap 8 → 20",
        ]);
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)("a group the build leaves out", () => {
  const word = (text: string, css = "") =>
    `<span style="flex:none;display:block;width:60px;font:14px/20px sans-serif;${css}">${text}</span>`;
  /** A group that draws nothing around `inside`, 8 px between what it holds. */
  const inGroup = (inside: string, css = "", id = "inner") =>
    `<div data-ed-node="${id}" style="display:flex;align-items:center;gap:8px;${css}">${inside}</div>`;
  const PIER = word("Pier");
  const BERTH = word("Berth");
  const QUAY = word("Quay");
  const TEXTS = PIER + BERTH;
  const GROUPED = boxed(inGroup(TEXTS));
  const NESTED = boxed(inGroup(inGroup(TEXTS), "", "group"));
  const PLAIN_ICON = icon("");
  /** The design's column of what is `inside`, 12 px from its edges. */
  const column = (inside: string, css = "") =>
    boxed(
      inside,
      `flex-direction:column;align-items:stretch;height:auto;padding:11px;${css}`
    );
  const COLUMN: DesignLayers = {
    box: { crossAlign: "stretch", name: "Box", type: "column", width: 240 },
  };
  type Row = [string, string, string, ...string[]];
  const lists = (rows: readonly Row[], layers?: DesignLayers) => {
    for (const [what, drawn, built, ...lines] of rows) {
      it(
        what,
        async () => {
          assert.deepStrictEqual(
            (await against(drawn, unnamed(built), layers)).slice(1),
            lines
          );
        },
        BROWSER_TIMEOUT
      );
    }
  };

  it(
    "is found with the texts it holds",
    async () => {
      assert.deepStrictEqual(await against(GROUPED, boxed(TEXTS)), [
        "No differences. 4 of 4 layers found in the build (100%).",
      ]);
    },
    BROWSER_TIMEOUT
  );

  lists([
    ["is no difference around one text", boxed(inGroup(PIER)), boxed(PIER)],
    [
      "is no difference around one text the build draws as one with its box",
      boxed(inGroup(PIER)),
      `<button style="all:unset;font:14px/20px sans-serif;width:240px;padding:0 11px;${BOX_LOOKS}">Pier</button>`,
    ],
    [
      "is no difference around one icon",
      boxed(inGroup(PLAIN_ICON) + PIER),
      boxed(PLAIN_ICON + PIER),
    ],
    [
      "is no difference around an icon and a text",
      boxed(inGroup(PLAIN_ICON + PIER)),
      boxed(PLAIN_ICON + PIER),
    ],
    [
      "is no difference beside another text",
      boxed(inGroup(TEXTS) + QUAY),
      boxed(TEXTS + QUAY),
    ],
    ["is no difference as one of two", NESTED, boxed(inGroup(TEXTS))],
    ["is no difference with the group in it", NESTED, boxed(TEXTS)],
    [
      "is no difference around the box alone",
      inGroup(boxed(TEXTS), "padding:20px"),
      boxed(TEXTS, "margin:20px"),
    ],
  ]);

  lists([
    [
      "leaves a wrong border on the box",
      GROUPED,
      boxed(TEXTS, "border-color:#dc2626"),
      "1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626",
    ],
    [
      "leaves a lost border on the box",
      GROUPED,
      boxed(TEXTS, "border-color:transparent"),
      ...LOST_BORDER,
    ],
    [
      "leaves wrong corners on the box",
      GROUPED,
      boxed(TEXTS, "border-radius:12px"),
      "1. *Box* (box): radius 6 → 12",
    ],
    [
      "leaves a wrong fill on the box",
      GROUPED,
      boxed(TEXTS, "background:#f4f4f5"),
      "1. *Box* (box): fill none → #f4f4f5",
    ],
    [
      "leaves a wrong size on the box",
      GROUPED,
      boxed(TEXTS, "width:200px"),
      "1. *Box* (box): size 240×36 → 200×36",
    ],
    [
      "leaves a wrong border on the box, with the group in it",
      NESTED,
      boxed(TEXTS, "border-color:#dc2626"),
      "1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626",
    ],
  ]);

  lists([
    [
      "leaves texts that start elsewhere on the box",
      GROUPED,
      boxed(TEXTS, "padding-left:20px"),
      "1. *Box* (box): inset left 12 → 21",
    ],
    [
      "leaves one text that starts elsewhere on the box",
      boxed(inGroup(PIER)),
      boxed(PIER, "padding-left:20px"),
      "1. *Box* (box): inset left 12 → 21",
    ],
    [
      "leaves one icon that starts elsewhere on the box",
      boxed(inGroup(PLAIN_ICON)),
      boxed(PLAIN_ICON, "padding-left:20px"),
      "1. *Box* (box): inset left 12 → 21",
    ],
    [
      "leaves texts that start elsewhere on the box, with the group in it",
      NESTED,
      boxed(TEXTS, "padding-left:20px"),
      "1. *Box* (box): inset left 12 → 21",
    ],
    [
      "is listed with the wrong space between its texts",
      GROUPED,
      boxed(TEXTS, "gap:16px"),
      "1. *Inner* (inner): gap 8 → 16",
    ],
    [
      "leaves a wrong space after the one icon in it on the box",
      boxed(inGroup(PLAIN_ICON) + PIER),
      boxed(PLAIN_ICON + PIER, "gap:16px"),
      "1. *Box* (box): gap 8 → 16",
    ],
    [
      "is listed with the wrong order of its texts",
      GROUPED,
      boxed(BERTH + PIER),
      "1. *Inner* (inner): order Pier, Berth → Berth, Pier",
    ],
    [
      "leaves a wrong space after it on the box",
      boxed(inGroup(TEXTS) + QUAY),
      boxed(TEXTS + word("Quay", "margin-left:12px")),
      "1. *Box* (box): gap 8 → 20",
    ],
    [
      "leaves a text between its own on the box, as one order",
      boxed(inGroup(TEXTS) + QUAY),
      boxed(PIER + QUAY + BERTH),
      "1. *Box* (box): order Berth, Quay → Quay, Berth",
    ],
    [
      "leaves a text the build adds between its own on the box",
      GROUPED,
      boxed(PIER + QUAY + BERTH),
      '1. Text "Quay" is not in the design (in *Box* (box))',
      "   - follows from it: *Inner* (inner): gap 8 → 76",
    ],
    [
      "leaves a wrong space around the box on the group",
      inGroup(boxed(TEXTS), "padding:20px"),
      boxed(TEXTS, "margin:20px 20px 20px 40px"),
      "1. *Inner* (inner): inset left 20 → 40",
    ],
  ]);

  lists(
    [
      [
        "is no difference in a column that has its indent on the text",
        column(inGroup(PIER, "padding-left:40px") + QUAY),
        column(word("Pier", "margin-left:40px") + QUAY),
      ],
      [
        "is listed with an indent that is lost in a column",
        column(inGroup(PIER, "padding-left:40px") + QUAY),
        column(PIER + QUAY),
        "1. *Inner* (inner): inset left 40 → 0",
      ],
      [
        "leaves all that moved in a column on the box",
        column(inGroup(PIER, "padding-left:40px") + QUAY),
        column(word("Pier", "margin-left:40px") + QUAY, "padding-left:20px"),
        "1. *Box* (box): inset left 12 → 21",
      ],
    ],
    COLUMN
  );

  /** A button that draws a border around a text, `id` its layer. */
  const framed = (id: string, text: string, css = "") =>
    `<div data-ed-node="${id}" style="display:flex;flex:none;padding:5px 11px;border:1px solid #a1a1aa;border-radius:6px;${css}">${text}</div>`;
  const PUSHED = "margin-left:auto";
  const HEADING = word("Quay", "width:216px");
  const TWO_BUTTONS = framed("cancel", PIER) + framed("save", BERTH);
  const BUTTONS: DesignLayers = {
    cancel: { name: "Cancel", type: "row" },
    save: { name: "Save", type: "row" },
  };
  const END = "justify-content:flex-end";
  const APART = "justify-content:space-between";
  const WRAPS = "flex-wrap:wrap;height:auto;padding:11px";
  const PACKED = "1. *Inner* (inner): inset right 0 → 40";
  lists(
    [
      [
        "is no difference where it sets its buttons at the end of a column",
        column(HEADING + inGroup(TWO_BUTTONS, END)),
        boxed(
          HEADING + framed("cancel", PIER, PUSHED) + framed("save", BERTH),
          WRAPS
        ),
      ],
      [
        "is listed with its buttons at the start of the column, not the end",
        column(HEADING + inGroup(TWO_BUTTONS, END)),
        boxed(HEADING + TWO_BUTTONS, WRAPS),
        PACKED,
      ],
    ],
    {
      ...COLUMN,
      ...BUTTONS,
      inner: { align: "end", name: "Inner", type: "row" },
    }
  );
  lists(
    [
      [
        "is no difference where it sets its buttons at both sides of a column",
        column(HEADING + inGroup(TWO_BUTTONS, APART)),
        boxed(
          HEADING + framed("cancel", PIER) + framed("save", BERTH, PUSHED),
          WRAPS
        ),
      ],
      [
        "is listed with its buttons beside each other, not at both sides",
        column(HEADING + inGroup(TWO_BUTTONS, APART)),
        boxed(HEADING + TWO_BUTTONS, WRAPS),
        PACKED,
      ],
    ],
    {
      ...COLUMN,
      ...BUTTONS,
      inner: { align: "between", name: "Inner", type: "row" },
    }
  );
  lists(
    [
      [
        "is no difference where it fills a row and sets its buttons at the end",
        boxed(inGroup(TWO_BUTTONS, `flex:1;${END}`)),
        boxed(TWO_BUTTONS, END),
      ],
      [
        "is listed with its buttons at the start of the row it fills",
        boxed(inGroup(TWO_BUTTONS, `flex:1;${END}`)),
        boxed(TWO_BUTTONS),
        PACKED,
      ],
    ],
    {
      ...BUTTONS,
      inner: { align: "end", name: "Inner", type: "row", width: "fill" },
    }
  );
  lists(
    [
      [
        "that moved past what is under it is one difference",
        column(inGroup(PIER) + word("Quay", "margin-left:40px")),
        column(
          word("Pier", "margin-left:60px") + word("Quay", "margin-left:40px")
        ),
        "1. *Inner* (inner): inset left 0 → 60",
        "   - follows from it: *Box* (box): inset left 12 → 52",
      ],
    ],
    COLUMN
  );

  // Its free space is what the words leave, which are wider in another face.
  const wide = (text: string, css = "") => word(text, `width:66px;${css}`);
  const CENTRE = "justify-content:center";
  lists(
    [
      [
        "that fills a row is no difference beside a text where the words are wider",
        boxed(inGroup(PIER, "flex:1") + QUAY),
        boxed(wide("Pier") + wide("Quay", PUSHED)),
      ],
      [
        "that fills a row is listed with nothing pushed to the row's end",
        boxed(inGroup(PIER, "flex:1") + QUAY),
        boxed(PIER + QUAY),
        "1. *Box* (box): gap 96 → 8",
      ],
      [
        "that fills a row is one difference where the row has a wrong padding",
        boxed(inGroup(PIER, "flex:1") + QUAY),
        boxed(PIER + word("Quay", PUSHED), "padding-left:30px"),
        "1. *Box* (box): inset left 12 → 31",
      ],
      [
        "that fills a row is one difference under the order it is in",
        boxed(inGroup(PIER, "flex:1") + QUAY),
        boxed(QUAY + PIER),
        "1. *Box* (box): order Inner, Quay → Quay, Inner",
        "   - follows from it: *Inner* (inner): inset left 0 → 68",
      ],
      [
        "that fills a row is no difference with its indent before wider words",
        boxed(
          inGroup(
            word("Pier", "width:150px") + PLAIN_ICON,
            "flex:1;padding-left:24px"
          )
        ),
        boxed(word("Pier", "width:156px") + PLAIN_ICON, "padding-left:35px"),
      ],
    ],
    { inner: { name: "Inner", type: "row", width: "fill" } }
  );
  lists(
    [
      [
        "that fills a row set at its end is one difference under the gap",
        boxed(inGroup(PIER, "flex:1") + QUAY, END),
        boxed(PIER + QUAY, END),
        "1. *Box* (box): gap 96 → 8",
        "   - follows from it: *Inner* (inner): inset left 0 → 88",
      ],
    ],
    {
      box: {
        align: "end",
        crossAlign: "center",
        height: 36,
        name: "Box",
        type: "row",
        width: 240,
      },
      inner: { name: "Inner", type: "row", width: "fill" },
    }
  );
  lists(
    [
      [
        "that fills another beside wider words is no difference",
        boxed(
          QUAY +
            inGroup(PIER + inGroup(BERTH, `flex:1;${END}`, "after"), "flex:1")
        ),
        boxed(wide("Quay") + wide("Pier") + wide("Berth", PUSHED)),
      ],
    ],
    {
      after: { align: "end", name: "After", type: "row", width: "fill" },
      inner: { name: "Inner", type: "row", width: "fill" },
    }
  );
  lists(
    [
      [
        "that ends before a text is told by the gap alone",
        boxed(inGroup(PIER, `flex:1;${END}`) + QUAY),
        boxed(PIER + word("Quay", PUSHED)),
        "1. *Box* (box): gap 8 → 96",
      ],
    ],
    { inner: { align: "end", name: "Inner", type: "row", width: "fill" } }
  );
  lists(
    [
      [
        "of a set width is no difference after words that are wider",
        boxed(QUAY + inGroup(framed("save", PIER), `width:120px;${END}`)),
        boxed(wide("Quay") + framed("save", PIER, "margin-left:36px")),
      ],
    ],
    {
      ...BUTTONS,
      inner: { align: "end", name: "Inner", type: "row", width: 120 },
    }
  );
  lists(
    [
      [
        "is no difference in a column that is as wide as its wider words",
        column(
          framed("cancel", word("Quay", "width:120px")) +
            inGroup(framed("save", PIER), APART),
          "width:fit-content"
        ),
        column(
          framed("cancel", word("Quay", "width:126px")) +
            framed("save", PIER, "align-self:flex-start"),
          "width:fit-content"
        ),
      ],
    ],
    {
      ...BUTTONS,
      box: { crossAlign: "stretch", name: "Box", type: "column", width: "hug" },
      inner: { align: "between", name: "Inner", type: "row" },
    }
  );
  lists(
    [
      [
        "that has a border drawn in it around an icon is still missing it",
        boxed(
          `${QUAY}<div data-ed-node="inner" style="display:flex;width:40px;height:24px"><div style="display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:40px;height:24px;border:1px solid #dc2626">${icon('data-ed-node="icon"')}</div></div>`
        ),
        boxed(QUAY + icon("", "margin-left:12px")),
        "1. *Inner* (inner): a box in it, 40×24 at 0, 0, is missing",
      ],
    ],
    {
      icon: { name: "Icon", type: "image" },
      inner: { name: "Inner", type: "row" },
    }
  );
  lists(
    [
      [
        "straight in the page is one difference where its text has moved",
        inGroup(PIER, "justify-content:center;padding:6px 12px"),
        word("Pier", "margin:6px 32px"),
        "1. *Inner* (inner): inset left 12 → 32",
      ],
      [
        "straight in the page is no difference where its text has not moved",
        inGroup(PIER, "justify-content:center;padding:6px 12px"),
        word("Pier", "margin:6px 12px"),
      ],
    ],
    {
      inner: {
        align: "center",
        crossAlign: "center",
        name: "Inner",
        type: "row",
      },
    }
  );
  /** The build's text at a place of its own in its box. */
  const setAt = (text: string, left: number, top: number) =>
    word(text, `position:absolute;left:${left}px;top:${top}px`);
  lists(
    [
      [
        "with a wrong order in it has the padding that moved under that",
        boxed(
          word("Dock") +
            inGroup(
              PIER + inGroup(QUAY, "padding-top:6px", "after"),
              "flex-direction:column;align-items:flex-start;gap:4px;padding-top:6px"
            ),
          "align-items:stretch;height:80px"
        ),
        boxed(
          setAt("Dock", 11, 0) + setAt("Quay", 79, 12) + setAt("Pier", 79, 36),
          "position:relative;height:80px"
        ),
        "1. *Inner* (inner): order Pier, After → After, Pier",
        "   - follows from it: *Inner* (inner): inset top 6 → 12",
      ],
    ],
    {
      after: { name: "After", type: "row" },
      box: { crossAlign: "stretch", name: "Box", type: "row", width: 240 },
      inner: { crossAlign: "start", name: "Inner", type: "column" },
    }
  );
  lists(
    [
      [
        "that moved with the text beside it is one difference, on the box",
        boxed(
          inGroup(
            PIER,
            "flex-direction:column;align-items:flex-start;justify-content:flex-end;height:40px"
          ) + QUAY,
          "align-items:stretch;height:80px"
        ),
        boxed(
          word("Pier", "align-self:flex-start;margin-top:20px") + QUAY,
          "align-items:stretch;height:80px;padding-top:9px"
        ),
        "1. *Box* (box): inset top 1 → 10",
      ],
    ],
    {
      box: {
        crossAlign: "stretch",
        height: 80,
        name: "Box",
        type: "row",
        width: 240,
      },
      inner: {
        align: "end",
        crossAlign: "start",
        height: 40,
        name: "Inner",
        type: "column",
      },
    }
  );
  lists(
    [
      [
        "that fills a row is no difference where it centres words that are wider",
        boxed(PLAIN_ICON + inGroup(PIER, `flex:1;${CENTRE}`)),
        boxed(PLAIN_ICON + wide("Pier", "margin:0 auto")),
      ],
    ],
    {
      inner: { align: "center", name: "Inner", type: "row", width: "fill" },
    }
  );
  lists(
    [
      [
        "at the end of another is no difference under words that are wider",
        column(
          inGroup(
            word("Pier", "width:90px") +
              inGroup(QUAY, "padding-left:6px", "after"),
            "flex-direction:column;align-items:flex-end"
          ),
          "align-items:flex-start"
        ),
        column(
          word("Pier", "width:96px") + word("Quay", "margin-left:36px"),
          "align-items:flex-start"
        ),
      ],
    ],
    {
      after: { name: "After", type: "row" },
      box: { crossAlign: "start", name: "Box", type: "column", width: 240 },
      inner: { crossAlign: "end", name: "Inner", type: "column" },
    }
  );

  const PADDED = boxed(inGroup(TEXTS, "padding:0 11px"), "padding:0");
  lists([
    ["is no difference with the box's padding on it", PADDED, boxed(TEXTS)],
    [
      "is no difference with a part of the box's padding on it",
      boxed(inGroup(TEXTS, "padding:0 5px"), "padding:0 6px"),
      boxed(TEXTS),
    ],
    [
      "is no difference with a part of it on each of two",
      boxed(
        inGroup(inGroup(TEXTS, "padding:0 4px"), "padding:0 3px", "group"),
        "padding:0 4px"
      ),
      boxed(TEXTS),
    ],
    [
      "leaves a wrong padding on the box, where it has the box's own",
      PADDED,
      boxed(TEXTS, "padding-left:20px"),
      "1. *Box* (box): inset left 12 → 21",
    ],
    [
      "is one order where it has a padding of its own",
      boxed(inGroup(PIER, "padding-left:6px") + BERTH),
      boxed(BERTH + PIER, "padding-left:17px"),
      "1. *Box* (box): order Inner, Berth → Berth, Inner",
    ],
    [
      "is an order with the space that goes with its own padding under it",
      boxed(inGroup(PIER, "padding-left:16px") + BERTH),
      boxed(BERTH + word("Pier", "margin-left:16px")),
      "1. *Box* (box): order Inner, Berth → Berth, Inner",
      "   - follows from it: *Box* (box): inset left 28 → 12",
    ],
    [
      "is an order and a wrong padding of the box, two differences",
      boxed(inGroup(PIER) + BERTH),
      boxed(BERTH + PIER, "padding-left:30px"),
      "1. *Box* (box): inset left 12 → 31",
      "2. *Box* (box): order Inner, Berth → Berth, Inner",
    ],
  ]);

  // One as large as what it holds has no space to hand out, though it centres it.
  const CENTRED = inGroup(TEXTS, "justify-content:center;padding:6px 12px");
  const CENTRES = {
    align: "center",
    crossAlign: "center",
    name: "Inner",
    type: "row",
  };
  const START = "flex-direction:column;align-items:flex-start;height:auto";
  lists(
    [
      [
        "is no difference where it centres its texts in its padding",
        boxed(CENTRED),
        boxed(TEXTS, "padding-left:23px"),
      ],
      [
        "leaves a wrong start on the box where it centres its texts",
        boxed(CENTRED),
        boxed(TEXTS, "padding-left:43px"),
        "1. *Box* (box): inset left 24 → 44",
      ],
    ],
    { inner: CENTRES }
  );
  lists(
    [
      [
        "leaves a wrong top on the box where it centres its text",
        boxed(
          inGroup(PIER, "justify-content:center;padding:6px 12px"),
          `${START};padding:11px`
        ),
        boxed(PIER, `${START};padding:37px 11px 17px 23px`),
        "1. *Box* (box): inset top 18 → 38",
      ],
    ],
    {
      box: { crossAlign: "start", name: "Box", type: "column", width: 240 },
      inner: CENTRES,
    }
  );

  lists([
    [
      "around an icon does not move with a text that is missing beside it",
      boxed(word("Pier", "width:40px") + inGroup(PLAIN_ICON)),
      boxed(PLAIN_ICON),
      '1. Text "Pier" is missing (*Box* (box))',
    ],
    [
      "does not move the group beside it with the space in it",
      boxed(inGroup(TEXTS) + inGroup(QUAY, "", "after")),
      boxed(PIER + word("Berth", "margin-left:8px") + QUAY),
      "1. *Inner* (inner): gap 8 → 16",
    ],
  ]);

  it.each([
    ["fill", "background:#f4f4f5", "fill #f4f4f5 → none"],
    ["border", "border:1px solid #a1a1aa", "border 1 #a1a1aa → 1 #e4e4e7"],
  ])(
    "is listed where the design draws its %s",
    async (_, css, difference) => {
      assert.include(
        await against(boxed(inGroup(TEXTS, css)), boxed(TEXTS)),
        `1. *Inner* (inner): ${difference}`
      );
    },
    BROWSER_TIMEOUT
  );

  /** `records` with no layer ids and without the elements at `out`, what they hold in their place. */
  const unwrapped = (
    records: readonly RecordedElement[],
    out: ReadonlySet<number>
  ): RecordedElement[] => {
    const holderOf = (at: number): number =>
      out.has(at) ? holderOf((records[at] as RecordedElement).parent) : at;
    return renumbered(
      records.map((e) => ({ ...e, parent: holderOf(e.parent) })),
      new Set([...records.keys()].filter((at) => !out.has(at)))
    );
  };

  it.each(Object.keys(PAGES))(
    "is no difference on %s, whichever group it is, and with none of them",
    async (name) => {
      const { html, layers } = fixture(name);
      const design = await recorded(html, undefined);
      const holders = new Set(design.map((e) => e.parent));
      const groups = [...design.keys()].filter((at) => {
        const e = design[at] as RecordedElement;
        return (
          holders.has(at) && e.parent >= 0 && e.id !== undefined && !isSeen(e)
        );
      });
      assert.isAbove(groups.length, 10);
      for (const out of [...groups.map((at) => [at]), groups]) {
        const build = unwrapped(design, new Set(out));
        assert.deepStrictEqual(
          checkBuild(design, build, layers).differences,
          [],
          out.map((at) => design[at]?.id).join(", ")
        );
      }
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("a thing out of its place", () => {
  const FACE = "font:14px/20px sans-serif";
  const ONE = "Two berths are free";
  const text = (css = "") =>
    `<span data-ed-node="words" style="display:block;${FACE};${css}">${ONE}</span>`;
  const LABELS = { cancel: "Cancel", later: "Later", save: "Save" };
  const press = (id: keyof typeof LABELS, css = "") =>
    `<button data-ed-node="${id}" style="box-sizing:border-box;flex:none;margin:0;height:32px;padding:0 11px;border:1px solid #a1a1aa;border-radius:6px;background:none;${FACE};${css}">${LABELS[id]}</button>`;
  const row = (inside: string, css = "") =>
    `<div data-ed-node="row" style="display:flex;align-items:center;justify-content:flex-end;gap:8px;${css}">${inside}</div>`;
  /** A 272×100 card with 12 px from its edge to what it holds. */
  const panel = (inside: string, css = "") =>
    `<div data-ed-node="panel" style="box-sizing:border-box;display:flex;flex-direction:column;gap:24px;width:272px;height:100px;padding:11px;border:1px solid #e4e4e7;border-radius:8px;${css}">${inside}</div>`;
  const SAVE = press("save");
  const CANCEL = press("cancel");
  const LATER = press("later");
  const TEXT = text();
  const LOW = "position:relative;top:6px";
  const HIGH = "position:relative;top:-6px";
  const FURTHER = "position:relative;left:9px";
  const [TO_START, IN_MIDDLE, AROUND, BETWEEN, FILLED] = [
    "justify-content:flex-start",
    "justify-content:center",
    "justify-content:space-around",
    "justify-content:space-between",
    "flex:1",
  ];
  const TOOLBAR = `${IN_MIDDLE};border:1px solid #a1a1aa;padding:5px 11px`;
  /** An icon and a button in a group that draws nothing. */
  const ICON_AND_CANCEL = `<div data-ed-node="group" style="display:flex;align-items:center;gap:8px">${ICON}${CANCEL}</div>`;
  const GROUP_LAYER: DesignLayers = {
    group: { crossAlign: "center", name: "Group", type: "row" },
  };
  /** Two buttons in a group that draws nothing. */
  const CANCEL_AND_SAVE = `<div data-ed-node="group" style="display:flex;align-items:center;gap:8px">${CANCEL}${SAVE}</div>`;
  /** A button as a box with its words in it, which the build may draw as one element. */
  const boxPress = (id: "cancel" | "save", css = "", isOne = false) =>
    `<div data-ed-node="${id}" style="box-sizing:border-box;display:flex;align-items:center;height:32px;padding:0 11px;border:1px solid #a1a1aa;border-radius:6px;${FACE};${css}">${isOne ? LABELS[id] : `<span data-ed-node="${id}-words">${LABELS[id]}</span>`}</div>`;
  const BOXES: DesignLayers = {
    cancel: { crossAlign: "center", name: "Cancel", type: "row" },
    "cancel-words": { name: "Cancel words", type: "text" },
    save: { crossAlign: "center", name: "Save", type: "row" },
    "save-words": { name: "Save words", type: "text" },
  };
  const BOXED_SAVE = panel(TEXT + row(boxPress("save")));
  const BOXED_TWO = panel(TEXT + row(boxPress("cancel") + boxPress("save")));
  /** For a row that breaks three buttons into two lines. */
  const WRAPS = `${TO_START};flex-wrap:wrap;width:140px`;
  const FILLS = press("save", "align-self:stretch");
  const IN_COLUMN = TEXT + SAVE + CANCEL;
  const CENTRED_PANEL: DesignLayers = {
    panel: { crossAlign: "center", name: "Panel", type: "column", width: 272 },
  };
  const ONE_BUTTON = panel(TEXT + row(SAVE));
  const TWO_BUTTONS = panel(TEXT + row(CANCEL + SAVE));
  /** The panel in a face a little wider than the design's. */
  const wider = (html: string, by = 0.5) =>
    html.replaceAll(FACE, `${FACE};letter-spacing:${by}px`);
  type Align = "around" | "between" | "center" | "end" | "start";
  /** The layers, with the row's things at `align` of it. */
  const aligned = (align: Align, more: DesignLayers = {}): DesignLayers => ({
    cancel: { name: "Cancel", type: "text" },
    later: { name: "Later", type: "text" },
    panel: { height: 100, name: "Panel", type: "column", width: 272 },
    row: { align, crossAlign: "center", name: "Row", type: "row" },
    save: { name: "Save", type: "text" },
    words: { name: "Words", type: "text" },
    ...more,
  });
  type Case = [
    what: string,
    align: Align,
    drawn: string,
    built: string,
    ...lines: string[],
  ];
  const lists = (cases: readonly Case[], more?: DesignLayers) => {
    for (const [what, align, drawn, built, ...lines] of cases) {
      it(
        what,
        async () => {
          assert.deepStrictEqual(
            (await against(drawn, unnamed(built), aligned(align, more))).slice(
              1
            ),
            lines
          );
        },
        BROWSER_TIMEOUT
      );
    }
  };

  describe("among four that a row sets apart", () => {
    const NUMBERS = ["1", "2", "3", "4"];
    /** Four buttons 32 px square in the panel's row, each drawn as its own `css` says too. */
    const four = (align: string, ...css: string[]) => {
      const buttons = NUMBERS.map(
        (label, i) =>
          `<button data-ed-node="at-${label}" style="box-sizing:border-box;flex:none;margin:0;width:32px;height:32px;padding:0;border:1px solid #a1a1aa;border-radius:6px;background:none;${FACE};${css[i] ?? ""}">${label}</button>`
      );
      return panel(TEXT + row(buttons.join(""), align));
    };
    const by = (px: number) => `position:relative;left:${px}px`;
    lists(
      [
        [
          "is listed for each of two that moved on their own",
          "between",
          four(BETWEEN),
          four(BETWEEN, "", by(9), by(-6)),
          "1. *Row* (row): inset left 72 → 81",
          "2. *Row* (row): inset left 144 → 138",
        ],
        [
          "is listed for each of two that moved on their own with space around them",
          "around",
          four(AROUND),
          four(AROUND, "", by(9), by(-6)),
          "1. *Row* (row): inset left 76 → 85",
          "2. *Row* (row): inset left 140 → 134",
        ],
        [
          "is listed once for two that moved together",
          "between",
          four(BETWEEN),
          four(BETWEEN, "", by(9), by(9)),
          "1. *Row* (row): inset left 72 → 81",
        ],
        [
          "is listed once where a space before one moved the next too",
          "between",
          four(BETWEEN),
          four(BETWEEN, "", "margin-left:18px"),
          "1. *Row* (row): inset left 72 → 84",
        ],
        [
          "is listed once where a space between two moved both",
          "between",
          four(BETWEEN),
          four(BETWEEN, "", "", "margin-left:18px"),
          "1. *Row* (row): inset left 72 → 66",
        ],
        [
          "is listed once where a space before one moved all with space around them",
          "around",
          four(AROUND),
          four(AROUND, "", "margin-left:24px"),
          "1. *Row* (row): inset right 12 → 9",
        ],
        [
          "is no difference where the words of all four are wider",
          "between",
          four(BETWEEN),
          wider(four(BETWEEN), 1),
        ],
      ],
      Object.fromEntries(
        NUMBERS.map((label) => [`at-${label}`, { name: label, type: "text" }])
      )
    );
  });

  describe("across the row it is in", () => {
    lists([
      [
        "is listed where the only button is too low",
        "end",
        ONE_BUTTON,
        panel(TEXT + row(press("save", LOW))),
        "1. *Row* (row): inset top 0 → 6",
      ],
      [
        "is listed where one of two buttons is too low",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(CANCEL + press("save", LOW))),
        "1. *Row* (row): inset top 0 → 6",
      ],
      [
        "is listed where one of two buttons is too high",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(press("cancel", HIGH) + SAVE)),
        "1. *Row* (row): inset top 0 → -6",
      ],
      [
        "is listed where a button is too low in an element of its own",
        "end",
        TWO_BUTTONS,
        panel(
          TEXT + row(`${CANCEL}<div style="padding-top:12px">${SAVE}</div>`)
        ),
        "1. *Row* (row): inset top 0 → 12",
      ],
      [
        "is listed where an icon is off the line of the button beside it",
        "center",
        panel(row(ICON + SAVE, TOOLBAR)),
        panel(row(`${icon("", "position:relative;top:4px")}${SAVE}`, TOOLBAR)),
        "1. *Row* (row): inset top 14 → 18",
      ],
      [
        "is listed where a button that fills the row is too low in it",
        "start",
        panel(TEXT + row(press("save", FILLED), TO_START)),
        panel(TEXT + row(press("save", FILLED), `${TO_START};padding-top:9px`)),
        "1. *Row* (row): inset top 0 → 9",
      ],
      [
        "is listed where a text is too low by its own padding",
        "end",
        panel(row(TEXT + SAVE)),
        panel(row(text("padding-top:12px") + SAVE)),
        "1. *Row* (row): inset top 6 → 12",
      ],
      [
        "is listed where a button is too low on the first line of two",
        "start",
        panel(row(CANCEL + LATER + SAVE, WRAPS), "height:auto"),
        panel(row(press("cancel", LOW) + LATER + SAVE, WRAPS), "height:auto"),
        "1. *Row* (row): inset top 0 → 6",
      ],
      [
        "is listed once where the row sets all it holds at its top",
        "end",
        panel(row(TEXT + ICON + SAVE)),
        panel(row(TEXT + ICON + SAVE, "align-items:flex-start")),
        "1. *Row* (row): inset top 6 → 0",
      ],
      [
        "is listed once where the two lines of a row are further apart",
        "start",
        panel(row(CANCEL + LATER + SAVE, WRAPS), "height:auto"),
        panel(
          row(CANCEL + LATER + SAVE, `${WRAPS};row-gap:14px`),
          "height:auto"
        ),
        "1. *Row* (row): inset top 40 → 46",
        "   - follows from it: *Panel* (panel): size 272×96 → 272×102",
      ],
      [
        "is listed for each of two that moved by their own",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(press("cancel", HIGH) + press("save", LOW))),
        "1. *Row* (row): inset top 0 → -6",
        "2. *Row* (row): inset top 0 → 6",
      ],
    ]);
    lists(
      [
        [
          "is listed on a group the build leaves out",
          "end",
          panel(TEXT + row(ICON_AND_CANCEL + SAVE)),
          panel(TEXT + row(icon("", LOW) + CANCEL + SAVE)),
          "1. *Group* (group): inset top 8 → 14",
        ],
        [
          "is listed once where all of a group the build leaves out is too low",
          "end",
          panel(TEXT + row(ICON_AND_CANCEL + SAVE)),
          panel(TEXT + row(icon("", LOW) + press("cancel", LOW) + SAVE)),
          "1. *Row* (row): inset top 0 → 6",
        ],
      ],
      GROUP_LAYER
    );
    lists(
      [
        [
          "is listed from the foot of a row that sets it there",
          "end",
          panel(row(ICON + SAVE, "align-items:flex-end")),
          panel(
            row(
              `${icon("", "margin-bottom:4px")}${SAVE}`,
              "align-items:flex-end"
            )
          ),
          "1. *Row* (row): inset bottom 0 → 4",
        ],
        [
          "is listed once from the foot where all are too low",
          "end",
          panel(
            row(
              `${icon('data-ed-node="icon"', "margin-bottom:4px")}${SAVE}`,
              "align-items:flex-end"
            )
          ),
          panel(
            row(
              `${icon("", `margin-bottom:4px;${LOW}`)}${press("save", LOW)}`,
              "align-items:flex-end"
            )
          ),
          "1. *Row* (row): inset bottom 4 → -2",
        ],
      ],
      { row: { align: "end", crossAlign: "end", name: "Row", type: "row" } }
    );
    it(
      "is listed in a row whose layout the design does not say",
      async () => {
        assert.deepStrictEqual(
          (
            await against(
              TWO_BUTTONS,
              unnamed(panel(TEXT + row(CANCEL + press("save", LOW)))),
              aligned("end", { row: { name: "Row", type: "instance" } })
            )
          ).slice(1),
          ["1. *Row* (row): inset top 0 → 6"]
        );
      },
      BROWSER_TIMEOUT
    );
  });

  describe("along the row it is in", () => {
    lists([
      [
        "is listed where a button set at the end is at the start",
        "end",
        ONE_BUTTON,
        panel(TEXT + row(SAVE, TO_START)),
        "1. *Row* (row): inset right 0 → 192",
      ],
      [
        "is listed where a button set at the end is a little before it",
        "end",
        ONE_BUTTON,
        panel(TEXT + row(SAVE, "padding-right:9px")),
        "1. *Row* (row): inset right 0 → 9",
      ],
      [
        "is listed once where two set at the end are at the start",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(CANCEL + SAVE, TO_START)),
        "1. *Row* (row): inset right 0 → 117",
      ],
      [
        "is listed where a button set in the middle is off it",
        "center",
        panel(TEXT + row(SAVE, IN_MIDDLE)),
        panel(TEXT + row(press("save", FURTHER), IN_MIDDLE)),
        "1. *Row* (row): inset left 96 → 105",
      ],
      [
        "is listed from the side that moved where a button in the middle is wider",
        "center",
        panel(TEXT + row(press("save", "width:80px"), IN_MIDDLE)),
        panel(
          TEXT +
            row(
              press("save", "width:120px;position:relative;left:20px"),
              IN_MIDDLE
            )
        ),
        "1. *Row* (row): inset right 84 → 44",
      ],
      [
        "is listed once where two set in the middle are at the start",
        "center",
        panel(TEXT + row(CANCEL + SAVE, IN_MIDDLE)),
        panel(TEXT + row(CANCEL + SAVE, TO_START)),
        "1. *Row* (row): inset left 58 → 0",
      ],
      [
        "is listed where the last of two set apart is before the end",
        "between",
        panel(TEXT + row(CANCEL + SAVE, BETWEEN)),
        panel(TEXT + row(CANCEL + SAVE, `${BETWEEN};padding-right:9px`)),
        "1. *Row* (row): inset right 0 → 9",
      ],
      [
        "is listed where the last of two set apart is a little before the end in wider words",
        "between",
        panel(TEXT + row(CANCEL + SAVE, BETWEEN)),
        wider(panel(TEXT + row(CANCEL + SAVE, `${BETWEEN};padding-right:5px`))),
        "1. *Row* (row): inset right 0 → 5",
      ],
      [
        "is listed where one between two set apart is nearer to one of them",
        "between",
        panel(TEXT + row(CANCEL + LATER + SAVE, BETWEEN)),
        panel(
          TEXT +
            row(
              CANCEL + press("later", "position:relative;left:20px") + SAVE,
              BETWEEN
            )
        ),
        "1. *Row* (row): inset left 102 → 122",
      ],
      [
        "is listed where the last of two with space around them is further on",
        "around",
        panel(TEXT + row(CANCEL + SAVE, AROUND)),
        panel(TEXT + row(CANCEL + press("save", FURTHER), AROUND)),
        "1. *Row* (row): inset right 29 → 20",
      ],
      [
        "is told by the gap alone where one of two at the end has moved",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(CANCEL + press("save", FURTHER))),
        "1. *Row* (row): gap 8 → 17",
      ],
      [
        "is told by the gap alone where one of two in the middle has moved",
        "center",
        panel(TEXT + row(CANCEL + SAVE, IN_MIDDLE)),
        panel(TEXT + row(CANCEL + press("save", FURTHER), IN_MIDDLE)),
        "1. *Row* (row): gap 8 → 17",
      ],
      [
        "is told by the gap alone where the first of two in the middle has moved",
        "center",
        panel(TEXT + row(CANCEL + SAVE, IN_MIDDLE)),
        panel(
          TEXT +
            row(
              press("cancel", "position:relative;left:-9px") + SAVE,
              IN_MIDDLE
            )
        ),
        "1. *Row* (row): gap 8 → 17",
      ],
      [
        "is listed beside a wrong gap where all are at the other end",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(CANCEL + SAVE, `${TO_START};gap:14px`)),
        "1. *Row* (row): gap 8 → 14",
        "2. *Row* (row): inset right 0 → 111",
      ],
      [
        "leaves a wrong gap to its own line",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(CANCEL + SAVE, "gap:16px")),
        "1. *Row* (row): gap 8 → 16",
      ],
      [
        "leaves a wrong order to its own line",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(SAVE + CANCEL)),
        "1. *Row* (row): order Cancel, Save → Save, Cancel",
      ],
      [
        "is listed beside a group the build leaves out",
        "end",
        panel(TEXT + row(ICON_AND_CANCEL + SAVE)),
        panel(TEXT + row(ICON + CANCEL + SAVE, "padding-right:9px")),
        "1. *Row* (row): inset right 0 → 9",
      ],
      [
        "leaves a missing button to its own line",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(CANCEL, "padding-right:9px")),
        '1. Text "Save" is missing (*Save* (save))',
      ],
    ]);
    lists(
      [
        [
          "is listed on the row where a box with its words is at the start",
          "end",
          BOXED_SAVE,
          panel(TEXT + row(boxPress("save"), TO_START)),
          "1. *Row* (row): inset right 0 → 192",
        ],
        [
          "is listed on the row where a box drawn as one with its words is at the start",
          "end",
          BOXED_SAVE,
          panel(TEXT + row(boxPress("save", "", true), TO_START)),
          "1. *Row* (row): inset right 0 → 192",
        ],
        [
          "is listed beside the wrong border of a box at the start",
          "end",
          BOXED_SAVE,
          panel(TEXT + row(boxPress("save", "border-color:#dc2626"), TO_START)),
          "1. *Save* (save): border 1 #a1a1aa → 1 #dc2626",
          "2. *Row* (row): inset right 0 → 192",
        ],
        [
          "is told by the gap where the last of two boxes has moved on",
          "end",
          BOXED_TWO,
          panel(TEXT + row(boxPress("cancel") + boxPress("save", FURTHER))),
          "1. *Row* (row): gap 8 → 17",
          "   - follows from it: *Row* (row): inset right 0 → -9",
        ],
        [
          "is told by the gap where the last of two boxes has moved back",
          "end",
          BOXED_TWO,
          panel(
            TEXT +
              row(
                boxPress("cancel") +
                  boxPress("save", "position:relative;left:-5px")
              )
          ),
          "1. *Row* (row): gap 8 → 3",
          "   - follows from it: *Row* (row): inset right 0 → 5",
        ],
        [
          "is told by the gap where the first of two boxes has moved back",
          "start",
          panel(TEXT + row(boxPress("cancel") + boxPress("save"), TO_START)),
          panel(
            TEXT +
              row(
                boxPress("cancel", "position:relative;left:-9px") +
                  boxPress("save"),
                TO_START
              )
          ),
          "1. *Row* (row): gap 8 → 17",
          "   - follows from it: *Row* (row): inset left 0 → -9",
        ],
        [
          "is listed beside a wrong gap where both boxes end early",
          "end",
          BOXED_TWO,
          panel(
            TEXT +
              row(
                boxPress("cancel") + boxPress("save"),
                "gap:14px;padding-right:9px"
              )
          ),
          "1. *Row* (row): inset right 0 → 9",
          "2. *Row* (row): gap 8 → 14",
        ],
        [
          "is no difference where a box at the end has wider words",
          "end",
          BOXED_SAVE,
          wider(panel(TEXT + row(boxPress("save", "", true)))),
        ],
      ],
      BOXES
    );
    lists(
      [
        [
          "is listed where a group of two set at the end is before it",
          "end",
          panel(TEXT + row(CANCEL_AND_SAVE)),
          panel(TEXT + row(CANCEL_AND_SAVE, "padding-right:60px")),
          "1. *Row* (row): inset right 0 → 60",
        ],
      ],
      GROUP_LAYER
    );
  });

  describe("under or over another", () => {
    lists([
      [
        "is listed where a text starts further in",
        "end",
        ONE_BUTTON,
        panel(text("margin-left:9px") + row(SAVE)),
        "1. *Panel* (panel): inset left 12 → 21",
      ],
      [
        "is listed where a text starts further in by its own padding",
        "end",
        ONE_BUTTON,
        panel(text("padding-left:9px") + row(SAVE)),
        "1. *Panel* (panel): inset left 12 → 21",
      ],
      [
        "is listed where a text starts further in by the padding around it",
        "end",
        ONE_BUTTON,
        panel(`<div style="padding-left:9px">${TEXT}</div>${row(SAVE)}`),
        "1. *Panel* (panel): inset left 12 → 21",
      ],
      [
        "is listed where a row that sets its buttons apart starts further in",
        "between",
        panel(TEXT + row(CANCEL + SAVE, BETWEEN)),
        panel(TEXT + row(CANCEL + SAVE, `${BETWEEN};margin-left:9px`)),
        "1. *Panel* (panel): inset left 12 → 21",
      ],
      [
        "is listed where a row that sets its buttons apart ends early",
        "between",
        panel(TEXT + row(CANCEL + SAVE, BETWEEN)),
        panel(TEXT + row(CANCEL + SAVE, `${BETWEEN};margin-right:9px`)),
        "1. *Panel* (panel): inset right 12 → 21",
      ],
      [
        "is listed where a button that fills the width starts further in",
        "end",
        panel(SAVE + CANCEL, "height:auto"),
        panel(press("save", "margin-left:9px") + CANCEL, "height:auto"),
        "1. *Panel* (panel): inset left 12 → 21",
      ],
      [
        "is listed where a button that fills the width ends early",
        "end",
        panel(SAVE + CANCEL, "height:auto"),
        panel(press("save", "margin-right:9px") + CANCEL, "height:auto"),
        "1. *Panel* (panel): inset right 12 → 21",
      ],
    ]);
    lists(
      [
        [
          "is listed once where the panel sets all it centres at its start",
          "end",
          panel(IN_COLUMN, "height:auto;align-items:center"),
          panel(IN_COLUMN, "height:auto;align-items:flex-start"),
          "1. *Panel* (panel): inset left 76 → 12",
        ],
      ],
      CENTRED_PANEL
    );
    lists(
      [
        [
          "is listed once where the panel centres all it sets at its start",
          "end",
          panel(SAVE + TEXT + CANCEL, "height:auto;align-items:flex-start"),
          panel(SAVE + TEXT + CANCEL, "height:auto;align-items:center"),
          "1. *Panel* (panel): inset left 12 → 76",
        ],
        [
          "is listed where a button that fills a panel that sets the rest at its start ends early",
          "end",
          panel(FILLS + TEXT, "height:auto;align-items:flex-start"),
          panel(
            press("save", "align-self:stretch;margin-right:9px") + TEXT,
            "height:auto;align-items:flex-start"
          ),
          "1. *Panel* (panel): inset right 12 → 21",
        ],
      ],
      {
        panel: {
          crossAlign: "start",
          name: "Panel",
          type: "column",
          width: 272,
        },
        save: { name: "Save", type: "text", width: "fill" },
      }
    );

    it(
      "is listed where a field drawn as one with its box starts further in",
      async () => {
        assert.deepStrictEqual(
          (
            await against(
              BOXED,
              `<div style="padding:0 12px">${padded()}</div>`
            )
          ).slice(1),
          ["1. *Page* (root): inset left 24 → 36"]
        );
      },
      BROWSER_TIMEOUT
    );
  });

  describe("with all the box holds", () => {
    const narrow = (width: number) => press("save", `width:${width}px`);
    lists([
      [
        "is one line where all start further in",
        "start",
        panel(TEXT + row(CANCEL + SAVE, TO_START)),
        panel(TEXT + row(CANCEL + SAVE, TO_START), "padding-left:20px"),
        "1. *Panel* (panel): inset left 12 → 21",
      ],
      [
        "is one line where all start further in and the row's buttons stay at its end",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(CANCEL + SAVE), "padding-left:20px"),
        "1. *Panel* (panel): inset left 12 → 21",
      ],
      [
        "is one line where the whole row is lower",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(CANCEL + SAVE, LOW)),
        "1. *Panel* (panel): gap 24 → 30",
      ],
      [
        "is one line where both buttons are lower in the row",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(press("cancel", LOW) + press("save", LOW))),
        "1. *Row* (row): inset top 0 → 6",
      ],
      [
        "is one line where an icon and a button are lower in the row",
        "end",
        panel(TEXT + row(ICON + SAVE)),
        panel(TEXT + row(icon("", LOW) + press("save", LOW))),
        "1. *Row* (row): inset top 8 → 14",
      ],
      [
        "is one line where a wider button goes to a line of its own",
        "start",
        panel(row(`${press("cancel", "width:70px")}${narrow(60)}`, WRAPS)),
        panel(row(`${press("cancel", "width:70px")}${narrow(76)}`, WRAPS)),
        "1. *Save* (save): size 60×32 → 76×32",
      ],
    ]);
    lists(
      [
        [
          "is one line where padding in a lower row stands for a margin",
          "start",
          panel(TEXT + row(ICON_AND_CANCEL, TO_START)),
          panel(
            TEXT +
              row(
                `<div style="display:flex;align-items:center;gap:8px;margin-top:-4px;padding-top:4px">${ICON}${CANCEL}</div>`,
                `${TO_START};${LOW}`
              )
          ),
          "1. *Panel* (panel): gap 24 → 30",
        ],
      ],
      GROUP_LAYER
    );
    it(
      "is left to the space listed already where the layout is not known",
      async () => {
        const list = (css: string) =>
          `<div data-ed-node="row" style="border:1px solid #a1a1aa;width:200px;${css}">${TEXT}</div>`;
        assert.deepStrictEqual(
          (
            await against(
              panel(SAVE + list("margin-left:6px"), "gap:8px"),
              unnamed(panel(SAVE + list("margin-left:9px"), "gap:16px")),
              aligned("start", {
                panel: { name: "Panel", type: "instance" },
                row: { name: "Row", type: "instance" },
              })
            )
          ).slice(1),
          [
            "1. *Panel* (panel): gap 8 → 16",
            "   - follows from it: *Panel* (panel): inset bottom 26 → 18",
          ]
        );
      },
      BROWSER_TIMEOUT
    );
  });

  describe("that shows no words", () => {
    const SHAPES = SERVED;
    type Shape = keyof typeof SHAPES;
    const shapeIn = (shape: Shape) =>
      `<path d="${SHAPES[shape]}" fill="currentColor"/>`;
    const source = (shape: Shape) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="${SHAPES[shape]}"/></svg>`;
    const file = (shape: Shape) =>
      `data:image/svg+xml,${encodeURIComponent(source(shape))}`;
    const SQUARE = "flex:none;display:block;width:16px;height:16px";
    /** The ways a page draws an icon. */
    const WAYS = {
      background: (id: string, shape: Shape) =>
        `<i data-ed-node="${id}" style='${SQUARE};background-image:url("${file(shape)}")'></i>`,
      "base64 image": (id: string, shape: Shape) =>
        `<img data-ed-node="${id}" alt="" src="data:image/svg+xml;base64,${btoa(source(shape))}" style="${SQUARE}">`,
      drawing: (id: string, shape: Shape, colour = "#71717a") =>
        `<svg data-ed-node="${id}" viewBox="0 0 16 16" style="${SQUARE};color:${colour}">${shapeIn(shape)}</svg>`,
      image: (id: string, shape: Shape) =>
        `<img data-ed-node="${id}" alt="" src="${file(shape)}" style="${SQUARE}">`,
      mask: (id: string, shape: Shape, colour = "#71717a") =>
        `<i data-ed-node="${id}" style='${SQUARE};background:${colour};mask-image:url("${file(shape)}")'></i>`,
      sheet: (id: string, shape: Shape) =>
        `<i data-ed-node="${id}" style='${SQUARE};background:url("${file("bin")}") 0 ${{ bin: 0, next: -16, plus: -32 }[shape]}px'></i>`,
      sign: (id: string, shape: Shape) =>
        `<style>.sign-${shape}::before{content:"${{ bin: "✕", next: "›", plus: "＋" }[shape]}"}</style><i class="sign-${shape}" data-ed-node="${id}" style="${SQUARE};font:16px/16px sans-serif;overflow:hidden"></i>`,
      sprite: (id: string, shape: Shape) =>
        `<svg data-ed-node="${id}" viewBox="0 0 16 16" style="${SQUARE};color:#71717a"><use href="#${shape}"/></svg>`,
    };
    const ICON_OF = { bin: "bin", next: "next", save: "plus" } as const;
    type Id = keyof typeof ICON_OF;
    /** A button 32 px square around `inside`. */
    const around = (id: Id, inside: string, css = "") =>
      `<button data-ed-node="${id}" style="box-sizing:border-box;flex:none;display:flex;align-items:center;justify-content:center;margin:0;width:32px;height:32px;padding:0;border:1px solid #a1a1aa;border-radius:6px;background:none;${css}">${inside}</button>`;
    /** The button `id` around its icon. */
    const iconButton = (id: Id, css = "", way: keyof typeof WAYS = "drawing") =>
      around(id, WAYS[way](`${id}_icon`, ICON_OF[id]), css);
    const PLUS = iconButton("save");
    const BIN = iconButton("bin");
    const NEXT = iconButton("next");
    const LAYERS: DesignLayers = Object.fromEntries(
      (["bin", "next", "save"] as const).flatMap((id) => {
        const name = `${id.charAt(0).toUpperCase()}${id.slice(1)}`;
        return [
          [id, { height: 32, name, type: "row", width: 32 }],
          [`${id}_icon`, { name: `${name} icon`, type: "image" }],
          [`${id}_wrap`, { height: 32, name: `${name} wrap`, type: "row" }],
        ];
      })
    );
    const inRow = (inside: string, css = "") => panel(TEXT + row(inside, css));
    /** The button `id` in a box as large that draws nothing. */
    const inWrap = (id: Id) =>
      `<div data-ed-node="${id}_wrap" style="flex:none;display:flex">${iconButton(id)}</div>`;
    /** What the check says of all of it, how much it found first. */
    const saysOf = async (align: Align, drawn: string, built: string) =>
      against(drawn, unnamed(built), aligned(align, LAYERS));

    it.each(Object.keys(WAYS) as (keyof typeof WAYS)[])(
      "is listed once at the other end of its row, its icon a %s",
      async (way) => {
        const drawn = iconButton("save", "", way);
        assert.deepStrictEqual(
          await saysOf("end", inRow(drawn), inRow(drawn, TO_START)),
          [
            "1 difference. 7 of 7 layers found in the build (100%).",
            "1. *Row* (row): inset right 0 → 216",
          ]
        );
      },
      BROWSER_TIMEOUT
    );

    const AT_END = inRow(PLUS);
    const APART = inRow(BIN + PLUS, BETWEEN);
    const BARE_PLUS = iconButton("save", "border:0");
    const RIGHT_TO_LEFT = "direction:rtl";
    const NOT_IN_PLACE = "1. *Row* (row): inset right 0 → 216";
    const LOST = "1. *Save* (save) is missing";
    lists(
      [
        [
          "is listed once at the other end where its button draws nothing",
          "end",
          inRow(BARE_PLUS),
          inRow(BARE_PLUS, TO_START),
          NOT_IN_PLACE,
        ],
        [
          "is listed once at the other end where it is an icon alone",
          "end",
          inRow(WAYS.mask("save", "plus")),
          inRow(WAYS.mask("save", "plus"), TO_START),
          "1. *Row* (row): inset right 0 → 232",
        ],
        [
          "is listed once at the other end of a row from right to left",
          "end",
          inRow(PLUS, RIGHT_TO_LEFT),
          inRow(PLUS, `${RIGHT_TO_LEFT};${TO_START}`),
          "1. *Row* (row): inset right 216 → 0",
        ],
        [
          "is listed once where it is packed beside another",
          "between",
          APART,
          inRow(BIN + PLUS, TO_START),
          NOT_IN_PLACE.replace("216", "176"),
        ],
        [
          "is listed with the colour of its border, its fill and its icon, each once",
          "end",
          AT_END,
          inRow(
            around(
              "save",
              WAYS.drawing("save_icon", "plus", "#dc2626"),
              "border-color:#2563eb;background:#fef08a"
            ),
            TO_START
          ),
          "1. *Save* (save): fill none → #fef08a",
          "2. *Save* (save): border 1 #a1a1aa → 1 #2563eb",
          "3. *Save icon* (save_icon): colour #71717a → #dc2626",
          "4. *Row* (row): inset right 0 → 216",
        ],
        [
          "is missing alone where the one before it slid into its place",
          "end",
          inRow(BIN + PLUS),
          inRow(BIN),
          LOST,
          "   - follows from it: *Row* (row): inset right 40 → 0",
        ],
        [
          "is missing alone where all after it slid into the places before theirs",
          "start",
          inRow(PLUS + BIN + NEXT, TO_START),
          inRow(BIN + NEXT, TO_START),
          LOST,
          "   - follows from it: *Row* (row): inset left 40 → 0",
        ],
        [
          "is missing alone where the design wraps each and those before it slid",
          "end",
          inRow(inWrap("bin") + inWrap("next") + inWrap("save")),
          inRow(BIN + NEXT),
          "1. *Save wrap* (save_wrap) is missing",
          "   - follows from it: *Row* (row): inset right 40 → 0",
        ],
        [
          "is missing with another as it is where the one left could be either",
          "end",
          inRow(PLUS + around("next", WAYS.drawing("next_icon", "plus")) + BIN),
          inRow(PLUS),
          LOST,
          "2. *Next* (next) is missing",
        ],
        [
          "is missing alone where it is left out before another",
          "end",
          inRow(PLUS + BIN),
          inRow(BIN),
          LOST,
        ],
        [
          "is missing alone where it is left out after another",
          "between",
          APART,
          inRow(BIN, BETWEEN),
          LOST,
        ],
        [
          "is missing alone where it is left out between two",
          "between",
          inRow(BIN + PLUS + NEXT, BETWEEN),
          inRow(BIN + NEXT, BETWEEN),
          LOST,
        ],
        [
          "is missing where one of another size is at the other end",
          "end",
          inRow(PLUS + CANCEL),
          inRow(
            iconButton("save", "width:40px;height:40px;margin-right:auto") +
              CANCEL
          ),
          LOST,
          "2. *Row* (row): a box in it, 40×40 at 0, 0, border 1 #a1a1aa, is not in the design",
        ],
        [
          "is missing where one of its size and looks says it is another",
          "end",
          inRow(PLUS.replace("<button", '<button aria-label="Save"')),
          inRow(PLUS.replace("<button", '<button aria-label="Help"'), TO_START),
          LOST,
        ],
        [
          "is missing where one of its size holds a second icon",
          "end",
          AT_END,
          inRow(
            around(
              "save",
              WAYS.drawing("save_icon", "plus") +
                WAYS.drawing("next_icon", "next")
            ),
            TO_START
          ),
          LOST,
          "2. *Row* (row): a picture in it, 16×16 at 16, 8, is not in the design",
        ],
        [
          "is missing where a box of its size holds no icon",
          "end",
          AT_END,
          inRow(around("save", ""), TO_START),
          LOST,
        ],
      ],
      LAYERS
    );
    it(
      "is listed once at the other end of its column",
      async () => {
        const inColumn = (css = "") =>
          panel(
            row(PLUS, `flex-direction:column;height:200px;${css}`),
            "height:auto"
          );
        assert.deepStrictEqual(
          await against(
            inColumn(),
            unnamed(inColumn(TO_START)),
            aligned("end", {
              ...LAYERS,
              row: {
                align: "end",
                crossAlign: "center",
                name: "Row",
                type: "column",
              },
            })
          ),
          [
            "1 difference. 6 of 6 layers found in the build (100%).",
            "1. *Row* (row): inset bottom 0 → 168",
          ]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each(Object.keys(WAYS) as (keyof typeof WAYS)[])(
      "is missing where one with another %s for its icon is at the other end",
      async (way) => {
        const other = around("save", WAYS[way]("save_icon", "bin"));
        const says = await saysOf(
          "end",
          inRow(iconButton("save", "", way)),
          inRow(other, TO_START)
        );
        assert.include(says, LOST);
        assert.notInclude(says.join("\n"), "inset");
      },
      BROWSER_TIMEOUT
    );

    describe.each([
      ["mask", "drawing"],
      ["base64 image", "drawing"],
      ["image", "drawing"],
      ["background", "drawing"],
      ["drawing", "mask"],
      ["mask", "image"],
    ] as const)(
      "whose icon is a %s that the build draws as a %s",
      (mine, theirs) => {
        const shown = (shape: Shape) =>
          around("save", WAYS[theirs]("save_icon", shape));
        it(
          "is listed once at the other end",
          async () => {
            const says = await saysOf(
              "end",
              inRow(iconButton("save", "", mine)),
              inRow(shown("plus"), TO_START)
            );
            assert.include(says[0], "7 of 7 layers found");
            assert.include(says.join("\n"), "*Row* (row): inset right 0 → 216");
          },
          BROWSER_TIMEOUT
        );
        it(
          "is missing where another icon is there",
          async () => {
            assert.include(
              await saysOf(
                "end",
                inRow(iconButton("save", "", mine)),
                inRow(shown("bin"), TO_START)
              ),
              LOST
            );
          },
          BROWSER_TIMEOUT
        );
      }
    );

    describe("and whose icon is one drawing in another state", () => {
      const NEXT_ICON = WAYS.drawing("save_icon", "next");
      const TURNED = "transform:rotate(180deg)";
      const star = (fill: string) =>
        `<svg data-ed-node="save_icon" viewBox="0 0 16 16" style="${SQUARE};color:#71717a"><path d="M8 1l7 14H1z" fill="${fill}" stroke="currentColor"/></svg>`;
      const part = (at: string) =>
        `<i data-ed-node="save_icon" style='${SQUARE};background:url("${file("bin")}") ${at} 0/300% 100%'></i>`;
      const holding = (inside: string, css = "") =>
        inRow(around("save", inside, css));
      const holdingAway = (inside: string, css = "") =>
        inRow(around("save", inside, css), TO_START);
      lists(
        [
          [
            "is missing where the icon there is turned",
            "end",
            holding(NEXT_ICON),
            holdingAway(NEXT_ICON.replace('style="', `style="${TURNED};`)),
            LOST,
          ],
          [
            "is missing where the button there is turned",
            "end",
            holding(NEXT_ICON),
            holdingAway(NEXT_ICON, "rotate:180deg"),
            LOST,
          ],
          [
            "is listed at its place where both are turned, each in its own way",
            "end",
            holding(NEXT_ICON, "rotate:180deg"),
            holdingAway(NEXT_ICON.replace('style="', `style="${TURNED};`)),
            NOT_IN_PLACE,
          ],
          [
            "is missing where the icon there is filled",
            "end",
            holding(star("none")),
            holdingAway(star("currentColor")),
            LOST,
          ],
          [
            "is missing where the icon there is another part of the sheet",
            "end",
            holding(part("0%")),
            holdingAway(part("50%")),
            LOST,
          ],
          [
            "is listed at its place where it is the same part of the sheet",
            "end",
            holding(part("50%")),
            holdingAway(part("50%")),
            NOT_IN_PLACE,
          ],
        ],
        LAYERS
      );
    });

    describe("nor a picture", () => {
      const swatch = (colour: string) =>
        `<div data-ed-node="save" style="flex:none;width:24px;height:24px;background:${colour}"></div>`;
      lists(
        [
          [
            "is listed at its place where its looks are the same",
            "end",
            inRow(swatch("#dc2626")),
            inRow(swatch("#dc2626"), TO_START),
            "1. *Row* (row): inset right 0 → 224",
          ],
          [
            "is missing where the one there has other looks",
            "end",
            inRow(swatch("#dc2626")),
            inRow(swatch("#2563eb"), TO_START),
            LOST,
            "2. *Row* (row): a box in it, 24×24 at 0, 0, fill #2563eb, is not in the design",
          ],
        ],
        LAYERS
      );
    });

    it(
      "is missing where another of its size took the place of the one beside it",
      async () => {
        assert.include(
          (await saysOf("between", APART, inRow(NEXT + PLUS, TO_START))).join(
            "\n"
          ),
          "is missing"
        );
      },
      BROWSER_TIMEOUT
    );

    describe("and whose icon is a file that can be read", () => {
      const LETTER = (letter: string) =>
        `<svg data-ed-node="save_icon" viewBox="0 0 16 16" style="${SQUARE}"><text x="2" y="13">${letter}</text></svg>`;
      const READ = (shape: Shape, name: string) =>
        around(
          "save",
          `<i data-ed-node="save_icon" style='${SQUARE};background:#71717a;mask-image:url("http://icons.test/${shape}/${name}")'></i>`
        );
      lists(
        [
          [
            "is listed at its place where the build draws it inline",
            "end",
            inRow(READ("plus", "24.svg")),
            inRow(PLUS, TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is listed at its place where the build's file has another name",
            "end",
            inRow(READ("plus", "24.svg")),
            inRow(READ("plus", "add.svg"), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is listed at its place where the page answers no request, told by its name",
            "end",
            inRow(READ("plus", "24.svg")),
            `<script>window.fetch = () => new Promise(() => {});</script>${inRow(READ("plus", "24.svg"), TO_START)}`,
            NOT_IN_PLACE,
          ],
          [
            "is listed at its place where its address holds the file as it is written",
            "end",
            inRow(PLUS),
            inRow(
              around(
                "save",
                `<style>.raw{mask-image:url('data:image/svg+xml,${source("plus").replace("<svg", '<svg width="100%"')}')}</style><i class="raw" data-ed-node="save_icon" style="${SQUARE};background:#71717a"></i>`
              ),
              TO_START
            ),
            NOT_IN_PLACE,
          ],
          [
            "is missing where the other end's icon writes another letter",
            "end",
            inRow(around("save", LETTER("A"))),
            inRow(around("save", LETTER("B")), TO_START),
            LOST,
          ],
          [
            "is missing where a file of the same name draws another icon",
            "end",
            inRow(READ("plus", "24.svg")),
            inRow(READ("bin", "24.svg"), TO_START),
            LOST,
          ],
        ],
        LAYERS
      );
    });

    describe("and whose icon is drawn in another way", () => {
      const SMALL_FRAME = 'viewBox="0 0 16 16"';
      const inline = (inside: string, frame = SMALL_FRAME) =>
        around(
          "save",
          `<svg data-ed-node="save_icon" ${frame} style="${SQUARE}">${inside}</svg>`
        );
      const inFile = (inside: string, frame = SMALL_FRAME) => {
        const bytes = new TextEncoder().encode(
          `<svg xmlns="http://www.w3.org/2000/svg" ${frame}>${inside}</svg>`
        );
        return around(
          "save",
          `<img data-ed-node="save_icon" alt="" src="data:image/svg+xml;base64,${btoa(String.fromCodePoint(...bytes))}" style="${SQUARE}">`
        );
      };
      const LINES = `<path d="${SHAPES.next}" fill="none" stroke="#000"/>`;
      const UNPAINTED = `<path d="${SHAPES.next}"/>`;
      const DOT = '<circle cx="4" cy="4" r="2"/>';
      const BLOCK = '<rect width="4" height="4"/>';
      const aside = (inside: string) =>
        `<g transform="translate(8 8)">${inside}</g>`;
      const arrow = (css: string, own = "") =>
        around(
          "save",
          `<style>.arrow::before{display:block;content:"›";${css}}</style><i class="arrow" data-ed-node="save_icon" style="${SQUARE};font:16px/16px sans-serif;overflow:hidden;${own}"></i>`
        );
      const TURNED = "transform:rotate(180deg)";
      const PORTRAIT = around(
        "bin",
        `<img data-ed-node="bin_icon" alt="" src="file:///photos/anna.png" style="${SQUARE}">`
      );
      lists(
        [
          [
            "is listed at its place where a file writes the same sign",
            "end",
            inRow(inline('<text x="2" y="13">✓</text>')),
            inRow(inFile('<text x="2" y="13">✓</text>'), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is listed at its place where a file's style paints it",
            "end",
            inRow(
              inFile(UNPAINTED, `${SMALL_FRAME} style="fill:none;stroke:#000"`)
            ),
            inRow(inline(LINES), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is listed at its place where a file's rules paint it",
            "end",
            inRow(
              inFile(
                `<style>.a{fill:none;stroke:#000}.b{fill:#000}</style><g class="a">${UNPAINTED}</g>`
              )
            ),
            inRow(inline(LINES), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is listed at its place where the nearer of a file's rules paints it",
            "end",
            inRow(
              inFile(
                `<style>.a{fill:none;stroke:#000}g path,path{fill:#000}</style>${UNPAINTED.replace("/>", ' class="a"/>')}`
              )
            ),
            inRow(inline(LINES), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is listed at its place where the later of a file's like rules paints it",
            "end",
            inRow(
              inFile(
                `<style>path{fill:#000}path{fill:none;stroke:#000}</style>${UNPAINTED}`
              )
            ),
            inRow(inline(LINES), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is listed at its place where a file's rule that is important paints it",
            "end",
            inRow(
              inFile(
                `<style>path{fill:none!important;stroke:#000}</style>${UNPAINTED.replace("/>", ' style="fill:#000"/>')}`
              )
            ),
            inRow(inline(LINES), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is missing where a file's style fills it",
            "end",
            inRow(
              inFile(UNPAINTED, `${SMALL_FRAME} style="fill:none;stroke:#000"`)
            ),
            inRow(inline(UNPAINTED), TO_START),
            LOST,
          ],
          [
            "is missing where the icon there has a line around it",
            "end",
            inRow(inline(DOT)),
            inRow(inline(DOT.replace("/>", ' stroke="#000"/>')), TO_START),
            LOST,
          ],
          [
            "is missing where another of its shapes is set aside",
            "end",
            inRow(inline(aside(BLOCK) + DOT)),
            inRow(inline(BLOCK + aside(DOT)), TO_START),
            LOST,
          ],
          [
            "is listed at its place where the shape is set aside by itself",
            "end",
            inRow(inline(aside(DOT) + BLOCK)),
            inRow(
              inline(
                DOT.replace("/>", ' transform="translate(8 8)"/>') + BLOCK
              ),
              TO_START
            ),
            NOT_IN_PLACE,
          ],
          [
            "is missing where another part of the drawing shows",
            "end",
            inRow(inline(DOT + aside(BLOCK), 'viewBox="0 0 8 8"')),
            inRow(inline(DOT + aside(BLOCK), 'viewBox="8 8 8 8"'), TO_START),
            LOST,
          ],
          [
            "is listed at its place where the file says its size alone",
            "end",
            inRow(inFile(DOT, 'width="16" height="16px"')),
            inRow(inline(DOT), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is missing where the sign there is turned",
            "end",
            inRow(arrow("")),
            inRow(arrow(TURNED), TO_START),
            LOST,
          ],
          [
            "is listed at its place where the sign is turned, or what holds it",
            "end",
            inRow(arrow(TURNED)),
            inRow(arrow("", TURNED), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is listed at its place where a turn that shows nothing is on the sign",
            "end",
            inRow(arrow("")),
            inRow(arrow(`display:inline;${TURNED}`), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is missing where the file there is too long to be read",
            "end",
            inRow(inline(DOT)),
            inRow(
              around(
                "save",
                `<img data-ed-node="save_icon" alt="" src="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" ${SMALL_FRAME}>${DOT}<desc>`)}${"a".repeat(500_000)}%3C/desc%3E%3C/svg%3E" style="${SQUARE}">`
              ),
              TO_START
            ),
            LOST,
          ],
          [
            "is listed at its place where it took that of a photo left out",
            "start",
            inRow(PORTRAIT + PLUS, TO_START),
            inRow(PLUS, TO_START),
            "1. *Bin* (bin) is missing",
            "   - follows from it: *Row* (row): inset left 40 → 0",
          ],
        ],
        LAYERS
      );
    });

    // Nothing is at these addresses: the files are told by their names.
    describe("and whose icon is a file", () => {
      const NAMED = (name: string) =>
        around(
          "save",
          `<i data-ed-node="save_icon" style='${SQUARE};background:#71717a;mask-image:url("file:///icons/${name}")'></i>`
        );
      lists(
        [
          [
            "is listed at its place where a bundler put a digest in the name",
            "end",
            inRow(NAMED("plus.svg")),
            inRow(NAMED("plus-B1cD2eF3.svg?v=2"), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is missing where the address tells no name",
            "end",
            inRow(NAMED("plus.svg")),
            inRow(NAMED("image?of=plus"), TO_START),
            LOST,
          ],
          [
            "is missing where a word of the name is as long as a digest",
            "end",
            inRow(NAMED("icon.svg")),
            inRow(NAMED("icon-calendar.svg"), TO_START),
            LOST,
          ],
          [
            "is missing where the build draws one inline that it cannot be held against",
            "end",
            inRow(NAMED("plus.png")),
            inRow(PLUS, TO_START),
            LOST,
          ],
          [
            "is missing where the file has another name",
            "end",
            inRow(NAMED("plus.svg")),
            inRow(NAMED("minus.svg"), TO_START),
            LOST,
          ],
          [
            "is listed at its place where the design's address names the file it asks for",
            "end",
            inRow(NAMED("api/asset?canvas=shop&src=assets%2Ficons%2Fplus.svg")),
            inRow(NAMED("plus-B1cD2eF3.svg"), TO_START),
            NOT_IN_PLACE,
          ],
          [
            "is missing where the design's address asks for another file",
            "end",
            inRow(NAMED("api/asset?canvas=shop&src=assets%2Ficons%2Fplus.svg")),
            inRow(NAMED("minus.svg"), TO_START),
            LOST,
          ],
        ],
        LAYERS
      );
    });

    describe("and has one alike beside it", () => {
      const TWIN = around("bin", WAYS.drawing("bin_icon", "plus"));
      const PAIR = inRow(TWIN + PLUS);
      lists(
        [
          [
            "is not told of as moved where either may be the one that did",
            "end",
            PAIR,
            inRow(iconButton("save", "margin-right:auto") + TWIN),
            "1. *Bin* (bin) is missing",
          ],
          [
            "is not told of as moved where both did",
            "end",
            PAIR,
            inRow(TWIN + PLUS, TO_START),
            "1. *Bin* (bin) is missing",
            "2. *Save* (save) is missing",
          ],
          [
            "is not told of as moved where one between their places may be either",
            "between",
            inRow(TWIN + PLUS, BETWEEN),
            inRow(PLUS, IN_MIDDLE),
            "1. *Bin* (bin) is missing",
            "2. *Save* (save) is missing",
          ],
          [
            "is not told of as moved where the build has it twice elsewhere",
            "end",
            AT_END,
            inRow(PLUS + PLUS, TO_START),
            LOST,
            "2. *Row* (row): a box in it, 32×32 at 40, 0, border 1 #a1a1aa, is not in the design",
          ],
          [
            "is told of as moved where the other has another icon",
            "end",
            inRow(BIN + PLUS),
            inRow(iconButton("bin", "margin-right:auto") + PLUS),
            "1. *Row* (row): gap 8 → 184",
          ],
        ],
        LAYERS
      );
    });

    /** The button `id` around the icon of `other`. */
    const showing = (id: Id, other: Id, css = "") =>
      around(id, WAYS.drawing(`${id}_icon`, ICON_OF[other]), css);
    const shows = (name: string, id: Id, other: string) =>
      `*${name} icon* (${id}_icon): picture its own → that of ${other}`;
    const OF_BIN = "*Bin icon* (bin_icon)";
    const OF_SAVE = "*Save icon* (save_icon)";

    describe("and stands in the place of one beside it", () => {
      const THREE = inRow(BIN + NEXT + PLUS);
      const YELLOW = "background:#fef08a";
      const ROUND = "border-radius:999px";
      const plain = (id: Id) => iconButton(id, "border:0");
      const FILLED_BIN = iconButton("bin", `border:0;${YELLOW}`);
      lists(
        [
          [
            "is listed once with it, by their order in a row",
            "end",
            inRow(BIN + PLUS),
            inRow(PLUS + BIN),
            "1. *Row* (row): order Bin, Save → Save, Bin",
          ],
          [
            "is listed once with it, by their order in a column",
            "end",
            panel(TEXT + BIN + PLUS),
            panel(TEXT + PLUS + BIN),
            "1. *Panel* (panel): order Bin, Save → Save, Bin (the stretch that moved, 2 of 3 children)",
          ],
          [
            "is listed once with it, each in a wrapper that draws nothing",
            "end",
            inRow(inWrap("bin") + inWrap("save")),
            inRow(inWrap("save") + inWrap("bin")),
            "1. *Row* (row): order Bin wrap, Save wrap → Save wrap, Bin wrap",
          ],
          [
            "is listed once with two others, all three turned round",
            "end",
            THREE,
            inRow(NEXT + PLUS + BIN),
            "1. *Row* (row): order Bin, Next, Save → Next, Save, Bin",
          ],
          [
            "is listed once where the looks of its button came with it",
            "end",
            inRow(BIN + iconButton("save", YELLOW)),
            inRow(iconButton("save", YELLOW) + BIN),
            "1. *Row* (row): order Bin, Save → Save, Bin",
          ],
          [
            "is listed on each icon where the looks of the buttons stayed",
            "end",
            inRow(BIN + iconButton("save", YELLOW)),
            inRow(showing("bin", "save") + showing("save", "bin", YELLOW)),
            `1. ${shows("Bin", "bin", OF_SAVE)}`,
            `2. ${shows("Save", "save", OF_BIN)}`,
          ],
          [
            "is listed on each icon where the corners of the buttons stayed",
            "end",
            inRow(BIN + iconButton("save", ROUND)),
            inRow(showing("bin", "save") + showing("save", "bin", ROUND)),
            `1. ${shows("Bin", "bin", OF_SAVE)}`,
            `2. ${shows("Save", "save", OF_BIN)}`,
          ],
          [
            "is listed once where the corners of its button came with it",
            "end",
            inRow(BIN + iconButton("save", ROUND)),
            inRow(iconButton("save", ROUND) + BIN),
            "1. *Row* (row): order Bin, Save → Save, Bin",
          ],
          [
            "is listed once with it where it alone is filled among bare ones",
            "end",
            inRow(FILLED_BIN + plain("next") + plain("save")),
            inRow(plain("next") + FILLED_BIN + plain("save")),
            "1. *Row* (row): order Bin, Next → Next, Bin (the stretch that moved, 2 of 3 children)",
          ],
          [
            "is not told of where two that show one icon may be either",
            "end",
            inRow(showing("bin", "save") + PLUS + NEXT),
            inRow(NEXT + showing("bin", "save") + PLUS),
          ],
        ],
        LAYERS
      );
    });

    describe("and shows the icon of another", () => {
      /** An icon as another library draws it. */
      const foreign = (id: Id, path: string) =>
        around(
          id,
          `<svg data-ed-node="${id}_icon" viewBox="0 0 16 16" style="${SQUARE};color:#71717a"><path d="${path}" fill="currentColor"/></svg>`
        );
      const FOREIGN_BIN = foreign("bin", "M3 3h10v12H3z");
      const FOREIGN_PLUS = foreign("save", "M6 1h4v14H6z");
      const TWO = inRow(BIN + PLUS);
      lists(
        [
          [
            "is listed once, by whose it is",
            "end",
            TWO,
            inRow(showing("bin", "save") + PLUS),
            `1. ${shows("Bin", "bin", OF_SAVE)}`,
          ],
          [
            "is listed once beside one from another library",
            "end",
            inRow(BIN + NEXT + PLUS),
            inRow(showing("bin", "next") + NEXT + FOREIGN_PLUS),
            `1. ${shows("Bin", "bin", "*Next icon* (next_icon)")}`,
          ],
          [
            "is no difference where all are another library's",
            "end",
            TWO,
            inRow(FOREIGN_BIN + FOREIGN_PLUS),
          ],
          [
            "is no difference where all are a sprite's",
            "end",
            TWO,
            inRow(
              iconButton("bin", "", "sprite") + iconButton("save", "", "sprite")
            ),
          ],
          [
            "is no difference where all are a font's",
            "end",
            TWO,
            inRow(
              iconButton("bin", "", "sign") + iconButton("save", "", "sign")
            ),
          ],
          [
            "is not told of where the other shows one the design has not",
            "end",
            TWO,
            inRow(showing("bin", "save") + foreign("save", "M8 0l8 16H0z")),
          ],
          [
            "is not told of where its own is only turned",
            "end",
            TWO,
            inRow(
              around(
                "bin",
                WAYS.drawing("bin_icon", "bin").replace(
                  'style="',
                  'style="transform:rotate(180deg);'
                )
              ) + PLUS
            ),
          ],
          [
            "is not told of where two show the icon it has",
            "end",
            inRow(BIN + showing("next", "save") + PLUS),
            inRow(showing("bin", "save") + showing("next", "save") + PLUS),
          ],
        ],
        LAYERS
      );
    });

    // Nothing is at these addresses: the files are told by their names.
    describe("and is a photo", () => {
      const shot = (id: string, address: string) =>
        `<img data-ed-node="${id}" alt="" src="http://127.0.0.1:9/${address}" style="flex:none;display:block;width:40px;height:40px">`;
      const PHOTOS: DesignLayers = {
        crane: { name: "Crane photo", type: "image" },
        pier: { name: "Pier photo", type: "image" },
        quay: { name: "Quay photo", type: "image" },
      };
      const served = (name: string) =>
        `api/asset?canvas=shop&src=assets%2F${name}`;
      const SERVED_TWO = inRow(
        shot("pier", served("pier.png")) + shot("crane", served("crane.png"))
      );
      const TURNED =
        "1. *Row* (row): order Pier photo, Crane photo → Crane photo, Pier photo";
      const told = (id: string, address: string, alt: string) =>
        shot(id, address).replace('alt=""', `alt="${alt}"`);
      const TOLD_TWO = inRow(
        told("pier", served("pier.png"), "A pier") +
          told("crane", served("crane.png"), "A crane")
      );
      lists(
        [
          [
            "is listed once with the one whose place it took",
            "end",
            inRow(shot("pier", "pier.png") + shot("crane", "crane.png")),
            inRow(shot("crane", "crane.png") + shot("pier", "pier.png")),
            TURNED,
          ],
          [
            "is listed once with it where the editor serves the design's",
            "end",
            SERVED_TWO,
            inRow(shot("crane", "crane.png") + shot("pier", "pier.png")),
            TURNED,
          ],
          [
            "is listed once with it where an image server sizes the build's",
            "end",
            SERVED_TWO,
            inRow(
              shot("crane", "sized?url=%2Fphotos%2Fcrane.png&w=96") +
                shot("pier", "sized?url=%2Fphotos%2Fpier.png&w=96")
            ),
            TURNED,
          ],
          [
            "is listed once with it where their names have signs an address escapes",
            "end",
            inRow(
              shot("pier", served("pier%20%231.png")) +
                shot("crane", served("crane%20%232.png"))
            ),
            inRow(
              shot("crane", "crane%20%232.png") +
                shot("pier", "sized?url=%2Fphotos%2Fpier%2520%25231.png&w=96")
            ),
            TURNED,
          ],
          [
            "is no difference where one file is in both places",
            "end",
            SERVED_TWO,
            inRow(shot("pier", "pier.png") + shot("crane", "pier.png")),
          ],
          [
            "is no difference in its place, a digest in its name",
            "end",
            SERVED_TWO,
            inRow(
              shot("pier", "pier-B1cD2eF3.png") +
                shot("crane", "crane-C4dE5fG6.png")
            ),
          ],
          [
            "is no difference in its place where its address names no file",
            "end",
            SERVED_TWO,
            inRow(shot("pier", "image/8812") + shot("crane", "image/8813")),
          ],
          [
            "is no difference where several share one placeholder",
            "end",
            SERVED_TWO,
            inRow(shot("pier", "person.png") + shot("crane", "person.png")),
          ],
          [
            "is listed once with it by its alt text where its address names no file",
            "end",
            TOLD_TWO,
            inRow(
              told("crane", "image/8813", "A crane") +
                told("pier", "image/8812", "A pier")
            ),
            TURNED,
          ],
          [
            "is listed once with it by its alt text where both show a placeholder",
            "end",
            inRow(
              told("pier", served("person.png"), "A pier") +
                told("crane", served("person.png"), "A crane")
            ),
            inRow(
              told("crane", "person.png", "A crane") +
                told("pier", "person.png", "A pier")
            ),
            TURNED,
          ],
          [
            "is no difference where its alt text is in its place and its file is the other's",
            "end",
            TOLD_TWO,
            inRow(
              told("pier", "crane.png", "A pier") +
                told("crane", "pier.png", "A crane")
            ),
          ],
          [
            "is listed once with the others where a strange one came among them",
            "end",
            inRow(
              shot("pier", served("pier.png")) +
                shot("crane", served("crane.png")) +
                shot("quay", served("quay.png"))
            ),
            inRow(
              shot("quay", "quay.png") +
                shot("pier", "pier.png") +
                shot("crane", "star.png")
            ),
            "1. *Row* (row): order Pier photo, Crane photo, Quay photo → Quay photo, Pier photo, Crane photo",
          ],
          [
            "is no difference where a strange one came after the others",
            "end",
            inRow(
              shot("pier", served("face-1.png")) +
                shot("crane", served("face-2.png")) +
                shot("quay", served("face-3.png"))
            ),
            inRow(
              shot("pier", "face-2.png") +
                shot("crane", "face-3.png") +
                shot("quay", "face-4.png")
            ),
          ],
        ],
        PHOTOS
      );

      describe("in a list numbered another way", () => {
        const IDS = ["pier", "crane", "quay"] as const;
        /** A row for each photo, by the number in its name, `side` wide in the last one. */
        const list = (
          address: (name: string) => string,
          numbers: readonly number[],
          side = 40
        ) =>
          panel(
            numbers
              .map((number, at) => {
                const wide = at === numbers.length - 1 ? side : 40;
                const picture = shot(
                  IDS[at] as string,
                  address(`face-${number}.png`)
                ).replace(
                  "width:40px;height:40px",
                  `width:${wide}px;height:${wide}px`
                );
                return `<div data-ed-node="row_${at}" style="display:flex;align-items:center;gap:8px">${picture}<span data-ed-node="name_${at}" style="${FACE}">Berth ${at + 1}</span></div>`;
              })
              .join(""),
            "height:auto"
          );
        const DRAWN = list(served, [1, 2, 3]);
        const plain = (name: string) => name;
        lists(
          [
            ["is no difference", "start", DRAWN, list(plain, [2, 3, 4])],
            [
              "is listed with the one it changed places with",
              "start",
              DRAWN,
              list(plain, [2, 1, 3]),
              "1. *Pier photo* (pier): picture its own → that of *Crane photo* (crane)",
              "2. *Crane photo* (crane): picture its own → that of *Pier photo* (pier)",
            ],
            [
              "is no difference where one of the two is in a third row too",
              "start",
              DRAWN,
              list(plain, [2, 1, 1]),
            ],
            [
              "is listed with its size on its own row",
              "start",
              DRAWN,
              list(plain, [2, 3, 4], 44),
              "1. *Quay photo* (quay): size 40×40 → 44×44",
              "   - follows from it: *Panel* (panel): size 272×192 → 272×196",
              "2. *Third* (row_2): inset top 10 → 12",
            ],
            [
              "is missing with the row it is in",
              "start",
              DRAWN,
              list(plain, [2, 3]),
              '1. Text "Berth 3" is missing (*Third name* (name_2))',
              "   - follows from it: *Panel* (panel): size 272×192 → 272×128",
              "2. *Quay photo* (quay) is missing",
            ],
          ],
          {
            ...PHOTOS,
            name_2: { name: "Third name", type: "text" },
            row_2: { name: "Third", type: "row" },
          }
        );
      });

      describe("or an SVG file a component draws", () => {
        const holding = (address: string, side: number) =>
          inRow(
            around(
              "save",
              shot("", address).replace(
                "width:40px;height:40px",
                `width:${side}px;height:${side}px`
              )
            )
          );
        const DRAWN = holding(served("plus.svg"), 16);
        lists(
          [
            [
              "is no difference as large",
              "end",
              DRAWN,
              holding("plus.svg", 16),
            ],
            [
              "is listed with its size where the editor serves the design's",
              "end",
              DRAWN,
              holding("plus.svg", 22),
              "1. *Save* (save): a picture in it, 16×16 at 8, 8: size 16×16 → 22×22",
              ...["top", "right", "bottom", "left"].map(
                (side) =>
                  `   - follows from it: *Save* (save): inset ${side} 8 → 5`
              ),
            ],
          ],
          {
            save: { height: 32, name: "Save", type: "instance", width: 32 },
          }
        );
      });

      /** A card of each photo over its words. */
      const cards = (...shots: string[]) =>
        inRow(
          shots
            .map(
              (picture, at) =>
                `<div data-ed-node="card_${at}" style="flex:none;display:flex;flex-direction:column;gap:8px">${picture}<span style="${FACE}">Berth ${at + 1}</span></div>`
            )
            .join("")
        );
      /** A photo as wide as the panel, over a row that starts with a small one. */
      const heroOver = (large: string, small: string) =>
        panel(
          shot("pier", large).replace("width:40px;height:40px", LARGE) +
            row(shot("crane", small) + TEXT, TO_START),
          "height:auto"
        );
      const LARGE = "width:248px;height:120px";
      const EACH_OTHERS = [
        "1. *Pier photo* (pier): picture its own → that of *Crane photo* (crane)",
        "2. *Crane photo* (crane): picture its own → that of *Pier photo* (pier)",
      ] as const;
      lists(
        [
          [
            "is listed on each photo where two cards show each other's",
            "start",
            cards(
              shot("pier", served("pier.png")),
              shot("crane", served("crane.png"))
            ),
            cards(shot("crane", "crane.png"), shot("pier", "pier.png")),
            ...EACH_OTHERS,
          ],
          [
            "is listed on each photo where a large one and a small one traded",
            "start",
            heroOver(served("pier.png"), served("crane.png")),
            heroOver("crane.png", "pier.png"),
            ...EACH_OTHERS,
          ],
          [
            "is no difference where a small one is the large one's file",
            "start",
            heroOver(served("pier.png"), served("pier-small.png")),
            heroOver("pier.png", "pier.png"),
          ],
          [
            "is no difference where the build gives one's name to another",
            "start",
            heroOver(served("cover.png"), served("pier.png")),
            heroOver("hero.png", "cover.png"),
          ],
        ],
        PHOTOS
      );
    });
  });

  describe("is no difference", () => {
    const HUGGING =
      press("save", "align-self:flex-start") +
      press("cancel", "align-self:flex-start");
    lists([
      [
        "where the words of a button at the end are wider",
        "end",
        ONE_BUTTON,
        wider(ONE_BUTTON),
      ],
      [
        "where the words of two buttons at the end are wider",
        "end",
        TWO_BUTTONS,
        wider(TWO_BUTTONS),
      ],
      [
        "where the words of two buttons in the middle are wider",
        "center",
        panel(TEXT + row(CANCEL + SAVE, IN_MIDDLE)),
        wider(panel(TEXT + row(CANCEL + SAVE, IN_MIDDLE))),
      ],
      [
        "where the words of two buttons set apart are wider",
        "between",
        panel(TEXT + row(CANCEL + SAVE, BETWEEN)),
        wider(panel(TEXT + row(CANCEL + SAVE, BETWEEN))),
      ],
      [
        "where the words of the only button of a row that sets things apart are wider",
        "between",
        panel(TEXT + row(SAVE, BETWEEN)),
        wider(panel(TEXT + row(SAVE, BETWEEN))),
      ],
      [
        "where the words of the widest button of a column are wider",
        "start",
        panel(HUGGING, "height:auto"),
        wider(panel(HUGGING, "height:auto")),
      ],
      [
        "where the words of two buttons with space around them are wider",
        "around",
        panel(TEXT + row(CANCEL + SAVE, AROUND)),
        wider(panel(TEXT + row(CANCEL + SAVE, AROUND)), 1),
      ],
      [
        "where the words of three buttons set apart are wider",
        "between",
        panel(TEXT + row(CANCEL + LATER + SAVE, BETWEEN)),
        wider(panel(TEXT + row(CANCEL + LATER + SAVE, BETWEEN))),
      ],
      [
        "where the words of buttons on two lines are wider",
        "start",
        panel(row(CANCEL + LATER + SAVE, WRAPS), "height:auto"),
        wider(panel(row(CANCEL + LATER + SAVE, WRAPS), "height:auto")),
      ],
      [
        "where wider words at the end of a row are as wide as their element",
        "end",
        panel(row(SAVE + text(FILLED))),
        wider(panel(row(SAVE + TEXT, TO_START))),
      ],
      [
        "where wider words in the middle are as wide as their element",
        "end",
        panel(text("text-align:center") + row(SAVE)),
        wider(panel(text("align-self:center") + row(SAVE))),
      ],
      [
        "where the row is as wide as its buttons, at the panel's end",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(CANCEL + SAVE, "align-self:flex-end")),
      ],
      [
        "where each button has an element of its own",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(`<div>${CANCEL}</div><div>${SAVE}</div>`)),
      ],
      [
        "where a margin stands for the gap",
        "end",
        TWO_BUTTONS,
        panel(TEXT + row(CANCEL + press("save", "margin-left:8px"), "gap:0")),
      ],
      [
        "where the panel's padding stands for the row's, at the end",
        "end",
        panel(TEXT + row(SAVE, "padding-right:4px")),
        panel(TEXT + row(SAVE), "padding-right:15px"),
      ],
      [
        "where the row's padding stands for the panel's",
        "end",
        TWO_BUTTONS,
        panel(
          text("margin:11px 11px 0") + row(CANCEL + SAVE, "padding:0 11px"),
          "padding:0"
        ),
      ],
      [
        "where the gap stands for the row's padding",
        "end",
        panel(TEXT + row(CANCEL + SAVE, "padding-top:6px"), "gap:18px"),
        TWO_BUTTONS,
      ],
      [
        "where another line height has the words beside a button in the same place",
        "start",
        panel(row(TEXT + SAVE, TO_START)),
        panel(row(text("line-height:28px") + SAVE, TO_START)),
      ],
    ]);
    // A layer as wide as its words starts where the panel around it stretches the rest.
    const hugged = (css = "") =>
      text("text-align:center") +
      press("cancel", css).replace("Cancel<", "Cancel this booking<");
    const AT_START = panel(
      hugged("align-self:flex-start"),
      "align-items:stretch;height:auto"
    );
    const CENTRED = panel(hugged(), "align-items:center;height:auto");
    const HUGS: DesignLayers = {
      cancel: { name: "Cancel", type: "text", width: "hug" },
    };
    lists(
      [
        [
          "where the words of a button at the start of a panel that stretches the rest are wider",
          "end",
          AT_START,
          wider(AT_START),
        ],
      ],
      HUGS
    );
    lists(
      [
        [
          "where the words of a button as wide as they are, centred by its panel, are wider",
          "end",
          CENTRED,
          wider(CENTRED),
        ],
      ],
      { ...CENTRED_PANEL, ...HUGS }
    );
    const TALLER = "align-self:flex-start;height:40px";
    const SAVE_HUGS: DesignLayers = {
      save: { height: "hug", name: "Save", type: "text" },
    };
    lists(
      [
        [
          "where a button at the top of a row that stretches the rest is taller with what it holds",
          "end",
          panel(
            row(
              TEXT + press("save", "align-self:flex-start"),
              "align-items:stretch;height:60px"
            )
          ),
          panel(
            row(TEXT + press("save", TALLER), "align-items:stretch;height:60px")
          ),
        ],
      ],
      { ...SAVE_HUGS, row: { align: "end", name: "Row", type: "row" } }
    );
    lists(
      [
        [
          "where a button as high as what it holds, centred by its row, is taller with it",
          "end",
          panel(row(TEXT + SAVE, "align-items:center;height:60px")),
          panel(
            row(
              TEXT + press("save", "height:40px"),
              "align-items:center;height:60px"
            )
          ),
        ],
      ],
      SAVE_HUGS
    );
    const AT_END = panel(TEXT + press("cancel", "align-self:flex-end"));
    lists([
      [
        "where the words of a button that sets itself at the end are wider",
        "end",
        AT_END,
        wider(AT_END),
      ],
    ]);
  });
});

describe.skipIf(CHROME === undefined)("the space beside a text", () => {
  const FACE = "color:#111827;font:14px/20px sans-serif";
  const FILLS = "flex:1;min-width:0";
  const APART = "justify-content:space-between";
  const TO_END = "margin-left:auto";
  const text = (css = "", id = "hint", words = "Weekly") =>
    `<span data-ed-node="${id}" style="${FACE};${css}">${words}</span>`;
  const glyph = (css = "") => icon('data-ed-node="icon"', css);
  const input = (css = "") =>
    `<input value="Weekly" style="all:unset;display:block;${FACE};${css}">`;
  const select = (css = "") =>
    `<select style="appearance:none;margin:0;border:0;padding:0;background:none;${FACE};${css}"><option selected>Weekly</option></select>`;
  /** The field drawn as the box itself, with the icon laid over it at `right`. */
  const asBox = (field: (css?: string) => string, css = "", right = 12) =>
    `<div style="position:relative;width:240px">${field(`width:240px;padding:0 35px 0 11px;${BOX_LOOKS};${css}`)}${glyph(`position:absolute;top:10px;right:${right}px`)}</div>`;
  /** The same words a little wider, as another machine's face draws them. */
  const WIDER = "letter-spacing:0.3px";
  const LONG = "Every week on a Monday";
  const NOTE: DesignLayers = { note: { name: "Note", type: "text" } };
  const FILLING_TEXT: DesignLayers = {
    hint: { name: "Hint", type: "text", width: "fill" },
  };
  type Case = [what: string, drawn: string, built: string, ...lines: string[]];
  const lists = (cases: readonly Case[], layers?: DesignLayers) => {
    for (const [what, drawn, built, ...lines] of cases) {
      it(
        what,
        async () => {
          assert.deepStrictEqual(
            (
              await against(drawn, unnamed(built), {
                ...(drawn.includes(FILLS) && FILLING_TEXT),
                ...layers,
              })
            ).slice(1),
            lines
          );
        },
        BROWSER_TIMEOUT
      );
    }
  };

  // The words 12 px from the box's edge and the icon 12 px from the other, however wide the text.
  const FILLING = boxed(text(FILLS) + glyph());
  const SET_APART = boxed(text() + glyph(), APART);
  const BOX: DesignLayers[string] = {
    crossAlign: "center",
    height: 36,
    name: "Box",
    type: "row",
    width: 240,
  };
  const APART_LAYERS: DesignLayers = { box: { ...BOX, align: "between" } };
  const rightBuilds = (drawn: string): Case[] => [
    ["a text that fills the row", drawn, FILLING],
    ["a text as wide as its words", drawn, boxed(text() + glyph(TO_END))],
    ["a row that sets the two apart", drawn, SET_APART],
    ["a text a little wider", drawn, boxed(text(WIDER) + glyph(TO_END))],
    ["an input", drawn, boxed(input(FILLS) + glyph())],
    ["a select", drawn, boxed(select(FILLS) + glyph())],
    ["an input that is the box", drawn, asBox(input)],
    ["a select that is the box", drawn, asBox(select)],
  ];
  const TOO_FAR_IN = "1. *Box* (box): inset left 12 → 21";
  const wordsTooFarIn = (drawn: string): Case[] => [
    [
      "a text that fills the row",
      drawn,
      boxed(text(`${FILLS};padding-left:9px`) + glyph()),
      TOO_FAR_IN,
    ],
    [
      "a text as wide as its words",
      drawn,
      boxed(text("margin-left:9px") + glyph(TO_END)),
      TOO_FAR_IN,
    ],
    [
      "an input",
      drawn,
      boxed(input(`${FILLS};padding-left:9px`) + glyph()),
      TOO_FAR_IN,
    ],
    [
      "a select",
      drawn,
      boxed(select(`${FILLS};padding-left:9px`) + glyph()),
      TOO_FAR_IN,
    ],
    [
      "an input that is the box",
      drawn,
      asBox(input, "padding-left:20px"),
      TOO_FAR_IN,
    ],
    [
      "a select that is the box",
      drawn,
      asBox(select, "padding-left:20px"),
      TOO_FAR_IN,
    ],
  ];

  describe("is no difference beside an icon at the row's end, where the design's text fills the row and the build has", () => {
    lists(rightBuilds(FILLING));
  });
  describe("is no difference beside an icon at the row's end, where the design's row sets the two apart and the build has", () => {
    lists(rightBuilds(SET_APART), APART_LAYERS);
  });
  describe("is no difference beside an icon at the row's end, where the design's text is as wide as its words and the build has", () => {
    lists(rightBuilds(boxed(text() + glyph(TO_END))));
  });
  describe("is listed once with words too far in, where the design's text fills the row and the build has", () => {
    lists(wordsTooFarIn(FILLING));
  });
  describe("is listed once with words too far in, where the design's row sets the two apart and the build has", () => {
    lists(wordsTooFarIn(SET_APART), APART_LAYERS);
  });

  describe("is listed once with words too far in, and narrower by as much", () => {
    const NARROWER = "margin-left:9px;letter-spacing:-1.5px";
    lists([
      [
        "in a text as wide as its words",
        FILLING,
        boxed(text(NARROWER) + glyph(TO_END)),
        TOO_FAR_IN,
      ],
      [
        "in a text that fills the row",
        FILLING,
        boxed(text(`${FILLS};${NARROWER}`) + glyph()),
        TOO_FAR_IN,
      ],
      [
        "in an input",
        FILLING,
        boxed(
          input(`${FILLS};padding-left:9px;letter-spacing:-1.5px`) + glyph()
        ),
        TOO_FAR_IN,
      ],
      [
        "in a select",
        FILLING,
        boxed(
          select(`${FILLS};padding-left:9px;letter-spacing:-1.5px`) + glyph()
        ),
        TOO_FAR_IN,
      ],
    ]);
  });

  describe("is listed once with the icon at the row's end", () => {
    lists([
      [
        "too far from the edge",
        FILLING,
        boxed(text() + glyph("margin:0 6px 0 auto")),
        "1. *Box* (box): inset right 12 → 18",
      ],
      [
        "too near the edge",
        FILLING,
        boxed(text(FILLS) + glyph("margin-right:-6px")),
        "1. *Box* (box): inset right 12 → 6",
      ],
      [
        "too far from the edge, beside an input",
        FILLING,
        boxed(input(FILLS) + glyph("margin-right:6px")),
        "1. *Box* (box): gap 8 → 2",
      ],
      [
        "too near the edge, over a select that is the box",
        FILLING,
        asBox(select, "", 6),
        "1. *Box* (box): gap 8 → 14",
      ],
      [
        "too far from the edge, after words a little wider",
        boxed(text(FILLS, "hint", LONG) + glyph()),
        boxed(text(WIDER, "hint", LONG) + glyph("margin:0 6px 0 auto")),
        "1. *Box* (box): inset right 12 → 18",
      ],
    ]);
  });

  describe("of words in the middle", () => {
    const CENTRED = "text-align:center;text-align-last:center";
    const MIDDLED = `${FILLS};${CENTRED}`;
    const ALONE = boxed(text(MIDDLED));
    const WITH_ICON = boxed(text(MIDDLED) + glyph());
    /** Enough wider that the words' ends move and their middle does not. */
    const MUCH_WIDER = "letter-spacing:1px";
    const off = `${MIDDLED};padding-left:18px`;
    const OFF_MIDDLE = "1. *Box* (box): inset left 85 → 94";
    lists([
      [
        "is no difference in a wider text",
        WITH_ICON,
        boxed(text(`${MIDDLED};${MUCH_WIDER}`) + glyph()),
      ],
      [
        "is no difference in an input a little wider",
        WITH_ICON,
        boxed(input(`${MIDDLED};letter-spacing:0.5px`) + glyph()),
      ],
      [
        "is no difference in a wider input",
        WITH_ICON,
        boxed(input(`${MIDDLED};${MUCH_WIDER}`) + glyph()),
      ],
      [
        "is no difference in a wider select",
        WITH_ICON,
        boxed(select(`${MIDDLED};${MUCH_WIDER}`) + glyph()),
      ],
      [
        "is no difference in a wider input with nothing beside it",
        ALONE,
        boxed(input(`${MIDDLED};${MUCH_WIDER}`)),
      ],
      [
        "is listed once with an input off its middle",
        WITH_ICON,
        boxed(input(off) + glyph()),
        OFF_MIDDLE,
      ],
      [
        "is listed once with a text off its middle",
        WITH_ICON,
        boxed(text(off) + glyph()),
        OFF_MIDDLE,
      ],
    ]);

    /** A field that is its own box in the design too, with its words in its middle. */
    const OWN = `box-sizing:border-box;width:240px;height:36px;padding:7px 11px;${BOX_LOOKS};${CENTRED}`;
    const OWN_OFF = "1. *Hint* (hint): inset left 97 → 106";
    const ownOf = (tag: string, field: (css?: string) => string): Case[] => {
      const drawn = field(OWN).replace(
        `<${tag}`,
        `<${tag} data-ed-node="hint"`
      );
      const built = (css: string) => field(`${OWN};${css}`);
      return [
        [`is no difference in a wider ${tag}`, drawn, built(MUCH_WIDER)],
        [
          `is no difference in a narrower ${tag}`,
          drawn,
          built("letter-spacing:-0.8px"),
        ],
        [
          `is listed once with a ${tag} off its middle`,
          drawn,
          built("padding-left:29px"),
          OWN_OFF,
        ],
        [
          `is listed once with a wider ${tag} off its middle`,
          drawn,
          built(`padding-left:29px;${MUCH_WIDER}`),
          OWN_OFF,
        ],
      ];
    };
    describe("in a field that is its own box", () => {
      lists([...ownOf("input", input), ...ownOf("select", select)]);
    });
  });

  describe("is listed on each side", () => {
    lists([
      [
        "in a box with another padding",
        FILLING,
        boxed(text() + glyph(TO_END), "padding:0 20px"),
        "1. *Box* (box): inset left 12 → 21",
        "2. *Box* (box): inset right 12 → 21",
      ],
    ]);
  });

  describe("after a text on two lines", () => {
    const TALL = "height:60px";
    const LINES = "Weekly<br>Daily";
    lists([
      [
        "is no difference beside an icon at the row's end",
        boxed(text(FILLS, "hint", LINES) + glyph(), TALL),
        boxed(text("", "hint", LINES) + glyph(TO_END), TALL),
      ],
    ]);
  });

  const FIELDS = [
    ["a text", text],
    ["an input", input],
    ["a select", select],
  ] as const;
  const AT_ITS_END = ["at its end", "end", "justify-content:flex-end"] as const;
  const IN_ITS_MIDDLE = [
    "in its middle",
    "center",
    "justify-content:center",
  ] as const;
  it(
    "is measured from centred words, recorded as such",
    async () => {
      const record = await recordedWith(
        '<p style="width:240px;margin:0;text-align:center">Quay 4</p>'
      );
      const { words } = record.find((e) => e.tag === "p") as RecordedElement;
      assert.strictEqual(words?.side, "center");
    },
    BROWSER_TIMEOUT
  );

  describe("whose element is wider than its words", () => {
    const SET = "flex:none;width:100px";
    const AGO = (css = "") => text(css, "note", "2 days ago");
    const GAP = "gap:14px";
    const ONE_GAP = "1. *Box* (box): gap 8 → 14";
    const TWO_GAPS = "1. *Box* (box): gap 8, 8 → 14, 14";
    const rows = [
      ["at its start", "start", ""],
      AT_ITS_END,
      IN_ITS_MIDDLE,
    ] as const;
    for (const [where, align, css] of rows) {
      describe(`in a row that holds it ${where}`, () => {
        lists(
          FIELDS.flatMap(([what, field]): Case[] => [
            [
              `is no difference in ${what} a little wider before a text and an icon`,
              boxed(text(SET) + AGO() + glyph(), css),
              boxed(field(`${SET};${WIDER}`) + AGO(WIDER) + glyph(), css),
            ],
            [
              `is no difference in ${what} a little wider between a text and an icon`,
              boxed(AGO() + text(SET) + glyph(), css),
              boxed(AGO(WIDER) + field(`${SET};${WIDER}`) + glyph(), css),
            ],
            [
              `is listed once with a wrong gap after ${what}`,
              boxed(text(SET) + glyph(), css),
              boxed(field(`${SET};${WIDER}`) + glyph(), `${css};${GAP}`),
              ONE_GAP,
            ],
            [
              `is listed once with a wrong gap on both sides of ${what}`,
              boxed(AGO() + text(SET) + glyph(), css),
              boxed(AGO() + field(SET) + glyph(), `${css};${GAP}`),
              TWO_GAPS,
            ],
          ]),
          { ...NOTE, box: { ...BOX, align } }
        );
      });
    }
    describe("before another in a row that holds them at its end", () => {
      const UPDATED = (face = "") => text(face, "note", "Updated 4 May");
      const [, align, toEnd] = AT_ITS_END;
      const drawn = boxed(text("flex:none;width:90px") + UPDATED(), toEnd);
      const built = (face: string, more = "") =>
        boxed(
          text(`flex:none;width:90px;${face}`) + UPDATED(face),
          `${toEnd};${more}`
        );
      const NARROWER = "letter-spacing:-0.3px";
      lists(
        [
          ["is no difference a little wider", drawn, built(WIDER)],
          ["is no difference a little narrower", drawn, built(NARROWER)],
          [
            "is listed once a little wider, in a box padded too much",
            drawn,
            built(WIDER, "padding-right:20px"),
            "1. *Box* (box): inset right 12 → 21",
          ],
        ],
        { ...NOTE, box: { ...BOX, align } }
      );
    });
    describe("in a row as wide as what it holds", () => {
      const HUGS = "width:max-content";
      lists(
        FIELDS.map(([what, field]) => [
          `is listed once with a wrong gap after ${what}`,
          boxed(text(SET) + glyph(), HUGS),
          boxed(field(`${SET};${WIDER}`) + glyph(), `${HUGS};${GAP}`),
          ONE_GAP,
        ]),
        { box: { crossAlign: "center", name: "Box", type: "row" } }
      );
      lists(
        FIELDS.map(([what, field]) => [
          `is listed once with the icon after ${what} too far from the edge`,
          boxed(text(SET) + glyph(), HUGS),
          boxed(field(`${SET};${WIDER}`) + glyph("margin-right:6px"), HUGS),
          "1. *Box* (box): inset right 12 → 18",
        ]),
        { box: { crossAlign: "center", name: "Box", type: "row" } }
      );
    });
    describe("in a row that happens to be as wide as what it holds", () => {
      const NOTED = "flex:none";
      const drawn = boxed(
        text(SET) + AGO(NOTED) + glyph(),
        "width:max-content"
      );
      it(
        "is no difference with the text after it a little wider",
        async () => {
          const design = await recordedWith(drawn);
          const box = design.find((e) => e.id === "box") as RecordedElement;
          const built = boxed(
            text(SET) + AGO(`${NOTED};${WIDER}`) + glyph(),
            `width:${box.width}px`
          );
          const layers = { ...NOTE, box: { ...BOX, width: box.width } };
          assert.deepStrictEqual(
            (await against(drawn, unnamed(built), layers)).slice(1),
            []
          );
        },
        BROWSER_TIMEOUT
      );
    });
  });

  describe("in a slightly different face", () => {
    const FACES = [
      ["wider", ".3px"],
      ["narrower", "-.3px"],
    ].map(([what, by]) => [what, `letter-spacing:${by}`] as const);
    const ASIDE = "flex:none";
    const dated = (css = "", id = "note") => text(css, id, "Updated 4 May");
    const HUGS: DesignLayers = {
      box: { crossAlign: "center", name: "Box", type: "row", width: "hug" },
      note: { name: "Note", type: "text" },
      second: { name: "Second", type: "text" },
    };
    for (const [what, face] of FACES) {
      describe(`a little ${what}`, () => {
        lists([
          [
            "is no difference between a select as wide as its words and an icon",
            boxed(text(ASIDE) + glyph()),
            boxed(select(`${ASIDE};${face}`) + glyph()),
          ],
          [
            "is no difference between an input about as wide as its words and an icon",
            boxed(text(ASIDE) + glyph()),
            boxed(input(`${ASIDE};width:46px;${face}`) + glyph()),
          ],
        ]);
        // 90 px of words, 44 of a column and the icon reach across the box, which is wider by itself.
        const column = (css = "") => text(`flex:none;width:90px;${css}`);
        for (const width of ["fill", 240] as const) {
          lists(
            [
              [
                `is no difference in a row that is ${width} wide and only happens to be reached across`,
                boxed(dated(ASIDE) + column() + glyph()),
                boxed(dated(`${ASIDE};${face}`) + column(face) + glyph()),
              ],
            ],
            { ...HUGS, box: { ...BOX, width } }
          );
        }
        const HUG = "width:max-content";
        const centred = (css = "") =>
          text(`flex:none;width:120px;text-align:center;${css}`);
        const between = (css = "") =>
          dated(`${ASIDE};${css}`) + centred(css) + dated(css, "second");
        lists(
          [4, 14].map((gap) => [
            `is listed once with gaps of ${gap} px in a box as wide as what it holds`,
            boxed(between(), HUG),
            boxed(between(face), `${HUG};gap:${gap}px`),
            `1. *Box* (box): gap 8, 8 → ${gap}, ${gap}`,
          ]),
          HUGS
        );
        const MIDDLE = "justify-content:center";
        lists(
          [
            [
              "is listed once with a gap of 4 px in a row that centres what it holds",
              boxed(text(ASIDE) + dated(ASIDE), MIDDLE),
              boxed(
                text(`${ASIDE};${face}`) + dated(`${ASIDE};${face}`),
                `${MIDDLE};gap:4px`
              ),
              "1. *Box* (box): gap 8 → 4",
            ],
          ],
          { ...HUGS, box: { ...BOX, align: "center" } }
        );
      });
    }
  });

  describe("held where the layers say", () => {
    const UPDATED = "Updated yesterday";
    const updated = (css = "") => text(css, "hint", UPDATED);
    const updatedInput = (css = "") => input(css).replace("Weekly", UPDATED);
    const HUG = "width:max-content";
    const SET = "flex:none;width:122px";
    const IN_120 = "flex:none;width:120px;text-align:right";
    const FROM_START: DesignLayers = {
      box: { align: "start", crossAlign: "center", name: "Box", type: "row" },
    };
    const RIGHT_IN_HUG = boxed(text(IN_120), HUG);
    // Words that just fit, set at the right, reach out of their element in a wider face.
    const IN_JUST = `${FILLS};text-align:right;white-space:nowrap`;
    lists([
      [
        "is no difference in words set at the right that a wider face has no room for",
        boxed(updated(IN_JUST), "width:143px"),
        boxed(updated(`${IN_JUST};${WIDER}`), "width:143px"),
      ],
      [
        "is no difference in words set at the right that only a narrower face has room for",
        boxed(updated(IN_JUST), "width:138px"),
        boxed(updated(`${IN_JUST};letter-spacing:-0.3px`), "width:138px"),
      ],
    ]);
    // A field as wide as its words in a much narrower face has no room after them.
    const AS_WIDE = "flex:none;width:max-content";
    const narrow = "flex:none;width:39.5px;letter-spacing:-1.3px";
    for (const [what, field] of FIELDS.slice(1)) {
      lists([
        [
          `is no difference in ${what} as wide as its words in a much narrower face`,
          boxed(text(AS_WIDE) + glyph()),
          boxed(field(narrow) + glyph()),
        ],
        [
          `is listed once with a gap of 14 px after ${what} as wide as its words in a much narrower face`,
          boxed(text(AS_WIDE) + glyph()),
          boxed(field(narrow) + glyph(), "gap:14px"),
          "1. *Box* (box): gap 8 → 14",
        ],
      ]);
    }
    // Words nearer the right of a row that sets them at its start are held to that start.
    lists(
      [
        [
          "is listed once with words too far in, and narrower by as much, that stand nearer the right",
          boxed(text(AS_WIDE), "width:64px"),
          boxed(
            text(`${AS_WIDE};margin-left:3px;letter-spacing:-0.5px`),
            "width:64px"
          ),
          "1. *Box* (box): inset left 12 → 15",
        ],
      ],
      { box: { ...BOX, width: 64 } }
    );
    // A field with an edge of its own, which is a layer itself, and its unit after it.
    const edged = (field: (css?: string) => string, css: string) =>
      field(
        `box-sizing:border-box;height:28px;padding:0 11px;border:1px solid #e4e4e7;${css}`
      );
    const layered = (field: string) =>
      field.replace(OPENING, '$& data-ed-node="hint"');
    const unit = text("flex:none", "note", "kg");
    for (const [what, field] of FIELDS.slice(1)) {
      const own = field("flex:none;width:157px");
      lists(
        [
          [
            `is listed once with a gap of 14 px between ${what} without an edge in a row as wide as both and its unit`,
            boxed(layered(own) + unit, HUG),
            boxed(own + unit, `${HUG};gap:14px`),
            "1. *Box* (box): gap 8 → 14",
          ],
        ],
        {
          ...NOTE,
          box: { ...BOX, width: "hug" },
          hint: { name: "Hint", type: "text", width: 157 },
        }
      );
    }
    for (const [what, field] of FIELDS) {
      for (const [where, css, row, layer] of [
        ["that fills the row", FILLS, "", BOX],
        [
          "in a row as wide as both",
          "flex:none;width:157px",
          HUG,
          { ...BOX, width: "hug" },
        ],
        ["in a row set at its start", "flex:none;width:157px", "", BOX],
      ] as const) {
        const own = edged(field, css);
        lists(
          [
            [
              `is no difference between ${what} with an edge ${where} and its unit`,
              boxed(layered(own) + unit, row),
              boxed(own + unit, row),
            ],
            ...[4, 14].map(
              (gap): Case => [
                `is listed once with a gap of ${gap} px between ${what} with an edge ${where} and its unit`,
                boxed(layered(own) + unit, row),
                boxed(own + unit, `${row};gap:${gap}px`),
                `1. *Box* (box): gap 8 → ${gap}`,
              ]
            ),
          ],
          {
            ...NOTE,
            box: layer,
            hint: {
              name: "Hint",
              type: "text",
              width: css === FILLS ? "fill" : 157,
            },
          }
        );
      }
    }
    lists([
      [
        "is listed once with words 3 px too far in, and narrower by twice as much",
        boxed(updated("flex:none")),
        boxed(updated("flex:none;margin-left:3px;letter-spacing:-0.35px")),
        "1. *Box* (box): inset left 12 → 15",
      ],
    ]);
    lists(
      FIELDS.map(
        ([what, field]): Case => [
          `is listed once with the words of ${what} set at the right in a box padded too much at the left`,
          RIGHT_IN_HUG,
          boxed(
            field(`${IN_120};text-align-last:right`),
            `${HUG};padding-left:20px`
          ),
          "1. *Box* (box): inset left 86 → 95",
        ]
      ),
      FROM_START
    );
    // The words, 90 px of a column and the icon reach across a box whose layer states no width.
    const reaching = (face = "") =>
      text(`flex:none;${face}`, "note", "Updated 4 May") +
      text(`flex:none;width:90px;${face}`) +
      glyph();
    lists(
      ["0.3px", "-0.3px"].map(
        (by): Case => [
          `is no difference in a row only just reached across, the words spaced by ${by}`,
          boxed(reaching()),
          boxed(reaching(`letter-spacing:${by}`)),
        ]
      ),
      { ...NOTE, ...FROM_START }
    );
    const CENTRED = `${FILLS};text-align:center`;
    lists([
      [
        "is listed once with words in the middle where an input had them at its start",
        boxed(`<input data-ed-node="hint" ${input(FILLS).slice(7)}`),
        boxed(text(CENTRED)),
        "1. *Box* (box): inset left 12 → 97",
      ],
    ]);
    const AT_END = "width:360px;justify-content:flex-end";
    lists(
      [14, 18].map(
        (gap): Case => [
          `is listed once with a gap of ${gap} px after an input a little wider than its words`,
          boxed(updated(SET) + glyph(), AT_END),
          boxed(updatedInput(SET) + glyph(), `${AT_END};gap:${gap}px`),
          `1. *Box* (box): gap 8 → ${gap}`,
        ]
      ),
      {
        box: { ...BOX, align: "end", width: 360 },
        hint: { name: "Hint", type: "text", width: 122 },
      }
    );
    const NARROW = "width:170px";
    lists(
      FIELDS.map(
        ([what, field]): Case => [
          `is listed once with a gap of 4 px between an icon and ${what} a little wider than its words`,
          boxed(glyph() + updated(FILLS), NARROW),
          boxed(
            glyph() + field(FILLS).replace("Weekly", UPDATED),
            `${NARROW};gap:4px`
          ),
          "1. *Box* (box): gap 8 → 4",
        ]
      ),
      { box: { ...BOX, width: 170 }, ...FILLING_TEXT }
    );
    const SPACED = ["0.3px", "-0.3px"].map(
      (by) => [by, `letter-spacing:${by}`] as const
    );
    const AT_RIGHT = `${FILLS};text-align:right`;
    const column = (inside: string) =>
      `<div data-ed-node="box" style="display:flex;flex-direction:column;align-items:flex-start;width:240px;padding:12px">${inside}</div>`;
    const roomy = (left: number, face = "") =>
      `<input data-ed-node="hint" value="Weekly" style="all:unset;display:block;box-sizing:border-box;width:200px;padding:0 11px 0 ${left}px;${FACE};${face}">`;
    lists(
      SPACED.map(
        ([by, face]): Case => [
          `is listed once with the words 6 px too far in an input drawn as one, spaced by ${by}`,
          column(roomy(11)),
          column(roomy(17, face)),
          "1. *Box* (box): inset left 23 → 29",
        ]
      ),
      { box: { crossAlign: "start", name: "Box", type: "column" } }
    );
    lists(
      SPACED.map(
        ([by, face]): Case => [
          `is no difference in words set at the right of a row they fill, spaced by ${by}`,
          boxed(updated(AT_RIGHT)),
          boxed(updated(`${AT_RIGHT};${face}`)),
        ]
      ),
      { ...FILLING_TEXT, ...FROM_START }
    );
    const RIGHT_TO_LEFT = `${HUG};direction:rtl`;
    lists(
      SPACED.map(
        ([by, face]): Case => [
          `is no difference from right to left in a box as wide as its words, spaced by ${by}`,
          boxed(updated("flex:none"), RIGHT_TO_LEFT),
          boxed(updated(`flex:none;${face}`), RIGHT_TO_LEFT),
        ]
      ),
      FROM_START
    );
    lists(
      SPACED.map(
        ([by, face]): Case => [
          `is listed once with a gap of 14 px after words set at the right, spaced by ${by}`,
          boxed(text(IN_120) + glyph()),
          boxed(text(`${IN_120};${face}`) + glyph(), "gap:14px"),
          "1. *Box* (box): gap 8 → 14",
        ]
      ),
      FROM_START
    );
    const namedInput = (css = "") =>
      input(css).replace("<input", '<input data-ed-node="hint"');
    const agoNote = (css = "") =>
      text(`flex:none;${css}`, "note", "Updated 4 May");
    lists(
      SPACED.map(
        ([by, face]): Case => [
          `is no difference in an input after a note in a row set apart, both spaced by ${by}`,
          boxed(agoNote() + namedInput(FILLS), APART),
          boxed(agoNote(face) + namedInput(`${FILLS};${face}`), APART),
        ]
      ),
      { ...NOTE, ...FILLING_TEXT, ...APART_LAYERS }
    );
    lists(
      (
        [
          [4, "0.3px"],
          [14, "-0.3px"],
        ] as const
      ).map(
        ([gap, by]): Case => [
          `is listed once with a gap of ${gap} px between two texts, both spaced by ${by}`,
          boxed(agoNote() + text(FILLS)),
          boxed(
            agoNote(`letter-spacing:${by}`) +
              text(`${FILLS};letter-spacing:${by}`),
            `gap:${gap}px`
          ),
          `1. *Box* (box): gap 8 → ${gap}`,
        ]
      ),
      { ...NOTE, ...FILLING_TEXT, ...FROM_START }
    );
  });

  describe("that fills a row", () => {
    const CENTRED = `${FILLS};text-align:center;text-align-last:center`;
    for (const [where, align, css] of [AT_ITS_END, IN_ITS_MIDDLE]) {
      describe(`which sets what it holds ${where}`, () => {
        lists(
          FIELDS.flatMap(([what, field]): Case[] => [
            [
              `is no difference in ${what}`,
              boxed(text(FILLS) + glyph(), css),
              boxed(field(`${FILLS};${WIDER}`) + glyph(), css),
            ],
            [
              `is listed once with the words of ${what} too far in`,
              boxed(text(FILLS) + glyph(), css),
              boxed(field(`${FILLS};padding-left:9px`) + glyph(), css),
              TOO_FAR_IN,
            ],
            [
              `is listed once with ${what} centred off its middle`,
              boxed(text(CENTRED) + glyph(), css),
              boxed(field(`${CENTRED};padding-left:18px`) + glyph(), css),
              "1. *Box* (box): inset left 85 → 94",
            ],
            [
              `is no difference in ${what} after an icon`,
              boxed(glyph() + text(FILLS), css),
              boxed(glyph() + field(`${FILLS};${WIDER}`), css),
            ],
            [
              `is listed once with the icon before ${what} too far from the edge`,
              boxed(glyph() + text(FILLS), css),
              boxed(glyph("margin-left:6px") + field(`${FILLS};${WIDER}`), css),
              "1. *Box* (box): inset left 12 → 18",
            ],
            [
              `is listed once with an icon and ${what} both too far in`,
              boxed(glyph() + text(FILLS), css),
              boxed(glyph() + field(FILLS), `${css};padding-left:20px`),
              TOO_FAR_IN,
            ],
          ]),
          { box: { ...BOX, align } }
        );
      });
    }
    describe("with its words centred", () => {
      const UPDATED = (css = "") => text(css, "note", "Updated yesterday");
      lists(
        FIELDS.flatMap(([what, field]): Case[] => [
          [
            `is listed once with the icon after ${what} too far from the edge`,
            boxed(text(CENTRED) + glyph()),
            boxed(field(CENTRED) + glyph("margin-right:6px")),
            "1. *Box* (box): inset right 12 → 18",
          ],
          [
            `is listed once with the icon before ${what} too far from the edge`,
            boxed(glyph() + text(CENTRED)),
            boxed(glyph("margin-left:6px") + field(CENTRED)),
            "1. *Box* (box): inset left 12 → 18",
          ],
          [
            `is no difference in ${what} beside a longer text a little wider`,
            boxed(text(CENTRED) + UPDATED()),
            boxed(field(`${CENTRED};${WIDER}`) + UPDATED(WIDER)),
          ],
        ]),
        NOTE
      );
      const FIRST = icon('data-ed-node="first"');
      const PADDED = "padding-left:20px";
      const ONE_GAP = "1. *Box* (box): gap 8 → 14";
      lists(
        [
          [
            "is listed once in a box padded too much",
            boxed(text(CENTRED)),
            boxed(text(CENTRED), PADDED),
            TOO_FAR_IN,
          ],
          [
            "is listed once before an icon in a box padded too much",
            boxed(text(CENTRED) + glyph()),
            boxed(text(CENTRED) + glyph(), PADDED),
            TOO_FAR_IN,
          ],
          [
            "is listed once with a wrong gap before the icon, a little wider",
            boxed(text(CENTRED) + glyph()),
            boxed(text(`${CENTRED};${WIDER}`) + glyph(), "gap:14px"),
            ONE_GAP,
          ],
          [
            "is listed once with a wrong gap after it between two icons",
            boxed(FIRST + text(CENTRED) + glyph()),
            boxed(FIRST + text(CENTRED) + glyph("margin-left:6px")),
            ONE_GAP,
          ],
        ],
        { first: { name: "First", type: "image" } }
      );
      for (const [where, align, css] of [AT_ITS_END, IN_ITS_MIDDLE]) {
        describe(`in a row which sets what it holds ${where}`, () => {
          const TWO = UPDATED() + glyph();
          lists(
            [
              [
                "is listed once with a wrong gap after a text",
                boxed(text(CENTRED) + glyph(), css),
                boxed(text(`${CENTRED};${WIDER}`) + glyph(), `${css};gap:14px`),
                ONE_GAP,
              ],
              [
                "is listed once with a wrong gap after an input and another text",
                boxed(text(CENTRED) + TWO, css),
                boxed(input(CENTRED) + TWO, `${css};gap:14px`),
                ONE_GAP,
              ],
            ],
            { ...NOTE, box: { ...BOX, align } }
          );
        });
      }
    });
  });

  describe("in a box as wide as what it holds", () => {
    const hugging = (css: string, inside = text()) =>
      boxed(inside, `width:max-content;${css}`);
    const stacked = (css = "") =>
      hugging(
        `flex-direction:column;align-items:stretch;gap:2px;height:60px;${css}`,
        text() + text("", "note", "A longer note")
      );
    const RTL = "direction:rtl";
    const WIDE_LEFT = "padding-left:20px";
    const HUG = { crossAlign: "center", name: "Box", type: "row" } as const;
    const LEFT = "1. *Box* (box): inset left 12 → 21";
    lists(
      [
        [
          "is listed once at the left of words set there",
          hugging(""),
          hugging(WIDE_LEFT),
          LEFT,
        ],
        [
          "is listed once at the left of words set at the right",
          hugging(RTL),
          hugging(`${RTL};${WIDE_LEFT}`),
          LEFT,
        ],
      ],
      { box: HUG }
    );
    describe("one over the other", () => {
      lists(
        [
          [
            "is listed once at the left of texts set there",
            stacked(),
            stacked(WIDE_LEFT),
            LEFT,
          ],
          [
            "is listed once at the left of texts set at the right",
            stacked(RTL),
            stacked(`${RTL};${WIDE_LEFT}`),
            LEFT,
          ],
        ],
        { ...NOTE, box: { name: "Box", type: "column" } }
      );
    });
  });

  describe("in a component's row", () => {
    lists(
      [
        [
          "is no difference beside a text as wide as its words",
          FILLING,
          boxed(text() + glyph(TO_END)),
        ],
        [
          "is listed once with the icon too far from the edge",
          FILLING,
          boxed(text() + glyph("margin:0 6px 0 auto")),
          "1. *Box* (box): inset right 12 → 18",
        ],
      ],
      { box: { name: "Box", type: "instance" } }
    );
  });

  describe("from right to left", () => {
    const rtl = (inside: string, css = "") =>
      boxed(inside, `direction:rtl;${css}`);
    const HUGGED = rtl(text());
    const FILLED = rtl(text(FILLS));
    const fieldBox = (field: (css?: string) => string, css = "") =>
      field(`width:240px;padding:0 11px;${BOX_LOOKS};direction:rtl;${css}`);
    const OFF_RIGHT = "1. *Box* (box): inset right 12 → 21";
    const WITH_ICON = rtl(text(FILLS) + glyph());
    lists([
      ["is no difference in a text that fills the box", HUGGED, FILLED],
      ["is no difference in a text as wide as its words", FILLED, HUGGED],
      [
        "is no difference in a text a little wider",
        HUGGED,
        rtl(text(`${FILLS};${WIDER}`)),
      ],
      ["is no difference in an input", HUGGED, rtl(input(FILLS))],
      ["is no difference in a select", HUGGED, rtl(select(FILLS))],
      ["is no difference in an input that is the box", HUGGED, fieldBox(input)],
      [
        "is no difference in a select that is the box",
        HUGGED,
        fieldBox(select),
      ],
      [
        "is listed once with a text too far from the right",
        HUGGED,
        rtl(text(`${FILLS};padding-right:9px`)),
        OFF_RIGHT,
      ],
      [
        "is listed once with an input too far from the right",
        HUGGED,
        rtl(input(`${FILLS};padding-right:9px`)),
        OFF_RIGHT,
      ],
      [
        "is listed once with words a little narrower too far from the right",
        FILLED,
        rtl(text("margin-right:9px;letter-spacing:-0.5px")),
        OFF_RIGHT,
      ],
      [
        "is listed once with words too far from the right and narrower by as much",
        FILLED,
        rtl(text("margin-right:9px;letter-spacing:-1.5px")),
        OFF_RIGHT,
      ],
      [
        "is listed once with the words of an input too far from the right and narrower by as much",
        HUGGED,
        rtl(input(`${FILLS};padding-right:9px;letter-spacing:-1.5px`)),
        OFF_RIGHT,
      ],
      [
        "is listed once with the words of a select too far from the right and narrower by as much",
        HUGGED,
        rtl(select(`${FILLS};padding-right:9px;letter-spacing:-1.5px`)),
        OFF_RIGHT,
      ],
      [
        "is listed once with a select too far from the right",
        HUGGED,
        rtl(select(`${FILLS};padding-right:9px`)),
        OFF_RIGHT,
      ],
      [
        "is listed once with an input that is the box too far from the right",
        HUGGED,
        fieldBox(input, "padding-right:20px"),
        OFF_RIGHT,
      ],
      [
        "is listed once with a select that is the box too far from the right",
        HUGGED,
        fieldBox(select, "padding-right:20px"),
        OFF_RIGHT,
      ],
      [
        "is listed once with words set at the left",
        FILLED,
        boxed(text()),
        "1. *Box* (box): inset right 12 → 182",
      ],
      [
        "is no difference between an input and an icon at the row's end",
        WITH_ICON,
        rtl(input(FILLS) + glyph()),
      ],
      [
        "is listed once with an input too far from the right beside an icon",
        WITH_ICON,
        rtl(input(`${FILLS};padding-right:9px`) + glyph()),
        OFF_RIGHT,
      ],
      [
        "is listed once with the icon too far from the left",
        WITH_ICON,
        rtl(text() + glyph("margin:0 auto 0 6px")),
        "1. *Box* (box): inset left 12 → 18",
      ],
    ]);
  });

  describe("side by side with an icon", () => {
    const BESIDE = boxed(text() + glyph());
    lists([
      [
        "is no difference where it is a margin",
        BESIDE,
        boxed(text() + glyph("margin-left:8px"), "gap:0"),
      ],
      [
        "is listed where it is too wide",
        BESIDE,
        boxed(text() + glyph(), "gap:14px"),
        "1. *Box* (box): gap 8 → 14",
      ],
      [
        "is listed where it is too narrow",
        BESIDE,
        boxed(text() + glyph(), "gap:2px"),
        "1. *Box* (box): gap 8 → 2",
      ],
      [
        "is listed where the text pads it",
        BESIDE,
        boxed(text("padding-right:6px") + glyph()),
        "1. *Box* (box): gap 8 → 14",
      ],
      [
        "is listed after the icon, before an input",
        boxed(glyph() + text(FILLS)),
        boxed(glyph() + input(FILLS), "gap:14px"),
        "1. *Box* (box): gap 8 → 14",
      ],
    ]);
  });

  describe("among other things in the row", () => {
    const ICON_LAST = text(FILLS) + text("", "note", "New") + glyph();
    const TWO = boxed(text(FILLS) + text("", "note", "New"));
    const noteIn = (css: string) => text(css, "note", "New");
    lists(
      [
        [
          "is no difference before two things at the row's end",
          boxed(ICON_LAST),
          boxed(text() + noteIn(TO_END) + glyph()),
        ],
        [
          "is listed once between two things at the row's end",
          boxed(ICON_LAST),
          boxed(text() + noteIn("margin:0 6px 0 auto") + glyph()),
          "1. *Box* (box): gap 8 → 14",
        ],
        [
          "is listed once after both of two things at the row's end",
          boxed(ICON_LAST),
          boxed(text() + noteIn(TO_END) + glyph("margin-right:6px")),
          "1. *Box* (box): inset right 12 → 18",
        ],
        [
          "is no difference before a wider text and an icon at the row's end",
          boxed(ICON_LAST),
          boxed(text() + noteIn(`${TO_END};letter-spacing:4px`) + glyph()),
        ],
        [
          "is listed once after a text a little wider and an icon at the row's end",
          boxed(ICON_LAST),
          boxed(
            text() +
              noteIn(`${TO_END};letter-spacing:1px`) +
              glyph("margin-right:4px")
          ),
          "1. *Box* (box): inset right 12 → 16",
        ],
        [
          "is listed once after a wider text and an icon at the row's end",
          boxed(ICON_LAST),
          boxed(
            text() +
              noteIn(`${TO_END};letter-spacing:4px`) +
              glyph("margin-right:6px")
          ),
          "1. *Box* (box): inset right 12 → 18",
        ],
        [
          "is listed once after a wider text that starts where the design's does",
          boxed(ICON_LAST),
          boxed(
            text() +
              noteIn(`${TO_END};letter-spacing:2px`) +
              glyph("margin-right:-6px")
          ),
          "1. *Box* (box): inset right 12 → 6",
        ],
        [
          "is listed once after a narrower text and an icon at the row's end",
          boxed(ICON_LAST),
          boxed(
            text() +
              noteIn(`${TO_END};letter-spacing:-2px`) +
              glyph("margin-right:6px")
          ),
          "1. *Box* (box): inset right 12 → 18",
        ],
        [
          "is no difference between two texts set apart",
          TWO,
          boxed(text() + noteIn(TO_END)),
        ],
        [
          "is listed once with the second of two texts too far from the edge",
          TWO,
          boxed(text() + noteIn("margin:0 6px 0 auto")),
          "1. *Box* (box): inset right 12 → 18",
        ],
      ],
      NOTE
    );
  });

  describe("between two columns", () => {
    const columns = (first: string, second = "") =>
      text(`width:${first}`) + text(second, "note", "New");
    lists(
      [
        [
          "is no difference where the first one's width has the gap in it",
          boxed(columns("100px")),
          boxed(columns("108px"), "gap:0"),
        ],
        [
          "is listed once with the second too far from the first",
          boxed(columns("100px")),
          boxed(columns("100px", "margin-left:10px")),
          "1. *Box* (box): gap 8 → 18",
        ],
      ],
      NOTE
    );
  });

  describe("between two icons", () => {
    const first = (css = "") => icon('data-ed-node="first"', css);
    const DRAWN = boxed(first() + text(FILLS) + glyph());
    const WIDE = "margin-right:6px";
    const ONE_GAP = "1. *Box* (box): gap 8 → 14";
    lists(
      [
        [
          "is no difference in a text as wide as its words",
          DRAWN,
          boxed(first() + text() + glyph(TO_END)),
        ],
        [
          "is listed once before a text as wide as its words",
          DRAWN,
          boxed(first(WIDE) + text() + glyph(TO_END)),
          ONE_GAP,
        ],
        [
          "is listed once before an input",
          DRAWN,
          boxed(first(WIDE) + input(FILLS) + glyph()),
          ONE_GAP,
        ],
        [
          "is listed once at the left of the first",
          DRAWN,
          boxed(first("margin-left:9px") + text() + glyph(TO_END)),
          TOO_FAR_IN,
        ],
        [
          "is listed on both sides of a text with a width of its own",
          boxed(first() + text("width:100px") + glyph()),
          boxed(first() + text("width:100px") + glyph(), "gap:14px"),
          "1. *Box* (box): gap 8, 8 → 14, 14",
        ],
      ],
      { first: { name: "First", type: "image" } }
    );
    describe("which their row sets apart", () => {
      const SET = "flex:none;width:120px";
      const drawn = boxed(first() + text(SET) + glyph(), APART);
      lists(
        [
          [
            "is no difference in a text a little wider",
            drawn,
            boxed(first() + text(`${SET};${WIDER}`) + glyph(), APART),
          ],
          [
            "is listed once with a margin after the text",
            drawn,
            boxed(first() + text(SET) + glyph("margin-left:6px"), APART),
            "1. *Box* (box): inset left 60 → 57",
          ],
        ],
        { ...APART_LAYERS, first: { name: "First", type: "image" } }
      );
    });
  });

  describe("in a group that draws nothing", () => {
    const around = (inside: string, css = "") =>
      `<div data-ed-node="group" style="display:flex;align-items:center;gap:8px;${css}">${inside}</div>`;
    const DRAWN = boxed(around(text(FILLS) + glyph(), FILLS));
    const TABS = around(text(), "padding:0 12px");
    lists([
      [
        "is no difference where the build has the group",
        DRAWN,
        boxed(around(text() + glyph(TO_END), FILLS)),
      ],
      [
        "is no difference where the build leaves the group out",
        DRAWN,
        boxed(text() + glyph(TO_END)),
      ],
      [
        "is no difference where the build has an input and no group",
        DRAWN,
        boxed(input(FILLS) + glyph()),
      ],
      [
        "is listed once with the icon too far from the edge beside an input and no group",
        DRAWN,
        boxed(input(FILLS) + glyph("margin-right:6px")),
        "1. *Group* (group): gap 8 → 2",
      ],
      [
        "is listed beside a group with a padding of its own",
        boxed(TABS + glyph(), "gap:2px"),
        boxed(TABS + glyph()),
        "1. *Box* (box): gap 2 → 8",
      ],
    ]);
  });
});

describe.skipIf(CHROME === undefined)("an empty field's placeholder", () => {
  it(
    "is held to the opacity it is drawn with, not its colour alone",
    async () => {
      const design = await recorded(searchPage("color: #000000"), undefined);
      const faint = await recorded(
        searchPage("color: #000000; opacity: 0.5"),
        undefined
      );
      const check = checkBuild(design, faint, SEARCH_LAYERS);
      assert.deepStrictEqual(
        check.differences.map((d) => [d.what, d.design, d.build]),
        [["colour", "#000000", "#00000080"]],
        checkText(check)
      );
    },
    BROWSER_TIMEOUT
  );
});

/** The looks of a box to tick, 16 px square, as `css` changes them. */
const tick = (css: string) =>
  `box-sizing:border-box;width:16px;height:16px;border:1px solid #a1a1aa;${css}`;
/** A box to tick and its words beside it. */
const ticked = (box: string) =>
  `<label data-ed-node="inner" style="display:flex;align-items:center;gap:8px;font:14px/20px sans-serif">${box}<span data-ed-node="hint">Keep me signed in</span></label>`;

describe.skipIf(CHROME === undefined)(
  "a box to tick built as the browser's own input",
  () => {
    describe.each([
      { corners: "border-radius:4px", radius: 4, type: "checkbox" },
      { corners: "border-radius:50%", radius: 999, type: "radio" },
    ])("a $type", ({ corners, radius, type }) => {
      const drawn = ticked(
        `<div data-ed-node="search" style="${tick(corners)}"></div>`
      );
      const built = (css = "", attributes = "") =>
        unnamed(
          ticked(
            `<input type="${type}" ${attributes} style="appearance:none;margin:0;${tick(`${corners};${css}`)}">`
          )
        );

      it.each(["", "checked", 'checked value="weekly"'])(
        "is the design's with the same looks, as <input %s>",
        async (attributes) => {
          assert.deepStrictEqual(await against(drawn, built("", attributes)), [
            "No differences. 5 of 5 layers found in the build (100%).",
          ]);
        },
        BROWSER_TIMEOUT
      );

      it.each([
        ["border-color:#dc2626", "border 1 #a1a1aa → 1 #dc2626"],
        ["background:#fef3c7", "fill none → #fef3c7"],
        ["border-radius:2px", `radius ${radius} → 2`],
        ["width:20px;height:20px", "size 16×16 → 20×20"],
      ])(
        "has its looks held to the design's: %s",
        async (css, difference) => {
          assert.deepStrictEqual((await against(drawn, built(css))).slice(1), [
            `1. *Search* (search): ${difference}`,
          ]);
        },
        BROWSER_TIMEOUT
      );
    });
  }
);

/** What the check says when a page of four layers is all there. */
const SAME = ["No differences. 4 of 4 layers found in the build (100%)."];

describe.skipIf(CHROME === undefined)("a password", () => {
  const DRAWN = "Kittiwake";
  const BUILT = "tern-and-plover-41";
  /** The design's box around a password field, filled with `value`. */
  const inBox = (value: string, css = "") =>
    boxed(
      `<input ${FIELD} type="password" placeholder="Password" value="${value}" style="all:unset;flex:1;min-width:0;color:#111827;font:14px/20px sans-serif;${css}">`
    );
  /** The build's padded password field, filled with `value`. */
  const asOne = (value: string, css = "") =>
    padded(css, `type="password" value="${value}"`).replace(
      "Boat or berth",
      "Password"
    );

  it.each([
    ["a field in its box", unnamed(inBox(BUILT))],
    ["a padded field", asOne(BUILT)],
    [
      "a field masked by its style",
      asOne(BUILT, "-webkit-text-security:disc").replace("password", "text"),
    ],
  ])(
    "is recorded with neither its value nor its length, in %s",
    async (_, built) => {
      const record = await recordedWith(built);
      assert.notInclude(JSON.stringify(record), BUILT);
      assert.deepStrictEqual(
        record,
        await recordedWith(built.replace(BUILT, DRAWN))
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["a field in its box", unnamed(inBox(BUILT))],
    ["a padded field", asOne(BUILT)],
    ["a padded field, all spaces", asOne("     ")],
  ])(
    "is the design's whatever its value, in %s",
    async (_, built) => {
      assert.deepStrictEqual(await against(inBox(DRAWN), built), SAME);
    },
    BROWSER_TIMEOUT
  );

  it.each(["center", "right"])(
    "has its dots at the same place whatever its length, aligned %s",
    async (side) => {
      const aligned = `text-align:${side}`;
      assert.deepStrictEqual(
        await against(inBox(DRAWN, aligned), asOne(BUILT, aligned)),
        SAME
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["font-size:20px", 'Text "••••••••" (field): size 14 → 20'],
    ["color:#dc2626", 'Text "••••••••" (field): colour #111827 → #dc2626'],
    ["padding-left:20px", "*Box* (box): inset left 12 → 21"],
  ])(
    "has its dots held to the design's: %s",
    async (css, difference) => {
      const lines = await against(inBox(DRAWN), asOne(BUILT, css));
      assert.deepStrictEqual(lines.slice(1), [`1. ${difference}`]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is listed where one side is filled and the other empty, its value unsaid",
    async () => {
      assert.include(
        await against(inBox(DRAWN), asOne("")),
        '1. Text "••••••••" → "Password" (field)'
      );
      assert.include(
        await against(inBox(""), asOne(BUILT)),
        '1. Text "Password" → "••••••••" (field)'
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "shows its placeholder when it is empty, the same on both sides",
    async () => {
      assert.deepStrictEqual(await against(inBox(""), asOne("")), SAME);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is read as the words on screen once it is shown",
    async () => {
      const shown = asOne(BUILT).replace("password", "text");
      assert.include(
        await against(inBox(DRAWN), shown),
        `1. Text "••••••••" → "${BUILT}" (field)`
      );
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("the words of an input", () => {
  it.each([
    ["checkbox", "", ""],
    ["color", "#336699", ""],
    ["date", "2026-03-04", ""],
    ["email", "ada@example.com", "ada@example.com"],
    ["file", "", ""],
    ["image", "Moor", ""],
    ["number", "12", "12"],
    ["radio", "", ""],
    ["range", "40", ""],
    ["reset", "Clear", "Clear"],
    ["submit", "Moor", "Moor"],
    ["text", "Quay 4", "Quay 4"],
    ["time", "10:20", ""],
  ])(
    "of type %s with the value '%s' are '%s'",
    async (type, value, words) => {
      const record = await recordedWith(
        `<input type="${type}" placeholder="Berth" ${value && `value="${value}"`}>`
      );
      assert.strictEqual(record.find((e) => e.tag === "input")?.text, words);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["at the left", "", undefined],
    ["at the right from right to left", "direction:rtl", "right"],
    ["at the right where it is aligned there", "text-align:right", "right"],
    ["in the middle", "text-align:center", "center"],
    [
      "at the left at their end from right to left",
      "direction:rtl;text-align:end",
      undefined,
    ],
  ])(
    "are recorded %s",
    async (_, css, side) => {
      const record = await recordedWith(
        `<input value="Quay 4" style="box-sizing:border-box;width:240px;border:0;padding:0 11px;${css}">`
      );
      const field = record.find((e) => e.tag === "input") as RecordedElement;
      const words = field.words as NonNullable<RecordedElement["words"]>;
      assert.strictEqual(words.side, side);
      assert.strictEqual(words.x === field.x + 11, side === undefined);
      const [before, after] = [
        words.x - field.x - 11,
        field.x + 229 - words.x - words.width,
      ];
      assert.closeTo(after, side === "center" ? before : 0, 0.2);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "an indented input",
      `<input value="Quay 4" style="text-indent:10px;CSS">`,
      219,
    ],
    [
      "a select drawn by the page",
      `<select style="appearance:base-select;CSS"><option>Quay 4</option></select>`,
      229,
    ],
  ])(
    "are recorded at the right of %s from right to left",
    async (_, field, end) => {
      const record = await recordedWith(
        field.replace(
          "CSS",
          "box-sizing:border-box;width:240px;border:0;padding:0 11px;direction:rtl"
        )
      );
      const { words, x } = record.find((e) =>
        ["input", "select"].includes(e.tag)
      ) as RecordedElement;
      assert.strictEqual(words?.side, "right");
      assert.closeTo((words?.x ?? 0) + (words?.width ?? 0), x + end, 0.2);
    },
    BROWSER_TIMEOUT
  );

  describe("built as a drawn button", () => {
    const looks =
      "box-sizing:border-box;height:36px;padding:0 16px;background:#111827;border-radius:6px";
    const words = "color:#ffffff;font:500 14px/20px sans-serif";
    const drawn = `<div data-ed-node="search" style="display:flex;align-items:center;${looks}"><span data-ed-node="hint" style="${words}">Save berth</span></div>`;
    const built = (css = "") =>
      `<input type="submit" value="Save berth" style="border:0;${looks};${words};${css}">`;

    it(
      "are the button's label",
      async () => {
        assert.deepStrictEqual(await against(drawn, built()), [
          "No differences. 4 of 4 layers found in the build (100%).",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "leave its looks held to the design's",
      async () => {
        assert.deepStrictEqual(
          (await against(drawn, built("border-radius:0"))).slice(1),
          ["1. *Search* (search): radius 6 → 0"]
        );
      },
      BROWSER_TIMEOUT
    );
  });
});

/** Words in the middle of the design's box that start 12 px from its edge in the build. */
const MOVED_TO_START = /^1\. \*Box\* \(box\): inset left \d+ → 12$/;

describe.skipIf(CHROME === undefined)("a closed select", () => {
  const FACE = "color:#111827;font:14px/20px sans-serif";
  const OPTIONS =
    "<option>Daily</option><option selected>Weekly</option><option>Monthly</option>";
  const CHOSEN = `<span data-ed-node="hint" style="${FACE}">Weekly</span>`;
  const DRAWN = boxed(CHOSEN);
  /** A select with the box's looks, its arrow taken off but for what `css` says. */
  const select = (css = "", options = OPTIONS, attributes = "") =>
    `<select ${attributes} style="appearance:none;margin:0;width:240px;padding:0 11px;background:none;${BOX_LOOKS};${FACE};${css}">${options}</select>`;
  const chosen = (option: string) =>
    select("", `<option>Daily</option>${option}`);
  const recordOf = async (built: string) =>
    (await recordedWith(built)).find((e) => e.tag === "select");

  it(
    "is the box and the option chosen in it, with no difference",
    async () => {
      assert.deepStrictEqual(await against(DRAWN, select()), SAME);
    },
    BROWSER_TIMEOUT
  );

  it(
    "has another option listed with both values",
    async () => {
      const daily = select("", OPTIONS.replace(" selected", ""));
      assert.deepStrictEqual((await against(DRAWN, daily)).slice(1), [
        '1. Text "Weekly" → "Daily" (hint)',
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["border-color:#dc2626", "*Box* (box): border 1 #e4e4e7 → 1 #dc2626"],
    ["background:#fef3c7", "*Box* (box): fill none → #fef3c7"],
    ["border-radius:0", "*Box* (box): radius 6 → 0"],
    ["width:300px", "*Box* (box): size 240×36 → 300×36"],
    ["padding-left:20px", "*Box* (box): inset left 12 → 21"],
    ["color:#dc2626", 'Text "Weekly" (hint): colour #111827 → #dc2626'],
    ["font-size:16px", 'Text "Weekly" (hint): size 14 → 16'],
  ])(
    "has each look held to the design's, once: %s",
    async (css, difference) => {
      assert.deepStrictEqual((await against(DRAWN, select(css))).slice(1), [
        `1. ${difference}`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is found under an arrow laid over it, held to its place",
    async () => {
      const drawn = boxed(
        `<span data-ed-node="hint" style="flex:1;${FACE}">Weekly</span>${DRAWING}`
      );
      const built = (right: number) =>
        `<div style="position:relative;width:240px">${select("padding-right:35px")}${drawing("", `position:absolute;top:10px;right:${right}px`)}</div>`;
      assert.deepStrictEqual(await against(drawn, built(12)), [
        "No differences. 5 of 5 layers found in the build (100%).",
      ]);
      assert.deepStrictEqual((await against(drawn, built(24))).slice(1), [
        "1. *Box* (box): gap 8 → -4",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["its label", '<option label="Weekly" selected>w</option>', "Weekly"],
    [
      "its text, its label empty",
      '<option label="" selected>Weekly</option>',
      "Weekly",
    ],
    [
      "in a group",
      '<optgroup label="Often"><option selected>Weekly</option></optgroup>',
      "Weekly",
    ],
    [
      "a prompt with no value",
      '<option value="" disabled selected>Choose one</option>',
      "Choose one",
    ],
    [
      "on two lines of the page",
      "<option selected>Every\n  week</option>",
      "Every week",
    ],
  ])(
    "shows the option chosen, %s",
    async (_, option, words) => {
      assert.strictEqual((await recordOf(chosen(option)))?.text, words);
    },
    BROWSER_TIMEOUT
  );

  it(
    "shows its words in capitals where its styles do, whatever the option's say",
    async () => {
      const loud = select("text-transform:uppercase");
      const quiet = chosen(
        '<option style="text-transform:uppercase" selected>Weekly</option>'
      );
      assert.strictEqual((await recordOf(loud))?.text, "WEEKLY");
      assert.strictEqual((await recordOf(quiet))?.text, "Weekly");
    },
    BROWSER_TIMEOUT
  );

  it(
    "has a label it cuts at its edge read whole",
    async () => {
      const label = "Every second week, on the morning tide";
      const drawn = boxed(
        `<span data-ed-node="hint" style="flex:1;min-width:0;overflow:hidden;white-space:nowrap;${FACE}">${label}</span>`
      );
      const built = (words: string) =>
        chosen(`<option selected>${words}</option>`);
      assert.deepStrictEqual(await against(drawn, built(label)), SAME);
      const other = built(label.replace("morning", "evening"));
      assert.deepStrictEqual((await against(drawn, other)).slice(1), [
        `1. Text "${label}" → "${label.replace("morning", "evening")}" (hint)`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is recorded with none of its other options",
    async () => {
      const record = JSON.stringify(await recordedWith(select()));
      assert.include(record, "Weekly");
      assert.notInclude(record, "Daily");
      assert.notInclude(record, "Monthly");
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["it has none", select("", "")],
    [
      "a script takes the choice away",
      `${select()}<script>document.querySelector("select").selectedIndex = -1;</script>`,
    ],
  ])(
    "has a missing text listed where no option is chosen, as %s",
    async (_, built) => {
      assert.deepStrictEqual((await against(DRAWN, built)).slice(1), [
        '1. Text "Weekly" is missing (*Hint* (hint))',
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is the design's select with none chosen, held to its looks",
    async () => {
      const drawn = select("", "", 'data-ed-node="search"');
      assert.deepStrictEqual(await against(drawn, select("", "")), [
        "No differences. 3 of 3 layers found in the build (100%).",
      ]);
      assert.deepStrictEqual(
        (await against(drawn, select("border-color:#dc2626", ""))).slice(1),
        ["1. *Search* (search): border 1 #e4e4e7 → 1 #dc2626"]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each(["center", "right"])(
    "has its words where they are seen, set at the %s by it or by its option",
    async (side) => {
      const drawn = boxed(CHOSEN, `justify-content:${side}`);
      const align = `text-align:${side}`;
      assert.deepStrictEqual(await against(drawn, select(align)), SAME);
      assert.deepStrictEqual(
        await against(
          drawn,
          chosen(`<option style="${align}" selected>Weekly</option>`)
        ),
        SAME
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "has its words at its left where they end there, from right to left",
    async () => {
      assert.deepStrictEqual(
        await against(DRAWN, select("direction:rtl;text-align:end")),
        SAME
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["at its start", "", "padding:0 15px"],
    ["at its end", "justify-content:right", "padding:0 3px;text-align:right"],
    [
      "from right to left",
      "justify-content:right",
      "padding:0 15px;text-align:right;direction:rtl",
    ],
  ])(
    "has the space the browser keeps around its words where it draws the arrow, %s",
    async (_, box, css) => {
      const drawn = boxed(CHOSEN, `padding:0 19px;${box}`);
      const built = select(`appearance:auto;${css}`);
      assert.deepStrictEqual(await against(drawn, built), SAME);
    },
    BROWSER_TIMEOUT
  );

  it(
    "has that space listed where the design has another",
    async () => {
      assert.deepStrictEqual(
        (await against(DRAWN, select("appearance:auto"))).slice(1),
        ["1. *Box* (box): inset left 12 → 16"]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "leaves a centred input where it is, whatever its appearance",
    async () => {
      const drawn = boxed(CHOSEN, "justify-content:center");
      const built = padded(
        `appearance:base-select;text-align:center;${FACE}`,
        'value="Weekly"'
      );
      assert.deepStrictEqual(await against(drawn, built), SAME);
    },
    BROWSER_TIMEOUT
  );

  describe("the page styles whole", () => {
    const whole = (css = "") => select(`appearance:base-select;${css}`);

    it(
      "is the box and its option",
      async () => {
        assert.deepStrictEqual(
          await against(DRAWN, whole("align-items:center")),
          SAME
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its words at its top unless it says otherwise",
      async () => {
        assert.deepStrictEqual((await against(DRAWN, whole())).slice(1), [
          "1. *Box* (box): inset top 8 → 1",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its words at its start whatever its text-align",
      async () => {
        const [, moved] = await against(
          boxed(CHOSEN, "justify-content:center"),
          whole("align-items:center;text-align:center")
        );
        assert.match(moved ?? "", MOVED_TO_START);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is read by what its own button shows",
      async () => {
        const drawn = boxed(ICON + CHOSEN);
        const built = (gap: number) =>
          select(
            `appearance:base-select;align-items:center;gap:${gap}px`,
            `<button>${icon("")}<selectedcontent></selectedcontent></button>${OPTIONS}`
          );
        assert.deepStrictEqual(await against(drawn, built(8)), [
          "No differences. 5 of 5 layers found in the build (100%).",
        ]);
        assert.deepStrictEqual((await against(drawn, built(20))).slice(1), [
          "1. *Box* (box): gap 8 → 20",
        ]);
      },
      BROWSER_TIMEOUT
    );
  });

  it.each(['size="3"', "multiple"])(
    "is not one that shows its rows, each read by itself: %s",
    async (attributes) => {
      const record = await recordedWith(
        select("height:80px", OPTIONS, attributes)
      );
      const list = record.find((e) => e.tag === "select");
      assert.strictEqual(list?.text, "");
      assert.isUndefined(list?.words);
      assert.deepStrictEqual(
        record.filter((e) => e.tag === "option").map((e) => e.text),
        ["Daily", "Weekly", "Monthly"]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "has its text missing in a record an earlier version made, which has no words of it",
    async () => {
      const built = (await recordedWith(select())).map((e) => {
        const { words: _, ...kept } = e;
        return e.tag === "select"
          ? { ...kept, picture: true as const, text: "" }
          : e;
      });
      assert.deepStrictEqual(
        reported(await recordedWith(DRAWN), built).slice(1),
        ['1. Text "Weekly" is missing (*Hint* (hint))']
      );
    },
    BROWSER_TIMEOUT
  );
});

/** An element as the browser records it, with the looks every element here shares. */
const element = (
  shown: Pick<
    RecordedElement,
    "height" | "parent" | "tag" | "width" | "x" | "y"
  > &
    Partial<RecordedElement>
): RecordedElement => ({
  color: "#000000",
  depth: shown.parent + 1,
  flow: "block",
  fontFamily: "inter",
  fontSize: 16,
  fontWeight: 400,
  radius: 0,
  text: "",
  ...shown,
});

/** A page holding a heading, a status line under it and, where given, a picture under both. */
const statusPage = (
  ids: boolean,
  shown: {
    readonly headingHeight: number;
    readonly hero?: { readonly height: number; readonly width: number };
    readonly status: string;
    readonly statusAt: number;
    readonly statusWidth: number;
  }
) => {
  const id = (name: string) => (ids ? { id: name } : {});
  return [
    element({
      ...id("root"),
      flow: "column",
      height: 900,
      parent: -1,
      tag: "div",
      width: 1440,
      x: 0,
      y: 0,
    }),
    element({
      ...id("heading"),
      fontSize: 24,
      height: shown.headingHeight,
      parent: 0,
      tag: "h1",
      text: "Orders",
      width: 200,
      x: 16,
      y: 16,
    }),
    element({
      ...id("status"),
      height: 24,
      parent: 0,
      tag: "p",
      text: shown.status,
      width: shown.statusWidth,
      x: shown.statusAt,
      y: 16 + shown.headingHeight + 12,
    }),
    ...(shown.hero
      ? [
          element({
            ...id("hero"),
            alt: "",
            fill: "#eeeeee",
            parent: 0,
            tag: "div",
            x: 16,
            y: 120,
            ...shown.hero,
          }),
        ]
      : []),
  ];
};
const STATUS_LAYERS: DesignLayers = {
  heading: { name: "Heading", type: "text" },
  hero: { name: "Hero", type: "frame" },
  root: { name: "Page", type: "page" },
  status: { name: "Status", type: "text" },
};
const STATUS = {
  headingHeight: 36,
  status: "Status",
  statusAt: 16,
  statusWidth: 60,
};

/**
 * A note over a row holding a dot and its label, the note `noteHeight` tall; in a build, its label
 * set in a span of its own inside the label's element.
 */
const keyPage = (ids: boolean, noteHeight: number) => {
  const id = (name: string) => (ids ? { id: name } : {});
  const rowAt = 16 + noteHeight + 4;
  return [
    element({
      ...id("root"),
      flow: "column",
      height: 900,
      parent: -1,
      tag: "div",
      width: 1440,
      x: 0,
      y: 0,
    }),
    element({
      ...id("note"),
      height: noteHeight,
      parent: 0,
      tag: "p",
      text: "Keep findings, renamed: yours, in every project.",
      width: 300,
      x: 16,
      y: 16,
    }),
    element({
      ...id("key"),
      flow: "row",
      height: 16,
      parent: 0,
      tag: ids ? "div" : "section",
      width: 300,
      x: 16,
      y: rowAt,
    }),
    element({
      ...id("dot"),
      fill: "#71717a",
      height: 8,
      parent: 2,
      radius: 999,
      tag: "div",
      width: 8,
      x: 16,
      y: rowAt + 4,
    }),
    ...(ids
      ? [
          element({
            height: 16,
            id: "label",
            parent: 2,
            tag: "p",
            text: "Kept",
            width: 28,
            x: 30,
            y: rowAt,
          }),
        ]
      : [
          element({
            height: 16,
            parent: 2,
            tag: "span",
            width: 28,
            x: 30,
            y: rowAt,
          }),
          element({
            height: 16,
            parent: 4,
            tag: "span",
            text: "Kept",
            width: 28,
            x: 30,
            y: rowAt,
          }),
        ]),
  ];
};
const KEY_LAYERS: DesignLayers = {
  dot: { name: "Dot", type: "frame" },
  key: { name: "Key", type: "row" },
  label: { name: "Label", type: "text" },
  note: { name: "Note", type: "text" },
  root: { name: "Page", type: "page" },
};

const LINE = "1 #e4e4e7";
const BOATS = [
  "Skylark",
  "Petrel II",
  "Marigold",
  "Tern",
  "Kittiwake",
  "Osprey",
  "Halcyon",
  "Curlew",
  "Sandpiper",
  "Avocet",
  "Dunlin",
  "Plover",
];

/**
 * A list of boats, one row for each in the order given: a line over every row but the first, or
 * the border `borderAt` gives a place. A row's id is its boat's, wherever it stands.
 */
const boatsPage = (
  ids: boolean,
  boats: readonly string[],
  borderAt: (place: number) => string | undefined = (place) =>
    place === 0 ? undefined : LINE
) => {
  const id = (name: string) => (ids ? { id: name } : {});
  const box = { height: 900, width: 390, x: 0 };
  return [
    element({ ...id("root"), ...box, parent: -1, tag: "div", y: 0 }),
    element({ ...id("list"), ...box, parent: 0, tag: "ul", y: 0 }),
    ...boats.flatMap((boat, place) => {
      const border = borderAt(place);
      return [
        element({
          ...id(`row-${boat}`),
          ...(border !== undefined && { border }),
          flow: "row",
          height: 48,
          parent: 1,
          tag: "li",
          width: 390,
          x: 0,
          y: place * 48,
        }),
        element({
          ...id(`name-${boat}`),
          height: 24,
          parent: 2 + place * 2,
          tag: "span",
          text: boat,
          width: 100,
          x: 16,
          y: place * 48 + 12,
        }),
      ];
    }),
  ];
};
const BOATS_LAYERS: DesignLayers = {
  list: { name: "Boats", type: "column" },
  root: { name: "Page", type: "page" },
  ...Object.fromEntries(
    BOATS.flatMap((boat) => [
      [`row-${boat}`, { name: boat, type: "row" }],
      [`name-${boat}`, { name: "Name", type: "text" }],
    ])
  ),
};
/** Each border difference of a check, on its own or under another: its row and the two borders. */
const bordersOf = (differences: readonly Difference[]) =>
  differences
    .filter((d) => d.what === "border")
    .map((d) => `${d.layer?.name}: ${d.design} → ${d.build}`);

describe.skipIf(CHROME === undefined)("a tag built as one element", () => {
  const TEXT = "font:14px/20px sans-serif";
  const LOOK =
    "padding:4px 10px;border:1px solid #a1a1aa;border-radius:6px;background:#f4f4f5";
  type Tag = (word: string, css?: string) => string;
  const idOf = (word: string) => word.split(" ")[0]?.toLowerCase();
  /** A tag as the design draws it: a box with its text in it. */
  const asDrawn: Tag = (word, css = "") =>
    `<div data-ed-node="tag_${idOf(word)}" style="display:flex;${LOOK};${css}"><span data-ed-node="${idOf(word)}" style="display:block;${TEXT}">${word}</span></div>`;
  const alone: Tag = (word, css = "") =>
    `<span style="display:block;${TEXT};${LOOK};${css}">${word}</span>`;
  /** Each way a build has of writing a tag: all are told of alike. */
  const WAYS: Record<string, Tag> = {
    "a box around its text": asDrawn,
    "a button": (word, css = "") =>
      `<button style="display:block;margin:0;color:inherit;${TEXT};${LOOK};${css}">${word}</button>`,
    "one element": alone,
    "one element in a wrapper": (word, css) => `<div>${alone(word, css)}</div>`,
  };
  const WEATHER = ["Rain", "Wind", "Tide", "Fog"];
  /** The tags, each `css` of its own or of all, in what `holder` lays out. */
  const tagsOf = (
    tag: Tag,
    css: string | Record<string, string> = "",
    words: readonly string[] = WEATHER
  ) =>
    words
      .map((word) => tag(word, typeof css === "string" ? css : css[word]))
      .join("");
  const ROW = "display:flex;align-items:flex-start;gap:8px";
  const page = (inside: string, holder = ROW) =>
    `<div data-ed-node="root" style="box-sizing:border-box;width:600px;height:400px;padding:24px"><div data-ed-node="band" style="height:20px;margin-bottom:16px;background:#1d4ed8"></div><div data-ed-node="tags" style="${holder}">${inside}</div></div>`;
  const LAYERS: DesignLayers = {
    band: { name: "Band", type: "rectangle" },
    card: { name: "Card", type: "row" },
    root: { name: "Page", type: "page" },
    tags: { name: "Tags", type: "row" },
    ...Object.fromEntries(
      WEATHER.flatMap((word) => [
        [idOf(word), { name: word, type: "text" as const }],
        [`tag_${idOf(word)}`, { name: `Tag ${word}`, type: "row" as const }],
      ])
    ),
  };
  /** What the check says of `built` in each way of writing a tag, held to `drawn`. */
  const saidOf = async (drawn: string, built: (tag: Tag) => string) => {
    const design = await recordedWith(drawn);
    return Object.fromEntries(
      await Promise.all(
        Object.entries(WAYS).map(async ([way, tag]) => {
          const build = await recordedWith(unnamed(built(tag)));
          return [way, reported(design, build, LAYERS).slice(1)] as const;
        })
      )
    );
  };
  /** `lines` for every way of writing a tag. */
  const inEveryWay = (lines: string[]) =>
    Object.fromEntries(Object.keys(WAYS).map((way) => [way, lines]));
  type Case = [
    what: string,
    built: (tag: Tag) => string,
    lines: string[],
    holder?: string,
  ];
  const lists = (cases: readonly Case[]) => {
    it.each(cases)(
      "%s",
      async (_, built, lines, holder) => {
        const drawn = page(tagsOf(asDrawn), holder);
        assert.deepStrictEqual(
          await saidOf(drawn, (tag) => page(built(tag), holder)),
          inEveryWay(lines)
        );
      },
      BROWSER_TIMEOUT
    );
  };
  const numbered = (lines: readonly string[]) =>
    lines.map((line, at) => `${at + 1}. ${line}`);
  /** The change of each side of each tag. */
  const sidesOf = (words: readonly string[], ...sides: string[]) =>
    words.flatMap((word) =>
      sides.map((side) => `*Tag ${word}* (tag_${idOf(word)}): inset ${side}`)
    );
  /** The lines of each side of each tag, numbered in their order. */
  const insets = (words: readonly string[], ...sides: string[]) =>
    numbered(sidesOf(words, ...sides));

  describe("has no differences where it is built right", () => {
    lists([
      ["in a row", (tag) => tagsOf(tag), []],
      ["in a column", (tag) => tagsOf(tag), [], `${ROW};flex-direction:column`],
    ]);
  });

  describe("has its padding listed on it, once", () => {
    lists([
      [
        "one with more beside its word",
        (tag) => tagsOf(tag, { Tide: "padding:4px 24px" }),
        insets(["Tide"], "left 11 → 25"),
      ],
      [
        "one with less beside its word",
        (tag) => tagsOf(tag, { Tide: "padding:4px 4px" }),
        insets(["Tide"], "left 11 → 5"),
      ],
      [
        "all with more beside their words",
        (tag) => tagsOf(tag, "padding:4px 16px"),
        insets(WEATHER, "left 11 → 17"),
      ],
      [
        "all with more over and under their words",
        (tag) => tagsOf(tag, "padding:8px 10px"),
        insets(WEATHER, "top 5 → 9", "bottom 5 → 9"),
      ],
      [
        "all with none",
        (tag) => tagsOf(tag, "padding:0"),
        insets(WEATHER, "top 5 → 1", "bottom 5 → 1", "left 11 → 1"),
      ],
      [
        "all with more in a grid",
        (tag) => tagsOf(tag, "padding:8px 10px"),
        [
          "1. *Tag Rain* (tag_rain): inset top 5 → 9",
          "   - follows from it: *Tags* (tags): inset bottom 30 → 22",
          ...insets(WEATHER, "top 5 → 9", "bottom 5 → 9").slice(1),
        ],
        "display:grid;grid-template-columns:repeat(2,200px);grid-auto-rows:60px;align-items:start;justify-items:start",
      ],
    ]);
  });

  describe("has its word listed on it, once", () => {
    lists([
      [
        "a longer one",
        (tag) => tagsOf(tag, "", ["Rain", "Wind", "Tide and gusts", "Fog"]),
        ['1. Text "Tide" → "Tide and gusts" (tide)'],
      ],
      [
        "a shorter one",
        (tag) => tagsOf(tag, "", ["Rain", "Wind", "Ti", "Fog"]),
        ['1. Text "Tide" → "Ti" (tide)'],
      ],
    ]);
  });

  describe("has what it lost listed on it, once", () => {
    lists([
      [
        "its border",
        (tag) => tagsOf(tag, { Tide: "border-color:transparent" }),
        ["1. *Tag Tide* (tag_tide): border 1 #a1a1aa → none"],
      ],
      [
        "its corners",
        (tag) => tagsOf(tag, { Tide: "border-radius:0" }),
        ["1. *Tag Tide* (tag_tide): radius 6 → 0"],
      ],
      [
        "its fill, with more padding",
        (tag) =>
          tagsOf(tag, { Tide: "background:transparent;padding:4px 24px" }),
        [
          "1. *Tag Tide* (tag_tide): fill #f4f4f5 → none",
          "2. *Tag Tide* (tag_tide): inset left 11 → 25",
        ],
      ],
    ]);
  });

  it(
    "has its padding listed on it where a wrapper has its border",
    async () => {
      const inBorder: Tag = (word) =>
        `<div style="border:1px solid #a1a1aa;border-radius:6px"><span style="display:block;${TEXT};padding:4px 24px">${word}</span></div>`;
      const drawn = page(tagsOf(asDrawn, "background:none"));
      const report = await against(
        drawn,
        unnamed(page(tagsOf(inBorder))),
        LAYERS
      );
      assert.deepStrictEqual(report.slice(1), insets(WEATHER, "left 11 → 25"));
    },
    BROWSER_TIMEOUT
  );

  /** A tag as a wrapper with `css` around its word with `own` looks. */
  const wrapping =
    (css: string, own: string): Tag =>
    (word) =>
      `<div style="${css}"><span style="display:block;${TEXT};${own}">${word}</span></div>`;
  const MARK = "background:#fde68a;border-radius:6px";
  const EDGE = "border:1px solid #a1a1aa;border-radius:6px";
  /** Each change of all the tags at once. */
  const everyTag = (...changes: string[]) =>
    changes.map(
      (change) =>
        `*Tag Rain* (tag_rain) and 3 more like it (tag_wind, tag_tide, tag_fog): ${change}`
    );
  const MARKED_WORDS =
    "*Rain* (rain) and 3 more like it (wind, tide, fog): fill none → #fde68a";
  const UNFILLED = "background:none";
  const FILLED = "border:0;padding:5px 11px";
  it.each<
    [what: string, tag: Tag, lines: string[], drawn?: string, holder?: string]
  >([
    [
      "the wrapper, whose word has corners that show nothing",
      wrapping("padding:5px 11px", "border-radius:6px"),
      everyTag("border 1 #a1a1aa → none", "radius 6 → 0"),
    ],
    [
      "the wrapper, whose word is marked",
      wrapping("padding:5px 11px", MARK),
      [MARKED_WORDS, ...everyTag("border 1 #a1a1aa → none", "radius 6 → 0")],
    ],
    [
      "the wrapper of filled tags, whose word has corners that show nothing",
      wrapping("padding:5px 11px", "border-radius:6px"),
      everyTag("fill #f4f4f5 → none", "radius 6 → 0"),
      FILLED,
    ],
    [
      "the wrapper of filled tags with a border, whose word is marked",
      wrapping("padding:5px 11px", MARK),
      [
        MARKED_WORDS,
        ...everyTag(
          "fill #f4f4f5 → none",
          "border 1 #a1a1aa → none",
          "radius 6 → 0"
        ),
      ],
      "",
    ],
    [
      "the wrapper of square filled tags, whose word is marked",
      wrapping("padding:5px 11px", "background:#fde68a"),
      [MARKED_WORDS, ...everyTag("fill #f4f4f5 → none")],
      `${FILLED};border-radius:0`,
    ],
    [
      "the wrapper with more padding, whose word has its fill too",
      wrapping(
        `${EDGE};background:#f4f4f5;padding:4px 24px`,
        "background:#f4f4f5"
      ),
      sidesOf(WEATHER, "left 11 → 25"),
      "",
    ],
    [
      "the wrapper with more padding, whose word is marked",
      wrapping(`${EDGE};padding:4px 24px`, MARK),
      [MARKED_WORDS, ...sidesOf(WEATHER, "left 11 → 25")],
    ],
    [
      "the word, whose wrapper holds the gap",
      wrapping(
        "padding-right:8px",
        `${EDGE};border-color:#dc2626;padding:4px 24px`
      ),
      [
        ...everyTag("border 1 #a1a1aa → 1 #dc2626"),
        ...sidesOf(WEATHER, "left 11 → 25"),
      ],
      UNFILLED,
      "display:flex;align-items:flex-start",
    ],
  ])(
    "is %s",
    async (_, tag, lines, look = UNFILLED, holder = ROW) => {
      const report = await against(
        page(tagsOf(asDrawn, look)),
        unnamed(page(tagsOf(tag), holder)),
        LAYERS
      );
      assert.deepStrictEqual(report.slice(1), numbered(lines));
    },
    BROWSER_TIMEOUT
  );

  /** A card with the look of a tag around what it holds. */
  const inCard = (tag: string) =>
    page(
      `<div data-ed-node="card" style="display:flex;${LOOK};padding:20px">${tag}</div>`
    );

  it.each([
    ["has no differences", "", []],
    [
      "has its padding listed on it",
      "padding:4px 24px",
      insets(["Tide"], "left 11 → 25"),
    ],
  ])(
    "%s where it is alone in a card with the look of a tag",
    async (_, css, lines) => {
      assert.deepStrictEqual(
        await saidOf(inCard(asDrawn("Tide")), (tag) =>
          inCard(tag("Tide", css))
        ),
        inEveryWay(lines)
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "has no part in the lost border of a component's box around it",
    async () => {
      // The component's own box is the one layer: the tag in it has no name.
      const BORDER = "display:flex;border:1px solid #a1a1aa;padding:20px";
      const built = page(
        `<div style="${BORDER};border-color:transparent">${alone("Tide", "background:none")}</div>`
      );
      const drawn = page(
        `<div data-ed-node="card" style="${BORDER}">${unnamed(asDrawn("Tide", "background:none"))}</div>`
      );
      const report = await against(drawn, unnamed(built), {
        ...LAYERS,
        card: { name: "Card", type: "instance" },
      });
      assert.include(
        report.join("\n"),
        "*Card* (card): border 1 #a1a1aa → none"
      );
    },
    BROWSER_TIMEOUT
  );

  /** A link that draws nothing, its padding on its wrapper and its corners on itself. */
  const quietLink = (word: string) =>
    `<div style="padding:4px 10px"><a style="display:block;border-radius:6px;${TEXT}">${word}</a></div>`;
  const quietTag = (word: string) =>
    `<div data-ed-node="tag_${idOf(word)}" style="display:flex;padding:4px 10px;border-radius:6px"><span data-ed-node="${idOf(word)}" style="display:block;${TEXT}">${word}</span></div>`;
  it.each([
    [
      "in a menu",
      WEATHER.map(quietTag).join(""),
      WEATHER.map(quietLink).join(""),
      "display:flex;flex-direction:column;gap:8px;width:240px",
    ],
    [
      "beside a button",
      quietTag("Rain") + asDrawn("Wind"),
      quietLink("Rain") + alone("Wind"),
      ROW,
    ],
  ])(
    "is not the word of a link that draws nothing, %s",
    async (_, drawn, built, holder) => {
      const report = await against(
        page(drawn, holder),
        unnamed(page(built, holder)),
        LAYERS
      );
      assert.deepStrictEqual(report.slice(1), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not taken for the card around it that the build has lost",
    async () => {
      const built = page(alone("Tide", "padding:4px 24px"));
      const report = await against(
        inCard(asDrawn("Tide")),
        unnamed(built),
        LAYERS
      );
      assert.deepStrictEqual(report.slice(1), [
        "1. *Card* (card): fill #f4f4f5 → none",
        "2. *Card* (card): border 1 #a1a1aa → none",
        "3. *Card* (card): radius 6 → 0",
        "4. *Tag Tide* (tag_tide): inset left 11 → 25",
        "   - follows from it: *Card* (card): inset top 21 → 0",
        "   - follows from it: *Card* (card): inset bottom 21 → 0",
        "   - follows from it: *Card* (card): inset left 21 → 0",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not the element that holds the word beside it too",
    async () => {
      const beside = `<span data-ed-node="rain" style="display:block;${TEXT}">Rain</span>`;
      const drawn = page(asDrawn("Tide") + beside, `${ROW};align-items:center`);
      const built = page("").replace(
        "</div></div>",
        `</div><div style="display:flex;gap:8px;${TEXT};${LOOK}">Tide<span>Rain</span></div></div>`
      );
      const report = await against(drawn, unnamed(built), LAYERS);
      assert.include(
        report.join("\n"),
        "*Tag Tide* (tag_tide): border 1 #a1a1aa → none"
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["with its look", LOOK],
    ["with its border", `${EDGE};background:#e0f2fe`],
  ])(
    "is told of alike where the card %s holds the bare word, in an element or not",
    async (_, look) => {
      const holding = (inside: string, css: string) =>
        page(
          `<div data-ed-node="card" style="display:flex;width:max-content;${css};padding:20px">${inside}</div>`,
          ""
        );
      const design = await recordedWith(holding(asDrawn("Tide"), look));
      const word = `<span style="${TEXT}">Tide</span>`;
      const [inElement, itself] = await Promise.all(
        [holding(word, look), holding("Tide", `${TEXT};${look}`)].map(
          async (built) =>
            reported(design, await recordedWith(unnamed(built)), LAYERS).slice(
              1
            )
        )
      );
      assert.deepStrictEqual(itself, inElement);
      assert.include(itself?.join("\n"), "*Tag Tide* (tag_tide): inset left");
      assert.notInclude(itself?.join("\n"), "*Card* (card): border");
    },
    BROWSER_TIMEOUT
  );

  it(
    "is the box of its size where its fill is on its word",
    async () => {
      const built = wrapping(
        `${LOOK};background:none;border-color:#dc2626`,
        "background:#f4f4f5"
      );
      const report = await against(
        page(tagsOf(asDrawn)),
        unnamed(
          page(
            alone("Rain") + built("Wind") + tagsOf(alone, "", ["Tide", "Fog"])
          )
        ),
        LAYERS
      );
      assert.deepStrictEqual(report.slice(1), [
        "1. *Wind* (wind): fill none → #f4f4f5",
        "2. *Tag Wind* (tag_wind): fill #f4f4f5 → none",
        "3. *Tag Wind* (tag_wind): border 1 #a1a1aa → 1 #dc2626",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "has no icon told missing that the build puts beside it",
    async () => {
      const look = `display:flex;align-items:center;gap:6px;${LOOK}`;
      const drawn = page(
        `<div data-ed-node="tag_tide" style="${look}">${icon('data-ed-node="icon"')}<span data-ed-node="tide" style="display:block;${TEXT}">Tide</span></div>`
      );
      const built = page(
        `<div style="display:flex;align-items:center;gap:6px">${icon("")}${alone("Tide")}</div>`
      );
      const report = await against(drawn, unnamed(built), {
        ...LAYERS,
        icon: { name: "Icon", type: "icon" },
      });
      assert.deepStrictEqual(
        report.filter((line) => line.includes("*Icon*")),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["with no look of its own", ""],
    ["with a fill of its own", "background:#fde68a;border-radius:3px"],
  ])(
    "is told as lost where the build has its text alone, %s",
    async (_, css) => {
      const text = (word: string, id = "") =>
        `<span ${id} style="display:block;${TEXT};${css}">${word}</span>`;
      const boxes = WEATHER.map(
        (word) =>
          `<div data-ed-node="tag_${idOf(word)}" style="display:flex;${LOOK};background:none">${text(word, `data-ed-node="${idOf(word)}"`)}</div>`
      ).join("");
      const built = WEATHER.map((word) => text(word)).join("");
      const report = await against(page(boxes), unnamed(page(built)), LAYERS);
      const said = report.join("\n");
      assert.include(
        said,
        "*Tag Wind* (tag_wind) and 2 more like it (tag_tide, tag_fog): border 1 #a1a1aa → none"
      );
      // The text is not taken for it: its looks are no change of the tag's.
      assert.notInclude(said, "fill none → #fde68a");
    },
    BROWSER_TIMEOUT
  );

  describe("with an icon, its word in no element of its own", () => {
    /** The icon of each button. */
    const PATHS: Record<string, string> = {
      Fog: "M1 4h14M1 8h14M1 12h14",
      Rain: "M2 2h12v12H2z",
      Tide: "M8 2l6 12H2z",
      Wind: "M8 1v14M1 8h14",
    };
    const CROSS = "M2 2l12 12M14 2l-12 12";
    const glyph = (d = CROSS, attrs = "") =>
      `<svg ${attrs} viewBox="0 0 16 16" fill="none" stroke="#18181b" stroke-width="2" style="display:block;flex:none;width:16px;height:16px"><path d="${d}"/></svg>`;
    const ALIGNED = "display:flex;align-items:center;gap:6px";
    /** A button as the design draws it: a box with its icon and its text in it. */
    const drawnButton = (word: string, css = "", end = "") =>
      `<div data-ed-node="tag_${idOf(word)}" style="${ALIGNED};${LOOK};${css}">${glyph(PATHS[word], `data-ed-node="icon_${idOf(word)}"`)}<span data-ed-node="${idOf(word)}" style="display:block;${TEXT}">${word}</span>${end}</div>`;
    const ICONS: DesignLayers = {
      ...LAYERS,
      end: { name: "End icon", type: "icon" },
      ...Object.fromEntries(
        WEATHER.map((word) => [
          `icon_${idOf(word)}`,
          { name: `${word} icon`, type: "icon" as const },
        ])
      ),
    };
    /** What a build writes in a button: its word, and its icons before and after it. */
    interface Written {
      css?: string;
      end?: string;
      start?: string;
      word?: string;
    }
    type Button = (word: string, written?: Written) => string;
    const written =
      (own: (word: string) => string): Button =>
      (
        word,
        { css = "", end = "", start = glyph(PATHS[word]), word: said } = {}
      ) =>
        `<button style="${ALIGNED};margin:0;color:inherit;text-align:left;${TEXT};${LOOK};${css}">${start}${own(said ?? word)}${end}</button>`;
    /** Each way a build has of writing the word: all are told of alike. */
    const BUTTONS: Record<string, Button> = {
      "in an element": written((word) => `<span>${word}</span>`),
      "in none": written((word) => word),
    };
    /** The buttons, the words `these` names written as they say and the others right. */
    const buttons = (write: Button, these: Record<string, Written> = {}) =>
      WEATHER.map((word) => write(word, these[word])).join("");
    const all = (one: Written) =>
      Object.fromEntries(WEATHER.map((word) => [word, one]));
    const GRID =
      "display:grid;grid-template-columns:repeat(2,200px);grid-auto-rows:60px;align-items:start;justify-items:start";
    const DRAWN = WEATHER.map((word) => drawnButton(word)).join("");
    /** What the check says of `built` with the word in an element and in none. */
    const saidOfBoth = async (
      drawn: string,
      built: (write: Button) => string,
      holder = ROW
    ) => {
      const design = await recordedWith(page(drawn, holder));
      return Object.fromEntries(
        await Promise.all(
          Object.entries(BUTTONS).map(async ([way, write]) => {
            const build = await recordedWith(
              unnamed(page(built(write), holder))
            );
            return [way, reported(design, build, ICONS).slice(1)] as const;
          })
        )
      );
    };
    const inBoth = (lines: string[]) => ({
      "in an element": lines,
      "in none": lines,
    });

    it.each<
      [
        what: string,
        these: Record<string, Written>,
        lines: string[],
        holder?: string,
      ]
    >([
      ["has no differences where it is right", {}, []],
      [
        "has no differences where it is right in a column",
        {},
        [],
        `${ROW};flex-direction:column`,
      ],
      ["has no differences where it is right in a grid", {}, [], GRID],
      [
        "has more padding listed on it",
        { Tide: { css: "padding:4px 24px" } },
        insets(["Tide"], "left 11 → 25"),
      ],
      [
        "has less padding listed on it",
        { Tide: { css: "padding:4px 4px" } },
        insets(["Tide"], "left 11 → 5"),
      ],
      [
        "has no padding listed on it",
        { Tide: { css: "padding:0" } },
        [
          "1. *Tag Tide* (tag_tide): inset top 5 → 1",
          "   - follows from it: *Tags* (tags): inset bottom 0 → 8",
          "2. *Tag Tide* (tag_tide): inset bottom 5 → 1",
          "3. *Tag Tide* (tag_tide): inset left 11 → 1",
        ],
      ],
      [
        "has more padding listed on each",
        all({ css: "padding:4px 16px" }),
        insets(WEATHER, "left 11 → 17"),
      ],
      [
        "has no padding listed on each",
        all({ css: "padding:0" }),
        insets(WEATHER, "top 5 → 1", "bottom 5 → 1", "left 11 → 1"),
      ],
      [
        "has more padding listed on it in a column",
        { Tide: { css: "padding:4px 24px" } },
        insets(["Tide"], "left 11 → 25"),
        `${ROW};flex-direction:column`,
      ],
      [
        "has a longer word listed",
        { Tide: { word: "Tide and gusts" } },
        ['1. Text "Tide" → "Tide and gusts" (tide)'],
      ],
      [
        "has a shorter word listed",
        { Tide: { word: "Ti" } },
        ['1. Text "Tide" → "Ti" (tide)'],
      ],
      [
        "has a lost icon listed",
        { Tide: { start: "" } },
        [
          "1. *Tide icon* (icon_tide) is missing",
          "   - follows from it: *Tag Tide* (tag_tide): inset left 33 → 11",
        ],
      ],
      [
        "has the icon of another button listed",
        { Tide: { start: glyph(PATHS.Fog) } },
        [
          "1. *Tide icon* (icon_tide): picture its own → that of *Fog icon* (icon_fog)",
        ],
      ],
      [
        "has no differences with an icon the design has nowhere",
        { Tide: { start: glyph() } },
        [],
      ],
      [
        "has an added icon listed on it",
        { Tide: { end: glyph() } },
        [
          "1. *Tag Tide* (tag_tide): a picture in it, 16×16 at 66, 7, is not in the design",
        ],
      ],
      [
        "has a lost border listed on it",
        { Tide: { css: "border-color:transparent" } },
        ["1. *Tag Tide* (tag_tide): border 1 #a1a1aa → none"],
      ],
      [
        "has its lost corners listed on it",
        { Tide: { css: "border-radius:0" } },
        ["1. *Tag Tide* (tag_tide): radius 6 → 0"],
      ],
      [
        "has a lost fill listed on it, with more padding",
        { Tide: { css: "background:transparent;padding:4px 24px" } },
        [
          "1. *Tag Tide* (tag_tide): fill #f4f4f5 → none",
          "2. *Tag Tide* (tag_tide): inset left 11 → 25",
        ],
      ],
      [
        "has the other order listed on it",
        { Tide: { end: glyph(PATHS.Tide), start: "" } },
        ["1. *Tag Tide* (tag_tide): order Tide icon, Tide → Tide, Tide icon"],
      ],
    ])(
      "%s",
      async (_, these, lines, holder) => {
        assert.deepStrictEqual(
          await saidOfBoth(DRAWN, (write) => buttons(write, these), holder),
          inBoth(lines)
        );
      },
      BROWSER_TIMEOUT
    );

    const TWO = drawnButton("Tide", "", glyph(CROSS, 'data-ed-node="end"'));
    const both = { end: glyph() };
    const PLAIN = "background:none;border-color:transparent";
    const WIDE = (px: number) => `box-sizing:border-box;width:${px}px`;
    it.each<
      [
        what: string,
        drawn: string,
        built: (write: Button) => string,
        lines: string[],
        holder?: string,
      ]
    >([
      ["an icon on each side", TWO, (write) => write("Tide", both), []],
      [
        "an icon on each side and more between them",
        TWO,
        (write) => write("Tide", { ...both, css: "gap:12px" }),
        ["1. *Tag Tide* (tag_tide): gap 6, 6 → 12, 12"],
      ],
      [
        "its two icons in each other's place",
        TWO,
        (write) => write("Tide", { end: glyph(PATHS.Tide), start: glyph() }),
        [
          "1. *Tag Tide* (tag_tide): order Tide icon, Tide, End icon → End icon, Tide, Tide icon",
        ],
      ],
      [
        "a word that breaks into lines",
        drawnButton("Tide and gusts", WIDE(82)),
        (write) => write("Tide and gusts", { css: WIDE(82) }),
        [],
      ],
      ...["left", "center", "right"].map(
        (side): [string, string, (write: Button) => string, string[]] => {
          const css = `${WIDE(132)};text-align:${side}`;
          return [
            `a word at the ${side} that breaks into lines after a blank the design keeps`,
            drawnButton(
              "Tide and gusts",
              `${css};white-space:pre-wrap`,
              glyph(CROSS, 'data-ed-node="end"')
            ),
            (write) =>
              write("Tide and gusts", {
                css,
                end: glyph(),
                start: glyph(),
              }),
            [],
          ];
        }
      ),
      [
        "neither border nor fill and more padding",
        drawnButton("Tide", PLAIN) + drawnButton("Wind", PLAIN),
        (write) =>
          write("Tide", { css: `${PLAIN};padding:4px 24px` }) +
          write("Wind", { css: PLAIN }),
        insets(["Tide"], "left 11 → 25"),
      ],
      [
        "no border and no fill, in a card that has both",
        `<div data-ed-node="card" style="display:flex;${LOOK};padding:20px">${drawnButton("Tide")}</div>`,
        (write) =>
          `<div style="display:flex;${LOOK};padding:20px">${write("Tide", { css: PLAIN })}</div>`,
        [
          "1. *Tag Tide* (tag_tide): fill #f4f4f5 → none",
          "2. *Tag Tide* (tag_tide): border 1 #a1a1aa → none",
          "3. *Tag Tide* (tag_tide): radius 6 → 0",
        ],
        "",
      ],
      [
        "more padding, drawn as a group in a box",
        `<div data-ed-node="card" style="display:flex;${LOOK}">${drawnButton("Tide", "padding:0;border:0;background:none")}</div>`,
        (write) => write("Tide", { css: "padding:4px 24px" }),
        ["1. *Card* (card): inset left 11 → 25"],
      ],
      [
        "no padding, drawn as a padded group in a box",
        `<div data-ed-node="card" style="display:flex;${LOOK}">${drawnButton("Tide", "padding:2px 6px;border:0;background:none")}</div>`,
        (write) => write("Tide", { css: "padding:0" }),
        [
          "1. *Tag Tide* (tag_tide): inset top 2 → 0",
          "2. *Card* (card): inset top 7 → 1",
          "3. *Card* (card): inset bottom 7 → 1",
          "4. *Card* (card): inset left 17 → 1",
        ],
      ],
      [
        "no border and no fill, stretched in a wrapper of its own",
        ["Tide", "Wind"].map((word) => drawnButton(word)).join(""),
        (write) =>
          ["Tide", "Wind"]
            .map(
              (word) =>
                `<div>${write(word, { css: `${PLAIN};text-align:center` })}</div>`
            )
            .join(""),
        [
          "1. *Tag Tide* (tag_tide) and 1 more like it (tag_wind): fill #f4f4f5 → none",
          "2. *Tag Tide* (tag_tide) and 1 more like it (tag_wind): border 1 #a1a1aa → none",
          "3. *Tag Tide* (tag_tide) and 1 more like it (tag_wind): radius 6 → 0",
        ],
        "display:flex;flex-direction:column;gap:8px;width:220px",
      ],
      [
        "a shorter word, in one element with its icon",
        drawnButton("Tide") + drawnButton("Wind"),
        (write) =>
          write("Tide", {
            css: "text-align:center",
            start: "",
            word: `<span style="${ALIGNED}">${glyph(PATHS.Tide)}Ti</span>`,
          }) + write("Wind"),
        ['1. Text "Tide" → "Ti" (tide)'],
      ],
      [
        "no border, no fill and more padding, in a wider wrapper",
        drawnButton("Tide"),
        (write) =>
          `<div style="width:180px">${write("Tide", { css: `${PLAIN};padding:4px 24px` })}</div>`,
        [
          "1. *Tag Tide* (tag_tide): fill #f4f4f5 → none",
          "2. *Tag Tide* (tag_tide): border 1 #a1a1aa → none",
          "3. *Tag Tide* (tag_tide): radius 6 → 0",
          "4. *Tag Tide* (tag_tide): inset left 11 → 25",
        ],
      ],
      ...["center", "right"].map(
        (side): [string, string, (write: Button) => string, string[]] => {
          const css = `box-sizing:border-box;flex-direction:column;width:120px;text-align:${side}`;
          return [
            `a word that breaks into lines at the ${side}, between two icons`,
            drawnButton(
              "Tide and gusts until late",
              css,
              glyph(CROSS, 'data-ed-node="end"')
            ),
            (write) =>
              write("Tide and gusts until late", {
                css,
                end: glyph(),
                start: glyph(),
              }),
            [],
          ];
        }
      ),
      [
        "blanks that are kept before its word",
        drawnButton("&nbsp;&nbsp;Tide").replaceAll("&nbsp;&nbsp;tide", "tide"),
        (write) => write("Tide", { word: "&nbsp;&nbsp;Tide" }),
        [],
      ],
      [
        "code that starts with blanks",
        drawnButton("Tide", "white-space:pre").replace(">Tide<", ">  Tide<"),
        (write) => write("Tide", { css: "white-space:pre", word: "  Tide" }),
        [],
      ],
    ])(
      "is told of alike with %s",
      async (_, drawn, built, lines, holder) => {
        assert.deepStrictEqual(
          await saidOfBoth(drawn, built, holder),
          inBoth(lines)
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "has no differences where a blank keeps its icon apart",
      async () => {
        const drawn = (word: string) => drawnButton(word, "gap:4px");
        const built = (word: string) => {
          const inline = glyph(PATHS[word]).replace(
            "display:block",
            "display:inline-block;vertical-align:middle"
          );
          return `<a style="display:block;${TEXT};${LOOK}">${inline} ${word}</a>`;
        };
        const report = await against(
          page(drawn("Tide") + drawn("Fog")),
          unnamed(page(built("Tide") + built("Fog"))),
          ICONS
        );
        assert.deepStrictEqual(report, [
          "No differences. 10 of 10 layers found in the build (100%).",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has a gap after a word that breaks into lines listed, as far as the design's room shows it",
      async () => {
        const css = "box-sizing:border-box;width:110px";
        const end = glyph(CROSS, 'data-ed-node="end"');
        const said = await saidOfBoth(
          drawnButton("Tide and gusts", css, end).replace(
            glyph(CROSS, 'data-ed-node="icon_tide"'),
            ""
          ),
          (write) =>
            write("Tide and gusts", {
              css: `${css};gap:24px`,
              end: glyph(),
              start: "",
            })
        );
        const saying = (gap: number) => [
          `1. *Tag Tide* (tag_tide): gap 6 → ${gap}`,
          "2. *Tag Tide* (tag_tide): inset top 17 → 27",
        ];
        assert.deepStrictEqual(said, {
          "in an element": saying(24),
          "in none": saying(27),
        });
      },
      BROWSER_TIMEOUT
    );

    it.each<[what: string, css: string, gap: string, inBare: string[]]>([
      ["no gap where the button is narrower", "width:100px", "6px", []],
      [
        "a gap far wider than the design's",
        "width:190px",
        "100px",
        ["*Tag Tide* (tag_tide): gap 6 → 119"],
      ],
      [
        "a gap far wider before words set right",
        "width:190px;flex-direction:row-reverse;text-align:right",
        "100px",
        ["*Tag Tide* (tag_tide): gap 6 → 119"],
      ],
      [
        "the gap itself after words set right",
        "width:190px;text-align:right",
        "100px",
        ["*Tag Tide* (tag_tide): gap 6 → 100"],
      ],
    ])(
      "has %s listed beside a bare word that breaks into lines",
      async (_, css, gap, inBare) => {
        const sides = css.split(";").slice(1).join(";");
        const { "in none": said } = await saidOfBoth(
          drawnButton(
            "Tide and gusts",
            `box-sizing:border-box;width:110px;${sides}`,
            glyph(CROSS, 'data-ed-node="end"')
          ).replace(glyph(CROSS, 'data-ed-node="icon_tide"'), ""),
          (write) =>
            write("Tide and gusts", {
              css: `box-sizing:border-box;${css};gap:${gap}`,
              end: glyph(),
              start: "",
            })
        );
        assert.deepStrictEqual(
          said
            ?.filter((line) => line.includes(": gap "))
            .map((line) => line.slice(line.indexOf("*"))),
          inBare
        );
      },
      BROWSER_TIMEOUT
    );

    it.each<
      [what: string, word: string, widths: [number, number], css: string]
    >([
      ["the next word and its blank are wide", "W W W", [70, 73], ""],
      [
        "letters set apart leave more room",
        "WM MW WM",
        [90, 102],
        "letter-spacing:1px",
      ],
      ["a line less fits, in as much room", "W W W", [90, 93], ""],
      ["a line more is needed, in a little less room", "I W W", [90, 81], ""],
    ])(
      "has no gap listed beside a bare word where %s",
      async (_, word, [design, build], css) => {
        const sized = (width: number) =>
          `box-sizing:border-box;width:${width}px;${css}`;
        const { "in none": said } = await saidOfBoth(
          drawnButton("Tide", sized(design), glyph(CROSS, 'data-ed-node="end"'))
            .replace(glyph(PATHS.Tide, 'data-ed-node="icon_tide"'), "")
            .replace(">Tide<", `>${word}<`),
          (write) =>
            write("Tide", { css: sized(build), end: glyph(), start: "", word })
        );
        assert.deepStrictEqual(
          said?.filter((line) => line.includes(": gap ")),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each<[what: string, css: string]>([
      ["draws a border", "border:1px solid #a1a1aa;padding:6px 12px"],
      ["draws a fill", "background:#fde68a;padding:6px 12px"],
      ["is padded and draws nothing", "padding:6px 12px"],
      ["is its words", ""],
    ])(
      "has only the icon listed that the build adds in a text that %s",
      async (_, css) => {
        const column = (first: string) =>
          `<div data-ed-node="card" style="display:flex;flex-direction:column;align-items:flex-start;gap:10px;padding:10px">${first}<span data-ed-node="wind" style="display:block;${TEXT}">Wind</span></div>`;
        const label = (attrs: string, inner: string) =>
          `<span ${attrs} style="display:flex;align-items:center;gap:6px;${TEXT};${css}">${inner}</span>`;
        const report = await against(
          page(column(label('data-ed-node="tide"', "Tide"))),
          unnamed(page(column(label("", `Tide${glyph()}`)))),
          ICONS
        );
        assert.strictEqual(report.length, 2);
        assert.include(report[0], "1 difference. 7 of 7 layers");
        assert.include(
          report[1],
          "1. *Tide* (tide): a picture in it, 16×16 at"
        );
      },
      BROWSER_TIMEOUT
    );

    /** The button's icon before it, where the design draws it inside. */
    const outside = (write: Button) =>
      `${glyph(PATHS.Tide)}${write("Tide", { start: "" })}`;
    const BESIDE = [
      "1. *Tag Tide* (tag_tide): inset top 5 → 0",
      "   - follows from it: *Tags* (tags): inset left 0 → 24",
      "2. *Tag Tide* (tag_tide): inset left 11 → -24",
      "3. *Tag Tide* (tag_tide): gap 6 → 19",
      "4. *Tag Tide* (tag_tide): inset top 7 → 0",
    ];
    it.each<[where: string, others: string[]]>([
      ["straight before it", []],
      ["straight before it, with others in the row", ["Wind"]],
    ])(
      "has its icon told by its place where the build puts it %s",
      async (_, others) => {
        const said = await saidOfBoth(
          ["Tide", ...others].map((word) => drawnButton(word)).join(""),
          (write) => outside(write) + others.map((word) => write(word)).join("")
        );
        assert.deepStrictEqual(said, inBoth(BESIDE));
      },
      BROWSER_TIMEOUT
    );

    it(
      "has its icon told by its place where the build puts it in a wrapper of the two",
      async () => {
        const said = await saidOfBoth(
          drawnButton("Tide"),
          (write) => `<div style="${ALIGNED}">${outside(write)}</div>`
        );
        assert.deepStrictEqual(said, {
          // The wrapper holds all that the design's box does, so it is the box that lost its looks.
          "in an element": [
            "1. *Tag Tide* (tag_tide): fill #f4f4f5 → none",
            "2. *Tag Tide* (tag_tide): border 1 #a1a1aa → none",
            "3. *Tag Tide* (tag_tide): radius 6 → 0",
            "4. *Tag Tide* (tag_tide): gap 6 → 17",
            "   - follows from it: *Tag Tide* (tag_tide): inset left 11 → 0",
          ],
          "in none": [
            "1. *Tag Tide* (tag_tide): inset left 11 → -22",
            "   - follows from it: *Tags* (tags): inset left 0 → 22",
            "2. *Tag Tide* (tag_tide): gap 6 → 17",
          ],
        });
      },
      BROWSER_TIMEOUT
    );
  });
});

describe.skipIf(CHROME === undefined)("a row that breaks into lines", () => {
  /** A tag 50 px wide, or as wide as a longer word makes it. */
  const tag = (word: string, css = "") =>
    `<div data-ed-node="${word.split(" ")[0]?.toLowerCase()}" style="box-sizing:border-box;flex:none;min-width:50px;padding:4px 5px;border:1px solid #a1a1aa;border-radius:6px;font:14px/20px sans-serif;white-space:nowrap;${css}">${word}</div>`;
  const tags = (words: string, css = "") =>
    words
      .split(", ")
      .map((word) => tag(word, css))
      .join("");
  /** A photo 50 px wide, of its own colour, `down` px high. */
  const shot = (id: string, down = 50) =>
    `<img data-ed-node="${id}" src="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="50" height="${down}"><rect width="50" height="${down}" fill="#38bdf8"/><path d="M0 0h${id.charCodeAt(0) - 90}v9h-9z"/></svg>`)}" style="display:block;flex:none;width:50px;height:${down}px">`;
  const photos = (ids: string) => [...ids].map((id) => shot(id)).join("");
  /** Things 8 px apart in a row 230 px wide, which four of 50 px fit on one line of. */
  const row = (inside: string, css = "") =>
    `<div data-ed-node="row" style="box-sizing:border-box;display:flex;flex-wrap:wrap;gap:8px;width:230px;${css}">${inside}</div>`;
  const page = (inside: string) =>
    `<div data-ed-node="root" style="box-sizing:border-box;display:flex;flex-direction:column;align-items:flex-start;width:400px;height:360px;padding:20px">${inside}</div>`;
  const nameOf = (word: string) => [
    word.toLowerCase(),
    { name: word, type: "text" as const },
  ];
  const WEATHER = "Rain, Wind, Tide, Fog";
  const MORE = `${WEATHER}, Hail, Sleet, Calm`;
  const layersOf = (layer: DesignLayers[string]): DesignLayers => ({
    root: { name: "Page", type: "page" },
    row: layer,
    ...Object.fromEntries(MORE.split(", ").map(nameOf)),
    ...Object.fromEntries(
      [..."abcdefg"].map((id) => [
        id,
        { name: `Photo ${id}`, type: "image" as const },
      ])
    ),
  });
  const ROW = { name: "Row", type: "row" } as const;
  type Case = [what: string, drawn: string, built: string, ...lines: string[]];
  const lists = (cases: readonly Case[], layer: DesignLayers[string] = ROW) => {
    for (const [what, drawn, built, ...lines] of cases) {
      it(
        what,
        async () => {
          const report = await against(
            page(drawn),
            unnamed(page(built)),
            layersOf(layer)
          );
          assert.deepStrictEqual(report.slice(1), lines);
        },
        BROWSER_TIMEOUT
      );
    }
  };
  const ONE_LINE = row(tags(WEATHER));
  const TWO_LINES = row(tags(MORE));
  const FOUR_PHOTOS = row(photos("abcd"));
  const SNOW = '1. Text "Snow" is not in the design (in *Row* (row))';
  const NARROWER = "width:180px";
  const CENTRED = "justify-content:center;width:320px";

  describe("lists what was added alone", () => {
    lists([
      ["a tag at its start", ONE_LINE, row(tags(`Snow, ${WEATHER}`)), SNOW],
      [
        "a tag between two that go apart",
        ONE_LINE,
        row(tags("Rain, Wind, Snow, Tide, Fog")),
        SNOW,
        "   - follows from it: *Row* (row): gap 8 → 66",
      ],
      ["a tag at its end", ONE_LINE, row(tags(`${WEATHER}, Snow`)), SNOW],
      [
        "a tag on the first line of two",
        TWO_LINES,
        row(tags(`Snow, ${MORE}`)),
        SNOW,
      ],
      [
        "a photo at its start",
        FOUR_PHOTOS,
        row(photos("eabcd")),
        "1. *Page* (root): a picture in it, 50×50 at 20, 20, is not in the design",
      ],
    ]);
  });

  describe("lists what is lost alone", () => {
    lists([
      [
        "a tag at the start of two lines",
        TWO_LINES,
        row(tags("Wind, Tide, Fog, Hail, Sleet, Calm")),
        '1. Text "Rain" is missing (*Rain* (rain))',
      ],
      [
        "a photo at the start of two lines",
        row(photos("abcdefg")),
        row(photos("bcdefg")),
        "1. *Photo a* (a) is missing",
      ],
    ]);
  });

  describe("lists what broke it alone", () => {
    lists([
      [
        "a longer word",
        ONE_LINE,
        row(tags("Rain, Wind and gusts, Tide, Fog")),
        '1. Text "Wind" → "Wind and gusts" (wind)',
      ],
      [
        "more room in a tag",
        ONE_LINE,
        row(
          `${tag("Rain")}${tag("Wind", "padding-right:29px")}${tags("Tide, Fog")}`
        ),
        "1. *Wind* (wind): size 50×30 → 68×30",
      ],
      [
        "a wider gap",
        ONE_LINE,
        row(tags(WEATHER), "gap:20px"),
        "1. *Row* (row): gap 8, 8 → 20, 20",
      ],
      [
        "a wider gap in a row that breaks further on",
        TWO_LINES,
        row(tags(MORE), "gap:20px"),
        "1. *Row* (row): gap 8, 8, 8 → 20, 20, 20",
      ],
      [
        "a wider gap between photos",
        FOUR_PHOTOS,
        row(photos("abcd"), "gap:20px"),
        "1. *Row* (row): gap 8, 8 → 20, 20",
        "   - follows from it: *Page* (root): inset right 156 → 190",
      ],
      [
        "a narrower row",
        ONE_LINE,
        row(tags(WEATHER), NARROWER),
        "1. *Row* (row): size 230×30 → 180×68",
        "   - follows from it: *Page* (root): inset right 150 → 200",
      ],
      [
        "a wider row",
        TWO_LINES,
        row(tags(MORE), "width:300px"),
        "1. *Row* (row): size 230×68 → 300×68",
        "   - follows from it: *Page* (root): inset right 150 → 80",
      ],
      [
        "a wrong space between its lines in a narrower row",
        TWO_LINES,
        row(tags(MORE), `${NARROWER};row-gap:20px`),
        "1. *Row* (row): gap 8 → 20",
        "   - follows from it: *Page* (root): inset right 150 → 200",
      ],
      [
        "what it does not draw, as its size",
        ONE_LINE,
        row(tags(WEATHER), "padding-right:20px"),
        "1. *Row* (row): size 230×30 → 230×68",
      ],
      [
        "nothing breaking it where the design does, as its size",
        TWO_LINES,
        row(tags(MORE), "flex-wrap:nowrap"),
        "1. *Row* (row): size 230×68 → 230×30",
      ],
      [
        "a smaller space before what comes up to its first line, as its size",
        row(tags(WEATHER), "width:220px"),
        row(
          `${tags("Rain, Wind, Tide")}${tag("Fog", "margin-left:-4px")}`,
          "width:220px"
        ),
        "1. *Row* (row): size 220×68 → 220×30",
      ],
      [
        "a smaller space before a photo that comes up to its first line, as its size",
        row(photos("abcd"), "width:220px"),
        row(
          `${photos("abc")}<div style="margin-left:-4px">${photos("d")}</div>`,
          "width:220px"
        ),
        "1. *Row* (row): size 220×108 → 220×50",
        "   - follows from it: *Page* (root): inset right 214 → 160",
      ],
      [
        "a smaller space before what comes up, where each was on a line of its own",
        row(tags("Rain, Wind, Tide"), "width:105px"),
        row(
          `${tag("Rain")}${tag("Wind", "margin-left:-4px")}${tag("Tide")}`,
          "width:105px"
        ),
        "1. *Row* (row): size 105×106 → 105×68",
      ],
      [
        "each thing on a line of its own, as its size",
        ONE_LINE,
        row(tags(WEATHER), "flex-direction:column;align-items:flex-start"),
        "1. *Row* (row): size 230×30 → 230×144",
      ],
    ]);
    const shared = (css: string) =>
      row(tags(WEATHER), `justify-content:space-between;width:220px;${css}`);
    lists(
      [
        [
          "a smaller gap in a row that shares out its space, as its size",
          shared(""),
          shared("gap:4px"),
          "1. *Row* (row): size 220×68 → 220×30",
        ],
      ],
      { ...ROW, align: "between" }
    );
    lists(
      [
        [
          "a photo row the build leaves out, as its size",
          row(photos("abcd"), CENTRED),
          row(
            `${photos("ab")}<i style="flex-basis:100%"></i>${photos("cd")}`,
            CENTRED
          ),
          "1. *Row* (row): size 320×50 → 320×116",
          "   - follows from it: *Page* (root): inset left 68 → 126",
        ],
      ],
      { ...ROW, align: "center" }
    );
  });

  describe("lists another order", () => {
    lists([
      [
        "on one line",
        ONE_LINE,
        row(tags("Rain, Tide, Wind, Fog")),
        "1. *Row* (row): order Wind, Tide → Tide, Wind (the stretch that moved, 2 of 4 children)",
      ],
      [
        "over two lines, where the design has one",
        ONE_LINE,
        row(tags("Rain, Fog, Tide, Wind"), NARROWER),
        "1. *Row* (row): order Wind, Tide, Fog → Fog, Tide, Wind (the stretch that moved, 3 of 4 children)",
        "   - follows from it: *Page* (root): inset right 150 → 200",
      ],
      [
        "from one line to the next",
        TWO_LINES,
        row(tags("Rain, Hail, Tide, Fog, Wind, Sleet, Calm")),
        "1. *Row* (row): order Wind, Tide, Fog, Hail → Hail, Tide, Fog, Wind (the stretch that moved, 4 of 7 children)",
      ],
      [
        "on the second line",
        TWO_LINES,
        row(tags(`${WEATHER}, Sleet, Hail, Calm`)),
        "1. *Row* (row): order Hail, Sleet → Sleet, Hail (the stretch that moved, 2 of 7 children)",
      ],
      [
        "on one line, where each was on its own",
        row(tags("Rain, Wind, Tide"), "width:100px"),
        row(tags("Tide, Wind, Rain"), "width:180px"),
        "1. *Row* (row): order Rain, Wind, Tide → Tide, Wind, Rain",
        "   - follows from it: *Page* (root): inset right 280 → 200",
      ],
    ]);
    const middle = (words: string, css: string) =>
      row(
        tags(words, `min-width:0;${css}`),
        "justify-content:center;width:90px"
      );
    lists(
      [
        [
          "on one line for a narrower face, where each was in the middle of its own",
          middle("Rain, Wind", ""),
          middle("Wind, Rain", "letter-spacing:-0.6px"),
          "1. *Row* (row): order Rain, Wind → Wind, Rain",
        ],
      ],
      { ...ROW, align: "center" }
    );
  });

  describe("lists once what is wrong with its lines", () => {
    lists([
      [
        "each further from the one before",
        row(tags(MORE), "width:120px"),
        row(tags(MORE), "width:120px;row-gap:20px"),
        "1. *Row* (row): inset top 38 → 50",
      ],
      [
        "in the middle, not at the start",
        row(tags(MORE), "width:120px"),
        row(tags(MORE), "width:120px;justify-content:center"),
        "1. *Row* (row): inset left 0 → 6",
      ],
    ]);
  });

  describe("is no difference where it is the design's row", () => {
    /** Things of other heights, two lines of them, held to one another as `align` says. */
    const uneven = (align: string) =>
      row(
        shot("a", 30) +
          shot("b", 70) +
          shot("c") +
          shot("d", 24) +
          shot("e", 20) +
          shot("f", 40),
        `align-items:${align}`
      );
    lists([
      ["on two lines", TWO_LINES, TWO_LINES],
      ...["flex-start", "center", "flex-end"].map(
        (align): Case => [
          `with things of other heights, held at ${align}`,
          uneven(align),
          uneven(align),
        ]
      ),
    ]);
    const inFace = (letters: string, css: string) =>
      row(
        tags(WEATHER, `min-width:0;letter-spacing:${letters}`),
        `width:178px;${css}`
      );
    const spaced = (css: string) =>
      row(
        tag("Rain", `min-width:170px;${css}`) +
          tag("Wind", css) +
          tag("Tide", `margin-left:16px;${css}`),
        "width:220px"
      );
    lists([
      [
        "on one line written from its right, in a wider face",
        row(tags(WEATHER, "min-width:0"), "direction:rtl"),
        row(tags(WEATHER, "min-width:0;letter-spacing:0.4px"), "direction:rtl"),
      ],
      [
        "on fewer lines in a narrower face, with more space before its last thing",
        spaced(""),
        spaced("letter-spacing:-0.6px"),
      ],
      [
        "with lines that reach a little into one another",
        row(tags(MORE), "row-gap:0"),
        row(tags(MORE, "margin-bottom:-4px"), "row-gap:4px"),
      ],
      [
        "with lines 4 px into one another on both sides",
        row(tags(MORE, "margin-bottom:-4px"), "row-gap:0"),
        row(tags(MORE, "margin-top:-4px"), "row-gap:0;padding-top:4px"),
      ],
    ]);
    for (const [css, align] of [
      ["justify-content:flex-start", "start"],
      ["justify-content:center", "center"],
      ["justify-content:flex-end", "end"],
      ["justify-content:space-between", "between"],
      ["justify-content:space-around", "around"],
      ["direction:rtl", "start"],
      ["flex-direction:row-reverse", "start"],
    ] as const) {
      lists(
        [
          [
            `broken by a wider face, with ${css}`,
            inFace("0", css),
            inFace("1px", css),
          ],
          [
            `on fewer lines in a narrower face, with ${css}`,
            inFace("1px", css),
            inFace("0", css),
          ],
        ],
        { ...ROW, align }
      );
    }
  });

  describe("lists where its first line ends, in a row of one height", () => {
    const HIGH = "height:100px";
    lists(
      [
        [
          "that no longer breaks",
          row(tags(MORE), HIGH),
          row(tags(MORE), `${HIGH};flex-wrap:nowrap`),
          "1. *Row* (row): inset right 6 → -168",
        ],
        [
          "that breaks now",
          row(tags(WEATHER), HIGH),
          row(tags(WEATHER), `${HIGH};padding-right:20px`),
          "1. *Row* (row): inset right 6 → 64",
        ],
      ],
      { ...ROW, height: 100 }
    );
    lists([
      [
        "that breaks elsewhere on as many lines",
        row(photos("abcde")),
        row(photos("abcde"), "padding-right:20px"),
        "1. *Row* (row): inset right 6 → 64",
      ],
    ]);
  });

  it(
    "lists no order and no gap beside a tag with wider padding",
    async () => {
      const chip = (word: string, more: string) =>
        `<div data-ed-node="chip-${word}" style="display:flex;flex:none;padding:4px 10px;border:1px solid #a1a1aa;border-radius:6px">${more}</div>`;
      const said = (word: string, css = "") =>
        `<p data-ed-node="${word.toLowerCase()}" style="flex:none;margin:0;font:14px/20px sans-serif;${css}">${word}</p>`;
      const words = MORE.split(", ");
      const drawn = words.map((word) => chip(word, said(word))).join("");
      const built = words
        .map((word) =>
          said(
            word,
            `padding:4px ${word === "Tide" ? 24 : 10}px;border:1px solid #a1a1aa;border-radius:6px`
          )
        )
        .join("");
      const report = await against(
        page(row(drawn)),
        unnamed(page(row(built))),
        {
          ...layersOf(ROW),
          ...Object.fromEntries(
            words.map((word) => [
              `chip-${word}`,
              { name: `Chip ${word}`, type: "row" as const },
            ])
          ),
        }
      );
      assert.notInclude(report.join("\n"), "*Row* (row)");
    },
    BROWSER_TIMEOUT
  );

  it(
    "lists its size where cards of sentences are on more lines",
    async () => {
      const cards = (least: number) =>
        page(
          row(
            ["Rain", "Wind", "Tide"]
              .map(
                (word) =>
                  `<div data-ed-node="card-${word}" style="box-sizing:border-box;flex:1 1 ${least}px;padding:10px;border:1px solid #a1a1aa"><p data-ed-node="${word.toLowerCase()}" style="margin:0;font:12px/16px sans-serif">${word} is said to come by the evening</p></div>`
              )
              .join(""),
            "width:360px"
          )
        );
      const report = await against(cards(100), unnamed(cards(150)), {
        ...layersOf(ROW),
        ...Object.fromEntries(
          ["Rain", "Wind", "Tide"].map((word) => [
            `card-${word}`,
            { name: `Card ${word}`, type: "column" as const, width: "fill" },
          ])
        ),
      });
      assert.deepStrictEqual(report.slice(1), [
        "1. *Row* (row): size 360×70 → 360×100",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "lists once the card two of them are in, where that is narrower",
    async () => {
      const inCard = (across: number) =>
        page(
          `<div data-ed-node="card" style="width:${across}px;padding:10px;border:1px solid #a1a1aa">${row(tags(WEATHER), "width:auto")}<div data-ed-node="photos" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">${photos("abcd")}</div></div>`
        );
      const report = await against(inCard(230), unnamed(inCard(180)), {
        ...layersOf(ROW),
        card: { name: "Card", type: "column" },
        photos: { name: "Photos", type: "row" },
      });
      assert.deepStrictEqual(report.slice(1), [
        "1. *Card* (card): size 252×110 → 202×206",
        "   - follows from it: *Page* (root): inset right 128 → 178",
      ]);
    },
    BROWSER_TIMEOUT
  );

  describe("written from its right", () => {
    const fromRight = (words: string, css = "") =>
      row(tags(words), `direction:rtl;${css}`);
    lists([
      [
        "lists a tag added alone",
        fromRight(WEATHER),
        fromRight(`Snow, ${WEATHER}`),
        SNOW,
      ],
      [
        "lists a tag lost alone, where the next one starts a line",
        fromRight(MORE, "width:120px"),
        fromRight("Rain, Wind, Tide, Fog, Sleet, Calm", "width:120px"),
        '1. Text "Hail" is missing (*Hail* (hail))',
      ],
      [
        "lists the wider gap that breaks it",
        fromRight(WEATHER),
        fromRight(WEATHER, "gap:20px"),
        "1. *Row* (row): gap 8, 8 → 20, 20",
      ],
      [
        "lists another order",
        fromRight(WEATHER),
        fromRight("Rain, Fog, Tide, Wind", NARROWER),
        "1. *Row* (row): order Wind, Tide, Fog → Fog, Tide, Wind (the stretch that moved, 3 of 4 children)",
        "   - follows from it: *Page* (root): inset right 150 → 200",
      ],
      [
        "lists the order alone where the build writes it from its left",
        fromRight(WEATHER),
        ONE_LINE,
        "1. *Row* (row): order Fog, Tide, Wind, Rain → Rain, Wind, Tide, Fog",
      ],
      [
        "lists a tag lost alone, where the other two were on a line each",
        fromRight("Rain, Wind, Tide", "width:110px"),
        fromRight("Rain, Tide", "width:110px"),
        '1. Text "Wind" is missing (*Wind* (wind))',
      ],
    ]);
    // Alone on a line, a thing says nothing of which side its row is written from.
    const THREE = "Rain, Wind, Tide";
    const ROOM = "width:180px";
    const BESIDE = "   - follows from it: *Page* (root): inset right 280 → 200";
    const WIDER = "1. *Row* (row): size 100×106 → 180×30";
    const PADDED = "padding:0 40px 0 10px";
    lists([
      [
        "lists a wider row alone, where each was on a line of its own",
        fromRight(THREE, "width:100px"),
        fromRight(THREE, ROOM),
        WIDER,
        BESIDE,
      ],
      [
        "lists a wider row alone, where each was so in a row turned round",
        row(tags(THREE), "width:100px;flex-direction:row-reverse"),
        row(tags(THREE), `${ROOM};flex-direction:row-reverse`),
        WIDER,
        BESIDE,
      ],
      [
        "lists a wider row alone, where each was so beside more padding",
        fromRight(THREE, `${PADDED};width:120px`),
        fromRight(THREE, `${PADDED};width:260px`),
        "1. *Row* (row): size 120×106 → 260×30",
        "   - follows from it: *Page* (root): inset right 260 → 120",
      ],
    ]);
    const atItsEnd = (letters: string) =>
      row(
        tags(WEATHER, `min-width:0;letter-spacing:${letters}`),
        "direction:rtl;justify-content:flex-end"
      );
    lists(
      [
        [
          "is no difference at its end in a wider face",
          atItsEnd("0"),
          atItsEnd("0.4px"),
        ],
      ],
      { ...ROW, align: "end" }
    );
  });

  describe("lists once that its space is shared out otherwise", () => {
    const shared = (by: string) => row(tags(MORE), `justify-content:${by}`);
    for (const [align, by, instead, line] of [
      ["between", "space-between", "center", "inset left 0 → 3"],
      ["around", "space-around", "flex-start", "inset right 1 → 6"],
      ["center", "center", "flex-start", "inset left 3 → 0"],
    ] as const) {
      lists(
        [
          [
            `${instead} for ${by}`,
            shared(by),
            shared(instead),
            `1. *Row* (row): ${line}`,
          ],
        ],
        { ...ROW, align }
      );
    }
  });
});

describe.skipIf(CHROME === undefined)("the sides of a border", () => {
  const GREY = "1px solid #d4d4d8";
  const BLUE = "4px solid #2563eb";
  const DAY = "1px solid #2563eb";
  const LINED = `border:${GREY}`;
  const ACCENT = `border-left:${BLUE}`;
  const RULE = `border-bottom:${GREY}`;
  const words = (at: number) =>
    `<p data-ed-node="words${at}" style="margin:0;font:14px/20px sans-serif">Berth ${at}</p>`;
  /** A white box 300 px wide around one text, drawn with `css`. */
  const box = (css: string, at = 0) =>
    `<div data-ed-node="box${at}" style="box-sizing:border-box;width:300px;padding:16px;background:#ffffff;${css}">${words(at)}</div>`;
  const cards = (css: string) =>
    `<div data-ed-node="stack" style="display:flex;flex-direction:column;gap:12px">${[0, 1, 2].map((at) => box(css, at)).join("")}</div>`;
  /** A list of four rows, each as `row` draws the one at its place. */
  const list = (row: (at: number) => string, css = "") =>
    `<div data-ed-node="list" style="width:300px;background:#ffffff;${css}">${[
      0, 1, 2, 3,
    ]
      .map(
        (at) =>
          `<div data-ed-node="box${at}" style="padding:12px;${row(at)}">${words(at)}</div>`
      )
      .join("")}</div>`;
  /** Nine cells in three columns with one line around and between them, each with `own` besides. */
  const grid = (own: (at: number) => string, gap = 0) =>
    `<div data-ed-node="grid" style="display:grid;grid-template-columns:repeat(3,100px);gap:${gap}px">${Array.from(
      { length: 9 },
      (_, at) => {
        const first = `${at < 3 ? `border-top:${GREY};` : ""}${at % 3 === 0 ? `border-left:${GREY};` : ""}`;
        const lines =
          gap > 0
            ? `${LINED};`
            : `border-right:${GREY};border-bottom:${GREY};${first}`;
        return `<div data-ed-node="box${at}" style="padding:12px;background:#ffffff;${lines}${own(at)}">${words(at)}</div>`;
      }
    ).join("")}</div>`;
  const said = async (drawn: string, built: string) =>
    (await against(drawn, unnamed(built))).slice(1);
  const BOX = "*box0* (box0)";
  const CARDS = "*box0* (box0) and 2 more like it (box1, box2)";

  it.each([
    [
      "a line on one side that is on all four, with the space it takes",
      ACCENT,
      `border:${BLUE}`,
      "border top, right, bottom none → 4 #2563eb",
    ],
    [
      "a line on another side",
      ACCENT,
      `border-right:${BLUE}`,
      "border left 4 #2563eb → right 4 #2563eb",
    ],
    [
      "a line under it that is over it",
      RULE,
      `border-top:${GREY}`,
      "border bottom 1 #d4d4d8 → top 1 #d4d4d8",
    ],
    [
      "one side that is missing",
      LINED,
      `${LINED};border-bottom:0`,
      "border bottom 1 #d4d4d8 → none",
    ],
    [
      "three sides that are missing",
      `${LINED};${ACCENT}`,
      ACCENT,
      "border top, right, bottom 1 #d4d4d8 → none",
    ],
    [
      "the wider side lost beside the others",
      `${LINED};${ACCENT}`,
      LINED,
      "border left 4 #2563eb → 1 #d4d4d8",
    ],
    [
      "one side in another colour",
      LINED,
      `${LINED};border-bottom-color:#dc2626`,
      "border bottom 1 #d4d4d8 → 1 #dc2626",
    ],
    [
      "one side in another width",
      LINED,
      `${LINED};border-bottom-width:3px`,
      "border bottom 1 #d4d4d8 → 3 #d4d4d8",
    ],
    [
      "two sides, each in a colour of its own",
      LINED,
      `${LINED};border-top-color:#2563eb;border-bottom-color:#dc2626`,
      "border top, bottom 1 #d4d4d8 → top 1 #2563eb, bottom 1 #dc2626",
    ],
    ["all of it missing", LINED, "", "border 1 #d4d4d8 → none"],
    ["the only side missing", ACCENT, "", "border 4 #2563eb → none"],
    [
      "all of it in another colour",
      LINED,
      "border:1px solid #dc2626",
      "border 1 #d4d4d8 → 1 #dc2626",
    ],
  ])(
    "are listed once, on one box and on many alike: %s",
    async (_name, drawn, built, line) => {
      assert.deepStrictEqual(await said(box(drawn), box(built)), [
        `1. ${BOX}: ${line}`,
      ]);
      assert.deepStrictEqual(await said(cards(drawn), cards(built)), [
        `1. ${CARDS}: ${line}`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  /** A box inside another that draws `css`, neither with a look of its own but that. */
  const boxedIn = (css: string, inner = "") =>
    `<div style="box-sizing:border-box;width:300px;${css}"><div style="padding:16px;background:#ffffff;${inner}">${words(0)}</div></div>`;
  it.each([
    ["a box around it", RULE, boxedIn(RULE)],
    [
      "a box around it and its own",
      LINED,
      boxedIn(
        `border-top:${GREY};${RULE}`,
        `border-left:${GREY};border-right:${GREY}`
      ),
    ],
    [
      "a thin filled box",
      RULE,
      `<div style="width:300px"><div style="padding:16px;background:#ffffff">${words(0)}</div><div style="height:1px;background:#d4d4d8"></div></div>`,
    ],
    ["a shadow", RULE, box("box-shadow:0 1px 0 #d4d4d8")],
    ["its logical side", ACCENT, box(`border-inline-start:${BLUE}`)],
  ])(
    "are right where the same line is drawn by %s",
    async (_name, drawn, built) => {
      assert.deepStrictEqual(await said(box(drawn), built), []);
    },
    BROWSER_TIMEOUT
  );

  const ROW_LINES = {
    "a border above": (at: number) => (at > 0 ? `border-top:${GREY}` : ""),
    "a border below": (at: number) => (at < 3 ? RULE : ""),
    "a shadow above": (at: number) =>
      at > 0 ? "margin-top:1px;box-shadow:0 -1px 0 #d4d4d8" : "",
  } as const;
  const LINE_KINDS = Object.keys(ROW_LINES) as (keyof typeof ROW_LINES)[];
  it.each(LINE_KINDS.flatMap((a) => LINE_KINDS.map((b) => [a, b] as const)))(
    "are right between rows where %s is built as %s",
    async (drawn, built) => {
      assert.deepStrictEqual(
        await said(list(ROW_LINES[drawn]), list(ROW_LINES[built])),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are right in a table, whichever cell has the line two of them share",
    async () => {
      const table = (
        css: string,
        cell: (row: number, column: number) => string
      ) =>
        `<table data-ed-node="grid" style="width:300px;${css}">${[0, 1, 2]
          .map(
            (row) =>
              `<tr>${[0, 1].map((column) => `<td data-ed-node="box${row * 2 + column}" style="padding:8px;${cell(row, column)}">${words(row * 2 + column)}</td>`).join("")}</tr>`
          )
          .join("")}</table>`;
      const collapsed = table("border-collapse:collapse", () => LINED);
      const parted = table(
        `border-spacing:0;border-top:${GREY};border-left:${GREY}`,
        () => `border-right:${GREY};${RULE}`
      );
      assert.deepStrictEqual(await said(collapsed, parted), []);
      assert.deepStrictEqual(await said(parted, collapsed), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["in a gap", 12],
    ["with one line between them", 0],
  ])(
    "are listed on the one cell of a grid that lacks one, %s",
    async (_name, gap) => {
      const chosen = (css: string) =>
        grid((at) => (at === 4 ? `border:${DAY};${css}` : ""), gap);
      assert.deepStrictEqual(await said(chosen(""), chosen("")), []);
      assert.deepStrictEqual(
        await said(chosen(""), chosen("border-bottom:0")),
        ["1. *box4* (box4): border bottom 1 #2563eb → none"]
      );
      assert.deepStrictEqual(
        await said(chosen(""), chosen("border-bottom-color:#d4d4d8")),
        ["1. *box4* (box4): border bottom 1 #2563eb → 1 #d4d4d8"]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["in the colour beside it", "border-color:#ffffff #ffffff #d4d4d8"],
    ["clear", "border-color:transparent transparent #d4d4d8"],
  ])(
    "are none where they are %s, in the design and in the build",
    async (_name, css) => {
      const ruled = box(`padding:17px 17px 16px;${RULE}`);
      const unseen = box(`${LINED};${css}`);
      assert.deepStrictEqual(await said(ruled, unseen), []);
      assert.deepStrictEqual(await said(unseen, ruled), []);
      assert.deepStrictEqual(await said(box(LINED), unseen), [
        `1. ${BOX}: border top, right, left 1 #d4d4d8 → none`,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "are listed where the box around them has the same line beside theirs",
    async () => {
      const ringed = (css: string) =>
        `<div data-ed-node="outer" style="box-sizing:border-box;width:302px;background:#ffffff;${LINED}">${box(css)}</div>`;
      assert.deepStrictEqual(
        await said(ringed(LINED), ringed("padding:17px")),
        [`1. ${BOX}: border 1 #d4d4d8 → none`]
      );
      assert.deepStrictEqual(
        await said(
          ringed(LINED),
          ringed(`${LINED};border-bottom:0;padding-bottom:17px`)
        ),
        [`1. ${BOX}: border bottom 1 #d4d4d8 → none`]
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are listed where a pseudo-element draws a line in another colour there",
    async () => {
      const drawnOver = (colour: string) =>
        `<style>.berth{position:relative}.berth::after{content:"";position:absolute;inset:auto 0 0;height:1px;background:${colour}}</style><div class="berth" style="width:300px">${box("padding-bottom:17px")}</div>`;
      assert.deepStrictEqual(await said(box(RULE), drawnOver("#d4d4d8")), []);
      const [line] = await said(box(RULE), drawnOver("#dc2626"));
      assert.strictEqual(line, `1. ${BOX}: border 1 #d4d4d8 → none`);
    },
    BROWSER_TIMEOUT
  );

  it(
    "are compared at the edge of the screen, where a side of a bar lies past it",
    async () => {
      const bar = (css: string) =>
        `<div data-ed-node="box0" style="box-sizing:border-box;align-self:stretch;margin:0 -25px;padding:16px;background:#ffffff;${css}">${words(0)}</div>`;
      assert.deepStrictEqual(
        await said(
          bar(`${RULE};padding:17px 17px 16px`),
          bar(`${LINED};border-top:0;padding-top:17px`)
        ),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "are none where a box around them cuts them away",
    async () => {
      const cut = (css: string) =>
        `<div style="width:300px;border-radius:0.1px;overflow:hidden"><div data-ed-node="box0" style="box-sizing:border-box;width:302px;margin:0 -1px;padding:16px 17px;background:#ffffff;${css}">${words(0)}</div></div>`;
      assert.deepStrictEqual(
        await said(
          cut(`${LINED};border-left:0;border-right:0`),
          cut(`${LINED};padding:16px`)
        ),
        []
      );
    },
    BROWSER_TIMEOUT
  );
});

describe("a list whose rows changed places", () => {
  const [first = "", second = "", third = "", ...rest] = BOATS;

  it("says how many of the children the stretch that moved is", () => {
    const moved = [...BOATS.slice(1, 10), first, ...BOATS.slice(10)];
    const check = checkBuild(
      boatsPage(true, BOATS),
      boatsPage(false, moved),
      BOATS_LAYERS
    );
    const report = checkText(check);
    assert.include(
      report,
      "Avocet, Skylark (the stretch that moved, 10 of 12 children)"
    );
  });

  it("lists every child without a count when all of them moved", () => {
    const check = checkBuild(
      boatsPage(true, [first, second]),
      boatsPage(false, [second, first]),
      BOATS_LAYERS
    );
    assert.include(
      checkText(check),
      "*Boats* (list): order Skylark, Petrel II → Petrel II, Skylark\n"
    );
  });

  it("lists the line only the first row lacks under the order", () => {
    const check = checkBuild(
      boatsPage(true, BOATS),
      boatsPage(false, [second, first, third, ...rest]),
      BOATS_LAYERS
    );
    const [order] = check.differences;
    assert.lengthOf(check.differences, 1, checkText(check));
    assert.strictEqual(order?.kind, "order");
    assert.sameMembers(bordersOf(order?.knockOns ?? []), [
      `Skylark: none → ${LINE}`,
      `Petrel II: ${LINE} → none`,
    ]);
  });

  /** The borders listed on their own when the build draws `border` at `place` of the swapped list. */
  const wrongAt = (place: number, border: string) =>
    bordersOf(
      checkBuild(
        boatsPage(true, BOATS),
        boatsPage(false, [second, first, third, ...rest], (at) => {
          const right = at === 0 ? undefined : LINE;
          return at === place ? border : right;
        }),
        BOATS_LAYERS
      ).differences
    );

  it("lists a border wrong at its place on its own, on a row that moved", () => {
    assert.deepStrictEqual(wrongAt(1, "2 #ef4444"), [
      "Skylark: none → 2 #ef4444",
    ]);
  });

  it("lists a border wrong at its place on its own, on a row that did not move", () => {
    assert.deepStrictEqual(wrongAt(2, "3 #ef4444"), [
      `Marigold: ${LINE} → 3 #ef4444`,
    ]);
  });

  it("lists a line the build lacks on its own when the row now at its place does not show it", () => {
    const check = checkBuild(
      boatsPage(true, BOATS),
      boatsPage(false, [second, first, third, ...rest], (place) =>
        place < 2 ? undefined : LINE
      ),
      BOATS_LAYERS
    );
    assert.deepStrictEqual(
      bordersOf(check.differences),
      [`Petrel II: ${LINE} → none`],
      checkText(check)
    );
  });
});

describe("the share of the design found in the build", () => {
  const shareOf = (paired: number, layers: number) =>
    checkText({ differences: [], layers, paired });

  it("is under 100% while a layer is missing", () => {
    assert.include(
      shareOf(209, 210),
      "209 of 210 layers found in the build (99%)"
    );
  });

  it("is 100% when every layer is found", () => {
    assert.include(shareOf(210, 210), "(100%)");
  });

  it("is a whole share as it is, not one under it", () => {
    assert.include(shareOf(29, 100), "(29%)");
  });
});

describe("a build checked against its design, element by element", () => {
  it("pairs a box its texts hold where a longer text above moved it, by its size", () => {
    const check = checkBuild(keyPage(true, 32), keyPage(false, 48), KEY_LAYERS);
    assert.deepStrictEqual(check.differences, [], checkText(check));
  });
  it("finds a changed text where the text above it, grown taller, moved it", () => {
    const check = checkBuild(
      statusPage(true, STATUS),
      statusPage(false, {
        ...STATUS,
        headingHeight: 44,
        status: "State",
        statusWidth: 50,
      }),
      STATUS_LAYERS
    );
    const [changed] = check.differences;
    assert.lengthOf(check.differences, 1, checkText(check));
    assert.strictEqual(changed?.kind, "text", checkText(check));
  });

  it("finds a changed text that, centred and longer, starts elsewhere", () => {
    const check = checkBuild(
      statusPage(true, STATUS),
      statusPage(false, {
        ...STATUS,
        status: "Status of every order this week",
        statusAt: -34,
        statusWidth: 160,
      }),
      STATUS_LAYERS
    );
    const [changed] = check.differences;
    assert.lengthOf(check.differences, 1, checkText(check));
    assert.strictEqual(changed?.kind, "text", checkText(check));
  });

  it("finds a missing box however large it is", () => {
    const hero = { height: 400, width: 800 };
    const check = checkBuild(
      statusPage(true, { ...STATUS, hero }),
      statusPage(false, STATUS),
      STATUS_LAYERS
    );
    const [missing] = check.differences;
    assert.lengthOf(check.differences, 1, checkText(check));
    assert.strictEqual(missing?.kind, "missing", checkText(check));
    assert.strictEqual(missing?.layer?.id, "hero", checkText(check));
  });

  describe("of a page with no text", () => {
    /** One picture in a holder, both `width` px wide, or the holder alone. */
    const page = (ids: boolean, picture: boolean, width = 24) => {
      const box = { height: 900, width: 1440, x: 0, y: 0 };
      const id = (name: string) => (ids ? { id: name } : {});
      const hero = { height: (width * 900) / 1440, width, x: 0, y: 0 };
      return [
        element({ ...id("root"), ...box, parent: -1, tag: "div" }),
        element({ ...id("holder"), ...hero, parent: 0, tag: "div" }),
        ...(picture
          ? [element({ ...id("hero"), ...hero, parent: 1, tag: "svg" })]
          : []),
      ];
    };
    const layers: DesignLayers = {
      hero: { name: "Hero", type: "image" },
      holder: { name: "Holder", type: "row" },
      root: { name: "Page", type: "page" },
    };

    it("finds the picture it has", () => {
      assert.strictEqual(
        checkText(checkBuild(page(true, true), page(false, true), layers)),
        "No differences. 3 of 3 layers found in the build (100%)."
      );
    });

    it("is not the picture that fills it, in a build 4 px taller", () => {
      const [root, , hero] = page(false, true, 1440);
      const built = [
        { ...root, height: 904 },
        { ...hero, parent: 0 },
      ] as RecordedElement[];
      const said = checkText(checkBuild(page(true, true, 1440), built, layers));
      assert.notInclude(said, "missing");
    });

    it("is not the box that fills it, in a build 20 px taller", () => {
      const [root, holder, hero] = page(true, true, 1440);
      const filled = [root, { ...holder, fill: "#f4f4f5" }, hero];
      const built = [{ ...root, height: 920 }, filled[1], hero].map((e) => ({
        ...e,
        id: undefined,
      }));
      const said = checkText(
        checkBuild(
          filled as RecordedElement[],
          built as unknown as RecordedElement[],
          layers
        )
      );
      assert.notInclude(said, "missing");
    });

    it("is the box the application fills, in a build 40 px taller", () => {
      const [root, , hero] = page(true, true);
      const drawn = [root, { ...hero, parent: 0, x: 10, y: 10 }];
      const built = [
        { ...root, height: 940 },
        { ...root, fill: "#ffffff", parent: 0, y: 4 },
        { ...hero, parent: 1, x: 10, y: 14 },
      ].map((e) => ({ ...e, id: undefined }));
      assert.strictEqual(
        checkText(
          checkBuild(
            drawn as RecordedElement[],
            built as unknown as RecordedElement[],
            layers
          )
        ),
        "No differences. 2 of 2 layers found in the build (100%)."
      );
    });

    it.each([24, 1440])("finds the picture it lacks, %i px wide", (width) => {
      const said = checkText(
        checkBuild(page(true, true, width), page(false, false, width), layers)
      );
      assert.include(said, "1. *Hero* (hero) is missing");
    });

    it("finds what an empty build lacks", () => {
      const said = checkText(
        checkBuild(
          page(true, true, 1440),
          page(false, false).slice(0, 1),
          layers
        )
      );
      assert.include(said, "1. *Holder* (holder) is missing");
    });
  });

  it("leaves the background of a page with no fill to the application", () => {
    const [page, ...rest] = statusPage(false, STATUS);
    const painted = [{ ...page, fill: "#ffffff" } as RecordedElement, ...rest];
    const check = checkBuild(statusPage(true, STATUS), painted, STATUS_LAYERS);
    assert.deepStrictEqual(check.differences, [], checkText(check));
  });

  it("finds a page's own fill changed in the build", () => {
    const filled = (ids: boolean, fill: string) => {
      const [page, ...rest] = statusPage(ids, STATUS);
      return [{ ...page, fill } as RecordedElement, ...rest];
    };
    const check = checkBuild(
      filled(true, "#ffffff"),
      filled(false, "#111111"),
      STATUS_LAYERS
    );
    const [changed] = check.differences;
    assert.lengthOf(check.differences, 1, checkText(check));
    assert.strictEqual(changed?.what, "fill", checkText(check));
  });
});

const SHAPE = `url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 16 16%27%3E%3Cpath d=%27M2 2h12v12H2z%27/%3E%3C/svg%3E")`;
/** An icon 16 px square in one colour, a mask's file cutting it out of a fill. */
const masked = (colour: string, css = "") =>
  `<span role="img" data-ed-node="icon" style='flex:none;width:16px;height:16px;background:${colour};mask-image:${SHAPE};${css}'></span>`;
/** An icon 16 px square drawn inline: `attributes` on the drawing, `inside` its shapes. */
const inline = (attributes: string, inside: string) =>
  `<svg data-ed-node="icon" width="16" height="16" viewBox="0 0 16 16" ${attributes}>${inside}</svg>`;
const SQUARE = "M2 2h12v12H2z";
const CHEVRON = "M4 6l4 4 4-4";
const GREY = "#71717a";
const RED = "#dc2626";

const filled = (colour: string) =>
  inline("", `<path d="${SQUARE}" style="fill:${colour}"/>`);
const stroked = (colour: string) =>
  inline("", `<path d="${CHEVRON}" fill="none" stroke="${colour}"/>`);

/** The ways a build draws an icon inline in one colour. */
const INLINE: readonly (readonly [string, (colour: string) => string])[] = [
  ["its fill", filled],
  ["its stroke", stroked],
  [
    "its stroke, as wide as a value of its page works out",
    (c) =>
      inline(
        `style="color:${c}"`,
        `<path d="${CHEVRON}" fill="none" stroke="currentColor" style="stroke-width:calc(var(--stroke, 2) * 0.75)"/>`
      ),
  ],
  [
    "currentColor, as a stroke set on the drawing",
    (c) =>
      inline(
        `fill="none" stroke="currentColor" stroke-width="2" style="color:${c}"`,
        `<path d="${CHEVRON}"/><line x1="2" y1="14" x2="14" y2="14"/>`
      ),
  ],
  [
    "currentColor, as a fill",
    (c) =>
      `<span style="display:flex;color:${c}">${inline('fill="currentColor"', `<g><path d="${SQUARE}"/></g>`)}</span>`,
  ],
  [
    "lines, which have no inside to paint",
    (c) =>
      inline(
        `stroke="${c}"`,
        '<path d="M2 8h12"/><path d="M12 4 4 12M4 4l8 8"/><line x1="2" y1="2" x2="14" y2="14"/>'
      ),
  ],
  [
    "a colour and a lighter shade of it",
    (c) =>
      inline(
        `fill="${c}"`,
        `<path fill="color-mix(in srgb, ${c} 20%, transparent)" d="${SQUARE}"/><circle cx="8" cy="8" r="2"/>`
      ),
  ],
  [
    "a colour an opacity fades, as the mask's file may",
    (c) => inline(`fill="${c}"`, `<g opacity="0.75"><path d="${SQUARE}"/></g>`),
  ],
  [
    "a colour, beside shapes that are not seen",
    (c) =>
      inline(
        `fill="${c}"`,
        `<defs><clipPath id="cut"><rect width="16" height="16" fill="white"/></clipPath></defs><rect width="16" height="16" fill="none"/><rect width="16" height="16" fill="transparent"/><rect width="16" height="16" fill="white" fill-opacity="0.01"/><g style="display:none"><path fill="blue" d="${SQUARE}"/></g><path visibility="hidden" fill="blue" d="${SQUARE}"/><g clip-path="url(#cut)"><path d="${SQUARE}"/></g>`
      ),
  ],
];
/** Drawings with no one colour that is read. */
const UNREAD: readonly (readonly [string, string])[] = [
  [
    "a drawing in two colours",
    inline(
      "",
      `<path fill="${GREY}" d="${SQUARE}"/><circle fill="${RED}" cx="8" cy="8" r="3"/>`
    ),
  ],
  [
    "a drawing in a gradient",
    inline(
      "",
      `<linearGradient id="fade"><stop stop-color="${RED}"/></linearGradient><path fill="url(#fade)" d="${SQUARE}"/>`
    ),
  ],
  [
    "a drawing of a shape from elsewhere",
    inline(
      `fill="${RED}"`,
      `<symbol id="shape" viewBox="0 0 16 16"><path d="${SQUARE}"/></symbol><use href="#shape"/>`
    ),
  ],
  [
    "an icon its styles draw",
    '<span class="drawn" style="flex:none;width:16px;height:16px"><style>.drawn::before{content:"";display:block;height:16px;background:red}</style></span>',
  ],
  [
    "an image",
    `<img alt="" width="16" height="16" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">`,
  ],
];

describe.skipIf(CHROME === undefined)("the colour of an icon", () => {
  /** What is listed of an icon beside a field, once every layer is found. */
  const listed = async (drawn: string, built: string) => {
    const [score, ...lines] = await against(
      boxed(BARE + drawn),
      unnamed(boxed(BARE + built))
    );
    return score?.includes("5 of 5 layers found") ? lines : [score, ...lines];
  };

  it.each(INLINE)(
    "is the design's, drawn by a mask, where the build draws it inline by %s",
    async (_, built) => {
      assert.deepStrictEqual(await listed(masked(GREY), built(GREY)), []);
      assert.deepStrictEqual(await listed(masked(GREY), built(RED)), [
        "1. *Icon* (icon): colour #71717a → #dc2626",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each(INLINE)(
    "is the design's, drawn inline by %s, where the build draws it by a mask",
    async (_, drawn) => {
      assert.deepStrictEqual(await listed(drawn(GREY), masked(GREY)), []);
      assert.deepStrictEqual(await listed(drawn(GREY), masked(RED)), [
        "1. *Icon* (icon): colour #71717a → #dc2626",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is compared where both draw it inline",
    async () => {
      assert.deepStrictEqual(await listed(filled(GREY), stroked(GREY)), []);
      assert.deepStrictEqual(await listed(filled(GREY), stroked(RED)), [
        "1. *Icon* (icon): colour #71717a → #dc2626",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is the fill, with its corners, where both draw it by a mask",
    async () => {
      assert.deepStrictEqual(await listed(masked(GREY), masked(GREY)), []);
      assert.deepStrictEqual(
        await listed(masked(GREY), masked(RED, "border-radius:4px")),
        [
          "1. *Icon* (icon): fill #71717a → #dc2626",
          "2. *Icon* (icon): radius 0 → 4",
        ]
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "in the drawing",
      inline(
        `fill="${GREY}" style="background:${GREY}"`,
        `<path d="${SQUARE}"/>`
      ),
    ],
    [
      "in an element around the drawing",
      `<span style="display:flex;background:${GREY}">${inline(`fill="${GREY}"`, `<path d="${SQUARE}"/>`)}</span>`,
    ],
    [
      "in an element around a mask",
      `<span style="display:flex;background:${GREY}">${masked(GREY)}</span>`,
    ],
  ])(
    "is not a filled square the build puts behind it, %s",
    async (_, built) => {
      assert.deepStrictEqual(await listed(masked(GREY), built), [
        "1. *Icon* (icon): fill none → #71717a",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each(UNREAD)(
    "is not compared with %s",
    async (_, picture) => {
      assert.deepStrictEqual(await listed(masked(GREY), picture), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not compared where the design draws it in a gradient",
    async () => {
      const drawn = masked("linear-gradient(red, blue)");
      assert.deepStrictEqual(await listed(drawn, filled(GREY)), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["has no shapes", inline("", "")],
    [
      "paints none of its shapes",
      inline('fill="none"', `<path d="${CHEVRON}"/>`),
    ],
  ])(
    "is lost in a drawing that %s",
    async (_, built) => {
      assert.deepStrictEqual(await listed(masked(GREY), built), [
        "1. *Icon* (icon): colour #71717a → none",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is read beside an HTML element a script put in the drawing",
    async () => {
      const built = `${filled(GREY)}<style onload="this.previousElementSibling.append(document.createElement('path'))"></style>`;
      assert.deepStrictEqual(await listed(masked(GREY), built), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is a fill the build lost where it draws no icon",
    async () => {
      const empty = '<span style="flex:none;width:16px;height:16px"></span>';
      assert.deepStrictEqual(await listed(masked(GREY), empty), [
        "1. *Icon* (icon): fill #71717a → none",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "a box a mask only fades",
      "span",
      "linear-gradient(#000, transparent)",
      "",
    ],
    [
      "a box that holds something",
      "span",
      SHAPE,
      `<i style="width:8px;height:8px;background:${RED}"></i>`,
    ],
    ["the backdrop of an image", "img", SHAPE, ""],
  ])(
    "is not the fill of %s",
    async (_, tag, mask, inside) => {
      const drawn = `<${tag} data-ed-node="icon" style='flex:none;display:flex;width:16px;height:16px;background:${GREY};mask-image:${mask}'>${inside}`;
      const records = await recordedWith(drawn);
      const drawnIcon = records.find((e) => e.id === "icon");
      assert.strictEqual(drawnIcon?.fill, GREY);
      assert.strictEqual(drawnIcon?.cutOut, undefined);
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)("a page with something over it", () => {
  const PLAIN = "margin:0;font:400 16px/24px sans-serif";
  const COLUMN = "display:flex;flex-direction:column;gap:16px";
  const WHITE = "background:#ffffff";
  const FILLS = "min-height:100vh;box-sizing:border-box";
  /** What the page says, its layers named on the design's side. */
  const words = (ids: boolean) => {
    const id = (name: string) => (ids ? `data-ed-node="${name}"` : "");
    return `<h1 ${id("title")} style="margin:0;font:700 24px/32px sans-serif">Moorings</h1><p ${id("hint")} style="${PLAIN}">Boats in and out.</p><div ${id("card")} style="border:1px solid #d4d4d8;padding:16px"><p ${id("berth")} style="${PLAIN}">Berth 4 is free</p></div>`;
  };
  const layers: DesignLayers = {
    berth: { name: "Berth", type: "text" },
    card: { name: "Card", type: "column", width: "fill" },
    column: { name: "Column", type: "column", width: 890 },
  };
  const drawnPage = `<body style="margin:0"><div class="ed-host" data-ed-node="root" style="box-sizing:border-box;width:1440px;height:900px;padding:24px 275px;${WHITE}"><div data-ed-node="column" style="${COLUMN}">${words(true)}</div></div></body>`;
  const fixed = (css: string, text: string) =>
    `<div style="position:fixed;padding:12px;background:#111111;color:#ffffff;${css}"><p style="${PLAIN}">${text}</p></div>`;
  const BAR = fixed("left:0;right:0;bottom:0", "We use cookies");
  const CHAT = fixed("right:24px;bottom:24px", "Chat with us");
  const PANEL = fixed(
    "right:24px;bottom:24px;height:500px;width:336px",
    "How can we help?"
  );
  const DRAWER = fixed("right:0;top:0;bottom:0;width:376px", "Your basket");
  interface Styles {
    readonly app?: string;
    readonly body?: string;
    readonly html?: string;
    readonly main?: string;
  }
  /** The page built as an application draws it, read from its body, with `added` after its root. */
  const page = (
    added: string,
    { app = "padding:24px 0", body = "", html = "", main = "" }: Styles
  ) =>
    `<!doctype html><html style="${html}"><body class="ed-host" style="margin:0;${body}"><div style="${app}"><main style="max-width:890px;margin:0 auto;${COLUMN};${main}">${words(false)}</main></div>${added}</body></html>`;
  /** The differences listed of `built`, without their numbers and where an added text is. */
  const listed = async (built: string, drawn = drawnPage, as = layers) =>
    reported(
      await recorded(drawn, undefined),
      await recorded(built, undefined),
      as
    )
      .slice(1)
      .map((line) => line.slice(line.indexOf(" ") + 1).split(" (in ")[0] ?? "");
  const notDrawn = (text: string) => `Text "${text}" is not in the design`;
  const OVER = [
    ["We use cookies", BAR],
    ["Chat with us", CHAT],
    ["How can we help?", PANEL],
    ["Your basket", DRAWER],
  ] as const;
  /** What is listed of `built`, alone and with each of what may lie over it. */
  const listedUnder = (
    built: (added: string) => string,
    drawn: string = drawnPage
  ) =>
    Promise.all(
      ["", ...OVER.map(([, added]) => added)].map((added) =>
        listed(built(added), drawn)
      )
    );
  /** `lines` listed alone and, after the one text that is added, with each. */
  const under = (lines: readonly string[]) => [
    lines,
    ...OVER.map(([text]) => [notDrawn(text), ...lines]),
  ];

  const RIGHT: readonly (readonly [string, Styles])[] = [
    ["its fill on html", { html: WHITE }],
    ["its fill on body", { body: WHITE }],
    [
      "its fill and its padding on body",
      { app: "", body: `${WHITE};padding:24px 0` },
    ],
    [
      "its fill on an element that fills the window",
      { app: `${WHITE};${FILLS};padding:24px 0` },
    ],
    [
      "its top inset a margin",
      { app: "", body: WHITE, main: "margin-top:24px" },
    ],
    [
      "its top inset the body's margin, its fill on html and on body",
      { app: "", body: `${WHITE};margin:24px 0`, html: WHITE },
    ],
    [
      "its fill on a body longer than the window and than what it holds",
      { body: `${WHITE};min-height:2000px` },
    ],
    [
      "its fill on such a body, around an element that fills the window",
      {
        app: `${FILLS};padding:24px 0`,
        body: `${WHITE};min-height:2000px`,
      },
    ],
  ];
  it.each(RIGHT)(
    "has nothing listed but what was added, %s",
    async (_, styles) => {
      const said = await listedUnder((added) => page(added, styles));
      assert.deepStrictEqual(said, under([]));
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "in an empty element at the end of the page",
      "Chat with us",
      `<div><div>${CHAT}</div></div>`,
    ],
    [
      "an open dialog after the page",
      "Subscribe",
      `<dialog open><p style="${PLAIN}">Subscribe</p></dialog>`,
    ],
    [
      "a menu that hangs under the page",
      "Rename",
      `<div style="position:absolute;width:200px"><p style="${PLAIN}">Rename</p></div>`,
    ],
  ])(
    "has nothing listed but what was added, %s",
    async (_, text, added) => {
      const said = await listed(page(added, { body: WHITE }));
      assert.deepStrictEqual(said, [notDrawn(text)]);
    },
    BROWSER_TIMEOUT
  );

  it.each<[string, string, Styles]>([
    ["none", "", {}],
    ["#f4f4f5", "", { body: "background:#f4f4f5" }],
    [
      "#f4f4f5",
      ", longer than the window",
      { body: "background:#f4f4f5;min-height:2000px" },
    ],
  ])(
    "has its fill listed once where the build's is %s%s",
    async (built, _, styles) => {
      const said = await listedUnder((added) => page(added, styles));
      const lines = [`*Page* (root): fill #ffffff → ${built}`];
      assert.deepStrictEqual(said, under(lines));
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not a short element at the top of a longer page, painted as the design's",
    async () => {
      const styles = {
        app: `${WHITE};padding:24px 0`,
        body: "background:#f4f4f5;min-height:2000px",
      };
      assert.deepStrictEqual(await listed(page("", styles)), [
        "*Page* (root): fill #ffffff → #f4f4f5",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "has each of its insets that moved listed once, with both values",
    async () => {
      const styles = {
        app: "padding:40px 0",
        body: WHITE,
        main: "margin-left:300px",
      };
      const said = await listedUnder((added) => page(added, styles));
      const lines = [
        "*Page* (root): inset top 24 → 40",
        "*Page* (root): inset left 275 → 300",
      ];
      assert.deepStrictEqual(said, under(lines));
    },
    BROWSER_TIMEOUT
  );

  it(
    "has no space listed that is as the design's",
    async () => {
      // The column at the left of the page: the space at its right is the page's own.
      const styles = { body: WHITE, main: "margin-left:24px;max-width:890px" };
      const said = await listedUnder(
        (added) => page(added, styles),
        drawnPage.replace("24px 275px", "24px 526px 24px 24px")
      );
      assert.deepStrictEqual(said, under([]));
    },
    BROWSER_TIMEOUT
  );

  it(
    "has a space listed as its own, whatever is over it",
    async () => {
      // Longer than the window, and without the space at its top.
      const long = (html: string) =>
        html.replace("padding:16px", "padding:16px;height:1400px");
      const said = await listedUnder(
        (added) => long(page(added, { app: "", body: WHITE })),
        long(drawnPage.replace("height:900px", "min-height:900px"))
      );
      assert.deepStrictEqual(said, under(["*Page* (root): inset top 24 → 0"]));
    },
    BROWSER_TIMEOUT
  );

  const SHELL = "background:#18181b;color:#ffffff";
  const quay = (tag: string, css: string) =>
    `<${tag} style="box-sizing:border-box;${SHELL};${css}"><p style="${PLAIN}">Quay</p></${tag}>`;
  const RAIL = quay("nav", "flex:none;width:240px");
  const FIXED_RAIL = "position:fixed;left:0;top:0;bottom:0;width:256px";
  const ROW = "display:flex;min-height:100vh";
  // What an application draws around its page, what holds both, the page's own box in it, and
  // the lines of the page itself: its column is centred in what is left of the window.
  const AROUND: readonly (readonly [
    string,
    { around: string; before: string; box: string; lines: string[] },
  ])[] = [
    [
      "a bar on top",
      { around: "", before: quay("header", "height:72px"), box: "", lines: [] },
    ],
    [
      "a fixed bar",
      {
        around: "",
        before: quay(
          "header",
          "position:fixed;left:0;right:0;top:0;height:72px"
        ),
        box: "position:relative;top:72px",
        lines: [],
      },
    ],
    [
      "a sidebar",
      {
        around: ROW,
        before: RAIL,
        box: "",
        lines: ["*Page* (root): inset left 275 → 155"],
      },
    ],
    [
      "a sidebar and a margin",
      {
        around: ROW,
        before: RAIL,
        box: "margin:8px 8px 8px 0;border-radius:12px",
        lines: [
          "*Page* (root): radius 0 → 12",
          "*Page* (root): inset left 275 → 151",
        ],
      },
    ],
    [
      "a fixed sidebar and a margin",
      {
        around: "display:flow-root",
        before: quay("nav", FIXED_RAIL),
        box: "margin:8px 8px 8px 256px;border-radius:12px",
        lines: [
          "*Page* (root): radius 0 → 12",
          "*Page* (root): inset left 275 → 143",
        ],
      },
    ],
    [
      "a floating sidebar and a gutter",
      {
        around: "display:flow-root",
        before: quay(
          "nav",
          "position:fixed;left:16px;top:16px;bottom:16px;width:240px"
        ),
        box: "margin-left:288px",
        lines: ["*Page* (root): inset left 275 → 131"],
      },
    ],
    [
      "short links beside it",
      {
        around: "display:flow-root",
        before: quay(
          "nav",
          "position:fixed;left:0;top:0;height:120px;width:240px"
        ),
        box: "margin-left:240px",
        lines: ["*Page* (root): inset left 275 → 155"],
      },
    ],
    [
      "a footer held at the bottom",
      {
        around:
          "position:relative;box-sizing:border-box;min-height:100vh;padding-bottom:72px",
        before: quay(
          "footer",
          "position:absolute;left:0;right:0;bottom:0;height:72px"
        ),
        box: "min-height:0",
        lines: [],
      },
    ],
    [
      "a sidebar on both sides",
      {
        around: ROW,
        before: `${RAIL}${quay("nav", "flex:none;order:1;width:240px")}`,
        box: "",
        lines: ["*Page* (root): inset left 275 → 35"],
      },
    ],
  ];
  const PAPERS = ["#e4e4e7", "#ffffff"] as const;
  it.each(
    AROUND.flatMap(([what, frame]) =>
      PAPERS.map((paper) => [what, paper, frame] as const)
    )
  )(
    "is not the application around it, with %s on %s",
    async (_, paper, { around, before, box, lines }) => {
      const framed = (added: string) =>
        `<!doctype html><body class="ed-host" style="margin:0;background:${paper}"><div style="${around}">${before}<div style="flex:1;box-sizing:border-box;min-height:828px;padding:24px 0;${WHITE};${box}"><main style="max-width:890px;margin:0 auto;${COLUMN}">${words(false)}</main></div></div>${added}</body>`;
      const said = await Promise.all(["", CHAT].map((a) => listed(framed(a))));
      assert.deepStrictEqual(
        said.map((all) => all.filter((line) => !line.startsWith("Text"))),
        [lines, lines]
      );
      assert.include(said[0] ?? [], notDrawn("Quay"));
      assert.include(said[1] ?? [], notDrawn("Chat with us"));
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "a border of its own",
      { body: `${WHITE};border:4px solid #dc2626` },
      ["*Page* (root): border none → 4 #dc2626"],
    ],
    [
      "a fill over the page's",
      { body: `${WHITE};margin:32px`, html: "background:#e4e4e7" },
      ["*Page* (root): inset left 275 → 243"],
    ],
  ])(
    "is the body where that is a box of its own, with %s",
    async (_, styles, lines) => {
      assert.deepStrictEqual(await listed(page("", styles)), lines);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is the window it scrolls in, longer than that",
    async () => {
      const long = (html: string) =>
        html.replace("padding:16px", "padding:16px;height:1400px");
      const drawn = long(drawnPage.replace("height:900px", "min-height:900px"));
      const said = (styles: Styles) =>
        listedUnder((added) => long(page(added, styles)), drawn);
      const scrolls = "box-sizing:border-box;height:100vh;overflow:auto";
      assert.deepStrictEqual(
        await said({ app: `${scrolls};padding:24px 0`, body: WHITE }),
        under([])
      );
      const main = "padding:24px 0";
      assert.deepStrictEqual(
        await said({ app: scrolls, body: WHITE, main }),
        under([])
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["in the page's flow", ""],
    ["in an element out of it", "position:absolute;inset:0;overflow:auto"],
  ])(
    "is as tall as the window it is held to and longer than that, %s",
    async (_, app) => {
      const long = (html: string) =>
        html.replace("padding:16px", "padding:16px;height:1400px");
      const drawn = long(drawnPage.replace("height:900px", "min-height:900px"));
      const styles = {
        app,
        body: `${WHITE};height:100%`,
        html: "height:100%",
        main: "padding:24px 0",
      };
      assert.deepStrictEqual(
        await listedUnder((added) => long(page(added, styles)), drawn),
        under([])
      );
    },
    BROWSER_TIMEOUT
  );

  it(
    "is the one painted in an application's frame held to the window's height",
    async () => {
      const long = (html: string) =>
        html.replace("padding:16px", "padding:16px;height:1400px");
      const drawn = long(drawnPage.replace("height:900px", "min-height:900px"));
      const railIcon = `<div style="height:24px;margin:16px;width:24px;background:#71717a"></div>`;
      const framed = (added: string) =>
        long(
          `<!doctype html><body class="ed-host" style="margin:0"><div style="display:flex;height:100vh;background:#e4e4e7"><div style="width:56px">${railIcon}</div><div style="flex:1;overflow:auto"><div style="padding:24px 0;${WHITE}"><main style="max-width:890px;margin:0 auto;${COLUMN}">${words(false)}</main></div></div></div>${added}</body>`
        );
      // The page is as much narrower as the rail is wide, and its column is centred in it.
      assert.deepStrictEqual(
        await listedUnder(framed, drawn),
        under(["*Page* (root): inset left 275 → 247"])
      );
    },
    BROWSER_TIMEOUT
  );

  describe("in the frame of an application", () => {
    const pageOf = (css = "") =>
      `<body style="margin:0"><div class="ed-host" data-ed-node="root" style="box-sizing:border-box;width:1440px;min-height:900px;padding:24px;${WHITE}"><div data-ed-node="column" style="${COLUMN};${css}">${words(true)}</div></div></body>`;
    const FILLED: DesignLayers = {
      ...layers,
      column: { name: "Column", type: "column", width: "fill" },
    };
    const listedIn = (built: string, pageDrawn: string) =>
      listed(built, pageDrawn, FILLED);
    const lengthened = (html: string) =>
      html.replace("#d4d4d8;", "#d4d4d8;height:1400px;");
    const MARK = `<div style="flex:none;height:24px;width:24px;background:#71717a"></div>`;
    const PAPER = "background:#e4e4e7";
    const strip = (css: string, inside: string) =>
      `<div style="box-sizing:border-box;flex:none;padding:16px;${css}">${inside}</div>`;
    const rail = (inside: string) => strip("width:56px", inside);
    const bar = (inside: string) => strip("height:56px", inside);
    /** The page's own box in the frame, painted and padded as `css` says. */
    const own = (css: string, column = "") =>
      `<div style="box-sizing:border-box;flex:1;min-height:100%;padding:24px;${css}"><main style="${COLUMN};${column}">${words(false)}</main></div>`;
    const shell = (css: string, inside: string) =>
      `<!doctype html><body class="ed-host" style="margin:0"><div style="display:flex;${css}">${inside}</div></body>`;
    const COLUMNS = "flex-direction:column";
    const HELD = "height:100vh";
    const scroller = (inside: string) =>
      `<div style="flex:1;overflow:auto">${inside}</div>`;
    type Framed = (inside: string, page: string, paper?: string) => string;
    const FRAMES: readonly (readonly [string, Framed])[] = [
      [
        "a rail",
        (inside, main, paper = PAPER) =>
          shell(`${HELD};${paper}`, rail(inside) + main),
      ],
      [
        "a rail beside what scrolls",
        (inside, main, paper = PAPER) =>
          shell(`${HELD};${paper}`, rail(inside) + scroller(main)),
      ],
      [
        "a rail on the right",
        (inside, main, paper = PAPER) =>
          shell(`min-height:100vh;${paper}`, main + rail(inside)),
      ],
      [
        "a header",
        (inside, main, paper = PAPER) =>
          shell(`${COLUMNS};min-height:100vh;${paper}`, bar(inside) + main),
      ],
      [
        "a header above what scrolls",
        (inside, main, paper = PAPER) =>
          shell(`${COLUMNS};${HELD};${paper}`, bar(inside) + scroller(main)),
      ],
      [
        "a footer",
        (inside, main, paper = PAPER) =>
          shell(`${COLUMNS};min-height:100vh;${paper}`, main + bar(inside)),
      ],
      [
        "a rail held to the window beside a longer page",
        (inside, main, paper = PAPER) =>
          `<!doctype html><body class="ed-host" style="margin:0;${paper}">${strip("position:fixed;left:0;top:0;bottom:0;width:56px", inside)}<div style="margin-left:56px;height:100vh">${main}</div></body>`,
      ],
      [
        "a header and a rail",
        (inside, main, paper = PAPER) =>
          shell(
            `${COLUMNS};min-height:100vh;${paper}`,
            `${bar(inside)}<div style="display:flex;flex:1">${rail(inside)}${main}</div>`
          ),
      ],
    ];
    /** What is listed with nothing in the frame, with an icon in it, and beside a longer page. */
    const ofPage = async (
      framed: Framed,
      main: string,
      { paper = PAPER, pageDrawn = pageOf() } = {}
    ) => {
      const said = async (inside: string, isLong: boolean) => {
        const long = isLong ? lengthened : (html: string) => html;
        return await listedIn(
          long(framed(inside, main, paper)),
          long(pageDrawn)
        );
      };
      return {
        empty: await said("", false),
        marked: await said(MARK, false),
        tall: await said(MARK, true),
      };
    };
    const inAll = (lines: readonly string[]) => ({
      empty: lines,
      marked: lines,
      tall: lines,
    });

    it.each(FRAMES)(
      "is what is inside it, with nothing listed, with %s without words",
      async (_, framed) => {
        assert.deepStrictEqual(await ofPage(framed, own(WHITE)), inAll([]));
      },
      BROWSER_TIMEOUT
    );

    it.each(FRAMES)(
      "has its own fill and its own inset listed once, with %s without words",
      async (_, framed) => {
        assert.deepStrictEqual(
          await ofPage(framed, own("background:#fef3c7")),
          inAll(["*Page* (root): fill #ffffff → #fef3c7"])
        );
        const moved = ["*Page* (root): inset left 24 → 32"];
        const wrong = await ofPage(framed, own(`${WHITE};padding-left:32px`));
        assert.deepStrictEqual([wrong.empty, wrong.marked], [moved, moved]);
      },
      BROWSER_TIMEOUT
    );

    // Between a header and a rail, a longer page has it listed under the column it makes narrower.
    it.each(FRAMES.slice(0, -1))(
      "has its own inset listed where it is longer than the window, with %s without words",
      async (_, framed) => {
        const wrong = await ofPage(framed, own(`${WHITE};padding-left:32px`));
        assert.deepStrictEqual(wrong.tall, [
          "*Page* (root): inset left 24 → 32",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each(FRAMES)(
      "has a fill it does not show listed, and not the paper's, beside an icon, with %s",
      async (_, framed) => {
        const unfilled = await ofPage(framed, own(""));
        const lines = ["*Page* (root): fill #ffffff → none"];
        assert.deepStrictEqual(
          [unfilled.marked, unfilled.tall],
          [lines, lines]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each(FRAMES)(
      "is what is beside an icon on paper of its own colour, with %s",
      async (_, framed) => {
        const { marked, tall } = await ofPage(framed, own(WHITE), {
          paper: WHITE,
        });
        assert.deepStrictEqual([marked, tall], [[], []]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["no words", bar(MARK), []],
      ["words", bar(`<p style="${PLAIN}">Quay</p>`), [notDrawn("Quay")]],
    ])(
      "is in the colour of the paper it lets through, under a header with %s",
      async (_, header, added) => {
        const built = (paper: string) =>
          `<!doctype html><body class="ed-host" style="margin:0;${paper}">${header}${own("")}</body>`;
        assert.deepStrictEqual(await listedIn(built(WHITE), pageOf()), added);
        assert.deepStrictEqual(await listedIn(built(PAPER), pageOf()), [
          ...added,
          "*Page* (root): fill #ffffff → none",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is all that is beside a rail without words, whatever it leaves around its words",
      async () => {
        const wide = pageOf().replace("padding:24px", "padding:24px 80px");
        const beside: Framed = (inside, main, paper = PAPER) =>
          shell(`${HELD};${paper}`, rail(inside) + main);
        assert.deepStrictEqual(
          await ofPage(beside, own(WHITE), { pageDrawn: wide }),
          inAll(["*Page* (root): inset left 80 → 24"])
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is the box set a little in from the window, with its corners listed",
      async () => {
        const inset = own(
          `${WHITE};margin:8px;border-radius:12px;min-height:0`
        );
        const lines = ["*Page* (root): radius 0 → 12"];
        const beside: Framed = (inside, main) =>
          shell(`min-height:100vh;${PAPER}`, rail(inside) + main);
        assert.deepStrictEqual(await ofPage(beside, inset), inAll(lines));
        const alone: Framed = (_, main) =>
          shell(`min-height:100vh;${PAPER}`, main);
        assert.deepStrictEqual(await ofPage(alone, inset), inAll(lines));
      },
      BROWSER_TIMEOUT
    );

    it(
      "is the paper where a card in the page's own colour is on it, its wrong fill listed",
      async () => {
        const inWhite = `padding:16px;${WHITE}`;
        const cards = pageOf(inWhite);
        const fill = "*Page* (root): fill #ffffff → #e4e4e7";
        const alone = shell(
          `min-height:100vh;box-sizing:border-box;padding:24px;${PAPER}`,
          `<main style="flex:1;${COLUMN};${inWhite}">${words(false)}</main>`
        );
        assert.deepStrictEqual(await listedIn(alone, cards), [fill]);
        // The design's own strip of icons over the card is no application's bar.
        const icons = (id: string) =>
          `<div ${id} style="height:24px;width:24px;background:#71717a"></div>`;
        const strips = (id: string) =>
          `<div style="padding-bottom:16px">${icons(id)}</div>`;
        const withStrip = cards.replace(
          '<div data-ed-node="column"',
          `${strips('data-ed-node="mark"')}<div data-ed-node="column"`
        );
        const built = shell(
          `${COLUMNS};min-height:100vh;box-sizing:border-box;padding:24px;${PAPER}`,
          `${strips("")}<main style="flex:1;${COLUMN};${inWhite}">${words(false)}</main>`
        );
        assert.deepStrictEqual(await listedIn(built, withStrip), [fill]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["rail", "", "width:56px"],
      ["bar", COLUMNS, "height:56px"],
    ])(
      "is all of it where the design's page draws the %s itself",
      async (_, css, part) => {
        const both = (id: string, inside: string) =>
          `<div style="display:flex;min-height:900px;${css}"><div ${id} style="flex:none;background:#18181b;${part}"></div><div style="box-sizing:border-box;flex:1;padding:24px"><div style="${COLUMN}">${inside}</div></div></div>`;
        const pageDrawn = `<body style="margin:0"><div class="ed-host" data-ed-node="root" style="width:1440px;${WHITE}">${both('data-ed-node="mark"', words(true))}</div></body>`;
        const built = (fill: string) =>
          `<!doctype html><body class="ed-host" style="margin:0;${fill}">${both("", words(false))}</body>`;
        assert.deepStrictEqual(await listedIn(built(WHITE), pageDrawn), []);
        assert.deepStrictEqual(await listedIn(built(PAPER), pageDrawn), [
          "*Page* (root): fill #ffffff → #e4e4e7",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each(FRAMES)(
      "has an icon it lost beside its words listed once, with %s without words",
      async (_, framed) => {
        // Much larger than the frame's icon, which would else stand for it.
        const lost = `<div data-ed-node="mark" style="flex:none;height:64px;width:64px;background:#71717a"></div>`;
        const beside = (first: string, column: string) =>
          `<div style="display:flex;gap:16px">${first}${column}</div>`;
        const pageDrawn = `<body style="margin:0"><div class="ed-host" data-ed-node="root" style="box-sizing:border-box;width:1440px;min-height:900px;padding:24px;${WHITE}">${beside(lost, `<div style="flex:1;${COLUMN}">${words(true)}</div>`)}</div></body>`;
        const main = `<div style="box-sizing:border-box;flex:1;min-height:100%;padding:24px;${WHITE}">${beside("", `<main style="flex:1;${COLUMN}">${words(false)}</main>`)}</div>`;
        const said = await Promise.all(
          ["", MARK].map((inside) =>
            listed(framed(inside, main), pageDrawn, {
              ...layers,
              mark: { name: "Mark", type: "column" },
            })
          )
        );
        const lines = [
          "*Mark* (mark) is missing",
          "  - follows from it: *Page* (root): inset left 104 → 24",
        ];
        assert.deepStrictEqual(said, [lines, lines]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is all of it where the design draws a bar of icons itself, below a picture",
      async () => {
        const box = (id: string, look: string, inside = "") =>
          `<div ${id} style="${look}">${inside}</div>`;
        const both = (at: readonly string[], inside: string, tabs: string) =>
          [
            box(
              "",
              "flex:1;padding:24px",
              `<div style="${COLUMN}">${inside}</div>${box(at[0] ?? "", "margin-top:16px;height:200px;width:300px;background:#2563eb")}`
            ),
            box(
              at[1] ?? "",
              `display:flex;padding:16px;${tabs}`,
              box(at[2] ?? "", "height:24px;width:24px;background:#71717a")
            ),
          ].join("");
        const css =
          "display:flex;flex-direction:column;width:390px;height:844px";
        const ids = ["picture", "tabs", "mark"];
        const tone = "background:#f4f4f5";
        const pageDrawn = `<body style="margin:0"><div class="ed-host" data-ed-node="root" style="${css};${WHITE}">${both(
          ids.map((id) => `data-ed-node="${id}"`),
          words(true),
          tone
        )}</div></body>`;
        const named: DesignLayers = {
          ...layers,
          mark: { name: "Mark", type: "column" },
          picture: { name: "Picture", type: "column" },
          tabs: { name: "Tabs", type: "row", width: "fill" },
        };
        const said = (paper: string, tabs: string) =>
          listed(
            `<!doctype html><body class="ed-host" style="margin:0;${paper}"><div style="${css}">${both([], words(false), tabs)}</div></body>`,
            pageDrawn,
            named
          );
        assert.deepStrictEqual(await said(WHITE, tone), []);
        assert.deepStrictEqual(await said(PAPER, tone), [
          "*Page* (root): fill #ffffff → #e4e4e7",
        ]);
        assert.deepStrictEqual(await said(WHITE, "background:#18181b"), [
          "*Tabs* (tabs): fill #f4f4f5 → #18181b",
        ]);
      },
      BROWSER_TIMEOUT
    );

    /** Of the design (`id`) or of the build, which gives its space to other elements. */
    type Drawn = (id: (name: string) => string) => string;
    const ROOT = "display:flex;flex-direction:column;box-sizing:border-box";
    const ADD =
      "box-sizing:border-box;height:56px;width:56px;border-radius:28px;background:#2563eb";
    const CARD = `box-sizing:border-box;padding:16px;border:1px solid #e4e4e7;border-radius:12px;${WHITE};${COLUMN}`;
    const text = (id: (name: string) => string) => words(id("") !== "");
    const photos = (id: (name: string) => string) =>
      `<div ${id("photos")} style="display:flex;gap:16px">${"<i style='height:120px;width:90px;background:#0d9488'></i>".repeat(3)}</div>`;
    const OWN: readonly (readonly [string, string, Drawn, Drawn])[] = [
      [
        "a row of pictures below its words",
        "padding:24px;gap:24px",
        (id) => `<div style="${COLUMN};flex:1">${text(id)}</div>${photos(id)}`,
        (id) =>
          `<div style="${COLUMN};flex:1;padding:24px 24px 0">${text(id)}</div><div style="padding:24px">${photos(id)}</div>`,
      ],
      [
        "a card and a button below it",
        "padding:16px;justify-content:space-between",
        (id) =>
          `<div ${id("card")} style="${CARD}">${text(id)}</div><div ${id("add")} style="align-self:flex-end;${ADD}"></div>`,
        (id) =>
          `<div style="${ROOT};flex:1;padding:16px;justify-content:space-between"><div style="${CARD}">${text(id)}</div><div style="align-self:flex-end;${ADD}"></div></div>`,
      ],
      [
        "a button that the build has in a bar",
        "padding:16px",
        (id) =>
          `<div style="${COLUMN};flex:1">${text(id)}</div><div ${id("add")} style="align-self:flex-end;${ADD}"></div>`,
        (id) =>
          `<div style="${COLUMN};flex:1;padding:16px 16px 0">${text(id)}</div><div style="display:flex;justify-content:flex-end;padding:0 16px 16px"><div style="${ADD}"></div></div>`,
      ],
      [
        "a card close to its edges",
        "padding:16px",
        (id) => `<div ${id("card")} style="${CARD}">${text(id)}</div>`,
        (id) =>
          `<div style="padding:16px"><div style="${CARD}">${text(id)}</div></div>`,
      ],
    ];
    const onPage = async (
      css: string,
      drawn: Drawn,
      built: Drawn,
      paper: string
    ) => {
      const named = Object.fromEntries(
        ["photos", "card", "add", "back", "picture", "tabs"].map((name) => [
          name,
          { name, type: "column" as const },
        ])
      );
      const pageDrawn = `<body style="margin:0"><div class="ed-host" data-ed-node="root" style="${ROOT};width:1440px;min-height:900px;${css};${WHITE}">${drawn((name) => `data-ed-node="${name}"`)}</div></body>`;
      const pageBuilt = `<!doctype html><body class="ed-host" style="margin:0;${paper}"><div style="${ROOT};min-height:900px">${built(() => "")}</div></body>`;
      return await listed(pageBuilt, pageDrawn, { ...layers, ...named });
    };

    it.each(OWN)(
      "is all of it where the design draws %s itself",
      async (_, css, drawn, built) => {
        assert.deepStrictEqual(await onPage(css, drawn, built, WHITE), []);
        assert.deepStrictEqual(await onPage(css, drawn, built, PAPER), [
          "*Page* (root): fill #ffffff → #e4e4e7",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["twice as high", "height:112px;width:56px", 16],
      ["32 px off its place", "", 48],
    ])(
      "is all of it where the design's own button is %s",
      async (_, look, room) => {
        const both =
          (space: number, size: string, main: string): Drawn =>
          (id) =>
            `<div style="${COLUMN};flex:1;padding:16px;${main}">${text(id)}</div><div style="display:flex;justify-content:flex-end;padding:0 ${space}px ${space}px"><div ${id("add")} style="${ADD};${size}"></div></div>`;
        const lines = await onPage(
          "",
          both(16, "", ""),
          both(room, look, WHITE),
          PAPER
        );
        assert.include(lines, "*Page* (root): fill #ffffff → #e4e4e7");
      },
      BROWSER_TIMEOUT
    );

    const rimmed = (px: number, inside: string) =>
      `<div style="box-sizing:border-box;flex:1;min-height:100%;padding:${px}px">${inside}</div>`;

    it.each([
      ["a rail", "", rail],
      ["a header", COLUMNS, bar],
    ] as const)(
      "is what is inside a thin rim of paper beside %s",
      async (_, css, beside) => {
        const built = shell(
          `min-height:100vh;${css};${PAPER}`,
          beside(MARK) + rimmed(8, own(WHITE))
        );
        assert.deepStrictEqual(await listedIn(built, pageOf()), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is all of it around a card whose thin rim is itself further in",
      async () => {
        const built = shell(PAPER, rimmed(24, rimmed(8, own(WHITE))));
        const lines = await listedIn(built, pageOf());
        assert.deepStrictEqual(lines, [
          "*Page* (root): fill #ffffff → #e4e4e7",
          "*Column* (column): inset top 0 → 32",
          "*Column* (column): inset left 0 → 32",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is all of it where the build draws more above the design's own bar of icons",
      async () => {
        const both =
          (look: string): Drawn =>
          (id) =>
            `<div style="${COLUMN};flex:1;padding:24px">${text(id)}<div style="${look}"><div ${id("picture")} style="height:120px;width:170px;background:#0d9488"></div></div><div style="${look}"></div></div><div ${id("tabs")} style="display:flex;padding:20px">${MARK}</div>`;
        const built = both("background:#d4d4d8;padding:8px;height:120px");
        const lines = await onPage("", both(""), built, PAPER);
        assert.include(lines, "*Page* (root): fill #ffffff → #e4e4e7");
        assert.notInclude(lines.join("\n"), "missing");
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["of another colour", MARK.replace("#71717a", "#2563eb")],
      ["that is just as drawn", MARK],
    ])(
      "is all of it where the build adds a mark %s as the design's own bar of icons has",
      async (_, added) => {
        const both =
          (main: string, more: string): Drawn =>
          (id) =>
            `<div style="${COLUMN};flex:1;padding:24px;${main}">${text(id)}${more}</div><div ${id("tabs")} style="display:flex;padding:20px">${MARK}</div>`;
        const lines = await onPage("", both("", ""), both(WHITE, added), PAPER);
        assert.include(lines, "*Page* (root): fill #ffffff → #e4e4e7");
        assert.notInclude(lines.join("\n"), "missing");
        assert.include(lines.join("\n"), "is not in the design");
      },
      BROWSER_TIMEOUT
    );

    it(
      "is all of it where the design's own button above it is in a bar of the build",
      async () => {
        const both =
          (look: string, main: string): Drawn =>
          (id) =>
            `<div ${id("back")} style="padding:16px;${look}">${MARK}</div><div style="${COLUMN};flex:1;padding:8px 16px;${main}">${text(id)}</div>`;
        const lines = await onPage(
          "",
          both("align-self:flex-start", ""),
          both("display:flex", WHITE),
          PAPER
        );
        assert.include(lines, "*Page* (root): fill #ffffff → #e4e4e7");
        assert.notInclude(lines.join("\n"), "missing");
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["a strip below it", COLUMNS, "height:120px"],
      ["a panel beside it", "", "width:320px"],
    ])(
      "is all of it where the build adds %s that holds nothing",
      async (_, css, size) => {
        const built = shell(
          `min-height:100vh;${css};${WHITE}`,
          `${own("")}<div style="flex:none;background:#cfe3d4;${size}"></div>`
        );
        const lines = await listedIn(built, pageOf());
        assert.include(lines[0], "fill #cfe3d4, is not in the design");
        assert.notInclude(lines.join("\n"), "fill #ffffff →");
      },
      BROWSER_TIMEOUT
    );

    it(
      "is below a picture that is alone above it",
      async () => {
        const logo = `<svg width="40" height="40" style="display:block;flex:none"><rect width="40" height="40" fill="#2563eb"/></svg>`;
        const built = shell(
          `${COLUMNS};min-height:100vh;${PAPER}`,
          logo + own(WHITE)
        );
        assert.deepStrictEqual(await listedIn(built, pageOf()), []);
      },
      BROWSER_TIMEOUT
    );

    it.each(FRAMES)(
      "is what is inside it where a layer that fills it has its space, with %s",
      async (_, framed) => {
        const spaced = "box-sizing:border-box;padding:24px";
        const pageDrawn = `<body style="margin:0"><div class="ed-host" data-ed-node="root" style="display:flex;width:1440px;min-height:900px;${WHITE}"><div data-ed-node="column" style="flex:1;${spaced}"><div style="${COLUMN}">${words(true)}</div></div></div></body>`;
        const main = `<div style="display:flex;flex:1;min-height:100%;${WHITE}"><main style="flex:1;${spaced}"><div style="${COLUMN}">${words(false)}</div></main></div>`;
        const { empty, marked } = await ofPage(framed, main, { pageDrawn });
        assert.deepStrictEqual([empty, marked], [[], []]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "has the fill of all of it listed where the design's own footer lost its words",
      async () => {
        const both = (inside: string, footer: string) =>
          `<div style="box-sizing:border-box;flex:1;padding:24px"><div style="${COLUMN}">${inside}</div></div><div style="box-sizing:border-box;height:56px;padding:16px;background:#18181b">${footer}</div>`;
        const css = "display:flex;flex-direction:column;min-height:900px";
        const lost = `<p data-ed-node="lost" style="${PLAIN}">Quay</p>`;
        const pageDrawn = `<body style="margin:0"><div class="ed-host" data-ed-node="root" style="${css};width:1440px;${WHITE}">${both(words(true), lost)}</div></body>`;
        const built = `<!doctype html><body class="ed-host" style="margin:0;background:#fef3c7"><div style="${css}">${both(words(false), "")}</div></body>`;
        const lines = await listed(built, pageDrawn, {
          ...layers,
          lost: { name: "Lost", type: "text" },
        });
        assert.include(lines, "*Page* (root): fill #ffffff → #fef3c7");
      },
      BROWSER_TIMEOUT
    );
  });

  it(
    "is found where it shows no words of its own",
    async () => {
      const box = (id: string) =>
        `<div ${id} style="height:100px;width:200px;background:#2563eb"></div>`;
      const drawn = `<body style="margin:0"><div class="ed-host" data-ed-node="root" style="box-sizing:border-box;width:1440px;height:900px;padding:24px;${WHITE}">${box('data-ed-node="card"')}</div></body>`;
      const built = (added: string) =>
        `<!doctype html><body class="ed-host" style="margin:0"><div style="${WHITE};${FILLS};padding:24px">${box("")}</div>${added}</body>`;
      assert.deepStrictEqual(await listed(built(""), drawn), []);
      assert.deepStrictEqual(await listed(built(CHAT), drawn), [
        notDrawn("Chat with us"),
      ]);
      // The page's fill is on its body, which holds a text below what fills the window.
      const longer = `<!doctype html><body class="ed-host" style="margin:0;${WHITE}"><div style="${FILLS};padding:24px">${box("")}</div><p style="${PLAIN}">Quay</p></body>`;
      assert.deepStrictEqual(await listed(longer, drawn), [notDrawn("Quay")]);
      // A band of another colour above a text covers a part of the page and is not the page.
      const banded = `<!doctype html><body class="ed-host" style="margin:0;min-height:1200px;${WHITE}"><div style="background:#f4f4f5;height:700px;padding:24px">${box("")}</div><p style="${PLAIN}">Quay</p></body>`;
      const lines = await listed(banded, drawn);
      assert.include(lines, notDrawn("Quay"));
      assert.notInclude(lines.join("\n"), "fill #ffffff →");
    },
    BROWSER_TIMEOUT
  );
});

describe.skipIf(CHROME === undefined)(
  "an icon that the styles of its button draw",
  () => {
    const CARET = "M4 6l4 4 4-4";
    const CROSS = "M2 2l12 12M14 2l-12 12";
    const INK = "#71717a";
    /** The address of an icon's file, `px` large and drawn in `ink`. */
    const fileOf = (d = CARET, { ink = INK, px = 16 } = {}) =>
      `url("data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="${px}" height="${px}"><path d="${d}" fill="none" stroke="${ink}"/></svg>`
      )}")`;
    const LOOK =
      "box-sizing:border-box;margin:0;border:1px solid #d4d4d8;border-radius:6px;padding:4px 10px;background-color:#fff;font:14px/20px sans-serif;color:#18181b";
    const ROW = `display:flex;align-items:center;gap:6px;${LOOK}`;
    const word = (text = "Sort", id = "") => `<span ${id}>${text}</span>`;
    const NAMED = word("Sort", 'data-ed-node="word"');
    /** The design's button: its word and its icon, each a layer. */
    const drawn = (inside = NAMED + DRAWING, css = "") =>
      `<div data-ed-node="button" style="${ROW};${css}">${inside}</div>`;
    /** A build's button, with rules for what its class draws. */
    const built = (rules: string, inside = "Sort") =>
      `<style>.sort{${ROW}}${rules}</style><button class="sort">${inside}</button>`;
    const LAYERS: DesignLayers = {
      button: { crossAlign: "center", name: "Sort", type: "row" },
      icon: { name: "Chevron", type: "icon" },
      word: { name: "Word", type: "text" },
    };
    const listed = async (
      build: string,
      design = drawn(),
      layers: DesignLayers = {}
    ) => {
      const lines = await against(design, build, { ...LAYERS, ...layers });
      return lines.slice(1);
    };
    const BOX = "content:'';flex:none;width:16px;height:16px";
    const mask = (d?: string, ink = INK) =>
      `background:${ink};mask:${fileOf(d)} center/contain no-repeat`;
    const image = (d?: string) =>
      `background:${fileOf(d)} center/contain no-repeat`;
    const PLACED =
      "position:relative;padding-right:32px}.sort::after{position:absolute;right:10px;top:50%;translate:0 -50%";
    const behind = (d?: string, at = "right 10px center/16px") =>
      `.sort{padding-right:32px;background:#fff ${fileOf(d)} ${at} no-repeat}`;
    const MISSING = "1. *Chevron* (icon) is missing";
    const IN_WORD =
      ".sort span:first-child{display:flex;align-items:center;gap:6px}";
    const OTHER = drawing('data-ed-node="cross"').replace(CARET, CROSS);
    const WITH_OTHER: DesignLayers = { cross: { name: "Cross", type: "icon" } };
    const WIDE = drawn(undefined, "width:200px;justify-content:space-between");
    /** A build's select, as wide as `WIDE`, with an image as its chevron. */
    const select = (file: string) =>
      `<style>select{appearance:none;${LOOK};width:200px;padding-right:32px;background:#fff ${file} right 10px center/16px no-repeat}</style><select><option>Sort</option></select>`;

    it.each([
      ["as a mask after it", `.sort::after{${BOX};${mask()}}`],
      ["as an image after it", `.sort::after{${BOX};${image()}}`],
      [
        "as what the box after it holds",
        `.sort::after{content:${fileOf()};height:16px}`,
      ],
      [
        "as one of a sheet of icons",
        `.sort::after{${BOX};background:${fileOf()} -32px 0/64px 16px no-repeat}`,
      ],
      ["placed by its offsets", `.sort{${PLACED};${BOX};${image()}}`],
      [
        "in the line of its words",
        `.sort{display:inline-block}.sort::after{${BOX};display:inline-block;vertical-align:-3px;margin-left:6px;${mask()}}`,
      ],
      ["as the background of the button", behind()],
    ])(
      "is found %s",
      async (_, rules) => {
        assert.deepStrictEqual(await listed(built(rules)), []);
        assert.deepStrictEqual(await listed(built(rules, word())), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found before its word",
      async () => {
        const before = `.sort::before{${BOX};${mask()}}`;
        assert.deepStrictEqual(
          await listed(built(before), drawn(DRAWING + NAMED)),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found on each side of its word",
      async () => {
        const both = `.sort::before{${BOX};${mask()}}.sort::after{${BOX};${image(CROSS)}}`;
        assert.deepStrictEqual(
          await listed(built(both), drawn(DRAWING + NAMED + OTHER), WITH_OTHER),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found where the word's own element draws it",
      async () => {
        const inWord = `${IN_WORD}.sort span::after{${BOX};${mask()}}`;
        assert.deepStrictEqual(await listed(built(inWord, word())), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found where its word and its button draw one each on one side",
      async () => {
        const two = `${IN_WORD}.sort span::after{${BOX};${mask()}}.sort::after{${BOX};${image(CROSS)}}`;
        assert.deepStrictEqual(
          await listed(
            built(two, word()),
            drawn(NAMED + DRAWING + OTHER),
            WITH_OTHER
          ),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found where the design has it in a frame of its own",
      async () => {
        const framed = `<div data-ed-node="frame" style="display:flex">${DRAWING}</div>`;
        assert.deepStrictEqual(
          await listed(
            built(`.sort::after{${BOX};${mask()}}`),
            drawn(NAMED + framed),
            { frame: { name: "Frame", type: "row" } }
          ),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["after", (words: string) => words + DRAWING],
      ["before", (words: string) => DRAWING + words],
    ])(
      "is found %s a title with a line of words under it",
      async (side, inside) => {
        const small = "font-size:12px;line-height:16px";
        const words = (title: string, line: string) =>
          `<div style="width:220px;text-align:left"><div ${title}>Sort</div><div ${line} style="${small}">Newest at the top of the list</div></div>`;
        const layers: DesignLayers = {
          line: { name: "Line", type: "text" },
          title: { name: "Title", type: "text" },
        };
        assert.deepStrictEqual(
          await listed(
            built(`.sort::${side}{${BOX};${mask()}}`, words("", "")),
            drawn(inside(words('data-ed-node="title"', 'data-ed-node="line"'))),
            layers
          ),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found between a name and a shorter count",
      async () => {
        const count = word("4", 'data-ed-node="count"');
        const name = "Sort by the date they were added";
        const inside = `${word(name, 'data-ed-node="word"')}${DRAWING}${count}`;
        const inWord = `${IN_WORD}.sort span:first-child::after{${BOX};${mask()}}`;
        assert.deepStrictEqual(
          await listed(
            built(inWord, `${word(name)}<i style="font-style:normal">4</i>`),
            drawn(inside),
            { count: { name: "Count", type: "text" } }
          ),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found as the background of a select",
      async () => {
        assert.deepStrictEqual(await listed(select(fileOf()), WIDE), []);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["after", (words: string) => words + DRAWING],
      ["before", (words: string) => DRAWING + words],
    ])(
      "is found where the box around a field draws it %s it",
      async (side, inside) => {
        const box = `${ROW};width:200px`;
        const design = `<div data-ed-node="button" style="${box}">${inside(word("Sort", 'data-ed-node="word" style="flex:1"'))}</div>`;
        const field = (own: string) =>
          `<style>.sort{${box}}input{all:unset;flex:1;min-width:0}.sort::${side}{${own}}</style><div class="sort"><input value="Sort"></div>`;
        assert.deepStrictEqual(
          await listed(field(`${BOX};${mask()}`), design),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found where the box right around a select draws it",
      async () => {
        const outside = `<style>.sort{position:relative;width:200px}select{appearance:none;${LOOK};width:100%}.sort::after{${BOX};position:absolute;right:11px;top:7px;pointer-events:none;${mask()}}</style><div class="sort"><select><option>Sort</option></select></div>`;
        assert.deepStrictEqual(await listed(outside, WIDE), []);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["a file that was read", fileOf()],
      ["one that was not", 'url("data:image/png;base64,iVBORw0KGgo=")'],
    ])(
      "is found as the background of a link above words of their own element, from %s",
      async (_, file) => {
        const tab =
          "box-sizing:border-box;width:80px;height:48px;border:1px solid #d4d4d8;font:14px/20px sans-serif;color:#18181b";
        const design = `<div data-ed-node="button" style="${tab};display:flex;flex-direction:column;align-items:center;padding-top:4px;gap:2px">${DRAWING}${NAMED}</div>`;
        const build = `<style>.tab{display:block;text-align:center;padding-top:22px;background:${file} center 4px/16px no-repeat;${tab}}</style><a class="tab">${word()}</a>`;
        assert.deepStrictEqual(await listed(build, design), []);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      [
        "above its word",
        ".sort{flex-direction:column}.sort::before",
        `<div data-ed-node="button" style="${ROW};flex-direction:column">${DRAWING}${NAMED}</div>`,
      ],
      [
        "below its word, in a column turned round",
        ".sort{flex-direction:column-reverse}.sort::before",
        `<div data-ed-node="button" style="${ROW};flex-direction:column">${NAMED}${DRAWING}</div>`,
      ],
      [
        "above its word, in a grid of one column",
        ".sort{display:grid;justify-items:center}.sort::before",
        `<div data-ed-node="button" style="${ROW};flex-direction:column">${DRAWING}${NAMED}</div>`,
      ],
      [
        "after its word, in a row turned round",
        ".sort{flex-direction:row-reverse}.sort::before",
        drawn(),
      ],
      [
        "after its word, in a row read from the right",
        ".sort{direction:rtl}.sort::before",
        drawn(),
      ],
    ])(
      "is found %s",
      async (_, rule, design) => {
        const row = `<div style="display:flex;width:200px">`;
        assert.deepStrictEqual(
          await listed(
            `${row}${built(`${rule}{${BOX};${mask()}}`)}</div>`,
            `${row}${design}</div>`
          ),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found after a word and a count, where its order puts it",
      async () => {
        const last = `.sort::before{${BOX};order:1;${mask()}}`;
        const design = drawn(
          `${NAMED}${word("4", 'data-ed-node="count"')}${DRAWING}`
        );
        const layers: DesignLayers = { count: { name: "Count", type: "text" } };
        assert.deepStrictEqual(
          await listed(built(last, word() + word("4")), design, layers),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      [
        "the box after its word",
        `.sort{${PLACED};translate:0 max(-50%,-8px);${BOX};${image()}}`,
      ],
      ["a background", behind(undefined, "right max(10px,4%) center/16px")],
    ])(
      "is recorded where a length puts %s that is known only as it is drawn",
      async (_, rules) => {
        const record = await recordedWith(built(rules));
        const styled = record.flatMap((e) => e.styled ?? []);
        assert.strictEqual(styled.length, 1);
        const lengths = styled.flatMap((picture) =>
          Object.values(picture).filter((v) => typeof v === "number")
        );
        assert.isTrue(lengths.every(Number.isFinite));
        assert.deepStrictEqual(await listed(built(rules)), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found from a file that was not read, with only its width told",
      async () => {
        const unread = 'url("data:image/png;base64,iVBORw0KGgo=")';
        assert.deepStrictEqual(await listed(select(unread), WIDE), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found as the background of a field",
      async () => {
        const magnifier = `padding-left:35px;background:${fileOf()} 11px center/16px no-repeat`;
        assert.deepStrictEqual(
          await against(
            boxed(DRAWING + BARE),
            unnamed(padded(magnifier.replaceAll('"', "'")))
          ),
          ["No differences. 5 of 5 layers found in the build (100%)."]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["after its word", (d: string) => `::after{${BOX};${mask(d)}}`],
      ["as a background", (d: string) => behind(d).replace(".sort", "")],
    ])(
      "is told of as another of the design's where it shows that one, %s",
      async (_, rules) => {
        const both = `${drawn()}<div data-ed-node="close" style="${ROW}">${word("Close", 'data-ed-node="closing"')}${OTHER}</div>`;
        const pair = (first: string, second: string, css = "") =>
          `<style>.sort,.close{${ROW}}${css}</style><button class="sort">Sort${first}</button><button class="close">Close${second}</button>`;
        const more: DesignLayers = {
          close: { crossAlign: "center", name: "Close", type: "row" },
          closing: { name: "Closing", type: "text" },
          ...WITH_OTHER,
        };
        const styled = (first: string, second: string) =>
          pair("", "", `.sort${rules(first)}.close${rules(second)}`);
        assert.deepStrictEqual(
          await listed(styled(CARET, CROSS), both, more),
          []
        );
        const own = await listed(
          pair(drawing("").replace(CARET, CROSS), drawing("")),
          both,
          more
        );
        assert.include(own.join("\n"), "*Chevron* (icon)");
        assert.deepStrictEqual(
          await listed(styled(CROSS, CARET), both, more),
          own
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["nothing", ""],
      ["a fill", `.sort::after{${BOX};background:${INK}}`],
      [
        "a line",
        `.sort::after{content:'';flex:none;width:16px;height:1px;background:${INK}}`,
      ],
      [
        "a gradient",
        `.sort::after{${BOX};background:linear-gradient(#fff,${INK})}`,
      ],
      [
        "a gradient behind it",
        ".sort{background:linear-gradient(#fff,#fff) right 10px center/16px no-repeat #fff}",
      ],
      [
        "a pattern all over it",
        `.sort{background:#fff ${fileOf()} 0 0/8px repeat}`,
      ],
      ["a sign", `.sort::after{content:"›"}`],
    ])(
      "is missing where the styles draw %s",
      async (_, rules) => {
        const design = await recordedWith(drawn());
        const report = async (build: string) =>
          reported(design, await recordedWith(build), LAYERS);
        assert.include(await report(built(rules)), MISSING);
        assert.notInclude(
          await report(built(`.sort::after{${BOX};${mask()}}`)),
          MISSING
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["before it", `.sort::before{${BOX};${mask()}}`],
      ["after it, put first", `.sort::after{${BOX};order:-1;${image()}}`],
      [
        "after it, with the word put last",
        `.sort span{order:1}.sort::after{${BOX};${mask()}}`,
      ],
      [
        "in a grid of one row",
        `.sort{display:inline-grid;grid-auto-flow:column}.sort::before{${BOX};${mask()}}`,
      ],
      ["as a background", behind(undefined, "10px center/16px")],
    ])(
      "is told of once on the other side of the word, %s",
      async (_, rules) => {
        const own = await listed(built("", drawing("") + word()));
        assert.strictEqual(own.length, 1);
        assert.deepStrictEqual(
          await listed(
            built(
              rules.replace("padding-right:32px", "padding-left:32px"),
              word()
            )
          ),
          own
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of by its size, as one in its own element is",
      async () => {
        const small = `.sort::after{${BOX.replaceAll("16px", "12px")};${mask()}}`;
        assert.deepStrictEqual(await listed(built(small)), [
          "1. *Chevron* (icon): size 16×16 → 12×12",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of by its colour, as one in its own element is",
      async () => {
        const red = `.sort::after{${BOX};${mask(CARET, "#dc2626")}}`;
        assert.deepStrictEqual(await listed(built(red)), [
          "1. *Chevron* (icon): colour #71717a → #dc2626",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["padding", ".sort{padding:4px 20px}", "Sort"],
      ["word", "", "Sort by date"],
    ])(
      "is found where the %s of its button is another",
      async (_, css, text) => {
        const after = `.sort::after{${BOX};${mask()}}`;
        const own = await listed(built(css, word(text) + drawing("")));
        assert.isNotEmpty(own);
        assert.deepStrictEqual(
          await listed(built(css + after, word(text))),
          own
        );
      },
      BROWSER_TIMEOUT
    );

    // How far one in the row is from its word is not told.
    it.each([
      ["after it", `.sort::after{${BOX};${mask()}}`, false],
      ["placed by its offsets", `.sort{${PLACED};${BOX};${image()}}`, true],
      ["as the background of the button", behind(), true],
    ])(
      "is found %s where its button is drawn larger than it is laid out",
      async (_, rules, isPlaced) => {
        const larger = ".sort{transform:scale(1.25);transform-origin:0 0}";
        const own = await listed(built(larger, word() + drawing("")));
        assert.include(own, "1. *Chevron* (icon): size 16×16 → 20×20");
        assert.deepStrictEqual(
          await listed(built(larger + rules)),
          own.filter((line) => isPlaced || !line.includes("gap"))
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["by its offsets", "left:-40px"],
      ["by a move", "left:10px;translate:-40px"],
    ])(
      "is missing where its button hides it, put outside %s",
      async (_, at) => {
        const away = `.sort{position:relative;overflow:hidden}.sort::before{${BOX};position:absolute;top:6px;${at};${mask()}}`;
        assert.include(await listed(built(away)), MISSING);
      },
      BROWSER_TIMEOUT
    );

    // Where one in the row would be, had nothing moved it, is not known.
    const SLID = [
      ["to its side", "transform:translateX(200%)"],
      ["down", "translate:0 24px"],
      ["by its offsets", "position:relative;right:-40px"],
    ] as const;
    it.each(SLID)(
      "is missing where its button hides it, moved out of the row %s",
      async (_, moved) => {
        const slid = `.sort{overflow:hidden}.sort::after{${BOX};${mask()};${moved}}`;
        assert.include(await listed(built(slid)), MISSING);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["moved a little in", "overflow:hidden", "transform:translateX(2px)"],
      ["turned in", "overflow:hidden", "transform:rotate(360deg)"],
      ["moved out of", "overflow:visible", "transform:translateX(200%)"],
    ])(
      "is found %s the row of a button that shows it",
      async (_, css, moved) => {
        const after = `.sort{${css}}.sort::after{${BOX};${mask()};${moved}}`;
        assert.deepStrictEqual(await listed(built(after)), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found outside a button that hides only what is placed in it",
      async () => {
        const outside = `.sort{overflow:hidden}.sort::after{${BOX};position:absolute;left:100%;top:6px;${mask()}}`;
        const build = `<div style="position:relative;width:max-content">${built(outside)}</div>`;
        assert.notInclude(await listed(build), MISSING);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is not looked for in what the styles draw where the design has none",
      async () => {
        const after = `.sort::after{${BOX};position:absolute;${mask()}}`;
        assert.deepStrictEqual(await listed(built(after), drawn(NAMED)), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found alone of two that the styles draw",
      async () => {
        const second = `.sort{position:relative}.sort::before{${BOX};position:absolute;left:100%;top:0;${mask(CROSS)}}`;
        assert.deepStrictEqual(
          await listed(built(`${second}.sort::after{${BOX};${mask()}}`)),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each(["cover", "contain", "100% 160px"])(
      "is missing where what the styles draw is a photo behind the words, sized %s",
      async (size) => {
        const behindIt = `background:${fileOf(CROSS, { px: 400 })} center/${size} no-repeat`;
        const words = (id: string) =>
          `<p ${id} style="margin:0;font:14px/20px sans-serif">Harbour</p>`;
        const build = (css: string) => card("", "#f4f4f5", words(""), css);
        const design = card(
          'data-ed-node="card"',
          "#f4f4f5",
          DRAWING + words('data-ed-node="word"')
        );
        assert.include(
          await listed(build(behindIt.replaceAll('"', "'")), design),
          MISSING
        );
      },
      BROWSER_TIMEOUT
    );

    // A drawing 12 wide and 10 high, which a square icon shows as it is, with room above it.
    const SHALLOW = "M1 5l3.5 3.5L11 1.5";
    const shallowOf = (ink: string) =>
      `url("data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 10"><path d="${SHALLOW}" fill="none" stroke="${ink}"/></svg>`
      )}")`;

    it(
      "is as large as an icon that is wider than its drawing is high",
      async () => {
        const wide = drawing('data-ed-node="icon"', "width:16px;height:16px")
          .replace("0 0 16 16", "0 0 12 10")
          .replace(CARET, SHALLOW);
        const rules = `.sort::after{${BOX};background:${shallowOf(INK)} center/contain no-repeat}`;
        assert.deepStrictEqual(
          await listed(built(rules), drawn(NAMED + wide)),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    describe("in a box without words", () => {
      const TICK = "M3 8l3 3 7-7";
      const FRAME =
        "box-sizing:border-box;flex:none;margin:0;padding:0;font:14px/20px sans-serif";
      const CENTRED = "display:flex;align-items:center;justify-content:center";
      const CHECKED = `${FRAME};width:16px;height:16px;border-radius:4px;background-color:#2563eb`;
      const BORDERED = `${FRAME};width:32px;height:32px;border:1px solid #d4d4d8;border-radius:6px;background-color:#fff`;
      const GHOST = `${FRAME};width:32px;height:32px;border:0;background-color:transparent`;
      const UNSEEN =
        ".unseen{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}";
      const line = (inside: string, id = "") =>
        `<div ${id} style="display:flex;align-items:center;gap:8px;font:14px/20px sans-serif">${inside}</div>`;
      /** An icon as an element, of the design where it has an `id`. */
      const iconOf = (
        d: string,
        id = "",
        { ink = INK, px = 16, css = "" } = {}
      ) =>
        drawing(id, `width:${px}px;height:${px}px;${css}`)
          .replace(CARET, d)
          .replace("#71717a", ink);
      /** The design's row: a box that holds an icon, and its word where it has one. */
      const row = (look: string, inside: string, text = "") =>
        line(
          `<div data-ed-node="box" style="${look};${CENTRED}">${inside}</div>${text}`,
          'data-ed-node="row"'
        );
      const ID = 'data-ed-node="icon"';
      const NAME = word("Keep it", 'data-ed-node="word"');
      const WHITE = { ink: "#ffffff", px: 12 };
      const checkedRow = row(CHECKED, iconOf(TICK, ID, WHITE), NAME);
      const closing = (look = BORDERED, css = "") =>
        row(look, iconOf(CROSS, ID, { css }));
      const IN_ROW: DesignLayers = {
        box: { name: "Box", type: "row" },
        icon: { name: "Mark", type: "icon" },
        row: { crossAlign: "center", name: "Row", type: "row" },
        word: { name: "Word", type: "text" },
      };
      const told = async (
        design: string,
        rules: string,
        inside: string,
        layers: DesignLayers = {}
      ) => {
        const build = `<style>${UNSEEN}${rules}</style>${line(inside)}`;
        const lines = await against(design, build, { ...IN_ROW, ...layers });
        return lines.slice(1);
      };
      const TICKED = `content:'';width:12px;height:12px;background:${fileOf(TICK, WHITE)}`;
      const CLOSED = `${BOX};${image(CROSS)}`;
      const LOST = "1. *Mark* (icon) is missing";

      it.each([
        [
          "as the background of a checkbox",
          `.box{background:#2563eb ${fileOf(TICK, WHITE)} center no-repeat}`,
        ],
        [
          "all over a checkbox with a border of no colour",
          `.box{border:2px solid transparent;background:#2563eb ${fileOf(TICK, WHITE)} center/100% 100% no-repeat}`,
        ],
        ["before a checkbox", `.box{${CENTRED}}.box::before{${TICKED}}`],
        [
          "after a checkbox, by its offsets",
          `.box{position:relative}.box::after{${TICKED};position:absolute;left:2px;top:2px}`,
        ],
        [
          "after a checkbox, in a grid of one cell",
          `.box{display:grid;place-content:center}.box::after{content:'';width:12px;height:12px;background:#fff;mask:${fileOf(TICK)} center/contain no-repeat}`,
        ],
      ])(
        "is found %s, be it a field, a button or a plain element",
        async (_, rules) => {
          const from = (box: string) =>
            told(
              checkedRow,
              `.box{appearance:none;border:0;${CHECKED}}${rules}`,
              `${box}${word("Keep it")}`
            );
          assert.deepStrictEqual(
            await from('<input class="box" type="checkbox" checked>'),
            []
          );
          assert.deepStrictEqual(
            await from(
              '<button class="box" role="checkbox" aria-checked="true"></button>'
            ),
            []
          );
          assert.deepStrictEqual(await from('<span class="box"></span>'), []);
        },
        BROWSER_TIMEOUT
      );

      const named = '<button class="box" aria-label="Close"></button>';
      it.each([
        ["named by a label", named, ""],
        [
          "with words only a reader is told",
          '<button class="box"><span class="unseen">Close</span></button>',
          "",
        ],
        [
          "with words pushed out of it",
          '<button class="box">Close</button>',
          "text-indent:-999px;overflow:hidden;white-space:nowrap",
        ],
        [
          "with words of no size",
          '<button class="box">Close</button>',
          "font-size:0",
        ],
      ])(
        "is found in a button %s, with a look of its own and with none",
        async (_, press, css) => {
          const from = (look: string, rules: string) =>
            told(
              closing(look),
              `.box{${look}}.box{position:relative;${css}}${rules}`,
              press
            );
          const behindIt = `.box{background-image:${fileOf(CROSS)};background-position:center;background-repeat:no-repeat}`;
          const before = `.box::before{${CLOSED};position:absolute;left:50%;top:50%;translate:-50% -50%}`;
          const allOver = `.box::after{content:'';position:absolute;inset:0;background:${fileOf(CROSS)} center no-repeat}`;
          assert.deepStrictEqual(await from(BORDERED, behindIt), []);
          assert.deepStrictEqual(await from(BORDERED, before), []);
          assert.deepStrictEqual(await from(BORDERED, allOver), []);
          assert.deepStrictEqual(await from(GHOST, behindIt), []);
          assert.deepStrictEqual(await from(GHOST, before), []);
          assert.deepStrictEqual(await from(GHOST, allOver), []);
        },
        BROWSER_TIMEOUT
      );

      it(
        "is told of in another place in a row whose words have no size",
        async () => {
          const from = (css: string) =>
            told(
              closing(),
              `.box{${BORDERED};font-size:0;${CENTRED}}.box::before{${CLOSED};flex:none;${css}}`,
              '<button class="box">Close</button>'
            );
          assert.deepStrictEqual(await from(""), []);
          assert.deepStrictEqual(await from("position:relative;left:-5px"), [
            "1. *Box* (box): inset left 8 → 3",
          ]);
        },
        BROWSER_TIMEOUT
      );

      it(
        "is where a box puts it that sets what it holds at its end",
        async () => {
          const atEnd = `${BORDERED};width:64px;padding:0 7px`;
          const design = row(atEnd, iconOf(CROSS, ID)).replace(
            "justify-content:center",
            "justify-content:flex-end"
          );
          const from = (justify: string) =>
            told(
              design,
              `.box{${atEnd};display:flex;align-items:center;justify-content:${justify}}.box::before{${CLOSED}}`,
              '<button class="box" aria-label="Close"></button>'
            );
          assert.deepStrictEqual(await from("flex-end"), []);
          assert.deepStrictEqual(await from("end"), []);
          assert.deepStrictEqual(await from("flex-start"), [
            "1. *Box* (box): inset left 40 → 8",
          ]);
        },
        BROWSER_TIMEOUT
      );

      it.each([
        ["on its side", "rotate(90deg)", "inset top 4 → 12"],
        ["upside down", "rotate(180deg)", "inset left 28 → 20"],
        ["seen in a mirror", "scaleX(-1)", "inset left 28 → 20"],
      ])(
        "is where it is seen in a box that is %s",
        async (_, transform, moved) => {
          const look = `${FRAME};width:48px;height:32px;border:0;border-radius:6px;background-color:#e4e4e7;transform:${transform}`;
          const design = line(
            `<div data-ed-node="box" style="${look};display:flex;align-items:center;padding-left:4px">${iconOf(CROSS, ID)}</div>`,
            'data-ed-node="row"'
          );
          const from = (rules: string) =>
            told(design, `.box{${look}}${rules}`, named);
          const inRow = (left: number) =>
            `.box{display:flex;align-items:center;padding-left:${left}px}.box::before{${CLOSED}}`;
          const placed = (left: number) =>
            `.box{position:relative}.box::before{${CLOSED};position:absolute;left:${left}px;top:8px}`;
          const asGround = (left: number) =>
            `.box{background:#e4e4e7 ${fileOf(CROSS)} ${left}px center no-repeat}`;
          const inElement = await told(
            design,
            `.box{${look};display:flex;align-items:center;padding-left:12px}`,
            `<div class="box">${iconOf(CROSS)}</div>`
          );
          assert.include(inElement[0], moved);
          assert.deepStrictEqual(await from(inRow(4)), []);
          assert.deepStrictEqual(await from(placed(4)), []);
          assert.deepStrictEqual(await from(asGround(4)), []);
          assert.deepStrictEqual(await from(inRow(12)), inElement);
          assert.deepStrictEqual(await from(placed(12)), inElement);
          assert.deepStrictEqual(await from(asGround(12)), inElement);
        },
        BROWSER_TIMEOUT
      );

      const LAID = [
        [
          "in a flow",
          `.box{display:block;padding:7px}.box::before{display:block;${CLOSED}}`,
        ],
        ["in a row", `.box{${CENTRED}}.box::before{${CLOSED}}`],
        [
          "in a row turned round",
          `.box{display:flex;flex-direction:row-reverse;justify-content:flex-start;padding:7px}.box::before{${CLOSED}}`,
        ],
        [
          "in a column",
          `.box{display:flex;flex-direction:column;justify-content:center;align-items:center}.box::after{${CLOSED}}`,
        ],
        [
          "in a grid whose cell is all of it",
          `.box{display:grid;place-items:center}.box::after{${CLOSED}}`,
        ],
        [
          "in a grid whose lines have names",
          `.box{display:grid;grid-template:[top] 100% [bottom]/[start] 100% [end];place-items:center}.box::after{${CLOSED}}`,
        ],
        [
          "by its margins",
          `.box{display:flex}.box::before{${CLOSED};margin:auto}`,
        ],
        [
          "in a block that aligns what it holds",
          `.box{display:block;padding:0 7px;align-content:center}.box::before{${CLOSED};display:block}`,
        ],
        [
          "beside another box that widens where it is pressed",
          `.box{position:relative;${CENTRED}}.box::before{${CLOSED}}.box::after{content:'';position:absolute;inset:-6px}`,
        ],
      ];
      it.each(LAID)(
        "is found where it is laid %s",
        async (_, rules) => {
          assert.deepStrictEqual(
            await told(closing(), `.box{${BORDERED}}${rules}`, named),
            []
          );
        },
        BROWSER_TIMEOUT
      );

      it.each(LAID)(
        "is told of once where it is moved, laid %s",
        async (_, rules) => {
          const by = rules.includes("::before") ? "before" : "after";
          const moved = `.box::${by}{position:relative;left:5px}`;
          assert.deepStrictEqual(
            await told(closing(), `.box{${BORDERED}}${rules}${moved}`, named),
            ["1. *Box* (box): inset left 8 → 13"]
          );
        },
        BROWSER_TIMEOUT
      );

      it.each([
        [
          "in a line of text",
          `.box{display:inline-block;text-align:center}.box::before{${CLOSED};display:inline-block;margin-top:7px}`,
        ],
        [
          "where it floats",
          `.box{display:block;padding:7px}.box::before{${CLOSED};float:left}`,
        ],
      ])(
        "is not told of another place where the page does not tell its place, %s",
        async (_, rules) => {
          assert.deepStrictEqual(
            await told(closing(), `.box{${BORDERED}}${rules}`, named),
            []
          );
        },
        BROWSER_TIMEOUT
      );

      const WHOLE = "content:'';width:12px;height:12px";
      it.each([
        [
          "before the box",
          `.box::before{${WHOLE};background:${shallowOf("#ffffff")} center/contain no-repeat}`,
        ],
        [
          "as a mask",
          `.box::before{${WHOLE};background:#fff;mask:${shallowOf("#000000")} center/contain no-repeat}`,
        ],
        [
          "as the background of the box",
          `.box{background:#2563eb ${shallowOf("#ffffff")} center/12px no-repeat}`,
        ],
      ])(
        "is as large as an icon that is wider than its drawing is high, %s",
        async (_, rules) => {
          const wide = iconOf(SHALLOW, ID, WHITE).replace(
            "0 0 16 16",
            "0 0 12 10"
          );
          assert.deepStrictEqual(
            await told(
              row(CHECKED, wide, NAME),
              `.box{appearance:none;${CHECKED};${CENTRED}}${rules}`,
              `<input class="box" type="checkbox" checked>${word("Keep it")}`
            ),
            []
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "is told of at another size where it is wider than its drawing is high",
        async () => {
          const wide = iconOf(SHALLOW, ID).replace("0 0 16 16", "0 0 12 10");
          assert.deepStrictEqual(
            await told(
              row(BORDERED, wide),
              `.box{${BORDERED};${CENTRED}}.box::before{${WHOLE};background:${shallowOf(INK)} center/contain no-repeat}`,
              named
            ),
            [
              "1. *Mark* (icon): size 16×16 → 12×12",
              "   - follows from it: *Box* (box): inset top 8 → 10",
              "   - follows from it: *Box* (box): inset bottom 8 → 10",
              "   - follows from it: *Box* (box): inset left 8 → 10",
            ]
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "is missing where the browser draws the checkbox over it",
        async () => {
          const lines = await told(
            checkedRow,
            `.box{${CHECKED};background:${fileOf(TICK, WHITE)} center no-repeat}`,
            `<input class="box" type="checkbox">${word("Keep it")}`
          );
          assert.deepStrictEqual(lines, [
            LOST,
            "2. *Box* (box): fill #2563eb → none",
            "3. *Box* (box): radius 4 → 0",
          ]);
        },
        BROWSER_TIMEOUT
      );

      it.each(["16px", "contain"])(
        "is found in a button of no look that it is as high as, sized %s",
        async (size) => {
          const look = `${GHOST};width:32px;height:16px`;
          assert.deepStrictEqual(
            await told(
              closing(look),
              `.box{${look};background:${fileOf(CROSS)} center/${size} no-repeat}`,
              named
            ),
            []
          );
        },
        BROWSER_TIMEOUT
      );

      it.each([
        ["contain", [120, 40], "contain", [120, 40], []],
        [
          "cover",
          [90, 60],
          "contain",
          [90, 60],
          ["1. *Mark* (icon): size 90×60 → 72×60"],
        ],
        [
          "cover",
          [120, 80],
          "120px",
          [120, 100],
          ["1. *Mark* (icon): size 120×80 → 120×100"],
        ],
      ])(
        "is as large as it is drawn where it is an image that fits its box as %s, %s, and is drawn as %s",
        async (fit, size, drawnAs, room, expected) => {
          const ownBox = ([width, height]: number[]) =>
            `display:block;flex:none;width:${width}px;height:${height}px`;
          const file = shallowOf(INK);
          const picture = `<img ${ID} src=${file.slice(4, -1)} style="${ownBox(size)};object-fit:${fit}">`;
          const look = `${BORDERED};width:200px;height:120px`;
          const lines = await told(
            row(look, picture),
            `.box{${look};${CENTRED}}.box::before{content:'';${ownBox(room)};background:${file} center/${drawnAs} no-repeat}`,
            named
          );
          assert.deepStrictEqual(
            lines.filter((one) => !one.includes("follows from it")),
            expected
          );
        },
        BROWSER_TIMEOUT
      );

      it.each([
        ["16px", undefined],
        ["20px", "1. *Mark* (icon): size 16×16 → 20×20"],
      ])(
        "is as large as the image that a tint is seen through, sized %s",
        async (size, expected) => {
          const file = shallowOf("#000").replaceAll('"', "'");
          const tinted = `<span ${ID} style="display:block;flex:none;width:16px;height:16px;background:${INK};mask:${file} center/contain no-repeat"></span>`;
          const [first] = await told(
            row(BORDERED, tinted),
            `.box{${BORDERED};${CENTRED}}.box::before{content:'';width:32px;height:32px;background:${INK};mask:${file} center/${size} no-repeat}`,
            named
          );
          assert.strictEqual(first, expected);
        },
        BROWSER_TIMEOUT
      );

      it.each([
        ["left out", ""],
        ["hidden", `.box::before{${CLOSED};opacity:0}`],
        ["a fill in its place", `.box::before{${BOX};background:${INK}}`],
        [
          "a line in its place",
          ".box::before{content:'';width:16px;height:2px;background:#71717a}",
        ],
        [
          "a gradient in its place",
          `.box::before{${BOX};background:linear-gradient(#71717a,#fff)}`,
        ],
        [
          "a pattern in its place",
          `.box{background:#fff ${fileOf(CARET, { px: 6 })}}`,
        ],
      ])(
        "is missing where it is %s",
        async (_, rules) => {
          assert.deepStrictEqual(
            await told(
              closing(),
              `.box{${BORDERED};${CENTRED}}${rules}`,
              named
            ),
            [LOST]
          );
        },
        BROWSER_TIMEOUT
      );

      it.each<[string, string, Parameters<typeof iconOf>[2], string, string[]]>(
        [
          [
            "size",
            "",
            { px: 12 },
            "width:12px;height:12px",
            [
              "1. *Mark* (icon): size 16×16 → 12×12",
              "   - follows from it: *Box* (box): inset top 8 → 10",
              "   - follows from it: *Box* (box): inset bottom 8 → 10",
              "   - follows from it: *Box* (box): inset left 8 → 10",
            ],
          ],
          [
            "border",
            "border:2px solid #16a34a",
            {},
            "",
            ["1. *Box* (box): border 1 #d4d4d8 → 2 #16a34a"],
          ],
          [
            "fill",
            "background-color:#fde68a",
            {},
            "",
            ["1. *Box* (box): fill #ffffff → #fde68a"],
          ],
          [
            "radius",
            "border-radius:0",
            {},
            "",
            ["1. *Box* (box): radius 6 → 0"],
          ],
        ]
      )(
        "is told of with another %s as an element of its own is",
        async (_, css, asIcon, own, expected) => {
          const look = `.box{${BORDERED};${CENTRED};${css}}`;
          assert.deepStrictEqual(
            await told(
              closing(),
              look,
              `<button class="box">${iconOf(CROSS, "", asIcon)}</button>`
            ),
            expected
          );
          assert.deepStrictEqual(
            await told(
              closing(),
              `${look}.box::before{${CLOSED};${own}}`,
              named
            ),
            expected
          );
        },
        BROWSER_TIMEOUT
      );

      /** A row of two buttons with a `look`, the first closing and the second keeping. */
      const toldOfTwo = (look: string, first: string, second: string) => {
        const box = (id: string, inside: string) =>
          `<div data-ed-node="${id}" style="${look};${CENTRED}">${inside}</div>`;
        const closes = box("box", iconOf(CROSS, ID));
        const keeps = box("other", iconOf(TICK, 'data-ed-node="tick"'));
        return told(
          line(closes + keeps + NAME, 'data-ed-node="row"'),
          `.box{${look};${CENTRED}}.close::before{${CLOSED}}.keep::before{${BOX};${image(TICK)}}`,
          `<button class="box ${first}"></button><button class="box ${second}"></button>${word("Keep it")}`,
          {
            other: { name: "Other", type: "row" },
            tick: { name: "Tick", type: "icon" },
          }
        );
      };
      const LOOKS = [
        ["a look of their own", BORDERED],
        ["none", GHOST],
        ["none, a little larger than it", `${GHOST};width:20px;height:20px`],
      ];

      it.each(LOOKS)(
        "is each button's own of two with %s",
        async (_, look) => {
          assert.deepStrictEqual(await toldOfTwo(look, "close", "keep"), []);
        },
        BROWSER_TIMEOUT
      );

      it.each(LOOKS)(
        "is missing in the one of two buttons that lost it, with %s",
        async (_, look) => {
          assert.deepStrictEqual(await toldOfTwo(look, "", "keep"), [LOST]);
          assert.deepStrictEqual(await toldOfTwo(look, "close", ""), [
            "1. *Tick* (tick) is missing",
          ]);
        },
        BROWSER_TIMEOUT
      );

      it.each(LOOKS)(
        "is told of where two buttons draw the same one, with %s",
        async (_, look) => {
          assert.deepStrictEqual(await toldOfTwo(look, "close", "close"), [
            "1. *Tick* (tick): picture its own → that of *Mark* (icon)",
          ]);
        },
        BROWSER_TIMEOUT
      );

      it.each(LOOKS)(
        "is in its own button where two change places, with %s",
        async (_, look) => {
          assert.deepStrictEqual(await toldOfTwo(look, "keep", "close"), [
            "1. *Row* (row): order Box, Other → Other, Box (the stretch that moved, 2 of 3 children)",
          ]);
        },
        BROWSER_TIMEOUT
      );

      it.each([
        [
          "is the picture itself",
          "i{width:16px;height:16px}",
          `i{${image(CROSS)}}`,
        ],
        [
          "draws it before itself",
          "i{display:block}",
          `i::before{display:block;${CLOSED}}`,
        ],
        [
          "has room around it",
          "i{display:block;padding:4px}",
          `i::before{display:block;${CLOSED}}`,
        ],
        [
          "is larger than it",
          "i{width:24px;height:24px}",
          `i{background:${fileOf(CROSS)} center no-repeat}`,
        ],
      ])(
        "is found where an empty element made for it %s",
        async (_, own, drawnBy) => {
          assert.deepStrictEqual(
            await told(
              closing(),
              `.box{${BORDERED};${CENTRED}}${own}${drawnBy}`,
              '<button class="box"><i></i></button>'
            ),
            []
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "is the empty element made for it, whatever room its drawing leaves in that",
        async () => {
          const wide = iconOf(SHALLOW, ID, { px: 24 }).replace(
            "0 0 16 16",
            "0 0 12 10"
          );
          assert.deepStrictEqual(
            await told(
              row("display:flex", wide, NAME),
              `i{flex:none;width:24px;height:24px;background:${shallowOf(INK)} center/contain no-repeat}b{font-weight:700}`,
              "<i></i><b>Keep it</b>"
            ),
            ['1. Text "Keep it" (word): weight 400 → 700']
          );
        },
        BROWSER_TIMEOUT
      );

      it(
        "is no picture of an empty element that is the photo itself",
        async () => {
          const face = `background:${fileOf(CROSS, { px: 80 })} center/cover`;
          const round = "flex:none;width:40px;height:40px;border-radius:50%";
          const portrait = line(
            `<div data-ed-node="icon" style="${round};${face.replaceAll('"', "'")}"></div>${NAME}`,
            'data-ed-node="row"'
          );
          const text = word("Keep it");
          assert.deepStrictEqual(
            await told(
              portrait,
              `.face{${round};${face}}`,
              `<i class="face"></i>${text}`
            ),
            []
          );
          assert.deepStrictEqual(
            await told(
              portrait,
              `.face{${round}}`,
              `<i class="face"></i>${text}`
            ),
            [LOST]
          );
        },
        BROWSER_TIMEOUT
      );
    });
  }
);

describe.skipIf(CHROME === undefined)(
  "a shape that the styles of its box draw",
  () => {
    const UNSTYLED = "box-sizing:border-box;flex:none;margin:0;padding:0";
    const RADIO = `${UNSTYLED};display:flex;align-items:center;justify-content:center;width:16px;height:16px;border:1px solid #2563eb;border-radius:50%;background:#fff`;
    const DOT =
      "box-sizing:border-box;width:6px;height:6px;border-radius:50%;background:#2563eb";
    const TRACK = `${UNSTYLED};display:flex;padding:2px;width:36px;height:20px;border:0;border-radius:10px`;
    const ON = `${TRACK};justify-content:flex-end;background:#2563eb`;
    const OFF = `${TRACK};background:#d4d4d8`;
    const THUMB =
      "box-sizing:border-box;width:16px;height:16px;border-radius:50%;background:#fff";
    const line = (inside: string, id = "") =>
      `<div ${id} style="display:flex;align-items:center;gap:8px;font:14px/20px sans-serif">${inside}</div>`;
    /** The design's row: a box with a `look`, the shape in it where it has one, and its word. */
    const row = (look: string, shape: string, css = "") =>
      line(
        `<div data-ed-node="box" style="${look}">${
          shape && `<div data-ed-node="shape" style="${shape};${css}"></div>`
        }</div><span data-ed-node="word">Weekly</span>`,
        'data-ed-node="row"'
      );
    const LAYERS: DesignLayers = {
      box: { name: "Box", type: "row" },
      row: { crossAlign: "center", name: "Row", type: "row" },
      shape: { name: "Shape", type: "box" },
      word: { name: "Word", type: "text" },
    };
    const RADIO_INPUT = '<input class="box" type="radio" checked>';
    const SWITCH_INPUT =
      '<input class="box" type="checkbox" role="switch" checked>';
    const SPAN = '<span class="box" role="switch" aria-checked="true"></span>';
    const CONTROLS = [
      SWITCH_INPUT,
      '<button class="box" role="switch" aria-checked="true"></button>',
      SPAN,
    ];
    /** What the check says of a build whose box has a `look`, with `rules` for what it draws. */
    const told = async (
      design: string,
      look: string,
      rules: string,
      box: string
    ) => {
      const build = `<style>.box{appearance:none;${look}}${rules}</style>${line(`${box}<span>Weekly</span>`)}`;
      const lines = await against(design, build, LAYERS);
      return lines.slice(1);
    };
    const before = (css: string) => `.box::before{content:'';${css}}`;
    const LOST = "1. *Shape* (shape) is missing";

    it.each([
      ["before it", before(DOT)],
      ["after it", `.box::after{content:'';${DOT}}`],
      [
        "in a grid of one cell",
        `.box{display:grid;place-content:center}${before(DOT)}`,
      ],
      [
        "by its offsets",
        `.box{position:relative}${before(`${DOT};position:absolute;inset:4px`)}`,
      ],
      [
        "from the middle of it",
        `.box{position:relative}${before(`${DOT};position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)`)}`,
      ],
      [
        "larger, and scaled down",
        before(`${DOT};width:12px;height:12px;transform:scale(.5)`),
      ],
      [
        "as a shadow that fills it",
        before(
          `${DOT};background:none;box-shadow:inset 1em 1em #2563eb;font-size:16px`
        ),
      ],
    ])(
      "is found as a radio's dot drawn %s",
      async (_, rules) => {
        assert.deepStrictEqual(
          await told(row(RADIO, DOT), RADIO, rules, RADIO_INPUT),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["in its row", before(THUMB)],
      [
        "by its offsets",
        `.box{position:relative}${before(`${THUMB};position:absolute;top:2px;right:2px`)}`,
      ],
      [
        "moved along it",
        `.box{justify-content:flex-start}${before(`${THUMB};transform:translateX(16px);transition:transform .2s`)}`,
      ],
      [
        "by a margin",
        `.box{display:block}${before(`display:block;${THUMB};margin-left:16px`)}`,
      ],
      [
        "by margins alone",
        `.box{display:block;padding:0}${before(`display:block;${THUMB};margin:2px 2px 2px 18px`)}`,
      ],
    ])(
      "is found as the thumb of a switch that is on, placed %s",
      async (_, rules) => {
        const each = CONTROLS.map((box) =>
          told(row(ON, THUMB), ON, rules, box)
        );
        assert.deepStrictEqual(await Promise.all(each), [[], [], []]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["off", OFF, SWITCH_INPUT.replace(" checked", "")],
      ["on", ON, SWITCH_INPUT],
    ])(
      "is found as the thumb of a switch that is %s, which its state moves",
      async (_, look, box) => {
        const rules = `.box{position:relative}${before(`${THUMB};position:absolute;top:2px;left:2px`)}.box:checked::before{translate:16px}`;
        assert.deepStrictEqual(
          await told(row(look, THUMB), look, rules, box),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found moved along a line of text in a box that hides what stands out of it",
      async () => {
        const rules = `.box{display:block;overflow:hidden;font-size:0}${before(`display:inline-block;${THUMB};transform:translateX(16px)`)}`;
        assert.deepStrictEqual(await told(row(ON, THUMB), ON, rules, SPAN), []);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["a square one", "8px", []],
      ["a square one", "6px", ["1. *Shape* (shape): radius 4 → 2"]],
      ["a round one", "50%", ["1. *Shape* (shape): radius 4 → 999"]],
    ])(
      "has the corners of the part of it that is filled: %s of %s inside a clear border",
      async (_, radius, expected) => {
        const drawn = `box-sizing:border-box;width:24px;height:24px;border:4px solid transparent;border-radius:${radius};background:#fff;background-clip:padding-box;position:absolute;top:-2px;right:-2px`;
        assert.deepStrictEqual(
          await told(
            row(ON, `${THUMB};border-radius:4px`),
            ON,
            `.box{position:relative}${before(drawn)}`,
            SPAN
          ),
          expected
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found drawn in the element after a control that is not seen",
      async () => {
        const rules = `input{position:absolute;opacity:0}.box{position:relative}${before(`${THUMB};position:absolute;top:2px;left:2px;transition:translate .2s`)}:checked+.box::before{translate:100%}`;
        const box = '<input type="checkbox" checked><span class="box"></span>';
        assert.deepStrictEqual(await told(row(ON, THUMB), ON, rules, box), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found while it moves, wherever it is then",
      async () => {
        const rules = `@keyframes go{from{translate:-16px}}${before(`${THUMB};animation:go 600s linear infinite`)}`;
        assert.deepStrictEqual(await told(row(ON, THUMB), ON, rules, SPAN), []);
      },
      BROWSER_TIMEOUT
    );

    const SHAPES = [
      ["with a border", `${THUMB};border:1px solid #a1a1aa`],
      ["with a line around it", `${THUMB};box-shadow:0 0 0 1px #a1a1aa`],
      ["with a shadow", `${THUMB};box-shadow:0 1px 3px #0004`],
      [
        "of a border alone",
        `${THUMB};background:transparent;border:2px solid #fff`,
      ],
      ["as thin as a dash", "width:10px;height:2px;background:#fff"],
    ] as const;

    it.each(SHAPES)(
      "is found as designed %s",
      async (_, shape) => {
        assert.deepStrictEqual(
          await told(row(ON, shape), ON, before(shape), SWITCH_INPUT),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each(SHAPES)(
      "is missing where one designed %s is left out",
      async (_, shape) => {
        assert.deepStrictEqual(
          await told(row(ON, shape), ON, "", SWITCH_INPUT),
          [LOST]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of at the wrong end of a box that its margins alone keep it from",
      async () => {
        const look = `${ON};display:block;padding:0`;
        const rules = before(`display:block;${THUMB};margin:2px`);
        assert.deepStrictEqual(await told(row(ON, THUMB), look, rules, SPAN), [
          "1. *Box* (box): inset left 18 → 2",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is as round as designed in a card that is scaled up",
      async () => {
        const bar =
          "flex:none;width:200px;height:8px;border-radius:4px;background:#ddd";
        const fill =
          "width:80px;height:8px;border-radius:4px;background:#2563eb";
        const scaled = (inside: string) =>
          `<div data-ed-node="card" style="transform:scale(1.25);transform-origin:0 0">${inside}</div>`;
        const layers: DesignLayers = {
          ...LAYERS,
          card: { name: "Card", type: "column" },
        };
        const design = scaled(row(bar, fill));
        const lines = async (rules: string, inside = "") => {
          const build = `<style>.box{${bar}}${rules}</style>${scaled(line(`<div class="box">${inside}</div><span>Weekly</span>`))}`;
          const all = await against(design, build, layers);
          return all.slice(1);
        };
        assert.deepStrictEqual(
          await lines("", `<i style="display:block;${fill}"></i>`),
          []
        );
        assert.deepStrictEqual(
          await lines(before(`display:block;${fill}`)),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["found as the fill of a bar", "width:40%", []],
      [
        "found as the fill of a bar that is moved out of it",
        "transform:translateX(-60%)",
        [],
      ],
      [
        "told of as the fill of a bar that is shorter",
        "width:30%",
        ["1. *Shape* (shape): size 80×8 → 60×8"],
      ],
    ])(
      "is %s",
      async (_, css, lines) => {
        const bar =
          "flex:none;overflow:hidden;width:200px;height:8px;border-radius:4px;background:#ddd";
        const fill = "height:8px;border-radius:4px;background:#2563eb";
        const design = row(bar, `${fill};width:80px`);
        const box = '<div class="box" role="progressbar"></div>';
        const rules = before(`display:block;${fill};${css}`);
        assert.deepStrictEqual(await told(design, bar, rules, box), lines);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of once in each of two switches whose states are swapped",
      async () => {
        const switches = `.box{appearance:none;position:relative;${OFF}}.box:checked{background:#2563eb}${before(`${THUMB};position:absolute;top:2px;left:2px`)}.box:checked::before{translate:16px}`;
        const design = `<div data-ed-node="column">${row(ON, THUMB)}${row(
          OFF,
          THUMB
        )
          .replaceAll(/data-ed-node="(\w+)"/g, 'data-ed-node="$1-2"')
          .replace("Weekly", "Alerts")}</div>`;
        const layers: DesignLayers = {
          ...LAYERS,
          "box-2": { name: "Box 2", type: "row" },
          column: { name: "Column", type: "column" },
          "row-2": { crossAlign: "center", name: "Row 2", type: "row" },
          "shape-2": { name: "Shape 2", type: "box" },
          "word-2": { name: "Alerts", type: "text" },
        };
        const off = SWITCH_INPUT.replace(" checked", "");
        const lines = async (first: string, second: string) => {
          const build = `<style>${switches}</style><div>${line(`${first}<span>Weekly</span>`)}${line(`${second}<span>Alerts</span>`)}</div>`;
          const all = await against(design, build, layers);
          return all.slice(1);
        };
        assert.deepStrictEqual(await lines(SWITCH_INPUT, off), []);
        assert.deepStrictEqual(await lines(off, SWITCH_INPUT), [
          "1. *Box* (box): fill #2563eb → #d4d4d8",
          "2. *Box 2* (box-2): fill #d4d4d8 → #2563eb",
          "3. *Box* (box): inset left 18 → 2",
          "4. *Box 2* (box-2): inset left 2 → 18",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      [
        "fill",
        "background:#16a34a",
        ["1. *Shape* (shape): fill #ffffff → #16a34a"],
      ],
      [
        "border",
        "border:1px solid #16a34a",
        ["1. *Shape* (shape): border none → 1 #16a34a"],
      ],
      ["radius", "border-radius:4px", ["1. *Shape* (shape): radius 999 → 4"]],
      [
        "size",
        "width:12px;height:12px;align-self:center",
        [
          "1. *Shape* (shape): size 16×16 → 12×12",
          "   - follows from it: *Box* (box): inset top 2 → 4",
          "   - follows from it: *Box* (box): inset bottom 2 → 4",
          "   - follows from it: *Box* (box): inset left 18 → 22",
        ],
      ],
      ["place", "margin-right:16px", ["1. *Box* (box): inset left 18 → 2"]],
    ])(
      "is told of with another %s as an element of its own is",
      async (_, css, expected) => {
        const own = `<span class="box"><i style="${THUMB};${css}"></i></span>`;
        const design = row(ON, THUMB);
        assert.deepStrictEqual(await told(design, ON, "", own), expected);
        const drawn = before(`${THUMB};${css}`);
        assert.deepStrictEqual(await told(design, ON, drawn, SPAN), expected);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["left out", ""],
      ["hidden", before(`${THUMB};opacity:0`)],
      ["of no size", before(`${THUMB};transform:scale(0)`)],
      ["clear", before(`${THUMB};background:transparent`)],
      [
        "out of what the box shows",
        `.box{overflow:hidden}${before(`${THUMB};transform:translateX(20px)`)}`,
      ],
      [
        "moved out of what the box shows from a line of text",
        `.box{display:block;overflow:hidden}${before(`display:inline-block;${THUMB};transform:translateX(100px)`)}`,
      ],
      ["a line in its place", before("width:16px;height:2px;background:#fff")],
      [
        "a gradient in its place",
        before(`${THUMB};background:linear-gradient(#fff,#eee)`),
      ],
      [
        "a fill all over the box in its place",
        `.box{position:relative}${before("position:absolute;inset:0;border-radius:10px;background:#1d4ed8")}`,
      ],
      [
        "a ring around the box in its place",
        `.box{position:relative}${before("position:absolute;inset:-4px;border:2px solid #93c5fd;border-radius:14px")}`,
      ],
    ])(
      "is missing where it is %s",
      async (_, rules) => {
        const lines = await told(row(ON, THUMB), ON, rules, SWITCH_INPUT);
        assert.deepStrictEqual(lines, [LOST]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      [
        "a fill over it for the pointer",
        "inset:0;border-radius:50%;background:#2563eb14",
      ],
      [
        "a ring around it",
        "inset:-4px;border:2px solid #93c5fd;border-radius:50%",
      ],
      ["a clear box around it that is pressed as it is", "inset:-12px"],
      ["a dot that is of no size", `inset:4px;${DOT};transform:scale(0)`],
    ])(
      "is none that the design lacks where a box draws %s",
      async (_, css) => {
        const rules = `.box{position:relative}${before(`position:absolute;${css}`)}`;
        assert.deepStrictEqual(
          await told(row(RADIO, ""), RADIO, rules, RADIO_INPUT),
          []
        );
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)(
  "a dot that styles draw beside what an element shows",
  () => {
    const PLAIN =
      "box-sizing:border-box;flex:none;margin:0;border:0;padding:0;font:14px/20px sans-serif;color:#18181b";
    const ROUND = "box-sizing:border-box;flex:none;border-radius:50%";
    const MIDDLE = "display:flex;align-items:center;justify-content:center";
    const line = (inside: string, id = "") =>
      `<div ${id} style="display:flex;align-items:center;gap:8px;font:14px/20px sans-serif">${inside}</div>`;
    const FACE = `url("data:image/svg+xml,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><path d="M0 0h40v40H0z" fill="#f59e0b"/></svg>'
    )}")`;
    const face = (id = "") =>
      `<img ${id} src='${FACE.slice(5, -2)}' alt="" style="display:block;width:40px;height:40px;border-radius:50%">`;
    const INITIALS = `${PLAIN};position:relative;${MIDDLE};width:40px;height:40px;border-radius:50%;background:#dbeafe`;
    const WRAPPER = `${PLAIN};position:relative;width:40px;height:40px`;
    /** A dot at the bottom right corner of an avatar, with a white line around it. */
    const ONLINE = `${ROUND};position:absolute;right:0;bottom:0;width:10px;height:10px;border:2px solid #fff;background:#16a34a`;
    const LAYERS: DesignLayers = {
      box: { crossAlign: "center", name: "Box", type: "row" },
      dot: { name: "Dot", type: "box" },
      icon: { name: "Icon", type: "icon" },
      name: { name: "Name", type: "text" },
      photo: { name: "Photo", type: "image" },
      row: { crossAlign: "center", name: "Row", type: "row" },
      word: { name: "Word", type: "text" },
    };
    /** The design's row: a box with a `look` and what is in it, and a name beside it. */
    const row = (look: string, inside: string) =>
      line(
        `<div data-ed-node="box" style="${look}">${inside}</div><span data-ed-node="name">Ana Bell</span>`,
        'data-ed-node="row"'
      );
    const dot = (css: string) =>
      `<div data-ed-node="dot" style="${css}"></div>`;
    /** What the check says of a build whose box has a `look`, with `rules` for what it draws. */
    const told = async (
      design: string,
      look: string,
      rules: string,
      inside: string,
      tag = "div"
    ) => {
      const build = `<style>.box{${look}}${rules}</style>${line(`<${tag} class="box">${inside}</${tag}><span>Ana Bell</span>`)}`;
      const lines = await against(design, build, LAYERS);
      return lines.slice(1);
    };
    const after = (css: string) => `.box::after{content:'';${css}}`;
    const PHOTO_DESIGN = row(
      WRAPPER,
      face('data-ed-node="photo"') + dot(ONLINE)
    );
    const INITIALS_DESIGN = row(
      INITIALS,
      `<span data-ed-node="word">AB</span>${dot(ONLINE)}`
    );

    it(
      "is found at the corner of a photo or of initials",
      async () => {
        assert.deepStrictEqual(
          await told(PHOTO_DESIGN, WRAPPER, after(ONLINE), face()),
          []
        );
        assert.deepStrictEqual(
          await told(INITIALS_DESIGN, INITIALS, after(ONLINE), "AB"),
          []
        );
        assert.deepStrictEqual(
          await told(
            INITIALS_DESIGN,
            INITIALS,
            after(ONLINE),
            "<span>AB</span>"
          ),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["half out of its box", WRAPPER, `${ONLINE};right:-3px;bottom:-3px`],
      [
        "cut by its box",
        `${WRAPPER};overflow:hidden`,
        `${ONLINE};right:-3px;bottom:-3px`,
      ],
      [
        "with a line that a shadow draws",
        WRAPPER,
        `${ONLINE};border:0;box-shadow:0 0 0 2px #fff`,
      ],
      [
        "with a line that an outline draws",
        WRAPPER,
        `${ONLINE};border:0;outline:2px solid #fff`,
      ],
    ])(
      "is found at the corner of a photo %s",
      async (_, look, css) => {
        const design = row(look, face('data-ed-node="photo"') + dot(css));
        assert.deepStrictEqual(
          await told(design, look, after(css), face()),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found at the corner of a photo while it moves, wherever it is then",
      async () => {
        const moving = `@keyframes hop{from{translate:-12px -9px}}${after(`${ONLINE};animation:hop 600s linear infinite`)}`;
        assert.deepStrictEqual(
          await told(PHOTO_DESIGN, WRAPPER, moving, face()),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["", FACE.replaceAll('"', "'")],
      [", from an address that names no file", "url('/photos/8812')"],
    ])(
      "is found on a photo that is the background of its box%s, and missing where none is drawn",
      async (_, image) => {
        const look = `${WRAPPER};border-radius:50%;background:${image} center/cover`;
        assert.deepStrictEqual(
          await told(PHOTO_DESIGN, look, after(ONLINE), ""),
          []
        );
        assert.deepStrictEqual(await told(PHOTO_DESIGN, look, "", ""), [
          "1. *Dot* (dot) is missing",
        ]);
      },
      BROWSER_TIMEOUT
    );

    const bell = (id = "") =>
      `<svg ${id} viewBox="0 0 16 16" style="display:block;width:16px;height:16px"><path d="M4 11V7a4 4 0 0 1 8 0v4H3h10M7 13h2" fill="none" stroke="#18181b"/></svg>`;
    const BUTTON = `${PLAIN};appearance:none;position:relative;${MIDDLE};width:36px;height:36px;border:1px solid #e4e4e7;border-radius:8px;background:none`;
    /** A dot at the top right corner of a button, for what is not read yet. */
    const UNSEEN = `${ROUND};position:absolute;right:6px;top:6px;width:8px;height:8px;background:#dc2626`;
    const BUTTON_DESIGN = row(
      BUTTON,
      bell('data-ed-node="icon"') + dot(UNSEEN)
    );
    const overlay = (css: string) =>
      `.box::before{content:'';position:absolute;${css}}`;
    const OVERLAY = overlay("inset:0;background:#00000014");
    const RING = overlay(
      "inset:-4px;border:2px solid #2563eb;border-radius:12px"
    );
    const HIT_AREA = overlay("inset:-8px");

    it(
      "is found at the corner of a button with an icon",
      async () => {
        assert.deepStrictEqual(
          await told(BUTTON_DESIGN, BUTTON, after(UNSEEN), bell(), "button"),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["a fill all over it", OVERLAY],
      ["a ring around it", RING],
      ["a larger area to press", HIT_AREA],
    ])(
      "is found on a button that draws %s too, and missing where that is all it draws",
      async (_, rules) => {
        assert.deepStrictEqual(
          await told(
            BUTTON_DESIGN,
            BUTTON,
            rules + after(UNSEEN),
            bell(),
            "button"
          ),
          []
        );
        assert.deepStrictEqual(
          await told(BUTTON_DESIGN, BUTTON, rules, bell(), "button"),
          ["1. *Dot* (dot) is missing"]
        );
      },
      BROWSER_TIMEOUT
    );

    const PRESSED = `<div data-ed-node="button" style="${BUTTON}">${bell('data-ed-node="icon"')}</div>`;

    it.each([
      ["in a box with it", PRESSED],
      [
        "in a box of its own, in one with it",
        `<div data-ed-node="holder" style="${WRAPPER};width:36px;height:36px">${PRESSED}</div>`,
      ],
    ])(
      "is found at the corner of a button that the design has %s",
      async (_, held) => {
        const design = row(
          `${WRAPPER};width:36px;height:36px`,
          held + dot(UNSEEN)
        );
        const layers: DesignLayers = {
          ...LAYERS,
          button: { crossAlign: "center", name: "Button", type: "row" },
          holder: { name: "Holder", type: "row" },
        };
        const of = async (rules: string) => {
          const build = `<style>.box{${BUTTON}}${rules}</style>${line(`<button class="box">${bell()}</button><span>Ana Bell</span>`)}`;
          const lines = await against(design, build, layers);
          return lines.slice(1);
        };
        assert.deepStrictEqual(await of(after(UNSEEN)), []);
        assert.deepStrictEqual(
          await of(after(UNSEEN.replace("#dc2626", "#16a34a"))),
          ["1. *Dot* (dot): fill #dc2626 → #16a34a"]
        );
        assert.deepStrictEqual(await of(""), ["1. *Dot* (dot) is missing"]);
      },
      BROWSER_TIMEOUT
    );

    const WORD_ROW = `${PLAIN};display:flex;align-items:center;gap:8px`;
    const PAID = `${ROUND};width:8px;height:8px;background:#16a34a`;
    const paid = (word: string) => `<span data-ed-node="word">${word}</span>`;
    const STATUS_DESIGN = row(WORD_ROW, dot(PAID) + paid("Paid"));
    const before = (css: string) => `.box::before{content:'';${css}}`;

    it.each([
      ["in a row", WORD_ROW, PAID, "Paid"],
      [
        "in the line of the word",
        PLAIN,
        `${PAID};display:inline-block;margin-right:8px`,
        "Paid",
      ],
      [
        "placed in the padding",
        `${PLAIN};position:relative;padding-left:16px`,
        `${PAID};position:absolute;left:0;top:6px`,
        "Paid",
      ],
      [
        "in a row from right to left",
        `${WORD_ROW};direction:rtl`,
        PAID,
        "Paid",
      ],
      [
        "that wraps",
        `${WORD_ROW};align-items:flex-start;width:120px`,
        `${PAID};margin-top:6px`,
        "Waiting for the bank to answer",
      ],
    ])(
      "is found before a word %s",
      async (_, look, css, word) => {
        assert.deepStrictEqual(
          await told(row(look, dot(css) + paid(word)), look, before(css), word),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found after a word",
      async () => {
        assert.deepStrictEqual(
          await told(
            row(WORD_ROW, paid("Paid") + dot(PAID)),
            WORD_ROW,
            after(PAID),
            "Paid"
          ),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found on a photo that draws a smaller fill over it too, before the dot",
      async () => {
        const scrim = overlay("inset:2px;background:#0003;border-radius:50%");
        assert.deepStrictEqual(
          await told(PHOTO_DESIGN, WRAPPER, scrim + after(ONLINE), face()),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      [
        "another fill",
        "background:#7c3aed",
        "*Dot* (dot): fill #16a34a → #7c3aed",
      ],
      ["another radius", "border-radius:2px", "*Dot* (dot): radius 999 → 2"],
      [
        "another size",
        "width:12px;height:12px",
        "*Dot* (dot): size 10×10 → 12×12",
      ],
      [
        "another line",
        "border-color:#7c3aed",
        "*Dot* (dot): border 2 #ffffff → 2 #7c3aed",
      ],
      ["another corner", "bottom:auto;top:0", "*Box* (box): inset top 30 → 0"],
    ])(
      "is told of once where it has %s, as an element of its own is",
      async (_, css, difference) => {
        const wrong = `${ONLINE};${css}`;
        assert.deepStrictEqual(
          await told(PHOTO_DESIGN, WRAPPER, after(wrong), face()),
          [`1. ${difference}`]
        );
        const own = `${face()}<i style="display:block;${wrong}"></i>`;
        assert.deepStrictEqual(await told(PHOTO_DESIGN, WRAPPER, "", own), [
          `1. ${difference}`,
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found on a button that draws its icon in its styles too",
      async () => {
        const sign = (id = "") =>
          `<img ${id} src='${FACE.slice(5, -2)}' alt="" style="display:block;width:16px;height:16px">`;
        const drawn = `.box::before{content:'';width:16px;height:16px;background:${FACE} center/contain no-repeat}`;
        const design = row(BUTTON, sign('data-ed-node="icon"') + dot(UNSEEN));
        assert.deepStrictEqual(
          await told(design, BUTTON, drawn + after(UNSEEN), "", "button"),
          []
        );
        assert.deepStrictEqual(
          await told(design, BUTTON, drawn, "", "button"),
          ["1. *Dot* (dot) is missing"]
        );
      },
      BROWSER_TIMEOUT
    );

    const SLOT = `${PLAIN};${MIDDLE};width:16px;height:16px`;
    const AWAY = `${ROUND};width:8px;height:8px;background:#2563eb`;
    /** A row with a dot alone in the box at its end, after what is `inside` it. */
    const slotted = (inside: string) =>
      line(
        `${inside}<div data-ed-node="slot" style="${SLOT}">${dot(AWAY)}</div>`,
        'data-ed-node="row"'
      );
    const SLOTTED: DesignLayers = {
      ...LAYERS,
      slot: { crossAlign: "center", name: "Slot", type: "row" },
    };

    it.each([
      ["a fill over a photo", "inset:2px;background:#0003;border-radius:50%"],
      [
        "a line beside a photo",
        "left:0;top:0;width:3px;height:40px;background:#111",
      ],
      ["a dot on a photo", ONLINE],
    ])(
      "is found alone in its box where the styles of another draw %s",
      async (_, css) => {
        const design = slotted(
          `${face('data-ed-node="photo"')}<span data-ed-node="name">Ana Bell</span>`
        );
        const styles = `.face{${WRAPPER}}.face::after{content:'';position:absolute;${css}}.slot{${SLOT}}.slot::before{content:'';${AWAY}}`;
        const build = `<style>${styles}</style>${line(`<div class="face">${face()}</div><span>Ana Bell</span><div class="slot"></div>`)}`;
        const lines = await against(design, build, SLOTTED);
        assert.deepStrictEqual(lines.slice(1), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found before a word where the styles of the next draw a line under that",
      async () => {
        const design = line(
          `${dot(PAID)}${paid("Paid")}<span data-ed-node="name">Ana Bell</span>`,
          'data-ed-node="row"'
        );
        const styles = `.box{display:flex;align-items:center;gap:8px}${before(PAID)}.link{position:relative}.link::after{content:'';position:absolute;left:0;right:0;bottom:0;height:1px;background:#18181b}`;
        const build = `<style>${styles}</style>${line('<span class="box">Paid</span><span class="link">Ana Bell</span>')}`;
        const lines = await against(design, build, LAYERS);
        assert.deepStrictEqual(lines.slice(1), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found before each of two words where the second draws a fill over it too",
      async () => {
        const layers: DesignLayers = {
          ...LAYERS,
          dot2: { name: "Dot 2", type: "box" },
        };
        const design = line(
          `${dot(PAID)}${paid("Paid")}<div data-ed-node="dot2" style="${PAID}"></div><span data-ed-node="name">Ana Bell</span>`,
          'data-ed-node="row"'
        );
        const styles = `.box{display:flex;align-items:center;gap:8px}${before(PAID)}.lit{position:relative}.lit::after{content:'';position:absolute;inset:2px;background:#0003}`;
        const build = `<style>${styles}</style>${line('<span class="box">Paid</span><span class="box lit">Ana Bell</span>')}`;
        const lines = await against(design, build, layers);
        assert.deepStrictEqual(lines.slice(1), []);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is found before its own word where the row wraps between the next dot and its word",
      async () => {
        const marks = [
          ["Paid", "#16a34a"],
          ["Due", "#f59e0b"],
          ["Late", "#dc2626"],
        ] as const;
        const layers: DesignLayers = {
          ...LAYERS,
          ...Object.fromEntries(
            marks.flatMap(([word], k) => [
              [`dot${k}`, { name: `Dot ${k}`, type: "box" }],
              [`word${k}`, { name: word, type: "text" }],
            ])
          ),
        };
        const key = (inside: string, id = "") =>
          `<div ${id} style="${WORD_ROW};flex-wrap:wrap;width:132px">${inside}</div>`;
        const design = key(
          marks
            .map(
              ([word, fill], k) =>
                `<div data-ed-node="dot${k}" style="${PAID};background:${fill}"></div><span data-ed-node="word${k}">${word}</span>`
            )
            .join(""),
          'data-ed-node="row"'
        );
        const build = marks
          .map(
            ([word, fill], k) =>
              `<style>.mark${k}{${WORD_ROW}}.mark${k}::before{content:'';${PAID};background:${fill}}</style><span class="mark${k}">${word}</span>`
          )
          .join("");
        const lines = await against(design, key(build), layers);
        // The last dot is at the end of the first line in the design, and before its word here.
        const others = lines.filter((one) =>
          ["dot0", "dot1", "fill"].some((of) => one.includes(of))
        );
        assert.deepStrictEqual(others, []);
        assert.include(lines[0], "8 of 9 layers found");
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of another fill beside initials, an icon and a word",
      async () => {
        const wrong = ";background:#7c3aed";
        assert.deepStrictEqual(
          await told(INITIALS_DESIGN, INITIALS, after(ONLINE + wrong), "AB"),
          ["1. *Dot* (dot): fill #16a34a → #7c3aed"]
        );
        assert.deepStrictEqual(
          await told(
            BUTTON_DESIGN,
            BUTTON,
            after(UNSEEN + wrong),
            bell(),
            "button"
          ),
          ["1. *Dot* (dot): fill #dc2626 → #7c3aed"]
        );
        assert.deepStrictEqual(
          await told(STATUS_DESIGN, WORD_ROW, before(PAID + wrong), "Paid"),
          ["1. *Dot* (dot): fill #16a34a → #7c3aed"]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["a fill all over it", OVERLAY],
      ["a ring around it", RING],
      ["a larger area to press", HIT_AREA],
    ])(
      "is not asked of a photo or a word whose design has none and whose styles draw %s",
      async (_, rules) => {
        const avatarAlone = row(WRAPPER, face('data-ed-node="photo"'));
        assert.deepStrictEqual(
          await told(avatarAlone, WRAPPER, rules, face()),
          []
        );
        const look = `${WORD_ROW};position:relative`;
        assert.deepStrictEqual(
          await told(row(look, paid("Paid")), look, rules, "Paid"),
          []
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of on the other side of its word",
      async () => {
        assert.deepStrictEqual(
          await told(STATUS_DESIGN, WORD_ROW, after(PAID), "Paid"),
          ["1. *Box* (box): order Dot, Paid → Paid, Dot"]
        );
      },
      BROWSER_TIMEOUT
    );

    it(
      "is told of on the row it is in where two rows have each other's",
      async () => {
        const rows = (first: string, second: string) =>
          [
            ["1", "Paid", first],
            ["2", "Late", second],
          ] as const;
        const FILLS = ["#16a34a", "#dc2626"] as const;
        const layers: DesignLayers = Object.fromEntries(
          ["1", "2"].flatMap((id) => [
            [
              `row${id}`,
              { crossAlign: "center", name: `Row ${id}`, type: "row" },
            ],
            [`dot${id}`, { name: `Dot ${id}`, type: "box" }],
            [`word${id}`, { name: `Word ${id}`, type: "text" }],
          ])
        );
        const design = rows(...FILLS)
          .map(
            ([id, word, fill]) =>
              `<div data-ed-node="row${id}" style="${WORD_ROW}"><div data-ed-node="dot${id}" style="${PAID};background:${fill}"></div><span data-ed-node="word${id}">${word}</span></div>`
          )
          .join("");
        const build = (first: string, second: string) =>
          rows(first, second)
            .map(
              ([id, word, fill]) =>
                `<style>.r${id}{${WORD_ROW}}.r${id}::before{content:'';${PAID};background:${fill}}</style><div class="r${id}">${word}</div>`
            )
            .join("");
        const right = await against(design, build(...FILLS), layers);
        assert.deepStrictEqual(right.slice(1), []);
        const swapped = await against(
          design,
          build(FILLS[1], FILLS[0]),
          layers
        );
        assert.deepStrictEqual(swapped.slice(1), [
          "1. *Dot 1* (dot1): fill #16a34a → #dc2626",
          "2. *Dot 2* (dot2): fill #dc2626 → #16a34a",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it(
      "is missing where its element draws a line alone, and nothing is said of that",
      async () => {
        const tab = `${PLAIN};position:relative;padding:8px 16px`;
        const at = `${ROUND};position:absolute;right:4px;top:6px;width:6px;height:6px;background:#dc2626`;
        const layers: DesignLayers = Object.fromEntries(
          ["1", "2"].flatMap((id) => [
            [`tab${id}`, { name: `Tab ${id}`, type: "row" }],
            [`dot${id}`, { name: `Dot ${id}`, type: "box" }],
            [`word${id}`, { name: `Word ${id}`, type: "text" }],
          ])
        );
        const design = line(
          [
            ["1", "Inbox"],
            ["2", "Archive"],
          ]
            .map(
              ([id, word]) =>
                `<div data-ed-node="tab${id}" style="${tab}"><span data-ed-node="word${id}" style="display:block">${word}</span><div data-ed-node="dot${id}" style="${at}"></div></div>`
            )
            .join("")
        );
        const styles = `.tab{${tab}}.new::after{content:'';${at}}.on::before{content:'';position:absolute;left:0;right:0;bottom:0;height:2px;background:#2563eb}`;
        const build = `<style>${styles}</style>${line('<div class="tab new">Inbox</div><div class="tab on">Archive</div>')}`;
        const lines = await against(design, build, layers);
        assert.deepStrictEqual(lines.slice(1), [
          "1. *Dot 2* (dot2) is missing",
        ]);
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["left out", ""],
      ["hidden", after(`${ONLINE};display:none`)],
      ["faded out", after(`${ONLINE};opacity:0`)],
      [
        "drawn as a gradient",
        after(`${ONLINE};background:linear-gradient(#16a34a,#15803d)`),
      ],
    ])(
      "is missing where it is %s",
      async (_, rules) => {
        assert.deepStrictEqual(
          await told(PHOTO_DESIGN, WRAPPER, rules, face()),
          ["1. *Dot* (dot) is missing"]
        );
      },
      BROWSER_TIMEOUT
    );

    it.each([
      ["a fill all over it", OVERLAY],
      ["a ring around it", RING],
      ["a larger area to press", HIT_AREA],
      ["a dot", after(UNSEEN)],
      [
        "a line at its end",
        after(
          "position:absolute;left:8px;right:8px;bottom:0;height:2px;background:#2563eb"
        ),
      ],
    ])(
      "is not asked of a box whose design has none and whose styles draw %s",
      async (_, rules) => {
        assert.deepStrictEqual(
          await told(
            row(BUTTON, bell('data-ed-node="icon"')),
            BUTTON,
            rules,
            bell(),
            "button"
          ),
          []
        );
      },
      BROWSER_TIMEOUT
    );
  }
);

describe.skipIf(CHROME === undefined)("a layer's place in its group", () => {
  const TEXT = "margin:0;font:14px/20px Arial,sans-serif;color:#18181b";
  const at = (x: number, y: number) =>
    `position:absolute;left:${x}px;top:${y}px`;
  const named = (id: string) => (id === "" ? "" : `data-ed-node="${id}"`);
  const box = (css: string, inside = "", id = "") =>
    `<div ${named(id)} style="box-sizing:border-box;flex:none;${css}">${inside}</div>`;
  const text = (words: string, css: string, id = "") =>
    `<p ${named(id)} style="${TEXT};${css}">${words}</p>`;
  const LAYERS: DesignLayers = {
    avatar: { height: 40, name: "Avatar", type: "group", width: 40 },
    badge: { height: 20, name: "Badge", type: "box", width: 60 },
    card: { height: 80, name: "Card", type: "group", width: 300 },
    dot: { height: 12, name: "Dot", type: "box", width: 12 },
    icon: { height: 40, name: "Icon", type: "box", width: 40 },
    initials: { height: 40, name: "Initials", type: "box", width: 40 },
    letters: { name: "Letters", type: "text" },
    name: { name: "Name", type: "text" },
    note: { name: "Note", type: "text" },
    photo: { height: 40, name: "Photo", type: "image", width: 40 },
    row: { crossAlign: "center", name: "Row", type: "row" },
    title: { name: "Title", type: "text" },
  };
  /** The differences that the check lists of `build` against `design`. */
  const told = async (design: string, build: string, layers = LAYERS) => {
    const lines = await against(design, build, layers);
    return lines.slice(1);
  };
  /** A row of `inside` and a name, as the design has it with `isDesign`. */
  const beside = (inside: string, isDesign = false) =>
    box(
      "display:flex;align-items:center;gap:8px",
      inside + text("Ana Bell", "", isDesign ? "name" : ""),
      isDesign ? "row" : ""
    );

  const PICTURE = `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><path d="M0 0h40v40H0z" fill="#f59e0b"/></svg>'
  )}`;
  const face = (css = "", id = "") =>
    `<img ${named(id)} src="${PICTURE}" alt="" style="display:block;width:40px;height:40px;border-radius:50%;${css}">`;
  const FILLED =
    "display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;background:#dbeafe";
  const initials = (css = "") => box(`${FILLED};${css}`, text("AB", ""));
  const DOT = "width:12px;height:12px;border-radius:50%;background:#16a34a";
  const dot = (css: string, id = "") => box(`${DOT};${css}`, "", id);
  const AVATAR = "position:relative;width:40px;height:40px";
  const held = (inside: string, css = "") => box(`${AVATAR};${css}`, inside);
  /** The design's avatar, a group: what shows a person, and a dot at `x`, `y` in it. */
  const drawn = (shown: string, x = 28, y = 28) =>
    beside(box(AVATAR, shown + dot(at(x, y), "dot"), "avatar"), true);
  const WITH_PHOTO = drawn(face(at(0, 0), "photo"));
  const WITH_INITIALS = drawn(
    box(`${FILLED};${at(0, 0)}`, text("AB", "", "letters"), "initials")
  );

  it.each([
    ["top right", at(28, 0), ["1. *Dot* (dot): inset bottom 0 → 28"]],
    ["bottom left", at(0, 28), ["1. *Dot* (dot): inset right 0 → 28"]],
    [
      "top left",
      at(0, 0),
      [
        "1. *Dot* (dot): inset bottom 0 → 28",
        "2. *Dot* (dot): inset right 0 → 28",
      ],
    ],
  ])(
    "is told of once, on the layer, where a dot is at the %s of a photo or of initials",
    async (_, place, lines) => {
      assert.deepStrictEqual(
        await told(WITH_PHOTO, beside(held(face() + dot(place)))),
        lines
      );
      assert.deepStrictEqual(
        await told(WITH_INITIALS, beside(held(initials() + dot(place)))),
        lines
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["by its right and bottom", "position:absolute;right:0;bottom:0"],
    ["by its insets", "position:absolute;inset:auto 0 0 auto"],
    ["by margins", "margin:-12px 0 0 28px"],
    [
      "by a transform",
      "position:absolute;left:0;top:0;transform:translate(28px,28px)",
    ],
    [
      "by a transform of its own size",
      "position:absolute;left:100%;top:100%;transform:translate(-100%,-100%)",
    ],
  ])(
    "is the design's where the build places it %s",
    async (_, css) => {
      assert.deepStrictEqual(
        await told(WITH_PHOTO, beside(held(face() + dot(css)))),
        []
      );
      assert.deepStrictEqual(
        await told(WITH_INITIALS, beside(held(initials() + dot(css)))),
        []
      );
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "in one cell of a grid",
      box(
        "display:grid",
        face("grid-area:1/1") +
          dot("grid-area:1/1;align-self:end;justify-self:end")
      ),
    ],
    [
      "in a box of its own at the corner",
      held(
        face() + box("position:absolute;right:0;bottom:0;display:flex", dot(""))
      ),
    ],
    [
      "in a box of its own all over the photo",
      held(
        face() +
          box(
            "position:absolute;inset:0;display:flex;align-items:end;justify-content:end",
            dot("")
          )
      ),
    ],
    [
      "in the box's styles",
      `<style>.of::after{content:'';position:absolute;right:0;bottom:0;${DOT}}</style><div class="of" style="flex:none;${AVATAR}">${face()}</div>`,
    ],
  ])(
    "is the design's where the build has a dot %s",
    async (_, built) => {
      assert.deepStrictEqual(await told(WITH_PHOTO, beside(built)), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is compared too where a dot is in the box's styles",
    async () => {
      const build = beside(
        `<style>.of::after{content:'';position:absolute;right:0;top:0;${DOT}}</style><div class="of" style="flex:none;${AVATAR}">${face()}</div>`
      );
      assert.deepStrictEqual(await told(WITH_PHOTO, build), [
        "1. *Dot* (dot): inset bottom 0 → 28",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is compared too where the layer hangs out of its group",
    async () => {
      const design = drawn(face(at(0, 0), "photo"), 32, 32);
      const built = (css: string) =>
        told(design, beside(held(face() + dot(`position:absolute;${css}`))));
      assert.deepStrictEqual(await built("right:-4px;bottom:-4px"), []);
      assert.deepStrictEqual(await built("right:-4px;top:-4px"), [
        "1. *Dot* (dot): inset bottom -4 → 32",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is compared too in a group the build has no box for",
    async () => {
      const built = (x: number, y: number) =>
        told(
          WITH_PHOTO,
          beside(
            face("flex:none") +
              dot(`margin:${2 * y - 28}px ${28 - x}px 0 ${x - 48}px`)
          )
        );
      assert.deepStrictEqual(await built(28, 28), []);
      assert.deepStrictEqual(await built(28, 0), [
        "1. *Dot* (dot): inset bottom 0 → 28",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told of on the one avatar of a list that has it wrong",
    async () => {
      const ids = ["a", "b", "c", "d"];
      const layers = Object.fromEntries(
        ids.flatMap((id) =>
          (["avatar", "photo", "dot"] as const).map((of) => [
            `${of}-${id}`,
            { ...LAYERS[of], name: `${LAYERS[of]?.name} ${id}` },
          ])
        )
      ) as DesignLayers;
      const list = (of: (id: string) => string) =>
        box("display:flex;gap:8px", ids.map(of).join(""));
      const design = list((id) =>
        box(
          AVATAR,
          face(at(0, 0), `photo-${id}`) + dot(at(28, 28), `dot-${id}`),
          `avatar-${id}`
        )
      );
      const build = list((id) =>
        held(face() + dot(at(28, id === "c" ? 0 : 28)))
      );
      assert.deepStrictEqual(await told(design, build, layers), [
        "1. *Dot c* (dot-c): inset bottom 0 → 28",
      ]);
    },
    BROWSER_TIMEOUT
  );

  interface Card {
    readonly badgeAt?: readonly [number, number];
    /** Where its icon is, or that it is left out. */
    readonly iconAt?: readonly [number, number] | undefined;
    /** The css of its note, and of its title. */
    readonly note?: string;
    readonly noteAt?: readonly [number, number];
    readonly title?: string;
    readonly titleAt?: readonly [number, number];
    readonly width?: number;
  }
  /** A card with an icon, a title over a note, and a badge at its right. */
  const cardOf = (of: Card = {}, isDesign = false) => {
    const id = (name: string) => (isDesign ? name : "");
    const {
      badgeAt = [220, 30],
      iconAt = [10, 20],
      noteAt = [60, 40],
      titleAt = [60, 20],
      width = 300,
    } = of;
    const square = box(
      `${at(...iconAt)};width:40px;height:40px;background:#dbeafe`,
      "",
      id("icon")
    );
    return box(
      `position:relative;width:${width}px;height:80px;background:#f4f4f5`,
      ("iconAt" in of && of.iconAt === undefined ? "" : square) +
        text(
          "Harbour desk",
          `${at(...titleAt)};${of.title ?? ""}`,
          id("title")
        ) +
        text(
          "Open until six",
          `${at(...noteAt)};${of.note ?? ""}`,
          id("note")
        ) +
        box(
          `${at(...badgeAt)};width:60px;height:20px;background:#fecaca`,
          "",
          id("badge")
        ),
      id("card")
    );
  };
  const CARD = cardOf({}, true);

  it.each([
    [
      "a badge left of its place",
      { badgeAt: [210, 30] },
      ["1. *Badge* (badge): inset right 20 → 30"],
    ],
    [
      "a badge off on both axes",
      { badgeAt: [210, 20] },
      [
        "1. *Badge* (badge): inset top 30 → 20",
        "2. *Badge* (badge): inset right 20 → 30",
      ],
    ],
    [
      "a title right of its place",
      { titleAt: [66, 20] },
      ["1. *Title* (title): inset left 60 → 66"],
    ],
    [
      "a title and its note in each other's place",
      { noteAt: [60, 20], titleAt: [60, 40] },
      [
        "1. *Title* (title): inset top 20 → 40",
        "2. *Note* (note): inset bottom 20 → 40",
      ],
    ],
    [
      "a note further down than its larger title pushes it",
      { noteAt: [60, 60], title: "font-size:18px;line-height:26px" },
      [
        '1. Text "Harbour desk" (title): size 14 → 18',
        "2. *Note* (note): inset bottom 20 → 0",
      ],
    ],
    [
      "each thing elsewhere, two of them by as much",
      {
        badgeAt: [180, 30],
        iconAt: [250, 20],
        noteAt: [10, 40],
        titleAt: [10, 20],
      },
      [
        "1. *Icon* (icon): inset left 10 → 250",
        "2. *Title* (title): inset left 60 → 10",
        "3. *Note* (note): inset left 60 → 10",
        "4. *Badge* (badge): inset right 20 → 60",
      ],
    ],
    [
      "a badge that went elsewhere than the rest",
      {
        badgeAt: [200, 30],
        iconAt: [18, 20],
        noteAt: [68, 40],
        titleAt: [68, 20],
      },
      [
        "1. *Card* (card): inset left 10 → 18",
        "2. *Badge* (badge): inset right 20 → 40",
      ],
    ],
  ] as const)(
    "is told of along each axis it is off on: %s",
    async (_, of, lines) => {
      assert.deepStrictEqual(await told(CARD, cardOf(of)), [...lines]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["within the tolerance", { badgeAt: [221, 31] }],
    ["whose text has a wider box than its words", { title: "width:220px" }],
    [
      "whose text is centred in its box",
      {
        note: "left:20px;width:178px;text-align:center",
        noteAt: [0, 40],
      },
    ],
  ] as const)(
    "says nothing of a card %s",
    async (_, of) => {
      const design = cardOf(
        "noteAt" in of ? { note: "width:98px;text-align:center" } : {},
        true
      );
      assert.deepStrictEqual(await told(design, cardOf(of)), []);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is the design's where each thing is in a box of its own all over the card",
    async () => {
      const over = (x: number, y: number, inside: string) =>
        box(
          `position:absolute;inset:0;display:flex;align-items:start;padding:${y}px 0 0 ${x}px`,
          inside
        );
      const build = box(
        "position:relative;width:300px;height:80px;background:#f4f4f5",
        over(10, 20, box("width:40px;height:40px;background:#dbeafe")) +
          over(60, 20, text("Harbour desk", "")) +
          over(60, 40, text("Open until six", "")) +
          over(220, 30, box("width:60px;height:20px;background:#fecaca"))
      );
      assert.deepStrictEqual(await told(CARD, build), []);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["with a box of its own", true],
    ["with no box of its own", false],
  ])(
    "is held to the inner of two groups, which the build has %s",
    async (_, hasBox) => {
      const board = (x: number, y: number, isDesign: boolean) => {
        const id = (name: string) => (isDesign ? name : "");
        const isHeld = isDesign || hasBox;
        const [left, top] = isHeld ? [0, 0] : [20, 30];
        const inside =
          face(at(left, top), id("photo")) +
          dot(at(left + x, top + y), id("dot"));
        return box(
          "position:relative;width:200px;height:100px",
          (isHeld
            ? box(`${at(20, 30)};width:40px;height:40px`, inside, id("avatar"))
            : inside) +
            text("Pilot", at(100, 60), id("note")) +
            box(
              `${at(140, 10)};width:60px;height:20px;background:#fecaca`,
              "",
              id("badge")
            ),
          id("board")
        );
      };
      const layers: DesignLayers = {
        ...LAYERS,
        board: { height: 100, name: "Board", type: "group", width: 200 },
      };
      const design = board(28, 28, true);
      assert.deepStrictEqual(
        await told(design, board(28, 28, false), layers),
        []
      );
      assert.deepStrictEqual(await told(design, board(28, 0, false), layers), [
        "1. *Dot* (dot): inset bottom 0 → 28",
      ]);
    },
    BROWSER_TIMEOUT
  );

  type Point = readonly [number, number];
  /** A high group with a caption, and a group of three things in it, which the build has no box for. */
  const board = (places?: readonly [Point, Point, Point]) => {
    const isDesign = places === undefined;
    const [photoAt, dotAt, badgeAt] = isDesign
      ? ([
          [0, 0],
          [48, 28],
          [90, 10],
        ] as const)
      : places;
    const id = (name: string) => (isDesign ? name : "");
    const inside =
      face(at(...photoAt), id("photo")) +
      dot(at(...dotAt), id("dot")) +
      box(
        `${at(...badgeAt)};width:30px;height:20px;background:#fecaca`,
        "",
        id("badge")
      );
    return box(
      "position:relative;width:200px;height:200px",
      (isDesign
        ? box(`${at(0, 20)};width:120px;height:40px`, inside, "avatar")
        : inside) + text("Pilot", at(150, 140), id("note")),
      id("board")
    );
  };
  it.each([
    [
      "all of it moved on both axes",
      [
        [16, 30],
        [64, 58],
        [106, 40],
      ],
      [
        "1. *Avatar* (avatar): inset top 20 → 30",
        "2. *Avatar* (avatar): inset left 0 → 16",
      ],
    ],
    [
      "all of it moved and its dot elsewhere still",
      [
        [16, 20],
        [80, 48],
        [106, 30],
      ],
      [
        "1. *Avatar* (avatar): inset left 0 → 16",
        "2. *Dot* (dot): inset left 48 → 64",
      ],
    ],
    [
      "the two at its ends moved apart",
      [
        [-20, 20],
        [48, 48],
        [130, 30],
      ],
      [
        "1. *Photo* (photo): inset left 0 → -20",
        "   - follows from it: *Board* (board): inset left 0 → -20",
        "2. *Badge* (badge): inset right 0 → -40",
      ],
    ],
  ] as const)(
    "is told of in a group within a group that the build has no box for: %s",
    async (_, places, lines) => {
      const layers: DesignLayers = {
        ...LAYERS,
        avatar: { height: 40, name: "Avatar", type: "group", width: 120 },
        badge: { height: 20, name: "Badge", type: "box", width: 30 },
        board: { height: 200, name: "Board", type: "group", width: 200 },
      };
      assert.deepStrictEqual(await told(board(), board(places), layers), [
        ...lines,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is the photo's own where that moved in a group the build has no box for",
    async () => {
      const build = beside(
        face("flex:none;margin-left:10px") + dot("margin:28px 0 0 -30px")
      );
      assert.deepStrictEqual(await told(WITH_PHOTO, build), [
        "1. *Photo* (photo): inset left 0 → 10",
        "   - follows from it: *Row* (row): inset left 0 → 10",
        "   - follows from it: *Row* (row): gap 8 → -2",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is told of as in any box where a field is drawn as a group",
    async () => {
      const FRAMED =
        "box-sizing:border-box;width:240px;height:40px;border:1px solid #71717a;border-radius:8px";
      const lens = (css: string, id = "") =>
        box(`${css};width:16px;height:16px;background:#71717a`, "", id);
      const design = box(
        `position:relative;${FRAMED}`,
        text("Search berths", `${at(35, 9)};color:#757575`, "title") +
          lens(at(11, 11), "icon"),
        "card"
      );
      const built = (left: number) =>
        told(
          design,
          box(
            "position:relative;width:240px;height:40px",
            `<input placeholder="Search berths" style="${TEXT};${FRAMED};padding:0 12px 0 35px">` +
              lens(at(left, 12))
          ),
          {
            ...LAYERS,
            card: { height: 40, name: "Field", type: "group", width: 240 },
            icon: { height: 16, name: "Icon", type: "box", width: 16 },
          }
        );
      assert.deepStrictEqual(await built(12), []);
      assert.deepStrictEqual(await built(17), ["1. *Field* (card): gap 8 → 3"]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "has the space beside the group told of under it where the layer reaches into that",
    async () => {
      const build = beside(held(face() + dot(at(34, 28))));
      assert.deepStrictEqual(await told(WITH_PHOTO, build), [
        "1. *Dot* (dot): inset right 0 → -6",
        "   - follows from it: *Row* (row): gap 8 → 2",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is the group's own where all of what it holds has moved",
    async () => {
      const build = cardOf({
        badgeAt: [228, 30],
        iconAt: [18, 20],
        noteAt: [68, 40],
        titleAt: [68, 20],
      });
      assert.deepStrictEqual(await told(CARD, build), [
        "1. *Card* (card): inset right 20 → 12",
        "2. *Card* (card): inset left 10 → 18",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["the right", { badgeAt: [260, 30], width: 340 }, []],
    [
      "the left",
      { width: 340 },
      ["   - follows from it: *Card* (card): inset right 20 → 60"],
    ],
    [
      "neither, by less than the group grew",
      { badgeAt: [230, 30], width: 340 },
      ["   - follows from it: *Badge* (badge): inset right 20 → 50"],
    ],
  ] as const)(
    "is right in a wider group where a layer keeps its distance from %s",
    async (_, of, follows) => {
      assert.deepStrictEqual(await told(CARD, cardOf(of)), [
        "1. *Card* (card): size 300×80 → 340×80",
        ...follows,
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    [
      "in another face",
      { title: "font-family:Courier New,monospace" },
      ['1. Text "Harbour desk" (title): face arial → courier new'],
    ],
    [
      "in a larger size that pushes the note",
      { noteAt: [60, 46], title: "font-size:18px;line-height:26px" },
      [
        '1. Text "Harbour desk" (title): size 14 → 18',
        "   - follows from it: *Card* (card): inset bottom 20 → 14",
      ],
    ],
    [
      "on two lines that push the note",
      { noteAt: [60, 60], title: "width:70px" },
      ["1. *Card* (card): inset bottom 20 → 0"],
    ],
  ] as const)(
    "is the design's where a text %s is all that moves it",
    async (_, of, lines) => {
      assert.deepStrictEqual(await told(CARD, cardOf(of)), [...lines]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["the rest at its place", { iconAt: undefined }],
    [
      "the rest in its room",
      { iconAt: undefined, noteAt: [10, 40], titleAt: [10, 20] },
    ],
  ] as const)(
    "says nothing of the others where a layer is left out, with %s",
    async (_, of) => {
      assert.deepStrictEqual(await told(CARD, cardOf(of)), [
        "1. *Icon* (icon) is missing",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it.each([
    ["the dot left out", "", 40, ["1. *Dot* (dot) is missing"]],
    [
      "a smaller photo and the dot at its corner",
      dot(at(20, 20)),
      32,
      [
        "1. *Photo* (photo): size 40×40 → 32×32",
        "   - follows from it: *Avatar* (avatar): size 40×40 → 32×32",
      ],
    ],
    [
      "a larger photo and the dot at another corner of it",
      dot(at(36, 0)),
      48,
      [
        "1. *Photo* (photo): size 40×40 → 48×48",
        "   - follows from it: *Avatar* (avatar): size 40×40 → 48×48",
        "2. *Dot* (dot): inset bottom 0 → 36",
      ],
    ],
  ])(
    "is held to the sides of an avatar with %s",
    async (_, shape, size, lines) => {
      const css = `width:${size}px;height:${size}px`;
      const build = held(face(css) + shape, css);
      assert.deepStrictEqual(await told(WITH_PHOTO, beside(build)), lines);
    },
    BROWSER_TIMEOUT
  );

  const PANEL = "position:relative;background:#f4f4f5";
  const tag = (css: string, id = "") =>
    box(`width:60px;height:20px;background:#fecaca;${css}`, "", id);
  const block = (css: string, id = "") =>
    box(`width:40px;height:40px;background:#dbeafe;${css}`, "", id);
  const pill = (css: string, words: string, ids = ["", ""]) =>
    box(
      `display:flex;padding:2px 8px;background:#fecaca;${css}`,
      text("New", words, ids[0]),
      ids[1]
    );
  /** Two texts that a group stacks `gap` apart, and a badge that it places at `y`. */
  const stack = (gap: number, y: number, ids = ["", "", "", ""]) =>
    box(
      `${PANEL};width:300px;height:80px`,
      text("Harbour desk", "", ids[0]) +
        text("Open until six", `margin-top:${gap}px`, ids[1]) +
        tag(at(240, y), ids[2]),
      ids[3]
    );
  /** A group around an icon and a badge that nothing says the size of, `width` wide. */
  const open = (width: number, x: number, ids = ["", "", ""]) =>
    box(
      `position:relative;width:${width}px;height:40px`,
      block(at(0, 0), ids[0]) + tag(at(x, 10), ids[1]),
      ids[2]
    );
  const OPEN = { ...LAYERS, card: { name: "Card", type: "group" } } as const;
  const inCard = (inside: string, id = "") =>
    box(`${PANEL};width:300px;height:80px`, inside, id);
  /** A photo and a dot beside it, in a group the build may have no box for. */
  const APART = beside(
    box(
      "position:relative;width:60px;height:40px",
      face(at(0, 0), "photo") + dot(at(48, 28), "dot"),
      "avatar"
    ),
    true
  );
  /** A form of a group: a title, a note over some lines, and a button under them. */
  const form = (x: number, isDesign = false) => {
    const id = (name: string) => (isDesign ? name : "");
    return box(
      `${PANEL};width:240px;height:200px`,
      text("Harbour desk", at(x, 16), id("title")) +
        text(
          "Open until six tonight and until the last boat is in",
          `${at(x, 48)};width:192px`,
          id("note")
        ) +
        tag(at(x, 152), id("badge")),
      id("card")
    );
  };
  const titled = (x: number, ids = ["", ""]) =>
    text("Harbour desk", at(x, 20), ids[0]) +
    text("Open until six", at(x, 40), ids[1]);

  it.each([
    [
      "under what an added box pushes",
      inCard(block(at(10, 20), "icon") + titled(60, ["title", "note"]), "card"),
      inCard(
        block(at(10, 20)) +
          box(`${at(60, 20)};width:16px;height:16px;background:#18181b`) +
          text("Harbour desk", at(80, 20)) +
          text("Open until six", at(60, 40))
      ),
      [
        "1. *Card* (card): a box in it, 16×16 at 60, 20, fill #18181b, is not in the design",
      ],
      LAYERS,
    ],
    [
      "by its own line where what it holds is larger too",
      inCard(
        block(at(0, 0), "icon") + pill(at(200, 30), "", ["letters", "badge"]),
        "card"
      ),
      inCard(
        block(at(0, 0)) + pill(at(160, 30), "font-size:20px;line-height:20px")
      ),
      [
        '1. Text "New" (letters): size 14 → 20',
        "2. *Badge* (badge): inset right 56 → 84",
      ],
      { ...LAYERS, badge: { name: "Badge", type: "row" } },
    ],
    [
      "as the group's where all it holds is texts",
      inCard(titled(16, ["title", "note"]), "card"),
      inCard(titled(24)),
      ["1. *Card* (card): inset left 16 → 24"],
      LAYERS,
    ],
    [
      "as the group's by the thing that is most of it",
      box(AVATAR, dot(at(28, 28), "dot") + face(at(0, 0), "photo"), "avatar"),
      held(dot(at(8, 28)) + face(at(-10, 0))),
      [
        "1. *Avatar* (avatar): inset right 0 → 10",
        "2. *Avatar* (avatar): inset left 0 → -10",
        "3. *Dot* (dot): inset right 0 → 20",
      ],
      LAYERS,
    ],
    [
      "beside texts that the group stacks, whose gap is a gap",
      stack(8, 50, ["title", "note", "badge", "card"]),
      stack(20, 0),
      [
        "1. *Card* (card): gap 8 → 20",
        "2. *Badge* (badge): inset bottom 10 → 60",
      ],
      LAYERS,
    ],
    [
      "beside a photo that is smaller in the middle of its group",
      WITH_PHOTO,
      beside(held(face(`width:32px;height:32px;${at(4, 4)}`) + dot(at(28, 0)))),
      [
        "1. *Photo* (photo): size 40×40 → 32×32",
        "   - follows from it: *Avatar* (avatar): inset left 0 → 4",
        "2. *Dot* (dot): inset bottom 0 → 28",
      ],
      LAYERS,
    ],
    [
      "beside a text on other lines",
      cardOf({ note: "width:70px" }, true),
      cardOf({ badgeAt: [210, 30], note: "width:58px" }),
      ["1. *Badge* (badge): inset right 20 → 30"],
      LAYERS,
    ],
    [
      "in a group that its row stretches and the build does not",
      box(
        "display:flex;gap:8px",
        box(
          "position:relative;width:40px;height:40px",
          face(at(0, 0), "photo") + dot(at(28, 28), "dot"),
          "avatar"
        ) + box("width:60px;height:60px;background:#fecaca", "", "badge"),
        "row"
      ),
      box(
        "display:flex;gap:8px",
        box(
          "position:relative;width:40px",
          face() + dot("position:absolute;right:0;bottom:0")
        ) + box("width:60px;height:60px;background:#fecaca")
      ),
      [
        "1. *Dot* (dot): inset bottom 0 → -20",
        "   - follows from it: *Row* (row): inset bottom 20 → 0",
      ],
      {
        ...LAYERS,
        avatar: { name: "Avatar", type: "group" },
        badge: { height: 60, name: "Badge", type: "box", width: 60 },
      },
    ],
    [
      "with the space beside a group that the build has no box for",
      APART,
      beside(face("flex:none") + dot("margin:28px -6px 0 14px")),
      [
        "1. *Dot* (dot): inset left 48 → 62",
        "   - follows from it: *Row* (row): gap 8 → 2",
      ],
      LAYERS,
    ],
    [
      "as the photo's where that moved to the dot in such a group",
      APART,
      beside(face("flex:none;margin-left:10px") + dot("margin:28px 0 0 -2px")),
      [
        "1. *Photo* (photo): inset left 0 → 10",
        "   - follows from it: *Row* (row): inset left 0 → 10",
      ],
      LAYERS,
    ],
    [
      "on both where an icon and a title have changed places",
      box(
        "position:relative;width:160px;height:40px",
        block(at(0, 0), "icon") + text("Ana Bell", at(52, 10), "title"),
        "card"
      ),
      box(
        "display:flex;align-items:center;gap:12px;width:160px;height:40px",
        text("Ana Bell", "") + block("")
      ),
      [
        "1. *Icon* (icon): inset left 0 → 64",
        "2. *Title* (title): inset left 52 → 0",
      ],
      LAYERS,
    ],
    [
      "alone in a group that is as wide as the page",
      box(AVATAR, face(at(0, 0), "photo") + dot(at(28, 28), "dot"), "avatar"),
      box(
        "position:relative;height:40px;align-self:stretch",
        face() + dot("position:absolute;right:0;bottom:0")
      ),
      ["1. *Dot* (dot): inset right 0 → -1352"],
      LAYERS,
    ],
    [
      "as the group's where all it holds is at another padding",
      form(16, true),
      form(32),
      ["1. *Card* (card): inset left 16 → 32"],
      {
        ...LAYERS,
        card: { height: 200, name: "Card", type: "group", width: 240 },
      },
    ],
    [
      "where the badge under two texts is built over them",
      box(
        `${PANEL};width:240px;height:140px`,
        text("Harbour desk", at(16, 16), "title") +
          text("Open until six", at(16, 40), "note") +
          tag(at(16, 104), "badge"),
        "card"
      ),
      box(
        `${PANEL};width:240px;height:140px;padding:16px`,
        tag("margin-bottom:16px") +
          text("Harbour desk", "margin-bottom:4px") +
          text("Open until six", "")
      ),
      [
        "1. *Card* (card): inset top 16 → 52",
        "2. *Badge* (badge): inset bottom 16 → 104",
      ],
      {
        ...LAYERS,
        card: { height: 140, name: "Card", type: "group", width: 240 },
      },
    ],
    [
      "under a text whose lines are only higher",
      box(
        "position:relative;width:200px;height:100px",
        block(`${at(0, 0)};width:200px;height:100px`, "icon") +
          text("Harbour desk", at(12, 10), "title") +
          text("Open until six", at(12, 40), "note") +
          tag(`${at(12, 70)};background:#16a34a`, "badge"),
        "card"
      ),
      box(
        "position:relative;width:200px;height:100px",
        block(`${at(0, 0)};width:200px;height:100px`) +
          text("Harbour desk", at(12, 10)) +
          text("Open until six", `${at(12, 40)};line-height:28px`) +
          tag(`${at(12, 78)};background:#16a34a`)
      ),
      ["1. *Badge* (badge): inset bottom 10 → 2"],
      {
        ...LAYERS,
        card: { height: 100, name: "Card", type: "group", width: 200 },
        icon: { height: 100, name: "Icon", type: "box", width: 200 },
      },
    ],
    [
      "further than the words of another text push it",
      inCard(block(at(0, 20), "icon") + titled(52, ["title", "note"]), "card"),
      inCard(
        block(at(0, 20)) +
          text("Harbour master", at(80, 20)) +
          text("Open until six", at(80, 40))
      ),
      [
        '1. Text "Harbour desk" → "Harbour master" (title)',
        "2. *Title* (title): inset left 52 → 80",
        "3. *Note* (note): inset left 52 → 80",
      ],
      LAYERS,
    ],
    [
      "once for all of a group the build has no box for, both ways",
      box(
        "position:relative;width:60px;height:200px",
        box(
          `${AVATAR};${at(0, 20)}`,
          face(at(0, 0), "photo") + dot(at(28, 28), "dot"),
          "avatar"
        ) + text("Pilot", at(0, 100), "note"),
        "card"
      ),
      box(
        "position:relative;width:60px;height:200px",
        face(at(16, 30)) + dot(at(44, 58)) + text("Pilot", at(0, 100))
      ),
      [
        "1. *Avatar* (avatar): inset top 20 → 30",
        "2. *Avatar* (avatar): inset left 0 → 16",
      ],
      {
        ...LAYERS,
        card: { height: 200, name: "Card", type: "group", width: 60 },
      },
    ],
    [
      "with what follows from the space beside its group under that",
      box(
        "display:flex;flex-direction:column;align-items:flex-start;width:150px",
        WITH_PHOTO,
        "card"
      ),
      box(
        "display:flex;flex-direction:column;align-items:flex-start;width:150px",
        beside(held(face() + dot(at(28, 0)), "margin-right:10px"))
      ),
      [
        "1. *Row* (row): gap 8 → 18",
        "   - follows from it: *Card* (card): inset right 50 → 40",
        "2. *Dot* (dot): inset bottom 0 → 28",
      ],
      { ...LAYERS, card: { name: "Card", type: "column", width: 150 } },
    ],
    [
      "from the start of a group whose size no line tells of",
      open(300, 240, ["icon", "badge", "card"]),
      open(340, 280),
      ["1. *Badge* (badge): inset left 240 → 280"],
      OPEN,
    ],
  ] as const)(
    "is told of %s",
    async (_, design, build, lines, layers) => {
      assert.deepStrictEqual(await told(design, build, layers), [...lines]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is not held to an element around only some of its group",
    async () => {
      const disc = `${FILLED};${at(0, 0)}`;
      const design = drawn(
        box(disc, "", "initials") + text("AB", at(8, 10), "letters")
      );
      const flowing = (css: string, inside: string) =>
        box(`display:flow-root;${css}`, inside);
      const build = beside(
        flowing(
          "width:80px;height:80px",
          flowing("height:40px", box(FILLED)) +
            flowing("height:20px;margin:-30px 0 0 8px", text("AB", "")) +
            flowing("height:12px;margin:38px 0 0 68px", dot(""))
        )
      );
      const lines = await told(design, build);
      assert.deepStrictEqual(lines, [
        "1. *Avatar* (avatar): size 40×40 → 72×20",
      ]);
    },
    BROWSER_TIMEOUT
  );

  it(
    "is held to its nearest side with the tolerance of an inset",
    async () => {
      const built = (x: number) =>
        told(WITH_PHOTO, beside(held(face() + dot(at(x, 28)), "width:41px")));
      assert.deepStrictEqual(await built(29.8), []);
      assert.deepStrictEqual(await built(25), [
        "1. *Dot* (dot): inset right 0 → 4",
      ]);
    },
    BROWSER_TIMEOUT
  );

  interface Lost {
    /** How far from its place each of its two ends is, and each of its pins. */
    readonly ends?: number;
    readonly pins?: number;
    /** How large each end is, across. */
    readonly wide: number;
  }
  /** A group of two ends with two or three pins between them, in another that has a wall. */
  const inAnother = (isDesign: boolean, { ends = 0, pins = 0, wide }: Lost) => {
    const id = (of: string) => (isDesign ? of : "");
    const from = isDesign ? 0 : 60;
    const part = (of: string, x: number, y: number, css: string) =>
      box(`${at(from + x, from + y)};${css}`, "", id(of));
    const parts =
      part("end-a", ends, 0, `width:${wide}px;height:100px;background:#eee`) +
      (wide < 50
        ? part("end-b", 96 + ends, 0, "width:4px;height:100px;background:#ddd")
        : "") +
      ["#fa0", "#0af", "#a0f"]
        .slice(0, wide < 50 ? 3 : 2)
        .map((color, i) =>
          part(
            `pin-${i}`,
            10 + i * 30 + pins,
            10 + i * 30,
            `width:20px;height:20px;background:${color}`
          )
        )
        .join("");
    return beside(
      box(
        "position:relative;width:300px;height:200px",
        box(
          `${at(0, 0)};width:30px;height:200px;background:#dbeafe`,
          "",
          id("wall")
        ) +
          (isDesign
            ? box(`${at(60, 60)};width:100px;height:100px`, parts, "inner")
            : parts),
        id("outer")
      ),
      isDesign
    );
  };
  const IN_ANOTHER: DesignLayers = {
    ...LAYERS,
    "end-a": { name: "End a", type: "box" },
    "end-b": { name: "End b", type: "box" },
    inner: { height: 100, name: "Inner", type: "group", width: 100 },
    outer: { height: 200, name: "Outer", type: "group", width: 300 },
    "pin-0": { name: "Pin 0", type: "box" },
    "pin-1": { name: "Pin 1", type: "box" },
    "pin-2": { name: "Pin 2", type: "box" },
    wall: { name: "Wall", type: "box" },
  };

  it.each([
    [
      "each of its pins where what is most of it is at its place",
      { pins: 5, wide: 100 },
      [
        "1. *Pin 0* (pin-0): inset left 10 → 15",
        "2. *Pin 1* (pin-1): inset left 40 → 45",
      ],
    ],
    [
      "the group and its ends where the most of it has moved",
      { pins: 5, wide: 4 },
      [
        "1. *Inner* (inner): inset left 60 → 65",
        "2. *End a* (end-a): inset left 0 → -5",
        "3. *End b* (end-b): inset right 0 → 5",
      ],
    ],
    [
      "its ends alone where the most of it is at its place",
      { ends: 5, wide: 4 },
      [
        "1. *End a* (end-a): inset left 0 → 5",
        "2. *End b* (end-b): inset right 0 → -5",
      ],
    ],
    [
      "the group alone where all of it has moved",
      { ends: 5, pins: 5, wide: 100 },
      ["1. *Inner* (inner): inset left 60 → 65"],
    ],
    ["nothing where all of it is at its place", { wide: 100 }, []],
  ])(
    "tells, of a group in another that the build has no box for, of %s",
    async (_, moved, lines) => {
      const design = inAnother(true, { wide: moved.wide });
      assert.deepStrictEqual(
        await told(design, inAnother(false, moved), IN_ANOTHER),
        lines
      );
    },
    BROWSER_TIMEOUT
  );
});
