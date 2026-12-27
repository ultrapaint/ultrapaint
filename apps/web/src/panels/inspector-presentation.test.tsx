// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { DesignNode, DocumentState } from "@ultrapaint/contracts/document";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBoard } from "../state/board.ts";
import { clearCanvasPicks, pickFrames } from "../state/canvas-picks.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { select, toggleSelected } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { PresentationInspector } from "./inspector-presentation.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";
const DRAFT = "draft.page.json";

const text = (id: string, link?: string): DesignNode =>
  ({ id, link, role: "paragraph", text: id, type: "text" }) as DesignNode;

const pageDoc = (doc: string, children: DesignNode[]): DocumentState => ({
  doc,
  hash: `${doc}@0`,
  root: { children, id: doc, type: "page" } as unknown as DesignNode,
});

const home = pageDoc(HOME, [text("title", DRAFT), text("lede")]);

const initialEditor = useEditor.getState();
const initialBoard = useBoard.getState();
const initialProject = useProject.getState();

let mounted: Root;
let container: HTMLElement;

beforeEach(() => {
  fakeApi.reset();
  useProject.setState({
    canvases: [{ home: "/", id: "main", name: "Main" }],
    info: { configured: true, storage: { mode: "managed" } },
    pages: [
      {
        canvas: "main",
        file: `designs/${HOME}`,
        id: HOME,
        name: "Home",
        path: HOME,
        route: "/",
      },
      {
        canvas: "main",
        file: `designs/${DRAFT}`,
        id: DRAFT,
        name: "Draft",
        path: DRAFT,
      },
    ],
  });
  useEditor.setState(initialEditor, true);
  useEditor.setState({
    canvas: "main",
    frames: {
      [DRAFT]: { height: 900, preset: "desktop", width: 1440, x: 1600, y: 0 },
      [HOME]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 0 },
    },
    workspace: "design",
  });
  useDocuments.setState({
    canvas: "main",
    docs: { [DRAFT]: pageDoc(DRAFT, []), [HOME]: home },
  });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  act(() => mounted.render(<PresentationInspector />));
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  useEditor.setState(initialEditor, true);
  useBoard.setState(initialBoard, true);
  useProject.setState(initialProject, true);
  useDocuments.setState({ canvas: null, docs: {} });
  clearCanvasPicks();
});

/** The value a row shows, by its label. */
const rowOf = (label: string) =>
  [...container.querySelectorAll("*")]
    .find((el) => el.children.length === 0 && el.textContent === label)
    ?.closest(".grid");

const goesTo = () =>
  container.querySelector<HTMLInputElement>('input[aria-label="Goes to"]')
    ?.value;

describe("the Presentation tab (ADR 0016)", () => {
  it("shows where an element goes when pressed, mixed for a mixed selection", () => {
    act(() => select({ frame: HOME, nodeId: "title" }));
    expect(goesTo()).toBe("Draft");
    expect(container.textContent).not.toContain("Route");
    act(() => toggleSelected({ frame: HOME, nodeId: "lede" }));
    expect(goesTo()).toBe("Mixed");
  });

  it("shows a page's route, a draft's with the hint to give it one, and asks for one page of several", () => {
    act(() => select({ frame: HOME, nodeId: HOME }));
    expect(rowOf("Route")?.textContent).toContain("/");
    expect(container.textContent).not.toContain("Goes to");
    act(() => select({ frame: DRAFT, nodeId: DRAFT }));
    expect(rowOf("Route")?.textContent).toContain("None: a draft");
    act(() => pickFrames([HOME, DRAFT]));
    expect(container.textContent).toContain(
      "Select one page to set its route."
    );
  });

  it("is headed as the Design tab is: the page's name to type over, and the ⋯ that opens its menu", () => {
    act(() => select({ frame: HOME, nodeId: HOME }));
    expect(
      container.querySelector<HTMLInputElement>('input[aria-label="Name"]')
        ?.value
    ).toBe("Home");
    expect(
      container.querySelector('button[aria-haspopup="menu"]')
    ).toBeTruthy();
  });

  it("says what it is for and what to select with nothing it follows selected", () => {
    expect(container.textContent).toContain(
      "Nothing here for the presentation"
    );
    act(() => select({ frame: "node:free", nodeId: "free" }));
    expect(container.textContent).toContain(
      "Nothing here for the presentation"
    );
  });

  it("says a text whose words link leads nowhere as a whole, rather than offer it a link (ADR 0009)", () => {
    const legal = {
      id: "legal",
      role: "paragraph",
      runs: [
        { text: "Accept the " },
        { link: "terms.page.json", text: "terms" },
      ],
      text: "Accept the terms",
      type: "text",
    } as DesignNode;
    useDocuments.setState({
      docs: {
        [HOME]: {
          ...home,
          root: { children: [legal], id: "home", type: "page" } as DesignNode,
        },
      },
    });
    act(() => select({ frame: HOME, nodeId: "legal" }));
    const row = rowOf("Goes to");
    expect(row?.textContent).toContain("Its words link");
    expect(row?.querySelector("button")).toBeNull();
  });
});

describe("a link's page change (ADR 0012)", () => {
  const pushing = {
    direction: "up",
    style: "push",
    transition: { duration: 300, type: "ease" },
  } as const;

  /** Home's title leads to `link`, changing the page as `pageChange` says. */
  const titleLeading = (link: string, pageChange?: unknown) => {
    useDocuments.setState({
      docs: {
        [DRAFT]: pageDoc(DRAFT, []),
        [HOME]: pageDoc(HOME, [
          { ...text("title", link), pageChange } as DesignNode,
        ]),
      },
    });
    act(() => select({ frame: HOME, nodeId: "title" }));
  };

  /** The page changes sent, in order. */
  const sent = () =>
    fakeApi.calls
      .filter((c) => c.method === "documents.apply")
      .flatMap(
        (c) =>
          (
            c.input as {
              edits: { ops: { set?: { pageChange?: unknown } }[] }[];
            }
          ).edits
      )
      .flatMap((e) => e.ops)
      .map((op) => op.set?.pageChange);

  const styleButton = (name: string) => {
    const found = [
      ...container.querySelectorAll<HTMLElement>(
        '[aria-label="Page change"] button'
      ),
    ].find((b) => b.textContent === name);
    if (!found) {
      throw new Error(`No ${name}`);
    }
    return found;
  };

  beforeEach(() => {
    fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
  });

  it("is a cut for a link to a page with none, and sets a fade picked", () => {
    titleLeading(DRAFT);
    expect(container.textContent).toContain("Page change");
    expect(styleButton("Cut").getAttribute("aria-checked")).toBe("true");
    // A cut has no timing.
    expect(container.textContent).not.toContain("Duration");

    act(() => styleButton("Fade").click());

    expect(sent()).toEqual([{ style: "fade" }]);
  });

  it("shows a push's direction and timing, and sets a cut as no page change", () => {
    titleLeading("/", pushing);
    expect(
      container
        .querySelector('[aria-label="Push direction"] [aria-checked="true"]')
        ?.getAttribute("aria-label") ?? ""
    ).toContain("Up");
    expect(container.textContent).toContain("Duration");

    act(() => styleButton("Cut").click());

    expect(sent()).toEqual([null]);
  });

  it("changes for several links only what is picked, each keeping the rest of its own", () => {
    const fading = {
      direction: "left",
      pairs: { photo: "big" },
      style: "push",
      transition: { curve: [0, 0, 1, 1], duration: 500, type: "ease" },
    } as const;
    useDocuments.setState({
      docs: {
        [DRAFT]: pageDoc(DRAFT, []),
        [HOME]: pageDoc(HOME, [
          { ...text("title", DRAFT), pageChange: pushing } as DesignNode,
          { ...text("lede", DRAFT), pageChange: fading } as DesignNode,
        ]),
      },
    });
    act(() => select({ frame: HOME, nodeId: "title" }));
    act(() => toggleSelected({ frame: HOME, nodeId: "lede" }));
    // Up and left: neither is shown as the two's direction.
    expect(
      container.querySelector(
        '[aria-label="Push direction"] [aria-checked="true"]'
      )
    ).toBeNull();

    const down = container.querySelector<HTMLElement>(
      '[aria-label="Push direction"] button[aria-label^="Down"]'
    );
    act(() => down?.click());
    act(() => styleButton("Fade").click());
    // The duration shown is the lede's, 500: one up, and each takes that duration alone.
    const duration = container.querySelector<HTMLInputElement>(
      'input[aria-label="Duration"]'
    );
    act(() => {
      duration?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "ArrowUp" })
      );
    });
    act(() => {
      duration?.dispatchEvent(
        new KeyboardEvent("keyup", { bubbles: true, key: "ArrowUp" })
      );
    });

    // Each pick is worked out from the links as they are stored, which the fake leaves alone.
    expect(sent()).toEqual([
      { ...fading, direction: "down" },
      { ...pushing, direction: "down" },
      { ...fading, style: "fade" },
      { ...pushing, style: "fade" },
      { ...fading, transition: { ...fading.transition, duration: 501 } },
      { ...pushing, transition: { duration: 501, type: "ease" } },
    ]);
  });

  it("is not offered for a link that leads to no page: back, or another site", () => {
    titleLeading("back");
    expect(container.textContent).not.toContain("Page change");
    titleLeading("https://example.com");
    expect(container.textContent).not.toContain("Page change");
  });

  it("is not offered for a text whose words link, even to a page", () => {
    const legal = {
      id: "legal",
      role: "paragraph",
      runs: [{ text: "Read the " }, { link: DRAFT, text: "draft" }],
      text: "Read the draft",
      type: "text",
    } as DesignNode;
    useDocuments.setState({
      docs: { [DRAFT]: pageDoc(DRAFT, []), [HOME]: pageDoc(HOME, [legal]) },
    });
    act(() => select({ frame: HOME, nodeId: "legal" }));
    expect(rowOf("Goes to")?.textContent).toContain("Its words link");
    expect(container.textContent).not.toContain("Page change");
  });
});

describe("a morph (ADR 0012)", () => {
  /** Home's title morphs into Draft; Home's photo is matched with Draft's by name and type. */
  const morphing = (pageChange: unknown = { style: "morph" }) => {
    useDocuments.setState({
      docs: {
        [DRAFT]: pageDoc(DRAFT, [
          { ...text("big"), name: "Photo" } as DesignNode,
          text("lede"),
        ]),
        [HOME]: pageDoc(HOME, [
          { ...text("title", DRAFT), pageChange } as DesignNode,
          { ...text("photo"), name: "Photo" } as DesignNode,
        ]),
      },
    });
  };

  /** The page changes sent, in order, with the node each was set on. */
  const sent = () =>
    fakeApi.calls
      .filter((c) => c.method === "documents.apply")
      .flatMap(
        (c) =>
          (
            c.input as {
              edits: {
                ops: { id?: string; set?: { pageChange?: unknown } }[];
              }[];
            }
          ).edits
      )
      .flatMap((e) => e.ops)
      .map((op) => [op.id, op.set?.pageChange]);

  const settle = () =>
    act(async () => {
      await Promise.resolve();
    });

  const shown = () =>
    container
      .querySelector(
        '[aria-label="What it morphs into on Draft"] [data-slot="select-value"]'
      )
      ?.textContent?.trim();

  const pick = async (label: string) => {
    act(() =>
      container
        .querySelector<HTMLElement>(
          '[aria-label="What it morphs into on Draft"]'
        )
        ?.click()
    );
    await settle();
    const option = [
      ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((o) => o.textContent === label);
    if (!option) {
      throw new Error(`No option ${label}`);
    }
    act(() => option.click());
    await settle();
  };

  beforeEach(() => {
    fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
  });

  it("is offered as a link's page change", () => {
    morphing({ style: "fade" });
    act(() => select({ frame: HOME, nodeId: "title" }));
    const morph = [
      ...container.querySelectorAll<HTMLElement>(
        '[aria-label="Page change"] button'
      ),
    ].find((b) => b.textContent === "Morph");
    act(() => morph?.click());
    expect(sent()).toEqual([["title", { style: "morph" }]]);
  });

  it("says what an element of the page morphs into, matched by the editor", () => {
    morphing();
    act(() => select({ frame: HOME, nodeId: "photo" }));
    expect(rowOf("Morphs into")).toBeTruthy();
    expect(shown()).toBe("Automatic: Photo");
  });

  it("pairs an element by hand, or with none, on the link that morphs", async () => {
    morphing();
    act(() => select({ frame: HOME, nodeId: "photo" }));
    await pick("lede");
    await pick("None");
    expect(sent()).toEqual([
      ["title", { pairs: { photo: "lede" }, style: "morph" }],
      ["title", { pairs: { photo: null }, style: "morph" }],
    ]);
  });

  it("shows a pair broken as None, and takes it out once Automatic is picked", async () => {
    morphing({ pairs: { photo: null, title: "big" }, style: "morph" });
    act(() => select({ frame: HOME, nodeId: "photo" }));
    expect(shown()).toBe("None");
    // Its match is the title's by hand now.
    await pick("Automatic: none");
    expect(sent()).toEqual([
      ["title", { pairs: { title: "big" }, style: "morph" }],
    ]);
  });

  it("is not shown on a page no link of which morphs", () => {
    morphing({ style: "fade" });
    act(() => select({ frame: HOME, nodeId: "photo" }));
    expect(container.textContent).not.toContain("Morphs into");
  });
});
