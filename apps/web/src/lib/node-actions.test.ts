import "../testing/fake-browser.ts";
import type { JsonValue } from "@ultrapaint/contracts/base";
import {
  componentDocOf,
  SYSTEM_FROM,
} from "@ultrapaint/contracts/component-names";
import type {
  AppliedChanges,
  ApplyInput,
  DesignNode,
  DocumentState,
  InstanceNode,
} from "@ultrapaint/contracts/document";
import { applyOps } from "@ultrapaint/design-document/ops";
import {
  canvasDocOf,
  canvasOfDoc,
  walk,
} from "@ultrapaint/design-document/tree";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { endDrag, useDrag } from "../canvas/drag.ts";
import { useCanvasPicks } from "../state/canvas-picks.ts";
import { useComponents } from "../state/components.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { select, selectMany } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { pasteInto } from "./clipboard.ts";
import {
  combineSelection,
  deleteSelection,
  detachInstances,
  duplicateSelection,
  insertNodesAt,
  moveNode,
  moveNodes,
  placeSelection,
  resetAt,
  setField,
  setHidden,
  setPropsOfSelection,
  showBy,
  updateNodes,
  updateSelection,
  wrapSelection,
} from "./node-actions.ts";
import { ALIGN, CASE, LINES, TEXT_WRAP } from "./node-fields.ts";
import { spacingOf } from "./sides.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const HOME = "home.page.json";
const ABOUT = "about.page.json";
/** A view of the home page at 800 px: `md`, of the default breakpoints. */
const TABLET = `${HOME}#tablet`;
/** A view of the home page at 390 px: below the first breakpoint, the base. */
const PHONE = `${HOME}#phone`;
const CANVAS = canvasDocOf("main");

const text = (id: string, extra: Partial<DesignNode> = {}): DesignNode =>
  ({ id, role: "paragraph", text: id, type: "text", ...extra }) as DesignNode;

const column = (id: string, children: DesignNode[]): DesignNode => ({
  children,
  id,
  type: "column",
});

const stateOf = (doc: string, root: DesignNode): DocumentState => ({
  doc,
  hash: `${doc}@0`,
  root,
});

let ids = 0;
/** Each state the fake server answers with has a hash of its own. */
let versions = 0;

/** The server's side of `documents.apply`: the operations applied to the documents the editor has. */
const serve = () =>
  fakeApi.respond("documents.apply", (input: ApplyInput): AppliedChanges => {
    const states = new Map<string, DocumentState>();
    const created: string[] = [];
    for (const { doc, ops } of input.edits) {
      const before = states.get(doc) ?? useDocuments.getState().docs[doc];
      if (!before?.root) {
        throw new Error(`no document ${doc}`);
      }
      const applied = applyOps(before.root, ops, {
        canvas: canvasOfDoc(doc) !== null,
        next: (prefix = "n") => {
          ids += 1;
          return `${prefix}_${ids}`;
        },
      });
      created.push(...applied.created);
      versions += 1;
      states.set(doc, { doc, hash: `${doc}@${versions}`, root: applied.root });
    }
    return { changes: [...states.values()], created };
  });

/** The requests sent to the server to change documents: one each is one undo step. */
const applied = () =>
  fakeApi.calls
    .filter((c) => c.method === "documents.apply")
    .map((c) => c.input as ApplyInput);

const selected = () => {
  const { also, selection } = useEditor.getState();
  return selection ? [selection, ...also] : [];
};

const initial = useEditor.getState();
const initialComponents = useComponents.getState();

beforeEach(() => {
  fakeApi.reset();
  serve();
  useProject.setState({
    canvases: [{ home: "/", id: "main", name: "Main" }],
    info: {
      configured: true,
      storage: { mode: "managed" },
    },
    pages: [],
  });
  useComponents.setState(initialComponents, true);
  useEditor.setState(initial, true);
  useEditor.setState({
    canvas: "main",
    frames: {
      [ABOUT]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 1200 },
      [HOME]: {
        height: 900,
        preset: "desktop",
        views: [
          { height: 900, id: "tablet", width: 800, x: 1600, y: 0 },
          { height: 900, id: "phone", width: 390, x: 2500, y: 0 },
        ],
        width: 1440,
        x: 0,
        y: 0,
      },
      [PHONE]: { height: 900, preset: "custom", width: 390, x: 2500, y: 0 },
      [TABLET]: { height: 900, preset: "custom", width: 800, x: 1600, y: 0 },
    },
  });
  useDocuments.setState({
    canvas: "main",
    docs: {
      [ABOUT]: stateOf(ABOUT, {
        children: [text("intro")],
        id: "about",
        type: "page",
      }),
      [CANVAS]: stateOf(CANVAS, {
        children: [{ ...text("note"), x: 2000, y: 1500 }],
        id: "canvas",
        type: "group",
      }),
      [HOME]: stateOf(HOME, {
        children: [
          column("hero", [text("title"), text("lede")]),
          column("list", [text("a", { at: { md: { hidden: true } } })]),
        ],
        id: "home",
        type: "page",
      }),
    },
    loaded: true,
  });
});

describe("a layer of an instance edited in a view (ADR 0015)", () => {
  it("keeps its value at the breakpoint, though the level below has it: the main's would show", async () => {
    useComponents.setState({
      components: [
        {
          name: "Promo",
          origin: "app",
          properties: [],
          slots: [],
          tree: {
            children: [text("sale", { at: { md: { align: "center" } } })],
            id: "p-root",
            type: "column",
          },
          version: 1,
        },
      ],
    });
    const home = useDocuments.getState().docs[HOME];
    useDocuments.setState({
      docs: {
        ...useDocuments.getState().docs,
        [HOME]: stateOf(HOME, {
          ...(home?.root as DesignNode & { children: DesignNode[] }),
          children: [
            { component: "Promo", from: "#app", id: "promo", type: "instance" },
          ],
        } as DesignNode),
      },
    });
    select({ frame: TABLET, nodeId: "promo/sale" });
    await setField(ALIGN, "start");
    expect(applied().at(-1)?.edits[0]?.ops).toEqual([
      { at: "md", id: "promo/sale", op: "update", set: { align: "start" } },
    ]);
  });
});

describe("a nested instance's prop edited in a view (ADR 0015)", () => {
  it("keeps its value at the breakpoint, though the level below has it", async () => {
    useComponents.setState({
      components: [
        {
          name: "Badge",
          origin: "app",
          properties: [
            {
              default: "small",
              kind: "choice",
              members: ["small", "large"],
              name: "size",
            },
          ],
          slots: [],
          tree: { children: [], id: "b-root", type: "row" },
          version: 1,
        },
        {
          name: "Promo",
          origin: "app",
          properties: [],
          slots: [],
          tree: {
            children: [
              {
                at: { md: { props: { size: "large" } } },
                component: "Badge",
                from: "#app",
                id: "badge",
                props: { size: "small" },
                type: "instance",
              } as DesignNode,
            ],
            id: "p-root",
            type: "column",
          },
          version: 1,
        },
      ],
    });
    const home = useDocuments.getState().docs[HOME];
    useDocuments.setState({
      docs: {
        ...useDocuments.getState().docs,
        [HOME]: stateOf(HOME, {
          ...(home?.root as DesignNode & { children: DesignNode[] }),
          children: [
            { component: "Promo", from: "#app", id: "promo", type: "instance" },
          ],
        } as DesignNode),
      },
    });
    select({ frame: TABLET, nodeId: "promo/badge" });
    await setPropsOfSelection(() => ({ size: "small" }));
    expect(applied().at(-1)?.edits[0]?.ops).toEqual([
      { at: "md", id: "promo/badge", op: "setProps", props: { size: "small" } },
    ]);
  });
});

describe("a prop worked out from the instance's own (ADR 0015)", () => {
  const counting = (id: string, props: Record<string, number>): DesignNode => ({
    component: "Stepper",
    from: SYSTEM_FROM,
    id,
    props,
    type: "instance",
  });
  const more = ({ value }: { value?: JsonValue }) => ({
    value: Number(value) + 1,
  });
  const propsNow = () => {
    const root = useDocuments.getState().docs[ABOUT]?.root as DesignNode & {
      children: InstanceNode[];
    };
    return root.children.map(({ props }) => props);
  };

  beforeEach(() => {
    useDocuments.setState({
      docs: {
        [ABOUT]: stateOf(ABOUT, {
          children: [
            counting("one", { value: 1 }),
            counting("ten", { value: 10 }),
          ],
          id: "about",
          type: "page",
        }),
      },
    });
  });

  it("is each one's of several selected, in one step", async () => {
    selectMany([
      { frame: ABOUT, nodeId: "one" },
      { frame: ABOUT, nodeId: "ten" },
    ]);
    await setPropsOfSelection(more);
    expect(propsNow()).toEqual([{ value: 2 }, { value: 11 }]);
    expect(applied()).toHaveLength(1);
  });

  it("is worked out from what the change before it left, made before that one landed", async () => {
    select({ frame: ABOUT, nodeId: "one" });
    setPropsOfSelection(more);
    const second = setPropsOfSelection(more);
    select({ frame: ABOUT, nodeId: "ten" });
    await second;
    expect(propsNow()).toEqual([{ value: 3 }, { value: 10 }]);
    expect(applied()).toHaveLength(2);
  });

  const showOnHome = (props: Record<string, JsonValue>) =>
    useDocuments.setState({
      docs: {
        [HOME]: stateOf(HOME, {
          children: [
            {
              component: "Stepper",
              from: SYSTEM_FROM,
              id: "steps",
              props,
              type: "instance",
            },
          ],
          id: "home",
          type: "page",
        }),
      },
    });
  const opsSent = () =>
    applied().flatMap(({ edits }) => edits.flatMap(({ ops }) => ops));

  it("lands at the breakpoint it was made at, whatever is selected by then", async () => {
    showOnHome({ value: 1 });
    select({ frame: TABLET, nodeId: "steps" });
    setPropsOfSelection(more);
    const second = setPropsOfSelection(more);
    select({ frame: HOME, nodeId: "steps" });
    await second;
    expect(opsSent().map((op) => "at" in op && op.at)).toEqual(["md", "md"]);
  });

  it("is empty at a breakpoint once emptied where the one below has it, and unset where none has", async () => {
    showOnHome({ items: ["Account"], value: "Account" });
    const emptied = () => ({ items: [], value: "" });
    select({ frame: TABLET, nodeId: "steps" });
    await setPropsOfSelection(emptied);
    expect(opsSent()).toEqual([
      {
        at: "md",
        id: "steps",
        op: "setProps",
        props: { items: [], value: "" },
      },
    ]);
    select({ frame: PHONE, nodeId: "steps" });
    await setPropsOfSelection(emptied);
    expect(opsSent().at(-1)).toEqual({
      id: "steps",
      op: "setProps",
      props: { items: null, value: null },
    });
  });

  it("sends nothing when there is nothing to set", async () => {
    select({ frame: ABOUT, nodeId: "one" });
    await setPropsOfSelection(() => ({}));
    expect(applied()).toEqual([]);
  });
});

describe("a field edited", () => {
  it("lands at the breakpoint of the view it is edited in, as one step", async () => {
    select({ frame: TABLET, nodeId: "hero" });
    await updateSelection({ gap: "$spacing-6" }, "Change gap");
    expect(applied()).toEqual([
      {
        edits: [
          {
            doc: HOME,
            ops: [
              {
                at: "md",
                id: "hero",
                op: "update",
                set: { gap: "$spacing-6" },
              },
            ],
          },
        ],
        label: "Change gap",
      },
    ]);
    expect(selected()).toEqual([{ frame: TABLET, nodeId: "hero" }]);
  });

  it("changes the node's own fields in a view in another theme at the page's width (ADR 0011)", async () => {
    useEditor.setState((s) => ({
      frames: {
        ...s.frames,
        [ABOUT]: {
          height: 900,
          preset: "desktop",
          views: [
            {
              height: 900,
              id: "dark",
              theme: "dark",
              width: 1440,
              x: 1520,
              y: 0,
            },
          ],
          width: 1440,
          x: 0,
          y: 1200,
        },
      },
    }));
    select({ frame: `${ABOUT}#dark`, nodeId: "intro" });
    await updateSelection({ gap: "$spacing-2" });
    expect(applied()[0]?.edits).toEqual([
      {
        doc: ABOUT,
        ops: [{ id: "intro", op: "update", set: { gap: "$spacing-2" } }],
      },
    ]);
  });

  it("changes the node's own fields in a view below the first breakpoint", async () => {
    select({ frame: PHONE, nodeId: "hero" });
    await updateSelection({ gap: "$spacing-2" });
    expect(applied()[0]?.edits).toEqual([
      {
        doc: HOME,
        ops: [{ id: "hero", op: "update", set: { gap: "$spacing-2" } }],
      },
    ]);
  });

  it("takes the override away when a field is set back to what it inherits", async () => {
    select({ frame: TABLET, nodeId: "a" });
    await updateSelection({ hidden: false });
    expect(applied()[0]?.edits[0]?.ops).toEqual([
      { at: "md", id: "a", op: "update", set: { hidden: null } },
    ]);
  });

  it("takes the override away when sides are set back to what they inherit, in whatever order", async () => {
    const padded = (padding: DesignNode["padding"]): DesignNode => ({
      at: { md: { padding: "$spacing-6" } },
      children: [],
      id: "padded",
      padding,
      type: "column",
    });
    useDocuments.setState((s) => ({
      docs: {
        ...s.docs,
        [HOME]: stateOf(HOME, {
          children: [padded({ bottom: "$spacing-2", top: "$spacing-4" })],
          id: "home",
          type: "page",
        }),
      },
    }));
    select({ frame: TABLET, nodeId: "padded" });
    // As the fields write them: the sides in CSS order, not the order the document is read in.
    await updateSelection({
      padding: spacingOf({ bottom: "$spacing-2", top: "$spacing-4" }),
    });
    expect(applied()[0]?.edits[0]?.ops).toEqual([
      { at: "md", id: "padded", op: "update", set: { padding: null } },
    ]);
  });

  it("edits a page without views where the value it shows comes from", async () => {
    useDocuments.setState((s) => ({
      docs: {
        ...s.docs,
        [ABOUT]: stateOf(ABOUT, {
          children: [
            {
              at: { lg: { gap: "$spacing-4" } },
              children: [],
              id: "box",
              type: "column",
            },
          ],
          id: "about",
          type: "page",
        }),
      },
    }));
    await updateNodes([{ frame: ABOUT, nodeId: "box" }], {
      gap: "$spacing-8",
      padding: "$spacing-2",
    });
    expect(applied()[0]?.edits[0]?.ops).toEqual([
      { at: "lg", id: "box", op: "update", set: { gap: "$spacing-8" } },
      { id: "box", op: "update", set: { padding: "$spacing-2" } },
    ]);
  });

  it("lands at the view the selection is in when the page's frame names the node", async () => {
    // The layers name pages, not views: a row's eye hides the node where it is being looked at.
    select({ frame: TABLET, nodeId: "title" });
    await setHidden(true, { frame: HOME, nodeId: "title" });
    expect(applied()[0]?.edits[0]?.ops).toEqual([
      { at: "md", id: "title", op: "update", set: { hidden: true } },
    ]);
  });

  it("sets every node selected in one request", async () => {
    selectMany([
      { frame: TABLET, nodeId: "title" },
      { frame: TABLET, nodeId: "lede" },
    ]);
    await updateSelection({ fontWeight: 700 }, "Change fontWeight");
    expect(applied()).toHaveLength(1);
    expect(applied()[0]?.edits[0]?.ops).toEqual([
      { at: "md", id: "title", op: "update", set: { fontWeight: 700 } },
      { at: "md", id: "lede", op: "update", set: { fontWeight: 700 } },
    ]);
  });

  it("aligns a text to the start where its view draws it, unset where nothing below differs", async () => {
    useDocuments.setState((s) => ({
      docs: {
        ...s.docs,
        [HOME]: stateOf(HOME, {
          children: [
            column("hero", [text("title", { align: "center" }), text("lede")]),
          ],
          id: "home",
          type: "page",
        }),
      },
    }));
    await setField(ALIGN, "start", [{ frame: TABLET, nodeId: "title" }]);
    await setField(ALIGN, "start", [{ frame: TABLET, nodeId: "lede" }]);
    await setField(ALIGN, "start", [{ frame: PHONE, nodeId: "title" }]);
    expect(applied().map((a) => [a.label, a.edits[0]?.ops])).toEqual([
      [
        "Align the text",
        [{ at: "md", id: "title", op: "update", set: { align: "start" } }],
      ],
      [
        "Align the text",
        [{ at: "md", id: "lede", op: "update", set: { align: null } }],
      ],
      ["Align the text", [{ id: "title", op: "update", set: { align: null } }]],
    ]);
  });

  it.each([
    [CASE, "none", { case: "upper" }, { case: "none" }],
    [TEXT_WRAP, "wrap", { textWrap: "balance" }, { textWrap: "wrap" }],
    [LINES, "all", { lines: 1 }, { lines: "all" }],
  ] as const)(
    "writes a text's %s default at a breakpoint over a base that sets another",
    async (field, value, base, set) => {
      useDocuments.setState((s) => ({
        docs: {
          ...s.docs,
          [HOME]: stateOf(HOME, {
            children: [column("hero", [text("title", base), text("lede")])],
            id: "home",
            type: "page",
          }),
        },
      }));
      await setField(field as never, value as never, [
        { frame: TABLET, nodeId: "title" },
      ]);
      await setField(field as never, value as never, [
        { frame: TABLET, nodeId: "lede" },
      ]);
      expect(applied().map((a) => a.edits[0]?.ops)).toEqual([
        [{ at: "md", id: "title", op: "update", set }],
        [
          {
            at: "md",
            id: "lede",
            op: "update",
            set: { [field.key]: null },
          },
        ],
      ]);
    }
  );

  it("types text in a view at its breakpoint, and resizes a node on the canvas in its own fields", async () => {
    await updateNodes([{ frame: TABLET, nodeId: "title" }], { text: "Hi" });
    await updateNodes(
      [{ frame: "node:note", nodeId: "note" }],
      { height: 40, width: 200, x: 2000, y: 1500 },
      "Resize"
    );
    expect(applied().map((a) => a.edits[0]?.ops)).toEqual([
      [{ at: "md", id: "title", op: "update", set: { text: "Hi" } }],
      [
        {
          id: "note",
          op: "update",
          set: { height: 40, width: 200, x: 2000, y: 1500 },
        },
      ],
    ]);
  });
});

describe("an edit that names its breakpoints", () => {
  it("resets a field at the breakpoint named, from any view", async () => {
    select({ frame: PHONE, nodeId: "a" });
    await resetAt({ frame: PHONE, nodeId: "a" }, "md", "hidden");
    expect(applied()[0]).toEqual({
      edits: [
        {
          doc: HOME,
          ops: [{ at: "md", id: "a", op: "update", set: { hidden: null } }],
        },
      ],
      label: "Reset hidden at md",
    });
  });

  it("shows a node by one rule, its own fields and its breakpoints' together", async () => {
    await showBy(
      { frame: TABLET, nodeId: "a" },
      { at: "lg", kind: "from" },
      "Show at from lg up"
    );
    const [op] = applied()[0]?.edits[0]?.ops ?? [];
    expect(op).toMatchObject({ id: "a", op: "update" });
    expect(op && "at" in op).toBe(false);
    const after = useDocuments.getState().docs[HOME]?.root;
    expect(JSON.stringify(after)).toContain('"lg":{"hidden":false}');
  });
});

describe("inserting", () => {
  it("pastes into the selected container, hidden below the view's breakpoint, and selects what landed", async () => {
    select({ frame: TABLET, nodeId: "list" });
    await pasteInto(undefined, [{ ...text("copy"), x: 10, y: 20 }]);
    expect(applied()).toEqual([
      {
        edits: [
          {
            doc: HOME,
            ops: [
              {
                node: {
                  ...text("copy"),
                  at: { md: { hidden: false } },
                  hidden: true,
                },
                op: "insert",
                parent: "list",
              },
            ],
          },
        ],
        label: "Paste",
      },
    ]);
    expect(selected()).toEqual([{ frame: TABLET, nodeId: "copy" }]);
  });

  it("puts nodes on the canvas one after the other, and selects as many as one frame shows", async () => {
    const created = await insertNodesAt(
      { at: { x: 100.4, y: 200 }, kind: "canvas" },
      [text("one"), text("two")],
      "Paste"
    );
    expect(created).toEqual(["one", "two"]);
    expect(applied()[0]?.edits).toEqual([
      {
        doc: CANVAS,
        ops: [
          {
            node: { ...text("one"), x: 100, y: 200 },
            op: "insert",
            parent: null,
          },
          {
            node: { ...text("two"), x: 124, y: 224 },
            op: "insert",
            parent: null,
          },
        ],
      },
    ]);
    expect(selected()).toEqual([{ frame: "node:one", nodeId: "one" }]);
  });

  it("selects what landed on the canvas though its document is still being read again", async () => {
    // The answer to an edit of a document being read again is left out: the read brings it.
    fakeApi.respond("documents.apply", () => ({
      changes: [],
      created: ["one"],
    }));
    await insertNodesAt({ at: { x: 0, y: 0 }, kind: "canvas" }, [text("one")]);
    expect(selected()).toEqual([{ frame: "node:one", nodeId: "one" }]);
  });

  it("selects nothing on another canvas opened before the insert is answered", async () => {
    const inserted = insertNodesAt({ at: { x: 0, y: 0 }, kind: "canvas" }, [
      text("one"),
    ]);
    useEditor.setState({ canvas: "other", selection: null });
    await inserted;
    expect(selected()).toEqual([]);
  });

  it("inserts in a page's own frame without views at the base", async () => {
    await insertNodesAt(
      { frame: ABOUT, index: 0, kind: "into", parent: "about" },
      [text("new")]
    );
    expect(applied()[0]).toEqual({
      edits: [
        {
          doc: ABOUT,
          ops: [{ index: 0, node: text("new"), op: "insert", parent: "about" }],
        },
      ],
      label: "Insert",
    });
    expect(selected()).toEqual([{ frame: ABOUT, nodeId: "new" }]);
  });
});

describe("moving", () => {
  it("moves several nodes together, in the order given, before the node the drop is before, as one step (ADR 0024)", async () => {
    useDocuments.setState((state) => ({
      docs: {
        ...state.docs,
        [HOME]: stateOf(HOME, {
          children: [
            column(
              "list",
              ["a", "b", "c", "d"].map((id) => text(id))
            ),
            text("lone"),
          ],
          id: "home",
          type: "page",
        }),
      },
    }));
    // Dropped between `b` and `d`, the nodes not moved: before `d`.
    await moveNodes(
      [
        { target: { frame: HOME, nodeId: "a" } },
        { target: { frame: HOME, nodeId: "c" } },
        { target: { frame: HOME, nodeId: "lone" } },
      ],
      { frame: HOME, index: 1, kind: "into", parent: "list" }
    );
    expect(applied()).toHaveLength(1);
    const list = useDocuments.getState().docs[HOME]?.root;
    expect(
      (list?.type === "page" ? list.children : [])?.map((n) =>
        "children" in n ? (n.children ?? []).map((c) => c.id) : n.id
      )
    ).toEqual([["b", "a", "c", "lone", "d"]]);
    expect(selected()).toEqual([
      { frame: HOME, nodeId: "a" },
      { frame: HOME, nodeId: "c" },
      { frame: HOME, nodeId: "lone" },
    ]);
  });

  it("moves within a page, at the breakpoint of no view, and selects it where it landed", async () => {
    await moveNode(
      { frame: HOME, nodeId: "lede" },
      { frame: TABLET, index: 0, kind: "into", parent: "list" }
    );
    expect(applied()).toEqual([
      {
        edits: [
          {
            doc: HOME,
            ops: [{ id: "lede", index: 0, op: "move", parent: "list" }],
          },
        ],
        label: "Move",
      },
    ]);
    expect(selected()).toEqual([{ frame: TABLET, nodeId: "lede" }]);
  });

  it("takes a node out of one page and puts it in another, as a Layers drop does", async () => {
    await moveNode(
      { frame: HOME, nodeId: "title" },
      { frame: ABOUT, index: 1, kind: "into", parent: "about" }
    );
    expect(applied()).toEqual([
      {
        edits: [
          { doc: HOME, ops: [{ id: "title", op: "remove" }] },
          {
            doc: ABOUT,
            ops: [
              { index: 1, node: text("title"), op: "insert", parent: "about" },
            ],
          },
        ],
        label: "Move",
      },
    ]);
    expect(selected()).toEqual([{ frame: ABOUT, nodeId: "title" }]);
  });

  it("moves a node onto the canvas where it was let go, selected in its own frame", async () => {
    await moveNode(
      { frame: HOME, nodeId: "title" },
      { at: { x: 30, y: 40 }, kind: "canvas" }
    );
    expect(applied()[0]).toMatchObject({
      edits: [
        { doc: HOME, ops: [{ id: "title", op: "remove" }] },
        {
          doc: CANVAS,
          ops: [
            {
              node: { ...text("title"), x: 30, y: 40 },
              op: "insert",
              parent: null,
            },
          ],
        },
      ],
      label: "Move onto the canvas",
    });
    expect(selected()).toEqual([{ frame: "node:title", nodeId: "title" }]);
  });

  it("selects a node moved onto the canvas though its document is still being read again", async () => {
    fakeApi.respond("documents.apply", () => ({
      changes: [],
      created: ["moved"],
    }));
    await moveNode(
      { frame: ABOUT, nodeId: "intro" },
      { at: { x: 0, y: 0 }, kind: "canvas" }
    );
    expect(selected()).toEqual([{ frame: "node:moved", nodeId: "moved" }]);
  });

  it("only places a node on the canvas moved around it, keeping the selection", async () => {
    select({ frame: "node:note", nodeId: "note" });
    await moveNode(
      { frame: "node:note", nodeId: "note" },
      { at: { x: 10, y: 20 }, kind: "canvas" }
    );
    expect(applied()).toEqual([
      {
        edits: [
          {
            doc: CANVAS,
            ops: [{ id: "note", op: "update", set: { x: 10, y: 20 } }],
          },
        ],
        label: "Move on the canvas",
      },
    ]);
    expect(selected()).toEqual([{ frame: "node:note", nodeId: "note" }]);
  });

  it("moves a layer dragged in a group to where it was let go, as one step that sets its x and y (ADR 0009)", async () => {
    useDocuments.setState((state) => ({
      docs: {
        ...state.docs,
        [HOME]: stateOf(HOME, {
          children: [
            {
              children: [text("badge"), text("title")],
              id: "card",
              type: "group",
            },
            column("list", [text("a")]),
          ],
          id: "home",
          type: "page",
        }),
      },
    }));
    useDrag.setState({
      dragged: {
        frame: HOME,
        kind: "node",
        node: text("badge"),
        rect: { height: 20, width: 40, x: 0, y: 0 },
      },
      drop: {
        box: { height: 48, width: 300, x: 20, y: 30 },
        frame: HOME,
        group: { keptHeight: 48, origin: { x: 20, y: 30 } },
        index: 0,
        kind: "into",
        line: null,
        parent: "card",
      },
      grab: { x: 5, y: 5 },
      pointer: { x: 125, y: 45 },
    });
    await endDrag();
    expect(applied()).toEqual([
      {
        edits: [
          {
            doc: HOME,
            ops: [
              { id: "badge", index: 0, op: "move", parent: "card" },
              { id: "badge", op: "update", set: { x: 100, y: 10 } },
              { id: "card", op: "update", set: { height: 48 } },
            ],
          },
        ],
        label: "Move",
      },
    ]);
    const card = useDocuments.getState().docs[HOME]?.root;
    expect(JSON.stringify(card)).toContain('"x":100');
  });

  it("keeps a group's height when a node from the canvas is placed in it, in the same step", async () => {
    useDocuments.setState((state) => ({
      docs: {
        ...state.docs,
        [HOME]: stateOf(HOME, {
          children: [{ children: [], id: "card", type: "group" }],
          id: "home",
          type: "page",
        }),
      },
    }));
    await moveNode(
      { frame: "node:note", nodeId: "note" },
      {
        at: { x: 10, y: 12 },
        frame: HOME,
        groupHeight: 40,
        kind: "into",
        parent: "card",
      }
    );
    expect(applied()[0]?.edits).toEqual([
      { doc: CANVAS, ops: [{ id: "note", op: "remove" }] },
      {
        doc: HOME,
        ops: [
          {
            node: { ...text("note"), x: 10, y: 12 },
            op: "insert",
            parent: "card",
          },
          { id: "card", op: "update", set: { height: 40 } },
        ],
      },
    ]);
  });

  it("puts a layer dragged out of a group into a column without its place", async () => {
    useDocuments.setState((state) => ({
      docs: {
        ...state.docs,
        [HOME]: stateOf(HOME, {
          children: [
            {
              children: [text("badge", { x: 4, y: 4 })],
              height: 40,
              id: "card",
              type: "group",
            },
            column("list", [text("a")]),
          ],
          id: "home",
          type: "page",
        }),
      },
    }));
    await moveNode(
      { frame: HOME, nodeId: "badge" },
      { frame: HOME, index: 0, kind: "into", parent: "list" }
    );
    const list = useDocuments.getState().docs[HOME]?.root;
    expect(JSON.stringify(list)).not.toContain('"x"');
  });

  it("copies a node dragged with Alt into a view as an insert there", async () => {
    const drop = {
      box: null,
      frame: TABLET,
      index: 1,
      kind: "into" as const,
      line: null,
      parent: "list",
    };
    useDrag.setState({
      copy: true,
      dragged: {
        frame: TABLET,
        kind: "node",
        node: text("title"),
        rect: { height: 20, width: 100, x: 0, y: 0 },
      },
      drop,
    });
    await endDrag();
    expect(applied()).toEqual([
      {
        edits: [
          {
            doc: HOME,
            ops: [
              {
                index: 1,
                node: {
                  ...text("title"),
                  at: { md: { hidden: false } },
                  hidden: true,
                },
                op: "insert",
                parent: "list",
              },
            ],
          },
        ],
        label: "Copy",
      },
    ]);
    const [copy] = selected();
    expect(copy?.frame).toBe(TABLET);
    expect(copy?.nodeId).not.toBe("title");
  });
});

describe("a layer of a group placed from the inspector (ADR 0009)", () => {
  beforeEach(() => {
    useDocuments.setState((state) => ({
      docs: {
        ...state.docs,
        [HOME]: stateOf(HOME, {
          children: [
            {
              children: [text("badge"), text("dot", { x: 4, y: 6 })],
              id: "card",
              type: "group",
            },
            { children: [text("lone")], id: "plain", type: "group" },
            column("list", [text("a")]),
          ],
          id: "home",
          type: "page",
        }),
      },
    }));
  });
  /** Where each layer is drawn in its group, and the group's height, as the frame measures them. */
  const drawn = () => ({ at: { x: 0, y: 24 }, groupHeight: 48 });

  it("places a stacked layer at the X typed, its Y where it is drawn, a group with no height and no placed layer keeping the height it is drawn at, in one step", async () => {
    select({ frame: TABLET, nodeId: "lone" });
    await placeSelection("x", 30, drawn);
    select({ frame: HOME, nodeId: "badge" });
    await placeSelection("x", 30, drawn);
    expect(applied()).toEqual([
      {
        edits: [
          {
            doc: HOME,
            ops: [
              { id: "lone", op: "update", set: { x: 30, y: 24 } },
              { id: "plain", op: "update", set: { height: 48 } },
            ],
          },
        ],
        label: "Place",
      },
      {
        edits: [
          {
            doc: HOME,
            // Its group holds a placed layer already, which keeps it from collapsing.
            ops: [{ id: "badge", op: "update", set: { x: 30, y: 24 } }],
          },
        ],
        label: "Place",
      },
    ]);
  });

  it("moves a placed layer on one axis, and takes its place off when the field is cleared", async () => {
    select({ frame: HOME, nodeId: "dot" });
    await placeSelection("y", 12, drawn);
    await placeSelection("x", null, drawn);
    expect(applied().map((a) => a.edits[0]?.ops)).toEqual([
      [{ id: "dot", op: "update", set: { x: 4, y: 12 } }],
      [{ id: "dot", op: "update", set: { x: null, y: null } }],
    ]);
  });

  it("places nothing outside a group", async () => {
    select({ frame: HOME, nodeId: "a" });
    await placeSelection("x", 30, drawn);
    expect(applied()).toEqual([]);
  });
});

describe("the tree changed", () => {
  it("deletes the selection less what goes with its container, and lets it go", async () => {
    selectMany([
      { frame: TABLET, nodeId: "hero" },
      { frame: TABLET, nodeId: "title" },
    ]);
    await deleteSelection();
    expect(applied()).toEqual([
      {
        edits: [{ doc: HOME, ops: [{ id: "hero", op: "remove" }] }],
        label: "Delete",
      },
    ]);
    expect(selected()).toEqual([]);
  });

  it("wraps siblings in a row and selects the row in the view they were in", async () => {
    selectMany([
      { frame: TABLET, nodeId: "title" },
      { frame: TABLET, nodeId: "lede" },
    ]);
    await wrapSelection("row");
    expect(applied()).toEqual([
      {
        edits: [
          {
            doc: HOME,
            ops: [{ ids: ["title", "lede"], op: "wrap", type: "row" }],
          },
        ],
        label: "Wrap in a row",
      },
    ]);
    const [wrapper] = selected();
    expect(wrapper?.frame).toBe(TABLET);
    const root = useDocuments.getState().docs[HOME]?.root;
    const hero = root && "children" in root ? root.children?.[0] : undefined;
    expect(hero && "children" in hero && hero.children?.[0]?.id).toBe(
      wrapper?.nodeId
    );
  });

  it("selects the copies a duplicate made, in the frame of the originals", async () => {
    select({ frame: PHONE, nodeId: "title" });
    await duplicateSelection();
    expect(applied()).toEqual([
      {
        edits: [{ doc: HOME, ops: [{ id: "title", op: "duplicate" }] }],
        label: "Duplicate",
      },
    ]);
    const [copy] = selected();
    expect(copy?.frame).toBe(PHONE);
    expect(copy?.nodeId).not.toBe("title");
  });
});

/** A square vector of side 10 at a point. */
const square = (id: string, x: number, y: number): DesignNode =>
  ({
    height: 10,
    id,
    paths: [{ d: "M0 0L10 0L10 10L0 10Z" }],
    type: "vector",
    width: 10,
    x,
    y,
  }) as DesignNode;

describe("combining vectors (ADR 0027)", () => {
  it("combines vectors standing on the canvas, picked together by their frames, into one selected there", async () => {
    useDocuments.setState((state) => ({
      docs: {
        ...state.docs,
        [CANVAS]: stateOf(CANVAS, {
          children: [square("a", 0, 0), square("b", 5, 5)],
          id: "canvas",
          type: "group",
        }),
      },
    }));
    useCanvasPicks.setState({ drawing: false, ids: ["node:a", "node:b"] });
    await combineSelection("subtract");
    expect(applied()).toEqual([
      {
        edits: [
          {
            doc: CANVAS,
            ops: [{ ids: ["a", "b"], op: "combine", operation: "subtract" }],
          },
        ],
        label: "Subtract",
      },
    ]);
    const [combined] = selected();
    expect(combined?.frame).toBe(`node:${combined?.nodeId}`);
  });

  it("combines vectors side by side in a page, selected together", async () => {
    useDocuments.setState((state) => ({
      docs: {
        ...state.docs,
        [ABOUT]: stateOf(ABOUT, {
          children: [square("a", 0, 0), square("b", 5, 5)],
          id: "about",
          type: "page",
        }),
      },
    }));
    selectMany([
      { frame: ABOUT, nodeId: "a" },
      { frame: ABOUT, nodeId: "b" },
    ]);
    await combineSelection("union");
    expect(applied()[0]?.edits).toEqual([
      {
        doc: ABOUT,
        ops: [{ ids: ["a", "b"], op: "combine", operation: "union" }],
      },
    ]);
  });
});

describe("detaching an instance (ADR 0015)", () => {
  it("leaves it as it was drawn where it sits, a column up to a breakpoint and a row from it, in one step", async () => {
    useComponents.setState({
      components: [
        {
          name: "Tile",
          origin: "app",
          properties: [],
          slots: [],
          tree: {
            at: { lg: { minHeight: 44 } },
            children: [],
            id: "root",
            type: "column",
            width: 400,
          },
          version: 1,
        },
      ],
    });
    useDocuments.setState((state) => ({
      docs: {
        ...state.docs,
        [ABOUT]: stateOf(ABOUT, {
          at: { lg: { type: "row" } },
          children: [
            {
              component: "Tile",
              from: "#app",
              id: "tile",
              minHeight: 60,
              type: "instance",
              width: "fill",
            },
          ],
          id: "about",
          type: "column",
        } as DesignNode),
      },
    }));
    select({ frame: ABOUT, nodeId: "tile" });
    await detachInstances();
    expect(applied()).toHaveLength(1);
    const root = useDocuments.getState().docs[ABOUT]?.root;
    expect(root).toMatchObject({
      children: [
        {
          // Across the column the root's width holds; along the row the instance fills.
          at: { lg: { width: "fill" } },
          minHeight: 60,
          type: "column",
          width: 400,
        },
      ],
    });
  });

  it("keeps its own look and what its properties give from a breakpoint, in one step", async () => {
    useComponents.setState({
      components: [
        {
          name: "Tile",
          origin: "app",
          properties: [
            {
              default: "sm",
              kind: "choice",
              members: ["sm", "lg"],
              name: "size",
            },
          ],
          slots: [],
          tree: {
            at: { "size=lg": { gap: 16 } },
            children: [],
            gap: 4,
            id: "root",
            type: "row",
          },
          version: 1,
        },
      ],
    });
    useDocuments.setState((state) => ({
      docs: {
        ...state.docs,
        [ABOUT]: stateOf(ABOUT, {
          children: [
            {
              at: { md: { props: { size: "lg" } } },
              component: "Tile",
              from: "#app",
              id: "tile",
              opacity: 0.5,
              type: "instance",
            },
          ],
          id: "about",
          type: "column",
        } as DesignNode),
      },
    }));
    select({ frame: ABOUT, nodeId: "tile" });
    await detachInstances();
    expect(applied()).toHaveLength(1);
    expect(useDocuments.getState().docs[ABOUT]?.root).toMatchObject({
      children: [
        { at: { md: { gap: 16 } }, gap: 4, opacity: 0.5, type: "row" },
      ],
    });
  });

  it("keeps what its properties give in each variant of the component it is in, in one step", async () => {
    const size = {
      default: "sm",
      kind: "choice" as const,
      members: ["sm", "lg"],
      name: "size",
    };
    const panel = componentDocOf("Panel");
    const root = {
      at: { "size=lg": { crossAlign: "center" } },
      children: [
        {
          at: { "size=lg": { props: { size: "lg" } } },
          component: "Tile",
          from: "#app",
          id: "tile",
          type: "instance",
        },
      ],
      id: "panel",
      type: "column",
    } as DesignNode;
    useComponents.setState({
      components: [
        {
          name: "Tile",
          origin: "app",
          properties: [size],
          slots: [],
          tree: {
            at: { "size=lg": { gap: 16 }, "size=sm": { width: 200 } },
            children: [],
            gap: 4,
            id: "root",
            type: "row",
          },
          version: 1,
        },
        {
          name: "Panel",
          origin: "app",
          properties: [size],
          slots: [],
          tree: root,
          version: 1,
        },
      ],
    });
    useDocuments.setState((state) => ({
      docs: { ...state.docs, [panel]: stateOf(panel, root) },
    }));
    select({ frame: panel, nodeId: "tile" });
    await detachInstances();
    expect(applied()).toHaveLength(1);
    expect(useDocuments.getState().docs[panel]?.root).toMatchObject({
      children: [
        // Where the panel centres its children, one without a width hugs.
        {
          at: { "size=lg": { gap: 16, width: "hug" } },
          gap: 4,
          type: "row",
          width: 200,
        },
      ],
    });
  });

  it("gives the properties of the component it is in to its layers, in the same step", async () => {
    const card = componentDocOf("Card");
    const root = {
      children: [
        {
          component: "Tile",
          from: "#app",
          id: "tile",
          props: { title: "Own words" },
          type: "instance",
        },
      ],
      id: "card",
      type: "column",
    } as DesignNode;
    useComponents.setState({
      components: [
        {
          name: "Tile",
          origin: "app",
          properties: [
            {
              default: "Title",
              kind: "text",
              name: "title",
              targets: [{ node: "title" }],
            },
          ],
          slots: [],
          tree: {
            children: [text("title")],
            id: "root",
            type: "row",
          },
          version: 1,
        },
        {
          name: "Card",
          origin: "app",
          properties: [
            {
              default: "Open",
              kind: "text",
              name: "action",
              targets: [{ node: "tile", prop: "title" }],
            },
          ],
          slots: [],
          tree: root,
          version: 1,
        },
      ],
    });
    useDocuments.setState((state) => ({
      docs: { ...state.docs, [card]: stateOf(card, root) },
    }));
    select({ frame: card, nodeId: "tile" });
    await detachInstances();
    const [step, ...others] = applied();
    expect(others).toEqual([]);
    const now = useDocuments.getState().docs[card]?.root;
    const label = Array.from(now ? walk(now) : []).find(
      (node) => node.type === "text" && node.text === "Open"
    );
    expect(label).toBeDefined();
    expect(step?.edits).toMatchObject([
      {
        doc: card,
        moved: [
          {
            node: "tile",
            targets: [{ property: "action", to: [{ node: label?.id }] }],
          },
        ],
        ops: [{ ids: ["tile"], op: "replace" }],
      },
    ]);
  });
});
