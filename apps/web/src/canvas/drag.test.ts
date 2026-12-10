// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { ComponentMeta } from "@ultrapaint/contracts/catalogue";
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Rect } from "@ultrapaint/contracts/preview";
import { defaultSettings } from "@ultrapaint/contracts/settings";
import { catalogueOf } from "@ultrapaint/system-components/catalogue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  openBoard,
  setBoardSize,
  showBoards,
  useBoard,
} from "../state/board.ts";
import { useComponents } from "../state/components.ts";
import { editFrameAs, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useIsolation } from "../state/isolation.ts";
import { useProject } from "../state/project.ts";
import { select } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import {
  beginDrag,
  cancelDrag,
  dropAt,
  dropInside,
  endDrag,
  moveDrag,
  showDragPicture,
  useDrag,
} from "./drag.ts";
import { frameOf } from "./editor-frame.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const text = (id: string): DesignNode => ({
  id,
  role: "paragraph",
  text: id,
  type: "text",
});

const column = (id: string, children: DesignNode[]): DesignNode => ({
  children,
  id,
  type: "column",
});

const row = (id: string, children: DesignNode[]): DesignNode => ({
  children,
  id,
  type: "row",
});

const rect = (x: number, y: number, width = 100, height = 20): Rect => ({
  height,
  width,
  x,
  y,
});

/** The frame the drops happen in, at the canvas's origin. */
const frame = { height: 900, width: 1440, x: 0, y: 0 };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("dropInside", () => {
  const children = [text("a"), text("b")];
  const rects = { a: rect(0, 0), b: rect(0, 40) };
  const own = rect(0, 0, 100, 60);

  it("goes before the first child the pointer is above, in a column", () => {
    const drop = dropInside(
      "p1",
      column("list", children),
      own,
      children,
      rects,
      frame,
      10,
      45
    );
    expect(drop).toMatchObject({
      box: null,
      index: 1,
      line: { height: 0, width: 100, x: 0, y: 40 },
      parent: "list",
    });
  });

  it("goes after the last child below all of them", () => {
    const drop = dropInside(
      "p1",
      column("list", children),
      own,
      children,
      rects,
      frame,
      10,
      500
    );
    expect(drop).toMatchObject({
      index: 2,
      line: { height: 0, width: 100, x: 0, y: 60 },
    });
  });

  it("reads a row along its width", () => {
    const side = { a: rect(0, 0, 50, 20), b: rect(60, 0, 50, 20) };
    const drop = dropInside(
      "p1",
      row("bar", children),
      own,
      children,
      side,
      frame,
      70,
      500
    );
    expect(drop).toMatchObject({
      index: 1,
      line: { height: 20, width: 0, x: 60, y: 0 },
    });
  });

  it("outlines an empty container, with no line", () => {
    const drop = dropInside(
      "p1",
      column("empty", []),
      own,
      [],
      {},
      { ...frame, x: 100, y: 200 },
      0,
      0
    );
    expect(drop).toMatchObject({ box: own, index: 0, line: null });
  });
});

describe("dropAt", () => {
  const measured = (rects: Record<string, Rect>) =>
    vi.spyOn(frameOf("p1"), "measure").mockReturnValue(rects);

  const list = column("list", [text("a"), text("b"), text("c")]);
  const spotOf = (node: DesignNode, exclude: string | null = null) => ({
    exclude: exclude === null ? [] : [exclude],
    frame,
    frameId: "p1",
    node,
    parent: list,
    vectors: false,
  });

  it("drops beside a node that holds nothing, on the side the pointer is", () => {
    measured({ a: rect(0, 0), b: rect(0, 20), c: rect(0, 40) });
    expect(dropAt(spotOf(text("b")), 10, 22)).toMatchObject({
      index: 1,
      parent: "list",
    });
    expect(dropAt(spotOf(text("b")), 10, 38)).toMatchObject({
      index: 2,
      parent: "list",
    });
  });

  it("drops beside a container near its edges and inside it in its middle", () => {
    const inner = column("inner", [text("x")]);
    const parent = column("outer", [text("a"), inner]);
    measured({ a: rect(0, 0), inner: rect(0, 20, 100, 100), x: rect(0, 30) });
    const spot = { ...spotOf(inner), parent };
    expect(dropAt(spot, 10, 22)).toMatchObject({
      index: 1,
      parent: "outer",
    });
    expect(dropAt(spot, 10, 80)).toMatchObject({
      index: 1,
      parent: "inner",
    });
  });

  it("leaves the dragged node out of the places to drop", () => {
    measured({ a: rect(0, 0), c: rect(0, 40) });
    // "b" is the one dragged: after "c" is index 2 of what is left.
    expect(dropAt(spotOf(text("c"), "b"), 10, 58)).toMatchObject({
      index: 2,
      parent: "list",
    });
  });

  describe("over an instance", () => {
    afterEach(() => {
      useComponents.setState({ catalogue: catalogueOf([]) });
    });

    /** An instance of `component`, empty, between "a" and "c". */
    const among = (instance: DesignNode) => ({
      ...spotOf(instance),
      parent: column("list", [text("a"), instance, text("c")]),
    });
    const card: DesignNode = {
      component: "Card",
      from: "@ultrapaint/system",
      id: "card",
      type: "instance",
    };

    it("drops into a component with a default slot, a Card, in its middle", () => {
      measured({ a: rect(0, 0), c: rect(0, 120), card: rect(0, 20, 100, 100) });
      // Named in no slot, the node dropped fills the card's default one.
      expect(dropAt(among(card), 10, 70)).toMatchObject({
        box: rect(0, 20, 100, 100),
        index: 0,
        parent: "card",
      });
      // Near its edges, beside it.
      expect(dropAt(among(card), 10, 22)).toMatchObject({
        index: 1,
        parent: "list",
      });
    });

    it("drops only beside a component whose slots are all named", () => {
      const named: ComponentMeta = {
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
      useComponents.setState({ catalogue: [...catalogueOf([]), named] });
      const plan: DesignNode = {
        component: "Plan",
        from: "#app",
        id: "plan",
        type: "instance",
      };
      measured({ a: rect(0, 0), c: rect(0, 120), plan: rect(0, 20, 100, 100) });
      expect(dropAt(among(plan), 10, 60)).toMatchObject({
        index: 1,
        parent: "list",
      });
      expect(dropAt(among(plan), 10, 80)).toMatchObject({
        index: 2,
        parent: "list",
      });
    });
  });

  it("offers nothing for a node the preview did not measure, or a lone leaf", () => {
    measured({});
    expect(dropAt(spotOf(text("b")), 10, 22)).toBeNull();
    measured({ a: rect(0, 0) });
    expect(dropAt({ ...spotOf(text("a")), parent: null }, 10, 5)).toBeNull();
  });
});

describe("a drop among a combined vector's shapes (ADR 0027)", () => {
  const shape = (id: string, x: number): DesignNode => ({
    height: 100,
    id,
    paths: [{ d: "M0 0L100 0L100 100Z" }],
    type: "vector",
    width: 100,
    x,
    y: 0,
  });
  const combined: DesignNode = {
    children: [shape("a", 0), shape("b", 60)],
    combine: "subtract",
    height: 100,
    id: "mark",
    type: "vector",
    width: 160,
  };
  const over = (vectors: boolean) => ({
    exclude: ["a"],
    frame: { ...frame, x: 1000, y: 500 },
    frameId: "p1",
    node: shape("b", 60),
    parent: combined,
    vectors,
  });

  it("places a shape moved among them where it is let go, as a group places its layers", () => {
    vi.spyOn(frameOf("p1"), "measure").mockReturnValue({
      b: rect(60, 0, 100, 100),
      mark: rect(0, 0, 160, 100),
    });
    expect(dropAt(over(true), 1100, 550)).toMatchObject({
      group: { origin: { x: 1000, y: 500 } },
      index: 0,
      parent: "mark",
    });
  });

  it("places a shape let go over the combined vector itself, as a group does", () => {
    vi.spyOn(frameOf("p1"), "measure").mockReturnValue({
      mark: rect(0, 0, 160, 100),
    });
    expect(
      dropAt({ ...over(true), node: combined, parent: null }, 1100, 550)
    ).toMatchObject({ group: { origin: { x: 1000, y: 500 } }, parent: "mark" });
    expect(
      dropAt({ ...over(false), node: combined, parent: null }, 1100, 550)
    ).toBeNull();
  });

  it("takes nothing among them but vectors", () => {
    vi.spyOn(frameOf("p1"), "measure").mockReturnValue({
      b: rect(60, 0, 100, 100),
      mark: rect(0, 0, 160, 100),
    });
    expect(dropAt(over(false), 1100, 550)).toBeNull();
  });
});

describe("a drop in a group (ADR 0009)", () => {
  const measured = (rects: Record<string, Rect>) =>
    vi.spyOn(frameOf("p1"), "measure").mockReturnValue(rects);
  const badge = { ...text("badge"), x: 40, y: 10 } as DesignNode;
  const group = (height?: number, children = [text("a"), badge]): DesignNode =>
    ({
      children,
      id: "card",
      type: "group",
      ...(height !== undefined && { height }),
    }) as DesignNode;
  const spot = (
    node: DesignNode,
    parent: DesignNode | null,
    exclude: string | null = null
  ) => ({
    exclude: exclude === null ? [] : [exclude],
    frame: { ...frame, x: 1000, y: 500 },
    frameId: "p1",
    node,
    parent,
    vectors: false,
  });

  it("places what lands beside a group's child in the group, outlined, at no line", () => {
    measured({
      a: rect(0, 0),
      badge: rect(40, 10),
      card: rect(20, 30, 300, 200),
    });
    const card = group(200);
    expect(dropAt(spot(text("a"), card), 1030, 535)).toEqual({
      box: rect(1020, 530, 300, 200),
      frame: "p1",
      group: { origin: { x: 1020, y: 530 } },
      index: 2,
      kind: "into",
      line: null,
      parent: "card",
    });
  });

  it("places what lands on the group itself, a child moved within it keeping its place among the others", () => {
    measured({ a: rect(0, 0), card: rect(20, 30, 300, 200) });
    expect(dropAt(spot(group(200), null, "badge"), 1100, 600)).toMatchObject({
      index: 1,
      line: null,
      parent: "card",
    });
  });

  it("places from inside the group's border, where a position starts", () => {
    measured({ a: rect(0, 0), card: rect(20, 30, 300, 200) });
    const bordered = {
      ...group(200),
      border: { left: { width: 4 }, style: "solid", top: { width: 2 } },
    } as DesignNode;
    expect(dropAt(spot(bordered, null), 1100, 600)).toMatchObject({
      group: { origin: { x: 1024, y: 532 } },
    });
  });

  it("keeps the height a group is drawn at when it has none and holds no placed child yet", () => {
    measured({ a: rect(0, 0), card: rect(20, 30, 300, 20) });
    const stacked = group(undefined, [text("a")]);
    expect(dropAt(spot(stacked, null), 1100, 540)).toMatchObject({
      group: { keptHeight: 20, origin: { x: 1020, y: 530 } },
    });
    measured({
      a: rect(0, 0),
      badge: rect(40, 10),
      card: rect(20, 30, 300, 60),
    });
    // Its placed badge keeps it from collapsing: nothing to keep.
    expect(dropAt(spot(group(), null), 1100, 540)).toMatchObject({
      group: { origin: { x: 1020, y: 530 } },
    });
    expect(dropAt(spot(group(), null), 1100, 540)).not.toHaveProperty(
      "group.keptHeight"
    );
  });
});

describe("a node dragged out of an app component's tree on its board (ADR 0016)", () => {
  const price = text("price");
  /** Plan's board, its tree edited in place there. */
  const BOARD = "board:library/Plan/component";

  it("lands nowhere on the board view's ground, which is no document", async () => {
    fakeApi.reset();
    fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
    // No component edited in place: neither its isolation nor the frame its edits went to.
    editFrameAs(null);
    useIsolation.setState({ isolated: null });
    useComponents.setState({
      components: [
        {
          name: "Plan",
          origin: "app",
          properties: [],
          slots: [],
          tree: { children: [price], id: "plan-root", type: "column" },
          version: 1,
        } as never,
      ],
    });
    useEditor.setState({ canvas: "main", workspace: "design" });
    openBoard({ item: "Plan", view: "library" }, "none");
    showBoards([BOARD], "column");
    setBoardSize(BOARD, { height: 300, width: 400 });
    useEditor.setState({ view: { x: 0, y: 0, zoom: 1 } });
    select({ frame: BOARD, nodeId: "price" });
    beginDrag(
      { frame: BOARD, kind: "node", node: price, rect: rect(10, 10) },
      20,
      20,
      false
    );
    // Off the board, over the dotted ground.
    moveDrag(2000, 2000, false);
    expect(useDrag.getState().drop).toBeNull();
    await endDrag();
    expect(fakeApi.calls.map((c) => c.method)).not.toContain("documents.apply");
    useBoard.setState({ open: null });
  });
});

describe("a Library drag's picture (ADR 0016)", () => {
  const initialProject = useProject.getState();
  afterEach(() => {
    cancelDrag();
    useProject.setState(initialProject, true);
  });

  const picture = { height: 40, src: "data:image/png;base64,", width: 120 };

  it("is held by its middle once drawn", () => {
    beginDrag({ kind: "new", name: "Card" }, 0, 0, false);
    expect(useDrag.getState().picture).toBeNull();
    showDragPicture("Card", picture);
    expect(useDrag.getState()).toMatchObject({
      grab: { x: 60, y: 20 },
      picture,
    });
  });

  it("lands on the canvas where it is drawn, its middle under the pointer", async () => {
    fakeApi.reset();
    fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
    useProject.setState({
      info: { ...initialProject.info, configured: true },
      settings: defaultSettings("/repo"),
    });
    useEditor.setState({
      canvas: "main",
      view: { x: 0, y: 0, zoom: 1 },
      workspace: "design",
    });
    const card: DesignNode = {
      component: "Card",
      from: "#app",
      id: "n1",
      type: "instance",
    };
    beginDrag({ kind: "new", name: "Card" }, 0, 0, false);
    showDragPicture("Card", picture);
    // Off the grid, over the ground, where nothing else is.
    moveDrag(300, 200, false, true);
    expect(useDrag.getState().drop).toEqual({ kind: "canvas" });
    await endDrag(card);
    const apply = fakeApi.calls.find((c) => c.method === "documents.apply");
    expect(JSON.stringify(apply?.input)).toContain('"x":240,"y":180');
  });

  it("is not given to a drag of another component", () => {
    beginDrag({ kind: "new", name: "Badge" }, 0, 0, false);
    showDragPicture("Card", picture);
    expect(useDrag.getState().picture).toBeNull();
  });

  it("is not given to a drag that has ended", () => {
    beginDrag({ kind: "new", name: "Badge" }, 0, 0, false);
    cancelDrag();
    showDragPicture("Badge", picture);
    expect(useDrag.getState().picture).toBeNull();
  });

  it("is not kept for the next drag", () => {
    beginDrag({ kind: "new", name: "Badge" }, 0, 0, false);
    showDragPicture("Badge", picture);
    cancelDrag();
    beginDrag({ kind: "new", name: "Badge" }, 0, 0, false);
    expect(useDrag.getState().picture).toBeNull();
  });
});

describe("a Library drag with Alt held swaps an instance (ADR 0015)", () => {
  const HOME = "home.page.json";
  const initial = {
    components: useComponents.getState(),
    documents: useDocuments.getState(),
    editor: useEditor.getState(),
    project: useProject.getState(),
  };
  const shell = {
    name: "Shell",
    origin: "app",
    properties: [],
    slots: [],
    tree: {
      children: [
        {
          component: "Button",
          from: "@ultrapaint/system",
          id: "cta",
          type: "instance",
        },
      ],
      id: "shell-root",
      type: "column",
    },
    version: 1,
  };
  const save: DesignNode = {
    component: "Button",
    from: "@ultrapaint/system",
    id: "save",
    text: "Save",
    type: "instance",
  };
  const badge: DesignNode = {
    component: "Badge",
    from: "@ultrapaint/system",
    id: "new",
    text: "Badge",
    type: "instance",
  };

  /** The pointer over these ids, outermost first, each measured at the frame's corner. */
  const over = (chain: string[]) => {
    vi.spyOn(frameOf(HOME), "hitTest").mockReturnValue(chain);
    vi.spyOn(frameOf(HOME), "measure").mockReturnValue(
      Object.fromEntries(chain.map((id) => [id, rect(0, 0, 100, 40)]))
    );
  };

  /** Drags Badge from the Library to the frame's middle, Alt and ⌘/Ctrl as given. */
  const dragBadge = (alt: boolean, deep = false) => {
    beginDrag(
      { from: "@ultrapaint/system", kind: "new", name: "Badge" },
      0,
      0,
      false
    );
    moveDrag(50, 20, alt, deep);
    return useDrag.getState().drop;
  };

  beforeEach(() => {
    fakeApi.reset();
    fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
    useProject.setState({
      info: { ...initial.project.info, configured: true },
      settings: defaultSettings("/repo"),
    });
    useComponents.setState({
      catalogue: catalogueOf([shell as never]),
      components: [shell as never],
    });
    useEditor.setState({
      canvas: "main",
      frames: {
        [HOME]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 0 },
      },
      view: { x: 0, y: 0, zoom: 1 },
      workspace: "design",
    });
    useDocuments.setState({
      canvas: "main",
      docs: {
        [HOME]: {
          doc: HOME,
          hash: "h",
          root: {
            children: [
              save,
              text("note"),
              { component: "Shell", from: "#app", id: "a", type: "instance" },
            ],
            id: "home",
            type: "page",
          },
        },
      },
      loaded: true,
    });
  });

  afterEach(() => {
    cancelDrag();
    useComponents.setState(initial.components, true);
    useDocuments.setState(initial.documents, true);
    useEditor.setState(initial.editor, true);
    useProject.setState(initial.project, true);
  });

  it("outlines the instance under the pointer to be swapped", () => {
    over(["home", "save"]);
    expect(dragBadge(true)).toEqual({
      frame: HOME,
      kind: "swap",
      nodeId: "save",
      rect: rect(0, 0, 100, 40),
    });
  });

  it("inserts as before without Alt", () => {
    over(["home", "save"]);
    expect(dragBadge(false)?.kind).toBe("into");
  });

  it("inserts as before once Alt is let go mid-drag", () => {
    over(["home", "save"]);
    dragBadge(true);
    moveDrag(50, 20, false);
    expect(useDrag.getState().drop?.kind).toBe("into");
  });

  it("inserts as before for a drag that says no component, from another window", () => {
    over(["home", "save"]);
    beginDrag({ kind: "new", name: "Badge" }, 0, 0, false);
    moveDrag(50, 20, true);
    expect(useDrag.getState().drop?.kind).toBe("into");
  });

  it("inserts as before over what is no instance", () => {
    over(["home", "note"]);
    expect(dragBadge(true)?.kind).toBe("into");
  });

  it("offers no swap of an instance for its own component", () => {
    over(["home", "save"]);
    beginDrag(
      { from: "@ultrapaint/system", kind: "new", name: "Button" },
      0,
      0,
      false
    );
    moveDrag(50, 20, true);
    expect(useDrag.getState().drop?.kind).not.toBe("swap");
  });

  it("swaps the page's instance, not its layer, with Alt alone", () => {
    over(["home", "a", "a/shell-root", "a/cta"]);
    expect(dragBadge(true)).toMatchObject({ kind: "swap", nodeId: "a" });
  });

  it("swaps the innermost instance, a layer of another, with Alt and ⌘/Ctrl", () => {
    over(["home", "a", "a/shell-root", "a/cta"]);
    expect(dragBadge(true, true)).toMatchObject({
      kind: "swap",
      nodeId: "a/cta",
    });
  });

  it("replaces the instance where it is let go, keeping its id", async () => {
    over(["home", "save"]);
    dragBadge(true);
    await endDrag(badge);
    const apply = fakeApi.calls.find((c) => c.method === "documents.apply");
    expect(apply?.input).toMatchObject({
      edits: [
        {
          doc: HOME,
          ops: [
            {
              ids: ["save"],
              node: { component: "Badge", id: "save", text: "Save" },
              op: "replace",
            },
          ],
        },
      ],
    });
  });
});
