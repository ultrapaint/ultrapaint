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
import { settled } from "@ultrapaint/system-components/testing/controls";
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
});
