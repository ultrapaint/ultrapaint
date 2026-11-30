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
  "/photo.png": (res) => {
    res.writeHead(200, { "content-type": "image/png" });
    res.end(Buffer.alloc(2 * 1024 * 1024));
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

  /** A test of the service against a host of its own, on the real clock. */
  const onAHost = (
    name: string,
    body: (
      host: Effect.Success<typeof aHost>
    ) => Effect.Effect<void, never, RemoteImages>,
    timeout?: number
  ) =>
    // real clock: what is under test is a fetch from a server over a socket.
    it.live(
      name,
      () =>
        Effect.flatMap(aHost, body).pipe(
          Effect.provide(RemoteImages.layer),
          Effect.scoped
        ),
      timeout
    );

  onAHost("refuses what is not an image", (host) =>
    Effect.gen(function* () {
      assert.include(
        yield* refusalOf(`${host.url}/page.html`),
        "answered 200 text/html"
      );
    })
  );

  onAHost(
    "refuses an image larger than 20 MB, read no further than the cap",
    (host) =>
      Effect.gen(function* () {
        assert.include(
          yield* refusalOf(`${host.url}/huge.png`),
          "is larger than 20 MB"
        );
      }),
    // 20 MB written over a socket: more than the second a test is given by default.
    30_000
  );

  onAHost("refuses a URL that is not http or https", () =>
    Effect.gen(function* () {
      assert.include(
        yield* refusalOf("file:///etc/passwd"),
        "is not an http or https URL"
      );
      assert.include(yield* refusalOf("not a url"), "is not an http");
    })
  );

  onAHost("keeps no image larger than 1 MB: a photo is fetched again", (host) =>
    Effect.gen(function* () {
      const images = yield* RemoteImages;
      yield* images.get(`${host.url}/photo.png`);
      yield* images.get(`${host.url}/photo.png`);
      assert.deepStrictEqual(host.asked, ["/photo.png", "/photo.png"]);
    }).pipe(Effect.orDie)
  );

  onAHost("asks again for an image it could not have", (host) =>
    Effect.gen(function* () {
      yield* refusalOf(`${host.url}/gone.svg`);
      yield* refusalOf(`${host.url}/gone.svg`);
      assert.deepStrictEqual(host.asked, ["/gone.svg", "/gone.svg"]);
    })
  );
});
