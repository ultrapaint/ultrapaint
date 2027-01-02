import path from "node:path";
import { assert, describe } from "@effect/vitest";
import { componentDocOf } from "@ultrapaint/contracts/component-names";
import type { ComponentChange } from "@ultrapaint/contracts/components";
import { childrenOf } from "@ultrapaint/design-document/tree";
import { Effect, FileSystem } from "effect";
import { OpenProject, type ProjectServices } from "./project.ts";
import { ComponentService } from "./services/components.ts";
import { DocumentService } from "./services/documents.ts";
import { EditService } from "./services/edit.ts";
import { PagesService } from "./services/pages.ts";
import { VariationsService } from "./services/variations.ts";
import { ProjectFixture, ProjectTest } from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

/** Runs against the open project. */
const project = <A, E>(effect: Effect.Effect<A, E, ProjectServices>) =>
  Effect.flatMap(OpenProject, (manager) => manager.use(effect));

const json = (value: unknown) => `${JSON.stringify(value)}\n`;
const fileOf = (name: string) => `designs/components/${name}.component.json`;
const component = (name: string, tree: object, properties: object[] = []) =>
  json({ name, origin: "app", properties, slots: [], tree, version: 1 });
const placing = (name: string, id: string, overrides?: object) => ({
  component: name,
  from: "#app",
  id,
  ...(overrides && { overrides }),
  type: "instance",
});
const pageOf = (...children: object[]) =>
  json({ root: { children, id: "page", type: "page" }, version: 1 });
const undo = project(Effect.flatMap(EditService, (e) => e.undo));
const redo = project(Effect.flatMap(EditService, (e) => e.redo));
/** The project's files as they are, by their path in it. */
const textsOf = (files: Readonly<Record<string, string>>) =>
  Effect.gen(function* () {
    const { repo } = yield* ProjectFixture;
    const fs = yield* FileSystem.FileSystem;
    const texts = yield* Effect.forEach(Object.keys(files), (file) =>
      Effect.map(
        fs.readFileString(path.join(repo, file)),
        (text) => [file, text] as const
      )
    );
    return Object.fromEntries(texts);
  });
const withFiles = (files: Readonly<Record<string, string>>) =>
  Effect.provide(ProjectTest({ files }));

/** A canvas.json as a hand writes it: keys in its own order, a list left empty, a node without an id. */
const HAND_WRITTEN = `${JSON.stringify(
  {
    frames: {},
    nodes: [{ role: "paragraph", text: "Note", type: "text", x: 0, y: 0 }],
    variants: [],
    version: 1,
  },
  null,
  2
)}\n`;

describe("a canvas's file", () => {
  it.effect(
    "is written in one format whoever writes it: the ids filled in, then a frame moved",
    () =>
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        const file = path.join(repo, "designs/canvas.json");
        const canvas = yield* project(
          Effect.flatMap(DocumentService, (d) => d.get("canvas:"))
        );
        const filled = yield* fs.readFileString(file);
        assert.notInclude(filled, '"variants"');
        // Arranging the canvas as it is changes nothing, so nothing is there to undo.
        yield* project(
          Effect.flatMap(PagesService, (p) => p.writeFrames("", {}))
        );
        assert.strictEqual(yield* fs.readFileString(file), filled);
        assert.isFalse(
          (yield* project(Effect.flatMap(EditService, (e) => e.state))).canUndo
        );
        assert.strictEqual(canvas.root ? childrenOf(canvas.root).length : 0, 1);
      }).pipe(
        Effect.provide(
          ProjectTest({ files: { "designs/canvas.json": HAND_WRITTEN } })
        ),
        Effect.scoped
      )
  );
});

describe("an app component's instance on a page (ADR 0015)", () => {
  const PROMO = `${JSON.stringify({
    name: "Promo",
    origin: "app",
    properties: [
      {
        default: "Sale",
        kind: "text",
        name: "title",
        targets: [{ node: "title" }],
      },
    ],
    slots: [],
    tree: {
      children: [{ id: "title", role: "heading", text: "Sale", type: "text" }],
      id: "root",
      type: "column",
    },
    version: 1,
  })}\n`;
  const PAGE = `${JSON.stringify({
    root: {
      children: [
        { component: "Promo", from: "#app", id: "promo", type: "instance" },
      ],
      id: "page",
      type: "page",
    },
    version: 1,
  })}\n`;

  /** The page with an override of the title made before the title became a property. */
  const PAGE_HELD = `${JSON.stringify({
    root: {
      children: [
        {
          component: "Promo",
          from: "#app",
          id: "promo",
          overrides: { title: { text: "Old" } },
          props: { title: "Spring" },
          type: "instance",
        },
      ],
      id: "page",
      type: "page",
    },
    version: 1,
  })}\n`;

  it.effect(
    "gives back an instance override held from before its field became a property, the property's value kept",
    () =>
      Effect.gen(function* () {
        yield* project(
          Effect.flatMap(DocumentService, (d) =>
            d.apply({
              edits: [
                {
                  doc: "promo.page.json",
                  ops: [
                    {
                      id: "promo/title",
                      op: "update",
                      set: { text: null },
                    },
                  ],
                },
              ],
            })
          )
        );
        const page = yield* project(
          Effect.flatMap(DocumentService, (d) => d.get("promo.page.json"))
        );
        const [promo] = page.root ? childrenOf(page.root) : [];
        assert.deepInclude(promo ?? {}, { props: { title: "Spring" } });
        assert.notProperty(promo ?? {}, "overrides");
      }).pipe(
        Effect.provide(
          ProjectTest({
            files: {
              "designs/components/Promo.component.json": PROMO,
              "designs/promo.page.json": PAGE_HELD,
            },
          })
        ),
        Effect.scoped
      )
  );

  it.effect(
    "sets a property-backed field of an instance the same batch inserts as its property",
    () =>
      Effect.gen(function* () {
        yield* project(
          Effect.flatMap(DocumentService, (d) =>
            d.apply({
              edits: [
                {
                  doc: "promo.page.json",
                  ops: [
                    {
                      node: {
                        component: "Promo",
                        from: "#app",
                        id: "late",
                        type: "instance",
                      },
                      op: "insert",
                      parent: "page",
                    },
                    {
                      id: "late/title",
                      op: "update",
                      set: { text: "Later" },
                    },
                  ],
                },
              ],
            })
          )
        );
        const page = yield* project(
          Effect.flatMap(DocumentService, (d) => d.get("promo.page.json"))
        );
        const late = page.root
          ? childrenOf(page.root).find((n) => n.id === "late")
          : undefined;
        assert.deepInclude(late ?? {}, { props: { title: "Later" } });
        assert.notProperty(late ?? {}, "overrides");
      }).pipe(
        Effect.provide(
          ProjectTest({
            files: {
              "designs/components/Promo.component.json": PROMO,
              "designs/promo.page.json": PAGE,
            },
          })
        ),
        Effect.scoped
      )
  );

  it.effect(
    "sets a layer's field that a property sets as the property, whoever edits it",
    () =>
      Effect.gen(function* () {
        const applied = yield* project(
          Effect.flatMap(DocumentService, (d) =>
            d.apply({
              edits: [
                {
                  doc: "promo.page.json",
                  ops: [
                    {
                      id: "promo/title",
                      op: "update",
                      set: { color: "red", text: "Spring" },
                    },
                  ],
                },
              ],
            })
          )
        );
        const page = yield* project(
          Effect.flatMap(DocumentService, (d) => d.get("promo.page.json"))
        );
        assert.isDefined(applied);
        assert.deepInclude(page.root ? childrenOf(page.root)[0] : {}, {
          overrides: { title: { color: "red" } },
          props: { title: "Spring" },
        });
      }).pipe(
        Effect.provide(
          ProjectTest({
            files: {
              "designs/components/Promo.component.json": PROMO,
              "designs/promo.page.json": PAGE,
            },
          })
        ),
        Effect.scoped
      )
  );
});

describe("an instance detached in an app component's tree (ADR 0015)", () => {
  /** A banner whose headline sets its button's label, and whose slot is the button. */
  const BANNER = {
    name: "Banner",
    origin: "app",
    properties: [
      {
        default: "Open",
        kind: "text",
        name: "headline",
        targets: [{ node: "title" }, { node: "button", prop: "label" }],
      },
    ],
    slots: [{ default: true, name: "body", node: "button" }],
    tree: {
      children: [
        { id: "title", role: "heading", text: "Open", type: "text" },
        { component: "Button", from: "#app", id: "button", type: "instance" },
      ],
      id: "root",
      type: "column",
    },
    version: 1,
  };
  const LAYERS = {
    children: [{ id: "label", role: "paragraph", text: "Open", type: "text" }],
    id: "layers",
    type: "row",
  } as const;
  const FILE = "designs/components/Banner.component.json";

  it.effect(
    "leaves the component's properties and slots on its layers, and one undo takes both back",
    () =>
      Effect.gen(function* () {
        const { repo } = yield* ProjectFixture;
        const fs = yield* FileSystem.FileSystem;
        const saved = Effect.map(
          fs.readFileString(path.join(repo, FILE)),
          (text): typeof BANNER => JSON.parse(text)
        );
        yield* project(
          Effect.flatMap(DocumentService, (d) =>
            d.apply({
              edits: [
                {
                  doc: componentDocOf("Banner"),
                  moved: [
                    {
                      layers: { box: "layers", label: "label" },
                      node: "button",
                      slot: "layers",
                      targets: [
                        { property: "headline", to: [{ node: "label" }] },
                      ],
                    },
                  ],
                  ops: [{ ids: ["button"], node: LAYERS, op: "replace" }],
                },
              ],
            })
          )
        );
        const detached = yield* saved;
        assert.deepStrictEqual(detached.properties, [
          {
            default: "Open",
            kind: "text",
            name: "headline",
            targets: [{ node: "title" }, { node: "label" }],
          },
        ]);
        assert.deepStrictEqual(detached.slots, [
          { default: true, name: "body", node: "layers" },
        ]);
        yield* project(Effect.flatMap(EditService, (e) => e.undo));
        assert.deepStrictEqual(yield* saved, BANNER);
      }).pipe(
        Effect.provide(
          ProjectTest({ files: { [FILE]: `${JSON.stringify(BANNER)}\n` } })
        ),
        Effect.scoped
      )
  );
});

describe("an instance detached that documents changed in the component's instances (ADR 0015)", () => {
  const ours = { button: { props: { label: "Ours" } } };
  const followed = { words: { text: "Ours" } };

  /** A card that holds a button no property of it sets. */
  const COMPONENTS = {
    [fileOf("Button")]: component(
      "Button",
      {
        children: [
          { id: "label", role: "paragraph", text: "Go", type: "text" },
        ],
        id: "box",
        type: "row",
      },
      [
        {
          default: "Go",
          kind: "text",
          name: "label",
          targets: [{ node: "label" }],
        },
      ]
    ),
    [fileOf("Card")]: component("Card", {
      children: [placing("Button", "button")],
      id: "card",
      type: "column",
    }),
  };
  const detach = project(
    Effect.flatMap(DocumentService, (d) =>
      d.apply({
        edits: [
          {
            doc: componentDocOf("Card"),
            moved: [
              {
                layers: { box: "layers", label: "words" },
                node: "button",
                targets: [],
              },
            ],
            ops: [
              {
                ids: ["button"],
                node: {
                  children: [
                    {
                      id: "words",
                      role: "paragraph",
                      text: "Go",
                      type: "text",
                    },
                  ],
                  id: "layers",
                  type: "row",
                },
                op: "replace",
              },
            ],
          },
        ],
        label: "Detach from the component",
      })
    )
  );
  /** What each instance of a file's JSON overrides, in the order it holds them. */
  const overridesIn = (text = ""): unknown[] => {
    const found: unknown[] = [];
    JSON.parse(text, (key, value) => {
      if (key === "overrides") {
        found.push(value);
      }
      return value;
    });
    return found;
  };

  const PLACED = {
    ...COMPONENTS,
    [fileOf("Hero")]: component("Hero", placing("Card", "only", ours)),
    [fileOf("Section")]: component("Section", {
      children: [placing("Card", "card", ours)],
      id: "section",
      type: "column",
    }),
    "designs/canvas.json": json({
      frames: {},
      nodes: [{ ...placing("Card", "loose", ours), x: 0, y: 0 }],
      states: ["empty"],
      version: 1,
    }),
    "designs/home.page.json": pageOf(
      placing("Card", "mine", ours),
      placing("Card", "other"),
      placing("Section", "deep", {
        "card/button": { props: { label: "Ours" } },
      })
    ),
    "designs/home.variations.json": json({
      sets: {
        mine: {
          inUse: "bold",
          variations: [
            {
              id: "original",
              name: "Original",
              tree: placing("Card", "mine", ours),
            },
            { id: "bold", name: "Bold" },
          ],
        },
      },
      version: 1,
    }),
    "designs/home@empty.page.json": pageOf(placing("Card", "state", ours)),
    "designs/shop/canvas.json": json({ frames: {}, nodes: [], version: 1 }),
    "designs/shop/till.page.json": pageOf(placing("Card", "till", ours)),
  };
  /** One that places the card and changes nothing in its button. */
  const UNCHANGED = {
    "designs/plain.page.json": pageOf(
      placing("Card", "plain", { card: { gap: 4 } })
    ),
  };

  it.effect(
    "goes on with the layers it became in every document, and in no other file",
    () =>
      Effect.gen(function* () {
        const { documents } = yield* detach;
        const now = yield* textsOf({ ...PLACED, ...UNCHANGED });
        for (const file of [
          fileOf("Hero"),
          fileOf("Section"),
          "designs/canvas.json",
          "designs/home.variations.json",
          "designs/home@empty.page.json",
          "designs/shop/till.page.json",
        ]) {
          assert.deepStrictEqual(overridesIn(now[file]), [followed], file);
        }
        assert.deepStrictEqual(overridesIn(now["designs/home.page.json"]), [
          followed,
          { "card/words": { text: "Ours" } },
        ]);
        for (const [file, text] of Object.entries({
          ...UNCHANGED,
          [fileOf("Button")]: PLACED[fileOf("Button")],
          "designs/shop/canvas.json": PLACED["designs/shop/canvas.json"],
        })) {
          assert.strictEqual(now[file], text, file);
        }
        // The editors are told of each document that changed.
        assert.sameMembers(
          documents.map(({ doc }) => doc),
          [
            "canvas:",
            "component:Card",
            "component:Hero",
            "component:Section",
            "home.page.json",
            "home@empty.page.json",
            "shop/till.page.json",
          ]
        );
      }).pipe(withFiles({ ...PLACED, ...UNCHANGED }), Effect.scoped)
  );

  it.effect(
    "goes back and forth with the component in one step, whatever was edited after",
    () =>
      Effect.gen(function* () {
        // A file as the editor writes it, which an undo comes back to.
        const edit = (text: string) =>
          project(
            Effect.flatMap(DocumentService, (d) =>
              d.apply({
                edits: [
                  {
                    doc: "home.page.json",
                    ops: [{ id: "heading", op: "update", set: { text } }],
                  },
                ],
              })
            )
          );
        yield* edit("Before");
        const before = yield* textsOf(FILES);
        yield* detach;
        const detached = yield* textsOf(FILES);
        yield* edit("After");
        const after = yield* textsOf(FILES);
        yield* undo;
        assert.deepStrictEqual(yield* textsOf(FILES), detached);
        yield* undo;
        assert.deepStrictEqual(yield* textsOf(FILES), before);
        yield* redo;
        assert.deepStrictEqual(yield* textsOf(FILES), detached);
        yield* redo;
        assert.deepStrictEqual(yield* textsOf(FILES), after);
      }).pipe(withFiles(FILES), Effect.scoped)
  );
  const FILES = {
    ...COMPONENTS,
    "designs/about.page.json": pageOf(placing("Card", "about", ours)),
    "designs/home.page.json": pageOf(
      { id: "heading", role: "heading", text: "Hello", type: "text" },
      placing("Card", "mine", ours)
    ),
  };

  /** A page a merge left half done. */
  const broken = (holds: string) =>
    `<<<<<<< ours\n${holds}=======\n>>>>>>> theirs\n`;
  const UNREADABLE = {
    "a component around the card": {
      files: {
        [fileOf("Section")]: "{",
        "designs/deep.page.json": pageOf(
          placing("Section", "deep", {
            "card/button": { props: { label: "Ours" } },
          })
        ),
      },
      named: fileOf("Section"),
    },
    "a page": {
      files: {
        "designs/broken.page.json": broken(
          pageOf(placing("Card", "mine", ours))
        ),
      },
      named: "designs/broken.page.json",
    },
    "a page that escapes its slashes": {
      files: {
        "designs/broken.page.json": broken(
          pageOf(
            placing("Card", "mine", { "button/label": { text: "Ours" } })
          ).replaceAll("/", "\\/")
        ),
      },
      named: "designs/broken.page.json",
    },
    "a page's variations": {
      files: {
        "designs/home.page.json": pageOf(placing("Card", "mine")),
        "designs/home.variations.json": broken(json(ours)),
      },
      named: "designs/home.variations.json",
    },
    "the breakpoints": {
      files: {
        "designs/design-system.json": "{",
        "designs/home.page.json": pageOf(placing("Card", "mine", ours)),
      },
      named: "design-system.json",
    },
  };
  for (const [what, { files: held, named }] of Object.entries(UNREADABLE)) {
    it.effect(
      `is refused, with nothing written, where ${what} cannot be read and the change would be lost`,
      () =>
        Effect.gen(function* () {
          const files = { ...COMPONENTS, ...held };
          const error = yield* Effect.flip(detach);
          assert.include(
            error.message,
            `nothing was detached: ${named} cannot be read`
          );
          assert.deepStrictEqual(yield* textsOf(files), files);
        }).pipe(withFiles({ ...COMPONENTS, ...held }), Effect.scoped)
    );
  }

  it.effect(
    "leaves alone a page that cannot be read and changed nothing in it",
    () =>
      Effect.gen(function* () {
        yield* detach;
        const now = yield* textsOf(BESIDE_BROKEN);
        assert.strictEqual(
          now["designs/broken.page.json"],
          BESIDE_BROKEN["designs/broken.page.json"]
        );
        assert.deepStrictEqual(overridesIn(now["designs/home.page.json"]), [
          followed,
        ]);
      }).pipe(withFiles(BESIDE_BROKEN), Effect.scoped)
  );
  const BESIDE_BROKEN = {
    ...COMPONENTS,
    "designs/broken.page.json": broken(pageOf(placing("Card", "broken"))),
    "designs/home.page.json": pageOf(placing("Card", "mine", ours)),
  };

  it.effect(
    "follows in a page written by hand, whose nodes have no ids yet",
    () =>
      Effect.gen(function* () {
        yield* detach;
        const now = yield* textsOf(BY_HAND);
        assert.deepStrictEqual(overridesIn(now["designs/hand.page.json"]), [
          followed,
        ]);
        assert.strictEqual(
          now["designs/plain.page.json"],
          BY_HAND["designs/plain.page.json"]
        );
      }).pipe(withFiles(BY_HAND), Effect.scoped)
  );
  const unnamed = (overrides?: object) =>
    json({
      root: {
        children: [
          {
            component: "Card",
            from: "#app",
            type: "instance",
            ...(overrides && { overrides }),
          },
        ],
        type: "page",
      },
      version: 1,
    });
  const BY_HAND = {
    ...COMPONENTS,
    "designs/hand.page.json": unnamed(ours),
    "designs/plain.page.json": unnamed(),
  };
});

describe("a component's change, in the variations not in use (ADR 0015)", () => {
  /** An instance of the card that sets its label, and its tone from `md` on. */
  const card = (id: string, label: string) => ({
    ...placing("Card", id),
    at: { md: { props: { label: `${label}, wide`, tone: "loud" } } },
    props: { label, tone: "loud" },
  });
  const CARD = component(
    "Card",
    {
      at: { "tone=loud": { gap: 8 } },
      children: [
        { id: "label", role: "paragraph", text: "Words", type: "text" },
      ],
      id: "card",
      type: "column",
    },
    [
      {
        default: "Words",
        kind: "text",
        name: "label",
        targets: [{ node: "label" }],
      },
      {
        default: "quiet",
        kind: "choice",
        members: ["quiet", "loud"],
        name: "tone",
      },
    ]
  );
  /** A set whose original is not in use, and keeps `tree`. */
  const keeping = (tree: {
    readonly id: string;
    readonly [field: string]: unknown;
  }) => ({
    [tree.id]: {
      inUse: "v2",
      variations: [
        { id: "original", name: "Original", tree },
        { id: "v2", name: "Variation 2" },
      ],
    },
  });
  const variations = (sets: object) => json({ sets, version: 1 });
  const change = (made: ComponentChange, name = "Card") =>
    project(Effect.flatMap(ComponentService, (c) => c.change(name, made)));
  const use = (doc: string, node: string, variation: string) =>
    project(
      Effect.flatMap(VariationsService, (v) => v.use({ doc, node }, variation))
    );
  /** The fields of this name in a file's JSON, the innermost first. */
  const fieldsIn = (field: string, text = ""): unknown[] => {
    const found: unknown[] = [];
    JSON.parse(text, (key, value) => {
      if (key === field) {
        found.push(value);
      }
      return value;
    });
    return found;
  };
  const RENAME = {
    name: "label",
    op: "renameProperty",
    to: "title",
  } as const;
  const HOME = {
    [fileOf("Card")]: CARD,
    "designs/home.page.json": pageOf(
      { id: "heading", role: "heading", text: "Hello", type: "text" },
      card("mine", "Bold words")
    ),
    "designs/home.variations.json": variations(
      keeping(card("mine", "First words"))
    ),
  };

  for (const [what, made, props, wide] of [
    [
      "a property renamed keeps its value",
      RENAME,
      { title: "First words", tone: "loud" },
      { title: "First words, wide", tone: "loud" },
    ],
    [
      "a property taken out is let go of",
      { name: "label", op: "removeProperty" },
      { tone: "loud" },
      { tone: "loud" },
    ],
    [
      "a choice's member renamed is kept",
      { member: "loud", op: "renameMember", property: "tone", to: "bold" },
      { label: "First words", tone: "bold" },
      { label: "First words, wide", tone: "bold" },
    ],
    [
      "a choice's member taken out is let go of",
      { members: ["quiet"], name: "tone", op: "setProperty" },
      { label: "First words" },
      { label: "First words, wide" },
    ],
  ] as const) {
    it.effect(
      `${what}, at the base and from a breakpoint on, and is there once the variation is used`,
      () =>
        Effect.gen(function* () {
          yield* change(made);
          yield* use("home.page.json", "mine", "original");
          const now = yield* textsOf(HOME);
          assert.sameDeepMembers(
            fieldsIn("props", now["designs/home.page.json"]),
            [props, wide]
          );
        }).pipe(withFiles(HOME), Effect.scoped)
    );
  }

  it.effect("follows wherever a variation is kept, and in no other file", () =>
    Effect.gen(function* () {
      yield* change(RENAME);
      const now = yield* textsOf({ ...KEPT, ...UNCHANGED });
      for (const [file, text] of Object.entries(KEPT)) {
        assert.sameDeepMembers(
          fieldsIn("props", now[file]),
          fieldsIn("props", text.replaceAll('"label":', '"title":')),
          file
        );
      }
      for (const [file, text] of Object.entries(UNCHANGED)) {
        assert.strictEqual(now[file], text, file);
      }
    }).pipe(
      // An unsaved session, which folds no page variant.
      Effect.provide(
        ProjectTest({
          files: { [fileOf("Card")]: CARD, ...KEPT, ...UNCHANGED },
          storage: "ephemeral",
        })
      ),
      Effect.scoped
    )
  );
  const empty = (id: string) => placing("Card", id);
  /** Each holds one instance that sets the label, in a tree not in use. */
  const KEPT = {
    "designs/canvas.variations.json": variations(
      keeping(card("loose", "Loose"))
    ),
    "designs/components/Section.variations.json": variations(
      keeping({
        children: [card("inner", "Inner")],
        id: "section",
        type: "column",
      })
    ),
    "designs/home.variations.json": variations(keeping(card("mine", "First"))),
    // A page variant from before variations, not folded into its page's yet.
    "designs/home@bold.page.json": pageOf(card("mine", "Bold")),
    "designs/home@empty.variations.json": variations(
      keeping(card("state", "State"))
    ),
    // Held in a slot of another component's instance.
    "designs/slot.variations.json": variations(
      keeping({
        ...placing("Section", "section"),
        children: [card("held", "Held")],
      })
    ),
    // A variation of a thing only another variation not in use draws.
    "designs/within.variations.json": variations({
      ...keeping({
        children: [empty("deep")],
        id: "box",
        type: "column",
      }),
      ...keeping(card("deep", "Deep")),
    }),
  };
  const UNCHANGED = {
    [fileOf("Section")]: component("Section", {
      children: [empty("inner")],
      id: "section",
      type: "column",
    }),
    "designs/canvas.json": json({
      frames: {},
      nodes: [{ ...empty("loose"), x: 0, y: 0 }],
      states: ["empty"],
      version: 1,
    }),
    "designs/home.page.json": pageOf(empty("mine")),
    "designs/home@empty.page.json": pageOf(empty("state")),
    "designs/plain.page.json": pageOf(empty("plain")),
    "designs/plain.variations.json": variations(
      keeping({ ...empty("plain"), props: { tone: "loud" } })
    ),
    "designs/slot.page.json": pageOf(empty("section")),
    "designs/within.page.json": pageOf({
      children: [],
      id: "box",
      type: "column",
    }),
  };

  it.effect(
    "goes back and forth with the component and its pages in one step, whatever was edited after",
    () =>
      Effect.gen(function* () {
        const edit = (text: string) =>
          project(
            Effect.flatMap(DocumentService, (d) =>
              d.apply({
                edits: [
                  {
                    doc: "home.page.json",
                    ops: [{ id: "heading", op: "update", set: { text } }],
                  },
                ],
              })
            )
          );
        yield* edit("Before");
        const before = yield* textsOf(HOME);
        yield* change(RENAME);
        const renamed = yield* textsOf(HOME);
        for (const [file, text] of Object.entries(renamed)) {
          assert.notStrictEqual(text, before[file], file);
        }
        yield* edit("After");
        const after = yield* textsOf(HOME);
        yield* undo;
        assert.deepStrictEqual(yield* textsOf(HOME), renamed);
        yield* undo;
        assert.deepStrictEqual(yield* textsOf(HOME), before);
        yield* redo;
        assert.deepStrictEqual(yield* textsOf(HOME), renamed);
        yield* redo;
        assert.deepStrictEqual(yield* textsOf(HOME), after);
      }).pipe(withFiles(HOME), Effect.scoped)
  );

  it.effect(
    "keeps a variation's own value of an instance since moved out of it on the page",
    () =>
      Effect.gen(function* () {
        yield* change(RENAME);
        const now = yield* textsOf(MOVED_OUT);
        for (const [file, words] of [
          ["designs/home.page.json", "Bold words"],
          ["designs/home.variations.json", "First words"],
        ] as const) {
          assert.sameDeepMembers(
            fieldsIn("props", now[file]),
            [
              { title: words, tone: "loud" },
              { title: `${words}, wide`, tone: "loud" },
            ],
            file
          );
        }
      }).pipe(withFiles(MOVED_OUT), Effect.scoped)
  );
  const MOVED_OUT = {
    [fileOf("Card")]: CARD,
    "designs/home.page.json": pageOf(
      { children: [], id: "box", type: "column" },
      card("mine", "Bold words")
    ),
    "designs/home.variations.json": variations(
      keeping({
        children: [card("mine", "First words"), empty("bare")],
        id: "box",
        type: "column",
      })
    ),
  };

  for (const [what, file, text] of [
    [
      "cannot be read",
      "designs/broken.variations.json",
      `<<<<<<< ours\n${variations(keeping(card("broken", "Ours")))}=======\n>>>>>>> theirs\n`,
    ],
    [
      "cannot be opened",
      "designs/broken.variations.json/folder.txt",
      "A folder by the name of the file",
    ],
    [
      "hold a path no edit would leave",
      "designs/broken.variations.json",
      variations(
        keeping({
          children: [
            card("broken", "Ours"),
            { id: "drawing", paths: [{ d: "nonsense" }], type: "vector" },
          ],
          id: "box",
          type: "column",
        })
      ),
    ],
  ] as const) {
    const files = {
      ...HOME,
      "designs/broken.page.json": pageOf(empty("broken"), {
        children: [],
        id: "box",
        type: "column",
      }),
      [file]: text,
    };
    it.effect(
      `leaves variations that ${what} as they are, and follows in the others`,
      () =>
        Effect.gen(function* () {
          yield* change(RENAME);
          const now = yield* textsOf(files);
          assert.strictEqual(now[file], text);
          for (const followed of [
            "designs/home.page.json",
            "designs/home.variations.json",
          ] as const) {
            assert.include(now[followed], '"title"', followed);
          }
        }).pipe(withFiles(files), Effect.scoped)
    );
  }

  for (const [what, made, at] of [
    [
      "follow the choice renamed",
      { name: "tone", op: "renameProperty", to: "mood" },
      [{ md: { gap: 2 }, "mood=loud": { gap: 8 } }],
    ],
    [
      "follow its member renamed",
      { member: "loud", op: "renameMember", property: "tone", to: "bold" },
      [{ md: { gap: 2 }, "tone=bold": { gap: 8 } }],
    ],
    [
      "are let go of with the choice taken out",
      { name: "tone", op: "removeProperty" },
      [{ md: { gap: 2 } }],
    ],
    [
      "are let go of with the member taken out",
      { members: ["quiet"], name: "tone", op: "setProperty" },
      [{ md: { gap: 2 } }],
    ],
    ["stay as written when nothing names them", RENAME, null],
  ] as const) {
    it.effect(
      `the variants a variation of the component's own keeps ${what}`,
      () =>
        Effect.gen(function* () {
          const file = "designs/components/Card.variations.json";
          yield* change(made);
          const now = (yield* textsOf(OWN))[file];
          if (at === null) {
            assert.strictEqual(now, OWN[file]);
          } else {
            assert.deepStrictEqual(fieldsIn("at", now), [...at]);
          }
        }).pipe(withFiles(OWN), Effect.scoped)
    );
  }
  const OWN = {
    [fileOf("Card")]: CARD,
    "designs/components/Card.variations.json": variations(
      keeping({
        at: { md: { gap: 2 }, "tone=loud": { gap: 8 } },
        children: [
          { id: "label", role: "paragraph", text: "Words", type: "text" },
        ],
        id: "card",
        type: "column",
      })
    ),
  };
});
