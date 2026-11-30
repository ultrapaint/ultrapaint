import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { MAX_IMAGE_BYTES } from "./services/documents.ts";
import { RemoteImages } from "./services/remote-images.ts";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>';

/** What the host answers at each path, and how many times each was asked. */
const ANSWERS: Record<string, (res: ServerResponse) => void> = {
  "/heart.svg": (res) => {
    res.writeHead(200, { "content-type": "image/svg+xml" });
    res.end(SVG);
  },
  "/huge.png": (res) => {
    // No length given: the body is read until it passes the cap.
    res.writeHead(200, { "content-type": "image/png" });
    const chunk = Buffer.alloc(1024 * 1024);
    for (let i = 0; i <= MAX_IMAGE_BYTES / chunk.length; i += 1) {
      res.write(chunk);
    }
    res.end();
  },
  "/page.html": (res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<p>not an image</p>");
  },
};

/** A host on the web, here: its address, and the paths it was asked for. */
const aHost = Effect.acquireRelease(
  Effect.callback<{ asked: string[]; url: string; close: () => void }>(
    (resume) => {
      const asked: string[] = [];
      const server = createServer((req, res) => {
        asked.push(req.url ?? "");
        const answer = ANSWERS[req.url ?? ""];
        if (answer) {
          answer(res);
        } else {
          res.writeHead(404).end();
        }
      });
      server.listen(0, "127.0.0.1", () => {
        const { port } = server.address() as AddressInfo;
        resume(
          Effect.succeed({
            asked,
            close: () => server.close(),
            url: `http://127.0.0.1:${port}`,
          })
        );
      });
    }
  ),
  ({ close }) => Effect.sync(close)
);

/** Why the image at `url` is not given, or "given". */
const refusalOf = (url: string) =>
  RemoteImages.use((images) => images.get(url)).pipe(
    Effect.map(() => "given"),
    Effect.catchTag("RemoteImageRefused", (e) => Effect.succeed(e.message))
  );

describe("RemoteImages", () => {
  // real clock: what is under test is a fetch from a server over a socket.
  it.live(
    "gives an image from the web, fetched once for the server's life",
    () =>
      Effect.gen(function* () {
        const host = yield* aHost;
        const images = yield* RemoteImages;
        const first = yield* images.get(`${host.url}/heart.svg`);
        const again = yield* images.get(`${host.url}/heart.svg`);
        assert.strictEqual(first.type, "image/svg+xml");
        assert.strictEqual(Buffer.from(first.bytes).toString(), SVG);
        assert.strictEqual(again, first);
        assert.deepStrictEqual(host.asked, ["/heart.svg"]);
      }).pipe(Effect.provide(RemoteImages.layer), Effect.scoped)
  );

  // real clock: what is under test is a fetch from a server over a socket.
  it.live(
    "refuses what is not an image, is larger than 20 MB, or is not http or https, and asks again for what it could not have",
    () =>
      Effect.gen(function* () {
        const host = yield* aHost;
        assert.include(
          yield* refusalOf(`${host.url}/page.html`),
          "answered 200 text/html"
        );
        assert.include(
          yield* refusalOf(`${host.url}/huge.png`),
          "is larger than 20 MB"
        );
        assert.include(
          yield* refusalOf("file:///etc/passwd"),
          "is not an http or https URL"
        );
        assert.include(yield* refusalOf("not a url"), "is not an http");
        yield* refusalOf(`${host.url}/gone.svg`);
        yield* refusalOf(`${host.url}/gone.svg`);
        assert.deepStrictEqual(
          host.asked.filter((p) => p === "/gone.svg"),
          ["/gone.svg", "/gone.svg"]
        );
      }).pipe(Effect.provide(RemoteImages.layer), Effect.scoped),
    30_000
  );
});
