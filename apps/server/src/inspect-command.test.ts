/** `ultrapaint inspect` (ADR 0009): a PNG's layer map asked from the file, no server running. */
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";
import { Command } from "effect/cli";
import { TestConsole } from "effect/testing";
import { inspectCommand, inspectPng } from "./inspect-command.ts";
import { LAYERS_CHUNK, type LayerMap, layerMapText } from "./layer-map.ts";
import { withPngText } from "./png-text.ts";
import { TINY_PNG } from "./testing/pictures.ts";

const PLAIN = new Uint8Array(Buffer.from(TINY_PNG, "base64"));

const MAP: LayerMap = {
  about: {
    orders: { kind: "page", name: "Orders", says: [] },
    save: {
      kind: "instance of Button",
      name: "Save",
      parent: "orders",
      says: ["fill $color-primary"],
    },
  },
  height: 100,
  layers: [
    {
      box: { height: 100, width: 200, x: 0, y: 0 },
      id: "orders",
      size: { height: 200, width: 400 },
    },
    {
      box: { height: 18, width: 40, x: 10, y: 10 },
      id: "save",
      size: { height: 36, width: 80 },
    },
  ],
  of: "/orders at 400px wide",
  width: 200,
};

/** A PNG of these bytes, as a page's. */
const pngOf = Effect.fnUntraced(function* (bytes: Uint8Array) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = path.join(
    yield* fs.makeTempDirectoryScoped(),
    "orders.page.png"
  );
  yield* fs.writeFile(file, bytes);
  return file;
});

/** What the PNG says of a point or a layer, or why it says nothing. */
const inspected = (bytes: Uint8Array, asked: string) =>
  Effect.gen(function* () {
    return yield* Effect.catchTag(
      inspectPng(yield* pngOf(bytes), asked),
      "NotInspected",
      ({ message }) => Effect.succeed(`refused: ${message}`)
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

const WITH_MAP = withPngText(PLAIN, LAYERS_CHUNK, layerMapText(MAP));

describe("ultrapaint inspect", () => {
  it.effect("takes the PNG, then the point", () =>
    Effect.gen(function* () {
      yield* Command.runWith(inspectCommand, { version: "0" })([
        yield* pngOf(WITH_MAP),
        "12,12",
      ]);
      assert.include(
        (yield* TestConsole.logLines).join("\n"),
        "- save Save, instance of Button"
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );

  it.effect("says the layers at a point, deepest first", () =>
    Effect.gen(function* () {
      assert.strictEqual(
        yield* inspected(WITH_MAP, "12,12"),
        [
          "At 12,12 of /orders at 400px wide (200×100 px), deepest first:",
          "- save Save, instance of Button, 80×36: fill $color-primary",
          "- orders Orders, page, 400×200",
        ].join("\n")
      );
    })
  );

  it.effect("says where a layer is, by its id", () =>
    Effect.gen(function* () {
      const said = yield* inspected(WITH_MAP, "save");
      assert.include(said, "- save Save, instance of Button, 80×36");
      assert.include(said, "in the picture: 40×18 at 10,10");
    })
  );

  it.effect("refuses a point outside the picture, naming its size", () =>
    Effect.gen(function* () {
      const said = yield* inspected(WITH_MAP, "200,12");
      assert.include(said, "refused: 200,12 is outside the picture");
      assert.include(said, "200×100");
    })
  );

  it.effect("refuses a layer the picture does not show", () =>
    Effect.gen(function* () {
      assert.include(
        yield* inspected(WITH_MAP, "nowhere"),
        "refused: No layer nowhere"
      );
    })
  );

  it.effect("says of a picture with no layer map what gives it one", () =>
    Effect.gen(function* () {
      assert.include(
        yield* inspected(PLAIN, "12,12"),
        "`ultrapaint pngs --redraw`, or Redraw all in Settings › Sources, gives it"
      );
    })
  );

  it.effect("refuses a map it cannot read", () =>
    Effect.gen(function* () {
      assert.include(
        yield* inspected(withPngText(PLAIN, LAYERS_CHUNK, "not a map"), "1,1"),
        "refused: Cannot read where the layers"
      );
    })
  );
});
