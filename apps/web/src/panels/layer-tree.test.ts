import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import { describe, expect, it } from "vitest";
import type { DropPosition } from "../components/ui/row-drag.ts";
import {
  dropOf,
  dropPositionAt,
  type Folds,
  filterLayers,
  findItem,
  flip,
  isOpenIn,
  type LayerItem,
  type LayerStep,
  layerScope,
  looseItem,
  NO_FOLDS,
  oneLevelFolded,
  oneLevelOpen,
  openUnless,
  pageItem,
  pageKey,
  revealed,
  startsPageGroup,
  stepOf,
  type VisibleRow,
  visibleRows,
  withQuery,
} from "./layer-tree.ts";

const text = (id: string, words: string): DesignNode => ({
  id,
  role: "paragraph",
  text: words,
  type: "text",
});

const column = (
  id: string,
  children: DesignNode[],
  name?: string
): DesignNode => ({
  children,
  id,
  type: "column",
  ...(name !== undefined && { name }),
});

const button = (id: string): DesignNode => ({
  component: "Button",
  from: "@ultrapaint/system",
  id,
  text: "Buy",
  type: "instance",
});

const page: Page = {
  canvas: "",
  file: "designs/home.page.json",
  id: "home",
  name: "Home",
  path: "home.page.json",
};

/** A page with a hero holding a title and a call to action, and a footer; a note on the canvas. */
const root: DesignNode = {
  children: [
    column("hero", [text("title", "Welcome aboard"), button("cta")], "Hero"),
    column("footer", [text("legal", "All rights reserved")], "Footer"),
  ],
  id: "root",
  type: "page",
};

const items: LayerItem[] = [
  pageItem(page, root),
  looseItem("node:note", text("note", "Remember the footer")),
];

/** The keys of a tree, depth first, each indented by its level. */
const outline = (list: readonly LayerItem[], depth = 0): string[] =>
  list.flatMap((item) => [
    `${"  ".repeat(depth)}${item.key}`,
    ...outline(item.children, depth + 1),
  ]);

describe("what the panel lists", () => {
  const note = text("note", "Remember the footer");
  const promo = column("promo-root", [text("sale", "Sale")]);
  const scope = (more: Partial<Parameters<typeof layerScope>[0]>) =>
    layerScope({
      canvasNodes: [{ frame: "node:note", node: note }],
      edited: null,
      pages: [page],
      roots: (id) => (id === page.id ? root : null),
      tree: null,
      ...more,
    });

  it("is the canvas's pages, then the nodes beside them", () => {
    const listed = scope({});
    expect(listed.heading).toBe("On the canvas");
    expect(listed.items.map((i) => i.key)).toEqual([
      "home#page",
      "node:note#note",
    ]);
    expect(listed.nodes).toEqual([note]);
    expect(listed.onCanvas).toBe(true);
  });

  it("lists an instance's own layers under it, beside the page's nodes in its slots (ADR 0015)", () => {
    const shell = {
      children: [text("mine", "Mine")],
      component: "Shell",
      from: "#app",
      id: "shell",
      type: "instance",
    } as DesignNode;
    const listed = layerScope({
      canvasNodes: [],
      edited: null,
      layersOf: (node) =>
        node.id === "shell"
          ? [column("shell/side", [text("shell/logo", "Acme")])]
          : [],
      pages: [page],
      roots: () => ({ children: [shell], id: "root", type: "page" }),
      tree: null,
    });
    expect(outline(listed.items)).toEqual([
      "home#page",
      "  home#shell",
      "    home#shell/side",
      "      home#shell/logo",
      "    home#mine",
    ]);
    const [home] = listed.items;
    const layer = home?.children[0]?.children[0];
    const mine = home?.children[0]?.children[1];
    // A layer is the main component's to move: nothing lands on it, and it lands nowhere.
    expect(
      layer && mine && dropPositionAt(mine, layer, 0.5, () => true)
    ).toBeNull();
    expect(
      layer && mine && dropPositionAt(layer, mine, 0.1, () => true)
    ).toBeNull();
  });

  it("is the tree of an app component edited in place, alone, once it is read", () => {
    const edited = { component: "Promo", frame: page.id, root: promo };
    expect(scope({ edited })).toMatchObject({
      heading: "Editing Promo",
      items: [{ frame: page.id, key: "home#promo-root" }],
      onCanvas: false,
    });
    // Its tree not read yet: the canvas as it is.
    expect(scope({ edited: { ...edited, root: null } }).heading).toBe(
      "On the canvas"
    );
  });

  it("is an app component's tree on its board, under its name", () => {
    const board = "board:library/Promo/component";
    expect(
      scope({ tree: { frame: board, name: "Promo", root: promo } })
    ).toMatchObject({
      heading: "Promo",
      items: [{ frame: board, key: `${board}#promo-root` }],
      nodes: [promo],
      onCanvas: false,
    });
  });
});

describe("filtering the layers", () => {
  it("leaves every row when nothing is typed", () => {
    expect(filterLayers(items, "  ")).toBe(items);
  });

  it("keeps a match with the rows it is written under, and nothing else", () => {
    expect(outline(filterLayers(items, "welcome"))).toEqual([
      "home#page",
      "  home#hero",
      "    home#title",
    ]);
  });

  it("matches names, components and what instances say, case aside", () => {
    expect(outline(filterLayers(items, "BUTTON"))).toEqual([
      "home#page",
      "  home#hero",
      "    home#cta",
    ]);
    expect(outline(filterLayers(items, "buy"))).toEqual([
      "home#page",
      "  home#hero",
      "    home#cta",
    ]);
  });

  it("keeps of a matching row only those of its own that match too", () => {
    expect(outline(filterLayers(items, "footer"))).toEqual([
      "home#page",
      "  home#footer",
      "node:note#note",
    ]);
  });

  it("finds a page by its name", () => {
    expect(outline(filterLayers(items, "home"))).toEqual(["home#page"]);
  });

  it("leaves nothing when nothing matches", () => {
    expect(filterLayers(items, "pricing")).toEqual([]);
  });
});

describe("the rows that can be seen", () => {
  it("lists open rows with their level and the row they are under", () => {
    const rows = visibleRows(items, openUnless(new Set()));
    expect(rows.map((r) => [r.key, r.level, r.parent])).toEqual([
      ["home#page", 1, null],
      ["home#hero", 2, "home#page"],
      ["home#title", 3, "home#hero"],
      ["home#cta", 3, "home#hero"],
      ["home#footer", 2, "home#page"],
      ["home#legal", 3, "home#footer"],
      ["node:note#note", 1, null],
    ]);
  });

  it("leaves out the rows of a folded one", () => {
    const rows = visibleRows(items, openUnless(new Set(["home#hero"])));
    expect(rows.map((r) => r.key)).toEqual([
      "home#page",
      "home#hero",
      "home#footer",
      "home#legal",
      "node:note#note",
    ]);
    expect(rows[1]).toMatchObject({ expandable: true, expanded: false });
  });
});

describe("one level at a time", () => {
  it("opens every folded branch one level", () => {
    const rows = visibleRows(
      items,
      openUnless(new Set(["home#hero", "home#footer"]))
    );
    expect(oneLevelOpen(rows)).toEqual(["home#hero", "home#footer"]);
  });

  it("folds the innermost open rows of each branch, then the ones above, down to the pages", () => {
    const all = visibleRows(items, openUnless(new Set()));
    expect(oneLevelFolded(all)).toEqual(["home#hero", "home#footer"]);
    const less = visibleRows(
      items,
      openUnless(new Set(["home#hero", "home#footer"]))
    );
    expect(oneLevelFolded(less)).toEqual(["home#page"]);
  });
});

describe("page groups", () => {
  const pageNamed = (id: string): Page => ({
    canvas: "",
    file: `designs/${id}.page.json`,
    id,
    name: id,
    path: `${id}.page.json`,
  });
  const pages = [
    pageItem(pageNamed("a"), column("page", [text("a1", "One")])),
    pageItem(pageNamed("b"), column("page", [text("b1", "Two")])),
    pageItem(pageNamed("c"), column("page", [text("c1", "Three")])),
  ];

  it("sets a page apart from the layers of the page above it", () => {
    const rows = visibleRows(pages, openUnless(new Set([pageKey("b")])));
    expect(rows.map((r) => r.key)).toEqual([
      pageKey("a"),
      "a#a1",
      pageKey("b"),
      pageKey("c"),
      "c#c1",
    ]);
    expect(rows.map((_, i) => startsPageGroup(rows, i))).toEqual([
      false,
      false,
      true,
      false,
      false,
    ]);
  });

  it("sets a page apart from a page above it that draws its message under its row", () => {
    const rows = visibleRows(pages, openUnless(new Set([pageKey("a")])));
    const invalid = (row: VisibleRow) => row.key === pageKey("a");
    expect(rows.map((r) => r.key)).toEqual([
      pageKey("a"),
      pageKey("b"),
      "b#b1",
      pageKey("c"),
      "c#c1",
    ]);
    expect(rows.map((_, i) => startsPageGroup(rows, i, invalid))).toEqual([
      false,
      true,
      false,
      true,
      false,
    ]);
  });

  it("sets a page that draws its message under its row apart from a folded page above it", () => {
    const rows = visibleRows(
      pages,
      openUnless(new Set([pageKey("a"), pageKey("b"), pageKey("c")]))
    );
    const invalid = (row: VisibleRow) => row.key === pageKey("b");
    expect(rows.map((r) => r.key)).toEqual([
      pageKey("a"),
      pageKey("b"),
      pageKey("c"),
    ]);
    expect(rows.map((_, i) => startsPageGroup(rows, i, invalid))).toEqual([
      false,
      true,
      true,
    ]);
  });
});

/** The keys of the rows that can be seen with these folds. */
const seen = (folds: Folds, list: readonly LayerItem[] = items) =>
  visibleRows(list, isOpenIn(folds)).map((r) => r.key);

describe("how the panel starts out", () => {
  it("opens the pages and folds the layers in them", () => {
    const rows = visibleRows(items, isOpenIn(NO_FOLDS));
    expect(rows.map((r) => r.key)).toEqual([
      "home#page",
      "home#hero",
      "home#footer",
      "node:note#note",
    ]);
  });

  it("opens a layer that was flipped, and folds a page that was", () => {
    expect(seen(flip(NO_FOLDS, ["home#hero"]))).toEqual([
      "home#page",
      "home#hero",
      "home#title",
      "home#cta",
      "home#footer",
      "node:note#note",
    ]);
    expect(seen(flip(NO_FOLDS, [pageKey("home")]))).toEqual([
      "home#page",
      "node:note#note",
    ]);
  });

  it("says where each row sits among its siblings and what it is drawn under", () => {
    const rows = visibleRows(items, openUnless(new Set()));
    const title = rows.find((r) => r.key === "home#title");
    expect(title?.guides).toEqual(["home#page", "home#hero"]);
    expect([title?.position, title?.siblings]).toEqual([1, 2]);
  });
});

describe("folding while a filter is typed", () => {
  const typed = withQuery(NO_FOLDS, "o");

  it("starts out with every row open, the panel's own folds kept aside", () => {
    expect(seen(typed)).toEqual(outline(items).map((key) => key.trim()));
    const folded = flip(typed, ["home#hero"]);
    expect(seen(folded)).not.toContain("home#title");
    expect(folded.flipped).toBe(NO_FOLDS.flipped);
  });

  it("forgets what was folded in it as the filter changes, and goes back to the panel's", () => {
    const folded = flip(NO_FOLDS, ["home#footer"]);
    const inFilter = flip(withQuery(folded, "o"), ["home#hero"]);
    expect(seen(withQuery(inFilter, "ow"))).toContain("home#title");
    expect(seen(withQuery(inFilter, ""))).toEqual([
      "home#page",
      "home#hero",
      "home#footer",
      "home#legal",
      "node:note#note",
    ]);
  });
});

describe("revealing the selection", () => {
  it("opens its page and the layers it is inside, but not the selected one", () => {
    const pageFolded = flip(NO_FOLDS, [pageKey("home")]);
    expect(seen(revealed(pageFolded, items, "home#title"))).toEqual([
      "home#page",
      "home#hero",
      "home#title",
      "home#cta",
      "home#footer",
      "node:note#note",
    ]);
    expect(seen(revealed(pageFolded, items, "home#hero"))).toEqual([
      "home#page",
      "home#hero",
      "home#footer",
      "node:note#note",
    ]);
  });

  it("opens a node on the canvas that the selected one is inside", () => {
    const card = looseItem(
      "node:card",
      column("card", [text("caption", "A caption")])
    );
    expect(
      seen(revealed(NO_FOLDS, [card], "node:card#caption"), [card])
    ).toEqual(["node:card#card", "node:card#caption"]);
  });

  it("leaves the folds as they are when the way down is open, or the row is not there", () => {
    expect(revealed(NO_FOLDS, items, "home#hero")).toBe(NO_FOLDS);
    expect(revealed(NO_FOLDS, items, "home#gone")).toBe(NO_FOLDS);
  });

  it("opens the rows folded among what a filter found", () => {
    const folded = flip(withQuery(NO_FOLDS, "o"), ["home#page", "home#hero"]);
    const shown = revealed(folded, items, "home#title");
    expect(seen(shown)).toContain("home#title");
    // Once the filter is cleared the way down is open too.
    expect(seen(withQuery(shown, ""))).toContain("home#title");
  });
});

describe("dropping a layer", () => {
  /** The page as above; on the canvas a note, and a card holding a caption. */
  const tree: LayerItem[] = [
    pageItem(page, root),
    looseItem("node:note", { ...text("note", "Remember"), x: 100, y: 200 }),
    looseItem("node:card", {
      ...column("card", [text("caption", "A caption")]),
      x: 400,
      y: 50,
    }),
  ];
  const row = (key: string) => findItem(tree, key) as LayerItem;
  const holds = (node: DesignNode) => node.type === "column";
  const positionsOver = (dragged: string, over: string) =>
    [0.1, 0.3, 0.5, 0.7, 0.9].map((y) =>
      dropPositionAt(row(dragged), row(over), y, holds)
    );

  it("refuses a layer onto itself or anything inside it", () => {
    expect(positionsOver("home#hero", "home#hero")).toEqual(
      new Array(5).fill(null)
    );
    expect(positionsOver("home#hero", "home#title")).toEqual(
      new Array(5).fill(null)
    );
    for (const position of ["before", "inside", "after"] as const) {
      expect(
        dropOf(tree, row("home#hero"), row("home#title"), position)
      ).toBeNull();
      expect(
        dropOf(tree, row("home#hero"), row("home#hero"), position)
      ).toBeNull();
    }
  });

  it("goes into a container over the middle of its row, else before or after it", () => {
    expect(positionsOver("home#title", "home#footer")).toEqual([
      "before",
      "before",
      "inside",
      "after",
      "after",
    ]);
    expect(positionsOver("home#title", "home#legal")).toEqual([
      "before",
      "before",
      "before",
      "after",
      "after",
    ]);
    expect(positionsOver("home#title", pageKey("home"))).toEqual(
      new Array(5).fill("inside")
    );
  });

  it("lands before or after a layer among its siblings, the dragged one left out, or inside at the top", () => {
    const drop = (dragged: string, over: string, position: DropPosition) =>
      dropOf(tree, row(dragged), row(over), position);
    expect(drop("home#title", "home#cta", "after")).toEqual({
      frame: "home",
      index: 1,
      kind: "into",
      parent: "hero",
    });
    expect(drop("home#title", "home#footer", "before")).toEqual({
      frame: "home",
      index: 1,
      kind: "into",
      parent: "root",
    });
    expect(drop("home#cta", "home#footer", "inside")).toEqual({
      frame: "home",
      index: 0,
      kind: "into",
      parent: "footer",
    });
  });

  it("puts a layer dropped on a page's row at the top of the page, in the view edited", () => {
    const inView = (frame: string) => (frame === "home" ? "home#md" : frame);
    expect(
      dropOf(
        tree,
        row("node:note#note"),
        row(pageKey("home")),
        "inside",
        inView
      )
    ).toEqual({ frame: "home#md", index: 0, kind: "into", parent: "root" });
    expect(
      dropOf(tree, row("node:note#note"), row(pageKey("home")), "after")
    ).toBeNull();
  });

  it("moves a page's layer onto the canvas 40px below the node it is dropped beside", () => {
    expect(
      dropOf(tree, row("home#hero"), row("node:note#note"), "after")
    ).toEqual({ at: { x: 100, y: 240 }, index: 1, kind: "canvas" });
    expect(
      dropOf(tree, row("home#hero"), row("node:card#card"), "before")
    ).toEqual({ at: { x: 400, y: 90 }, index: 1, kind: "canvas" });
  });

  it("reorders a node on the canvas among the others, leaving it where it is", () => {
    expect(
      dropOf(tree, row("node:note#note"), row("node:card#card"), "after")
    ).toEqual({ index: 1, kind: "canvas" });
  });

  it("gives a layer taken out of a node on the canvas a point below the one it is dropped beside", () => {
    expect(
      dropOf(tree, row("node:card#caption"), row("node:note#note"), "before")
    ).toEqual({ at: { x: 100, y: 240 }, index: 0, kind: "canvas" });
  });

  describe("in a tree listed alone, an app component's", () => {
    /** Promo's tree as its board lists it: a sale line and a box under its root. */
    const board = "board:library/Promo/component";
    const alone: LayerItem[] = [
      looseItem(
        board,
        column("promo-root", [text("sale", "Sale"), column("box", [])])
      ),
    ];
    const at = (key: string) => findItem(alone, `${board}#${key}`) as LayerItem;

    it("lands inside the root, never beside it: the canvas is out of reach", () => {
      expect(
        [0.1, 0.3, 0.5, 0.7, 0.9].map((y) =>
          dropPositionAt(at("sale"), at("promo-root"), y, holds, false)
        )
      ).toEqual([null, null, "inside", null, null]);
      const drop = (position: DropPosition) =>
        dropOf(alone, at("sale"), at("promo-root"), position, undefined, false);
      expect(drop("before")).toBeNull();
      expect(drop("after")).toBeNull();
      expect(drop("inside")).toEqual({
        frame: board,
        index: 0,
        kind: "into",
        parent: "promo-root",
      });
    });

    it("lands beside the rows under the root as anywhere else", () => {
      expect(dropPositionAt(at("sale"), at("box"), 0.9, holds, false)).toBe(
        "after"
      );
      expect(
        dropOf(alone, at("sale"), at("box"), "after", undefined, false)
      ).toEqual({ frame: board, index: 1, kind: "into", parent: "promo-root" });
    });
  });

  describe("between a page and its copy, which keeps the ids", () => {
    const copy: Page = { ...page, id: "copy", name: "Home copy" };
    const both: LayerItem[] = [pageItem(page, root), pageItem(copy, root)];
    const at = (key: string) => findItem(both, key) as LayerItem;

    it("takes a layer onto the copy's layer of the same id", () => {
      expect(
        [0.1, 0.5, 0.9].map((y) =>
          dropPositionAt(at("home#hero"), at("copy#hero"), y, holds)
        )
      ).toEqual(["before", "inside", "after"]);
      expect(dropOf(both, at("home#hero"), at("copy#hero"), "before")).toEqual({
        frame: "copy",
        index: 0,
        kind: "into",
        parent: "root",
      });
    });

    it("counts the copy's own layer of that id among the siblings", () => {
      expect(dropOf(both, at("home#hero"), at("copy#footer"), "after")).toEqual(
        {
          frame: "copy",
          index: 2,
          kind: "into",
          parent: "root",
        }
      );
    });
  });
});

describe("moving a layer by one step", () => {
  /** A page: a hero of a title, a card and a box, then a footer; on the canvas two notes. */
  const card = {
    component: "Card",
    from: "@ultrapaint/system",
    id: "card",
    type: "instance",
  } as DesignNode;
  const stepped: DesignNode = {
    ...root,
    children: [
      column("hero", [text("title", "Welcome"), card, column("box", [])]),
      column("footer", [text("legal", "All rights reserved"), button("cta")]),
    ],
  } as DesignNode;
  /** The card draws an icon of its own, listed before what the page put in it. */
  const tree: LayerItem[] = [
    pageItem(page, stepped, (node) =>
      node.id === "card" ? [text("icon", "Star")] : []
    ),
    looseItem("node:note", { ...text("note", "Remember"), x: 100, y: 200 }),
    looseItem("node:list", {
      ...column("list", [text("first", "First")]),
      x: 400,
      y: 50,
    }),
  ];
  const holds = (node: DesignNode) =>
    node.type === "column" || node.id === "card";
  const step = (key: string, way: LayerStep, onCanvas = true) => {
    const item = findItem(tree, key) as LayerItem;
    const to = stepOf(tree, item, way, holds);
    return to && dropOf(tree, item, to.over, to.position, undefined, onCanvas);
  };
  const into = (parent: string, index: number) => ({
    frame: "home",
    index,
    kind: "into",
    parent,
  });

  it("goes before the one above it, or after the one below it, among its siblings", () => {
    expect(step("home#card", "up")).toEqual(into("hero", 0));
    expect(step("home#card", "down")).toEqual(into("hero", 2));
    expect(step("home#hero", "down")).toEqual(into("root", 1));
  });

  it("stays where it is at either end of its siblings", () => {
    expect(step("home#title", "up")).toBeNull();
    expect(step("home#box", "down")).toBeNull();
    expect(step("home#hero", "up")).toBeNull();
  });

  it("goes into the one above it, after what that holds", () => {
    expect(step("home#footer", "in")).toEqual(into("hero", 3));
    // The icon is the card's own, which nothing of the page's can go beside.
    expect(step("home#box", "in")).toEqual(into("card", 0));
  });

  it("does not go into one that holds no children, nor with none above it", () => {
    expect(step("home#card", "in")).toBeNull();
    expect(step("home#title", "in")).toBeNull();
  });

  it("goes out of its parent to just after it, but never out of its page", () => {
    expect(step("home#title", "out")).toEqual(into("root", 1));
    expect(step("home#hero", "out")).toBeNull();
  });

  it("goes among the nodes on the canvas, and out onto it from one of them", () => {
    expect(step("node:note#note", "down")).toEqual({
      index: 1,
      kind: "canvas",
    });
    expect(step("node:list#list", "up")).toEqual({ index: 0, kind: "canvas" });
    // The page above the first of them is not a node to go past.
    expect(step("node:note#note", "up")).toBeNull();
    expect(step("node:list#first", "out")).toEqual({
      at: { x: 400, y: 90 },
      index: 2,
      kind: "canvas",
    });
  });

  it("does not leave the root of a tree listed alone", () => {
    expect(step("node:list#first", "out", false)).toBeNull();
  });

  it("moves neither a page nor a layer an instance draws of its own", () => {
    expect(step(pageKey("home"), "down")).toBeNull();
    expect(step("home#icon", "out")).toBeNull();
  });
});
