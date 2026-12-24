/**
 * What follows a page whose URL changes (ADR 0015): the addresses the components of a design hold,
 * read back from the documents, and taken back by one undo.
 */
import path from "node:path";
import { assert, describe } from "@effect/vitest";
import type { JsonValue } from "@ultrapaint/contracts/base";
import { Effect, FileSystem } from "effect";
import { OpenProject } from "./project.ts";
import { EditService } from "./services/edit.ts";
import { PagesService } from "./services/pages.ts";
import { ProjectFixture, ProjectTest } from "./testing/project.ts";
import { slowIt as it } from "./testing/slow-it.ts";

type Json = Record<string, unknown>;

const SYSTEM = "@ultrapaint/system";

/** An instance, of a system component unless `more` says otherwise. */
const placed = (id: string, component: string, more: Json = {}): Json => ({
  component,
  from: SYSTEM,
  id,
  type: "instance",
  ...more,
});

const itemTo = (href: string) => ({ href, label: `To ${href}` });

/** A NavigationMenu whose items lead to these addresses. */
const nav = (id: string, ...hrefs: string[]) =>
  placed(id, "NavigationMenu", { props: { items: hrefs.map(itemTo) } });

const page = (...children: Json[]) =>
  JSON.stringify({ root: { children, id: "root", type: "page" }, version: 1 });

const app = (name: string, tree: Json, more: Json = {}) =>
  JSON.stringify({
    name,
    origin: "app",
    properties: [],
    slots: [],
    tree,
    version: 1,
    ...more,
  });

const row = (...children: Json[]): Json => ({
  children,
  id: "root",
  type: "row",
});

/** Every `href` written in a value, in the order they are written. */
const hrefsIn = (value: unknown): string[] => {
  if (typeof value !== "object" || value === null) {
    return [];
  }
  return Object.entries(value).flatMap(([key, held]) =>
    key === "href" && typeof held === "string" ? [held] : hrefsIn(held)
  );
};

const designs = Effect.gen(function* () {
  const { repo } = yield* ProjectFixture;
  const fs = yield* FileSystem.FileSystem;
  const read = (file: string) =>
    fs.readFileString(path.join(repo, "designs", file));
  return {
    hrefs: (file: string) =>
      Effect.map(read(file), (text) => hrefsIn(JSON.parse(text))),
    json: (file: string) => Effect.map(read(file), (text) => JSON.parse(text)),
    read,
  };
});

const setRoute = (id: string, url: string | null) =>
  Effect.flatMap(OpenProject, (project) =>
    project.use(Effect.flatMap(PagesService, (p) => p.setRoute(id, url)))
  );

const undo = Effect.flatMap(OpenProject, (project) =>
  project.use(Effect.flatMap(EditService, (edit) => edit.undo))
);

/** A project with these files in its designs. */
const inDesigns = (files: Readonly<Record<string, string>>) =>
  ProjectTest({
    files: Object.fromEntries(
      Object.entries(files).map(([file, text]) => [`designs/${file}`, text])
    ),
  });

const EMPTY = page();
const PRICING = "pricing.page.json";

/** The addresses the menu of a page leads to once other pages' URLs have changed. */
const following = (options: {
  /** The pages of the canvas, by file: each at the URL its file names. */
  readonly pages: readonly string[];
  readonly hrefs: readonly string[];
  readonly changes: readonly (readonly [page: string, url: string | null])[];
}) =>
  Effect.gen(function* () {
    for (const [id, url] of options.changes) {
      yield* setRoute(id, url);
    }
    const { hrefs } = yield* designs;
    return yield* hrefs("menu.page.json");
  }).pipe(
    Effect.provide(
      inDesigns({
        ...Object.fromEntries(options.pages.map((file) => [file, EMPTY])),
        "menu.page.json": page(nav("menu", ...options.hrefs)),
      })
    ),
    Effect.scoped
  );

describe("an item's address, when its page gets another URL", () => {
  it.effect("is the page's new URL, its query and its place kept", () =>
    Effect.gen(function* () {
      const after = yield* following({
        changes: [[PRICING, "/plans"]],
        hrefs: ["/pricing", "/pricing#teams", "/pricing?plan=pro#teams"],
        pages: [PRICING],
      });
      assert.deepStrictEqual(after, [
        "/plans",
        "/plans#teams",
        "/plans?plan=pro#teams",
      ]);
    })
  );

  it.effect(
    "keeps the parameters it gives, as they are written, and leaves a page of its own",
    () =>
      Effect.gen(function* () {
        const after = yield* following({
          changes: [["invoices/[id].page.json", "/bills/:id"]],
          hrefs: ["/invoices/42", "/invoices/a%20b%2Fc", "/invoices/new"],
          pages: ["invoices/[id].page.json", "invoices/new.page.json"],
        });
        assert.deepStrictEqual(after, [
          "/bills/42",
          "/bills/a%20b%2Fc",
          "/invoices/new",
        ]);
      })
  );

  it.effect("stays when the new URL asks for what it does not give", () =>
    Effect.gen(function* () {
      const after = yield* following({
        changes: [[PRICING, "/plans/:plan"]],
        hrefs: ["/pricing"],
        pages: [PRICING],
      });
      assert.deepStrictEqual(after, ["/pricing"]);
    })
  );

  it.effect("stays when it would lead to another page there", () =>
    Effect.gen(function* () {
      const after = yield* following({
        changes: [["invoices/[id].page.json", "/bills/:id"]],
        hrefs: ["/invoices/new", "/invoices/42"],
        pages: ["invoices/[id].page.json", "bills/new.page.json"],
      });
      assert.deepStrictEqual(after, ["/invoices/new", "/bills/42"]);
    })
  );

  it.effect("carries the rest of a URL that takes any", () =>
    Effect.gen(function* () {
      const after = yield* following({
        changes: [["docs/[...rest].page.json", "/help/*"]],
        hrefs: ["/docs/setup/first-steps#install"],
        pages: ["docs/[...rest].page.json"],
      });
      assert.deepStrictEqual(after, ["/help/setup/first-steps#install"]);
    })
  );

  it.effect("stays when the URL is taken off", () =>
    Effect.gen(function* () {
      const after = yield* following({
        changes: [[PRICING, null]],
        hrefs: ["/pricing"],
        pages: [PRICING],
      });
      assert.deepStrictEqual(after, ["/pricing"]);
    })
  );

  it.effect("follows again once a URL taken off is given back", () =>
    Effect.gen(function* () {
      const back = yield* following({
        changes: [
          [PRICING, null],
          [PRICING, "/pricing"],
          [PRICING, "/plans"],
        ],
        hrefs: ["/pricing"],
        pages: [PRICING],
      });
      assert.deepStrictEqual(back, ["/plans"]);
    })
  );

  it.effect("stays when it is another site's, or a place in its own page", () =>
    Effect.gen(function* () {
      const elsewhere = [
        "https://example.com/pricing",
        "//example.com/pricing",
        "#pricing",
        "/pricing/teams",
      ];
      const after = yield* following({
        changes: [[PRICING, "/plans"]],
        hrefs: elsewhere,
        pages: [PRICING],
      });
      assert.deepStrictEqual(after, elsewhere);
    })
  );

  it.effect("goes with its own page when two pages swap their URLs", () =>
    Effect.gen(function* () {
      const after = yield* following({
        changes: [
          [PRICING, "/swap"],
          ["about.page.json", "/pricing"],
          [PRICING, "/about"],
        ],
        hrefs: ["/pricing", "/about"],
        pages: [PRICING, "about.page.json"],
      });
      assert.deepStrictEqual(after, ["/about", "/pricing"]);
    })
  );
});

/** An app component whose slot holds what a page puts there, and a menu of its own. */
const SHELL = app(
  "Shell",
  row(nav("nav", "/pricing"), { children: [], id: "body", type: "column" }),
  { slots: [{ default: true, name: "body", node: "body" }] }
);

describe("the places a component holds an address in", () => {
  const FILES = {
    "canvas.json": JSON.stringify({
      frames: {},
      nodes: [nav("loose", "/pricing")],
      version: 1,
    }),
    // A component made of one menu, which is its root.
    "components/Bar.component.json": app("Bar", nav("nav", "/home")),
    "components/Shell.component.json": SHELL,
    "menu.page.json": page(
      placed("menu", "NavigationMenu", {
        at: { md: { props: { items: [itemTo("/pricing")] } } },
        props: { items: ["Pricing"] },
      }),
      placed("card", "HoverCard", { props: { href: "/pricing" } }),
      placed("shell", "Shell", {
        children: [nav("slotted", "/pricing")],
        from: "#app",
        overrides: { nav: { props: { items: [itemTo("/pricing#teams")] } } },
      }),
      placed("bar", "Bar", {
        from: "#app",
        overrides: { nav: { props: { items: [itemTo("/pricing#bar")] } } },
      })
    ),
    "other.page.json": page(nav("other", "/home")),
    [PRICING]: EMPTY,
  };

  it.effect("all follow the page", () =>
    Effect.gen(function* () {
      const { hrefs } = yield* designs;
      yield* setRoute(PRICING, "/plans");
      assert.deepStrictEqual(yield* hrefs("menu.page.json"), [
        "/plans",
        "/plans",
        "/plans#teams",
        "/plans",
        "/plans#bar",
      ]);
      assert.deepStrictEqual(yield* hrefs("canvas.json"), ["/plans"]);
      assert.deepStrictEqual(yield* hrefs("components/Shell.component.json"), [
        "/plans",
      ]);
    }).pipe(Effect.provide(inDesigns(FILES)), Effect.scoped)
  );

  it.effect("are all put back with the page's URL by one undo", () =>
    Effect.gen(function* () {
      const { read } = yield* designs;
      const files = Object.keys(FILES);
      const before = yield* Effect.forEach(files, read);
      yield* setRoute(PRICING, "/plans");
      yield* undo;
      assert.deepStrictEqual(yield* Effect.forEach(files, read), before);
    }).pipe(Effect.provide(inDesigns(FILES)), Effect.scoped)
  );

  it.effect("are written alone: a page with none to change is not", () =>
    Effect.gen(function* () {
      const { json, read } = yield* designs;
      const other = yield* read("other.page.json");
      const before = yield* json("menu.page.json");
      yield* setRoute(PRICING, "/plans");
      // Written as it was made here, on one line: a document written again is spread over many.
      assert.strictEqual(yield* read("other.page.json"), other);
      const after = JSON.stringify(yield* json("menu.page.json"));
      assert.deepStrictEqual(
        JSON.parse(after.replaceAll('"/plans', '"/pricing')),
        before
      );
    }).pipe(Effect.provide(inDesigns(FILES)), Effect.scoped)
  );

  it.effect("are what the component draws: no other `href` is an address", () =>
    Effect.gen(function* () {
      const { hrefs } = yield* designs;
      yield* setRoute(PRICING, "/plans");
      assert.deepStrictEqual(yield* hrefs("menu.page.json"), [
        "/pricing",
        "/pricing",
        "/pricing",
        "/plans",
        "/pricing",
      ]);
    }).pipe(
      Effect.provide(
        inDesigns({
          // The project had a Toolbar before the editor did: its `href` is a text of its own.
          "components/Toolbar.component.json": app(
            "Toolbar",
            row({ id: "words", role: "paragraph", text: "", type: "text" }),
            {
              properties: [
                {
                  default: "",
                  kind: "text",
                  name: "href",
                  targets: [{ node: "words" }],
                },
              ],
            }
          ),
          "menu.page.json": page(
            placed("button", "Button", { props: { href: "/pricing" } }),
            placed("menu", "NavigationMenu", {
              props: {
                items: [
                  { href: "/pricing", label: "Products:" },
                  { href: "/pricing", label: "-" },
                  itemTo("/pricing"),
                ],
              },
            }),
            placed("own", "Toolbar", {
              from: "#app",
              props: { href: "/pricing" },
            })
          ),
          [PRICING]: EMPTY,
        })
      ),
      Effect.scoped
    )
  );

  it.effect(
    "are an app component's property that sets one, on its instances and at its start",
    () =>
      Effect.gen(function* () {
        const { json } = yield* designs;
        yield* setRoute(PRICING, "/plans");
        const menu = yield* json("menu.page.json");
        assert.strictEqual(menu.root.children[0].props.to, "/plans#teams");
        const outer = yield* json("components/Outer.component.json");
        assert.strictEqual(outer.properties[0].default, "/plans");
      }).pipe(
        Effect.provide(
          inDesigns({
            "components/Inner.component.json": app(
              "Inner",
              row(placed("card", "HoverCard")),
              { properties: [property("where", "card", "href")] }
            ),
            "components/Outer.component.json": app(
              "Outer",
              row(placed("inner", "Inner", { from: "#app" })),
              { properties: [property("to", "inner", "where")] }
            ),
            "menu.page.json": page(
              placed("outer", "Outer", {
                from: "#app",
                props: { to: "/pricing#teams" },
              })
            ),
            [PRICING]: EMPTY,
          })
        ),
        Effect.scoped
      )
  );

  it.effect("are each a property sets, whichever of its targets draws it", () =>
    Effect.gen(function* () {
      const { hrefs } = yield* designs;
      yield* setRoute(PRICING, "/plans");
      assert.deepStrictEqual(yield* hrefs("menu.page.json"), ["/plans"]);
    }).pipe(
      Effect.provide(
        inDesigns({
          // A menu draws "Products:" as a heading, without its link; a toolbar draws it as one.
          "components/Both.component.json": app(
            "Both",
            row(placed("nav", "NavigationMenu"), placed("bar", "Toolbar")),
            {
              properties: [
                {
                  ...property("items", "nav", "items"),
                  targets: [
                    { node: "nav", prop: "items" },
                    { node: "bar", prop: "items" },
                  ],
                },
              ],
            }
          ),
          "menu.page.json": page(
            placed("both", "Both", {
              from: "#app",
              props: { items: [{ href: "/pricing", label: "Products:" }] },
            })
          ),
          [PRICING]: EMPTY,
        })
      ),
      Effect.scoped
    )
  );

  it.effect(
    "are on the layers of a layer, and on one swapped for another",
    () =>
      Effect.gen(function* () {
        const { json } = yield* designs;
        yield* setRoute(PRICING, "/plans");
        const { root } = yield* json("menu.page.json");
        assert.deepStrictEqual(root.children[0].overrides, {
          inner: {
            overrides: { card: { link: PRICING, props: { href: "/plans" } } },
          },
          plain: {
            component: "HoverCard",
            from: SYSTEM,
            props: { href: "/plans" },
          },
        });
      }).pipe(
        Effect.provide(
          inDesigns({
            "components/Inner.component.json": app(
              "Inner",
              row(placed("card", "HoverCard"))
            ),
            "components/Outer.component.json": app(
              "Outer",
              row(
                placed("inner", "Inner", { from: "#app" }),
                placed("plain", "Button")
              )
            ),
            "menu.page.json": page(
              placed("outer", "Outer", {
                from: "#app",
                overrides: {
                  inner: {
                    overrides: {
                      card: { link: "/pricing", props: { href: "/pricing" } },
                    },
                  },
                  plain: {
                    component: "HoverCard",
                    from: SYSTEM,
                    props: { href: "/pricing" },
                  },
                },
              })
            ),
            [PRICING]: EMPTY,
          })
        ),
        Effect.scoped
      )
  );

  it.effect("are in what a system component's look puts in it, too", () =>
    Effect.gen(function* () {
      const { hrefs, json } = yield* designs;
      yield* setRoute(PRICING, "/plans");
      const card = yield* json("components/Card.component.json");
      assert.deepStrictEqual(yield* hrefs("components/Card.component.json"), [
        "/plans",
      ]);
      assert.strictEqual(card.content.footer[1].link, PRICING);
    }).pipe(
      Effect.provide(
        inDesigns({
          "components/Card.component.json": JSON.stringify({
            base: {},
            content: {
              footer: [
                nav("nav", "/pricing"),
                { ...row(), id: "all", link: "/pricing" },
              ],
            },
            name: "Card",
            origin: "system",
            states: {},
            variants: {},
            version: 1,
          }),
          [PRICING]: EMPTY,
        })
      ),
      Effect.scoped
    )
  );
});

/** A text property that sets a prop of an instance in its component's tree. */
const property = (name: string, node: string, prop: string) => ({
  default: "/pricing" as JsonValue,
  kind: "text",
  name,
  targets: [{ node, prop }],
});

describe("a page of another canvas", () => {
  const CANVAS = JSON.stringify({ frames: {}, version: 1 });
  const FILES = {
    "components/Shell.component.json": SHELL,
    "main/canvas.json": CANVAS,
    "main/pricing.page.json": EMPTY,
    "redesign/canvas.json": CANVAS,
    "redesign/menu.page.json": page(nav("menu", "/pricing")),
  };

  it.effect("keeps its addresses, a shared component's when it has them", () =>
    Effect.gen(function* () {
      const { hrefs } = yield* designs;
      yield* setRoute("main/pricing.page.json", "/plans");
      assert.deepStrictEqual(yield* hrefs("redesign/menu.page.json"), [
        "/pricing",
      ]);
      assert.deepStrictEqual(yield* hrefs("components/Shell.component.json"), [
        "/pricing",
      ]);
    }).pipe(
      Effect.provide(
        inDesigns({ ...FILES, "redesign/pricing.page.json": EMPTY })
      ),
      Effect.scoped
    )
  );

  it.effect("holds no shared component back when no URL of it is meant", () =>
    Effect.gen(function* () {
      const { hrefs } = yield* designs;
      yield* setRoute("main/pricing.page.json", "/plans");
      assert.deepStrictEqual(yield* hrefs("components/Shell.component.json"), [
        "/plans",
      ]);
    }).pipe(Effect.provide(inDesigns(FILES)), Effect.scoped)
  );
});

describe("a shared component, when another canvas has a page for any URL", () => {
  it.effect("keeps its address, and its link names the page's file", () =>
    Effect.gen(function* () {
      const { hrefs, json } = yield* designs;
      yield* setRoute("main/pricing.page.json", "/plans");
      const file = "components/Shell.component.json";
      assert.deepStrictEqual(yield* hrefs(file), ["/pricing"]);
      assert.strictEqual((yield* json(file)).tree.link, PRICING);
    }).pipe(
      Effect.provide(
        inDesigns({
          "components/Shell.component.json": app("Shell", {
            ...row(nav("nav", "/pricing")),
            link: "/pricing",
          }),
          "main/canvas.json": JSON.stringify({ frames: {}, version: 1 }),
          "main/pricing.page.json": EMPTY,
          "redesign/[slug].page.json": EMPTY,
          "redesign/canvas.json": JSON.stringify({ frames: {}, version: 1 }),
        })
      ),
      Effect.scoped
    )
  );
});

describe("a page's state, given another URL", () => {
  it.effect("takes along the addresses of the page it is a state of", () =>
    Effect.gen(function* () {
      const { hrefs } = yield* designs;
      yield* setRoute("pricing@empty.page.json", "/plans");
      assert.deepStrictEqual(yield* hrefs("menu.page.json"), ["/plans"]);
    }).pipe(
      Effect.provide(
        inDesigns({
          "canvas.json": JSON.stringify({
            frames: {},
            states: ["empty"],
            version: 1,
          }),
          "menu.page.json": page(nav("menu", "/pricing")),
          "pricing@empty.page.json": EMPTY,
          [PRICING]: EMPTY,
        })
      ),
      Effect.scoped
    )
  );
});

describe("a link to one page of a URL with a parameter", () => {
  it.effect("names the new URL, where a link to the page names its file", () =>
    Effect.gen(function* () {
      const { json } = yield* designs;
      yield* setRoute("invoices/[id].page.json", "/bills/:id");
      const { root } = yield* json("menu.page.json");
      assert.deepStrictEqual(
        root.children.map((node: Json) => node.link),
        ["/bills/42", "invoices/[id].page.json"]
      );
    }).pipe(
      Effect.provide(
        inDesigns({
          "invoices/[id].page.json": EMPTY,
          "menu.page.json": page(
            { ...row(), id: "one", link: "/invoices/42" },
            { ...row(), id: "any", link: "/invoices/:id" }
          ),
        })
      ),
      Effect.scoped
    )
  );

  it.effect("is found on a layer one instance alone gives a link", () =>
    Effect.gen(function* () {
      const { json } = yield* designs;
      yield* setRoute(PRICING, "/plans");
      const { root } = yield* json("menu.page.json");
      assert.deepStrictEqual(root.children[0].overrides, {
        body: { link: PRICING, name: "Body" },
      });
    }).pipe(
      Effect.provide(
        inDesigns({
          "components/Shell.component.json": SHELL,
          "menu.page.json": page(
            placed("shell", "Shell", {
              from: "#app",
              overrides: { body: { link: "/pricing", name: "Body" } },
            })
          ),
          [PRICING]: EMPTY,
        })
      ),
      Effect.scoped
    )
  );

  it.effect(
    "is the layer's, though a node has the id the way to it reads as",
    () =>
      Effect.gen(function* () {
        const { json } = yield* designs;
        yield* setRoute(PRICING, "/plans");
        const { root } = yield* json("menu.page.json");
        assert.deepStrictEqual(root.children[0].overrides, {
          body: { link: PRICING },
        });
        assert.strictEqual(root.children[1].link, "back");
      }).pipe(
        Effect.provide(
          inDesigns({
            "components/Shell.component.json": SHELL,
            "menu.page.json": page(
              placed("shell", "Shell", {
                from: "#app",
                overrides: { body: { link: "/pricing" } },
              }),
              { ...row(), id: "shell/body", link: "back" }
            ),
            [PRICING]: EMPTY,
          })
        ),
        Effect.scoped
      )
  );

  it.effect("is found on the words of a layer one instance alone writes", () =>
    Effect.gen(function* () {
      const { json } = yield* designs;
      yield* setRoute(PRICING, "/plans");
      const { root } = yield* json("menu.page.json");
      assert.deepStrictEqual(root.children[0].overrides.words.runs, [
        { text: "See " },
        { link: PRICING, text: "prices" },
      ]);
    }).pipe(
      Effect.provide(
        inDesigns({
          "components/Note.component.json": app(
            "Note",
            row({ id: "words", role: "paragraph", text: "Hi", type: "text" })
          ),
          "menu.page.json": page(
            placed("note", "Note", {
              from: "#app",
              overrides: {
                words: {
                  runs: [
                    { text: "See " },
                    { link: "/pricing", text: "prices" },
                  ],
                  text: "See prices",
                },
              },
            })
          ),
          [PRICING]: EMPTY,
        })
      ),
      Effect.scoped
    )
  );
});
