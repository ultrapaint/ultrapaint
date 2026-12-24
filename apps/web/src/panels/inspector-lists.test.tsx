// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { JsonValue } from "@ultrapaint/contracts/base";
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type {
  DesignNode,
  DocOp,
  InstanceNode,
} from "@ultrapaint/contracts/document";
import { applyOps } from "@ultrapaint/design-document/ops";
import { catalogueOf } from "@ultrapaint/system-components/catalogue";
import { press, settled } from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useComponents } from "../state/components.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { select, toggleSelected } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { typed } from "../testing/typed.ts";
import { Inspector } from "./inspector.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";
const initialEditor = useEditor.getState();

let mounted: Root;
let container: HTMLElement;

const requests = () =>
  fakeApi.calls.filter(({ method }) => method === "documents.apply");

/** Draws the inspector on a page of these components, the first selected. */
const design = (
  ...instances: readonly [component: string, props: Record<string, JsonValue>][]
) => {
  const children = instances.map(([component, props], i) => ({
    component,
    from: SYSTEM_FROM,
    id: `c_${i}`,
    props,
    type: "instance",
  }));
  act(() => {
    useDocuments.setState({
      canvas: "main",
      docs: {
        [HOME]: {
          doc: HOME,
          hash: `${HOME}@0`,
          root: { children, id: "home", type: "page" } as DesignNode,
        },
      },
    });
    select({ frame: HOME, nodeId: "c_0" });
  });
};

/** The props of each instance of the page, as the document has them. */
const propsNow = () => {
  const root = useDocuments.getState().docs[HOME]?.root as DesignNode & {
    children: InstanceNode[];
  };
  return root.children.map((node) => node.props);
};

const field = (name: string) => {
  const found = container.querySelector<HTMLInputElement>(
    `input[aria-label="${name}"]`
  );
  if (!found) {
    throw new Error(`no field ${name}`);
  }
  return found;
};

const rename = async (name: string, text: string) => {
  act(() => {
    field(name).focus();
    typed(field(name), text);
    field(name).blur();
  });
  await settled();
};

const details = (row: number, list = "items") =>
  field(`${list} ${row}`)
    .closest("[data-row]")
    ?.querySelector<HTMLElement>('[aria-label^="Details of "]') ?? null;

const openDetails = async (row: number, list?: string) => {
  act(() => field(`${list ?? "items"} ${row}`).focus());
  await act(() => {
    details(row, list)?.click();
    return settled();
  });
};

/** Types in a field of the details that are open, and leaves it by Enter. */
const say = async (name: string, text: string) => {
  const input = document.querySelector<HTMLInputElement>(
    `input[aria-label="${name}"], textarea[aria-label="${name}"]`
  );
  if (!input) {
    throw new Error(`no detail ${name}`);
  }
  await act(() => {
    input.focus();
    typed(input, text);
    return settled();
  });
  await act(() => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "Enter",
      })
    );
    input.blur();
    return settled();
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  fakeApi.reset();
  fakeApi.respond(
    "documents.apply",
    ({ edits }: { edits: readonly { ops: readonly DocOp[] }[] }) => {
      const { root } = useDocuments.getState().docs[HOME] ?? {};
      const applied = applyOps(
        root as DesignNode,
        edits.flatMap(({ ops }) => ops),
        { canvas: false, next: () => "n" }
      );
      const hash = `${HOME}@${requests().length}`;
      return {
        changes: [{ doc: HOME, hash, root: applied.root }],
        created: [],
      };
    }
  );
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
  useComponents.setState({ catalogue: catalogueOf([]), components: [] });
  useEditor.setState(initialEditor, true);
  useEditor.setState({
    canvas: "main",
    frames: {
      [HOME]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 0 },
    },
    workspace: "design",
  });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  act(() => mounted.render(<Inspector />));
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a component's list edited in the inspector (ADR 0015)", () => {
  it.each<{
    component: string;
    gives: Record<string, JsonValue>;
    has: Record<string, JsonValue>;
    row: number;
  }>([
    {
      component: "NavigationMenu",
      gives: {
        current: "Guides",
        items: ["Product:", "-", { href: "/docs", label: "Guides" }],
      },
      has: {
        current: "Docs",
        items: ["Product:", "-", { href: "/docs", label: "Docs" }],
      },
      row: 3,
    },
    {
      component: "Command",
      gives: { items: ["Pages:", { label: "Guides", shortcut: "⌘D" }] },
      has: { items: ["Pages:", { label: "Docs", shortcut: "⌘D" }] },
      row: 2,
    },
    {
      component: "Stepper",
      gives: {
        items: [{ description: "Read", label: "Guides" }],
        value: "Guides",
      },
      has: { items: [{ description: "Read", label: "Docs" }], value: "Docs" },
      row: 1,
    },
    {
      component: "RadioGroup",
      gives: { items: ["Guides", "Blog"], value: "Guides" },
      has: { items: ["Docs", "Blog"], value: "Docs" },
      row: 1,
    },
  ])(
    "renames an item of a $component in the document, in one step",
    async ({ component, has, row, gives }) => {
      design([component, has]);
      await rename(`items ${row}`, "Guides");
      expect(propsNow()).toEqual([gives]);
      expect(requests()).toHaveLength(1);
    }
  );

  it("moves an item dragged by its grip above another", async () => {
    design(["Stepper", { items: ["Account", "Address", "Payment"] }]);
    const line = (place: number) =>
      field(`items ${place}`).closest("[data-row]") as HTMLElement;
    const first = line(1);
    const last = line(3);
    vi.spyOn(first, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 200, 28)
    );
    vi.spyOn(document, "elementFromPoint").mockReturnValue(first);
    const at = { bubbles: true, buttons: 1, clientX: 5, pointerId: 1 };
    act(() => {
      last.dispatchEvent(
        new PointerEvent("pointerdown", { ...at, clientY: 74 })
      );
      document.dispatchEvent(
        new PointerEvent("pointermove", { ...at, clientY: 4 })
      );
    });
    await settled();
    act(() => {
      document.dispatchEvent(
        new PointerEvent("pointerup", { ...at, buttons: 0, clientY: 4 })
      );
    });
    await settled();
    expect(propsNow()).toEqual([{ items: ["Payment", "Account", "Address"] }]);
  });

  it("is not there to be edited over for two instances whose lists differ", () => {
    design(["Select", { items: ["Free"] }], ["Select", { items: ["Pro"] }]);
    act(() => toggleSelected({ frame: HOME, nodeId: "c_1" }));
    expect(container.textContent).toContain("Mixed");
    expect(container.querySelector("[data-item-field]")).toBeNull();
  });

  it("does not offer the options on to be picked for two instances that differ", () => {
    const items = ["Bold", "Italic"];
    design(
      ["ToggleGroup", { items, value: ["Bold"] }],
      ["ToggleGroup", { items, value: ["Italic"] }]
    );
    act(() => toggleSelected({ frame: HOME, nodeId: "c_1" }));
    expect(container.textContent).toContain("Mixed");
    expect(container.querySelector('[aria-label^="value:"]')).toBeNull();
  });

  it("picks an option for each instance as it takes one or several", async () => {
    const has = { items: ["Bold", "Italic"], value: ["Bold"] };
    design(["ToggleGroup", has], ["ToggleGroup", { ...has, multiple: true }]);
    act(() => toggleSelected({ frame: HOME, nodeId: "c_1" }));
    await press(container.querySelector('[aria-label="value: Bold"]'));
    await act(() => {
      document
        .querySelectorAll<HTMLElement>("[role=menuitemcheckbox]")[1]
        ?.click();
      return settled();
    });
    expect(propsNow().map((props) => props?.value)).toEqual([
      ["Italic"],
      ["Bold", "Italic"],
    ]);
  });

  it.each<{
    component: string;
    detail: string;
    gives: JsonValue;
    has: JsonValue;
    text: string;
  }>([
    {
      component: "NavigationMenu",
      detail: "Goes to",
      gives: { href: "https://example.com", label: "Docs" },
      has: "Docs",
      text: "https://example.com",
    },
    {
      component: "Command",
      detail: "Keys",
      gives: { label: "Docs", shortcut: "⌘D" },
      has: "Docs",
      text: "⌘D",
    },
    {
      component: "Stepper",
      detail: "Description",
      gives: { description: "Read them", label: "Docs" },
      has: "Docs",
      text: "Read them",
    },
    {
      component: "Waterfall",
      detail: "Duration",
      gives: { duration: 250, label: "Docs", start: 10 },
      has: { duration: 100, label: "Docs", start: 10 },
      text: "250",
    },
  ])(
    "sets what an item of a $component says besides its label, in one step",
    async ({ component, detail, gives, has, text }) => {
      design([component, { items: ["Home", has] }]);
      await openDetails(2);
      await say(detail, text);
      expect(propsNow()).toEqual([{ items: ["Home", gives] }]);
      expect(requests()).toHaveLength(1);
    }
  );

  it("tells apart the details of two items that say the same", () => {
    design([
      "NavigationMenu",
      {
        items: [
          { href: "/guides", label: "Docs" },
          { href: "/api", label: "Docs" },
        ],
      },
    ]);
    expect(
      [1, 2].map((row) => details(row)?.getAttribute("aria-label"))
    ).toEqual(["Details of items 1", "Details of items 2"]);
  });

  it("links an item to the page picked by its name", async () => {
    design(["NavigationMenu", { items: ["Home", "Docs"] }]);
    await openDetails(1);
    await say("Goes to", "home");
    expect(propsNow()).toEqual([
      { items: [{ href: "/", label: "Home" }, "Docs"] },
    ]);
  });

  it("leaves an item its label alone once its detail is emptied", async () => {
    design(["Command", { items: [{ label: "Docs", shortcut: "⌘D" }] }]);
    await openDetails(1);
    await say("Keys", "");
    expect(propsNow()).toEqual([{ items: ["Docs"] }]);
  });

  it("sets when a Waterfall's mark is", async () => {
    design(["Waterfall", { items: ["Checkout"], marks: ["Paid"] }]);
    await openDetails(1, "marks");
    await say("Start", "710");
    expect(propsNow()).toEqual([
      { items: ["Checkout"], marks: [{ label: "Paid", start: 710 }] },
    ]);
  });

  it("offers no details for the items of a RadioGroup, nor for a heading", () => {
    design(["RadioGroup", { items: ["Free"] }]);
    act(() => field("items 1").focus());
    expect(details(1)).toBeNull();
    design(["Command", { items: ["Pages:"] }]);
    act(() => field("Heading, items 1").focus());
    expect(
      field("Heading, items 1")
        .closest("[data-row]")
        ?.querySelector('[aria-label^="Details of "]')
    ).toBeNull();
  });

  it("takes the options a ToggleGroup has on from its items", async () => {
    design([
      "ToggleGroup",
      { items: ["Bold", "Italic"], multiple: true, value: ["Bold"] },
    ]);
    await press(container.querySelector('[aria-label="value: Bold"]'));
    const choices = [
      ...document.querySelectorAll<HTMLElement>("[role=menuitemcheckbox]"),
    ];
    expect(choices.map((choice) => choice.textContent)).toEqual([
      "Bold",
      "Italic",
    ]);
    await act(() => {
      choices[1]?.click();
      return settled();
    });
    expect(propsNow()[0]?.value).toEqual(["Bold", "Italic"]);
  });
});
