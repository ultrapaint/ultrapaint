import { homedir } from "node:os";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem, Layer, Path } from "effect";
import { ServerConfig } from "./config.ts";
import { PNG_DATA_URL } from "./png-text.ts";
import { Storage } from "./services/storage.ts";
import { Thumbnails } from "./services/thumbnails.ts";

/** The thumbnails of a server whose state is in `home`: one start of it. */
const thumbnailsIn = (home: string) =>
  Thumbnails.layer.pipe(
    Layer.provide(Storage.layer),
    Layer.provide(
      ServerConfig.layerTest({
        cwd: home,
        machine: { home: homedir() },
        storage: { home, mode: "managed" },
        userDir: home,
      })
    )
  );

/** What a server started on `home` does with its thumbnails, until it stops. */
const started = <A, E>(
  home: string,
  use: (thumbnails: Thumbnails["Service"]) => Effect.Effect<A, E>
) =>
  Effect.flatMap(Thumbnails, use).pipe(
    Effect.provide(thumbnailsIn(home)),
    Effect.scoped
  );

const PICTURE = `${PNG_DATA_URL}${Buffer.from("a picture").toString("base64")}`;

/** The names in a directory of the state, in order; none when it is not there. */
const namesIn = (...dir: string[]) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const names = yield* Effect.orElseSucceed(
      fs.readDirectory(path.join(...dir)),
      (): string[] => []
    );
    return names.toSorted();
  });

describe("thumbnails", () => {
  it.effect(
    "keep every state asked for since the server started, and let go of those from before",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const home = yield* fs.makeTempDirectoryScoped();
        yield* started(home, (t) =>
          Effect.gen(function* () {
            yield* t.put("state1", "Button", PICTURE);
            yield* t.put("state2", "Button", PICTURE);
            // Back in the first: the second is still there to go back to.
            assert.deepStrictEqual(Object.keys(yield* t.get("state1")), [
              "Button",
            ]);
          })
        );
        assert.deepStrictEqual(yield* namesIn(home, "thumbnails"), [
          "state1",
          "state2",
        ]);

        const again = yield* started(home, (t) => t.get("state2"));
        assert.deepStrictEqual(Object.keys(again), ["Button"]);
        assert.deepStrictEqual(yield* namesIn(home, "thumbnails"), ["state2"]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
  );
});
