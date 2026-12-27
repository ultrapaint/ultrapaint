import type { DesignNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import {
  canvasEntries,
  canvasListEntries,
  commentEntries,
  componentEntries,
  type Entry,
  type NodeFacts,
  nodeEntries,
  pageEntries,
  tidy,
} from "./menu-model.ts";

const text: DesignNode = {
  id: "t1",
  role: "paragraph",
  text: "Hello",
  type: "text",
};
const row: DesignNode = { children: [text], id: "r1", type: "row" };
const page: DesignNode = { children: [row], id: "home", type: "page" };

const facts = (over: Partial<NodeFacts> = {}): NodeFacts => ({
  canPaste: false,
  canPasteStyle: false,
  count: 1,
  frame: { kind: "page", page: "home.page.json" },
  hidden: false,
  index: 1,
  node: row,
  parentSelectable: true,
  siblings: 3,
  wrappable: true,
  ...over,
});

type Action = { kind: string } & Record<string, unknown>;

/** Every entry of a menu, a submenu's after it. */
const all = (entries: readonly Entry[]): Entry[] =>
  entries.flatMap((e) => (e.kind === "submenu" ? [e, ...all(e.entries)] : [e]));

/** What each item does and each submenu gathers, in order. */
const kinds = (entries: readonly Entry[]): string[] =>
  all(entries).flatMap((e) => {
    if (e.kind === "item") {
      return [(e.action as Action).kind];
    }
    return e.kind === "submenu" ? [e.id] : [];
  });

/** Copy as's PNG items, a scale each (ADR 0010). */
const PNGS = [1, 2, 3, 4].map((scale) => ({ kind: "copyPng", scale }));

/** Copy as's PNG items of a menu, a scale each. */
const pngItems = (entries: readonly Entry[]) =>
  all(entries).flatMap((e) =>
    e.kind === "item" && (e.action as Action).kind === "copyPng" ? [e] : []
  );

/** Whether each PNG item, at each scale, is greyed out. */
const pngsGreyed = (entries: readonly Entry[]) =>
  pngItems(entries).map((e) => e.disabled === true);

/** Whether an action is the one described: every field said is as said. */
const matches = (action: unknown, what: Action) =>
  Object.entries(what).every(
    ([key, value]) => (action as Action)[key] === value
  );

/** The submenu of an id or the first item of an action's kind, or the item of that action. */
const find = (entries: readonly Entry[], what: string | Action) =>
  all(entries).find((e) => {
    if (typeof what !== "string") {
      return e.kind === "item" && matches(e.action, what);
    }
    return (
      (e.kind === "submenu" && e.id === what) ||
      (e.kind === "item" && (e.action as Action).kind === what)
    );
  });

/** A submenu's entries, an item by its action and the rest by their kind. */
const inside = (entry: Entry | undefined) =>
  entry?.kind === "submenu"
    ? entry.entries.map((e) => (e.kind === "item" ? e.action : e.kind))
    : [];

describe("tidy", () => {
  it("drops separators at the ends, doubled ones and left-out items", () => {
    const sep: Entry = { kind: "separator" };
    const a: Entry = { action: "a", kind: "item", label: "A" };
    expect(tidy([sep, a, false, sep, null, sep, a, sep])).toEqual([a, sep, a]);
  });
});

describe("the node menu", () => {
  it("offers a link to a page, back or a URL, only in a page", () => {
    const linked = { ...text, link: "pricing.page.json" };
    const entries = nodeEntries(
      facts({
        linkTargets: [{ name: "Pricing", path: "pricing.page.json" }],
        node: linked,
      })
    );
    expect(
      find(entries, { kind: "link", to: "pricing.page.json" })
    ).toMatchObject({
      checked: true,
    });
    expect(find(entries, { kind: "link", to: null })).toMatchObject({
      label: "Remove link",
    });
    expect(
      kinds(nodeEntries(facts({ frame: { kind: "node", node: "r1" } })))
    ).not.toContain("link");
  });

  it("offers text editing on text only, and unwrapping on containers only", () => {
    expect(kinds(nodeEntries(facts({ node: text })))).toContain("editText");
    expect(kinds(nodeEntries(facts({ node: text })))).not.toContain("unwrap");
    expect(kinds(nodeEntries(facts()))).toContain("unwrap");
    expect(kinds(nodeEntries(facts()))).not.toContain("editText");
  });

  it("leaves out what cannot be done to a page's root", () => {
    const got = kinds(
      nodeEntries(facts({ node: page, parentSelectable: false }))
    );
    for (const id of ["copy", "duplicate", "wrap", "arrange", "delete"]) {
      expect(got).not.toContain(id);
    }
    expect(got).toContain("paste");
  });

  it("greys out moves that go nowhere", () => {
    const first = nodeEntries(facts({ index: 0 }));
    expect(find(first, { kind: "arrange", to: "up" })).toMatchObject({
      disabled: true,
    });
    expect(find(first, { kind: "arrange", to: "down" })).toMatchObject({
      disabled: false,
    });
    const only = nodeEntries(facts({ index: 0, siblings: 1 }));
    expect(find(only, "arrange")).toMatchObject({ disabled: true });
  });

  it("pastes only with something copied", () => {
    expect(find(nodeEntries(facts()), "paste")).toMatchObject({
      disabled: true,
    });
    expect(find(nodeEntries(facts({ canPaste: true })), "paste")).toMatchObject(
      { disabled: false }
    );
  });

  it("comments on a node beside the pages, and selects a parent only when there is one", () => {
    const loose = kinds(
      nodeEntries(
        facts({
          frame: { kind: "node", node: "r1" },
          parentSelectable: false,
        })
      )
    );
    expect(loose).toContain("comment");
    expect(loose).not.toContain("selectParent");
  });

  describe("the layers under the pointer (ADR 0024)", () => {
    /** The text in a row on the page, right-clicked on the text, the row selected. */
    const under = [
      { id: "t1", label: "Hello", selected: false },
      { id: "r1", label: "Row", selected: true },
      { id: "home", label: "Home", selected: false },
    ];

    it("are listed in Select layer, deepest first and the page last, the selected ones ticked", () => {
      const layers = find(nodeEntries(facts({ layersUnder: under })), "layers");
      expect(layers).toMatchObject({ label: "Select layer" });
      expect(
        layers?.kind === "submenu" &&
          layers.entries.map((e) =>
            e.kind === "item" ? [e.label, e.action, e.checked === true] : e
          )
      ).toEqual([
        ["Hello", { id: "t1", kind: "selectLayerUnder" }, false],
        ["Row", { id: "r1", kind: "selectLayerUnder" }, true],
        ["Home", { id: "home", kind: "selectLayerUnder" }, false],
      ]);
    });

    it("sit with Select parent", () => {
      const order = kinds(nodeEntries(facts({ layersUnder: under })));
      expect(order.indexOf("layers")).toBe(order.indexOf("selectParent") + 1);
    });

    it("are not offered without a point", () => {
      expect(kinds(nodeEntries(facts()))).not.toContain("layers");
    });

    it("are not offered when there is only one", () => {
      expect(
        kinds(nodeEntries(facts({ layersUnder: under.slice(0, 1) })))
      ).not.toContain("layers");
    });

    it("are offered for several selected as for one", () => {
      expect(
        inside(
          find(nodeEntries(facts({ count: 2, layersUnder: under })), "layers")
        )
      ).toHaveLength(3);
    });
  });

  it("offers a node of a tree on its board nothing of a page's, but what it does to the node", () => {
    const onBoard = kinds(
      nodeEntries(
        facts({
          frame: {
            item: "Promo",
            kind: "board",
            name: "component",
            view: "library",
          },
        })
      )
    );
    for (const kind of [
      "comment",
      "makeApp",
      "link",
      "viewCode",
      "copyLink",
      "copyRef",
    ]) {
      expect(onBoard, kind).not.toContain(kind);
    }
    expect(onBoard).toEqual(
      expect.arrayContaining(["rename", "wrap", "hide", "delete"])
    );
  });

  it("locks a node, and unlocks a locked one, but not a page", () => {
    expect(find(nodeEntries(facts()), "lock")).toMatchObject({
      label: "Lock",
    });
    expect(
      find(nodeEntries(facts({ node: { ...row, locked: true } })), "lock")
    ).toMatchObject({ label: "Unlock" });
    expect(find(nodeEntries(facts({ node: page })), "lock")).toBeUndefined();
  });

  it("says Show when every node it acts on is hidden", () => {
    expect(find(nodeEntries(facts({ hidden: true })), "hide")).toMatchObject({
      label: "Show",
    });
    expect(find(nodeEntries(facts()), "hide")).toMatchObject({
      label: "Hide",
    });
  });
});

describe("Copy as", () => {
  const board = facts({
    frame: { item: "Promo", kind: "board", name: "component", view: "library" },
  });
  const layer = facts({ layer: true, node: text });
  const labelsIn = (entry: Entry | undefined) =>
    entry?.kind === "submenu"
      ? entry.entries.map((e) => ("label" in e ? e.label : e.kind))
      : [];

  it("follows Copy, before Paste and Duplicate", () => {
    const labels = nodeEntries(facts()).map((e) =>
      e.kind === "separator" ? "—" : e.label
    );
    expect(labels.slice(0, 4)).toEqual([
      "Copy",
      "Copy as",
      "Paste",
      "Duplicate",
    ]);
  });

  it("holds the code, the pictures, then what finds or repeats the element", () => {
    const copyAs = find(nodeEntries(facts()), "copyAs");
    expect(copyAs).toMatchObject({ kind: "submenu", label: "Copy as" });
    expect(labelsIn(copyAs)).toEqual([
      "JSX with Tailwind classes",
      "HTML with Tailwind classes",
      "separator",
      "PNG 1×",
      "PNG 2×",
      "PNG 3×",
      "PNG 4×",
      "separator",
      "Style",
      "Link",
      "Element ID",
    ]);
    expect(inside(copyAs)).toEqual([
      { format: "tsx", kind: "copyCode" },
      { format: "html", kind: "copyCode" },
      "separator",
      ...PNGS,
      "separator",
      { kind: "copyStyle" },
      { kind: "copyLink" },
      { kind: "copyRef" },
    ]);
  });

  it("copies several as it copies one", () => {
    const several = nodeEntries(facts({ count: 3 }));
    expect(find(several, "copyCode")).not.toMatchObject({ disabled: true });
    expect(pngsGreyed(several)).toEqual([false, false, false, false]);
  });

  it("belongs to an instance's layer without a comment or its code, which are its main component's", () => {
    const got = kinds(nodeEntries(layer));
    expect(got).not.toContain("comment");
    expect(got).not.toContain("viewCode");
  });

  it("holds no code for a board's node, which has none, nor for an instance's layer, whose code is its main component's", () => {
    expect(inside(find(nodeEntries(board), "copyAs"))).toEqual([
      ...PNGS,
      "separator",
      { kind: "copyStyle" },
    ]);
    expect(inside(find(nodeEntries(layer), "copyAs"))).toEqual([
      ...PNGS,
      "separator",
      { kind: "copyStyle" },
      { kind: "copyLink" },
      { kind: "copyRef" },
    ]);
  });

  const sizesOf = (f: NodeFacts) =>
    pngItems(nodeEntries(f)).map((e) => e.detail);

  it("shows at each PNG the size it comes out at, rounded up, once the frame has drawn it", () => {
    const box = { height: 900.2, width: 1440 };
    const pictured = { box, whole: box };
    expect(sizesOf(facts({ pictured }))).toEqual([
      "1440 × 901",
      "2880 × 1801",
      "4320 × 2701",
      "5760 × 3601",
    ]);
    expect(sizesOf(facts())).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    // Greyed out, a PNG has no size to show.
    expect(sizesOf(facts({ hidden: true, pictured }))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("shows a PNG smaller than asked where its page's picture is larger than a canvas holds", () => {
    // A 1440 × 10,000 page is drawn at most 32,767 tall: 3.28× where 4× is asked.
    const pictured = {
      box: { height: 100, width: 400 },
      whole: { height: 10_000, width: 1440 },
    };
    expect(sizesOf(facts({ pictured }))).toEqual([
      "400 × 100",
      "800 × 200",
      "1200 × 300",
      "1311 × 328",
    ]);
  });

  it("greys PNG out when every node it acts on is hidden", () => {
    expect(pngsGreyed(nodeEntries(facts({ hidden: true })))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(pngsGreyed(nodeEntries(facts()))).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });
});

describe("the node menu, several selected", () => {
  const several = nodeEntries(facts({ count: 3, node: text }));

  it("says how many it deletes", () => {
    expect(find(several, "delete")).toMatchObject({
      destructive: true,
      label: "Delete 3 elements",
    });
  });

  it("leaves out what is about one node only", () => {
    for (const id of [
      "editText",
      "rename",
      "viewCode",
      "comment",
      "selectParent",
      "copyLink",
      "copyRef",
      "arrange",
    ]) {
      expect(find(several, id), id).toBeUndefined();
    }
  });

  it("keeps what acts on all of them", () => {
    for (const id of [
      { kind: "ask", newChat: false },
      { kind: "ask", newChat: true },
      "copy",
      "duplicate",
      "wrap",
      "hide",
      "delete",
    ]) {
      expect(find(several, id)).not.toMatchObject({ disabled: true });
    }
  });

  it("wraps them together only when they are siblings", () => {
    expect(
      find(nodeEntries(facts({ count: 2, wrappable: false })), "wrap")
    ).toMatchObject({ disabled: true });
  });

  it("is the menu it was for one node", () => {
    const one = nodeEntries(facts());
    expect(find(one, "rename")).toMatchObject({ label: "Rename…" });
    expect(find(one, "delete")).toMatchObject({ label: "Delete" });
  });
});

describe("the page menu", () => {
  const base = {
    canPaste: false,
    canvases: [{ id: "", name: "App" }],
    count: 1,
    implementation: "draft" as const,
    onCanvas: true,
    preset: "mobile" as const,
    route: "/",
    statesFree: [],
    variantsFree: ["bold"],
  };

  it("offers in Copy as its PNG at each scale and its link, first of the menu", () => {
    const menu = pageEntries(base);
    expect(inside(find(menu, "copyAs"))).toEqual([
      ...PNGS,
      "separator",
      { kind: "copyLink" },
    ]);
    expect(menu[0]).toMatchObject({ label: "Copy as" });
  });

  it("offers its link alone off the canvas, where no frame draws the page", () => {
    const got = kinds(pageEntries({ ...base, onCanvas: false }));
    for (const kind of ["copyAs", "copyCode", "copyPng"]) {
      expect(got).not.toContain(kind);
    }
    expect(got).toContain("copyLink");
  });

  it("offers for several pages only what acts on all of them, and counts what it changes", () => {
    const menu = pageEntries({ ...base, count: 3 });
    expect(menu.map((e) => (e.kind === "separator" ? "—" : e.label))).toEqual([
      "Copy 3 pages to canvas",
      "Move 3 pages to canvas",
      "Export screens…",
      "Code",
      "—",
      "Delete 3 pages",
    ]);
  });

  it("asks at once where a submenu would hold one item", () => {
    const menu = pageEntries({ ...base, canvases: [] });
    expect(
      find(menu, { canvas: null, kind: "copyTo", move: false })
    ).toMatchObject({ label: "Copy to a new canvas…" });
    expect(find(menu, { kind: "state", state: null })).toMatchObject({
      label: "Draw a state…",
    });
    expect(
      inside(find(pageEntries({ ...base, statesFree: ["empty"] }), "state"))
    ).toEqual([
      { kind: "state", state: "empty" },
      "separator",
      { kind: "state", state: null },
    ]);
  });

  it("marks the current viewport", () => {
    expect(
      find(pageEntries(base), { kind: "preset", preset: "mobile" })
    ).toMatchObject({
      checked: true,
    });
    expect(
      find(pageEntries(base), { kind: "preset", preset: "desktop" })
    ).toMatchObject({
      checked: false,
    });
  });

  it("keeps to what the presentation can show", () => {
    const got = kinds(pageEntries({ ...base, onCanvas: false }));
    expect(got).not.toContain("zoomTo");
    expect(got).not.toContain("preset");
    expect(got).toContain("rename");
    expect(got).toContain("delete");
  });

  it("copies and moves into the other canvases, the root one among them", () => {
    const copy = find(pageEntries(base), "copyTo");
    expect(copy).toMatchObject({ label: "Copy to canvas" });
    expect(inside(copy)).toEqual([
      { canvas: "", kind: "copyTo", move: false },
      "separator",
      { canvas: null, kind: "copyTo", move: false },
    ]);
    expect(inside(find(pageEntries(base), "moveTo"))).toContainEqual({
      canvas: "",
      kind: "copyTo",
      move: true,
    });
    expect(find(pageEntries({ ...base, count: 3 }), "moveTo")).toMatchObject({
      label: "Move 3 pages to canvas",
    });
  });

  it("copies a base page as a new variation (ADR 0021)", () => {
    expect(kinds(pageEntries(base))).toContain("newVariation");
  });

  it("copies no state's page as a variation", () => {
    expect(kinds(pageEntries({ ...base, state: "empty" }))).not.toContain(
      "newVariation"
    );
  });

  it("links one page to its code, or brings several in at once (ADR 0017)", () => {
    const one = kinds(pageEntries(base));
    expect(one).toContain("implement");
    expect(one).toContain("adopt");
    expect(one).toContain("ready");
    expect(
      kinds(pageEntries({ ...base, implementation: "implemented" }))
    ).not.toContain("adopt");
    const several = pageEntries({ ...base, count: 3 });
    expect(find(several, "readyAll")).toMatchObject({
      label: "Mark 3 pages ready",
    });
    expect(find(several, "adopt")).toMatchObject({
      label: "Find their code with an agent",
    });
    expect(kinds(several)).not.toContain("implement");
    expect(kinds(several)).not.toContain("markImplemented");
  });

  it("updates several pages from their code, beside finding it (ADR 0017)", () => {
    expect(
      find(pageEntries({ ...base, count: 3 }), "updateFromCode")
    ).toMatchObject({ label: "Update them from code" });
  });

  it("updates one page not linked yet from its code, as its Code tab's menu does (ADR 0017)", () => {
    expect(find(pageEntries(base), "updateFromCode")).toMatchObject({
      label: "Update from code",
    });
    expect(
      kinds(pageEntries({ ...base, implementation: "changed" }))
    ).not.toContain("updateFromCode");
  });

  it("exports the screens of the pages picked, one or several, in or out of the canvas (ADR 0008)", () => {
    for (const f of [
      base,
      { ...base, count: 3 },
      { ...base, onCanvas: false },
    ]) {
      expect(find(pageEntries(f), "exportScreens")).toMatchObject({
        label: "Export screens…",
      });
    }
  });
});

describe("the menu of a canvas in the list", () => {
  const base = { current: false, first: false, last: false, only: false };

  it("opens another canvas, and keeps the last one from being deleted", () => {
    expect(kinds(canvasListEntries(base))).toContain("openCanvas");
    expect(kinds(canvasListEntries({ ...base, current: true }))).not.toContain(
      "openCanvas"
    );
    expect(
      find(canvasListEntries({ ...base, only: true }), "delete")
    ).toMatchObject({
      disabled: true,
    });
  });

  it("brings every page of a canvas in: ready, or linked to its code by an agent", () => {
    expect(find(canvasListEntries(base), "readyAll")).toMatchObject({
      label: "Mark every page ready",
    });
    expect(find(canvasListEntries(base), "adopt")).toMatchObject({
      label: "Find their code with an agent",
    });
  });

  it("updates its pages from their code (ADR 0017)", () => {
    expect(find(canvasListEntries(base), "updateFromCode")).toMatchObject({
      label: "Update them from code",
    });
  });

  it("exports the screens of every page of it (ADR 0008)", () => {
    expect(find(canvasListEntries(base), "exportScreens")).toMatchObject({
      label: "Export screens…",
    });
  });

  it("deletes at once, with nothing asked first for its name to announce", () => {
    expect(find(canvasListEntries(base), "delete")).toMatchObject({
      label: "Delete",
    });
  });

  it("moves only where there is room", () => {
    expect(
      find(canvasListEntries({ ...base, first: true }), {
        by: -1,
        kind: "move",
      })
    ).toMatchObject({
      disabled: true,
    });
    expect(
      find(canvasListEntries({ ...base, last: true }), { by: 1, kind: "move" })
    ).toMatchObject({
      disabled: true,
    });
  });
});

describe("the canvas menu", () => {
  it("names the comments toggle after what it does", () => {
    expect(
      find(
        canvasEntries({
          canPaste: true,
          commentsVisible: true,
          gridVisible: false,
        }),
        { id: "toggleComments", kind: "command" }
      )
    ).toMatchObject({ label: "Hide comments" });
  });

  it("adds a comment where it was opened", () => {
    expect(
      find(
        canvasEntries({
          canPaste: false,
          commentsVisible: false,
          gridVisible: false,
        }),
        "comment"
      )
    ).toMatchObject({ label: "Comment" });
  });

  it("names the grid toggle after what it does", () => {
    const entries = (gridVisible: boolean) =>
      canvasEntries({ canPaste: true, commentsVisible: true, gridVisible });
    expect(find(entries(false), { id: "grid", kind: "command" })).toMatchObject(
      {
        command: "grid",
        label: "Show grid",
      }
    );
    expect(find(entries(true), { id: "grid", kind: "command" })).toMatchObject({
      label: "Hide grid",
    });
  });
});

describe("the comment menu", () => {
  it("sends to the current session only when it is free", () => {
    const busy = commentEntries({
      current: { busy: true, id: "t1", title: "Work" },
      hasElement: false,
      onPage: true,
      resolved: false,
    });
    expect(find(busy, { kind: "send", threadId: "t1" })).toMatchObject({
      disabled: true,
    });
    expect(kinds(busy)).not.toContain("selectElement");
    const none = commentEntries({
      current: null,
      hasElement: true,
      onPage: true,
      resolved: true,
    });
    expect(find(none, "send")).toMatchObject({ label: "Send to an agent" });
    expect(find(none, { kind: "send" })).toMatchObject({
      disabled: true,
      label: "Current chat",
    });
    expect(find(none, "resolve")).toMatchObject({ label: "Reopen" });
  });

  it("makes a behaviour note only of a comment on a page, the canvas being implemented as none", () => {
    const said = { current: null, hasElement: false, resolved: false };
    expect(
      find(commentEntries({ ...said, onPage: true }), "note")
    ).toMatchObject({ label: "Make it a behaviour note" });
    expect(kinds(commentEntries({ ...said, onPage: false }))).not.toContain(
      "note"
    );
  });
});

describe("the Library's menu", () => {
  it("inserts only where there is somewhere to insert", () => {
    const got = componentEntries({
      app: true,
      codeChanged: false,
      onCanvas: true,
      ownLook: true,
      target: null,
    });
    expect(find(got, "insert")).toMatchObject({ disabled: true });
    expect(find(got, "copyName")).toMatchObject({ label: "Copy name" });
  });

  it("opens the component's board, as its row's chevron does under the pointer", () => {
    const got = componentEntries({
      app: true,
      codeChanged: false,
      onCanvas: false,
      ownLook: true,
      target: "the page",
    });
    expect(find(got, "openBoard")).toMatchObject({ label: "Open board" });
  });

  it("offers Update from code for a component whose code changed, as its board's menu does (ADR 0017)", () => {
    const card = {
      app: true,
      onCanvas: false,
      ownLook: true,
      target: "the page",
    };
    expect(
      find(componentEntries({ ...card, codeChanged: true }), "updateFromCode")
    ).toMatchObject({ label: "Update from code" });
    expect(
      find(componentEntries({ ...card, codeChanged: false }), "updateFromCode")
    ).toBeUndefined();
  });

  it("is the board's menu too, with Implement, and ends on deleting an app component or the look a system component keeps (ADR 0017)", () => {
    const base = {
      codeChanged: false,
      onCanvas: false,
      target: "the page",
    };
    const app = componentEntries({ ...base, app: true, ownLook: true });
    expect(find(app, "implement")).toMatchObject({ label: "Implement" });
    expect(find(app, "delete")).toMatchObject({
      destructive: true,
      label: "Delete component",
    });
    const ownLook = componentEntries({ ...base, app: false, ownLook: true });
    expect(find(ownLook, "resetLook")).toMatchObject({
      label: "Reset to default look",
    });
    expect(find(ownLook, "delete")).toBeUndefined();
    const defaultLook = componentEntries({
      ...base,
      app: false,
      ownLook: false,
    });
    expect(find(defaultLook, "takeOver")).toMatchObject({
      label: "Edit its look",
    });
    expect(find(defaultLook, "resetLook")).toBeUndefined();
  });
});

describe("Swap component… (ADR 0015)", () => {
  const instance: DesignNode = {
    component: "Button",
    from: "@ultrapaint/system",
    id: "save",
    type: "instance",
  };

  it("is offered on an instance", () => {
    expect(find(nodeEntries(facts({ node: instance })), "swap")).toMatchObject({
      label: "Swap component…",
    });
  });

  it("sits after Edit main component and before Detach", () => {
    const app = { ...instance, component: "Shell", from: "#app" } as DesignNode;
    const order = kinds(nodeEntries(facts({ node: app })));
    expect(
      order.slice(order.indexOf("editComponent"), order.indexOf("detach") + 1)
    ).toEqual(["editComponent", "swap", "detach"]);
  });

  it("is offered on an instance that is a layer of another", () => {
    expect(
      find(nodeEntries(facts({ layer: true, node: instance })), "swap")
    ).toBeDefined();
  });

  it("is not offered on what is no instance", () => {
    expect(find(nodeEntries(facts()), "swap")).toBeUndefined();
  });

  it("is not offered on a board, which is no page", () => {
    const onBoard = facts({
      frame: {
        item: "Promo",
        kind: "board",
        name: "component",
        view: "library",
      },
      node: instance,
    });
    expect(find(nodeEntries(onBoard), "swap")).toBeUndefined();
  });

  it("swaps one instance at a time", () => {
    expect(
      find(nodeEntries(facts({ count: 2, node: instance })), "swap")
    ).toBeUndefined();
  });
});

describe("a menu's groups (ADR 0016)", () => {
  /** What each group between two dividers offers, by its words. */
  const groups = (entries: readonly Entry[]) => {
    const out: string[][] = [[]];
    for (const e of entries) {
      if (e.kind === "separator") {
        out.push([]);
      } else {
        out.at(-1)?.push(e.label);
      }
    }
    return out;
  };

  it("run from the clipboard to Delete on an element", () => {
    expect(groups(nodeEntries(facts({ node: text })))).toEqual([
      ["Copy", "Copy as", "Paste", "Duplicate"],
      ["Rename…", "Edit text", "Link to"],
      ["Wrap in", "Arrange", "Make an app component…"],
      ["Add to chat", "Make variations…", "Comment"],
      ["Select parent", "View code"],
      ["Hide", "Lock"],
      ["Delete"],
    ]);
  });

  it("are a page's in the same order, its route beside its name", () => {
    expect(
      groups(
        pageEntries({
          canPaste: true,
          canvases: [],
          count: 1,
          implementation: "draft",
          onCanvas: true,
          preset: null,
          route: "/",
          statesFree: [],
        })
      )
    ).toEqual([
      ["Copy as", "Paste", "Duplicate"],
      ["Rename…", "Change route…", "Remove route", "Viewport"],
      ["New variation", "Draw a state…"],
      ["Add to chat", "Make variations…", "Comment"],
      ["Go to /", "Zoom to page"],
      [
        "Copy to a new canvas…",
        "Move to a new canvas…",
        "Export screens…",
        "Code",
      ],
      ["Delete"],
    ]);
  });

  it("hold five entries at most, six for a vector, which is saved as a file too", () => {
    const [clipboard] = groups(
      nodeEntries(
        facts({
          canPasteStyle: true,
          node: { ...text, type: "vector" } as unknown as DesignNode,
        })
      )
    );
    expect(clipboard).toHaveLength(6);
    const menus: readonly Entry[][] = [
      nodeEntries(facts({ canPaste: true, canPasteStyle: true })),
      nodeEntries(facts({ count: 3 })),
      canvasListEntries({
        current: false,
        first: false,
        last: false,
        only: false,
      }),
      pageEntries({
        canPaste: true,
        canvases: [],
        count: 1,
        implementation: "draft",
        onCanvas: true,
        preset: null,
        route: "/",
        statesFree: [],
      }),
    ];
    for (const menu of menus) {
      for (const group of groups(menu)) {
        expect(group.length, group.join(", ")).toBeLessThanOrEqual(5);
      }
    }
  });
});
