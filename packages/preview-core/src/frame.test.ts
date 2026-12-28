// @vitest-environment happy-dom

import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import type { PageDefaults } from "@ultrapaint/contracts/pages";
import { themeSelector } from "@ultrapaint/contracts/themes";
import { designTokenCss } from "@ultrapaint/design-document/tokens";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameRuntime, FrameShown } from "./preview.ts";
import { NODE_ATTRIBUTE } from "./preview.ts";
import { BODY_ATTRIBUTE } from "./styles.ts";
import { scriptedPreview } from "./testing.ts";

/** snapdom lays nothing out in happy-dom: a picture is what it was asked to draw. */
const { pictured } = vi.hoisted(() => ({
  pictured: vi.fn((_node: HTMLElement, _options: { pixelRatio?: number }) =>
    Promise.resolve({
      canvas: {
        height: 2000,
        toDataURL: () => "data:image/png;base64,AA==",
        width: 2000,
      },
      undrawn: [],
    })
  ),
}));
vi.mock("./picture.ts", async (original) => ({
  ...(await original<typeof import("./picture.ts")>()),
  pictureOf: pictured,
}));

const { page, preview } = scriptedPreview();

const opened: FrameRuntime[] = [];
afterEach(() => {
  for (const runtime of opened.splice(0)) {
    runtime.unmount();
  }
  getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

/** A frame of the canvas, mounted and shown as `shown` (taking input), drawn in `theme`. */
const open = (
  name: string,
  theme: string,
  shown: Partial<FrameShown> = { interactive: true }
) => {
  const host = document.createElement("div");
  document.body.append(host);
  const navigateTo = vi.fn();
  const runtime = preview.mountFrame(host, {
    canvas: "canvas",
    events: { navigateTo },
    frame: name,
    shown,
  });
  opened.push(runtime);
  const body = host.shadowRoot?.querySelector(
    `[${BODY_ATTRIBUTE}]`
  ) as HTMLElement;
  /**
   * The editor draws the frame, a page's or a node's on the canvas (`fit`); `code` is what its
   * renderer does meanwhile.
   */
  const draw = (
    code: Parameters<typeof page>[0],
    mode: "fit" | "page" = "page"
  ) => {
    page(code);
    runtime.render({
      defaults: { theme },
      designSystem: null,
      mode,
      renderId: 1,
      root: null,
    });
  };
  return { body, draw, host, navigateTo, runtime };
};

describe("a still frame (ADR 0008)", () => {
  it("is marked while the editor shows it still, and not once it does not", () => {
    const { host, runtime } = open("still", "light", { still: true });
    expect(host.hasAttribute("data-ed-still")).toBe(true);
    runtime.show({ still: false });
    expect(host.hasAttribute("data-ed-still")).toBe(false);
    runtime.show({ still: true });
    expect(host.hasAttribute("data-ed-still")).toBe(true);
  });

  it("stays still when mounted for a picture, however the editor shows it", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const runtime = preview.mountFrame(host, {
      canvas: "canvas",
      events: {},
      frame: "picture",
      shown: { still: false },
      still: true,
    });
    opened.push(runtime);
    runtime.show({ interactive: true, still: false });
    expect(host.hasAttribute("data-ed-still")).toBe(true);
  });

  it("does not scroll while it is a picture, and scrolls again once it is not still", () => {
    const { host, runtime } = open("still", "light", { still: true });
    expect(getComputedStyle(host).overflow).toBe("hidden");
    runtime.show({ interactive: true, still: false });
    expect(getComputedStyle(host).overflow).toBe("auto");
  });

  it("shows all it draws as a node on the canvas, even while still", () => {
    const { draw, host } = open("node", "light", { still: true });
    draw(() => undefined, "fit");
    expect(getComputedStyle(host).overflow).toBe("visible");
  });
});

const key = (target: EventTarget) =>
  target.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, composed: true, key: "/" })
  );

describe("a frame's body", () => {
  // happy-dom lays nothing out: a grid's one cell is what makes the root's height definite, so a
  // percentage height under it resolves, while the body still grows with its content.
  it("gives its root the frame's height at least, a height a percentage under it resolves against", () => {
    const { body, draw } = open("a", "light");
    draw(() => undefined);
    const style = getComputedStyle(body);
    expect(style.display).toBe("grid");
    expect(style.minHeight).toBe("100%");
    // Its root's row is the frame's height at least, whatever the page opens after it.
    expect(style.gridTemplateRows).toBe("minmax(100cqh, 1fr)");
  });

  it("is its content's size in a frame drawn at its content's size", () => {
    const { body, draw } = open("a", "light");
    draw(() => undefined, "fit");
    const style = getComputedStyle(body);
    expect(style.display).toBe("block");
    expect(style.minHeight).toBe("0");
  });
});

describe("a frame's host", () => {
  it("is marked drawn once its page has drawn", () => {
    const { draw, host } = open("a", "light");
    expect(host.hasAttribute("data-ed-drawn")).toBe(false);
    draw(() => undefined);
    expect(host.getAttribute("data-ed-drawn")).toBe("");
  });

  it("is shown as the editor asks: marked, its class, style and title, away", () => {
    const { host, runtime } = open("a", "light", {
      className: "block h-full",
      style: "position: absolute; left: 4px",
      title: "Home",
    });
    expect(host.getAttribute("data-ed-frame-host")).toBe("a");
    expect([...host.classList]).toEqual(["block", "h-full"]);
    expect(host.style.left).toBe("4px");
    expect(host.title).toBe("Home");
    runtime.show({ away: true, className: "block", style: "left: 8px" });
    expect([...host.classList]).toEqual(["block"]);
    expect(host.style.left).toBe("8px");
    expect(host.style.position).toBe("");
    expect(host.style.contentVisibility).toBe("hidden");
    runtime.show({ away: false });
    expect(host.style.contentVisibility).toBe("");
    expect(host.title).toBe("Home");
  });

  it("takes input only while asked: the pointer and focus go past a picture", () => {
    const { body, host, runtime } = open("a", "light", {});
    expect(host.style.pointerEvents).toBe("none");
    expect(body.hasAttribute("inert")).toBe(true);
    runtime.show({ interactive: true });
    expect(host.style.pointerEvents).toBe("auto");
    expect(body.hasAttribute("inert")).toBe(false);
    runtime.show({ interactive: false });
    expect(host.style.pointerEvents).toBe("none");
    expect(body.hasAttribute("inert")).toBe(true);
  });

  it("lets the browser find its text while asked, and still takes no input", () => {
    const { body, host, runtime } = open("a", "light", {});
    const words = document.createElement("p");
    words.textContent = "Found here";
    body.append(words);
    const pressed = vi.fn();
    words.addEventListener("click", pressed);
    runtime.show({ findable: true });
    expect(body.hasAttribute("inert")).toBe(false);
    expect(host.style.pointerEvents).toBe("none");
    words.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(pressed).not.toHaveBeenCalled();
    // What the browser found is highlighted there: not left on the picture.
    getSelection()?.selectAllChildren(words);
    runtime.show({ findable: false });
    expect(body.hasAttribute("inert")).toBe(true);
    expect(getSelection()?.rangeCount).toBe(0);
  });

  it("is where an event from the frame comes from, and nothing else is", () => {
    const { body } = open("a", "light");
    const outside = document.createElement("button");
    document.body.append(outside);
    const fromFrame: boolean[] = [];
    const hear = (e: Event) => fromFrame.push(preview.fromFrame(e));
    document.addEventListener("keydown", hear);
    try {
      key(body);
      key(outside);
      // A host the core does not draw, marked as one, is not a frame.
      const stray = document.createElement("div");
      stray.setAttribute("data-ed-frame-host", "stray");
      document.body.append(stray);
      key(stray);
    } finally {
      document.removeEventListener("keydown", hear);
    }
    expect(fromFrame).toEqual([true, false, false]);
  });
});

/** A frame shown as `shown`, holding one text, node `t`: "IT Admin". */
const framedText = (shown: Partial<FrameShown> = {}) => {
  const host = document.createElement("div");
  document.body.append(host);
  const textCommit = vi.fn();
  const runtime = preview.mountFrame(host, {
    canvas: "canvas",
    events: { textCommit },
    frame: "a",
    shown,
  });
  opened.push(runtime);
  const title = document.createElement("h1");
  title.setAttribute(NODE_ATTRIBUTE, "t");
  title.textContent = "IT Admin";
  host.shadowRoot?.querySelector(`[${BODY_ATTRIBUTE}]`)?.append(title);
  return { host, runtime, textCommit, title };
};

/** The browser's selection on `el`'s words, as a drag over them leaves it. */
const selectWords = (el: Node) =>
  highlight((range) => range.selectNodeContents(el));

/** The browser's highlight, set to the range `pick` makes. */
const highlight = (pick: (range: Range) => void) => {
  const range = document.createRange();
  pick(range);
  getSelection()?.removeAllRanges();
  getSelection()?.addRange(range);
};

describe("a text edited in place", () => {
  it("takes the pointer and no focus ring until the edit ends, and says what is edited", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const textEditing = vi.fn();
    const runtime = preview.mountFrame(host, {
      canvas: "canvas",
      events: { textEditing },
      frame: "a",
      shown: {},
    });
    opened.push(runtime);
    const title = document.createElement("h1");
    title.setAttribute(NODE_ATTRIBUTE, "t");
    title.style.outline = "1px solid red";
    title.textContent = "Awaiting your decision";
    host.shadowRoot?.querySelector(`[${BODY_ATTRIBUTE}]`)?.append(title);
    expect(host.style.pointerEvents).toBe("none");
    const own = title.style.outline;

    runtime.editText("t");
    expect(textEditing).toHaveBeenLastCalledWith("t");
    expect(host.style.pointerEvents).toBe("auto");
    expect(title.style.outlineStyle).toBe("none");

    title.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(textEditing).toHaveBeenLastCalledWith(null);
    expect(host.style.pointerEvents).toBe("none");
    expect(title.style.outline).toBe(own);
  });

  it("has its words selected while edited", () => {
    const { runtime } = framedText();
    runtime.editText("t");
    expect(getSelection()?.toString()).toBe("IT Admin");
  });

  it("opens with the words typed before it did in place of its own, kept as one edit with what follows", () => {
    const { runtime, textCommit, title } = framedText();
    runtime.editText("t", "Good ");
    expect(title.textContent).toBe("Good ");
    title.textContent += "morning";
    title.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(textCommit.mock.calls).toEqual([["t", "Good morning"]]);
  });

  it("is given the caret after the words it opened with", () => {
    const { runtime, title } = framedText();
    runtime.editText("t", "Good");
    const caret = getSelection()?.getRangeAt(0);
    expect(caret?.collapsed).toBe(true);
    expect(caret?.endContainer).toBe(title);
    expect(caret?.endOffset).toBe(1);
  });

  it("leaves no highlight once committed", () => {
    const { runtime, title } = framedText();
    runtime.editText("t");
    title.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(getSelection()?.rangeCount).toBe(0);
  });

  it("leaves no highlight once cancelled", () => {
    const { runtime, title } = framedText();
    runtime.editText("t");
    title.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(getSelection()?.rangeCount).toBe(0);
  });

  it("leaves no highlight when the frame stops taking input", () => {
    const { runtime } = framedText();
    runtime.editText("t");
    runtime.show({ interactive: false });
    expect(getSelection()?.rangeCount).toBe(0);
  });

  it("is ended by the editor keeping what was typed, and leaves no highlight", () => {
    const { runtime, textCommit, title } = framedText();
    runtime.editText("t");
    title.textContent = "IT Support";
    runtime.endTextEdit();
    expect(textCommit).toHaveBeenCalledWith("t", "IT Support");
    expect(title.hasAttribute("contenteditable")).toBe(false);
    expect(getSelection()?.rangeCount).toBe(0);
  });

  it("leaves no highlight the browser reports at the host's place, as it does one made with the mouse", () => {
    const { host, runtime } = framedText();
    runtime.editText("t");
    highlight((range) => range.selectNode(host));
    runtime.endTextEdit();
    expect(getSelection()?.rangeCount).toBe(0);
  });

  it("leaves the browser's selection outside its frame alone as it ends: the field the person went to", () => {
    const { runtime } = framedText();
    runtime.editText("t");
    const field = document.createElement("p");
    field.textContent = "A panel's words";
    document.body.append(field);
    selectWords(field);
    runtime.endTextEdit();
    expect(getSelection()?.toString()).toBe("A panel's words");
  });
});

/** The words from `start` to `end` of `el` selected, as a drag over them leaves them. */
const selectOffsets = (el: Node, start: number, end = start) => {
  const at = (offset: number): [Node, number] => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let seen = 0;
    let last: Node = el;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const length = n.textContent?.length ?? 0;
      if (offset <= seen + length) {
        return [n, offset - seen];
      }
      seen += length;
      last = n;
    }
    return [last, last.textContent?.length ?? 0];
  };
  highlight((range) => {
    range.setStart(...at(start));
    range.setEnd(...at(end));
  });
};

/** Typing in place: the DOM as the browser leaves it, the caret after what was typed, then `input`. */
const typed = (el: HTMLElement, change: () => void, caret: number) => {
  change();
  selectOffsets(el, caret);
  el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
};

const shortcut = (el: HTMLElement, letter: string) =>
  el.dispatchEvent(
    new KeyboardEvent("keydown", {
      bubbles: true,
      composed: true,
      key: letter,
      metaKey: true,
    })
  );

const enter = (el: HTMLElement) =>
  el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));

describe("a text's runs, edited in place (ADR 0009)", () => {
  const RUNS = [
    { text: "By signing up you accept the " },
    { link: "terms.page.json", text: "terms of use" },
  ];
  /** A frame holding a text whose last words link, drawn as the renderer draws runs. */
  const framedRuns = () => {
    const host = document.createElement("div");
    document.body.append(host);
    const textCommit = vi.fn();
    const linkWords = vi.fn();
    const textEditing = vi.fn();
    const runtime = preview.mountFrame(host, {
      canvas: "canvas",
      events: { linkWords, textCommit, textEditing },
      frame: "a",
      shown: {},
    });
    opened.push(runtime);
    const body = host.shadowRoot?.querySelector(
      `[${BODY_ATTRIBUTE}]`
    ) as HTMLElement;
    const words = document.createElement("p");
    page(() => {
      words.setAttribute(NODE_ATTRIBUTE, "legal");
      const link = document.createElement("a");
      link.textContent = "terms of use";
      words.replaceChildren("By signing up you accept the ", link);
      body.replaceChildren(words);
    });
    runtime.render({
      designSystem: null,
      mode: "page",
      renderId: 1,
      root: {
        children: [
          {
            id: "legal",
            role: "paragraph",
            runs: RUNS,
            text: "By signing up you accept the terms of use",
            type: "text",
          },
        ],
        id: "root",
        type: "page",
      },
    });
    return { linkWords, runtime, textCommit, textEditing, words };
  };

  it("keeps a link on its words when they are edited inside", () => {
    const { runtime, textCommit, words } = framedRuns();
    runtime.editText("legal");
    const link = words.querySelector("a") as HTMLElement;
    typed(
      words,
      () => {
        link.textContent = "terms of service";
      },
      45
    );
    enter(words);
    expect(textCommit).toHaveBeenCalledWith(
      "legal",
      "By signing up you accept the terms of service",
      [
        { text: "By signing up you accept the " },
        { link: "terms.page.json", text: "terms of service" },
      ]
    );
  });

  it("takes a run off once its words are all deleted, and is a plain text again", () => {
    const { runtime, textCommit, words } = framedRuns();
    runtime.editText("legal");
    typed(
      words,
      () => {
        words.replaceChildren("By signing up you accept");
      },
      24
    );
    enter(words);
    expect(textCommit).toHaveBeenCalledWith(
      "legal",
      "By signing up you accept",
      null
    );
  });

  it("underlines the words selected on ⌘U, shown as it is typed", () => {
    const { runtime, textCommit, words } = framedRuns();
    runtime.editText("legal");
    selectOffsets(words, 3, 13);
    shortcut(words, "u");
    const underlined = [...words.querySelectorAll("*")].filter(
      (el) => (el as HTMLElement).style.textDecorationLine === "underline"
    );
    expect(underlined.map((el) => el.textContent)).toEqual(["signing up"]);
    enter(words);
    expect(textCommit).toHaveBeenCalledWith(
      "legal",
      "By signing up you accept the terms of use",
      [
        { text: "By " },
        { text: "signing up", underline: true },
        { text: " you accept the " },
        { link: "terms.page.json", text: "terms of use" },
      ]
    );
  });

  it("asks the editor for a link on the words selected on ⌘K, keeping what was typed", () => {
    const { linkWords, runtime, textCommit, textEditing, words } = framedRuns();
    runtime.editText("legal");
    typed(
      words,
      () => {
        (words.firstChild as Text).data = "By signing up, you accept the ";
      },
      14
    );
    selectOffsets(words, 3, 13);
    shortcut(words, "k");
    expect(textCommit).toHaveBeenCalledWith(
      "legal",
      "By signing up, you accept the terms of use",
      [
        { text: "By signing up, you accept the " },
        { link: "terms.page.json", text: "terms of use" },
      ]
    );
    expect(linkWords).toHaveBeenCalledWith(
      "legal",
      expect.objectContaining({ end: 13, start: 3 })
    );
    expect(textEditing).toHaveBeenLastCalledWith(null);
  });

  it("underlines a plain text's words on ⌘U, which then has runs", () => {
    const { runtime, textCommit, title } = framedText();
    runtime.editText("t");
    selectOffsets(title, 3, 8);
    shortcut(title, "u");
    enter(title);
    expect(textCommit).toHaveBeenCalledWith("t", "IT Admin", [
      { text: "IT " },
      { text: "Admin", underline: true },
    ]);
  });
});

describe("a frame's page selected in as it runs", () => {
  it("leaves no highlight once the frame is a picture again", () => {
    const { runtime, title } = framedText({ interactive: true });
    selectWords(title);
    runtime.show({ interactive: true, title: "Home" });
    expect(getSelection()?.toString()).toBe("IT Admin");
    runtime.show({ interactive: false });
    expect(getSelection()?.rangeCount).toBe(0);
  });
});

describe("a text cut to its lines, edited in place", () => {
  const cutText = (style: string) => {
    const host = document.createElement("div");
    document.body.append(host);
    const runtime = preview.mountFrame(host, {
      canvas: "canvas",
      events: {},
      frame: "a",
      shown: {},
    });
    opened.push(runtime);
    const name = document.createElement("p");
    name.setAttribute(NODE_ATTRIBUTE, "t");
    name.style.cssText = style;
    name.textContent = "A long name cut to one line";
    host.shadowRoot?.querySelector(`[${BODY_ATTRIBUTE}]`)?.append(name);
    return { name, runtime };
  };
  const ONE_LINE =
    "margin: 0px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;";

  it("shows every word while edited, and is cut again once the edit is cancelled", () => {
    const { name, runtime } = cutText(ONE_LINE);
    runtime.editText("t");
    expect(name.style.whiteSpace).toBe("pre-wrap");
    expect(name.style.overflow).toBe("visible");
    expect(name.style.textOverflow).toBe("clip");
    name.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(name.style.cssText).toBe(ONE_LINE);
  });

  it("is cut again once the edit is committed", () => {
    const { name, runtime } = cutText(ONE_LINE);
    runtime.editText("t");
    name.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(name.style.cssText).toBe(ONE_LINE);
  });
  // A clamp (`-webkit-line-clamp`) is lifted the same way; happy-dom keeps no `-webkit-` style.
});

describe("a frame's theme", () => {
  it("is on its body as the theme's selector reads it: one word, as a class and as data-theme", () => {
    const { body, draw } = open("a", "dark");
    draw(() => undefined);
    expect(body.getAttribute("data-theme")).toBe("dark");
    expect([...body.classList]).toEqual(["dark"]);
    expect(body.matches(themeSelector("dark"))).toBe(true);
  });

  it("is each frame's own: a page's view in a theme beside the page in another (ADR 0011)", () => {
    const own = open("home", "light");
    const view = open("home#dark", "dark");
    own.draw(() => undefined);
    view.draw(() => undefined);
    expect([
      own.body.getAttribute("data-theme"),
      view.body.getAttribute("data-theme"),
    ]).toEqual(["light", "dark"]);
  });

  it("is the new one alone once the frame is drawn in another", () => {
    const view = open("home#dark", "dark");
    view.draw(() => undefined);
    view.runtime.render({
      defaults: { theme: "light" },
      designSystem: null,
      mode: "page",
      renderId: 2,
      root: null,
    });
    expect([...view.body.classList]).toEqual(["light"]);
  });

  it("is its own when its name is two words, and not the theme one of them names", () => {
    const { body, draw } = open("a", "dark mode");
    draw(() => undefined);
    expect(body.matches(themeSelector("dark mode"))).toBe(true);
    expect(body.matches(themeSelector("dark"))).toBe(false);
    expect(body.matches(themeSelector("mode"))).toBe(false);
  });

  /** The body of a frame drawn with no theme named, or `named`, in a design system of `themes`. */
  const drawnWith = (
    designSystem: DesignSystem | null,
    named?: string
  ): HTMLElement => {
    const { body, runtime } = open("a", "sepia");
    runtime.render({
      ...(named !== undefined && { defaults: { theme: named } }),
      designSystem,
      mode: "page",
      renderId: 1,
      root: null,
    });
    return body;
  };
  const inThemes = (...themes: string[]): DesignSystem => ({
    ...emptyDesignSystem(),
    themes,
  });

  it.each([
    { default: "dark", designSystem: inThemes("dark", "light") },
    { default: "light", designSystem: inThemes("light", "dark") },
    { default: "day", designSystem: inThemes("day", "night") },
    { default: "light", designSystem: emptyDesignSystem() },
  ])(
    "is the design system's default, $default, where none is named (ADR 0011)",
    ({ default: first, designSystem }) => {
      const body = drawnWith(designSystem);
      expect(body.getAttribute("data-theme")).toBe(first);
      expect([...body.classList]).toEqual([first]);
    }
  );

  it.each([
    { themes: ["dark", "light"] },
    { themes: ["light", "dark"] },
    { themes: [] },
  ])(
    "is the one named, whatever the design system's themes are: $themes",
    ({ themes }) => {
      const body = drawnWith(inThemes(...themes), "dark");
      expect(body.getAttribute("data-theme")).toBe("dark");
      expect([...body.classList]).toEqual(["dark"]);
    }
  );

  it("is the preview's own, as an attribute alone, with no design system", () => {
    const body = drawnWith(null);
    expect(body.getAttribute("data-theme")).toBe("light");
    expect([...body.classList]).toEqual([]);
  });
});

describe("a frame unmounted", () => {
  /** The callbacks waiting for the next frame, which `nextFrame` runs. */
  const waiting: (() => void)[] = [];
  const nextFrame = () => {
    for (const callback of waiting.splice(0)) {
      callback();
    }
  };
  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) =>
      waiting.push(callback)
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    waiting.length = 0;
  });

  it("gives its host back with nothing of the frame's on it", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const runtime = preview.mountFrame(host, {
      canvas: "canvas",
      events: {},
      frame: "a",
      shown: { className: "block", style: "left: 4px", title: "Home" },
      still: true,
    });
    page(() => undefined);
    runtime.render({
      defaults: { theme: "dark" },
      designSystem: null,
      mode: "fit",
      renderId: 1,
      root: null,
    });
    expect(host.getAttributeNames()).toEqual(
      expect.arrayContaining(["data-ed-drawn", "data-ed-fit", "data-ed-still"])
    );
    runtime.unmount();
    expect(host.getAttributeNames()).toEqual([]);
    expect(host.shadowRoot?.childNodes).toHaveLength(0);
    expect(host.shadowRoot?.adoptedStyleSheets).toEqual([]);
  });

  it("leaves what is pressed in its host alone", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const events = { navigateTo: vi.fn(), pressed: vi.fn() };
    const runtime = preview.mountFrame(host, {
      canvas: "canvas",
      events,
      frame: "a",
      shown: { interactive: true },
    });
    const press = (href = "/pricing") => {
      const link = document.createElement("a");
      link.href = href;
      host.shadowRoot?.append(link);
      const click = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        composed: true,
      });
      link.dispatchEvent(click);
      return click;
    };
    expect(press().defaultPrevented).toBe(true);
    expect(events.navigateTo).toHaveBeenCalledTimes(1);
    expect(events.pressed).toHaveBeenCalledTimes(1);
    // A place in the page it is on leads to no other.
    expect(press("#plans").defaultPrevented).toBe(true);
    expect(events.navigateTo).toHaveBeenCalledTimes(1);
    events.pressed.mockClear();
    runtime.unmount();
    expect(press().defaultPrevented).toBe(false);
    expect(events.navigateTo).toHaveBeenCalledTimes(1);
    expect(events.pressed).not.toHaveBeenCalled();
  });

  it("says nothing more: a measure waiting for the next frame is dropped", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const events = { rects: vi.fn(), size: vi.fn() };
    const runtime = preview.mountFrame(host, {
      canvas: "canvas",
      events,
      frame: "a",
    });
    page(() => undefined);
    runtime.render({
      designSystem: null,
      mode: "fit",
      renderId: 1,
      root: null,
    });
    runtime.watchRects(["n"]);
    runtime.unmount();
    nextFrame();
    expect(events.rects).not.toHaveBeenCalled();
    expect(events.size).not.toHaveBeenCalled();
  });
});

describe("a frame's watched nodes", () => {
  const waiting: (() => void)[] = [];
  const nextFrame = () => {
    for (const callback of waiting.splice(0)) {
      callback();
    }
  };
  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) =>
      waiting.push(callback)
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    waiting.length = 0;
  });

  it("are measured again as a box inside the page scrolls, which the host never hears", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const rects = vi.fn();
    const runtime = preview.mountFrame(host, {
      canvas: "canvas",
      events: { rects },
      frame: "a",
    });
    opened.push(runtime);
    const list = document.createElement("div");
    const item = document.createElement("p");
    item.setAttribute(NODE_ATTRIBUTE, "n");
    item.textContent = "Row";
    let top = 40;
    item.getBoundingClientRect = () => new DOMRect(0, top, 100, 20);
    list.append(item);
    host.shadowRoot?.querySelector(`[${BODY_ATTRIBUTE}]`)?.append(list);
    runtime.watchRects(["n"]);
    nextFrame();
    expect(rects).toHaveBeenCalledTimes(1);

    top = 10;
    list.dispatchEvent(new Event("scroll"));
    nextFrame();
    expect(rects).toHaveBeenCalledTimes(2);
    expect(rects.mock.lastCall?.[0].n.y).toBeLessThan(
      rects.mock.calls[0]?.[0].n.y
    );
  });
});

describe("a frame's error", () => {
  it("is the page's when its renderer reports it", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const error = vi.fn();
    const runtime = preview.mountFrame(host, {
      canvas: "canvas",
      events: { error },
      frame: "a",
    });
    opened.push(runtime);
    page((setup) => setup.reportError({ message: "drawn badly" }));
    runtime.render({
      designSystem: null,
      mode: "page",
      renderId: 1,
      root: null,
    });
    expect(error).toHaveBeenLastCalledWith({
      message: "drawn badly",
    });
    page(() => undefined);
  });
});

describe("the design's look (ADR 0001)", () => {
  const sheetText = (sheet: CSSStyleSheet | undefined) =>
    Array.from(sheet?.cssRules ?? [])
      .map((rule) => rule.cssText)
      .join("\n");
  const card = {
    base: {},
    name: "Card",
    origin: "system",
    states: {},
    variants: {},
    version: 1,
  } as const;

  it("is written once for every frame, which draw again with its components", () => {
    const a = open("a", "light");
    const b = open("b", "light");
    const drawn: string[] = [];
    a.draw((_setup, drawing) =>
      drawn.push(`a:${drawing.components.map((c) => c.name).join(",")}`)
    );
    b.runtime.render({
      designSystem: null,
      mode: "page",
      renderId: 2,
      root: null,
    });
    drawn.length = 0;
    preview.setLook({ components: [card], css: ":root { --x: 1px; }" });
    expect(drawn).toEqual(["a:Card", "a:Card"]);
    const [sheetA, sheetB] = [a, b].map((f) =>
      f.host.shadowRoot?.adoptedStyleSheets.at(-1)
    );
    expect(sheetA).toBe(sheetB);
    expect(sheetText(sheetA)).toContain("--x: 1px");
  });

  it("has every frame write its page's defaults from one reading of the design system", () => {
    let reads = 0;
    const designSystem: DesignSystem = Object.defineProperty(
      emptyDesignSystem(),
      "radius",
      {
        get: () => {
          reads += 1;
          return [];
        },
      }
    );
    const frames = [open("a", "light"), open("b", "light")];
    for (const [i, frame] of frames.entries()) {
      frame.runtime.render({
        defaults: { fill: "$color-page", theme: "light" },
        designSystem,
        mode: "page",
        renderId: i + 1,
        root: null,
      });
    }
    // A look that changes draws every frame again.
    preview.setLook({ components: [], css: "" });
    expect(frames.map((f) => f.body.style.background)).toEqual([
      "var(--color-page)",
      "var(--color-page)",
    ]);
    expect(reads).toBe(1);
  });
});

/** A PNG, as a picture's data URL is. */
const PNG_URL = /^data:image\/png/;

describe("a frame's picture", () => {
  /** The part of the whole picture each crop was cut from: x, y, width, height. */
  const cuts: number[][] = [];
  beforeEach(() => {
    pictured.mockClear();
    cuts.length = 0;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: (_source: unknown, ...rest: number[]) => {
        cuts.push(rest.slice(0, 4));
      },
    } as unknown as CanvasRenderingContext2D);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("draws a page at the scale asked, for a person's export, and at its own pixels when none is (ADR 0008)", async () => {
    const { draw, runtime } = open("a", "light");
    draw(() => undefined);
    await runtime.screenshot(undefined, 2);
    await runtime.screenshot();
    expect(
      pictured.mock.calls.map(([, options]) => options.pixelRatio)
    ).toEqual([2, 1]);
  });

  /** Elements of the drawn page, each of a node and at the box a browser would give it. */
  const placed = (
    body: HTMLElement,
    boxes: Record<string, readonly [number, number, number, number]>
  ) => {
    for (const [id, [x, y, w, h]] of Object.entries(boxes)) {
      const el = document.createElement("div");
      el.setAttribute(NODE_ATTRIBUTE, id);
      el.getBoundingClientRect = () => new DOMRect(x, y, w, h);
      body.append(el);
    }
  };

  it("cuts several nodes out as one, the smallest box holding every one that draws (ADR 0010)", async () => {
    const { body, draw, runtime } = open("a", "light");
    draw(() => undefined);
    placed(body, {
      empty: [600, 600, 0, 0],
      price: [10, 20, 100, 40],
      title: [200, 5, 50, 10],
    });
    expect(
      await runtime.screenshot(["price", "title", "empty"], 2)
    ).toMatchObject({ dataUrl: expect.stringMatching(PNG_URL) });
    // From (10, 5) to (250, 60), at 2×.
    expect(cuts).toEqual([[20, 10, 480, 110]]);
  });

  it("cuts one node out by its id alone, as before several were taken", async () => {
    const { body, draw, runtime } = open("a", "light");
    draw(() => undefined);
    placed(body, { price: [10, 20, 100, 40], title: [200, 5, 50, 10] });
    await runtime.screenshot("price", 2);
    expect(cuts).toEqual([[20, 40, 200, 80]]);
  });

  it("reads where each layer is in a node's cut at its scale, when asked (ADR 0008)", async () => {
    const { body, draw, runtime } = open("a", "light");
    draw(() => undefined);
    placed(body, { price: [10, 20, 100, 40], title: [200, 5, 50, 10] });
    expect((await runtime.screenshot("price", 2))?.layers).toBeUndefined();
    body.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 1000);
    expect((await runtime.screenshot("price", 2, true))?.layers).toEqual({
      height: 80,
      layers: [
        {
          box: { height: 80, width: 200, x: 0, y: 0 },
          id: "price",
          size: { height: 40, width: 100 },
        },
      ],
      width: 200,
    });
  });

  it("draws a frame that is away from the screen as if it were on it, and puts it away again after", async () => {
    const { body, draw, host, runtime } = open("a", "light", { away: true });
    draw(() => undefined);
    placed(body, { title: [0, 0, 50, 10] });
    expect(host.style.contentVisibility).toBe("hidden");
    const during: string[] = [];
    pictured.mockImplementationOnce(() => {
      during.push(host.style.contentVisibility);
      return Promise.resolve({
        canvas: {
          height: 100,
          toDataURL: () => "data:image/png;base64,AA==",
          width: 100,
        },
        undrawn: [],
      });
    });
    expect(await runtime.screenshot("title", 2)).not.toBeNull();
    expect(during).toEqual([""]);
    expect(host.style.contentVisibility).toBe("hidden");
  });

  it("keeps a frame that is away laid out until the last of two pictures taken at once is done", async () => {
    const { body, draw, host, runtime } = open("a", "light", { away: true });
    draw(() => undefined);
    placed(body, { title: [0, 0, 50, 10] });
    let finishFirst: () => void = () => undefined;
    const whole = {
      canvas: {
        height: 100,
        toDataURL: () => "data:image/png;base64,AA==" as const,
        width: 100,
      },
      undrawn: [],
    };
    pictured.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirst = () => resolve(whole);
        })
    );
    const first = runtime.screenshot("title", 2);
    const second = runtime.screenshot("title", 2);
    await second;
    expect(host.style.contentVisibility).toBe("");
    finishFirst();
    await first;
    expect(host.style.contentVisibility).toBe("hidden");
  });
});

describe("a text that names no colour (ADR 0011)", () => {
  /** The colour the frame gives it: none where it is left as the frame's root has it. */
  const givenIn = (
    mode: "fit" | "page",
    defaults: PageDefaults,
    designSystem: DesignSystem | null = null,
    fill?: string,
    onPaper = false
  ) => {
    const { body, runtime } = open("text", "light");
    runtime.render({
      defaults,
      designSystem,
      mode,
      onPaper,
      renderId: 1,
      root: {
        children: [],
        id: "home",
        type: "page",
        ...(fill !== undefined && { fill }),
      },
    });
    return {
      color: body.style.color,
      foreground: body.style.getPropertyValue("--color-foreground"),
      muted: body.style.getPropertyValue("--color-muted"),
    };
  };
  const midnight = { ...emptyDesignSystem(), themes: ["midnight-dark"] };

  it("is in the text colour of its page's theme", () => {
    expect(givenIn("page", { theme: "dark" }).color).toBe(
      "var(--color-foreground)"
    );
  });

  it("is in the canvas's own colour, where it names one", () => {
    expect(givenIn("page", { color: "#334455", theme: "dark" }).color).toBe(
      "#334455"
    );
  });

  it("is light on the dark paper of a theme of any name that the design gives no colours, as the look's others are dark", () => {
    const { foreground, muted } = givenIn("page", {}, midnight);
    expect(foreground).toBe("#fafafa");
    expect(muted).toBe("#27272a");
  });

  it("is the design's own there, where it gives one", () => {
    const own: DesignSystem = {
      ...midnight,
      colors: [
        {
          name: "Colours",
          tokens: [{ name: "color-foreground", value: "#e8e2d0" }],
        },
      ],
    };
    const { color, foreground, muted } = givenIn("page", {}, own);
    expect(color).toBe("var(--color-foreground, #e8e2d0)");
    expect(foreground).toBe("");
    expect(muted).toBe("#27272a");
  });

  it("keeps the look's colours under a page with a fill in a dark theme of another name", () => {
    expect(givenIn("page", {}, midnight, "#223344")).toEqual({
      color: "var(--color-foreground)",
      foreground: "",
      muted: "",
    });
  });

  it("is in the light theme's in an element drawn as on its paper, in a design system that starts dark", () => {
    const darkFirst: DesignSystem = {
      ...emptyDesignSystem(),
      colors: [
        {
          name: "Colours",
          tokens: [
            {
              name: "color-foreground",
              value: "#f4f1ea",
              values: { light: "#1c2430" },
            },
          ],
        },
      ],
      themes: ["dark", "light"],
    };
    const seenIn = (theme: string) => {
      const { body, runtime } = open("text", theme);
      preview.setLook({ components: [], css: designTokenCss(darkFirst) });
      runtime.render({
        defaults: { theme },
        designSystem: darkFirst,
        mode: "fit",
        onPaper: true,
        renderId: 1,
        root: { children: [], id: "card", type: "column" },
      });
      return getComputedStyle(body).color;
    };
    expect([seenIn("light"), seenIn("dark")]).toEqual(["#1c2430", "#f4f1ea"]);
  });

  it("is in the canvas's own colour in an element drawn as on its theme's paper", () => {
    expect(
      givenIn(
        "fit",
        { color: "#334455", theme: "light" },
        null,
        undefined,
        true
      ).color
    ).toBe("#334455");
  });

  it("is left as it is in an element by itself, on no paper of the theme's", () => {
    expect(givenIn("fit", { theme: "dark" })).toEqual({
      color: "",
      foreground: "",
      muted: "",
    });
    expect(givenIn("fit", {}, midnight).foreground).toBe("");
  });

  it("is left so on a canvas whose own colour is the design's text colour", () => {
    expect(
      givenIn("fit", { color: "$color-foreground" }, midnight).foreground
    ).toBe("");
  });

  it("is the theme's in an element the editor lays on that theme's paper", () => {
    const { color, foreground } = givenIn("fit", {}, midnight, undefined, true);
    expect(color).toBe("var(--color-foreground)");
    expect(foreground).toBe("#fafafa");
  });
});

describe("the paper under a page (ADR 0011)", () => {
  /** What a frame in `theme` shows behind its page: nothing where it draws no paper. */
  const shownIn = (
    theme: string | undefined,
    {
      designSystem = null,
      fill,
      look = "",
      mode = "page",
      pageFill,
    }: {
      readonly designSystem?: DesignSystem | null;
      /** The canvas's own fill of every page. */
      readonly fill?: string;
      /** What the default look declares. */
      readonly look?: string;
      readonly mode?: "fit" | "page";
      readonly pageFill?: string;
    } = {}
  ) => {
    const { body, runtime } = open("paper", theme ?? "light");
    preview.setLook({
      components: [],
      css: `${look}${designTokenCss(designSystem)}`,
    });
    runtime.render({
      defaults: {
        ...(fill !== undefined && { fill }),
        ...(theme !== undefined && { theme }),
      },
      designSystem,
      mode,
      renderId: 1,
      root: {
        children: [],
        id: "home",
        type: "page",
        ...(pageFill !== undefined && { fill: pageFill }),
      },
    });
    return getComputedStyle(body).backgroundColor;
  };
  const system = (
    themes: readonly string[],
    colors: Readonly<Record<string, Readonly<Record<string, string>>>>,
    more: Partial<DesignSystem> = {}
  ): DesignSystem => ({
    ...emptyDesignSystem(),
    colors: [
      {
        name: "Colours",
        tokens: Object.entries(colors).map(([name, inTheme]) => {
          const [first = "", ...others] = themes;
          return {
            name,
            value: inTheme[first] ?? "",
            values: Object.fromEntries(
              others.flatMap((t) =>
                inTheme[t] === undefined ? [] : [[t, inTheme[t]]]
              )
            ),
          };
        }),
      },
    ],
    themes: [...themes],
    ...more,
  });

  afterEach(() => preview.setLook({ components: [], css: "" }));

  const BACKGROUNDS = { dark: "#101820", light: "#fdf6e3" };
  const own = system(["light", "dark"], { "color-background": BACKGROUNDS });

  it("is the design's background in the dark theme it is drawn in, where the page has no fill", () => {
    expect(shownIn("dark", { designSystem: own })).toBe("#101820");
  });

  it("is so in the design system's default, for a page that names no theme", () => {
    const darkFirst = system(["dark", "light"], {
      "color-background": BACKGROUNDS,
    });
    expect(shownIn(undefined, { designSystem: darkFirst })).toBe("#101820");
  });

  it("is a detailed system's own background, which the role stands for", () => {
    const detailed = system(
      ["light", "dark"],
      { "background-color-default": BACKGROUNDS },
      { tokenPreset: "detailed" }
    );
    expect(shownIn("dark", { designSystem: detailed })).toBe("#101820");
  });

  it.each([
    ["no design system", null, "dark"],
    [
      "a design system without a background",
      system(["light", "dark"], {}),
      "dark",
    ],
    [
      "one whose dark theme has another name",
      system(["light", "midnight-dark"], {}),
      "midnight-dark",
    ],
  ])("is the default look's dark one with %s", (_, designSystem, theme) => {
    // The look declares its dark colours for `dark` alone, the frame for any other name.
    const look = `${themeSelector("dark")} { --color-background: #09090b; }`;
    expect(shownIn(theme, { designSystem, look })).toBe("#09090b");
  });

  it("is not drawn in a light theme, whatever its background is", () => {
    expect(shownIn("light", { designSystem: own })).toBe("");
  });

  it("is not drawn under a page with a fill, its own or its canvas's", () => {
    const pageFill = "linear-gradient(#111, #222)";
    expect(shownIn("dark", { designSystem: own, pageFill })).toBe("");
    expect(shownIn("dark", { designSystem: own, fill: "#223344" })).toBe(
      "#223344"
    );
  });

  it("is not drawn under a node on the canvas by itself", () => {
    expect(shownIn("dark", { designSystem: own, mode: "fit" })).toBe("");
  });
});
