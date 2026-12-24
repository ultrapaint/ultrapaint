// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode, DocumentState } from "@ultrapaint/contracts/document";
import { defaultLookOf } from "@ultrapaint/system-components/defaults";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openBoard, useBoard } from "../state/board.ts";
import { useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { editFrameAs, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useIsolation } from "../state/isolation.ts";
import { useProject } from "../state/project.ts";
import { select, toggleSelected } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import {
  comboboxNamed,
  fieldNames,
  nameOf,
  sharedNames,
  unnamedFields,
} from "../testing/field-names.ts";
import { typed } from "../testing/typed.ts";
import { Inspector } from "./inspector.tsx";
import { LookInspector } from "./look-inspector.tsx";
import { TextStyleInspector } from "./token-inspector.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";

const ds = {
  ...emptyDesignSystem(),
  colors: [
    { name: "Roles", tokens: [{ name: "color-primary", value: "#2563eb" }] },
  ],
  typography: {
    ...emptyDesignSystem().typography,
    styles: [{ at: { md: { size: 18 } }, name: "Body", size: 16 }],
  },
};

const initialEditor = useEditor.getState();
const initialProject = useProject.getState();
const initialDocuments = useDocuments.getState();
const initialIsolation = useIsolation.getState();
const initialBoard = useBoard.getState();
const initialComponents = useComponents.getState();
const initialDesignSystem = useDesignSystem.getState();

let mounted: Root;
let container: HTMLElement;

const render = (node: ReactNode) => act(() => mounted.render(node));

/** Shows a page with these nodes, all of them selected. */
const show = (...nodes: object[]) => {
  act(() =>
    useDocuments.setState({
      docs: {
        [HOME]: {
          doc: HOME,
          hash: `${HOME}@0`,
          root: { children: nodes, id: "home", type: "page" } as DesignNode,
        } as DocumentState,
      },
    })
  );
  const [first, ...rest] = nodes as { id: string }[];
  act(() => select({ frame: HOME, nodeId: first?.id ?? "" }));
  for (const node of rest) {
    act(() => toggleSelected({ frame: HOME, nodeId: node.id }));
  }
};

const column = (fields: object = {}, id = "box") => ({
  children: [],
  id,
  type: "column",
  ...fields,
});
const text = (fields: object = {}) => ({
  id: "words",
  role: "paragraph",
  text: "Two rides a week",
  type: "text",
  ...fields,
});

/** What the buttons drawn as icons are called, but for a group's choices, which it tells apart. */
const buttons = () =>
  [...container.querySelectorAll('button[aria-label]:not([role="radio"])')].map(
    (b) => b.getAttribute("aria-label")
  );

beforeEach(() => {
  fakeApi.reset();
  fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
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
    ],
  });
  useComponents.setState({ components: [] });
  useDesignSystem.setState({ designSystem: ds as never });
  useEditor.setState({
    canvas: "main",
    frames: {
      [HOME]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 0 },
    },
    workspace: "design",
  });
  useDocuments.setState({ canvas: "main", docs: {} });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  vi.useRealTimers();
  editFrameAs(null);
  useEditor.setState(initialEditor, true);
  useProject.setState(initialProject, true);
  useDocuments.setState(initialDocuments, true);
  useIsolation.setState(initialIsolation, true);
  useBoard.setState(initialBoard, true);
  useComponents.setState(initialComponents, true);
  useDesignSystem.setState(initialDesignSystem, true);
});

describe("every field of the right panel is named by more than its value", () => {
  beforeEach(() => render(<Inspector />));

  it.each([
    [
      "a container",
      column({
        backdropBlur: 8,
        border: { top: { color: "#111111", width: 1 } },
        fill: "linear-gradient(red, blue), #ffffff",
        margin: 8,
        minWidth: 100,
        padding: { left: 8, top: 4 },
        rotate: 45,
        shadow: "0 1px 2px red, 0 2px 4px blue",
      }),
    ],
    ["a text", text()],
    ["a text with a fill", text({ color: "#111111", fill: "#ffffff" })],
    ["a text of a style", text({ textStyle: "Body" })],
    ["an image", { alt: "", id: "photo", src: "photo.png", type: "image" }],
    [
      "a vector",
      {
        id: "mark",
        paths: [{ d: "M0 0 L10 10" }],
        stroke: "#111111",
        type: "vector",
      },
    ],
  ])("with %s selected", (_what, node) => {
    show(node);
    expect(fieldNames(container).length).toBeGreaterThan(8);
    expect(unnamedFields(container)).toEqual([]);
    expect(sharedNames(container)).toEqual([]);
    const named = buttons();
    expect(named.filter((n, i) => named.indexOf(n) !== i)).toEqual([]);
  });

  it("with several nodes selected, their colours too", () => {
    show(column({ fill: "#ff0000" }), column({ fill: "#00ff00" }, "other"));
    expect(unnamedFields(container)).toEqual([]);
    expect(fieldNames(container)).toEqual(
      expect.arrayContaining(["Colour 1, 1 use", "Colour 2, 1 use"])
    );
  });

  it("with a component's look open, a value the look's own or its default's", () => {
    const look = defaultLookOf("Button");
    if (!look) {
      throw new Error("no Button");
    }
    act(() => openBoard({ item: "Button", view: "library" }));
    const names = [
      { fill: "#ff0000", opacity: 0.5, padding: { top: 4 } },
      { fill: "#ff0000" },
    ].map((root) => {
      const components = [{ ...look, base: { ...look.base, root } }];
      act(() => useComponents.setState({ components: components as never }));
      render(<LookInspector meta={undefined} name="Button" />);
      expect(unnamedFields(container)).toEqual([]);
      return fieldNames(container);
    });
    expect(names[0]).toEqual(names[1]);
    expect(names[0]).toEqual(
      expect.arrayContaining(["Opacity", "Padding top", "Variant", "Shadow"])
    );
  });

  it("with a text style open", () => {
    render(<TextStyleInspector ds={ds as never} name="Body" />);
    expect(unnamedFields(container)).toEqual([]);
    expect(fieldNames(container)).toEqual(
      expect.arrayContaining(["Size", "Size from md", "Description"])
    );
  });
});

describe("a field's name", () => {
  beforeEach(() => render(<Inspector />));

  it("is its row's label, before the field is used, while it is, and once it is set", async () => {
    // fake clock: ui-sdk places its list a frame after it opens.
    vi.useFakeTimers();
    show(column());
    const opacity = () => comboboxNamed(container, "Opacity");
    expect(opacity()?.value).toBe("100%");
    act(() => opacity()?.focus());
    await settled();
    const inUse = opacity();
    expect(inUse).toBeDefined();
    if (inUse) {
      act(() => typed(inUse, "50"));
    }
    await settled();
    expect(opacity()).toBe(inUse);
    await pressKey("Enter");
    show(column({ opacity: 0.5 }));
    expect(opacity()?.value).toBe("50%");
    show(column());
    expect(opacity()?.value).toBe("100%");
  });

  it("says nothing of where a text's value comes from, which its tooltip does", () => {
    show(text());
    const type = ["Font", "Size", "Weight", "Line height", "Tracking"];
    const names = () => fieldNames(container).filter((n) => type.includes(n));
    expect(names()).toEqual(type);
    show(text({ textStyle: "Body" }));
    expect(names()).toEqual(type);
    show(text({ size: 20, textStyle: "Body" }));
    expect(names()).toEqual(type);
  });

  it("is a part of its row's, whose label names the group of several", () => {
    show(column());
    const group = [...container.querySelectorAll('[role="group"]')].find(
      (g) => nameOf(g) === "Turn"
    );
    expect(group && fieldNames(group)).toEqual([
      "Rotate, degrees clockwise",
      "Scale",
    ]);
  });

  it("tells one shadow from the next, with its buttons, and numbers no single one", () => {
    show(column({ shadow: "0 1px 2px red, 0 2px 4px blue" }));
    expect(fieldNames(container)).toEqual(
      expect.arrayContaining(["Shadow 1", "Shadow 2"])
    );
    expect(buttons()).toEqual(
      expect.arrayContaining([
        "Open Shadow 1",
        "Open Shadow 2",
        "Remove shadow 1",
        "Remove shadow 2",
      ])
    );
    show(column({ shadow: "0 1px 2px red" }));
    expect(fieldNames(container)).toContain("Shadow");
    expect(buttons()).toContain("Remove shadow");
  });

  it("tells one fill layer from the next, with its buttons", () => {
    show(column({ fill: "linear-gradient(red, blue), #ffffff" }));
    expect(fieldNames(container)).toContain("Fill colour 2");
    expect(buttons()).toEqual(
      expect.arrayContaining([
        "Edit the linear gradient layer 1",
        "Edit the colour layer 2",
        "Open Fill colour 2",
        "Remove fill layer 1",
        "Remove fill layer 2",
      ])
    );
  });
});

describe("the size of the selected node, in the right panel's header", () => {
  it("is whole in its tooltip when the panel is too narrow for it", () => {
    render(<Inspector />);
    act(() =>
      useEditor.getState().setRects(HOME, {
        box: { height: 146.2, width: 380, x: 0, y: 0 },
      })
    );
    show(column({ name: "Card" }));
    const size = [...container.querySelectorAll("span")].find(
      (s) => s.childElementCount === 0 && s.textContent === "380 × 146"
    );
    // happy-dom lays nothing out, so the sizes are given.
    Object.defineProperty(size, "scrollWidth", { value: 60 });
    Object.defineProperty(size, "clientWidth", { value: 40 });
    act(() => {
      size?.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    });
    expect(
      document.querySelector('[data-slot="tooltip-content"]')?.textContent
    ).toBe("380 × 146");
  });
});
