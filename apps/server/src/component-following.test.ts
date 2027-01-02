import type {
  AppComponentFile,
  ComponentChange,
} from "@ultrapaint/contracts/components";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { expandAppInstance } from "@ultrapaint/design-document/app-components";
import {
  DEFAULT_BREAKPOINTS,
  resolveAtBreakpoint,
} from "@ultrapaint/design-document/breakpoints";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import { applyOps } from "@ultrapaint/design-document/ops";
import { childrenOf } from "@ultrapaint/design-document/tree";
import { describe, expect, it } from "vitest";
import { changedComponent } from "./services/component-files.ts";
import {
  documentFollowed,
  instanceOps,
  settersFollowed,
} from "./services/component-following.ts";
import { appFileAmong } from "./services/detach-following.ts";

describe("the instances of a changed component", () => {
  const page: DesignNode = {
    children: [
      {
        at: { md: { props: { tone: "loud" } } },
        component: "Plan",
        from: "#app",
        id: "a",
        props: { title: "Team", tone: "loud" },
        type: "instance",
      },
      {
        component: "Plan",
        from: "#app",
        id: "b",
        props: { title: "Solo" },
        type: "instance",
      },
      {
        component: "Plan",
        from: "@ultrapaint/system",
        id: "other",
        props: { tone: "loud" },
        type: "instance",
      },
    ],
    id: "page",
    type: "page",
  };

  const opsFor = (root: DesignNode, change: ComponentChange) =>
    instanceOps(root, "Plan", change, () => undefined);

  it("set their props as the property or member is now named, at every breakpoint", () => {
    expect(
      opsFor(page, {
        name: "tone",
        op: "renameProperty",
        to: "mood",
      })
    ).toEqual([
      { id: "a", op: "setProps", props: { mood: "loud", tone: null } },
      {
        at: "md",
        id: "a",
        op: "setProps",
        props: { mood: "loud", tone: null },
      },
    ]);
    expect(
      opsFor(page, {
        member: "loud",
        op: "renameMember",
        property: "tone",
        to: "bold",
      })
    ).toEqual([
      { id: "a", op: "setProps", props: { tone: "bold" } },
      { at: "md", id: "a", op: "setProps", props: { tone: "bold" } },
    ]);
    expect(opsFor(page, { name: "title", op: "removeProperty" })).toEqual([
      { id: "a", op: "setProps", props: { title: null } },
      { id: "b", op: "setProps", props: { title: null } },
    ]);
    expect(
      opsFor(page, {
        members: ["plain"],
        name: "tone",
        op: "setProperty",
      })
    ).toEqual([
      { id: "a", op: "setProps", props: { tone: null } },
      { at: "md", id: "a", op: "setProps", props: { tone: null } },
    ]);
  });
});

const placing = (name: string, id: string, fields: object = {}): InstanceNode =>
  ({
    component: name,
    from: "#app",
    id,
    type: "instance",
    ...fields,
  }) as InstanceNode;

const pageOf = (...children: readonly object[]): DesignNode =>
  ({ children, id: "page", type: "page" }) as unknown as DesignNode;

const TONES = ["quiet", "loud", "calm"];
/** A card that is quiet, loud or calm, each with a gap of its own. */
const CARD = {
  name: "Card",
  origin: "app",
  properties: [
    { default: "Words", kind: "text", name: "label" },
    { default: "quiet", kind: "choice", members: TONES, name: "tone" },
  ],
  slots: [],
  tree: {
    at: { "tone=calm": { gap: 2 }, "tone=loud": { gap: 8 } },
    children: [],
    gap: 4,
    id: "card",
    type: "column",
  },
  version: 1,
} as AppComponentFile;

/** A section whose choices, by the card's words, set its card's tone; the last one wins. */
const sectionWith = (
  card: object,
  ...choices: readonly { default: string; members: string[]; name: string }[]
) =>
  ({
    name: "Section",
    origin: "app",
    properties: choices.map((choice) => ({
      ...choice,
      kind: "choice",
      targets: [{ node: "inner", prop: "tone" }],
    })),
    slots: [],
    tree: {
      children: [placing("Card", "inner", card)],
      id: "section",
      type: "column",
    },
    version: 1,
  }) as unknown as AppComponentFile;

/** The gap of each layer drawn at every breakpoint. */
const gapsOf = (page: DesignNode, files: readonly AppComponentFile[]) => {
  const fileOf = appFileAmong(files);
  const gaps = (node: DesignNode, name: string | null): unknown[] => {
    const at = resolveAtBreakpoint(node, DEFAULT_BREAKPOINTS, name);
    const file = at.type === "instance" ? fileOf(at.component) : undefined;
    return file
      ? gaps(expandAppInstance(file, at as InstanceNode).tree, name)
      : [
          "gap" in at ? at.gap : undefined,
          ...childrenOf(at).flatMap((child) => gaps(child, name)),
        ];
  };
  return [null, ...DEFAULT_BREAKPOINTS.map(({ name }) => name)].map((name) =>
    gaps(page, name)
  );
};

/** A page and the files as a change to the card leaves them, as the service follows it. */
const followedIn = (
  page: DesignNode,
  section: AppComponentFile,
  change: ComponentChange,
  ...others: readonly AppComponentFile[]
) => {
  const made = changedComponent(CARD, change);
  if (!("origin" in made)) {
    throw new Error("the card was not changed");
  }
  const around = settersFollowed(section, "Card", change)?.file ?? section;
  const card = made as AppComponentFile;
  const opsOf = documentFollowed("Card", change, {
    before: [CARD, section, ...others],
    breakpoints: DEFAULT_BREAKPOINTS,
    files: [card, around, ...others],
  });
  const follow = (tree: DesignNode) =>
    applyOps(tree, opsOf(tree), { canvas: false, next: makeIdGenerator() })
      .root;
  return {
    files: [card, { ...around, tree: follow(around.tree) }, ...others],
    page: follow(page),
  };
};

describe("a choice around a card that sets its tone", () => {
  const LOUDER = {
    member: "loud",
    op: "renameMember",
    property: "tone",
    to: "bold",
  } as const;
  const MOOD = { default: "quiet", members: TONES, name: "mood" };
  const page = pageOf(
    placing("Section", "plain"),
    placing("Section", "loud", { props: { mood: "loud" } }),
    placing("Section", "calm", { props: { mood: "calm" } }),
    placing("Section", "wide", {
      at: { lg: { props: { mood: "calm" } }, md: { props: { mood: "loud" } } },
    }),
    placing("Section", "own", {
      overrides: { inner: { props: { tone: "loud" } } },
      props: { mood: "calm" },
    }),
    placing("Section", "both", {
      at: { lg: { props: { mood: "loud" } } },
      overrides: {
        inner: {
          at: {
            lg: { props: { label: "Wide" } },
            md: { props: { tone: "loud" } },
          },
        },
      },
    })
  );

  it.each([
    ["one choice", sectionWith({}, MOOD)],
    ["one that starts loud", sectionWith({}, { ...MOOD, default: "loud" })],
    [
      "one over what the card says itself",
      sectionWith(
        {
          at: { "mood=calm": { props: { tone: "loud" } } },
          props: { tone: "calm" },
        },
        MOOD
      ),
    ],
    [
      "one over what the card says from a breakpoint on",
      sectionWith({ at: { md: { props: { tone: "calm" } } } }, MOOD),
    ],
    [
      "one of two",
      sectionWith({}, { default: "loud", members: TONES, name: "first" }, MOOD),
    ],
  ])("draws the same once its loud is renamed: %s", (_, section) => {
    const before = gapsOf(page, [CARD, section]);
    const now = followedIn(page, section, LOUDER);
    expect(gapsOf(now.page, now.files)).toEqual(before);
  });

  it("is left as it is where it has no such member", () => {
    const calm = sectionWith({}, { ...MOOD, members: ["quiet", "calm"] });
    expect(settersFollowed(calm, "Card", LOUDER)).toBeNull();
  });

  it("is left as it is by any other change, and by another component's", () => {
    const section = sectionWith({}, MOOD);
    for (const change of [
      { ...LOUDER, property: "label" },
      { members: ["quiet"], name: "tone", op: "setProperty" },
      { name: "label", op: "removeProperty" },
    ] as const) {
      expect(settersFollowed(section, "Card", change)).toBeNull();
    }
    expect(settersFollowed(section, "Tile", LOUDER)).toBeNull();
  });
});

describe("the instance overrides of a changed component", () => {
  const overridesAfter = (
    change: ComponentChange,
    given: object,
    card: object = {}
  ) =>
    (
      childrenOf(
        followedIn(
          pageOf(placing("Section", "mine", { overrides: { inner: given } })),
          sectionWith(card),
          change
        ).page
      )[0] as InstanceNode
    ).overrides;
  const RENAME = { name: "label", op: "renameProperty", to: "title" } as const;
  const REMOVE = { name: "label", op: "removeProperty" } as const;

  it("go on taking a value away under the new name", () => {
    expect(overridesAfter(RENAME, { props: { label: null } })).toEqual({
      inner: { props: { title: null } },
    });
  });

  it("go where nothing else is set, with the breakpoints they set nothing else at", () => {
    expect(
      overridesAfter(REMOVE, {
        at: { md: { props: { label: "Wide" } } },
        props: { label: "Hi" },
      })
    ).toBeUndefined();
    expect(
      overridesAfter(REMOVE, {
        at: { md: { gap: 2, props: { label: "Wide" } } },
        props: { label: "Hi" },
      })
    ).toEqual({ inner: { at: { md: { gap: 2 } } } });
  });

  it("keep hiding what the main component sets from a breakpoint on", () => {
    expect(
      overridesAfter(
        REMOVE,
        { at: { md: { props: { label: "Wide" } } } },
        { at: { md: { props: { tone: "loud" } } } }
      )
    ).toEqual({ inner: { at: { md: { props: {} } } } });
  });
});

describe("a layer swapped for another component, where the changed one was", () => {
  const SWAP = { component: "Tile", from: "#app" };
  const TILE: AppComponentFile = { ...CARD, name: "Tile" };
  /** What the page's section says of its swapped layer once its card changed. */
  const swapAfter = (
    change: ComponentChange,
    instance: object,
    given: object = {},
    tile = TILE
  ) => {
    const section = sectionWith(
      {},
      { default: "quiet", members: TONES, name: "mood" }
    );
    const words = {
      default: "Words",
      kind: "text",
      name: "words",
      targets: [{ node: "inner", prop: "label" }],
    } as const;
    const { page } = followedIn(
      pageOf(
        placing("Section", "mine", {
          ...instance,
          overrides: { inner: { ...SWAP, ...given } },
        })
      ),
      { ...section, properties: [...section.properties, words] },
      change,
      tile
    );
    return (childrenOf(page)[0] as InstanceNode).overrides?.inner;
  };
  const LOUD = { props: { mood: "loud", words: "Hello" } };
  const RENAME = { name: "label", op: "renameProperty", to: "title" } as const;

  it.each([
    ["renamed", RENAME],
    ["taken out", { name: "label", op: "removeProperty" }],
  ] as const)(
    "is given what it was of a property %s, at the base and from a breakpoint on",
    (_, change) => {
      expect(
        swapAfter(change, {
          ...LOUD,
          at: { md: { props: { words: "Wide" } } },
        })
      ).toEqual({
        ...SWAP,
        at: { md: { props: { label: "Wide" } } },
        props: { label: "Hello" },
      });
    }
  );

  it("is given the member it was, by its old name", () => {
    expect(
      swapAfter(
        { member: "loud", op: "renameMember", property: "tone", to: "bold" },
        LOUD
      )
    ).toEqual({ ...SWAP, props: { tone: "loud" } });
  });

  it("is not given the new name's value, and keeps what else it says there", () => {
    const titled: AppComponentFile = {
      ...TILE,
      properties: [
        { default: "Title", kind: "text", name: "title" },
        ...TILE.properties.slice(1),
      ],
    };
    expect(
      swapAfter(
        RENAME,
        LOUD,
        { at: { md: { props: { tone: "calm" } } }, gap: 2 },
        titled
      )
    ).toEqual({
      ...SWAP,
      at: { md: { props: { tone: "calm" } } },
      gap: 2,
      props: { title: null },
    });
  });

  it("is left as it is where it says itself what the change reaches", () => {
    const given = { props: { label: "Mine", tone: "calm" } };
    expect(swapAfter(RENAME, LOUD, given)).toEqual({ ...SWAP, ...given });
  });
});
