// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { DesignNode, DocumentState } from "@ultrapaint/contracts/document";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { editFrameAs, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useIsolation } from "../state/isolation.ts";
import { useProject } from "../state/project.ts";
import { select } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { Inspector } from "./inspector.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";

/** A page of boxes, each with the fields given. */
const pageWith = (boxes: Record<string, object>): DocumentState => ({
  doc: HOME,
  hash: `${HOME}@0`,
  root: {
    children: Object.entries(boxes).map(([id, fields]) => ({
      children: [],
      id,
      type: "column",
      ...fields,
    })),
    id: "home",
    type: "page",
  } as DesignNode,
});

const initialEditor = useEditor.getState();

let mounted: Root;
let container: HTMLElement;

/** Shows a page of boxes with the fields given, the first selected. */
const showWith = (boxes: Record<string, object>, frame = HOME) => {
  act(() => useDocuments.setState({ docs: { [HOME]: pageWith(boxes) } }));
  act(() => select({ frame, nodeId: Object.keys(boxes)[0] ?? "" }));
};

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
  useDesignSystem.setState({ designSystem: null });
  useEditor.setState(initialEditor, true);
  useEditor.setState({
    canvas: "main",
    frames: {
      [HOME]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 0 },
    },
    workspace: "design",
  });
  editFrameAs(null);
  useIsolation.setState({ isolated: null });
  useDocuments.setState({ canvas: "main", docs: {} });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  act(() => mounted.render(<Inspector />));
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
});

/** What the last edit asked the server for. */
const applied = () =>
  fakeApi.calls.findLast((c) => c.method === "documents.apply")?.input as
    | { edits: { ops: { id: string; set: Record<string, unknown> }[] }[] }
    | undefined;
/** The fields the last edit set, node by node. */
const sets = () => applied()?.edits.flatMap((e) => e.ops.map((op) => op.set));

/** Presses the Border section's button labelled `label`. */
const press = (label: string) => {
  const section = [...container.querySelectorAll("section")].find(
    (s) => s.querySelector("h3")?.textContent === "Border"
  );
  const button = [...(section?.querySelectorAll("button") ?? [])].find(
    (b) => b.getAttribute("aria-label") === label
  );
  if (!button) {
    throw new Error(`no button ${label}`);
  }
  act(() => button.click());
};

/** The field titled `title`, or null when the inspector shows none. */
const field = (title: string) =>
  container.querySelector(
    `[aria-label="${title}"] input`
  ) as HTMLInputElement | null;

/** What the field titled `title` reads. */
const value = (title: string) => {
  const input = field(title);
  if (!input) {
    throw new Error(`no field ${title}`);
  }
  return input.value;
};

/** Opens the field titled `title`'s list. */
const open = (title: string) => {
  const input = field(title);
  if (!input) {
    throw new Error(`no field ${title}`);
  }
  act(() => {
    input.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0 })
    );
  });
};

/** Picks the option reading `label` in the list open, the first that does. */
const pick = async (label: string) => {
  const option = [...document.querySelectorAll("[role=option]")].find((o) =>
    o.textContent?.startsWith(label)
  ) as HTMLElement | undefined;
  if (!option) {
    throw new Error(`nothing offers ${label}`);
  }
  await act(async () => option.click());
};

/** Opens the field titled `title`, types a value into it and takes it. */
const setField = async (title: string, typed: string) => {
  open(title);
  const focused = document.activeElement as HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(focused, typed);
    focused.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await pick(typed);
};

const RED = "#ff0000";

describe("the Border section, side by side (ADR 0009)", () => {
  it("shows one border while its sides agree, and each side once they differ", () => {
    showWith({ box: { border: { color: RED, width: 2 } } });
    expect([value("Border width"), value("Border colour")]).toEqual(["2", RED]);
    expect(field("Border width, bottom")).toBeNull();
    showWith({ box: { border: { bottom: { color: RED, width: 2 } } } });
    expect(field("Border width")).toBeNull();
    expect(
      ["top", "right", "bottom", "left"].map((side) => [
        value(`Border width, ${side}`),
        value(`Border colour, ${side}`),
      ])
    ).toEqual([
      ["0", ""],
      ["0", ""],
      ["2", RED],
      ["0", ""],
    ]);
  });

  it("splits a border into its sides with the sides control, and changes one side alone", async () => {
    showWith({ box: { border: { color: RED, width: 1 } } });
    press("Each side of the border");
    expect(value("Border width, top")).toBe("1");
    await setField("Border width, bottom", "2");
    expect(sets()).toEqual([
      {
        border: {
          bottom: { color: RED, width: 2 },
          left: { color: RED, width: 1 },
          right: { color: RED, width: 1 },
          top: { color: RED, width: 1 },
        },
      },
    ]);
  });

  it("joins the sides again, a width set there drawn on every side as one border", async () => {
    showWith({
      box: {
        border: { bottom: { width: 3 }, style: "dashed", top: { width: 1 } },
      },
    });
    press("Each side of the border");
    expect(value("Border width")).toBe("Mixed");
    await setField("Border width", "2");
    expect(sets()).toEqual([{ border: { style: "dashed", width: 2 } }]);
  });

  it("takes a side off with its width cleared, the other sides kept", async () => {
    showWith({
      box: { border: { bottom: { width: 3 }, top: { color: RED, width: 1 } } },
    });
    open("Border width, bottom");
    await pick("Clear");
    expect(sets()).toEqual([{ border: { top: { color: RED, width: 1 } } }]);
  });
});
