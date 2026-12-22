// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { ComponentMeta } from "@ultrapaint/contracts/catalogue";
import type {
  DesignNode,
  DocumentState,
  InstanceFrom,
} from "@ultrapaint/contracts/document";
import { applyOps } from "@ultrapaint/design-document/ops";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import { catalogueOf } from "@ultrapaint/system-components/catalogue";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressWindowKey } from "../lib/keymap.ts";
import { useBoard } from "../state/board.ts";
import { useComponents } from "../state/components.ts";
import { canvasNodes, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { select } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { manyLayers } from "../testing/many-layers.ts";
import { until } from "../testing/until.ts";
import { Layers } from "./layers.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: Root;
let container: HTMLElement;

beforeEach(() => {
  fakeApi.reset();
  useEditor.setState({ canvas: "" });
  useProject.setState({ error: null, pages: [] });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  useDocuments.setState({
    canvas: null,
    docs: {},
    failed: false,
    loaded: false,
  });
  useEditor.setState({ canvas: null });
  useBoard.setState({ open: null });
});

describe("Layers while the canvas's documents are read", () => {
  it("says they didn't load in place of the loading rows, and Try again reads them", async () => {
    fakeApi.respond("documents.list", () =>
      Promise.reject(new Error("the server is gone"))
    );
    await act(() => useDocuments.getState().load(""));
    act(() => mounted.render(<Layers />));
    expect(container.querySelector("[aria-label='Loading layers']")).toBeNull();
    // Said as an alert in the list's place, as every panel says a failed load (ADR 0023).
    expect(container.querySelector("[role='alert']")?.textContent).toBe(
      "The layers didn’t loadTry again"
    );

    fakeApi.respond("documents.list", () => []);
    act(() =>
      [...container.querySelectorAll("button")]
        .find((b) => b.textContent === "Try again")
        ?.click()
    );
    await act(() => until(useDocuments, (s) => s.loaded));
    expect(container.textContent).not.toContain("didn’t load");
    expect(container.textContent).toContain("No pages yet");
  });
});

describe("Layers on a board view (ADR 0016)", () => {
  it("says a board with no tree has no layers, rather than listing the pages behind it", () => {
    useBoard.setState({ open: { item: "color", view: "system" } });
    act(() => mounted.render(<Layers />));
    expect(container.textContent).toContain("No layers on this board");
  });

  it("waits for the components before saying a component's board has none", () => {
    const initial = useComponents.getState();
    useComponents.setState({ components: [], status: "loading" });
    useBoard.setState({ open: { item: "Plan", view: "library" } });
    act(() => mounted.render(<Layers />));
    expect(container.textContent).not.toContain("No layers on this board");
    act(() => useComponents.setState({ status: "ready" }));
    expect(container.textContent).toContain("No layers on this board");
    useComponents.setState(initial, true);
  });
});

const HOME = "home.page.json";
const ON_CANVAS = canvasDocOf("");

const text = (id: string, name: string): DesignNode => ({
  id,
  name,
  role: "paragraph",
  text: name,
  type: "text",
});

const instance = (
  id: string,
  component: string,
  from: InstanceFrom
): DesignNode => ({
  component,
  from,
  id,
  name: id,
  type: "instance",
});

const column = (id: string, children: DesignNode[]): DesignNode => ({
  children,
  id,
  name: id,
  type: "column",
});

/** Plan, an app component whose slots are all named: what goes in names its slot. */
const plan: ComponentMeta = {
  category: "app",
  importFrom: "#app",
  name: "Plan",
  props: [],
  slots: [
    { label: "Plan", name: "root" },
    { holds: "nodes", label: "Features", name: "features" },
  ],
  variants: {},
};

const homeOf = (children: DesignNode[], version: number): DocumentState => ({
  doc: HOME,
  hash: `${HOME}@${version}`,
  root: { children, id: "root", type: "page" },
});

/** The page's layers as they are nested, by their ids: `hero(title sub) footer`. */
const nested = (nodes: readonly DesignNode[] = homeNodes()): string =>
  nodes
    .map((node) => {
      const inside = "children" in node ? (node.children ?? []) : [];
      return inside.length > 0 ? `${node.id}(${nested(inside)})` : node.id;
    })
    .join(" ");

const homeNodes = (): readonly DesignNode[] => {
  const root = useDocuments.getState().docs[HOME]?.root;
  return root && "children" in root ? (root.children ?? []) : [];
};

const TOGGLES = new Set(["Lock", "Unlock", "Hide", "Show"]);

const rowOf = (name: string) => {
  const row = [
    ...container.querySelectorAll<HTMLElement>("[role=treeitem]"),
  ].find((item) => item.textContent === name);
  if (!row) {
    throw new Error(`no row ${name}`);
  }
  return row;
};

const focused = () => document.activeElement?.textContent;

/** Presses a key with others held, where the focus is. */
const pressWith = async (key: string, held: KeyboardEventInit) => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", {
        ...held,
        bubbles: true,
        cancelable: true,
        key,
      })
    );
  });
  await settled();
};

const alt = (key: string) => pressWith(key, { altKey: true });

/** What a screen reader was told last. */
const said = () => document.querySelector("[aria-live=assertive]")?.textContent;

const showPage = (children: DesignNode[]) => {
  act(() => {
    useDocuments.setState({
      canvas: "",
      docs: { [HOME]: homeOf(children, 0) },
      loaded: true,
    });
    mounted.render(<Layers />);
  });
};

/** Opens each row from the keyboard, then leaves the focus on `name`. */
const focusRow = async (name: string, open: readonly string[] = []) => {
  for (const branch of open) {
    act(() => rowOf(branch).focus());
    // biome-ignore lint/performance/noAwaitInLoops: one opens the next
    await pressKey("ArrowRight");
  }
  act(() => rowOf(name).focus());
};

const typeName = (name: string) => {
  const field = container.querySelector<HTMLInputElement>(
    "input[aria-label^='Name of']"
  );
  if (!field) {
    throw new Error("no name is being edited");
  }
  field.value = name;
};

describe("a page's layers", () => {
  const initialProject = useProject.getState();
  const initialEditor = useEditor.getState();

  beforeEach(() => {
    vi.useFakeTimers();
    // happy-dom lays nothing out: the list is as high as these rows need.
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
    useProject.setState({
      info: { configured: true, storage: { mode: "managed" } },
      pages: [{ canvas: "", file: HOME, id: HOME, name: "Home", path: HOME }],
    });
    // The server applies the edits, as `DocumentService` does.
    let version = 0;
    fakeApi.respond("documents.apply", ({ edits }) => {
      const changes = edits.map(({ doc, ops }) => {
        const { root } = useDocuments.getState().docs[doc] as DocumentState;
        version += 1;
        return {
          doc,
          hash: `${doc}@${version}`,
          root: applyOps(root as DesignNode, ops, {
            canvas: doc === ON_CANVAS,
            next: () => `made-${version}`,
          }).root,
        };
      });
      return { changes, created: [] };
    });
  });

  afterEach(() => {
    act(() => mounted.render(null));
    useProject.setState(initialProject, true);
    useEditor.setState(initialEditor, true);
    useComponents.setState({ catalogue: catalogueOf([]) });
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe("hidden and locked from their row", () => {
    const toggles = (name: string) =>
      [...rowOf(name).querySelectorAll("button")]
        .map((button) => button.getAttribute("aria-label") ?? "")
        .filter((label) => TOGGLES.has(label));

    it("offer both under the pointer, and show one that is on without it", async () => {
      showPage([text("title", "title"), text("sub", "sub")]);
      expect(toggles("title")).toEqual([]);
      act(() => {
        rowOf("title")
          .querySelector("[data-row]")
          ?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      });
      expect(toggles("title")).toEqual(["Lock", "Hide"]);
      expect(toggles("sub")).toEqual([]);

      showPage([{ ...text("sub", "sub"), locked: true }]);
      await settled();
      expect(toggles("sub")).toEqual(["Unlock"]);
    });
  });

  describe("moved with the keyboard", () => {
    beforeEach(() => {
      showPage([
        column("hero", [text("title", "title"), text("sub", "sub")]),
        text("note", "note"),
        text("legal", "legal"),
      ]);
    });

    it("go past the sibling above or below, keeping the focus", async () => {
      await focusRow("legal");
      await alt("ArrowUp");
      expect(nested()).toBe("hero(title sub) legal note");
      expect(focused()).toBe("legal");

      await alt("ArrowDown");
      expect(nested()).toBe("hero(title sub) note legal");
      expect(focused()).toBe("legal");
    });

    it("go into the layer above and out of their parent", async () => {
      await focusRow("note");
      await alt("ArrowRight");
      expect(nested()).toBe("hero(title sub note) legal");
      // Its new parent is opened, for the row to be seen.
      expect(focused()).toBe("note");

      await alt("ArrowLeft");
      expect(nested()).toBe("hero(title sub) note legal");
      expect(focused()).toBe("note");
    });

    it("are said where they went", async () => {
      await focusRow("note");
      await alt("ArrowRight");
      // The live region is written a moment after the move.
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(said()).toBe("Dropped note at level 3 in hero, position 3 of 3.");
    });

    it("stay where they are when there is nowhere to go", async () => {
      await focusRow("legal");
      // The layer above is a text, which holds nothing, and none is below.
      await alt("ArrowRight");
      await alt("ArrowDown");
      // The page itself is not left by the keyboard.
      await alt("ArrowLeft");
      expect(fakeApi.calls).toEqual([]);
      expect(focused()).toBe("legal");
    });

    it("go a step for each press, however quick", async () => {
      await focusRow("legal");
      const up = { altKey: true, bubbles: true, key: "ArrowUp" };
      act(() => {
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", up));
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", up));
      });
      await settled();
      expect(nested()).toBe("legal hero(title sub) note");
      expect(focused()).toBe("legal");
    });

    it("go on moving on the canvas once a move is undone", async () => {
      const placed: DocumentState = {
        doc: ON_CANVAS,
        hash: "placed",
        root: {
          children: [
            { ...column("box", [text("in", "in")]), x: 0, y: 0 },
            { ...text("loose", "loose"), x: 0, y: 200 },
          ],
          id: "root",
          type: "group",
        },
      };
      const inBox = () => {
        const [box] = canvasNodes(useDocuments.getState().docs, "");
        return box && nested([box]);
      };
      const place = () =>
        act(() => useDocuments.setState({ docs: { [ON_CANVAS]: placed } }));

      place();
      await focusRow("loose");
      await alt("ArrowRight");
      expect(inBox()).toBe("box(in loose)");

      place();
      await focusRow("loose");
      await alt("ArrowRight");
      expect(inBox()).toBe("box(in loose)");
    });

    it("go past the rows a search leaves, not the ones it hides", async () => {
      showPage([
        text("a", "apple"),
        text("b", "bat"),
        text("c", "cat"),
        text("d", "apricot"),
      ]);
      const search = container.querySelector("input") as HTMLInputElement;
      act(() => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value"
        )?.set?.call(search, "ap");
        search.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await focusRow("apricot");
      await alt("ArrowUp");
      expect(nested()).toBe("d a b c");
    });
  });

  it("are selected with Ctrl+Enter", async () => {
    showPage([text("note", "note"), text("legal", "legal")]);
    await focusRow("note");
    await pressWith("Enter", { ctrlKey: true });
    expect(useEditor.getState().selection?.nodeId).toBe("note");
  });

  it("are walked with the arrows alone, and stay where they are", async () => {
    showPage([text("note", "note"), text("legal", "legal")]);
    await focusRow("note");
    await pressKey("ArrowDown");
    expect(focused()).toBe("legal");
    expect(nested()).toBe("note legal");
  });

  it("leave the editor its tools' letters while a row has the focus", async () => {
    showPage([text("note", "note")]);
    await focusRow("note");
    window.addEventListener("keydown", pressWindowKey);
    await pressKey("t");
    window.removeEventListener("keydown", pressWindowKey);
    expect(useEditor.getState().mode).toBe("text");
  });

  it("are drawn near what the list shows alone, thousands of them or not", async () => {
    act(() => {
      useDocuments.setState({
        canvas: "",
        docs: {
          [HOME]: { doc: HOME, hash: `${HOME}@0`, root: manyLayers(5000) },
        },
        loaded: true,
      });
      mounted.render(<Layers />);
    });
    const drawn = () =>
      [...container.querySelectorAll("[role=treeitem]")].map(
        (row) => row.textContent
      );
    expect(drawn()).toContain("Section 1");
    expect(drawn().length).toBeLessThan(50);

    const list = container.querySelector("[role=tree]") as HTMLElement;
    act(() => {
      list.scrollTop = 3000;
      list.dispatchEvent(new Event("scroll"));
    });
    await settled();
    expect(drawn()).toContain("Section 110");
    expect(drawn()).not.toContain("Section 2");
  });

  describe("renamed in place", () => {
    beforeEach(() => showPage([text("note", "note"), text("legal", "legal")]));

    const nameOf = (id: string) =>
      homeNodes().find((node) => node.id === id)?.name;

    it("open a field on Enter, which Enter saves", async () => {
      await focusRow("note");
      await pressKey("Enter");
      typeName("Reminder");
      await pressKey("Enter");
      expect(nameOf("note")).toBe("Reminder");
      expect(focused()).toBe("Reminder");
    });

    it("keep their name on Escape", async () => {
      await focusRow("note");
      await pressKey("Enter");
      typeName("Reminder");
      await pressKey("Escape");
      expect(nameOf("note")).toBe("note");
      expect(
        container.querySelector("input[aria-label^='Name of']")
      ).toBeNull();
      expect(focused()).toBe("note");
    });

    it("keep their name when the field is left with Tab", async () => {
      await focusRow("note");
      await pressKey("Enter");
      typeName("Reminder");
      await pressKey("Tab");
      act(() => (document.activeElement as HTMLElement).blur());
      expect(nameOf("note")).toBe("note");
    });

    it("open the field on a double click", () => {
      const name = [...rowOf("legal").querySelectorAll("span")].find(
        (el) => el.textContent === "legal" && el.children.length === 0
      );
      act(() => {
        name?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      });
      expect(
        container.querySelector<HTMLInputElement>(
          "input[aria-label^='Name of']"
        )?.value
      ).toBe("legal");
    });
  });

  it("selected on the canvas are marked, without taking the focus", async () => {
    showPage([column("hero", [text("title", "title")])]);
    const elsewhere = container.querySelector("input") as HTMLElement;
    elsewhere.focus();
    act(() => select({ frame: HOME, nodeId: "title" }));
    await settled();
    expect(rowOf("title").getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(elsewhere);
  });

  describe("dragged by the pointer", () => {
    beforeEach(() => {
      useComponents.setState({ catalogue: [...catalogueOf([]), plan] });
      showPage([
        text("title", "title"),
        instance("card", "Card", "@ultrapaint/system"),
        instance("plan", "Plan", "#app"),
      ]);
    });

    /** Presses on a row and brings the pointer `y` of the way down another. */
    const drag = async (name: string, over: string, y: number) => {
      const line = (row: string) =>
        rowOf(row).querySelector("[data-row]") as HTMLElement;
      vi.spyOn(line(over), "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 100, 200, 20)
      );
      vi.spyOn(document, "elementFromPoint").mockReturnValue(line(over));
      vi.spyOn(document, "elementsFromPoint").mockReturnValue([line(over)]);
      const at = { bubbles: true, buttons: 1, pointerId: 1 };
      act(() => {
        line(name).dispatchEvent(
          new PointerEvent("pointerdown", { ...at, clientX: 10, clientY: 10 })
        );
        document.dispatchEvent(
          new PointerEvent("pointermove", {
            ...at,
            clientX: 10,
            clientY: 100 + y * 20,
          })
        );
      });
      await settled();
    };
    const letGo = async () => {
      act(() => {
        document.dispatchEvent(
          new PointerEvent("pointerup", { bubbles: true, pointerId: 1 })
        );
      });
      await settled();
    };

    it.each([
      [
        "before a component with a default slot, over its top",
        "card",
        0.1,
        "title card plan",
      ],
      ["into it, over its middle", "card", 0.5, "card(title) plan"],
      [
        "before one whose slots are all named, over its upper half",
        "plan",
        0.45,
        "card title plan",
      ],
      ["after it, over its lower half", "plan", 0.55, "card plan title"],
    ])("land %s", async (_, over, y, landed) => {
      await drag("title", over, y);
      await letGo();
      expect(nested()).toBe(landed);
    });

    it("go back where they were on Escape", async () => {
      await drag("title", "card", 0.5);
      await pressKey("Escape");
      await letGo();
      expect(nested()).toBe("title card plan");
      expect(container.querySelector("[data-dragging]")).toBeNull();
    });

    it("scroll the list while held near its bottom", async () => {
      const list = container.querySelector("[role=tree]") as HTMLElement;
      vi.spyOn(list, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 0, 200, 120)
      );
      vi.spyOn(list, "scrollHeight", "get").mockReturnValue(5000);
      list.style.overflowY = "auto";
      await drag("title", "plan", 0.9);
      await act(() => vi.advanceTimersByTimeAsync(500));
      expect(list.scrollTop).toBeGreaterThan(0);
      await letGo();
      const rest = list.scrollTop;
      await act(() => vi.advanceTimersByTimeAsync(500));
      expect(list.scrollTop).toBe(rest);
    });

    it("are not a page, which no drag takes anywhere", async () => {
      await drag("Home", "card", 0.5);
      expect(container.querySelector("[data-dragging]")).toBeNull();
      await letGo();
    });

    it("do not land on a layer inside them, nor on themselves", async () => {
      showPage([column("hero", [column("inner", [])]), text("note", "note")]);
      await focusRow("hero", ["hero"]);
      await drag("hero", "inner", 0.5);
      await letGo();
      await drag("hero", "hero", 0.5);
      await letGo();
      expect(fakeApi.calls).toEqual([]);
    });
  });
});
