import { BadRequest } from "@ultrapaint/contracts/errors";
import { Context, Effect, FileSystem, Layer, Path } from "effect";
import { PNG_DATA_URL } from "../png-text.ts";
import { Storage } from "./storage.ts";

const KEY_RE = /^[\w-]{1,64}$/;
const UNSAFE_RE = /[^\w.-]+/g;
const PNG = ".png";

/**
 * Thumbnails of the Library's components, drawn by the editor's own preview and kept in the
 * state directory under the key of what they were drawn from — the catalogue and the design
 * system — so they are drawn once, and again only when either changes.
 *
 * The directories of the states an editor was in before this server started are let go of when
 * the first key is asked for, since a picture not kept is only drawn again. The states asked for
 * since are all kept, so going back and forth between two of them draws nothing again.
 */
export class Thumbnails extends Context.Service<
  Thumbnails,
  {
    readonly get: (key: string) => Effect.Effect<Record<string, string>>;
    readonly put: (
      key: string,
      name: string,
      dataUrl: string
    ) => Effect.Effect<void, BadRequest>;
  }
>()("ultrapaint/server/Thumbnails") {
  static readonly layer = Layer.effect(
    Thumbnails,
    Effect.gen(function* () {
      const storage = yield* Storage;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const root = Effect.map(storage.stateDir, (dir) =>
        path.join(dir, "thumbnails")
      );
      const dirOf = (key: string) =>
        Effect.map(root, (dir) => path.join(dir, key));
      const namesIn = (dir: string) =>
        Effect.orElseSucceed(fs.readDirectory(dir), (): string[] => []);
      // A picture that stays is only one too many; the next time lets go of it.
      const letGo = (file: string) =>
        Effect.ignore(fs.remove(file, { recursive: true }), { log: true });

      /** The states asked for since the server started. */
      const asked = new Set<string>();
      const keepStatesAsked = Effect.fnUntraced(function* (key: string) {
        if (asked.has(key)) {
          return;
        }
        asked.add(key);
        const dir = yield* root;
        for (const name of yield* namesIn(dir)) {
          if (KEY_RE.test(name) && !asked.has(name)) {
            yield* letGo(path.join(dir, name));
          }
        }
      });

      const get = Effect.fn("Thumbnails.get")(function* (key: string) {
        if (!KEY_RE.test(key)) {
          return {};
        }
        yield* keepStatesAsked(key);
        const dir = yield* dirOf(key);
        const out: Record<string, string> = {};
        for (const file of yield* namesIn(dir)) {
          if (!file.endsWith(PNG)) {
            continue;
          }
          const bytes = yield* Effect.option(fs.readFile(path.join(dir, file)));
          if (bytes._tag === "Some") {
            out[file.slice(0, -PNG.length)] =
              `${PNG_DATA_URL}${Buffer.from(bytes.value).toString("base64")}`;
          }
        }
        return out;
      });

      const put = Effect.fn("Thumbnails.put")(function* (
        key: string,
        name: string,
        dataUrl: string
      ) {
        if (!(KEY_RE.test(key) && dataUrl.startsWith(PNG_DATA_URL))) {
          return yield* new BadRequest({ message: "not a PNG thumbnail" });
        }
        yield* keepStatesAsked(key);
        const dir = yield* dirOf(key);
        const written = `${name.replaceAll(UNSAFE_RE, "_")}${PNG}`;
        const bytes = Buffer.from(dataUrl.slice(PNG_DATA_URL.length), "base64");
        // A thumbnail that is not kept is only drawn again.
        yield* Effect.ignore(
          Effect.andThen(
            fs.makeDirectory(dir, { recursive: true }),
            fs.writeFile(path.join(dir, written), new Uint8Array(bytes))
          ),
          { log: true }
        );
      });

      return Thumbnails.of({ get, put });
    })
  );
}
