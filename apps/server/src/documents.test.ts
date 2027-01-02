import path from "node:path";
import { assert, describe } from "@effect/vitest";
import { componentDocOf } from "@ultrapaint/contracts/component-names";
import { childrenOf } from "@ultrapaint/design-document/tree";
import { Effect, FileSystem } from "effect";
import { OpenProject, type ProjectServices } from "./project.ts";
import { DocumentService } from "./services/documents.ts";
import { EditService } from "./services/edit.ts";
import { PagesService } from "./services/pages.ts";
import { ProjectFixture, ProjectTest } from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

/** Runs against the open project. */
const project = <A, E>(effect: Effect.Effect<A, E, ProjectServices>) =>
  Effect.flatMap(OpenProject, (manager) => manager.use(effect));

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
  const page = (...children: object[]) =>
    json({ root: { children, id: "page", type: "page" }, version: 1 });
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
    "designs/home.page.json": page(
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
    "designs/home@empty.page.json": page(placing("Card", "state", ours)),
    "designs/shop/canvas.json": json({ frames: {}, nodes: [], version: 1 }),
    "designs/shop/till.page.json": page(placing("Card", "till", ours)),
  };
  /** One that places the card and changes nothing in its button. */
  const UNCHANGED = {
    "designs/plain.page.json": page(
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
    "designs/about.page.json": page(placing("Card", "about", ours)),
    "designs/home.page.json": page(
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
        "designs/deep.page.json": page(
          placing("Section", "deep", {
            "card/button": { props: { label: "Ours" } },
          })
        ),
      },
      named: fileOf("Section"),
    },
    "a page": {
      files: {
        "designs/broken.page.json": broken(page(placing("Card", "mine", ours))),
      },
      named: "designs/broken.page.json",
    },
    "a page that escapes its slashes": {
      files: {
        "designs/broken.page.json": broken(
          page(
            placing("Card", "mine", { "button/label": { text: "Ours" } })
          ).replaceAll("/", "\\/")
        ),
      },
      named: "designs/broken.page.json",
    },
    "a page's variations": {
      files: {
        "designs/home.page.json": page(placing("Card", "mine")),
        "designs/home.variations.json": broken(json(ours)),
      },
      named: "designs/home.variations.json",
    },
    "the breakpoints": {
      files: {
        "designs/design-system.json": "{",
        "designs/home.page.json": page(placing("Card", "mine", ours)),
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
    "designs/broken.page.json": broken(page(placing("Card", "broken"))),
    "designs/home.page.json": page(placing("Card", "mine", ours)),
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
