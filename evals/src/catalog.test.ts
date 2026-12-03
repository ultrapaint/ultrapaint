import path from "node:path";
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import {
  backfill,
  Catalog,
  namesIn,
  namesOf,
  scan,
  screenKey,
  textKey,
} from "./catalog.ts";
import { TestData, writeData } from "./test-data.ts";

const WithCatalog = Layer.provideMerge(Catalog.layer, TestData);

/** Two screen sources, a text source, a book and three studies' notes, scanned and backfilled. */
const scanned = Effect.gen(function* () {
  yield* writeData({
    "books/forms-book/chapters/01-labels.md": "# Labels",
    "books/inbox/new.epub": "",
    "screens/a-sites/seen/desktop.jpg": "",
    "screens/a-sites/site-one/desktop.jpg": "",
    "screens/a-sites/site-one/mobile.jpg": "",
    "screens/phone-a/images/shot-1.png": "",
    "studies/opus/notes/a-sites__site-one.json": "{}",
    "studies/opus/notes/gone__site.json": "{}",
    "studies/phone/notes/phone-a__shot-1.json": "{}",
    "texts/closed-site/pages/about.md": "# About",
    "texts/closed-site/source.json": { class: "out" },
    "texts/guide-site/pages/form-pages.md": "# Form pages",
    "texts/guide-site/source.json": {
      class: "keep",
      title: "A guide site",
      url: "https://guide.example/",
    },
  });
  yield* scan();
  yield* scan();
  yield* backfill();
  return yield* Catalog;
});

describe("catalog", () => {
  it("names a site's pictures as one item, as the studies name their notes", () => {
    assert.deepStrictEqual(screenKey("site-one/desktop.jpg"), {
      key: "site-one",
      kind: "site",
    });
    assert.deepStrictEqual(screenKey("site-one/slice-2.jpg"), {
      key: "site-one",
      kind: "site",
    });
  });

  it("names an app's screen by its app and number, any other picture by its file", () => {
    assert.deepStrictEqual(
      screenKey("apps/com.example.notes/states/screen_1.jpg"),
      { key: "com.example.notes-1", kind: "screen" }
    );
    assert.deepStrictEqual(screenKey("images/shot-001.png"), {
      key: "shot-001",
      kind: "screen",
    });
    assert.deepStrictEqual(screenKey("site-b/captures/site-b-home.jpg"), {
      key: "site-b-home",
      kind: "screen",
    });
  });

  it("skips what is not a screen: other files and the tiles cut from pictures", () => {
    assert.isUndefined(screenKey("site-one/motion.json"));
    assert.isUndefined(screenKey("tiles/site-one-1.jpg"));
  });

  it("names a text's page by its path", () => {
    assert.strictEqual(
      textKey("patterns/form-pages.md"),
      "patterns__form-pages"
    );
  });

  it.effect(
    "counts each source's items once however often it is scanned, and the studies' notes as reads",
    () =>
      Effect.gen(function* () {
        const catalog = yield* scanned;
        const counts = yield* catalog.counts;
        assert.deepStrictEqual(
          counts.map((c) => [c.source, c.kind, c.items, c.read]),
          [
            ["a-sites", "site", 2, 1],
            ["closed-site", "page", 1, 0],
            ["forms-book", "chapter", 1, 0],
            ["guide-site", "page", 1, 0],
            ["phone-a", "screen", 1, 1],
          ]
        );
      }).pipe(Effect.provide(WithCatalog))
  );

  it.effect(
    "lists as fresh what no study read, leaving out sources whose class rules them out",
    () =>
      Effect.gen(function* () {
        const catalog = yield* scanned;
        const fresh = yield* catalog.fresh({ limit: 10, purpose: "read" });
        assert.deepStrictEqual(
          fresh.map((i) => i.id),
          [
            "a-sites__seen",
            "forms-book__chapters__01-labels",
            "guide-site__pages__form-pages",
          ]
        );
        assert.strictEqual(
          fresh[0]?.path,
          path.join("screens", "a-sites", "seen")
        );
        assert.isEmpty(
          yield* catalog.fresh({
            limit: 10,
            purpose: "read",
            source: "phone-a",
          })
        );
      }).pipe(Effect.provide(WithCatalog))
  );

  it.effect(
    "records each source's kind, and leaves the inbox of books not yet converted unscanned",
    () =>
      Effect.gen(function* () {
        const catalog = yield* scanned;
        const sources = yield* catalog.sources;
        assert.deepStrictEqual(
          sources.map((s) => [s.id, s.kind]),
          [
            ["a-sites", "screens"],
            ["closed-site", "text"],
            ["forms-book", "book"],
            ["guide-site", "text"],
            ["phone-a", "screens"],
          ]
        );
      }).pipe(Effect.provide(WithCatalog))
  );

  it("keeps out of the skill a text's title, its site and the names it lists", () => {
    const text = namesOf({
      id: "forms-book",
      kind: "book",
      names: ["Ada Writer"],
      title: "Labels That Last",
      url: "https://www.forms.example/",
    });
    assert.deepStrictEqual(text, [
      "Labels That Last",
      "forms.example",
      "Ada Writer",
    ]);
    assert.deepStrictEqual(
      namesIn("As ada writer says, label every field.", text),
      ["Ada Writer"]
    );
    assert.isEmpty(namesIn("Labels that lasted a year", ["Labels That Last"]));
  });

  it("leaves a screen source's title to the skill unless the source lists it", () => {
    assert.deepStrictEqual(
      namesOf({ id: "presets-a", kind: "screens", title: "acme-ui" }),
      []
    );
  });
});

/** Two phone screens, read by a study of colours (both) and of surfaces (one). */
const read = Effect.gen(function* () {
  yield* writeData({
    "screens/phone-a/images/a.png": "",
    "screens/phone-a/images/b.png": "",
    "studies/colors/notes/phone-a__a.json": {
      color: { mutedText: "#666" },
      tags: ["kind:list"],
    },
    "studies/colors/notes/phone-a__b.json": {
      color: { text: "#111" },
      tags: ["kind:form"],
    },
    "studies/surfaces/notes/phone-a__a.json": { surfaces: { count: 2 } },
  });
  yield* scan();
  yield* backfill();
  return yield* Catalog;
});

const freshIds = (
  catalog: Catalog["Service"],
  query: { readonly aspect?: string; readonly tag?: string }
) =>
  catalog
    .fresh({ ...query, limit: 10, purpose: "read" })
    .pipe(Effect.map((items) => items.map((i) => i.id)));

describe("what was read of each item", () => {
  it.effect("lists as fresh for an aspect the items no study read it of", () =>
    Effect.gen(function* () {
      const catalog = yield* read;
      assert.deepStrictEqual(yield* freshIds(catalog, { aspect: "surfaces" }), [
        "phone-a__b",
      ]);
    }).pipe(Effect.provide(WithCatalog))
  );

  it.effect(
    "takes a field as read of each item its study read the aspect of, when some note of the study held it",
    () =>
      Effect.gen(function* () {
        const catalog = yield* read;
        assert.deepStrictEqual(
          yield* freshIds(catalog, { aspect: "color.mutedText" }),
          []
        );
        assert.deepStrictEqual(
          yield* freshIds(catalog, { aspect: "color.shade" }),
          ["phone-a__a", "phone-a__b"]
        );
      }).pipe(Effect.provide(WithCatalog))
  );

  it.effect("lists only the items with a tag, when asked for one", () =>
    Effect.gen(function* () {
      const catalog = yield* read;
      assert.deepStrictEqual(
        yield* freshIds(catalog, { aspect: "surfaces", tag: "kind:form" }),
        ["phone-a__b"]
      );
    }).pipe(Effect.provide(WithCatalog))
  );

  it.effect("counts per source the items read for each aspect", () =>
    Effect.gen(function* () {
      const catalog = yield* read;
      assert.deepStrictEqual(
        (yield* catalog.coverage).map((c) => [c.source, c.aspect, c.items]),
        [
          ["phone-a", "color", 2],
          ["phone-a", "surfaces", 1],
        ]
      );
    }).pipe(Effect.provide(WithCatalog))
  );

  it.effect("gives an item's studies with what each read of it", () =>
    Effect.gen(function* () {
      const catalog = yield* read;
      const item = yield* catalog.item("phone-a__a");
      assert.deepStrictEqual(
        Option.map(item, (i) => i.uses.map((u) => [u.study, u.aspects])),
        Option.some([
          ["studies/colors", ["color"]],
          ["studies/surfaces", ["surfaces"]],
        ])
      );
    }).pipe(Effect.provide(WithCatalog))
  );

  it.effect(
    "drops a tag a note no longer gives when its study is read again",
    () =>
      Effect.gen(function* () {
        const catalog = yield* read;
        yield* writeData({
          "studies/colors/notes/phone-a__a.json": {
            color: { mutedText: "#666" },
          },
        });
        yield* backfill("studies/colors");
        assert.deepStrictEqual(
          Option.map(yield* catalog.item("phone-a__a"), (i) =>
            i.tags.map((t) => t.tag)
          ),
          Option.some([])
        );
      }).pipe(Effect.provide(WithCatalog))
  );

  it.effect(
    "reads a site's motion capture as a capture of its motion, tagged by how it moves",
    () =>
      Effect.gen(function* () {
        yield* writeData({
          "screens/a-sites/index.json": [],
          "screens/a-sites/site-one/desktop.jpg": "",
          "screens/a-sites/site-one/motion.json": {
            animations: [{}],
            page: { gsap: { version: "3" }, libraries: { lenis: true } },
          },
        });
        yield* scan();
        yield* backfill();
        const catalog = yield* Catalog;
        assert.deepStrictEqual(
          Option.map(yield* catalog.item("a-sites__site-one"), (i) => ({
            tags: i.tags.map((t) => t.tag),
            uses: i.uses.map((u) => [u.study, u.purpose, u.aspects]),
          })),
          Option.some({
            tags: [
              "motion:animated",
              "motionLibrary:gsap",
              "motionLibrary:lenis",
            ],
            uses: [["captures/motion", "capture", ["motion"]]],
          })
        );
      }).pipe(Effect.provide(WithCatalog))
  );

  it.effect(
    "leaves an item a capture read on the backlog of what no study read",
    () =>
      Effect.gen(function* () {
        yield* writeData({
          "screens/a-sites/site-one/desktop.jpg": "",
          "screens/a-sites/site-one/motion.json": { animations: [], page: {} },
        });
        yield* scan();
        yield* backfill();
        const catalog = yield* Catalog;
        assert.deepStrictEqual(
          (yield* catalog.counts).map((c) => [c.source, c.read]),
          [["a-sites", 0]]
        );
      }).pipe(Effect.provide(WithCatalog))
  );

  it.effect(
    "reads an app capture's screens: their description, their flow, the app's fonts and tags",
    () =>
      Effect.gen(function* () {
        yield* writeData({
          "screens/packs-a/notes-app/captures/notes-home.jpg": "",
          "screens/packs-a/notes-app/catalog.json": {
            label: "Notes",
            screens: [
              { image: "notes-home.jpg", notes: "A list", transitions: [] },
            ],
            tags: ["Writing"],
          },
          "screens/packs-a/notes-app/tokens.json": { fonts: {} },
        });
        yield* scan();
        yield* backfill();
        const catalog = yield* Catalog;
        assert.deepStrictEqual(
          Option.map(yield* catalog.item("packs-a__notes-home"), (i) => ({
            aspects: i.uses.flatMap((u) => u.aspects),
            tags: i.tags.map((t) => t.tag),
          })),
          Option.some({
            aspects: ["description", "flow", "type"],
            tags: ["Writing", "category:notes"],
          })
        );
      }).pipe(Effect.provide(WithCatalog))
  );
});
