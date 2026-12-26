/**
 * The stylesheets every frame of the editor's page adopts (ADRs 0008 and 0015): the frame's own base,
 * the system components' default look, and the design's (every token's value and the looks the
 * project owns, ADRs 0013 and 0015). Each is parsed once and shared by every frame; a board's frame
 * adopts a sheet of its own after them (ADR 0016).
 *
 * The editor writes all of it for a frame (ADR 0001): the root is the shadow host (`:host`), the
 * body the frame's body element, the window's size the frame's (`@container ed-frame`, `cqh`).
 */

/** The name the frames' query container goes by: the shadow host. */
const FRAME_CONTAINER = "ed-frame";

/** The attribute of the element that stands for a page's `<body>`. */
export const BODY_ATTRIBUTE = "data-ed-body";

/**
 * On the body while the page lies on dark paper (ADR 0011). It is the editor's, not the page's: a
 * build check leaves it out of what the design shows (`recordInBrowser`). Its shadow is the paper
 * past the body's own box, where what is wider or taller than the frame is scrolled to: the frame
 * cuts it off, and it takes no room to scroll.
 */
export const PAPER_ATTRIBUTE = "data-ed-paper";

const sheets: {
  base: CSSStyleSheet | null;
  /** The components' own look: the system components' (ADR 0015). */
  components: CSSStyleSheet | null;
  design: CSSStyleSheet | null;
} = { base: null, components: null, design: null };
let componentsText = "";
let designText = "";

const SKELETON_CSS = `
[data-ed-skeleton] {
  color: transparent !important;
  background: linear-gradient(90deg, rgba(128,128,128,.16) 0%, rgba(128,128,128,.34) 50%, rgba(128,128,128,.16) 100%) 0 0 / 200% 100% !important;
  border-color: transparent !important;
  border-radius: 6px;
  animation: ed-skeleton 1.4s linear infinite;
}
[data-ed-skeleton] * { visibility: hidden !important; }
img[data-ed-skeleton] { opacity: 0.35; }
@keyframes ed-skeleton { from { background-position: 100% 0; } to { background-position: -100% 0; } }
@media (prefers-reduced-motion: reduce) { [data-ed-skeleton] { animation: none; } }
`;

/**
 * What a frame is before any page's stylesheet: a window of its own size that scrolls without
 * scrollbars, which nothing of the editor's styles reaches. A page frame is a query container
 * of its size and contains what is fixed inside it; a node on the canvas (`fit`) is as big as
 * what it draws.
 *
 * A page frame's body is a grid of one cell, as tall as the frame at least and taller with its
 * content: the root fills the cell, so its height is definite and a percentage height under it
 * (an app shell's `h-full`) resolves, which a body and a root with only a minimum height never
 * gave. What the page opens in the body, after the root, takes rows of its own below, the root's
 * row staying the frame's height at least.
 *
 * A still frame (what a picture is taken of, and a frame of the page canvas while it is a
 * picture, ADR 0008) finishes its animations at once and cuts its transitions: an animation that
 * never ends would have the browser composite apart what overlaps it, at every change anywhere in
 * the editor. The shimmer of a node an agent is rewriting moves even so. It is cut to its box and
 * does not scroll, keeping where it was scrolled: a frame that scrolls is a layer of its own, which
 * the browser sorts again at every key typed anywhere in the editor.
 *
 * The reset is a layer of its own, before the look's: every later rule on the page's root (the
 * system components' layer, the design's tokens) wins over it as it would over the browser's
 * defaults. What ui-sdk's parts bring of their own is the first layer of all, so any style wins
 * over it.
 */
const BASE_CSS = `
@layer ui-sdk;
@layer ed-frame {
  :host { all: initial; }
}
:host {
  display: block;
  position: relative;
  overflow: auto;
  scrollbar-width: none;
  contain: strict;
  container: ${FRAME_CONTAINER} / size;
}
:host([data-ed-still]) {
  overflow: hidden;
}
:host([data-ed-fit]) {
  overflow: visible;
  contain: layout style;
  container: none;
}
[${BODY_ATTRIBUTE}] {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(100cqh, 1fr);
  min-height: 100%;
}
[${PAPER_ATTRIBUTE}] {
  background: var(--color-background);
  box-shadow: 0 0 0 100vmax var(--color-background);
}
:host([data-ed-fit]) [${BODY_ATTRIBUTE}] { display: block; min-height: 0; }
:host([data-ed-still]) *:not([data-ed-skeleton]), :host([data-ed-still]) *::before,
:host([data-ed-still]) *::after {
  transition: none !important;
  animation-duration: 0s !important;
  animation-delay: 0s !important;
}
${SKELETON_CSS}
`;

/** Custom properties of the editor's own the frames keep: the camera's zoom above each host. */
const KEPT_VARIABLE_RE = /^--(?:inv$|ed-)/;

/**
 * The editor's own custom properties, set back to nothing in every frame. They inherit through
 * the host, which `all: initial` does not stop: a page whose stylesheets do not define `--primary`
 * would draw with the editor's. In the frames' first layer, so whatever the page defines wins.
 */
const editorVariablesReset = (): string => {
  const names = new Set<string>();
  for (const el of [document.documentElement, document.body]) {
    for (const name of Array.from(getComputedStyle(el))) {
      if (name.startsWith("--") && !KEPT_VARIABLE_RE.test(name)) {
        names.add(name);
      }
    }
  }
  if (names.size === 0) {
    return "";
  }
  const reset = [...names].map((name) => `${name}: initial;`).join(" ");
  return `@layer ed-frame {\n  :host { ${reset} }\n}\n`;
};

const sheet = (key: keyof typeof sheets): CSSStyleSheet => {
  let found = sheets[key];
  if (!found) {
    found = new CSSStyleSheet();
    if (key === "base") {
      found.replaceSync(`${BASE_CSS}\n${editorVariablesReset()}`);
    }
    sheets[key] = found;
  }
  return found;
};

/**
 * The sheets a frame adopts, in the order they apply: the design's after the components', so it
 * wins, and the frame's own `extra` (a board's) last.
 */
export const frameSheets = (extra?: CSSStyleSheet): CSSStyleSheet[] => [
  sheet("base"),
  sheet("components"),
  sheet("design"),
  ...(extra ? [extra] : []),
];

/** The stylesheets of one frame's own (`frameSheet`). */
const ownSheets = new WeakSet<CSSStyleSheet>();

/**
 * What `read` gives with the frame's own stylesheet put aside, `root` the frame's shadow root: the
 * page as its design draws it, without what a Stage dims it with. The sheet is back before it
 * returns, so nothing is painted without it.
 */
export const readAsDesigned = <T>(root: ShadowRoot, read: () => T): T => {
  const adopted = root.adoptedStyleSheets;
  if (!adopted.some((s) => ownSheets.has(s))) {
    return read();
  }
  root.adoptedStyleSheets = adopted.filter((s) => !ownSheets.has(s));
  try {
    return read();
  } finally {
    root.adoptedStyleSheets = adopted;
  }
};

/** A stylesheet of one frame's (a board's). */
export const frameSheet = (css: string): CSSStyleSheet => {
  const own = new CSSStyleSheet();
  own.replaceSync(css);
  ownSheets.add(own);
  return own;
};

const write = (key: "components" | "design", css: string) =>
  sheet(key).replaceSync(css);

/** The components' own stylesheet, the same for every frame: written again only when it changed. */
export const setComponentsCss = (css: string) => {
  if (css !== componentsText) {
    componentsText = css;
    write("components", css);
  }
};

/** The design's stylesheet, shared by every frame: written again only when it changed. */
export const setDesignCss = (css: string) => {
  if (css !== designText) {
    designText = css;
    write("design", css);
  }
};
