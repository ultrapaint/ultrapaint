// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type {
  AppliedChanges,
  ApplyInput,
  DesignNode,
  DocumentState,
  PageNode,
} from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import type { Thread } from "@ultrapaint/contracts/threads";
import { applyOps } from "@ultrapaint/design-document/ops";
import { canvasDocOf, canvasOfDoc } from "@ultrapaint/design-document/tree";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EditorFrame } from "../canvas/editor-frame.ts";
import { commitLayers, useVectorEdit } from "../canvas/vector-edit.ts";
import { layersOf, setRadius } from "../canvas/vector-edit-model.ts";
import { useAgents } from "../state/agents.ts";
import {
  openBoard,
  setBoardSize,
  showBoards,
  useBoard,
} from "../state/board.ts";
import { measureViewportWith, setView, viewTarget } from "../state/camera.ts";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { useComments } from "../state/comments.ts";
import { useComponents } from "../state/components.ts";
import type { MenuTarget } from "../state/context-menu.ts";
import { editFrameAs, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useImplementation } from "../state/implementation.ts";
import { useIsolation } from "../state/isolation.ts";
import { usePagePicks } from "../state/page-picks.ts";
import { usePanels } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import { select, selectMany } from "../state/selection.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { useClipboard } from "./clipboard.ts";
import { actionCommands, commandList } from "./commands.ts";
import { isMac } from "./keys.ts";
import {
  type MenuAction,
  type MenuEntry,
  menuFor,
  runMenuAction,
} from "./menu-actions.ts";
import { useCopiedStyle } from "./style-clipboard.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

/** The toasts shown, by their message. */
const toasts = vi.hoisted(() => [] as string[]);
vi.mock("@/components/ui/toast", async (original) => {
  const real = await original<typeof import("@/components/ui/toast")>();
  return {
    ...real,
    toast: Object.assign((message: string) => {
      toasts.push(message);
    }, real.toast),
  };
});

/** What the dialogs answer: a name typed, a deletion confirmed. */
const answers = vi.hoisted(() => ({
  /** What the last one asked under its title. */
  asked: undefined as string | undefined,
  confirm: true,
  prompt: "Typed" as string | null,
}));

/** The component Swap component… is answered with (ADR 0015): none, as dismissed. */
const picked = vi.hoisted(() => ({ name: null as string | null }));
vi.mock("../components/component-picker.tsx", async (original) => ({
  ...(await original<typeof import("../components/component-picker.tsx")>()),
  pickComponent: () =>
    Promise.resolve(
      useComponents.getState().catalogue.find((c) => c.name === picked.name) ??
        null
    ),
}));

vi.mock("../components/dialogs.tsx", async (original) => ({
  ...(await original<typeof import("../components/dialogs.tsx")>()),
  confirmDialog: () => Promise.resolve(answers.confirm),
  promptDialog: ({ description }: { description?: string }) => {
    answers.asked = description;
    return Promise.resolve(answers.prompt);
  },
}));

const HOME = "home.page.json";
const ABOUT = "about.page.json";
const BOLD = "home@loading.page.json";
/** A view of the home page at 800 px: `md`, of the default breakpoints. */
const TABLET = `${HOME}#tablet`;
const CANVAS = canvasDocOf("main");

const text = (id: string, extra: Partial<DesignNode> = {}): DesignNode =>
  ({ id, role: "paragraph", text: id, type: "text", ...extra }) as DesignNode;

const stateOf = (doc: string, root: DesignNode): DocumentState => ({
  doc,
  hash: `${doc}@0`,
  root,
});

const page = (path: string, name: string, more: Partial<Page> = {}): Page => ({
  canvas: "main",
  file: `designs/main/${path}`,
  id: path,
  name,
  path,
  ...more,
});

const thread = {
  agentId: "claude",
  createdAt: 0,
  id: "t1",
  status: "idle",
  title: "Work",
} as unknown as Thread;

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

/** The requests of a method, their inputs in order. */
const sent = (method: string) =>
  fakeApi.calls.filter((c) => c.method === method).map((c) => c.input);

/** The operations of the last change to the documents, and its label. */
const lastEdit = () => {
  const input = sent("documents.apply").at(-1) as ApplyInput | undefined;
  return {
    label: input?.label,
    ops: input?.edits.flatMap((e) =>
      e.ops.map((op) => ({ doc: e.doc, ...op }))
    ),
  };
};

/** What the editor reads of the project, which a test leaves alone: as it was. */
const READS = ["project.info", "edit.state"];

/** The project as the server tells it again after a change. */
const serveProject = () => {
  fakeApi.respond("project.info", () => {
    const { info, settings } = useProject.getState();
    return { ...info, ...(settings && { settings }) };
  });
  fakeApi.respond("pages.list", () => {
    const { canvases, pages } = useProject.getState();
    return { canvases, pages };
  });
};

const initial = useEditor.getState();
const initialBoard = useBoard.getState();

const setUp = () => {
  // A glide a test left on its way lands now, before the editor is set up again.
  setView(initial.view);
  fakeApi.reset();
  serve();
  serveProject();
  answers.confirm = true;
  answers.prompt = "Typed";
  useClipboard.setState({ nodes: [] });
  useCopiedStyle.setState({ style: null });
  toasts.length = 0;
  usePagePicks.setState({ ids: [] });
  useCanvasGrid.setState({ visible: false });
  usePanels.setState({ left: false, right: true });
  useProject.setState({
    canvases: [
      {
        home: "/",
        id: "main",
        name: "Main",
        states: ["empty"],
      },
      { home: "/", id: "", name: "App" },
    ],
    info: {
      configured: true,
      storage: { mode: "managed" },
    },
    pages: [
      page(HOME, "Home", { route: "/" }),
      page(ABOUT, "About"),
      page(BOLD, "Home", { state: "loading" }),
    ],
  });
  useEditor.setState(initial, true);
  useEditor.setState({
    canvas: "main",
    frames: {
      [ABOUT]: { height: 900, preset: "desktop", width: 1440, x: 0, y: 1200 },
      // Below the first breakpoint, so its edits are the nodes' own fields.
      [HOME]: {
        height: 900,
        preset: "mobile",
        views: [{ height: 900, id: "tablet", width: 800, x: 600, y: 0 }],
        width: 390,
        x: 0,
        y: 0,
      },
      [TABLET]: { height: 900, preset: "custom", width: 800, x: 600, y: 0 },
    },
    workspace: "design",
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
        children: [
          { ...text("note"), x: 2000, y: 1500 },
          {
            height: 24,
            id: "logo",
            paths: [{ d: "M0 0L24 0L24 24Z" }],
            type: "vector",
            width: 24,
            x: 2100,
            y: 1500,
          },
        ],
        id: "canvas",
        type: "group",
      }),
      [HOME]: stateOf(HOME, {
        children: [
          {
            children: [text("title"), text("lede"), text("cta")],
            id: "hero",
            type: "column",
          },
          // An instance of one of the project's own components.
          { component: "Promo", from: "#app", id: "promo", type: "instance" },
        ],
        id: "home",
        type: "page",
      }),
    },
    loaded: true,
  });
  useComments.setState({
    comments: [
      {
        author: null,
        createdAt: 0,
        element: "title",
        id: "c1",
        kind: "comment",
        nodeId: "title",
        page: HOME,
        replies: [],
        resolved: false,
        text: "Bigger",
        updatedAt: 0,
        view: null,
        x: 10,
        y: 10,
      },
    ],
    visible: true,
  });
  useAgents.setState({ current: null, following: null, threads: [thread] });
  useComponents.setState({
    components: [
      {
        name: "Promo",
        origin: "app",
        properties: [],
        slots: [],
        tree: { children: [text("sale")], id: "p-root", type: "column" },
        version: 1,
      },
    ],
  });
  // No component edited in place: neither its isolation nor the frame its edits went to.
  editFrameAs(null);
  useIsolation.setState({ isolated: null });
  useBoard.setState(initialBoard, true);
};

beforeEach(setUp);

const nodeAt = (frame: string, nodeId: string): MenuTarget => ({
  frame,
  kind: "node",
  nodeId,
});

const homePage: MenuTarget = { kind: "page", pageId: HOME };

type Act = Record<string, unknown>;

/** Every item of a menu, a submenu's among them. */
const itemsOf = (entries: readonly MenuEntry[]): MenuEntry[] =>
  entries.flatMap((e) => {
    if (e.kind === "submenu") {
      return itemsOf(e.entries);
    }
    return e.kind === "item" ? [e] : [];
  });

/** The item of the menu whose action is the one described: every field said is as said. */
const itemOf = (target: MenuTarget, what: Act) => {
  const found = itemsOf(menuFor(target) ?? []).find(
    (e) =>
      e.kind === "item" &&
      Object.entries(what).every(
        ([key, value]) => (e.action.act as Act)[key] === value
      )
  );
  if (found?.kind !== "item") {
    throw new Error(`no item ${JSON.stringify(what)}`);
  }
  return found;
};

/** Runs the item of the target's menu, as a click on it does, and waits for what it sent. */
const choose = async (target: MenuTarget, what: Act) => {
  await runMenuAction(itemOf(target, what).action);
};

const labels = (entries: readonly MenuEntry[] | undefined) =>
  (entries ?? []).map((e) => ("label" in e ? e.label : e.kind));

const submenu = (target: MenuTarget, id: string) => {
  const found = menuFor(target)?.find(
    (e) => e.kind === "submenu" && e.id === id
  );
  return found?.kind === "submenu" ? found : undefined;
};

const selected = () => {
  const { also, selection } = useEditor.getState();
  return selection ? [selection, ...also] : [];
};

describe("a node's menu", () => {
  it("is read off the stores: the node, its siblings, the pages it can lead to", () => {
    const title = nodeAt(HOME, "title");
    expect(itemOf(title, { kind: "editText" }).label).toBe("Edit text");
    // The variant's drawing of Home is not a page of its own to lead to; About, without a route,
    // is a draft, after the routes (ADR 0011).
    expect(labels(submenu(title, "link")?.entries)).toEqual([
      "Home",
      "separator",
      "About (draft)",
      "separator",
      "Back",
      "A URL or another site…",
    ]);
    expect(itemOf(title, { kind: "arrange", to: "up" }).disabled).toBe(true);
    expect(itemOf(title, { kind: "arrange", to: "down" }).disabled).toBe(false);
    expect(itemOf(title, { kind: "paste" }).disabled).toBe(true);
  });

  it("changes the node it was opened on, each item as one request", async () => {
    const title = nodeAt(HOME, "title");
    await choose(title, { kind: "hide" });
    expect(lastEdit()).toEqual({
      label: "Hide",
      ops: [{ doc: HOME, id: "title", op: "update", set: { hidden: true } }],
    });
    // The menu reads the node again: it is hidden, so it shows it.
    expect(itemOf(title, { hidden: false, kind: "hide" }).label).toBe("Show");

    // About is a draft: it is given its route, then linked to.
    fakeApi.respond("pages.setRoute", ({ id, route }) =>
      page(id, "About", { route: route ?? undefined })
    );
    answers.prompt = "/about";
    await choose(title, { kind: "link", to: ABOUT });
    expect(fakeApi.calls).toContainEqual(
      expect.objectContaining({
        input: { id: ABOUT, route: "/about" },
        method: "pages.setRoute",
      })
    );
    expect(lastEdit()).toEqual({
      label: "Link",
      ops: [{ doc: HOME, id: "title", op: "update", set: { link: ABOUT } }],
    });
    expect(itemOf(title, { kind: "link", to: ABOUT }).checked).toBe(true);
    await choose(title, { kind: "link", to: null });
    expect(lastEdit().ops).toEqual([
      { doc: HOME, id: "title", op: "update", set: { link: null } },
    ]);

    answers.prompt = "/invoices/42";
    await choose(title, { kind: "linkUrl" });
    expect(lastEdit().ops).toEqual([
      {
        doc: HOME,
        id: "title",
        op: "update",
        set: { link: "/invoices/42" },
      },
    ]);

    await choose(title, { kind: "lock" });
    expect(lastEdit().ops).toEqual([
      { doc: HOME, id: "title", op: "update", set: { locked: true } },
    ]);
    expect(itemOf(title, { kind: "lock" }).label).toBe("Unlock");

    answers.prompt = "Headline";
    await choose(title, { kind: "rename" });
    expect(lastEdit().ops).toEqual([
      { doc: HOME, id: "title", op: "update", set: { name: "Headline" } },
    ]);
  });

  it("arranges, wraps, duplicates and deletes the node", async () => {
    const lede = nodeAt(HOME, "lede");
    await choose(lede, { kind: "arrange", to: "top" });
    expect(lastEdit().label).toBe("Arrange");
    const hero = () => {
      const root = useDocuments.getState().docs[HOME]?.root;
      const [first] = root && "children" in root ? (root.children ?? []) : [];
      return first && "children" in first
        ? (first.children ?? []).map((c) => c.id)
        : [];
    };
    expect(hero()).toEqual(["lede", "title", "cta"]);

    await choose(lede, { in: "row", kind: "wrap" });
    expect(lastEdit()).toEqual({
      label: "Wrap in a row",
      ops: [{ doc: HOME, ids: ["lede"], op: "wrap", type: "row" }],
    });
    const [wrapper] = selected();
    expect(hero()[0]).toBe(wrapper?.nodeId);

    const cta = nodeAt(HOME, "cta");
    await choose(cta, { kind: "duplicate" });
    expect(lastEdit()).toEqual({
      label: "Duplicate",
      ops: [{ doc: HOME, id: "cta", op: "duplicate" }],
    });
    await choose(cta, { kind: "delete" });
    expect(lastEdit()).toEqual({
      label: "Delete",
      ops: [{ doc: HOME, id: "cta", op: "remove" }],
    });
    // What it was for is gone: the menu with it.
    expect(menuFor(cta)).toBeNull();
  });

  it("copies the node, and pastes it into another once copied", async () => {
    await choose(nodeAt(HOME, "title"), { kind: "copy" });
    expect(useClipboard.getState().nodes.map((n) => n.id)).toEqual(["title"]);
    const hero = nodeAt(HOME, "hero");
    expect(itemOf(hero, { kind: "paste" }).disabled).toBe(false);
    await choose(hero, { kind: "paste" });
    expect(lastEdit()).toMatchObject({
      label: "Paste",
      ops: [{ doc: HOME, op: "insert", parent: "hero" }],
    });
  });

  it("shows the node's code in the right panel, on the canvas", async () => {
    useEditor.getState().setWorkspace("presentation");
    await choose(nodeAt(HOME, "lede"), { kind: "viewCode" });
    expect(useEditor.getState()).toMatchObject({
      rightTab: "code",
      selection: { frame: HOME, nodeId: "lede" },
      workspace: "design",
    });
    expect(usePanels.getState().right).toBe(false);
  });

  it("acts on the whole selection when the node is one of it, and on it alone when not", async () => {
    selectMany([
      { frame: HOME, nodeId: "title" },
      { frame: HOME, nodeId: "lede" },
    ]);
    const title = nodeAt(HOME, "title");
    expect(menuFor(title)?.[0]).toEqual({ kind: "label", label: "2 selected" });
    expect(itemOf(title, { kind: "rename" }).disabled).toBe(true);
    await choose(title, { in: "group", kind: "wrap" });
    expect(lastEdit().ops).toEqual([
      { doc: HOME, ids: ["title", "lede"], op: "wrap", type: "group" },
    ]);

    select({ frame: HOME, nodeId: "hero" });
    await choose(nodeAt(HOME, "cta"), { kind: "hide" });
    expect(lastEdit().ops).toEqual([
      { doc: HOME, id: "cta", op: "update", set: { hidden: true } },
    ]);
  });

  it("inserts into a component that holds nodes, in its default slot", async () => {
    const home = useDocuments.getState().docs[HOME]?.root as PageNode;
    const card: DesignNode = {
      component: "Card",
      from: "@ultrapaint/system",
      id: "card",
      type: "instance",
    };
    useDocuments.setState((s) => ({
      docs: {
        ...s.docs,
        [HOME]: stateOf(HOME, { ...home, children: [...home.children, card] }),
      },
    }));
    select({ frame: HOME, nodeId: "card" });
    await choose(
      { kind: "component", make: () => text("made"), name: "Text" },
      { kind: "insert" }
    );
    // Named in no slot, it fills the default one, the card's content.
    expect(lastEdit().ops).toMatchObject([
      { doc: HOME, node: { id: "made" }, op: "insert", parent: "card" },
    ]);
  });

  it("opens a component's board from the Library's menu (ADR 0016)", async () => {
    await choose(
      { kind: "component", make: () => text("made"), name: "Card" },
      { kind: "openBoard" }
    );
    expect(useBoard.getState().open).toMatchObject({
      item: "Card",
      view: "library",
    });
  });

  it("in a view, lands at the view's breakpoint (ADR 0011)", async () => {
    const title = nodeAt(TABLET, "title");
    // A view of a page is the page: comments and links are there.
    expect(itemOf(title, { kind: "comment" }).label).toBe("Comment on this");
    await choose(title, { kind: "hide" });
    expect(lastEdit().ops).toEqual([
      { at: "md", doc: HOME, id: "title", op: "update", set: { hidden: true } },
    ]);
  });

  it("beside the pages, takes a comment but has no link or app component", async () => {
    const note = nodeAt("node:note", "note");
    const kinds = itemsOf(menuFor(note) ?? []).map((e) =>
      e.kind === "item" ? e.action.act.kind : e.kind
    );
    expect(kinds).toContain("comment");
    for (const kind of ["link", "linkUrl", "makeApp"]) {
      expect(kinds).not.toContain(kind);
    }
    await choose(note, { kind: "hide" });
    expect(lastEdit().ops).toEqual([
      { doc: CANVAS, id: "note", op: "update", set: { hidden: true } },
    ]);
  });
});

describe("a node of an app component's tree on its board (ADR 0016)", () => {
  /** Promo's board, its tree edited in place there: the frame a node of it is selected in. */
  const BOARD = "board:library/Promo/component";
  const onBoard = () => {
    openBoard({ item: "Promo", view: "library" });
    select({ frame: BOARD, nodeId: "sale" });
  };

  it("offers nothing of a page's: no comment, link, app component, code or address", () => {
    onBoard();
    const kinds = itemsOf(menuFor(nodeAt(BOARD, "sale")) ?? []).map((e) =>
      e.kind === "item" ? e.action.act.kind : e.kind
    );
    for (const kind of [
      "comment",
      "link",
      "linkUrl",
      "makeApp",
      "viewCode",
      "copyLink",
      "copyRef",
    ]) {
      expect(kinds, kind).not.toContain(kind);
    }
    expect(kinds).toContain("hide");
  });

  it("zooms to the node on the board, which stays open", async () => {
    onBoard();
    showBoards([BOARD], "column");
    setBoardSize(BOARD, { height: 300, width: 400 });
    const hide = measureViewportWith(() => ({ height: 520, width: 920, x: 0 }));
    await choose(nodeAt(BOARD, "sale"), { kind: "zoomTo" });
    hide();
    expect(useBoard.getState().open).toEqual({
      item: "Promo",
      view: "library",
    });
    expect(useEditor.getState().selection).toEqual({
      frame: BOARD,
      nodeId: "sale",
    });
    // The camera glides to the board's frame: 400 by 300 into the 800 by 400 seen past the margins.
    expect(viewTarget()?.zoom).toBeCloseTo(400 / 300);
  });
});

describe("a page's menu", () => {
  it("is read off the stores: the states still free, the other canvases", () => {
    expect(itemOf(homePage, { kind: "newVariation" }).label).toBe(
      "New variation"
    );
    expect(labels(submenu(homePage, "state")?.entries)).toEqual([
      "empty",
      "separator",
      "New state…",
    ]);
    expect(labels(submenu(homePage, "copyTo")?.entries)).toEqual([
      "App",
      "separator",
      "New canvas…",
    ]);
    expect(itemOf(homePage, { kind: "preset", preset: "mobile" }).checked).toBe(
      true
    );
    // A state's drawing is not drawn again.
    expect(submenu({ kind: "page", pageId: BOLD }, "state")).toBeUndefined();
  });

  it("sends what each item asks of the server", async () => {
    fakeApi.respond("pages.copyTo", () => []);
    await choose(homePage, { kind: "state", state: "empty" });
    await choose(homePage, { canvas: "", kind: "copyTo", move: true });
    answers.prompt = "Experiment";
    await choose(homePage, { canvas: null, kind: "copyTo", move: false });
    await choose(homePage, { kind: "ready", ready: true });
    await choose(homePage, { kind: "duplicate" });
    await choose(homePage, { kind: "removeUrl" });
    answers.prompt = "start";
    await choose(homePage, { kind: "setUrl" });
    await choose(homePage, { kind: "delete" });
    // The project read again after a page changed is left out.
    const asked = fakeApi.calls.filter(
      (c) => !(c.method === "pages.list" || READS.includes(c.method))
    );
    expect(asked).toMatchObject([
      { input: { id: HOME, state: "empty" }, method: "pages.createState" },
      {
        input: { ids: [HOME], move: true, target: { canvas: "" } },
        method: "pages.copyTo",
      },
      {
        input: { ids: [HOME], move: false, target: { name: "Experiment" } },
        method: "pages.copyTo",
      },
      {
        input: { ready: true, target: HOME },
        method: "implementation.setReady",
      },
      { input: { id: HOME }, method: "pages.duplicate" },
      { input: { id: HOME, route: null }, method: "pages.setRoute" },
      { input: { id: HOME, route: "/start" }, method: "pages.setRoute" },
      { input: { ids: [HOME] }, method: "pages.delete" },
    ]);
  });

  it("says what follows a page whose URL changes, before it does", async () => {
    answers.prompt = null;
    await choose(homePage, { kind: "setUrl" });
    expect(answers.asked).toContain("a navigation menu's items too");
    expect(answers.asked).toContain("a menu's items do not");
  });

  it("deletes the page without asking: undo brings it back", async () => {
    answers.confirm = false;
    await choose(homePage, { kind: "delete" });
    expect(sent("pages.delete")).toEqual([{ ids: [HOME] }]);
  });

  it("sets the page's viewport", async () => {
    fakeApi.respond("canvas.set", () => undefined);
    await choose(homePage, { kind: "preset", preset: "tablet" });
    expect(useEditor.getState().frames[HOME]).toMatchObject({
      preset: "tablet",
      width: 834,
    });
    expect(itemOf(homePage, { kind: "preset", preset: "tablet" }).checked).toBe(
      true
    );
  });

  it("acts on every page picked when it is one of them", async () => {
    usePagePicks.getState().set([HOME, ABOUT]);
    fakeApi.respond("implementation.setReadyAll", () => ({ changed: 2 }));
    const item = itemOf(homePage, { kind: "readyAll" });
    expect(item.label).toBe("Mark 2 pages ready to implement");
    await runMenuAction(item.action);
    expect(sent("implementation.setReadyAll")).toEqual([
      { ready: true, targets: [HOME, ABOUT] },
    ]);
  });
});

describe("a view of a page (ADR 0011)", () => {
  const view: MenuTarget = {
    at: { x: 30, y: 60 },
    kind: "page",
    pageId: TABLET,
  };

  it("opens the page's menu", () => {
    expect(labels(menuFor(view) ?? undefined)).toEqual(
      labels(menuFor({ ...view, pageId: HOME }) ?? undefined)
    );
    expect(menuFor(view)).not.toBeNull();
  });

  it("acts on its page", async () => {
    await choose(view, { kind: "duplicate" });
    expect(sent("pages.duplicate")).toEqual([{ id: HOME }]);
  });

  it("takes a comment for its page, in the view, where it was clicked (ADR 0024)", async () => {
    await choose(view, { kind: "comment" });
    expect(useComments.getState().draft).toMatchObject({
      frame: TABLET,
      pageId: HOME,
      x: 30,
      y: 60,
    });
    // On a node of the view, too.
    await choose(nodeAt(TABLET, "title"), { kind: "comment" });
    expect(useComments.getState().draft).toMatchObject({
      frame: TABLET,
      nodeId: "title",
      pageId: HOME,
    });
  });
});

describe("the canvas's menu", () => {
  const canvas: MenuTarget = { at: { x: 100, y: 100 }, kind: "canvas" };

  it("starts a comment on the canvas itself, where it was opened (ADR 0024)", async () => {
    await choose(canvas, { kind: "comment" });
    expect(useComments.getState().draft).toEqual({
      element: null,
      frame: null,
      nodeId: null,
      pageId: null,
      x: 100,
      y: 100,
    });
  });

  it("runs the editor's commands, and says what they would do now", async () => {
    await choose(canvas, { id: "toggleComments", kind: "command" });
    expect(useComments.getState().visible).toBe(false);
    expect(itemOf(canvas, { id: "toggleComments" }).label).toBe(
      "Show comments"
    );
    await choose(canvas, { id: "grid", kind: "command" });
    expect(useCanvasGrid.getState().visible).toBe(true);
    expect(itemOf(canvas, { id: "grid" }).label).toBe("Hide grid");
    await choose(canvas, { id: "tool:text", kind: "command" });
    expect(useEditor.getState().mode).toBe("text");
    useEditor.setState({ view: { x: 0, y: 0, zoom: 0.5 } });
    await choose(canvas, { id: "zoom100", kind: "command" });
    expect(useEditor.getState().view.zoom).toBe(1);
  });

  it("pastes only with something copied", () => {
    expect(itemOf(canvas, { kind: "paste" }).disabled).toBe(true);
    useClipboard.setState({ nodes: [text("copied")] });
    expect(itemOf(canvas, { kind: "paste" }).disabled).toBe(false);
  });

  it("names commands that run", () => {
    for (const item of itemsOf(menuFor(canvas) ?? [])) {
      if (item.kind === "item" && item.action.act.kind === "command") {
        const { id } = item.action.act;
        expect(commandList().find((c) => c.id === id)?.run, id).toBeTypeOf(
          "function"
        );
      }
    }
  });
});

describe("Copy style and Paste style", () => {
  /** The home page's hero, its texts given looks of their own. */
  const homeWith = (children: readonly DesignNode[]) =>
    useDocuments.setState((s) => ({
      docs: {
        ...s.docs,
        [HOME]: stateOf(HOME, {
          children: [
            { children, id: "hero", type: "column" },
            { component: "Promo", from: "#app", id: "promo", type: "instance" },
          ],
          id: "home",
          type: "page",
        }),
      },
    }));

  /** Every style field of a text, cleared: what a paste sets where the copy leaves one unset. */
  const cleared = {
    align: null,
    backdropBlur: null,
    border: null,
    case: null,
    clip: null,
    color: null,
    fill: null,
    font: null,
    lineHeight: null,
    lines: null,
    opacity: null,
    padding: null,
    radius: null,
    shadow: null,
    size: null,
    textStyle: null,
    textWrap: null,
    tracking: null,
    weight: null,
  };

  const lede = text("lede", {
    border: { color: "$color-border", width: 1 },
    color: "$color-muted",
    fill: "$color-surface",
    textStyle: "Body",
  });

  /** A page's root as the documents have it now. */
  const rootOf = (doc: string) =>
    useDocuments.getState().docs[doc]?.root as PageNode;

  const runCommand = (id: string) =>
    commandList()
      .find((c) => c.id === id)
      ?.run?.();

  it("copies the node right-clicked, and pastes it onto every node selected in one step, clearing what it leaves unset", async ({
    onTestFinished,
  }) => {
    const clipboard = vi.spyOn(navigator.clipboard, "writeText");
    onTestFinished(() => clipboard.mockRestore());
    homeWith([
      text("title", { radius: 8, shadow: "$shadow-md", weight: 700 }),
      lede,
      text("cta", { opacity: 0.5 }),
    ]);
    selectMany([
      { frame: HOME, nodeId: "title" },
      { frame: HOME, nodeId: "lede" },
    ]);
    // Of the two selected, the one right-clicked.
    await choose(nodeAt(HOME, "lede"), { kind: "copyStyle" });
    expect(toasts).toEqual(["Copied the style of lede"]);
    expect(clipboard).not.toHaveBeenCalled();

    selectMany([
      { frame: HOME, nodeId: "title" },
      { frame: HOME, nodeId: "cta" },
    ]);
    await choose(nodeAt(HOME, "cta"), { kind: "pasteStyle" });
    const look = {
      ...cleared,
      border: { color: "$color-border", width: 1 },
      color: "$color-muted",
      fill: "$color-surface",
      textStyle: "Body",
    };
    expect(sent("documents.apply")).toHaveLength(1);
    expect(lastEdit()).toEqual({
      label: "Paste style",
      ops: [
        { doc: HOME, id: "title", op: "update", set: look },
        { doc: HOME, id: "cta", op: "update", set: look },
      ],
    });
  });

  it("pastes only once a style is copied, which Copy leaves as it is", async () => {
    homeWith([text("title", { fill: "$color-accent" }), lede, text("cta")]);
    expect(itemOf(nodeAt(HOME, "cta"), { kind: "pasteStyle" }).disabled).toBe(
      true
    );
    await choose(nodeAt(HOME, "title"), { kind: "copyStyle" });
    await choose(nodeAt(HOME, "lede"), { kind: "copy" });
    expect(useClipboard.getState().nodes.map((n) => n.id)).toEqual(["lede"]);
    expect(itemOf(nodeAt(HOME, "cta"), { kind: "pasteStyle" }).disabled).toBe(
      false
    );
    await choose(nodeAt(HOME, "cta"), { kind: "pasteStyle" });
    expect(lastEdit().ops).toEqual([
      {
        doc: HOME,
        id: "cta",
        op: "update",
        set: { ...cleared, fill: "$color-accent" },
      },
    ]);
  });

  it("copies the look a view draws, and pastes it at the view's breakpoint (ADR 0011)", async () => {
    homeWith([
      text("title", {
        at: { md: { fill: "$color-accent" } },
        fill: "$color-surface",
      }),
      text("cta", { radius: 4 }),
    ]);
    await choose(nodeAt(TABLET, "title"), { kind: "copyStyle" });
    select({ frame: TABLET, nodeId: "cta" });
    await choose(nodeAt(TABLET, "cta"), { kind: "pasteStyle" });
    // Each lands in the tablet's `md`, the phone's own fields left as they are.
    expect(lastEdit().ops).toEqual([
      {
        at: "md",
        doc: HOME,
        id: "cta",
        op: "update",
        set: { ...cleared, fill: "$color-accent" },
      },
    ]);
  });

  it("copies a layer of an instance as the instance draws it, and pastes onto one as its overrides (ADR 0015)", async () => {
    useComponents.setState({
      components: [
        {
          name: "Promo",
          origin: "app",
          properties: [],
          slots: [],
          tree: {
            children: [text("sale", { fill: "$color-accent", radius: 4 })],
            id: "p-root",
            type: "column",
          },
          version: 1,
        },
      ],
    });
    homeWith([text("title"), lede]);
    const sale = nodeAt(HOME, "promo/sale");
    await choose(sale, { kind: "copyStyle" });
    expect(toasts).toEqual(["Copied the style of sale"]);
    await choose(nodeAt(HOME, "title"), { kind: "pasteStyle" });
    expect(lastEdit().ops?.[0]).toMatchObject({
      id: "title",
      set: { fill: "$color-accent", radius: 4 },
    });

    await choose(nodeAt(HOME, "lede"), { kind: "copyStyle" });
    await choose(sale, { kind: "pasteStyle" });
    const promo = rootOf(HOME).children.find((n) => n.id === "promo");
    // The instance's own, the main component's tree untouched. The radius the copy leaves unset
    // has no value of its own to override with: taken off, the layer has its main's again, as an
    // inspector edit there clears it.
    expect(promo).toMatchObject({
      overrides: { sale: { fill: "$color-surface", textStyle: "Body" } },
    });
    expect(
      (promo as { overrides: Record<string, object> }).overrides.sale
    ).not.toHaveProperty("radius");
    expect(useComponents.getState().components[0]).toMatchObject({
      tree: { children: [{ fill: "$color-accent", radius: 4 }] },
    });
  });

  it("neither copies a page's look nor pastes onto it (ADR 0011)", async () => {
    homeWith([lede]);
    const kinds = itemsOf(menuFor(nodeAt(HOME, "home")) ?? []).map((e) =>
      e.kind === "item" ? e.action.act.kind : null
    );
    expect(kinds).not.toContain("copyStyle");
    expect(kinds).not.toContain("pasteStyle");
    await choose(nodeAt(HOME, "lede"), { kind: "copyStyle" });
    select({ frame: HOME, nodeId: "home" });
    expect(runCommand("copyStyle")).toBe(false);
    expect(runCommand("pasteStyle")).toBe(false);
    expect(sent("documents.apply")).toEqual([]);
  });

  it("by their keys, copy the node the inspector shows and paste onto the selection", async () => {
    homeWith([text("title", { fill: "$color-accent" }), lede, text("cta")]);
    expect(runCommand("pasteStyle")).toBe(false);
    selectMany([
      { frame: HOME, nodeId: "title" },
      { frame: HOME, nodeId: "lede" },
    ]);
    expect(runCommand("copyStyle")).toBe(true);
    expect(toasts).toEqual(["Copied the style of title"]);
    select({ frame: HOME, nodeId: "cta" });
    await runCommand("pasteStyle");
    expect(lastEdit()).toMatchObject({
      label: "Paste style",
      ops: [{ id: "cta", set: { fill: "$color-accent" } }],
    });
  });

  it("are in the Actions bar, with the selection's menu, showing their keys", () => {
    homeWith([lede]);
    select({ frame: HOME, nodeId: "lede" });
    // Paste style greyed out, as it is with nothing copied, is not offered.
    expect(
      actionCommands().find((c) => c.title === "Paste style")
    ).toBeUndefined();
    runCommand("copyStyle");
    const keysOf = (title: string) =>
      actionCommands().find((c) => c.title === title)?.keys;
    expect(keysOf("Copy style")).toBe(isMac ? "⌥⌘C" : "Ctrl+Alt+C");
    expect(keysOf("Paste style")).toBe(isMac ? "⌥⌘V" : "Ctrl+Alt+V");
  });
});

/**
 * Every kind of action of every menu: the type checker asks for one more here when an action is
 * added, and the sweep below finds it in a menu and runs it.
 */
const EVERY_ACTION = {
  canvas: { command: true, comment: true, paste: true },
  canvasEntry: {
    adopt: true,
    delete: true,
    duplicate: true,
    duplicateWithAgent: true,
    exportScreens: true,
    move: true,
    openCanvas: true,
    readyAll: true,
    rename: true,
    updateFromCode: true,
  },
  comment: {
    copyText: true,
    delete: true,
    note: true,
    open: true,
    resolve: true,
    selectElement: true,
    send: true,
  },
  component: {
    copyName: true,
    delete: true,
    implement: true,
    insert: true,
    insertCanvas: true,
    openBoard: true,
    resetLook: true,
    takeOver: true,
    updateFromCode: true,
  },
  node: {
    arrange: true,
    ask: true,
    comment: true,
    copy: true,
    copyCode: true,
    copyLink: true,
    copyPng: true,
    copyRef: true,
    copyStyle: true,
    copySvg: true,
    cut: true,
    delete: true,
    detach: true,
    duplicate: true,
    editComponent: true,
    editText: true,
    hide: true,
    link: true,
    linkUrl: true,
    lock: true,
    makeApp: true,
    paste: true,
    pasteStyle: true,
    rename: true,
    saveSvg: true,
    selectLayerUnder: true,
    selectParent: true,
    swap: true,
    unwrap: true,
    variations: true,
    viewCode: true,
    wrap: true,
    zoomTo: true,
  },
  page: {
    adopt: true,
    comment: true,
    copyLink: true,
    copyPng: true,
    copyTo: true,
    delete: true,
    duplicate: true,
    exportScreens: true,
    goTo: true,
    implement: true,
    markImplemented: true,
    newVariation: true,
    paste: true,
    preset: true,
    ready: true,
    readyAll: true,
    removeUrl: true,
    rename: true,
    setUrl: true,
    state: true,
    unlink: true,
    unmarkExploration: true,
    updateFromCode: true,
    variations: true,
    zoomTo: true,
  },
  points: { command: true },
  thread: {
    delete: true,
    follow: true,
    markUnread: true,
    open: true,
    rename: true,
    stop: true,
  },
} satisfies {
  [A in MenuAction as A["on"]]: Record<A["act"]["kind"], true>;
};

describe("Swap component… (ADR 0015)", () => {
  beforeEach(setUp);

  it("replaces the instance with the component picked, in place, keeping its id", async ({
    onTestFinished,
  }) => {
    picked.name = "Badge";
    onTestFinished(() => {
      picked.name = null;
    });
    await choose(nodeAt(HOME, "promo"), { kind: "swap" });
    expect(lastEdit()).toEqual({
      label: "Swap for Badge",
      ops: [
        expect.objectContaining({
          doc: HOME,
          ids: ["promo"],
          node: expect.objectContaining({ component: "Badge", id: "promo" }),
          op: "replace",
        }),
      ],
    });
  });

  it("changes nothing when the picker is dismissed", async () => {
    await choose(nodeAt(HOME, "promo"), { kind: "swap" });
    expect(sent("documents.apply")).toEqual([]);
  });
});

/** Targets whose menus between them hold every kind of action. */
const everyTarget = (): MenuTarget[] => [
  nodeAt(HOME, "title"),
  // Right-clicked: the layers under the pointer (ADR 0024).
  { at: { x: 10, y: 10 }, frame: HOME, kind: "node", nodeId: "title" },
  nodeAt(HOME, "hero"),
  nodeAt(HOME, "promo"),
  // A vector, which copies and saves as SVG (ADR 0027).
  nodeAt(CANVAS, "logo"),
  homePage,
  { kind: "page", pageId: ABOUT },
  // Kept as an exploration, which no code draws (ADR 0017).
  { kind: "page", pageId: BOARD },
  { kind: "page", pageId: BOLD },
  { canvasId: "", kind: "canvasEntry" },
  { at: { x: 100, y: 100 }, kind: "canvas" },
  { commentId: "c1", kind: "comment" },
  {
    kind: "component",
    make: () => text("made"),
    name: "Card",
  },
  // An app component, deleted; a system component whose look is the project's, reset.
  { kind: "component", make: () => text("made"), name: "Promo" },
  { kind: "component", make: () => text("made"), name: "Button" },
  { inList: true, kind: "thread", threadId: "t1" },
  // The points of the vector opened for them (ADR 0027).
  LOGO_POINTS,
];

const CONTACT = "contact.page.json";
const BOARD = "board.page.json";

/**
 * The stores as the menus between them show every item: something copied and selected, a page
 * implemented, a component whose code changed, two picked together, an agent at work.
 */
const setUpForEvery = () => {
  setUp();
  useClipboard.setState({ nodes: [text("copied")] });
  useCopiedStyle.setState({ style: { fields: { fill: "red" }, type: "text" } });
  select({ frame: HOME, nodeId: "title" });
  useProject.setState((s) => ({
    pages: [...s.pages, page(CONTACT, "Contact"), page(BOARD, "Board")],
  }));
  usePagePicks.getState().set([BOLD, CONTACT]);
  useImplementation.setState({
    byTarget: {
      [ABOUT]: { files: ["src/about.tsx"], status: "implemented" },
      [BOARD]: { files: [], status: "exploration" },
      "component:Card": {
        codeChanged: true,
        files: ["src/card.tsx"],
        status: "changed",
      },
    },
  } as never);
  useAgents.setState({ threads: [{ ...thread, status: "running" }] });
  useComponents.setState((s) => ({
    components: [
      ...s.components,
      {
        base: { root: { radius: 4 } },
        name: "Button",
        origin: "system",
        states: {},
        variants: {},
        version: 1,
      },
    ],
  }));
};

describe("Copy as code (ADR 0010)", () => {
  it("puts the element's HTML, as the server writes it, on the clipboard", async () => {
    fakeApi.respond("code.write", ({ format, node }) => ({
      code: `<p>${node.id}</p>`,
      language: format ?? "tsx",
    }));
    // Copy as › Code › HTML with Tailwind classes (ADR 0010).
    const code = submenu(nodeAt(HOME, "title"), "copyAs")?.entries.find(
      (e) => e.kind === "submenu" && e.id === "code"
    );
    const html =
      code?.kind === "submenu" &&
      code.entries.find((e) => e.kind === "item" && e.label.startsWith("HTML"));
    expect(html).toMatchObject({
      action: { act: { format: "html", kind: "copyCode" } },
    });
    await runMenuAction((html as Extract<MenuEntry, { kind: "item" }>).action);
    expect(fakeApi.calls.at(-1)).toMatchObject({
      input: { format: "html", imports: false, node: { id: "title" } },
      method: "code.write",
    });
    expect(await navigator.clipboard.readText()).toBe("<p>title</p>");
  });
});

describe("Copy as SVG (ADR 0027)", () => {
  it("puts a vector's SVG file, sized as it is drawn, on the clipboard", async () => {
    setUp();
    const svg = submenu(nodeAt(CANVAS, "logo"), "copyAs")?.entries.find(
      (e) => e.kind === "item" && e.label === "SVG"
    );
    expect(svg).toMatchObject({ action: { act: { kind: "copySvg" } } });
    await runMenuAction((svg as Extract<MenuEntry, { kind: "item" }>).action);
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(copied).toContain('width="24"');
    expect(copied).toContain('d="M0 0L24 0L24 24Z"');
  });

  it("offers SVG on a vector only", () => {
    setUp();
    const copyAs = (target: MenuTarget) =>
      submenu(target, "copyAs")?.entries.map((e) =>
        e.kind === "item" ? e.label : e.kind
      );
    expect(copyAs(nodeAt(HOME, "title"))).not.toContain("SVG");
    expect(copyAs(nodeAt(CANVAS, "logo"))).toContain("SVG");
  });
});

describe("Copy as PNG (ADR 0010)", () => {
  const sizes = (target: MenuTarget) =>
    [1, 2, 3, 4].map(
      (scale) => itemOf(target, { kind: "copyPng", scale }).detail
    );

  it("shows each PNG's size, the page's root as its frame draws it at each scale", ({
    onTestFinished,
  }) => {
    const measure = vi
      .spyOn(EditorFrame.prototype, "measure")
      .mockReturnValue({ home: { height: 900.4, width: 1440, x: 0, y: 0 } });
    onTestFinished(() => measure.mockRestore());
    expect(sizes(homePage)).toEqual([
      "1440 × 901",
      "2880 × 1801",
      "4320 × 2702",
      "5760 × 3602",
    ]);
    // Each menu read measures the page's root in its frame.
    expect(new Set(measure.mock.calls.map((c) => JSON.stringify(c)))).toEqual(
      new Set([JSON.stringify([["home"]])])
    );
  });

  it("shows the size of the nodes selected as one box, the smallest holding them, inside the page", ({
    onTestFinished,
  }) => {
    const rects = {
      cta: { height: 40, width: 100, x: 10, y: 20 },
      // The page's root, which the box is cut from.
      home: { height: 900, width: 1440, x: 0, y: 0 },
      // Hidden: measured as a point, and drawn nowhere in the picture.
      lede: { height: 0, width: 0, x: -300, y: -400 },
      // Partly outside the page: the picture holds only what is inside it.
      title: { height: 10, width: 50, x: 200, y: -5 },
    };
    const measure = vi
      .spyOn(EditorFrame.prototype, "measure")
      .mockImplementation((asked) =>
        Object.fromEntries(
          Object.entries(rects).filter(([id]) => asked.includes(id))
        )
      );
    onTestFinished(() => measure.mockRestore());
    selectMany([
      { frame: HOME, nodeId: "title" },
      { frame: HOME, nodeId: "cta" },
      { frame: HOME, nodeId: "lede" },
    ]);
    expect(sizes(nodeAt(HOME, "title"))[1]).toBe("480 × 120");
  });

  it("shows no size while the frame has not drawn what it pictures", ({
    onTestFinished,
  }) => {
    const measure = vi
      .spyOn(EditorFrame.prototype, "measure")
      .mockReturnValue({});
    onTestFinished(() => measure.mockRestore());
    expect(sizes(homePage)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("pictures the page as the frame its menu was right-clicked in draws it, its root at the scale chosen", async ({
    onTestFinished,
  }) => {
    const shot = vi
      .spyOn(EditorFrame.prototype, "screenshot")
      .mockResolvedValue(null);
    onTestFinished(() => shot.mockRestore());
    await choose(
      { ...homePage, at: { x: 10, y: 10 } },
      { kind: "copyPng", scale: 2 }
    );
    expect((shot.mock.contexts[0] as EditorFrame | undefined)?.id).toBe(HOME);
    expect(shot.mock.calls).toEqual([[["home"], 2]]);
  });

  it("pictures the page's own frame from a menu opened outside it: the Layers panel, its title, the keyboard", async ({
    onTestFinished,
  }) => {
    const shot = vi
      .spyOn(EditorFrame.prototype, "screenshot")
      .mockResolvedValue(null);
    onTestFinished(() => shot.mockRestore());
    await choose(homePage, { kind: "copyPng", scale: 4 });
    expect((shot.mock.contexts[0] as EditorFrame | undefined)?.id).toBe(HOME);
    expect(shot.mock.calls).toEqual([[["home"], 4]]);
  });
});

const LOGO_POINTS: MenuTarget = {
  frame: CANVAS,
  kind: "points",
  nodeId: "logo",
};

/** The logo opened for its points, as a square whose corners are rounded by 6. */
const openLogo = () =>
  useVectorEdit.setState({
    layers: layersOf(
      {
        height: 24,
        id: "logo",
        paths: [{ d: "M0 0L24 0L24 24L0 24Z" }],
        radius: 6,
        type: "vector",
        width: 24,
      },
      { height: 24, width: 24, x: 0, y: 0 }
    ),
    selected: new Set(),
    target: { frame: CANVAS, nodeId: "logo" },
  });

/** Closes the logo, its points and selection with it. */
const closeLogo = () =>
  useVectorEdit.setState(useVectorEdit.getInitialState(), true);

describe("the points menu (ADR 0027)", () => {
  beforeEach(setUp);

  it("offers to select the rounded corners, and those of a selected corner's radius", ({
    onTestFinished,
  }) => {
    openLogo();
    onTestFinished(closeLogo);
    expect(labels(menuFor(LOGO_POINTS) ?? undefined)).toEqual([
      "Select rounded corners",
      "Select corners with this radius",
      "separator",
      "Turn into rounded corners",
    ]);
  });

  it("offers only what it can do: nothing selected has a radius, and no curve draws a corner", ({
    onTestFinished,
  }) => {
    openLogo();
    onTestFinished(closeLogo);
    expect(
      itemsOf(menuFor(LOGO_POINTS) ?? []).map(
        (e) => "disabled" in e && e.disabled
      )
    ).toEqual([false, true, true]);
  });

  it("selects the rounded corners", async ({ onTestFinished }) => {
    openLogo();
    onTestFinished(closeLogo);
    const [all] = itemsOf(menuFor(LOGO_POINTS) ?? []);
    await runMenuAction((all as Extract<MenuEntry, { kind: "item" }>).action);
    expect(useVectorEdit.getState().selected.size).toBe(4);
  });

  it("is not there for a vector that is not open", () => {
    expect(menuFor(LOGO_POINTS)).toBeNull();
  });
});

describe("setting a corner radius (ADR 0027)", () => {
  beforeEach(setUp);

  it("sets one radius on corners of mixed radii in one undo step", async ({
    onTestFinished,
  }) => {
    openLogo();
    onTestFinished(closeLogo);
    const { layers } = useVectorEdit.getState();
    const mixed = setRadius(layers, new Set(["0.0.0.0"]), 2);
    const every = new Set(["0.0.0.0", "0.0.0.1", "0.0.0.2", "0.0.0.3"]);
    await commitLayers(setRadius(mixed, every, 9), "Round the corners");
    expect(sent("documents.apply")).toHaveLength(1);
    expect(lastEdit()).toMatchObject({
      label: "Round the corners",
      ops: [
        {
          id: "logo",
          op: "update",
          set: { paths: [{ corners: { "0": 9, "1": 9, "2": 9, "3": 9 } }] },
        },
      ],
    });
  });
});

describe("every action", () => {
  it("is in a menu, and runs", async ({ onTestFinished }) => {
    // What the home page has under the right-clicked point: the title, in the hero.
    const hit = vi
      .spyOn(EditorFrame.prototype, "hitTest")
      .mockReturnValue(["home", "hero", "title"]);
    onTestFinished(() => hit.mockRestore());
    setUpForEvery();
    openLogo();
    onTestFinished(closeLogo);
    const seen = new Map<string, MenuAction>();
    for (const target of everyTarget()) {
      for (const item of itemsOf(menuFor(target) ?? [])) {
        if (item.kind === "item") {
          const key = `${item.action.on}.${item.action.act.kind}`;
          if (!seen.has(key)) {
            seen.set(key, item.action);
          }
        }
      }
    }
    const every = Object.entries(EVERY_ACTION).flatMap(([on, kinds]) =>
      Object.keys(kinds).map((kind) => `${on}.${kind}`)
    );
    const missing = every.filter((key) => !seen.has(key));
    expect(missing).toEqual([]);
    for (const [key, action] of seen) {
      setUpForEvery();
      try {
        // biome-ignore lint/performance/noAwaitInLoops: each runs on the stores set up again for it.
        await runMenuAction(action);
      } catch (error) {
        throw new Error(`${key} failed`, { cause: error });
      }
    }
  });
});
