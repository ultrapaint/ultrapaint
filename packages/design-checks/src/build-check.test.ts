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
import { type RecordedElement, recordInBrowser } from "./record.ts";

/**
 * The cap on a test that drives the browser, and on opening and closing it: starting it, laying a page
 * out and closing it take seconds on a loaded machine, and the cap catches one that hangs.
 */
const BROWSER_TIMEOUT = 30_000;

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
    await page.setContent(html);
    if (build?.mistake) {
      await inPage(page, plantInBrowser, build.mistake);
    }
    if (build) {
      await inPage(page, restructureInBrowser, undefined);
    }
    return (await page.evaluate(
      `(${recordInBrowser.toString()})((host => host.shadowRoot ?? host)(document.querySelector(".ed-host")))`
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

/** What the check says of a build drawing `built` where the design draws `drawn`. */
const against = async (drawn: string, built: string) => {
  const check = checkBuild(
    await recordedWith(drawn),
    await recordedWith(built),
    {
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
    }
  );
  return checkText(check).split("\n");
};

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
          "1. *Card* (card): border 1 #e4e4e7 → 2 #dc2626",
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
  const FURTHER = "*Page* (root): gap 16 → 32";
  const PADDED = "flex:1;min-width:0;height:34px;padding:0 11px";
  const inField = (id = "") =>
    boxed(emptyField(PADDED).replace("<input", `<input ${id}`), "padding:0");

  for (const [words, shown] of WORDED) {
    for (const [what, css, ...lines] of [
      ["nothing of it", "", `1. ${FURTHER}`],
      [
        "its own wrong border",
        "border-color:#dc2626",
        "1. *Box* (box): border 1 #e4e4e7 → 1 #dc2626",
        `2. ${FURTHER}`,
      ],
      [
        "its own missing border",
        "border-color:transparent",
        ...LOST_BORDER,
        `3. ${FURTHER}`,
      ],
    ] satisfies [string, string, ...string[]][]) {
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
  const SAME = ["No differences. 4 of 4 layers found in the build (100%)."];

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
