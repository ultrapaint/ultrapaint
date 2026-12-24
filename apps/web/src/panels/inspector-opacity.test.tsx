// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type {
  ApplyInput,
  DesignNode,
  DocumentState,
} from "@ultrapaint/contracts/document";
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
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { select, toggleSelected } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { comboboxNamed } from "../testing/field-names.ts";
import { typed } from "../testing/typed.ts";
import { Inspector } from "./inspector.tsx";
import { LookInspector } from "./look-inspector.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";

const initialEditor = useEditor.getState();
const initialProject = useProject.getState();
const initialDocuments = useDocuments.getState();
const initialBoard = useBoard.getState();
const initialComponents = useComponents.getState();
const initialDesignSystem = useDesignSystem.getState();

let mounted: Root;
let container: HTMLElement;

const render = (node: ReactNode) => act(() => mounted.render(node));

/** Shows a page with a box of each of these styles, all of them selected. */
const show = (...styles: object[]) => {
  const children = styles.map((style, i) => ({
    children: [],
    id: `box${i}`,
    type: "column",
    ...style,
  }));
  act(() =>
    useDocuments.setState({
      docs: {
        [HOME]: {
          doc: HOME,
          hash: `${HOME}@0`,
          root: { children, id: "home", type: "page" } as unknown as DesignNode,
        } as DocumentState,
      },
    })
  );
  act(() => select({ frame: HOME, nodeId: "box0" }));
  for (const { id } of children.slice(1)) {
    act(() => toggleSelected({ frame: HOME, nodeId: id }));
  }
};

const field = (name: string) => {
  const found = comboboxNamed(container, name);
  if (!found) {
    throw new Error(`No field ${name}`);
  }
  return found;
};

/** Opens a field's list by typing `text` in it. */
const typeIn = async (name: string, text: string) => {
  act(() => field(name).focus());
  await settled();
  act(() => typed(field(name), text));
  await settled();
};

/** The open list's rows, as they read. */
const rows = () =>
  [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent);

/** What was last written on the box. */
const lastSet = () =>
  fakeApi.calls
    .filter((c) => c.method === "documents.apply")
    .flatMap((c) => (c.input as ApplyInput).edits)
    .flatMap((e) => e.ops)
    .map((op) => (op as { set?: unknown }).set)
    .at(-1);

beforeEach(() => {
  // fake clock: ui-sdk places its list a frame after it opens.
  vi.useFakeTimers();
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
  useDesignSystem.setState({ designSystem: emptyDesignSystem() });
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
  useEditor.setState(initialEditor, true);
  useProject.setState(initialProject, true);
  useDocuments.setState(initialDocuments, true);
  useBoard.setState(initialBoard, true);
  useComponents.setState(initialComponents, true);
  useDesignSystem.setState(initialDesignSystem, true);
});

describe("a node's Opacity", () => {
  beforeEach(() => render(<Inspector />));

  it("shows any opacity as a percentage, offered in its list or not", () => {
    show({ opacity: 0.4 });
    expect(field("Opacity").value).toBe("40%");
    show({ opacity: 0.125 });
    expect(field("Opacity").value).toBe("12.5%");
  });

  it("shows the percentage several nodes share, or that they differ", () => {
    show({ opacity: 0.4 }, { opacity: 0.4 });
    expect(field("Opacity").value).toBe("40%");
    show({ opacity: 0.4 }, { opacity: 0.5 });
    expect(field("Opacity").value).toBe("Mixed");
  });

  it.each(["40", "40%", "0.4"])("typed as %s sets 0.4", async (text) => {
    show({});
    await typeIn("Opacity", text);
    await pressKey("Enter");
    expect(lastSet()).toEqual({ opacity: 0.4 });
  });

  it("is what is typed, before an option its digits are found in", async () => {
    show({});
    await typeIn("Opacity", "5");
    expect(rows()[0]).toContain("5%");
    await pressKey("Enter");
    expect(lastSet()).toEqual({ opacity: 0.05 });
  });

  it("offers percentages alone", async () => {
    show({});
    await typeIn("Opacity", "");
    expect(rows()).toEqual(["100%", "90%", "75%", "50%", "25%", "10%", "0%"]);
  });

  it("offers one of its options typed as that option, not as a value of its own", async () => {
    show({});
    await typeIn("Opacity", "50%");
    expect(rows().filter((row) => row?.includes("50%"))).toEqual(["50%"]);
  });

  it("is taken off by Clear", async () => {
    show({ opacity: 0.4 });
    await typeIn("Opacity", "clear");
    await pressKey("Enter");
    expect(lastSet()).toEqual({ opacity: null });
  });

  it("is left as it is by what is no opacity", async () => {
    show({ opacity: 0.4 });
    await typeIn("Opacity", "$color-brand");
    await pressKey("Enter");
    expect(lastSet()).toBeUndefined();
  });
});

describe("a component look's Opacity", () => {
  /** The Button's look open on a variant whose root has this style, over a base of that one. */
  const showLook = (base: object) => {
    const look = defaultLookOf("Button");
    if (!look) {
      throw new Error("no Button");
    }
    act(() => openBoard({ item: "Button", view: "library" }));
    const components = [
      { ...look, base: { ...look.base, root: { ...look.base.root, ...base } } },
    ];
    act(() => useComponents.setState({ components: components as never }));
    render(<LookInspector meta={undefined} name="Button" />);
  };

  it("shows a percentage", () => {
    showLook({ opacity: 0.4 });
    expect(field("Opacity").value).toBe("40%");
  });

  it("shows a percentage where it takes the value from elsewhere, in its tooltip too", async () => {
    showLook({ opacity: 0.4 });
    act(() =>
      container.querySelector<HTMLElement>('[aria-label="Variant"]')?.click()
    );
    await settled();
    const outline = [
      ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((o) => o.textContent === "variant: outline");
    expect(outline).toBeDefined();
    act(() => outline?.click());
    await settled();
    expect(field("Opacity").value).toBe("40%");
    expect(
      container
        .querySelector('[aria-label^="Opacity: "]')
        ?.getAttribute("aria-label")
    ).toBe("Opacity: 40% (base)");
  });
});

describe("a node's Turn", () => {
  beforeEach(() => render(<Inspector />));

  it.each([
    ["Rotate, degrees clockwise", "4", { rotate: 4 }],
    ["Rotate, degrees clockwise", "-9°", { rotate: -9 }],
    ["Rotate, degrees clockwise", "45px", { rotate: 45 }],
    ["Scale", "5", { scale: 5 }],
    ["Scale", "1.2x", { scale: 1.2 }],
  ])("%s typed as %s is what is typed", async (name, text, set) => {
    show({});
    await typeIn(name, text);
    await pressKey("Enter");
    expect(lastSet()).toEqual(set);
  });

  it("shows each value with its unit, once", async () => {
    show({ rotate: 45, scale: 1.2 });
    expect(field("Rotate, degrees clockwise").value).toBe("45°");
    expect(field("Scale").value).toBe("1.2×");
    await typeIn("Scale", "");
    expect(rows()).toEqual([
      "1×",
      "0.5×",
      "0.9×",
      "1.1×",
      "1.5×",
      "2×",
      "Clear",
    ]);
  });
});
