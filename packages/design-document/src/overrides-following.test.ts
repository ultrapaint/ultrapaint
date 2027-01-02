import type { AppComponentFile } from "@ultrapaint/contracts/components";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { expandAppInstance } from "./app-components.ts";
import { DEFAULT_BREAKPOINTS, resolveAtBreakpoint } from "./breakpoints.ts";
import {
  makeStyleContext,
  nodeStyle,
  type ParentPlace,
  placeOf,
} from "./css.ts";
import { makeIdGenerator } from "./ids.ts";
import type { AppFileOf } from "./instance-layers.ts";
import { detachedOf } from "./instance-place.ts";
import { applyOps } from "./ops.ts";
import { layerNamed, overridesFollowing } from "./overrides-following.ts";
import { FREE, parentPlaceHolding } from "./parent-place.ts";
import { withPartsMoved } from "./properties-around.ts";
import { childrenOf, findNode, findPath, idsOf, walk } from "./tree.ts";

const LEVELS = [null, ...DEFAULT_BREAKPOINTS.map(({ name }) => name)];

const text = (id: string, fields: object = {}) => ({
  id,
  role: "paragraph",
  text: id,
  type: "text",
  ...fields,
});

const placing = (name: string, id: string, fields: object = {}): InstanceNode =>
  ({
    component: name,
    from: "#app",
    id,
    type: "instance",
    ...fields,
  }) as InstanceNode;

const component = (
  name: string,
  tree: object,
  fields: Partial<AppComponentFile> = {}
): AppComponentFile => ({
  name,
  origin: "app",
  properties: [],
  slots: [],
  tree: tree as DesignNode,
  version: 1,
  ...fields,
});

const ICON = component("Icon", text("glyph", { text: "star" }), {
  properties: [
    {
      default: "star",
      kind: "text",
      name: "glyph",
      targets: [{ node: "glyph" }],
    },
  ],
});

/** A label, a picture, a badge shown or not, and an icon: quiet, or loud. */
const BUTTON = component(
  "Button",
  {
    at: { md: { gap: 12 }, "tone=loud": { fill: "red", padding: 8 } },
    children: [
      text("label", { at: { "tone=loud": { size: 20 } }, size: 14 }),
      { alt: "", id: "picture", src: "plain.png", type: "image" },
      text("badge", { hidden: true }),
      placing("Icon", "icon"),
      { children: [text("more")], id: "extra", type: "row" },
    ],
    fill: "white",
    gap: 4,
    id: "root",
    padding: 4,
    type: "row",
  },
  {
    properties: [
      {
        default: "Label",
        kind: "text",
        name: "label",
        targets: [{ node: "label" }],
      },
      {
        default: "plain.png",
        kind: "image",
        name: "picture",
        targets: [{ node: "picture" }],
      },
      {
        default: false,
        kind: "boolean",
        name: "isNew",
        targets: [{ node: "badge" }],
      },
      {
        default: "quiet",
        kind: "choice",
        members: ["quiet", "loud"],
        name: "tone",
      },
      {
        default: "star",
        kind: "text",
        name: "glyph",
        targets: [{ node: "icon", prop: "glyph" }],
      },
    ],
    slots: [{ default: true, name: "extra", node: "extra" }],
  }
);

/** A card that holds a button no property of it sets. */
const cardWith = (
  button: object = {},
  fields: Partial<AppComponentFile> = {}
): AppComponentFile =>
  component(
    "Card",
    {
      children: [text("heading"), placing("Button", "button", button)],
      id: "card",
      type: "column",
    },
    fields
  );

/** A section that holds a card. */
const sectionWith = (card: object = {}): AppComponentFile =>
  component("Section", {
    children: [text("title"), placing("Card", "card", card)],
    id: "section",
    type: "column",
  });

const pageOf = (...children: readonly object[]): DesignNode =>
  ({ children, id: "page", type: "page" }) as unknown as DesignNode;

const among =
  (files: readonly AppComponentFile[]): AppFileOf =>
  (name) =>
    files.find((file) => file.name === name);

/** What is drawn of a tree at a breakpoint: each layer's style and contents, no id. */
const drawnAt = (
  node: DesignNode,
  name: string | null,
  fileOf: AppFileOf,
  place: ParentPlace = FREE
): unknown => {
  const at = resolveAtBreakpoint(node, DEFAULT_BREAKPOINTS, name);
  const style = nodeStyle(at, { ...makeStyleContext(null), ...place });
  if (at.hidden === true) {
    return "hidden";
  }
  const file = at.type === "instance" ? fileOf(at.component) : undefined;
  if (file) {
    const { tree } = expandAppInstance(file, at as InstanceNode);
    const root = drawnAt(tree, name, fileOf);
    return root === "hidden"
      ? root
      : {
          ...(root as object),
          style: { ...(root as { style: object }).style, ...style },
        };
  }
  return {
    children: childrenOf(at).map((child) =>
      drawnAt(child, name, fileOf, placeOf(at, place))
    ),
    src: "src" in at ? at.src : undefined,
    style,
    text: "text" in at ? at.text : undefined,
  };
};

/** The files with the button of the card detached in it, and what follows in a page. */
const detachIn = (page: DesignNode, files: readonly AppComponentFile[]) => {
  const before = among(files);
  const card = before("Card") as AppComponentFile;
  const button = findNode(card.tree, "button") as InstanceNode;
  const { moved, tree: layers } = detachedOf(
    before(button.component) as AppComponentFile,
    button,
    makeIdGenerator(idsOf(card.tree)),
    {
      breakpoints: DEFAULT_BREAKPOINTS,
      placeAt: (holding) =>
        parentPlaceHolding(
          findPath(card.tree, "button") ?? [],
          { breakpoints: DEFAULT_BREAKPOINTS, catalogue: [], fileOf: before },
          holding
        ),
      within: card,
    }
  );
  const { root: tree } = applyOps(
    card.tree,
    [{ ids: ["button"], node: layers, op: "replace" }],
    { canvas: false, next: makeIdGenerator() }
  );
  const edited = {
    ...withPartsMoved(card, moved ? [moved] : [], tree),
    tree,
  };
  const followed = overridesFollowing({
    after: among([edited, ...files.filter((file) => file !== card)]),
    before,
    breakpoints: DEFAULT_BREAKPOINTS,
    catalogue: [],
    moved: new Map([["Card", moved ? [moved] : []]]),
  });
  // A component that places the card is followed in as any document is.
  const after = files.map((file) => {
    const own = file === card ? edited : file;
    const { ops } = followed(own.tree);
    return ops.length === 0
      ? own
      : {
          ...own,
          tree: applyOps(own.tree, ops, {
            canvas: false,
            next: makeIdGenerator(),
          }).root,
        };
  });
  const { ops } = followed(page);
  const now = applyOps(page, ops, {
    canvas: false,
    next: makeIdGenerator(),
  }).root;
  const drawn = (tree_: DesignNode, fileOf: AppFileOf) =>
    LEVELS.map((name) => drawnAt(tree_, name, fileOf));
  return {
    after,
    before: drawn(page, before),
    card: after.find(({ name }) => name === "Card") as AppComponentFile,
    now: drawn(now, among(after)),
    ops,
    page: now,
  };
};

const overridesOf = (page: DesignNode, id = "mine") =>
  (findNode(page, id) as InstanceNode | null)?.overrides;

/** The layer of the card that one of its texts became. */
const idOfText = (card: AppComponentFile, said: string) =>
  Array.from(walk(card.tree)).find(
    (node) => "text" in node && node.text === said
  )?.id ?? "";

describe("overridesFollowing", () => {
  const changed = [
    ["words of its own", { button: { props: { label: "Book a table" } } }],
    ["words typed in the layer", { "button/label": { text: "Book a table" } }],
    [
      "both, as the canvas lays them",
      {
        button: { props: { label: "Under" } },
        "button/label": { text: "Over" },
      },
    ],
    ["a picture", { button: { props: { picture: "mine.png" } } }],
    ["a layer shown", { button: { props: { isNew: true } } }],
    ["a layer hidden", { "button/picture": { hidden: true } }],
    ["the button hidden", { button: { hidden: true } }],
    [
      "a look and a place",
      { button: { fill: "blue", margin: { top: 8 }, width: "fill" } },
    ],
    ["a layer's look", { "button/label": { color: "blue", size: 30 } }],
    ["another variant", { button: { props: { tone: "loud" } } }],
    [
      "another variant, and a look over it",
      { button: { fill: "blue", props: { tone: "loud" } } },
    ],
    [
      "changes at a breakpoint",
      {
        button: {
          at: { lg: { props: { label: "Wide" } }, md: { fill: "blue" } },
          props: { label: "Narrow" },
        },
        "button/label": { at: { md: { size: 40 } } },
      },
    ],
    [
      "a value of a component nested deeper",
      { button: { props: { glyph: "moon" } } },
    ],
    [
      "a layer nested deeper",
      { "button/icon": { opacity: 0.5 }, "button/icon/glyph": { text: "sun" } },
    ],
    [
      "a row turned into a column",
      { "button/extra": { gap: 2, type: "column" } },
    ],
    [
      "a row turned into a column at a breakpoint, and back at a wider one",
      {
        "button/extra": { at: { lg: { type: "row" }, md: { type: "column" } } },
      },
    ],
    [
      "a column that is a row at a breakpoint",
      { "button/root": { at: { md: { type: "row" } }, type: "column" } },
    ],
  ] as const;

  it.each(changed)(
    "keeps what one card changed in its button: %s",
    (_, overrides) => {
      const { before, now, ops, page } = detachIn(
        pageOf(
          placing("Card", "mine", { overrides }),
          placing("Card", "other"),
          placing("Card", "third", {
            overrides: { heading: { text: "Third" } },
          })
        ),
        [cardWith(), BUTTON, ICON]
      );
      expect(now).toEqual(before);
      expect(ops.map((op) => "id" in op && op.id)).toEqual(["mine"]);
      expect(JSON.stringify(overridesOf(page))).not.toContain('"button');
    }
  );

  it.each(changed)(
    "keeps it over what the card itself sets there: %s",
    (_, overrides) => {
      const { before, now } = detachIn(
        pageOf(placing("Card", "mine", { overrides })),
        [
          cardWith({
            at: {
              lg: { opacity: 0.8 },
              md: { props: { label: "Main, wide" } },
            },
            fill: "green",
            padding: 2,
            props: { isNew: true, label: "Main", tone: "quiet" },
          }),
          BUTTON,
          ICON,
        ]
      );
      expect(now).toEqual(before);
    }
  );

  it.each(changed)(
    "keeps it through a component around the card: %s",
    (_, overrides) => {
      const { before, now } = detachIn(
        pageOf(
          placing("Section", "mine", {
            overrides: Object.fromEntries(
              Object.entries(overrides).map(([key, over]) => [
                `card/${key}`,
                over,
              ])
            ),
          })
        ),
        [
          sectionWith({
            overrides: {
              button: { fill: "pink", props: { label: "In the section" } },
            },
          }),
          cardWith(),
          BUTTON,
          ICON,
        ]
      );
      expect(now).toEqual(before);
    }
  );

  it("keeps what a component that places the card changed in its button", () => {
    const { after, before, now, ops } = detachIn(
      pageOf(placing("Section", "mine")),
      [
        sectionWith({
          overrides: { button: { props: { label: "In the section" } } },
        }),
        cardWith(),
        BUTTON,
        ICON,
      ]
    );
    expect(now).toEqual(before);
    expect(ops).toEqual([]);
    expect(JSON.stringify(after[0])).not.toContain('"button"');
  });

  it("keeps a page's words over those a property of the card gives", () => {
    const card = cardWith(
      {},
      {
        properties: [
          {
            default: "Open",
            kind: "text",
            name: "action",
            targets: [{ node: "button", prop: "label" }],
          },
        ],
      }
    );
    const { before, now, page } = detachIn(
      pageOf(
        placing("Card", "mine", {
          overrides: { button: { props: { label: "Mine" } } },
          props: { action: "Theirs" },
        }),
        placing("Card", "other", { props: { action: "Theirs" } })
      ),
      [card, BUTTON, ICON]
    );
    expect(now).toEqual(before);
    expect(Object.values(overridesOf(page) ?? {})).toEqual([{ text: "Mine" }]);
  });

  it("writes what the page said, though the card says the same now", () => {
    const { card, page } = detachIn(
      pageOf(
        placing("Card", "mine", {
          overrides: { button: { props: { label: "Same" } } },
        })
      ),
      [cardWith({ props: { label: "Same" } }), BUTTON, ICON]
    );
    expect(overridesOf(page)).toEqual({
      [idOfText(card, "Same")]: { text: "Same" },
    });
  });

  it("keeps the changes of a layer the card's own content hides on this page", () => {
    const { ops, page } = detachIn(
      pageOf(
        placing("Card", "mine", {
          children: [text("filling")],
          overrides: { "button/label": { text: "Mine" } },
        })
      ),
      [
        cardWith(
          {},
          { slots: [{ default: true, name: "content", node: "card" }] }
        ),
        BUTTON,
        ICON,
      ]
    );
    expect(ops).toHaveLength(1);
    expect(Object.values(overridesOf(page) ?? {})).toEqual([{ text: "Mine" }]);
  });

  it("lets go of a change to a layer the card's own content stood in for", () => {
    const { page } = detachIn(
      pageOf(
        placing("Card", "mine", {
          overrides: {
            "button/more": { text: "Never drawn" },
            filling: { text: "Drawn" },
          },
        })
      ),
      [cardWith({ children: [text("filling")] }), BUTTON, ICON]
    );
    expect(overridesOf(page)).toEqual({ filling: { text: "Drawn" } });
  });

  it("keeps the look a page gave a button it swapped, and never the other component", () => {
    const { card, page } = detachIn(
      pageOf(
        placing("Card", "mine", {
          overrides: {
            button: {
              component: "Icon",
              fill: "blue",
              from: "#app",
              props: { glyph: "moon" },
            },
          },
        })
      ),
      [cardWith(), BUTTON, ICON]
    );
    expect(overridesOf(page)).toEqual({
      [childrenOf(card.tree)[1]?.id ?? ""]: { fill: "blue" },
    });
  });

  it("keeps what is said under a breakpoint the design system no longer has", () => {
    const { card, page } = detachIn(
      pageOf(
        placing("Card", "mine", {
          overrides: { "button/label": { at: { old: { text: "Once" } } } },
        })
      ),
      [cardWith(), BUTTON, ICON]
    );
    expect(overridesOf(page)).toEqual({
      [idOfText(card, "Label")]: { at: { old: { text: "Once" } } },
    });
  });

  it("keeps all that the button and its root say under such a breakpoint, the button's over the root's", () => {
    const { card, page } = detachIn(
      pageOf(
        placing("Card", "mine", {
          overrides: {
            button: { at: { old: { fill: "blue" } } },
            "button/root": { at: { old: { fill: "red", opacity: 0.5 } } },
          },
        })
      ),
      [cardWith(), BUTTON, ICON]
    );
    expect(overridesOf(page)).toEqual({
      [childrenOf(card.tree)[1]?.id ?? ""]: {
        at: { old: { fill: "blue", opacity: 0.5 } },
      },
    });
  });

  it("names a component with no file that such a change is reached through", () => {
    const card = cardWith();
    const follow = overridesFollowing({
      after: among([card]),
      before: among([card]),
      breakpoints: DEFAULT_BREAKPOINTS,
      catalogue: [],
      moved: new Map([["Card", [{ layers: {}, node: "button", targets: [] }]]]),
    });
    expect(
      follow(
        pageOf(
          placing("Section", "mine", {
            overrides: { "card/button": { hidden: true } },
          }),
          placing("Gone", "other", { overrides: { label: { text: "Hi" } } })
        )
      )
    ).toEqual({ ops: [], unread: ["Section"] });
  });
});

describe("layerNamed", () => {
  const files = among([ICON, BUTTON, cardWith(), sectionWith()]);
  const named = (key: string, overrides: object = {}) => {
    const layer = layerNamed(
      placing("Section", "mine", { overrides }),
      key,
      files
    );
    return layer?.type === "instance" ? layer.component : (layer?.id ?? null);
  };

  it("is the layer a key ends at, at each depth", () => {
    expect(named("card")).toBe("Card");
    expect(named("card/button")).toBe("Button");
    expect(named("card/button/icon")).toBe("Icon");
    expect(named("card/button/label")).toBe("label");
  });

  it("is what a swapped instance draws, and the component it was swapped for", () => {
    const swap = (component_: string) => ({
      card: { component: component_, from: "#app" },
    });
    expect(named("card", swap("Button"))).toBe("Button");
    expect(named("card/icon", swap("Button"))).toBe("Icon");
    expect(named("card/button", swap("Button"))).toBeNull();
  });

  it("is none where a component on the way has no file, or the layer is not there", () => {
    expect(
      named("card/button", { card: { component: "Gone", from: "#app" } })
    ).toBeNull();
    expect(named("button")).toBeNull();
    expect(named("title/button")).toBeNull();
  });
});
