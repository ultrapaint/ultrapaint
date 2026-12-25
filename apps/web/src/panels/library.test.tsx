// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import {
  emptyDesignSystem,
  type FaceProblem,
  type FaceRule,
} from "@ultrapaint/contracts/design-system";
import { defaultSettings } from "@ultrapaint/contracts/settings";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBoard } from "../state/board.ts";
import { useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { usePreferences } from "../state/preferences.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { Library } from "./library.tsx";

const { drawSpecimen, insertNode } = vi.hoisted(() => ({
  drawSpecimen: vi.fn<(...drawn: unknown[]) => Promise<string | null>>(),
  insertNode: vi.fn(),
}));

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);
vi.mock("../canvas/specimens.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../canvas/specimens.ts")>()),
  drawSpecimen,
}));
vi.mock("../lib/node-actions.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/node-actions.ts")>()),
  insertNode,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const VIEW_KEY = "ultrapaint:library-view";
const initialProject = useProject.getState();
const initialComponents = useComponents.getState();
const initialBoard = useBoard.getState();
const initialDesignSystem = useDesignSystem.getState();

let mounted: Root;
let container: HTMLElement;
/** A click on a component inserts it, rather than opening its board (ADR 0016). */
const clickInserts = () =>
  usePreferences.getState().set("componentClick", "insert");

/** Resolves once every component listed has been drawn, or has failed to be. */
let allDrawn: Promise<void>;

/** Every component is drawn as nothing, as a specimen that does not render is. */
const drawNothing = () => {
  const count = useComponents.getState().catalogue.length;
  let drawn = 0;
  let done: () => void = () => undefined;
  allDrawn = new Promise((resolve) => {
    done = resolve;
  });
  drawSpecimen.mockImplementation(() => {
    drawn += 1;
    if (drawn === count) {
      done();
    }
    return Promise.resolve(null);
  });
};

/**
 * Waits for the stored thumbnails' read to land, which starts the draws, then for the draws, then
 * for what the last one sets off to be drawn.
 */
const settled = async () => {
  await act(() => Promise.resolve());
  await act(() => allDrawn);
  await act(() => Promise.resolve());
};

const tile = (name: string) =>
  container.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
const loading = () => container.querySelectorAll(".animate-pulse").length;
const noPicture = () => container.querySelectorAll("[data-no-picture]").length;

const choose = (view: "List" | "Grid") =>
  act(() =>
    container
      .querySelector<HTMLButtonElement>(`[aria-label="${view}"]`)
      ?.click()
  );

beforeEach(() => {
  fakeApi.reset();
  localStorage.setItem(VIEW_KEY, "grid");
  useProject.setState({
    info: { ...initialProject.info, configured: true, name: "shop" },
    settings: defaultSettings("/repo"),
  });
  // The catalogue read: the system components, and no app component.
  useComponents.setState({ status: "ready" });
  // Nothing lands: no canvas takes it.
  insertNode.mockReturnValue([]);
  drawNothing();
  container = document.createElement("div");
  // In the document, so that focus moves.
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  localStorage.removeItem(VIEW_KEY);
  useProject.setState(initialProject, true);
  useComponents.setState(initialComponents, true);
  useDesignSystem.setState(initialDesignSystem, true);
  useBoard.setState(initialBoard, true);
  usePreferences.getState().reset("componentClick");
  drawSpecimen.mockReset();
  insertNode.mockReset();
});

describe("the Library's grid", () => {
  it("shows a tile that cannot be drawn as having no picture, not as loading", async () => {
    // No stored thumbnails can be read: thumbnails.get has no answer, so every one is drawn here.
    act(() => mounted.render(<Library />));
    await settled();
    expect(loading()).toBe(0);
    expect(noPicture()).toBe(useComponents.getState().catalogue.length);
  });

  it("draws again what failed when the grid is opened again", async () => {
    act(() => mounted.render(<Library />));
    await settled();
    const first = drawSpecimen.mock.calls.length;
    await choose("List");
    drawNothing();
    await choose("Grid");
    await settled();
    expect(drawSpecimen.mock.calls.length).toBe(first * 2);
  });

  it("keeps the thumbnails drawn in a fallback face apart from those in the face (ADR 0013)", async () => {
    const keys: string[] = [];
    fakeApi.respond("thumbnails.get", ({ key }) => {
      keys.push(key);
      return {};
    });
    act(() => mounted.render(<Library />));
    await settled();
    const notHad = {
      face: "Brand",
      font: "font-brand",
      reason: "missing-file",
      source: "fonts/Brand.woff2",
    } as const;
    await act(async () => useDesignSystem.setState({ faces: [notHad] }));
    // One no source can give: it draws the same until the design system changes.
    const none = { face: "Lora", font: "font-serif", reason: "no-source" };
    await act(async () =>
      useDesignSystem.setState({ faces: [none as FaceProblem] })
    );
    expect(keys).toHaveLength(3);
    expect(keys[1]).not.toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
  });

  describe("with rules told for a face (ADR 0013)", () => {
    const weight = (id: string, had: boolean): FaceRule => ({
      face: "Brand",
      had,
      id,
      source: "src/fonts.css",
    });

    /** The key each set of thumbnails was asked for with, as `told` tells of rules in turn. */
    const keysAsked = async (...told: FaceRule[][]) => {
      const keys: string[] = [];
      fakeApi.respond("thumbnails.get", ({ key }) => {
        keys.push(key);
        return {};
      });
      act(() => mounted.render(<Library />));
      await settled();
      for (const faceRules of told) {
        act(() => useDesignSystem.setState({ faceRules }));
      }
      await settled();
      return keys;
    };

    it("keeps the thumbnails drawn before a weight's rule or its file apart from those after", async () => {
      const keys = await keysAsked(
        [weight("400", true)],
        [weight("400", true), weight("700", false)],
        [weight("400", true), weight("700", true)]
      );
      expect(new Set(keys)).toHaveLength(4);
    });

    it("asks for the same thumbnails with no rule, and with the same rules in another order", async () => {
      const both = [weight("400", true), weight("700", true)];
      expect(await keysAsked([], both, both.toReversed())).toHaveLength(2);
    });
  });

  describe("in the design's default theme (ADR 0011)", () => {
    const inThemes = (...themes: string[]) =>
      act(() =>
        useDesignSystem.setState({
          designSystem: { ...emptyDesignSystem(), themes },
        })
      );
    /** happy-dom loads no picture: each is loaded at once, as large as a small button's. */
    beforeEach(() => {
      vi.stubGlobal(
        "Image",
        class {
          naturalHeight = 80;
          naturalWidth = 160;
          onload: (() => void) | null = null;
          set src(_: string) {
            this.onload?.();
          }
        }
      );
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("lays the pictures on the paper of the theme they are drawn in, its default", async () => {
      drawSpecimen.mockResolvedValue("data:image/png;base64,AA==");
      inThemes("dark", "light");
      act(() => mounted.render(<Library />));
      const paper = () =>
        tile("Button")?.querySelector("[data-paper]")?.classList;
      await vi.waitFor(() => expect(paper()).toBeDefined());
      expect(paper()).toContain("bg-specimen-dark");
      inThemes("light", "dark");
      await vi.waitFor(() => expect(paper()).toContain("bg-specimen"));
      expect(paper()).not.toContain("bg-specimen-dark");
    });

    it("draws a text that has no colour in the design's own, as the component's board does", async () => {
      drawSpecimen.mockResolvedValue("data:image/png;base64,AA==");
      inThemes("dark", "light");
      act(() => mounted.render(<Library />));
      await vi.waitFor(() => expect(drawSpecimen).toHaveBeenCalled());
      expect(drawSpecimen.mock.lastCall?.[2]).toEqual({
        color: "$color-foreground",
      });
    });

    it("keeps the pictures drawn in light apart from those in another default", async () => {
      const keys: string[] = [];
      fakeApi.respond("thumbnails.get", ({ key }) => {
        keys.push(key);
        return {};
      });
      inThemes("light");
      act(() => mounted.render(<Library />));
      await settled();
      inThemes("dark");
      await settled();
      // With one theme the stylesheets are the same: what differs is the theme drawn.
      expect(keys).toHaveLength(2);
      expect(keys[1]).not.toBe(keys[0]);
    });
  });

  it("opens a component's board from a click on its tile, by default (ADR 0016)", async () => {
    act(() => mounted.render(<Library />));
    await settled();
    act(() => tile("Button")?.click());
    expect(insertNode).not.toHaveBeenCalled();
    expect(useBoard.getState().open).toEqual({
      item: "Button",
      view: "library",
    });
  });

  it("inserts a component from a click on its name, which is part of its tile", async () => {
    clickInserts();
    act(() => mounted.render(<Library />));
    await settled();
    const button = tile("Button");
    const name = [...(button?.querySelectorAll("span") ?? [])].find(
      (s) => s.textContent === "Button"
    );
    expect(name).toBeDefined();
    act(() => name?.click());
    expect(insertNode).toHaveBeenCalledOnce();
    expect(insertNode.mock.calls[0]?.[0]).toMatchObject({
      component: "Button",
    });
  });
});

describe("Components, one panel (ADR 0016)", () => {
  const lit = () =>
    [...container.querySelectorAll("[aria-current=page]")].map(
      (b) => b.getAttribute("aria-label") ?? b.textContent
    );

  const action = (label: string) =>
    container.querySelector<HTMLElement>(`[aria-label="${label}"]`);

  const onListPage = () => {
    localStorage.setItem(VIEW_KEY, "list");
    act(() => mounted.render(<Library />));
  };

  it("opens a component's board from a click on a page, by default (ADR 0016)", () => {
    onListPage();
    act(() => rowNamed("Button")?.click());
    expect(insertNode).not.toHaveBeenCalled();
    expect(useBoard.getState().open).toEqual({
      item: "Button",
      view: "library",
    });
  });

  it("lights the row of the component whose board is open", () => {
    onListPage();
    act(() => rowNamed("Button")?.click());
    expect(lit()).toEqual(["Button"]);
  });

  it("inserts a component from its hover action, by default (ADR 0016)", () => {
    onListPage();
    act(() => action("Insert Card")?.click());
    expect(insertNode).toHaveBeenCalledOnce();
    expect(useBoard.getState().open).toBeNull();
  });

  it("inserts a component from a click when the person chose so (ADR 0016)", () => {
    clickInserts();
    onListPage();
    act(() => rowNamed("Button")?.click());
    expect(insertNode).toHaveBeenCalledOnce();
    expect(useBoard.getState().open).toBeNull();
  });

  it("opens a component's board from its hover action when a click inserts it", () => {
    clickInserts();
    onListPage();
    expect(action("Insert Button")).toBeNull();
    act(() => action("Open Button")?.click());
    expect(useBoard.getState().open).toEqual({
      item: "Button",
      view: "library",
    });
  });

  describe("on a board view", () => {
    const onBoard = () => {
      clickInserts();
      useBoard.setState({ open: { item: "Button", view: "library" } });
      onListPage();
    };

    it("opens a component's board from its row, whatever the person chose", () => {
      onBoard();
      act(() => rowNamed("Badge")?.click());
      expect(insertNode).not.toHaveBeenCalled();
      expect(useBoard.getState().open).toEqual({
        item: "Badge",
        view: "library",
      });
    });

    it("gives a row no hover action: there is no page to insert into", () => {
      onBoard();
      expect(action("Open Badge")).toBeNull();
      expect(action("Insert Badge")).toBeNull();
    });

    it("opens the Overview from the top row", () => {
      onBoard();
      act(() =>
        [...container.querySelectorAll<HTMLElement>("button")]
          .find((b) => b.textContent === "Overview")
          ?.click()
      );
      expect(lit()).toEqual(["Overview"]);
    });
  });
});

const sectionTitles = () =>
  [...container.querySelectorAll("h3")].map((h) => h.textContent);
const rowNamed = (name: string) =>
  [...container.querySelectorAll<HTMLElement>("[data-row]")].find(
    (r) => r.textContent === name || r.getAttribute("aria-label") === name
  );
/** Types into the search, as React hears it. */
const search = (text: string) =>
  act(() => {
    const field = container.querySelector<HTMLInputElement>(
      'input[aria-label="Search components"]'
    );
    if (field) {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )?.set?.call(field, text);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
const press = (target: HTMLElement | undefined, key: string) =>
  act(() => {
    target?.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key })
    );
  });

describe("the Library's catalogue", () => {
  it("draws skeleton rows under both groups while the catalogue is read", () => {
    useComponents.setState({ status: "loading" });
    act(() => mounted.render(<Library />));
    expect(container.querySelectorAll("section[aria-busy]").length).toBe(2);
    expect(sectionTitles()).toEqual(["App components", "System components"]);
    expect(container.querySelectorAll("[data-row]").length).toBe(0);
  });

  it("says the catalogue didn’t load, and reads it again with Try again", async () => {
    useComponents.setState({ status: "loading" });
    localStorage.setItem(VIEW_KEY, "list");
    act(() => mounted.render(<Library />));
    // components.list has no answer: the read fails.
    await act(() => useComponents.getState().load());
    expect(container.querySelector("[role='alert']")?.textContent).toBe(
      "The components didn’t loadTry again"
    );
    expect(container.querySelectorAll("[data-row]").length).toBe(0);

    fakeApi.respond("components.list", () => ({ components: [] }));
    const retry = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "Try again"
    );
    await act(async () => {
      retry?.click();
      await fakeApi.requested("components.list", 2);
    });
    await act(() => Promise.resolve());
    expect(container.textContent).not.toContain("didn’t load");
    expect(rowNamed("Button")).toBeDefined();
  });
});

describe("the Library's Recent group", () => {
  it("is shown only once a component is placed, leads the list, and is kept for the project", async () => {
    clickInserts();
    localStorage.setItem(VIEW_KEY, "list");
    useProject.setState({
      info: { ...useProject.getState().info, repoPath: "/recent-shop" },
    });
    insertNode.mockReturnValue(Promise.resolve(["n1"]));
    act(() => mounted.render(<Library />));
    expect(sectionTitles()).not.toContain("Recent");

    await act(async () => {
      rowNamed("Card")?.click();
      await Promise.resolve();
    });
    expect(sectionTitles()[0]).toBe("Recent");
    expect(
      container.querySelector("section")?.querySelector("[data-row]")
        ?.textContent
    ).toBe("Card");
    expect(
      localStorage.getItem("ultrapaint:recent-components:/recent-shop")
    ).toBe(JSON.stringify(["Card"]));

    // A search leaves it out.
    search("card");
    expect(sectionTitles()).not.toContain("Recent");
    search("");
    expect(sectionTitles()[0]).toBe("Recent");

    // Another project has its own.
    act(() =>
      useProject.setState({
        info: { ...useProject.getState().info, repoPath: "/other-shop" },
      })
    );
    expect(sectionTitles()).not.toContain("Recent");
    localStorage.removeItem("ultrapaint:recent-components:/recent-shop");
  });

  it("is not recorded for an insert that did not land", async () => {
    clickInserts();
    localStorage.setItem(VIEW_KEY, "list");
    useProject.setState({
      info: { ...useProject.getState().info, repoPath: "/nowhere-shop" },
    });
    act(() => mounted.render(<Library />));
    await act(async () => {
      rowNamed("Card")?.click();
      await Promise.resolve();
    });
    expect(sectionTitles()).not.toContain("Recent");
  });
});

describe("the Library's keyboard", () => {
  it("is one Tab stop per group, the arrow keys moving among its rows", () => {
    localStorage.setItem(VIEW_KEY, "list");
    act(() => mounted.render(<Library />));
    const rows = [
      ...container.querySelectorAll<HTMLElement>(
        "section:last-child [data-row]"
      ),
    ];
    expect(rows.map((r) => r.tabIndex).filter((t) => t === 0)).toHaveLength(1);
    expect(rows[0]?.tabIndex).toBe(0);
    // The hover action is no Tab stop: the row's menu has Insert too.
    const actions = [
      ...container.querySelectorAll<HTMLElement>(
        'section:last-child button[aria-label^="Insert "]'
      ),
    ];
    expect(actions.length).toBe(rows.length);
    expect(actions.every((b) => b.tabIndex === -1)).toBe(true);

    act(() => rows[0]?.focus());
    press(rows[0], "ArrowDown");
    expect(document.activeElement).toBe(rows[1]);
    expect(rows[1]?.tabIndex).toBe(0);
    expect(rows[0]?.tabIndex).toBe(-1);
    press(rows[1], "ArrowUp");
    expect(document.activeElement).toBe(rows[0]);
    press(rows[0], "End");
    expect(document.activeElement).toBe(rows.at(-1));
  });

  it("moves across and down a grid's tiles", async () => {
    act(() => mounted.render(<Library />));
    await settled();
    const tiles = [
      ...container.querySelectorAll<HTMLElement>(
        "section:last-child [data-row]"
      ),
    ];
    act(() => tiles[0]?.focus());
    press(tiles[0], "ArrowRight");
    expect(document.activeElement).toBe(tiles[1]);
    press(tiles[1], "ArrowDown");
    expect(document.activeElement).toBe(tiles[3]);
  });
});
