/**
 * `handoff`'s check (ADR 0017), as an agent calls it: a page held against a build the test serves,
 * read in this machine's Chrome. The editor's drawing of the page is played by the test: its
 * picture page answers each request with a drawing of the design served beside the builds, its
 * elements named by the page's node ids, as the editor names them.
 */
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it as plain } from "@effect/vitest";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import { STILL_RULES } from "@ultrapaint/design-checks/still";
import { Effect, FileSystem, Layer, type Scope, Stream } from "effect";
import { AppLog } from "./app-log.ts";
import { ServerConfig } from "./config.ts";
import { EventBus } from "./events.ts";
import { OpenProject } from "./project.ts";
import {
  BuildBrowser,
  type CheckBrowser,
  inPageSource,
  SESSION_PROFILE,
} from "./services/build-browser.ts";
import type { BuildReading, Compare } from "./services/build-readings.ts";
import { DesignSystemService } from "./services/design-system.ts";
import { pngSize } from "./services/mcp/build-check.ts";
import { EditorTools } from "./services/mcp/route.ts";
import { installedBrowsers } from "./services/picture-browser.ts";
import { Screenshots } from "./services/screenshots.ts";
import { Storage } from "./services/storage.ts";
import { aServersBrowser } from "./testing/pictures.ts";
import { callTool, ProjectTest } from "./testing/project.ts";
import {
  ASKS_NO_KEYRING,
  aRecordingBrowser,
} from "./testing/recording-browser.ts";
import { slowIt as it, SLOW_TEST_TIMEOUT_MS } from "./testing/slow-it.ts";

const NO_DIFFERENCES = /^No differences/;
const THREE_DIFFERENCES = /^3 differences/;
const ONE_DIFFERENCE = /^1 difference:/;
const SOME_DIFFERENCES = /^\d+ differences?:/;

/** The installed Chrome this machine has, which the check drives. */
const chrome = installedBrowsers(
  { arch: process.arch, platform: process.platform },
  { env: {}, home: "/nonexistent", path: "" }
).find((file) => existsSync(file));

/** The page: a title, an empty search field, a button in a row, and a status line. */
const PAGE = `${JSON.stringify({
  root: {
    children: [
      {
        id: "title",
        level: 1,
        role: "heading",
        size: 24,
        text: "Orders",
        type: "text",
        weight: 700,
      },
      {
        component: "Input",
        from: "@ultrapaint/system",
        id: "search",
        props: { placeholder: "Boat or berth" },
        type: "instance",
      },
      {
        children: [
          {
            children: [
              {
                color: "#ffffff",
                id: "new-label",
                role: "paragraph",
                text: "New order",
                type: "text",
              },
            ],
            fill: "#2563eb",
            id: "new",
            padding: 8,
            radius: 6,
            type: "row",
          },
        ],
        gap: 8,
        id: "actions",
        type: "row",
      },
      { id: "status", role: "paragraph", text: "Status", type: "text" },
    ],
    gap: 12,
    id: "root",
    padding: 16,
    type: "page",
  },
  version: 1,
})}\n`;

const QUAYS = ["north", "east", "south", "west"];

const BOATS = Array.from({ length: 20 }, (_, i) => `Boat ${i + 1}`);

const PHOTOS = ["photo-1", "photo-2", "photo-3"];

/** A page longer than its window: a menu over its first section, four sections, boats, and photos. */
const BERTHS_PAGE = `${JSON.stringify({
  root: {
    children: [
      ...[...QUAYS, ...BOATS, "menu"].map((id) => ({
        id,
        role: "paragraph",
        text: id,
        type: "text",
      })),
      ...PHOTOS.map((id) => ({
        alt: id,
        id,
        src: `/${id}.svg`,
        type: "image",
      })),
    ],
    id: "root",
    type: "page",
  },
  version: 1,
})}\n`;

const BODY = `<body style="margin:0;background:#fff;font:16px/1.5 sans-serif">`;

/** The search field's box, its text in the page's own colour. */
const FIELD =
  "all:unset;display:block;height:24px;color:#111827;font:14px/24px sans-serif";

/** The page as the editor draws it: each element named by its node's id. */
const DESIGN = `<!doctype html><html>${BODY}
<style>input::placeholder { color: #6b7280 }</style>
<div data-ed-node="root" style="display:flex;flex-direction:column;gap:12px;padding:16px;background:#fff">
  <div data-ed-node="title" style="font-size:24px;font-weight:700">Orders</div>
  <label data-ed-node="search" style="display:flex"><input placeholder="Boat or berth" style="${FIELD};width:100%"></label>
  <div data-ed-node="actions" style="display:flex;gap:8px">
    <div data-ed-node="new" style="display:flex;background:#2563eb;border-radius:6px;padding:8px">
      <span data-ed-node="new-label" style="color:#fff">New order</span>
    </div>
  </div>
  <div data-ed-node="status">Status</div>
</div></body></html>`;

/**
 * A build of the page: other tags, margins for gaps, a wrapper more, the same look. Its field's
 * text is of another colour than the design's, which shows only once something is typed.
 */
const build = (
  radius: string,
  status: string,
  placeholder: string
) => `<!doctype html><html>${BODY}
<style>input { color: #1d4ed8 !important } input::placeholder { color: ${placeholder} }</style>
<main style="padding:16px">
  <h1 style="margin:0 0 12px;font-size:24px;font-weight:700;line-height:1.5">Orders</h1>
  <input placeholder="Boat or berth" style="${FIELD};margin-bottom:12px">
  <section><div style="display:flex">
    <button style="all:unset;display:flex;background:#2563eb;border-radius:${radius};padding:8px;color:#fff;font:inherit">New order</button>
  </div></section>
  <p style="margin:12px 0 0">${status}</p>
</main></body></html>`;

/** A page of the check's look, holding `body`. */
const aPage = (body: string) => `<!doctype html><html>${BODY}${body}</html>`;

/** A block of a page, as tall as asked, in one colour. */
const block = (height: number | string, colour: string, style = "") =>
  `<div style="height:${typeof height === "number" ? `${height}px` : height};background:${colour};${style}"></div>`;

/** How a build of the berths' page is made, where it is not as designed. */
interface Berths {
  /** What follows the sections: a script, or an element of the build's own. */
  readonly after?: string;
  readonly style?: string;
}

const MENU =
  '<div id="menu" style="position:absolute;top:100px;left:16px;background:#fff">Sign out</div>';

/** The berths' page: a menu, then each quay's section, 700 px from one to the next. */
const berths = ({ after = "", style = "" }: Berths = {}) =>
  aPage(
    `<style>section { height: 660px; margin-bottom: 40px; background: #00ff00 } ${style}</style>
${MENU}
${QUAYS.map((quay) => `<section id="${quay}">Moor at the ${quay} quay</section>`).join("")}${after}`
  );

/** The page as the editor draws it: each element named by its node's id. */
const designed = (page: string) =>
  page
    .replace("<style>", '<main data-ed-node="root"><style>')
    .replace("</html>", "</main></html>")
    .replaceAll(/ id="/g, ' data-ed-node="');

/** The sections fade in, each once it is well inside the window. */
const FADING_IN = {
  after: `<script>const watch = new IntersectionObserver((all) => { for (const { isIntersecting, target } of all) { target.classList.toggle("seen", isIntersecting || target.matches(".seen")); } }, { rootMargin: "-100px" }); for (const section of document.querySelectorAll("section")) { watch.observe(section); }</script>`,
  style:
    "section { opacity: 0; transform: translateY(24px); transition: opacity .4s, transform .4s } section.seen { opacity: 1; transform: none }",
};

/** The sections fade in as they come into the window, and out again as they leave it. */
const FADING_BOTH_WAYS = {
  ...FADING_IN,
  after: FADING_IN.after.replace(' || target.matches(".seen")', ""),
};

/** Calls `then` with each element of `selector`, and whether it is in the window, as that changes. */
const AS_SEEN = (selector: string, then: string) =>
  `<script>{ const watch = new IntersectionObserver((all) => { for (const { isIntersecting, target } of all) { ${then} } }); for (const element of document.querySelectorAll(${JSON.stringify(selector)})) { watch.observe(element); } }</script>`;

/** A script run each time the page is scrolled. */
const ON_SCROLL = (then: string) =>
  `<script>addEventListener("scroll", () => { ${then} });</script>`;

/** Photos far below the window and each other, further than any browser loads one ahead. */
const FAR_PHOTOS = (loading: string) =>
  PHOTOS.map(
    (id) =>
      `<img id="${id}" alt="${id}" src="/${id}.svg" loading="${loading}" style="display:block;margin-top:5000px">`
  ).join("");

/** A list of boats below the sections. */
const LIST = (count: number) =>
  `<ul style="margin:0;padding:0;list-style:none">${BOATS.slice(0, count)
    .map((boat) => `<li id="${boat}" style="height:60px">${boat}</li>`)
    .join("")}</ul>`;

/** What enters the page rises into its place. */
const RISING =
  "@keyframes rise { from { opacity: 0; transform: translateY(24px) } } .new { animation: rise .5s both }";

/** A line under each row but the last. */
const DIVIDED = "li:not(:last-child) { border-bottom: 1px solid #000000 }";

/** What stands below the list. */
const FOOTER = '<footer style="height:150px">The harbour office</footer>';

/** The footer, and what makes the list go on: 8 boats more each time the footer is seen. */
const growing = ({ late = 0, most = Number.MAX_SAFE_INTEGER } = {}) =>
  // real clock: the page fetches its rows, and a real browser runs its timer.
  `${FOOTER}<script>const list = document.querySelector("ul"); let boats = list.children.length; const grow = () => { for (let i = 0; i < 8 && boats < ${most}; i += 1) { const row = list.lastElementChild.cloneNode(); boats += 1; row.className = "new"; row.textContent = "Boat " + boats; list.append(row); } }; new IntersectionObserver((all) => { if (all.at(-1).isIntersecting) { setTimeout(grow, ${late}); } }).observe(document.querySelector("footer"));</script>`;

const TRIPS = ["Lofoten", "Senja"];

const STOPS = ["Runde", "Vega", "Leka"];

/** A page with parts that are often animated: an icon in its box, a card for each trip, a strip. */
const TRIPS_PAGE = `${JSON.stringify({
  root: {
    children: [
      {
        children: [
          {
            height: 24,
            id: "icon",
            paths: [{ d: "M12 2a10 10 0 1 0 10 10", stroke: "#2563eb" }],
            type: "vector",
            viewBox: "0 0 24 24",
            width: 24,
          },
        ],
        id: "box",
        type: "row",
      },
      ...TRIPS.map((trip) => ({
        children: [{ id: trip, role: "paragraph", text: trip, type: "text" }],
        id: `${trip}-card`,
        type: "row",
      })),
      {
        children: STOPS.map((stop) => ({
          id: stop,
          role: "paragraph",
          text: stop,
          type: "text",
        })),
        id: "strip",
        type: "row",
      },
    ],
    id: "root",
    type: "page",
  },
  version: 1,
})}\n`;

/** How a build of the trips' page moves, and what of it is not as designed. */
interface TripsBuild {
  readonly icon?: string;
  readonly script?: string;
  readonly style?: string;
}

/** The icon in its box, as tall and wide as asked. */
const icon = (size = 24) =>
  `<svg id="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2" style="display:block"><path d="M12 2a10 10 0 1 0 10 10"/></svg>`;

const trips = ({
  icon: drawn = icon(),
  script = "",
  style = "",
}: TripsBuild = {}) =>
  aPage(
    `<style>.box { width: fit-content; padding: 8px; background: #eef2ff } .card { box-sizing: border-box; width: 280px; height: 100px; margin-top: 20px; padding: 16px; background: #f1f5f9 } .strip { width: 600px; margin-top: 20px; padding: 12px 0; overflow: hidden; background: #f8fafc } .track { display: flex; width: max-content } .track p { width: 180px; margin: 0 } @keyframes spin { to { transform: rotate(360deg) } } @keyframes rise { from { opacity: 0; transform: translateY(24px) } } ${style}</style>
<div id="box" class="box">${drawn}</div>${TRIPS.map((trip) => `<section id="${trip}-card" class="card"><span id="${trip}">${trip}</span></section>`).join("")}<div id="strip" class="strip"><div class="track">${STOPS.map((stop) => `<p id="${stop}">${stop}</p>`).join("")}</div></div><script>const [first, second] = document.querySelectorAll(".card"); ${script}</script>`
  );

const SPINNING = "#icon { animation: spin 1s linear infinite }";

/** Builds of the trips' page that look as designed once nothing moves, by what moves in them. */
const MOVING: Record<string, TripsBuild> = {
  "a card shown where another's entrance ends": {
    script:
      'second.style.opacity = 0; first.addEventListener("animationend", () => { second.style.opacity = 1; });',
    style: ".card { animation: rise .3s both }",
  },
  "a card that a tree of its own moves": {
    script: `second.attachShadow({ mode: "open" }).innerHTML = "<style>@keyframes rise { from { opacity: 0; transform: translateY(24px) } } div { animation: rise 5s both }<\\/style><div><slot></slot></div>";`,
  },
  "a message that fades away, beside one that slides out": {
    style:
      "@keyframes tell { 0%, 100% { opacity: 0 } 5%, 90% { opacity: 1 } } @keyframes leave { to { transform: translateX(200vw) } } #Lofoten-card { animation: tell 5s forwards } #Senja-card { animation: rise .3s both, leave .4s 4.6s forwards }",
  },
  "a message that leaves by the top, beside one that shrinks away": {
    style:
      "@keyframes lift { to { transform: translateY(-200vh) } } @keyframes shrink { to { transform: scale(0) } } #Lofoten-card { animation: lift .4s 4.6s forwards } #Senja-card { animation: shrink .4s 4.6s forwards }",
  },
  "a pulse": {
    style:
      "@keyframes pulse { 50% { transform: scale(1.1); background: #fde68a } } .card { animation: pulse 1.3s infinite }",
  },
  "a spinner": { style: SPINNING },
  "a spinner drawn as the border of what its styles draw before it": {
    icon: '<div class="ring"></div>',
    style: `.ring::before { content: ""; display: block; box-sizing: border-box; width: 24px; height: 24px; border: 2px solid #2563eb; border-top-color: transparent; border-radius: 50%; animation: spin 1s linear infinite }`,
  },
  "a spinner its drawing draws from nothing": {
    icon: icon().replace(
      "</svg>",
      '<animate attributeName="opacity" values="0;1;0" dur="1s" repeatCount="indefinite"/></svg>'
    ),
  },
  "a spinner its drawing turns": {
    icon: icon().replace(
      "</svg>",
      '<animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="1s" repeatCount="indefinite"/></svg>'
    ),
  },
  "a ticker that begins beyond its strip": {
    style:
      "@keyframes run { to { transform: translateX(-100%) } } .track { padding-left: 600px; animation: run 20s linear infinite }",
  },
  "an animation a script plays backwards": {
    script:
      'first.animate([{ transform: "none" }, { transform: "translateX(90px)" }], 5000).reverse();',
  },
  "animations a script began": {
    script:
      'first.animate([{ transform: "translateX(90px)" }, { transform: "none" }], 5000); second.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 700, iterations: Infinity }); document.querySelector("#box").animate([{ opacity: 1 }, { opacity: 0 }], { duration: Infinity });',
  },
  "cards that go over into place": {
    script:
      'requestAnimationFrame(() => requestAnimationFrame(() => { for (const card of [first, second]) { card.classList.add("in"); } }));',
    style:
      ".card { opacity: 0; transform: translateY(30px); transition: all 4s } .card.in { opacity: 1; transform: none }",
  },
  "cards that go with the scrolling": {
    style:
      "@keyframes pass { from { transform: translateX(-90px) } 50% { transform: none } to { transform: translateX(90px) } } .card { animation: pass linear both; animation-timeline: view() }",
  },
  "cards that rise one after the other": {
    style:
      ".card { animation: rise 2s both } .card + .card { animation-delay: 3s }",
  },
  "dots that are nothing between two beats": {
    // Alike, in a part of the page that is hidden.
    icon: `<div class="track" style="position:absolute;visibility:hidden"><p>Oslo</p></div>${icon()}`,
    style:
      "@keyframes beat { 0%, 80%, 100% { transform: scale(0) } 40% { transform: scale(1) } } .track p { transform: scale(0); animation: beat 1.4s infinite both } .track p + p { animation-delay: .2s }",
  },
  "slides that take turns in one place": {
    script:
      'first.insertAdjacentHTML("beforeend", "<div class=slide>Vega</div>");',
    style:
      "@keyframes turn { 0%, 40% { opacity: 1 } 50%, 100% { opacity: 0 } } .card { position: relative } .card span, .slide { opacity: 0; animation: turn 6s infinite } .slide { position: absolute; inset: 16px auto auto 16px; animation-delay: -3s }",
  },
};

/** Builds of the trips' page whose parts hold words that nobody sees, or stand out of the window. */
const MOVING_APART: Record<string, TripsBuild> = {
  "a card that floats below the window": {
    style:
      "@keyframes float { 0%, 100% { transform: translateY(-20px) } 50% { transform: none } } html, body { height: 100%; margin: 0; overflow-x: hidden } .box { margin-top: 1200px } .card { animation: float 3s infinite }",
  },
  "a loader whose words are put out of sight": {
    icon: '<div style="width:24px;height:24px;border-radius:4px;background:#2563eb;text-indent:-9999em;animation:spin 1.1s linear infinite">Loading</div>',
    style: ".box { overflow: hidden }",
  },
  "a pulse that holds hidden words": {
    icon: '<div style="width:24px;height:24px;background:#2563eb;animation:shrink 1.1s infinite"><span hidden>Live</span></div>',
    style:
      "@keyframes shrink { 0% { transform: scale(.5) } } .box { overflow: hidden }",
  },
};

/** A page with a ring that turns while it loads, and a card. */
const LOADING_PAGE = `${JSON.stringify({
  root: {
    children: [
      { children: [], height: 24, id: "ring", type: "row", width: 24 },
      {
        children: [
          { id: "berth", role: "paragraph", text: "Berth 4", type: "text" },
        ],
        height: 56,
        id: "card",
        type: "row",
        width: 240,
      },
    ],
    gap: 16,
    id: "root",
    type: "page",
  },
  version: 1,
})}\n`;

/** The loading page, whose ring and card `style` draws. */
const loadingPage = (style: string) =>
  aPage(
    `<style>@keyframes spin { to { transform: rotate(360deg) } } *, ::before, ::after { box-sizing: border-box } .ring { width: 24px; height: 24px; margin-bottom: 16px } .card { width: 240px; height: 56px; padding: 16px } ${style}</style><div id="ring" class="ring"></div><div id="card" class="card"><span id="berth">Berth 4</span></div>`
  );

const ROUND = "border: 3px solid #2563eb; border-radius: 999px";
/** As large as the element it is drawn before, and laid over it. */
const IN_FLOW = 'content: ""; display: block; width: 24px; height: 24px';
const OVER = 'content: ""; position: absolute; inset: 0';
/** A ring that is open on one side, and one whose one side is darker. */
const OPEN = `${ROUND}; border-top-color: transparent`;
const DARKER = `${ROUND}; border-top-color: #1e3a8a`;
/** A card with a line around it, and a dot its styles draw in it. */
const LINED = "border: 1px solid #d4d4d8; border-radius: 8px";
const DOT =
  '.card { position: relative } .card::before { content: ""; position: absolute; top: 24px; right: 16px; width: 8px; height: 8px; border: 2px solid #16a34a; border-radius: 999px }';
/** A card that is filled, whose line its styles draw after it, and a tick in the ring. */
const FILLED = ".card { background: #f4f4f5; border-radius: 8px }";
const TICK =
  '.ring::after { content: ""; position: absolute; top: 4px; left: 8px; width: 6px; height: 11px; border: solid #2563eb; border-width: 0 2px 2px 0; transform: rotate(45deg) }';

/** A card all under its words, which are on a sheet of their own. */
const FRONT =
  ".card { position: relative; padding: 0 } .card span { position: relative; display: block; height: 56px; background: #f4f4f5 }";

/** A card with a fill of its own; and, in a layer of its own, one that styles draw behind its words. */
const PRESSED = ".card { background: #2563eb; border-radius: 8px }";
const HOLDING = ".card { position: relative; isolation: isolate }";
const BEHIND = `${OVER}; z-index: -1; border-radius: inherit`;
/** The thumb of a switch, and the room for it in the track, which has no fill here. */
const THUMB =
  '.ring { position: relative; width: 40px } .ring::after { content: ""; position: absolute; top: 2px; left: 18px; width: 20px; height: 20px; border-radius: 999px; background: #ffffff }';

/** A divider that is filled, across and upright. */
const FILLED_ACROSS = ".ring { height: 1px; background: #d4d4d8 }";
const FILLED_UPRIGHT = ".ring { width: 1px; background: #d4d4d8 }";
/** A header: a fill, and a line along one side. */
const HEADER =
  ".card { background: #f4f4f5; border-bottom: 1px solid #d4d4d8 }";

/** Each design of the loading page by its name, and the builds that draw the same another way. */
const DRAWN_ALIKE: Record<
  string,
  { readonly design: string; readonly builds: Record<string, string> }
> = {
  "a card with its own fill, another shown under the pointer": {
    builds: {
      "faded out": `${PRESSED} ${HOLDING} .card::before { ${BEHIND}; background: #dc2626; opacity: 0 }`,
      "scaled to nothing": `${PRESSED} ${HOLDING} .card::after { ${BEHIND}; background: #dc2626; transform: scaleX(0) }`,
    },
    design: PRESSED,
  },
  "a card with no line, one shown under the pointer": {
    builds: {
      "cut to a circle": `${FILLED} .card { position: relative } .card::before { ${OVER}; ${LINED}; clip-path: circle(0) }`,
      "cut to a shape": `${FILLED} .card { position: relative } .card::before { ${OVER}; ${LINED}; clip-path: polygon(0 0, 0 0, 0 100%, 0 100%) }`,
      "cut to nothing": `${FILLED} .card { position: relative } .card::after { ${OVER}; ${LINED}; clip-path: inset(0 100% 0 0) }`,
      "cut within it": `${FILLED} .card { position: relative } .card::before { ${OVER}; ${LINED}; clip-path: inset(10px) }`,
    },
    design: FILLED,
  },
  "a card's line": {
    builds: {
      after: `${FILLED} .card { position: relative } .card::after { ${OVER}; ${LINED} }`,
      "after, turning": `${FILLED} .card { position: relative } .card::after { ${OVER}; ${LINED}; animation: spin 1s linear infinite }`,
      before: `${FILLED} .card { position: relative } .card::before { ${OVER}; ${LINED}; pointer-events: none }`,
    },
    design: `${FILLED} .card { ${LINED} }`,
  },
  "a card's line, rounder than what cuts it": {
    builds: {
      "before it": `.card { position: relative; overflow: hidden; border-radius: 4px } .card::before { ${OVER}; ${LINED} }`,
    },
    design: `.card { ${LINED} }`,
  },
  "a checkbox's line, a tick in it": {
    builds: {
      "before it, the tick after": `.ring { position: relative } .ring::before { ${OVER}; border: 2px solid #2563eb; border-radius: 4px } ${TICK}`,
    },
    design: `.ring { position: relative; border: 2px solid #2563eb; border-radius: 4px } ${TICK.replace("top: 4px; left: 8px", "top: 2px; left: 6px")}`,
  },
  "a divider": {
    builds: {
      "before it": `.ring { height: 1px; position: relative } .ring::before { ${OVER}; border-top: 1px solid #d4d4d8 }`,
      filled: FILLED_ACROSS,
    },
    design: ".ring { height: 1px; border-top: 1px solid #d4d4d8 }",
  },
  "a divider with a border": {
    builds: {
      "filled before it": `.ring { position: relative; height: 1px } .ring::before { ${OVER}; background: #d4d4d8 }`,
    },
    design: ".ring { height: 0; border-top: 1px solid #d4d4d8 }",
  },
  "a divider with a fill": {
    builds: {
      "as its bottom border":
        ".ring { height: 0; border-bottom: 1px solid #d4d4d8 }",
      "as its top border": ".ring { height: 0; border-top: 1px solid #d4d4d8 }",
    },
    design: FILLED_ACROSS,
  },
  "a fill": {
    builds: {
      "after it": `.card { border-radius: 8px } ${HOLDING} .card::after { ${BEHIND}; background: #2563eb }`,
      "as large as it": `.card { border-radius: 8px } ${HOLDING} .card::before { content: ""; position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: -1; border-radius: 8px; background: #2563eb }`,
      "before it": `${HOLDING} .card::before { ${BEHIND}; border-radius: 8px; background: #2563eb }`,
      "cut by its corners": `.card { border-radius: 8px; overflow: hidden } ${HOLDING} .card::before { ${OVER}; z-index: -1; background: #2563eb }`,
      "under words laid over it": `.card { position: relative; border-radius: 8px } .card::before { ${OVER}; border-radius: inherit; background: #2563eb } .card span { position: relative }`,
    },
    design: PRESSED,
  },
  "a fill and a line": {
    builds: {
      "both before it": `${HOLDING} .card::before { ${BEHIND}; ${LINED}; background: #f4f4f5 }`,
      "the fill before it, the line after it": `.card { border-radius: 8px } ${HOLDING} .card::before { ${BEHIND}; background: #f4f4f5 } .card::after { ${OVER}; ${LINED} }`,
      "the fill out to its own line, which cuts it": `.card { ${LINED}; overflow: hidden } ${HOLDING} .card::before { ${BEHIND}; inset: -1px; background: #f4f4f5 }`,
      "the fill under its own line": `.card { ${LINED} } ${HOLDING} .card::before { ${BEHIND}; background: #f4f4f5 }`,
      "the fill under its own line, and as large": `.card { ${LINED}; position: relative } .card::before { ${BEHIND}; inset: -1px; background: #f4f4f5 }`,
    },
    design: `.card { ${LINED}; background: #f4f4f5 }`,
  },
  "a fill that is faded": {
    builds: {
      "before it": `.card { border-radius: 8px } ${HOLDING} .card::before { ${BEHIND}; background: #2563eb; opacity: .1 }`,
    },
    design: ".card { background: #2563eb1a; border-radius: 8px }",
  },
  "a front that hides a line": {
    builds: {
      "before it": `${FRONT} .card::before { ${OVER}; ${LINED} }`,
    },
    design: FRONT,
  },
  "a header with a line under it": {
    builds: {
      "the line after it": `.card { position: relative; background: #f4f4f5 } .card::after { ${OVER}; border-bottom: 1px solid #d4d4d8 }`,
    },
    design: HEADER,
  },
  "a line around a card with a mark in a part of it": {
    builds: {
      "a dot": `.card { ${LINED} } ${HOLDING} .card::before { content: ""; position: absolute; top: 24px; right: 16px; width: 8px; height: 8px; border-radius: 999px; background: #16a34a }`,
      "a sheen": `.card { ${LINED}; overflow: hidden } ${HOLDING} .card::after { ${OVER}; bottom: 50%; background: #f4f4f5; z-index: -1 }`,
      "a stripe": `.card { ${LINED} } ${HOLDING} .card::before { ${OVER}; right: auto; width: 4px; background: #16a34a }`,
    },
    design: `.card { ${LINED} }`,
  },
  "a loader that is open on one side": {
    builds: {
      "before it": `.ring::before { ${IN_FLOW}; ${OPEN}; animation: spin 1s linear infinite }`,
      "before it, as its edge alone": `.ring { position: relative } .ring::before { ${OVER}; ${OPEN} }`,
    },
    design: `.ring { ${OPEN} }`,
  },
  "a loader with a darker side": {
    builds: {
      "before and after it": `.ring { position: relative } .ring::before { ${OVER}; ${ROUND} } .ring::after { ${OVER}; ${ROUND}; border-color: #1e3a8a transparent transparent }`,
      "before it": `.ring::before { ${IN_FLOW}; ${DARKER} }`,
    },
    design: `.ring { ${DARKER} }`,
  },
  "a ring": {
    builds: {
      "after it, over it": `.ring { position: relative } .ring::after { ${OVER}; ${ROUND} }`,
      "before it": `.ring::before { ${IN_FLOW}; ${ROUND} }`,
      "before it, in an element of no size of its own": `.ring { width: auto; height: auto; display: inline-block; vertical-align: top } .ring::before { ${IN_FLOW}; ${ROUND} }`,
      "before it, over it": `.ring { position: relative } .ring::before { ${OVER}; ${ROUND} }`,
      "before it, turning": `.ring::before { ${IN_FLOW}; ${ROUND}; animation: spin 1s linear infinite }`,
    },
    design: `.ring { ${ROUND} }`,
  },
  "a switch": {
    builds: {
      "with its track before it": `${THUMB} .ring::before { ${OVER}; border-radius: 999px; background: #16a34a }`,
    },
    design: `${THUMB} .ring { background: #16a34a; border-radius: 999px }`,
  },
  "an upright divider": {
    builds: {
      "as its left border":
        ".ring { width: 0; border-left: 1px solid #d4d4d8 }",
      "as its right border":
        ".ring { width: 0; border-right: 1px solid #d4d4d8 }",
    },
    design: FILLED_UPRIGHT,
  },
};

/** Builds of the page, each with one mistake, the design they are `of`, and what is said of it. */
const DRAWN_WRONG = {
  "a card filled in another colour": {
    of: "a fill",
    said: "(card): fill #2563eb → #dc2626",
    style: `.card { border-radius: 8px } ${HOLDING} .card::before { ${BEHIND}; background: #dc2626 }`,
  },
  "a card filled with other corners": {
    of: "a fill",
    said: "(card): radius 8 → 2",
    style: `${HOLDING} .card::after { ${BEHIND}; border-radius: 2px; background: #2563eb }`,
  },
  "a card not filled": {
    of: "a fill and a line",
    said: "(card): fill #f4f4f5 → none",
    style: `${HOLDING} .card::before { ${BEHIND}; ${LINED} }`,
  },
  "a card whose fill is over its line": {
    of: "a fill and a line",
    said: "(card): border 1 #d4d4d8 → none",
    style: `.card { ${LINED} } ${HOLDING} .card::before { ${BEHIND}; inset: -1px; background: #f4f4f5 }`,
  },
  "a divider filled in another colour": {
    of: "a divider with a border",
    said: "(ring): border 1 #d4d4d8 → 1 #dc2626",
    style: `.ring { position: relative; height: 1px } .ring::before { ${OVER}; background: #dc2626 }`,
  },
  "a divider in another colour": {
    of: "a divider",
    said: "(ring): border 1 #d4d4d8 → 1 #dc2626",
    style: `.ring { height: 1px; position: relative } .ring::before { ${OVER}; border-top: 1px solid #dc2626 }`,
  },
  "a divider left out": {
    of: "a divider with a fill",
    said: "(ring) is missing",
    style: ".ring { display: none }",
  },
  "a divider with a border, filled itself in another colour": {
    of: "a divider with a border",
    said: "(ring): border 1 #d4d4d8 → 1 #dc2626",
    style: ".ring { height: 1px; background: #dc2626 }",
  },
  "a divider with a fill, drawn as a border in another colour": {
    of: "a divider with a fill",
    said: "(ring): border 1 #d4d4d8 → 1 #dc2626",
    style: ".ring { height: 0; border-top: 1px solid #dc2626 }",
  },
  "a divider with a fill, drawn as a thicker border": {
    of: "a divider with a fill",
    said: "(ring): border 1 #d4d4d8 → 2 #d4d4d8",
    style: ".ring { height: 0; border-top: 2px solid #d4d4d8 }",
  },
  "a header filled in another colour": {
    of: "a header with a line under it",
    said: "(card): fill #f4f4f5 → #ffffff",
    style: HEADER.replace("#f4f4f5", "#ffffff"),
  },
  "a header over a line in another colour": {
    of: "a header with a line under it",
    said: "(card): border 1 #d4d4d8 → 1 #dc2626",
    style: HEADER.replace("#d4d4d8", "#dc2626"),
  },
  "a ring in another colour": {
    of: "a ring",
    said: "(ring): border 3 #2563eb → 3 #dc2626",
    style: `.ring::before { ${IN_FLOW}; ${ROUND}; border-color: #dc2626 }`,
  },
  "a ring in another width": {
    of: "a ring",
    said: "(ring): border 3 #2563eb → 1 #2563eb",
    style: `.ring { position: relative } .ring::after { ${OVER}; ${ROUND}; border-width: 1px }`,
  },
  "a ring with square corners": {
    of: "a ring",
    said: "(ring): radius 999 → 0",
    style: `.ring { position: relative } .ring::before { ${OVER}; ${ROUND}; border-radius: 0 }`,
  },
  "a switch in another colour": {
    of: "a switch",
    said: "(ring): fill #16a34a → #dc2626",
    style: `${THUMB} .ring::before { ${OVER}; border-radius: 999px; background: #dc2626 }`,
  },
};

const pathOf = (name: string) => `/${name.replaceAll(/\W+/g, "-")}`;

/** A page with the rules a still frame has for what moves (`preview-core`'s `styles`). */
const framed = (page: string) =>
  page.replace(
    "</style>",
    ` *, *::before, *::after { ${STILL_RULES} }</style>`
  );

const PAGES: Record<string, string> = {
  // A backdrop that stays in the window while the page scrolls over it.
  "/backdrop": aPage(
    `<style>body { background: linear-gradient(#00ff00, #00ff00) fixed !important }</style>${block(2000, "none")}`
  ),
  // A bar that is small and away while the page is scrolled down.
  "/bar-that-hides": berths({
    ...FADING_IN,
    after: `<header></header>${FADING_IN.after}${ON_SCROLL("document.body.classList.toggle('down', scrollY > 10);")}`,
    style: `${FADING_IN.style} header { position: fixed; inset: 0 0 auto; height: 64px; background: #0000ff; transition: transform .3s, height .3s } .down header { height: 40px; transform: translateY(-100%) }`,
  }),
  // A bar held at each end of the window, over a page longer than it.
  "/bars": aPage(
    `${block(40, "#ff0000", "position:fixed;top:0;left:0;right:0")}${block(40, "#0000ff", "position:fixed;bottom:0;left:0;right:0")}${block(2000, "#00ff00")}`
  ),
  "/berths": berths(),
  // It asks the reader something before it shows its sections, and again once it is scrolled.
  "/berths-asking": berths({
    ...FADING_BOTH_WAYS,
    after: `<script>alert("Fog in the harbour"); addEventListener("scroll", () => { confirm("Stay ashore?"); }, { once: true });</script>${FADING_BOTH_WAYS.after}`,
  }),
  "/berths-design": designed(berths()),
  "/berths-east-left-out": berths(FADING_IN).replace(
    /<section id="east".*?<\/section>/,
    ""
  ),
  "/berths-east-red": berths({
    ...FADING_IN,
    style: `${FADING_IN.style} #east { color: #ff0000 }`,
  }),
  // Each section shows a moment after it came into the window.
  "/berths-fading-a-moment-later": berths({
    // real clock: a real browser runs the page's timer.
    after: `<script>const timers = new Map(); const watch = new IntersectionObserver((all) => { for (const { isIntersecting, target } of all) { clearTimeout(timers.get(target)); target.style.opacity = 0; if (isIntersecting) { timers.set(target, setTimeout(() => { target.style.opacity = 1; }, 40)); } } }); for (const section of document.querySelectorAll("section")) { watch.observe(section); }</script>`,
  }),
  "/berths-fading-both-ways": berths(FADING_BOTH_WAYS),
  "/berths-fading-both-ways-east-left-out": berths(FADING_BOTH_WAYS).replace(
    /<section id="east".*?<\/section>/,
    ""
  ),
  "/berths-fading-both-ways-east-never": berths({
    ...FADING_BOTH_WAYS,
    style: `${FADING_BOTH_WAYS.style} section#east { opacity: 0 }`,
  }),
  "/berths-fading-both-ways-east-red": berths({
    ...FADING_BOTH_WAYS,
    style: `${FADING_BOTH_WAYS.style} #east { color: #ff0000 }`,
  }),
  "/berths-fading-both-ways-east-renamed": berths(FADING_BOTH_WAYS).replace(
    "Moor at the east quay",
    "Anchor at the east quay"
  ),
  // The south quay's words show once three quarters of its section are in a band across the window's
  // middle, which the band is too low for. Another observer is told of nearly all of it.
  "/berths-fading-both-ways-south-out-of-reach": berths({
    ...FADING_BOTH_WAYS,
    after: `<script>new IntersectionObserver(([{ intersectionRatio, target }]) => { target.classList.toggle("read", intersectionRatio >= 0.75); }, { rootMargin: "-45% 0px", threshold: [0, 0.75] }).observe(document.querySelector("#south"));</script>${FADING_BOTH_WAYS.after.replace('"-100px"', '"-100px", threshold: [0, 0.5, 0.9]')}`,
    style: `${FADING_BOTH_WAYS.style} #south:not(.read) > span { opacity: 0 }`,
  }).replace("Moor at the south quay", "<span>Moor at the south quay</span>"),
  // A strip of cabins that goes on by itself to its next one, and shows the one in its box.
  "/berths-fading-both-ways-strip": berths({
    ...FADING_BOTH_WAYS,
    after: `<div id="strip" style="display:flex;width:400px;overflow:hidden">${["Fore", "Aft"].map((cabin) => `<p style="flex:none;width:400px">${cabin} cabin</p>`).join("")}</div>${FADING_BOTH_WAYS.after}<script>new IntersectionObserver((all) => { for (const { isIntersecting, target } of all) { target.style.opacity = isIntersecting ? 1 : 0; } }, { root: document.querySelector("#strip"), threshold: 0.5 }).observe(document.querySelector("#strip p")); addEventListener("scroll", () => { if (scrollY > 1500) { document.querySelector("#strip").scrollLeft = 400; } });</script>`,
  }),
  // What goes with the place in the page: a header that is small and dark and a link back to the top
  // once the mark at the page's top has left, a bar that is away while the end is in the window, and
  // two lists of the quays: one marks those in the window, the other the last that came into it, by
  // an observer that the page makes before the one that shows the sections.
  "/berths-fading-both-ways-with-bars": berths({
    ...FADING_BOTH_WAYS,
    after: `<i id="mark" style="position:absolute;top:0;height:1px;width:1px"></i><header></header><nav>${QUAYS.map((quay) => `<a class="${quay}">To the ${quay} quay</a>`).join("")}</nav><ol>${QUAYS.map((quay) => `<li class="${quay}">On to the ${quay} quay</li>`).join("")}</ol><b id="up">Back to top</b><b id="buy">Buy a ticket</b><footer>The harbour office</footer>${AS_SEEN("section", "if (isIntersecting) { document.querySelector('li.now')?.classList.remove('now'); document.querySelector('li.' + target.id).classList.add('now'); }")}${FADING_BOTH_WAYS.after}${AS_SEEN("#mark", "document.body.classList.toggle('down', !isIntersecting);")}${AS_SEEN("footer", "document.querySelector('#buy').hidden = isIntersecting;")}${AS_SEEN("section", "document.querySelector('a.' + target.id).classList.toggle('now', isIntersecting);")}`,
    style: `${FADING_BOTH_WAYS.style} header { position: fixed; inset: 0 0 auto; height: 64px; background: #0000ff } .down header { height: 40px } nav, ol, #up, #buy { position: fixed; right: 24px; top: 300px } ol { top: 500px } #up { display: none } .down #up { display: block } #buy { top: 400px } .now { color: #ff0000 }`,
  }),
  // Each section that comes into the window is marked in red, and a row of tabs is scrolled to its
  // own, before another observer shows it. Part-way down, a button back to the top fades in.
  "/berths-fading-both-ways-with-marks": berths({
    ...FADING_BOTH_WAYS,
    after: `<div id="tabs" style="position:fixed;top:0;right:0;display:flex;width:400px;overflow:hidden">${QUAYS.map((quay) => `<p class="${quay}" style="flex:none;width:400px">The ${quay} tab</p>`).join("")}</div>${AS_SEEN("section", "target.classList.toggle('marked', isIntersecting); if (isIntersecting) { const tab = document.querySelector('p.' + target.id); tab.parentElement.scrollLeft = tab.offsetLeft; }")}${FADING_BOTH_WAYS.after}${ON_SCROLL('if (scrollY > 600 && !document.querySelector("#up")) { document.body.insertAdjacentHTML("beforeend", "<b id=up>Back to top</b>"); }')}`,
    style: `${FADING_BOTH_WAYS.style} .marked { color: #ff0000 } #up { position: fixed; right: 24px; bottom: 24px; animation: come .4s both } @keyframes come { from { opacity: 0 } }`,
  }),
  // The function that shows a section also colours the page, and takes the menu away at the end.
  "/berths-fading-both-ways-with-more": berths({
    ...FADING_BOTH_WAYS,
    after: FADING_BOTH_WAYS.after.replace(
      "target.classList",
      'if (isIntersecting) { document.body.style.background = { south: "#ffff00", west: "#00ffff" }[target.id] ?? "#fff"; } if (target.id === "west") { document.querySelector("#menu").hidden = isIntersecting; } target.classList'
    ),
  }),
  // Each section shows while half of it is in the window. At the page's top a third of the second
  // section is, so the second hides there as those out of the window do.
  "/berths-fading-by-half": berths({
    after:
      "<script>const watch = new IntersectionObserver((all) => { for (const { intersectionRatio, target } of all) { target.style.opacity = intersectionRatio >= 0.5 ? 1 : 0; } }, { threshold: [0, 0.5] }); for (const section of document.querySelectorAll('section')) { watch.observe(section); }</script>",
  }),
  // Each section shows as much as there is of it in the window.
  "/berths-fading-by-ratio": berths({
    after:
      "<script>const watch = new IntersectionObserver((all) => { for (const { intersectionRatio, target } of all) { target.style.opacity = intersectionRatio; } }, { threshold: [0, 0.25, 0.5, 0.75, 1] }); for (const section of document.querySelectorAll('section')) { watch.observe(section); }</script>",
  }),
  "/berths-fading-in": berths(FADING_IN),
  // Each section is as wide as the page while it is in the window, and has no width out of it.
  "/berths-growing-both-ways": berths({
    after: AS_SEEN(
      "section",
      'target.classList.toggle("seen", isIntersecting);'
    ),
    style:
      "section { overflow: hidden; width: 0; transition: width .4s } section.seen { width: 100% }",
  }),
  // A button back to the top and a dialog for a newsletter, which come part-way down and stay.
  "/berths-held": berths({
    ...FADING_IN,
    after: `${FADING_IN.after}<a style="display:none;position:fixed;right:24px;bottom:24px;background:#ff0000">Back to top</a><div style="display:none;position:fixed;inset:0;background:#0000ff"><p>Get our newsletter</p></div>${ON_SCROLL("if (scrollY > 600) { document.querySelector('a').style.display = 'block'; document.querySelector('a + div').style.display = 'block'; }")}`,
  }),
  // A page that is another one once scrolled.
  "/berths-left": berths({
    after: ON_SCROLL("if (scrollY > 600) { location.href = '/login'; }"),
  }),
  // A dialog for a newsletter that is put in the page part-way down, among what stands there.
  "/berths-letter": berths({
    ...FADING_IN,
    after: `${FADING_IN.after}${ON_SCROLL("if (scrollY > 600 && !document.querySelector('#letter')) { document.body.insertAdjacentHTML('beforeend', '<div id=letter style=\"position:fixed;inset:0;background:#0000ff\">Get our newsletter<\\/div>'); }")}`,
  }),
  // A menu that is closed for good once the page is scrolled.
  "/berths-menu": berths({
    after: ON_SCROLL("document.querySelector('#menu')?.remove();"),
  }),
  // A menu held in the window, taken away once the page is scrolled and drawn anew at its top, and a
  // button back to the top, which stays.
  "/berths-menu-anew": berths({
    ...FADING_IN,
    after: `${FADING_IN.after}<a style="display:none;position:fixed;right:24px;bottom:24px;background:#ff0000">Back to top</a>${ON_SCROLL(`const menu = document.querySelector("#menu"); if (scrollY > 10) { menu?.remove(); document.querySelector("a").style.display = "block"; } else if (!menu) { document.querySelector("section").insertAdjacentHTML("beforebegin", ${JSON.stringify(MENU).replaceAll("</", "<\\/")}); }`)}`,
    style: `${FADING_IN.style} #menu { position: fixed !important }`,
  }),
  // A menu that is closed for good once the page is scrolled, also when it is opened again.
  "/berths-menu-kept": berths({
    after: `<script>if (localStorage.closed) { document.querySelector("#menu").remove(); }</script>${ON_SCROLL("localStorage.closed = 'yes'; document.querySelector('#menu')?.remove();")}`,
  }),
  // The menu comes only part-way down, held in the window and rising into its place.
  "/berths-menu-later": berths({
    after: ON_SCROLL(
      "const menu = document.querySelector('#menu'); if (scrollY > 600) { menu.className = 'new'; }"
    ),
    style: `${RISING} #menu { display: none; position: fixed !important } #menu.new { display: block }`,
  }),
  // A mark at the page's end says that more is coming, while it is in the window.
  "/berths-more-coming": berths({
    after: `<div id="end" style="position:absolute;height:40px;margin-top:-80px"><b hidden>More is coming</b></div>${AS_SEEN("#end", "target.firstChild.hidden = !isIntersecting;")}`,
  }),
  "/berths-photos": berths({ after: FAR_PHOTOS("lazy") }),
  "/berths-photos-design": designed(berths({ after: FAR_PHOTOS("eager") })),
  // Each section slides in and out, and is watched by a new observer each time it is drawn.
  "/berths-sliding-watched-anew": berths({
    after:
      // real clock: the page draws a moment after it is told, and a real browser runs its timer.
      "<script>for (const section of document.querySelectorAll('section')) { let isIn = false; let watch; const draw = () => { section.className = isIn ? 'seen' : ''; watch?.disconnect(); watch = new IntersectionObserver(([{ isIntersecting }]) => { if (isIntersecting !== isIn) { isIn = isIntersecting; setTimeout(draw); } }); watch.observe(section); }; draw(); }</script>",
    style:
      "section { transform: translateY(24px) } section.seen { transform: none }",
  }),
  "/boats": berths({
    ...FADING_IN,
    after: `${LIST(20)}${growing()}${FADING_IN.after}`,
  }),
  // The list stands 40 px further down than designed.
  "/boats-apart": berths({
    after: `${LIST(8)}${growing({ most: 20 })}`,
    style: "#west { margin-bottom: 80px }",
  }),
  "/boats-design": designed(berths({ after: `${LIST(20)}${FOOTER}` })),
  "/boats-divided": berths({
    ...FADING_IN,
    after: `${LIST(20)}${growing()}${FADING_IN.after}`,
    style: `${FADING_IN.style} ${DIVIDED}`,
  }),
  "/boats-fading-both-ways": berths({
    ...FADING_BOTH_WAYS,
    after: `${LIST(8)}${growing({ late: 200 })}${FADING_BOTH_WAYS.after}`,
  }),
  "/boats-few": berths({ after: `${LIST(2)}${growing()}` }),
  // Each time, the boats come a fifth of a second after they are asked for.
  "/boats-late": berths({ after: `${LIST(8)}${growing({ late: 200 })}` }),
  "/boats-rising": berths({
    after: `${LIST(12)}${growing()}`,
    style: RISING,
  }),
  "/boats-wrong": berths({
    ...FADING_IN,
    after: `${LIST(20).replace(">Boat 12", ">Boot 12")}${growing()}${FADING_IN.after}`,
  }),
  "/broken": build("999px", "State", "#dc2626"),
  // The clean build with a chat box fixed over it.
  "/chat": build("6px", "Status", "#6b7280").replace(
    "</body>",
    '<div style="position:fixed;right:24px;bottom:24px;padding:12px;background:#111827;color:#fff">Chat with us</div></body>'
  ),
  "/clean": build("6px", "Status", "#6b7280"),
  "/design": DESIGN,
  // A list whose end is far down: longer than its picture may be.
  "/endless": aPage(`${block(2900, "#00ff00")}${block(47_100, "#ff0000")}`),
  // The design's page in a dark colour scheme, and another one in a light.
  "/follows-the-scheme": build(
    "6px",
    "<style>.day { display: none } @media (prefers-color-scheme: light) { .day { display: inline } .night { display: none } }</style><span class=night>Status</span><span class=day>Day</span>",
    "#6b7280"
  ),
  ...Object.fromEntries(
    Object.entries(DRAWN_ALIKE).flatMap(([name, { builds, design }]) => [
      [`${pathOf(name)}-design`, designed(loadingPage(design))],
      ...Object.entries(builds).map(([by, style]) => [
        pathOf(`${name} ${by}`),
        loadingPage(style),
      ]),
    ])
  ),
  ...Object.fromEntries(
    Object.entries(DRAWN_WRONG).map(([name, { style }]) => [
      pathOf(name),
      loadingPage(style),
    ])
  ),
  "/card-with-a-dot-alone": loadingPage(`.ring { ${ROUND} } ${DOT}`),
  // The clean build with another text than its status, far below the window.
  "/late": build("6px", "State", "#6b7280").replace(
    'margin:12px 0 0"',
    'margin:1500px 0 0"'
  ),
  // A right-to-left page wider than the window, which shows its right end.
  "/leftward": aPage(
    `<div style="width:2400px;display:flex">${block(2000, "#0000ff", "width:1440px")}${block(2000, "#00ff00", "width:960px")}</div>`
  ).replace("<html>", '<html dir="rtl">'),
  "/lined-card-design": designed(
    loadingPage(`.ring { ${ROUND} } .card { ${LINED} }`)
  ),
  "/lined-card-with-a-dot": loadingPage(
    `.ring { ${ROUND} } .card { ${LINED} } ${DOT}`
  ),
  "/lined-card-with-a-dot-wrong": loadingPage(
    `.ring { ${ROUND} } .card { ${LINED}; border-color: #dc2626 } ${DOT}`
  ),
  "/login": `<!doctype html><html>${BODY}<h1>Sign in</h1></body></html>`,
  // A page longer than the window, its end in another colour than the rest.
  "/long": aPage(`${block(1900, "#00ff00")}${block(100, "#ff0000")}`),
  "/notes": `<!doctype html><html>${BODY}<textarea style="height:96px;font:14px/20px sans-serif">Berth 4</textarea></body></html>`,
  // What a page can ask of the browser's observers, answered in its text.
  "/observers": aPage(
    `<i></i><b></b><script>class Watch extends IntersectionObserver { kind = "a watch"; } const [first, second] = document.querySelectorAll("i, b"); const refused = (ask) => { try { ask(); return "no"; } catch (error) { return error.name; } }; const watch = new Watch(function (all, given) { const facts = { told: all.map(({ target }) => target.tagName), isThis: this === watch, isGiven: given === watch, ownField: watch.kind, isOfItsClass: watch instanceof Watch && watch.constructor === Watch, isAnObserver: watch instanceof IntersectionObserver, isOfTheDocument: watch.root === document, rootMargin: watch.rootMargin, thresholds: watch.thresholds, withoutAFunction: refused(() => new IntersectionObserver()), withoutNew: refused(() => IntersectionObserver(() => {})) }; for (const [fact, value] of Object.entries(facts)) { const line = document.createElement("p"); line.textContent = fact + " = " + value; document.body.append(line); } watch.disconnect(); }, { root: document, rootMargin: "8px", threshold: [0, 0.5] }); watch.observe(first); watch.observe(second); watch.unobserve(first); const gone = new IntersectionObserver(() => { document.body.append("told after all"); }); gone.observe(first); gone.disconnect();</script>`
  ),
  "/redraws": aPage(
    `${block("100vh", "#00ff00")}${block(1100, "#ff0000")}<script>addEventListener("resize", () => { document.body.style.paddingTop = "500px"; });</script>`
  ),
  // A page that draws itself anew when its window changes size.
  // A page that resizes a frame of its own, which tells it so.
  "/reframes": aPage(
    `<p id="said">Waiting</p><iframe id="frame" style="width:200px;height:100px" srcdoc="<script>addEventListener('resize', () => parent.told())</script>"></iframe><script>function told() { said.textContent = "Resized"; } frame.onload = () => { frame.style.width = "300px"; };</script>`
  ),
  // A page that opens scrolled to a place of it, under a bar held at the window's top.
  "/scrolled": aPage(
    `${block(40, "#0000ff", "position:fixed;top:0;left:0;right:0")}${block(1000, "#ff0000")}${block(1500, "#00ff00")}<script>scrollTo(0, 1000);</script>`
  ),
  // A page that keeps for the next time that it was scrolled.
  "/scrolled-before": berths({
    after: `<script>if (localStorage.scrolled) { document.write("Scrolled before"); }</script>${ON_SCROLL("localStorage.scrolled = 'yes';")}`,
  }),
  // A page that scrolls in a box of its own, its window's height.
  "/scrolls-inside": berths(FADING_IN)
    .replace("<div id", '<div style="height:100vh;overflow:auto"><div id')
    .replace("<script>", "</div><script>"),
  "/short": aPage(block(300, "#00ff00")),
  "/spinner-larger": trips({ icon: icon(28), style: SPINNING }),
  "/spinner-left-out": trips({
    icon: '<div style="width:24px;height:24px"></div>',
    style: SPINNING,
  }),
  // The card comes to stand 16 px lower than designed, in another colour.
  "/stands-lower": trips({
    style:
      "@keyframes sink { from { opacity: 0 } to { transform: translateY(16px); background: #fde68a } } #Lofoten-card { animation: sink 5s forwards }",
  }),
  // The design's page, about as long as a picture of a build goes.
  "/tall-design": DESIGN.replace("</body>", `${block(2700, "#fff")}</body>`),
  // A message that takes itself away when its bar has run out, in 5 seconds: most have passed.
  "/toast": trips({
    script:
      'second.addEventListener("animationend", () => { second.remove(); }); second.getAnimations()[0].currentTime = 3600;',
    style:
      "@keyframes run-out { from { border-width: 0 0 3px } to { border-width: 0 } } #Senja-card { border: solid #2563eb; border-width: 0; animation: run-out 5s linear }",
  }),
  "/trips-design": designed(trips()),
  "/turned": trips({ style: "#icon { transform: rotate(10deg) }" }),
  ...Object.fromEntries(
    Object.entries({ ...MOVING, ...MOVING_APART }).flatMap(([name, moves]) => [
      [pathOf(name), trips(moves)],
      [`${pathOf(name)}-as-a-frame`, framed(trips(moves))],
    ])
  ),
};

/** The builds and the design, served on a port of their own. */
const served = Effect.gen(function* () {
  const server = yield* Effect.acquireRelease(
    Effect.sync(() =>
      createServer((request, response) => {
        // A build behind a login: signing in leaves a cookie, which its pages ask for.
        if (request.url === "/signin") {
          response.writeHead(200, {
            "content-type": "text/html",
            "set-cookie": "session=1; Max-Age=3600; Path=/",
          });
          response.end(`<!doctype html><html>${BODY}Signed in</body></html>`);
          return;
        }
        // An app that sends whoever is not signed in to its sign-in page, which answers.
        if (request.url === "/moved") {
          response.writeHead(302, { location: "/login" });
          response.end();
          return;
        }
        if (request.url?.startsWith("/photo-")) {
          response.writeHead(200, { "content-type": "image/svg+xml" });
          response.end(
            '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240"><rect width="400" height="240" fill="#0000ff"/></svg>'
          );
          return;
        }
        const signedIn = (request.headers.cookie ?? "").includes("session=1");
        if (request.url === "/private" && !signedIn) {
          response.writeHead(401, { "content-type": "text/html" });
          response.end("sign in first");
          return;
        }
        const page =
          PAGES[request.url === "/private" ? "/clean" : (request.url ?? "")];
        response.writeHead(page === undefined ? 404 : 200, {
          "content-type": "text/html",
        });
        response.end(page ?? "not here");
      })
    ),
    (serving) =>
      Effect.sync(() => {
        serving.closeAllConnections();
        serving.close();
      })
  );
  const port = yield* Effect.callback<number>((resume) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resume(
        Effect.succeed(
          typeof address === "object" && address ? address.port : 0
        )
      );
    });
  });
  return `http://127.0.0.1:${port}`;
});

/**
 * The editor's picture page, played by the test: each picture asked is the design served at
 * `design`, drawn at the size asked, with its elements. It draws with the check's own browser, so
 * it keeps each drawing: once the person's session is kept, that browser is the check's alone.
 */
const aDrawingEditor = (design: string) =>
  Effect.gen(function* () {
    const screenshots = yield* Screenshots;
    const builds = yield* BuildBrowser;
    const drawings = new Map<string, BuildReading>();
    yield* Effect.forkScoped(
      screenshots.pictureRequests.pipe(
        Stream.runForEach((request) =>
          Effect.gen(function* () {
            const size = `${request.width}×${request.height}`;
            const drawn =
              drawings.get(size) ??
              (yield* Effect.gen(function* () {
                const browser = yield* builds.open;
                // The whole page, however tall.
                const { height, width } = request;
                return yield* browser.read(
                  design,
                  { dark: false, designHeight: 100_000, height, width },
                  NO_DESIGN
                );
              }));
            drawings.set(size, drawn);
            yield* screenshots.deliver({
              dataUrl: `data:image/png;base64,${Buffer.from(drawn.png).toString("base64")}`,
              elements: drawn.elements,
              requestId: request.requestId,
            });
          }).pipe(Effect.scoped, Effect.orDie)
        )
      ),
      { startImmediately: true }
    );
  });

/** Holds a build against no design: it is read as it is once scrolled through. */
const NO_DESIGN: Compare = () => ({ differences: [], paired: 0 });

/** Holds a build against a design that has every quay's section, and nothing else to say of it. */
const EVERY_QUAY: Compare = (elements) => {
  const missing = QUAYS.map((quay) => `Moor at the ${quay} quay`).filter(
    (text) => !elements.some((e) => e.text === text)
  );
  return {
    differences: missing.map((text) => ({
      alike: [],
      build: "",
      design: text,
      kind: "missing",
      knockOns: [],
      what: "element",
    })),
    paired: QUAYS.length - missing.length,
  };
};

/** The window the builds are read in. */
const WINDOW = { dark: false, height: 900, width: 1440 };

/** A picture of the build at `url`, as an agent hands one in, in a file: its path. */
const aPictureOf = (url: string) =>
  Effect.gen(function* () {
    const browser = yield* (yield* BuildBrowser).open;
    const read = yield* browser.read(url, WINDOW, NO_DESIGN);
    const fs = yield* FileSystem.FileSystem;
    const dir = yield* fs.makeTempDirectoryScoped();
    const file = `${dir}/build.png`;
    yield* fs.writeFile(file, read.png);
    return file;
  });

/** The colour of a picture at a place of it, in a browser's page: red, green and blue. */
const colourAtInBrowser = async (asked: {
  readonly png: string;
  readonly x: number;
  readonly y: number;
}) => {
  const image = new Image();
  image.src = `data:image/png;base64,${asked.png}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const g = canvas.getContext("2d");
  g?.drawImage(image, -asked.x, -asked.y);
  return [...(g?.getImageData(0, 0, 1, 1).data ?? [])].slice(0, 3).join(",");
};
const RED = "255,0,0";
const GREEN = "0,255,0";
const BLUE = "0,0,255";
/** What a difference is boxed in on the check's picture. */
const MARKED = "225,29,72";

const colourAt = (
  browser: CheckBrowser,
  png: Uint8Array,
  x: number,
  y: number
) =>
  browser.run(colourAtInBrowser, {
    png: Buffer.from(png).toString("base64"),
    x,
    y,
  });

/** A build read in the window: its elements, its picture's height, and the colour at a height of it. */
const pictured = Effect.fnUntraced(function* (
  url: string,
  compare: Compare = NO_DESIGN
) {
  const browser = yield* (yield* BuildBrowser).open;
  const { elements, png } = yield* browser.read(url, WINDOW, compare);
  return {
    at: (y: number) => colourAt(browser, png, 720, y),
    elements,
    height: pngSize(png)?.height,
  };
});

/** A check of a page against `url`, as an agent asks for it. */
const check = (url: string, target = "orders.page.json") =>
  callTool(EditorTools, "handoff", { action: "check", target, url });

const withAProject = <A, E>(
  body: (
    origin: string
  ) => Effect.Effect<
    A,
    E,
    Layer.Success<ReturnType<typeof ProjectTest>> | Scope.Scope
  >,
  design: string
) =>
  Effect.gen(function* () {
    const origin = yield* served;
    yield* aDrawingEditor(`${origin}${design}`);
    return yield* body(origin);
  }).pipe(
    // Closed before the project: its browser writes in the project's folder until it stops.
    Effect.scoped,
    Effect.provide(
      ProjectTest({
        files: {
          "designs/berths.page.json": BERTHS_PAGE,
          "designs/loading.page.json": LOADING_PAGE,
          "designs/orders.page.json": PAGE,
          "designs/trips.page.json": TRIPS_PAGE,
        },
        pictureBrowser: aServersBrowser,
      })
    )
  );

describe("a function the check's browser runs in a page", () => {
  plain(
    "runs as a server started through tsx writes it, calling a __name the page lacks",
    () => {
      // A function as esbuild writes it when it keeps names.
      const named = new Function(
        "return function plus(n) { __name(plus, 'plus'); return n + 1; }"
      )() as (n: number) => number;
      const inPage = new Function(`return ${inPageSource(named)}`)() as (
        n: number
      ) => number;
      assert.strictEqual(inPage(1), 2);
    }
  );
});

describe("the check's browser, as it is started", () => {
  for (const kept of [false, true]) {
    // real clock: a real process, which stops by itself.
    it.live.skipIf(process.platform !== "linux")(
      `asks the computer's keyring for nothing, ${kept ? "in the session the person kept" : "in a profile of its own"}`,
      () =>
        Effect.gen(function* () {
          const { dir, startedWith } = yield* aRecordingBrowser;
          const builds = BuildBrowser.layer.pipe(
            Layer.provideMerge(Storage.layer),
            Layer.provide(AppLog.layer),
            Layer.provide(EventBus.layer),
            Layer.provide(
              ServerConfig.layerTest({ machine: { path: dir, tmpdir: dir } })
            ),
            Layer.provideMerge(NodeServices.layer)
          );
          yield* Effect.gen(function* () {
            const fs = yield* FileSystem.FileSystem;
            const session = `${yield* (yield* Storage).stateDir}/${SESSION_PROFILE}`;
            if (kept) {
              yield* fs.makeDirectory(session, { recursive: true });
            }
            yield* Effect.flip((yield* BuildBrowser).open);
            const args = yield* startedWith;
            assert.includeMembers(args, ASKS_NO_KEYRING);
            // One profile always: without one, Chrome opens the person's own.
            const profiles = args.filter((arg) =>
              arg.startsWith("--user-data-dir=")
            );
            assert.lengthOf(profiles, 1);
            assert.strictEqual(
              profiles[0] === `--user-data-dir=${session}`,
              kept
            );
          }).pipe(Effect.scoped, Effect.provide(builds));
        }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
    );
  }
});

/**
 * A test on the real clock that a real browser runs, skipped where there is none: it reads the
 * builds as the server reads a person's.
 */
const withChrome = <E>(
  name: string,
  body: (
    origin: string
  ) => Effect.Effect<
    void,
    E,
    Layer.Success<ReturnType<typeof ProjectTest>> | Scope.Scope
  >,
  design = "/design"
) =>
  // real clock: a real browser reads the builds and draws their pictures.
  it.live.skipIf(process.platform !== "linux")(
    name,
    ({ skip }) =>
      chrome === undefined
        ? // vitest's skip throws, which is how a test is told to stop: the throw is its signal.
          Effect.sync(() =>
            skip(
              "no Chrome or Chromium is installed here, and the test downloads none"
            )
          )
        : withAProject(body, design),
    SLOW_TEST_TIMEOUT_MS
  );

describe("handoff's check of a build against its design", () => {
  withChrome("finds no difference in a build of another structure", (origin) =>
    Effect.gen(function* () {
      const clean = yield* check(`${origin}/clean`);
      assert.match(clean.text, NO_DIFFERENCES, clean.text);
      assert.notInclude(clean.text, "numbered");
      assert.lengthOf(clean.pictures ?? [], 1);
    })
  );

  withChrome("keeps the line height the page reads of a text area", (origin) =>
    Effect.gen(function* () {
      const browser = yield* (yield* BuildBrowser).open;
      const { elements } = yield* browser.read(
        `${origin}/notes`,
        WINDOW,
        NO_DESIGN
      );
      const notes = elements.find((e) => e.tag === "textarea");
      assert.strictEqual(notes?.words?.line, 20);
    })
  );

  withChrome(
    "finds each mistake of a build, on its layer, with a numbered picture",
    (origin) =>
      Effect.gen(function* () {
        const broken = yield* check(`${origin}/broken`);
        assert.match(broken.text, THREE_DIFFERENCES, broken.text);
        assert.include(broken.text, "(new): radius 6 → 999");
        assert.include(broken.text, 'Text "Status" → "State"');
        assert.include(
          broken.text,
          'Text "Boat or berth" (search): colour #6b7280 → #dc2626'
        );
        assert.include(broken.text, "the differences numbered on both");
        assert.lengthOf(broken.pictures ?? [], 1);
      })
  );

  withChrome("lists only the text of a box fixed over the page", (origin) =>
    Effect.gen(function* () {
      const chat = yield* check(`${origin}/chat`);
      assert.match(chat.text, ONE_DIFFERENCE, chat.text);
      assert.include(chat.text, "Chat with us");
    })
  );

  withChrome(
    "reads the build in the colour scheme of the theme a page that names none is drawn in (ADR 0011)",
    (origin) =>
      Effect.gen(function* () {
        const url = `${origin}/follows-the-scheme`;
        const defaultsTo = (...themes: string[]) =>
          Effect.flatMap(OpenProject, (project) =>
            project.use(
              Effect.flatMap(DesignSystemService, (system) =>
                system.write({ ...emptyDesignSystem(), themes })
              )
            )
          );
        yield* defaultsTo("dark", "light");
        const dark = yield* check(url);
        assert.match(dark.text, NO_DIFFERENCES, dark.text);
        yield* defaultsTo("light", "dark");
        const light = yield* check(url);
        assert.include(light.text, 'Text "Status" → "Day"');
      })
  );

  withChrome(
    "given a picture of a matching build, finds no difference and says it compared pictures",
    (origin) =>
      Effect.gen(function* () {
        const clean = yield* check(yield* aPictureOf(`${origin}/clean`));
        assert.match(clean.text, NO_DIFFERENCES, clean.text);
        assert.include(clean.text, "Pictures only");
      })
  );

  withChrome(
    "given a picture of a build with mistakes, finds the places, by the layers there",
    (origin) =>
      Effect.gen(function* () {
        const broken = yield* check(yield* aPictureOf(`${origin}/broken`));
        assert.match(broken.text, SOME_DIFFERENCES, broken.text);
        assert.include(broken.text, "Pictures only");
        assert.include(broken.text, "*Status* (status)", broken.text);
        assert.lengthOf(broken.pictures ?? [], 1);
      })
  );

  withChrome(
    "says a build behind a login needs one, and how to keep it",
    (origin) =>
      Effect.gen(function* () {
        const refused = yield* Effect.flip(check(`${origin}/private`));
        assert.include(refused.message, "answered 401");
        assert.include(refused.message, "ultrapaint login");
      })
  );

  withChrome(
    "reads a build behind a login with the session the person kept",
    (origin) =>
      Effect.gen(function* () {
        // The design drawn first: the test's editor draws with the check's browser, which a kept
        // session holds for the check alone (the editor draws with its own page).
        yield* check(`${origin}/clean`);
        // What `ultrapaint login` leaves: the session's profile, signed in by the person.
        const fs = yield* FileSystem.FileSystem;
        const stateDir = yield* (yield* Storage).stateDir;
        yield* fs.makeDirectory(`${stateDir}/${SESSION_PROFILE}`, {
          recursive: true,
        });
        yield* Effect.scoped(
          Effect.gen(function* () {
            const browser = yield* (yield* BuildBrowser).open;
            yield* browser.read(`${origin}/signin`, WINDOW, NO_DESIGN);
          })
        );
        const signedIn = yield* check(`${origin}/private`);
        assert.match(signedIn.text, NO_DIFFERENCES, signedIn.text);
      })
  );

  withChrome(
    "says a build that answers with an error did, rather than reporting no difference",
    (origin) =>
      Effect.gen(function* () {
        const refused = yield* Effect.flip(check(`${origin}/gone`));
        assert.include(refused.message, "answered 404");
      })
  );

  withChrome("says a build that does not answer does not", () =>
    Effect.gen(function* () {
      const unanswered = yield* Effect.flip(check("http://127.0.0.1:1/"));
      assert.include(unanswered.message, "does not answer");
    })
  );

  withChrome(
    "says when the build went to another page than the one asked",
    (origin) =>
      Effect.gen(function* () {
        const moved = yield* check(`${origin}/moved`);
        assert.include(
          moved.text,
          `The build went to ${origin}/login`,
          moved.text
        );
      })
  );
});

describe("the check of a build longer than its window", () => {
  /** What the check of the berths' page says of a build. */
  const said = (url: string) =>
    Effect.map(check(url, "berths.page.json"), ({ text }) => text);

  withChrome(
    "finds the sections that appear as one scrolls to them, and shows them",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-fading-in`);
        assert.match(text, NO_DIFFERENCES, text);
        const shown = yield* pictured(`${origin}/berths-fading-in`);
        for (const middle of [330, 1030, 1730, 2430]) {
          assert.strictEqual(yield* shown.at(middle), GREEN);
        }
      }),
    "/berths-design"
  );

  withChrome(
    "lists only the section left out of those that appear",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-east-left-out`);
        assert.match(text, ONE_DIFFERENCE, text);
        assert.include(text, 'Text "Moor at the east quay" is missing');
      }),
    "/berths-design"
  );

  withChrome(
    "lists only the wrong colour of a section that appears",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-east-red`);
        assert.match(text, ONE_DIFFERENCE, text);
        assert.include(text, "(east): colour #000000 → #ff0000");
      }),
    "/berths-design"
  );

  withChrome(
    "finds the sections that hide again as they leave the window, and shows them",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-fading-both-ways`);
        assert.match(text, NO_DIFFERENCES, text);
        const shown = yield* pictured(
          `${origin}/berths-fading-both-ways`,
          EVERY_QUAY
        );
        for (const middle of [330, 1030, 1730, 2430]) {
          assert.strictEqual(yield* shown.at(middle), GREEN);
        }
      }),
    "/berths-design"
  );

  for (const [how, path] of [
    ["show as much as there is of them in the window", "fading-by-ratio"],
    ["show while half of them is in the window", "fading-by-half"],
    ["are watched anew each time they are drawn", "sliding-watched-anew"],
    ["show a moment after they came", "fading-a-moment-later"],
    ["grow as they are seen", "growing-both-ways"],
    ["show once the page has asked something of its reader", "asking"],
    [
      "show by what also changes the rest of the page",
      "fading-both-ways-with-more",
    ],
  ] as const) {
    withChrome(
      `finds the sections that ${how}`,
      (origin) =>
        Effect.gen(function* () {
          const text = yield* said(`${origin}/berths-${path}`);
          assert.match(text, NO_DIFFERENCES, text);
        }),
      "/berths-design"
    );
  }

  for (const [wrong, path, line] of [
    ["colour", "east-red", "(east): colour #000000 → #ff0000"],
    [
      "words",
      "east-renamed",
      'Text "Moor at the east quay" → "Anchor at the east quay"',
    ],
    ["absence", "east-left-out", 'Text "Moor at the east quay" is missing'],
    ["never showing", "east-never", 'Text "Moor at the east quay" is missing'],
    [
      "never being told that enough of it is in the window",
      "south-out-of-reach",
      'Text "Moor at the south quay" is missing',
    ],
  ] as const) {
    withChrome(
      `lists only the ${wrong} of one of the sections that hide again`,
      (origin) =>
        Effect.gen(function* () {
          const text = yield* said(`${origin}/berths-fading-both-ways-${path}`);
          assert.match(text, ONE_DIFFERENCE, text);
          assert.include(text, line);
        }),
      "/berths-design"
    );
  }

  withChrome(
    "leaves out what shows only at the page's end, where nothing of the design hid again",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-more-coming`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/berths-design"
  );

  withChrome(
    "reads what goes with the place in the page as it stands at its top, beside sections that hide again",
    (origin) =>
      Effect.gen(function* () {
        const { elements } = yield* pictured(
          `${origin}/berths-fading-both-ways-with-bars`,
          EVERY_QUAY
        );
        const colourOf = (text: string) =>
          elements.find((e) => e.text === text)?.color;
        assert.strictEqual(
          elements.find((e) => e.tag === "header")?.height,
          64
        );
        assert.isUndefined(colourOf("Back to top"));
        assert.isDefined(colourOf("Buy a ticket"));
        assert.isDefined(colourOf("Moor at the west quay"));
        assert.deepStrictEqual(
          QUAYS.map((quay) => colourOf(`To the ${quay} quay`)),
          ["#ff0000", "#ff0000", "#000000", "#000000"]
        );
        assert.deepStrictEqual(
          QUAYS.map((quay) => colourOf(`On to the ${quay} quay`)),
          ["#000000", "#ff0000", "#000000", "#000000"]
        );
      })
  );

  withChrome(
    "reads a section's own mark and a row of tabs as they stand at the page's top, and leaves out what came part-way down, beside sections that hide again",
    (origin) =>
      Effect.gen(function* () {
        const { elements } = yield* pictured(
          `${origin}/berths-fading-both-ways-with-marks`,
          EVERY_QUAY
        );
        assert.deepStrictEqual(
          QUAYS.map(
            (quay) =>
              elements.find((e) => e.text === `Moor at the ${quay} quay`)?.color
          ),
          ["#ff0000", "#ff0000", "#000000", "#000000"]
        );
        // The second tab is the one in the row's box, at the window's right.
        assert.strictEqual(
          elements.find((e) => e.text === "The east tab")?.x,
          WINDOW.width - 400
        );
        assert.isFalse(elements.some((e) => e.text === "Back to top"));
      })
  );

  withChrome(
    "reads a strip that goes on by itself as it stands, beside sections that hide again",
    (origin) =>
      Effect.gen(function* () {
        const { elements } = yield* pictured(
          `${origin}/berths-fading-both-ways-strip`,
          EVERY_QUAY
        );
        const texts = elements.map((e) => e.text);
        assert.include(texts, "Moor at the west quay");
        assert.include(texts, "Aft cabin");
        assert.notInclude(texts, "Fore cabin");
      })
  );

  withChrome(
    "reads sections that hide again the same each time, and pictures them the same",
    (origin) =>
      Effect.gen(function* () {
        const browser = yield* (yield* BuildBrowser).open;
        const read = browser.read(
          `${origin}/berths-fading-both-ways`,
          WINDOW,
          EVERY_QUAY
        );
        const first = yield* read;
        const second = yield* read;
        assert.lengthOf(EVERY_QUAY(first.elements).differences, 0);
        assert.deepStrictEqual(second.elements, first.elements);
        assert.isTrue(Buffer.from(second.png).equals(Buffer.from(first.png)));
      })
  );

  withChrome("leaves a page's observers as the browser made them", (origin) =>
    Effect.gen(function* () {
      const { elements } = yield* pictured(`${origin}/observers`);
      const facts = elements
        .filter((e) => e.tag === "p")
        .map((e) => e.text?.split(" = ") ?? []);
      assert.deepStrictEqual(Object.fromEntries(facts), {
        isAnObserver: "true",
        isGiven: "true",
        isOfItsClass: "true",
        isOfTheDocument: "true",
        isThis: "true",
        ownField: "a watch",
        rootMargin: "8px 8px 8px 8px",
        thresholds: "0,0.5",
        told: "B",
        withoutAFunction: "TypeError",
        withoutNew: "TypeError",
      });
      assert.isFalse(elements.some((e) => e.text?.includes("told after all")));
    })
  );

  withChrome(
    "finds each photo that loads once one is near it",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-photos`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/berths-photos-design"
  );

  withChrome("reads a bar as it stands at the top of the page", (origin) =>
    Effect.gen(function* () {
      const bar = yield* pictured(`${origin}/bar-that-hides`);
      const read = bar.elements.find((e) => e.tag === "header");
      assert.deepInclude(read, { height: 64, y: 0 });
      assert.strictEqual(yield* bar.at(60), BLUE);
    })
  );

  withChrome("reads a page from the place its address opens it at", (origin) =>
    Effect.gen(function* () {
      const bar = yield* pictured(`${origin}/bar-that-hides#south`);
      // Scrolled down there, the bar is small and away: what was under it shows.
      const read = bar.elements.find((e) => e.tag === "header");
      assert.strictEqual(read?.height, 40);
      assert.strictEqual(yield* bar.at(1450), GREEN);
    })
  );

  withChrome(
    "finds the sections above the place a page's address opens it at",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-fading-in#south`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/berths-design"
  );

  withChrome(
    "reads no more of a list that grows without end than the design has",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/boats`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/boats-design"
  );

  withChrome(
    "follows a list that grows to where the design ends",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/boats-few`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/boats-design"
  );

  withChrome(
    "waits for the rows a list fetches near its end",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/boats-late`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/boats-design"
  );

  withChrome(
    "waits for the rows a list fetches near its end, beside sections that hide again",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/boats-fading-both-ways`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/boats-design"
  );

  withChrome(
    "lists only the wrong row of a list that grows",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/boats-wrong`);
        assert.match(text, ONE_DIFFERENCE, text);
        assert.include(text, 'Text "Boat 12" → "Boot 12"');
      }),
    "/boats-design"
  );

  withChrome(
    "lists only the place of a list that grew, not a row of it as missing",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/boats-apart`);
        assert.match(text, ONE_DIFFERENCE, text);
        assert.notInclude(text, "missing");
      }),
    "/boats-design"
  );

  withChrome(
    "reads the rows that rise into a list once they are in their place",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/boats-rising`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/boats-design"
  );

  withChrome(
    "reads the last row it keeps of a list that grew as the list's last",
    (origin) =>
      Effect.gen(function* () {
        const browser = yield* (yield* BuildBrowser).open;
        const { elements } = yield* browser.read(
          `${origin}/boats-divided`,
          // Its sections, 20 rows with the lines between them, and what stands below them.
          { ...WINDOW, designHeight: 4 * 700 + 20 * 60 + 19 + 150 },
          NO_DESIGN
        );
        const rows = elements.filter((e) => e.tag === "li");
        assert.strictEqual(rows.at(-2)?.border, "1 #000000");
        assert.strictEqual(rows.at(-1)?.text, "Boat 20");
        assert.isUndefined(rows.at(-1)?.border);
      })
  );

  withChrome("reads a page that fits in its window as it opens", (origin) =>
    Effect.gen(function* () {
      const short = yield* pictured(`${origin}/short`);
      assert.strictEqual(short.height, WINDOW.height);
      assert.strictEqual(yield* short.at(150), GREEN);
    })
  );

  withChrome(
    "reads a page that scrolls inside a box of its own as it opens",
    (origin) =>
      Effect.gen(function* () {
        const inside = yield* pictured(`${origin}/scrolls-inside`);
        assert.strictEqual(inside.height, WINDOW.height);
        assert.isFalse(
          inside.elements.some((e) => e.text === "Moor at the west quay")
        );
      })
  );

  withChrome(
    "lists nothing that only came to be held in the window as one scrolled",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-held`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/berths-design"
  );

  withChrome(
    "lists nothing of a dialog put in the page as one scrolled",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-letter`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/berths-design"
  );

  withChrome(
    "finds a menu that rises into its place as one scrolls",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-menu-later`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/berths-design"
  );

  withChrome(
    "finds a menu that closes for good as one scrolls",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-menu`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/berths-design"
  );

  withChrome(
    "finds a menu that the page keeps closed once one has scrolled",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-menu-kept`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/berths-design"
  );

  for (const kept of [false, true]) {
    withChrome(
      `reads a page at each view as if it had not been scrolled before, ${kept ? "in the session the person kept" : "in a profile of its own"}`,
      (origin) =>
        Effect.gen(function* () {
          if (kept) {
            const fs = yield* FileSystem.FileSystem;
            const stateDir = yield* (yield* Storage).stateDir;
            yield* fs.makeDirectory(`${stateDir}/${SESSION_PROFILE}`, {
              recursive: true,
            });
          }
          const browser = yield* (yield* BuildBrowser).open;
          for (const width of [WINDOW.width, 390]) {
            const { elements } = yield* browser.read(
              `${origin}/scrolled-before`,
              { ...WINDOW, width },
              NO_DESIGN
            );
            assert.isFalse(elements.some((e) => e.text === "Scrolled before"));
          }
        })
    );
  }

  withChrome(
    "finds a menu that is drawn anew once one is back at the top",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-menu-anew`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/berths-design"
  );

  withChrome(
    "reads a page that scrolling leaves for another as it opened",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/berths-left`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/berths-design"
  );
});

describe("the check of a build that moves", () => {
  /** What the check of the trips' page says of a build. */
  const said = (url: string) =>
    Effect.map(check(url, "trips.page.json"), ({ text }) => text);

  for (const name of Object.keys(MOVING)) {
    withChrome(
      `reads ${name} as it stands at the end, the same each time`,
      (origin) =>
        Effect.gen(function* () {
          const url = `${origin}${pathOf(name)}`;
          const first = yield* check(url, "trips.page.json");
          assert.match(first.text, NO_DIFFERENCES, first.text);
          const again = yield* check(url, "trips.page.json");
          assert.strictEqual(again.text, first.text);
          assert.deepStrictEqual(again.pictures, first.pictures);
        }),
      "/trips-design"
    );
  }

  withChrome("reads a build as a frame with its rules stands", (origin) =>
    Effect.gen(function* () {
      const browser = yield* (yield* BuildBrowser).open;
      for (const name of [
        "a pulse",
        "a spinner",
        "cards that go over into place",
        "cards that rise one after the other",
        ...Object.keys(MOVING_APART),
      ]) {
        const url = `${origin}${pathOf(name)}`;
        const held = yield* browser.read(url, WINDOW, NO_DESIGN);
        const frame = yield* browser.read(
          `${url}-as-a-frame`,
          WINDOW,
          NO_DESIGN
        );
        assert.deepStrictEqual(held.elements, frame.elements, name);
      }
    })
  );

  withChrome(
    "lists a spinner of another size at the size it has standing still",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/spinner-larger`);
        assert.match(text, ONE_DIFFERENCE, text);
        assert.include(text, "size 24×24 → 28×28");
      }),
    "/trips-design"
  );

  withChrome(
    "lists a spinner that is left out",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/spinner-left-out`);
        assert.match(text, ONE_DIFFERENCE, text);
        assert.include(text, "(icon) is missing");
      }),
    "/trips-design"
  );

  withChrome(
    "reads an icon turned by its own style as it stands",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/turned`);
        assert.include(text, "size 24×24 → 28×28");
      }),
    "/trips-design"
  );

  withChrome(
    "lists where a long entrance ends, and its colour there",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/stands-lower`);
        assert.include(text, "fill #f1f5f9 → #fde68a");
        assert.include(text, "gap 20, 20 → 36, 4", text);
      }),
    "/trips-design"
  );

  withChrome(
    "keeps a message that would take itself away later",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/toast`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/trips-design"
  );
});

describe("the check of a border or a fill that the build draws another way", () => {
  /** What the check of the loading page says of a build. */
  const said = (url: string) =>
    Effect.map(check(url, "loading.page.json"), ({ text }) => text);

  for (const [name, { builds }] of Object.entries(DRAWN_ALIKE)) {
    withChrome(
      `finds no difference in ${name} drawn so`,
      (origin) =>
        Effect.gen(function* () {
          for (const by of Object.keys(builds)) {
            const text = yield* said(`${origin}${pathOf(`${name} ${by}`)}`);
            assert.match(text, NO_DIFFERENCES, `${by}: ${text}`);
          }
        }),
      `${pathOf(name)}-design`
    );
  }

  for (const [name, { of, said: line }] of Object.entries(DRAWN_WRONG)) {
    withChrome(
      `lists once ${name}`,
      (origin) =>
        Effect.gen(function* () {
          const text = yield* said(`${origin}${pathOf(name)}`);
          assert.match(text, ONE_DIFFERENCE, text);
          assert.include(text, line);
        }),
      `${pathOf(of)}-design`
    );
  }

  withChrome(
    "says nothing of a mark drawn in a card that has its own border",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/lined-card-with-a-dot`);
        assert.match(text, NO_DIFFERENCES, text);
      }),
    "/lined-card-design"
  );

  withChrome(
    "compares a card's own border where a mark is drawn in it",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/lined-card-with-a-dot-wrong`);
        assert.match(text, ONE_DIFFERENCE, text);
        assert.include(text, "(card): border 1 #d4d4d8 → 1 #dc2626");
      }),
    "/lined-card-design"
  );

  withChrome(
    "takes the border of a mark drawn in a card for none of the card's",
    (origin) =>
      Effect.gen(function* () {
        const text = yield* said(`${origin}/card-with-a-dot-alone`);
        assert.include(text, "(card): border 1 #d4d4d8 → none");
      }),
    "/lined-card-design"
  );
});

describe("the check's picture of a build", () => {
  withChrome(
    "goes down to the end of a build longer than the window",
    (origin) =>
      Effect.gen(function* () {
        const long = yield* pictured(`${origin}/long`);
        assert.strictEqual(long.height, 2000);
        assert.strictEqual(yield* long.at(1890), GREEN);
        assert.strictEqual(yield* long.at(1950), RED);
      })
  );

  withChrome(
    "stands whole beside the design, a difference far below the window numbered on its part",
    (origin) =>
      Effect.gen(function* () {
        const late = yield* check(`${origin}/late`);
        assert.include(late.text, 'Text "State" is not in the design');
        const [side] = late.pictures ?? [];
        assert(side !== undefined);
        const browser = yield* (yield* BuildBrowser).open;
        const { elements } = yield* browser.read(
          `${origin}/late`,
          WINDOW,
          NO_DESIGN
        );
        const state = elements.find((e) => e.text === "State");
        assert(state !== undefined && state.y > WINDOW.height);
        // The two pictures 24 px apart, under a header of 32, the whole scaled to its width.
        const scale = (pngSize(side)?.width ?? 0) / (2 * WINDOW.width + 24);
        const middle = Math.round(
          (WINDOW.width + 24 + state.x + state.width / 2) * scale
        );
        const under = Math.round((32 + state.y + state.height + 1) * scale);
        assert.strictEqual(
          yield* colourAt(browser, side, middle, under),
          MARKED
        );
      })
  );

  withChrome("is the window of a build that fits in it", (origin) =>
    Effect.gen(function* () {
      const short = yield* pictured(`${origin}/short`);
      assert.strictEqual(short.height, WINDOW.height);
      assert.strictEqual(yield* short.at(299), GREEN);
      assert.strictEqual(yield* short.at(301), "255,255,255");
    })
  );

  withChrome(
    "draws a bar held at an end of the window once, where the check read it",
    (origin) =>
      Effect.gen(function* () {
        const bars = yield* pictured(`${origin}/bars`);
        assert.strictEqual(bars.height, 2000);
        assert.strictEqual(yield* bars.at(20), RED);
        assert.strictEqual(yield* bars.at(880), BLUE);
        assert.strictEqual(yield* bars.at(980), GREEN);
        assert.strictEqual(yield* bars.at(1980), GREEN);
      })
  );

  withChrome(
    "shows the layout the check read, on a page that draws itself anew at another size",
    (origin) =>
      Effect.gen(function* () {
        const redraws = yield* pictured(`${origin}/redraws`);
        assert.strictEqual(redraws.height, 2000);
        assert.strictEqual(yield* redraws.at(5), GREEN);
        assert.strictEqual(yield* redraws.at(895), GREEN);
        assert.strictEqual(yield* redraws.at(905), RED);
      })
  );

  withChrome(
    "is taken after a page was told of every size it has, a frame's too",
    (origin) =>
      Effect.gen(function* () {
        const { elements } = yield* pictured(`${origin}/reframes`);
        assert(elements.some((e) => e.text === "Resized"));
      })
  );

  withChrome("stops at a set height on a build that goes on and on", (origin) =>
    Effect.gen(function* () {
      const endless = yield* pictured(`${origin}/endless`);
      assert.strictEqual(endless.height, 3000);
      assert.strictEqual(yield* endless.at(2950), RED);
    })
  );

  withChrome(
    "reaches a window past the end of a longer design",
    (origin) =>
      Effect.gen(function* () {
        const endless = yield* check(`${origin}/endless`);
        const [side] = endless.pictures ?? [];
        assert(side !== undefined);
        const { height = 0, width = 0 } = pngSize(side) ?? {};
        // The two pictures 24 px apart, under a header of 32: the design's is over 2,700 px tall.
        const drawn = (height * (2 * WINDOW.width + 24)) / width - 32;
        assert.isAbove(drawn, 2700 + WINDOW.height);
      }),
    "/tall-design"
  );

  withChrome("begins at the top of a page that opens scrolled", (origin) =>
    Effect.gen(function* () {
      const scrolled = yield* pictured(`${origin}/scrolled`);
      assert.strictEqual(scrolled.height, 2500);
      assert.strictEqual(yield* scrolled.at(500), RED);
      // The bar, where it was held as the check read it.
      assert.strictEqual(yield* scrolled.at(1020), BLUE);
      assert.strictEqual(yield* scrolled.at(1050), GREEN);
    })
  );

  withChrome(
    "shows the end a right-to-left page wider than the window opens at",
    (origin) =>
      Effect.gen(function* () {
        const leftward = yield* pictured(`${origin}/leftward`);
        assert.strictEqual(leftward.height, 2000);
        assert.strictEqual(yield* leftward.at(1500), BLUE);
      })
  );

  withChrome("carries a backdrop held in the window to the end", (origin) =>
    Effect.gen(function* () {
      const backdrop = yield* pictured(`${origin}/backdrop`);
      assert.strictEqual(yield* backdrop.at(1950), GREEN);
    })
  );
});
