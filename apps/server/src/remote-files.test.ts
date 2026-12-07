import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { MAX_IMAGE_BYTES } from "./services/documents.ts";
import { RemoteFiles } from "./services/remote-files.ts";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>';
const BROWSER_RE = /^Mozilla\/5\.0 .*Chrome\//;
const FACE_CSS =
  "@font-face{font-family:Face;src:url(/face.woff2) format('woff2')}";

/** What the host answers at each path, and how many times each was asked. */
const ANSWERS: Record<string, (res: ServerResponse) => void> = {
  "/blob.bin": (res) => {
    res.writeHead(200, { "content-type": "application/octet-stream" });
    res.end("bytes");
  },
  "/face.css": (res) => {
    res.writeHead(200, { "content-type": "text/css; charset=utf-8" });
    res.end(FACE_CSS);
  },
  "/face.ttf": (res) => {
    // A host that does not name a font's type, as some CDNs answer.
    res.writeHead(200, { "content-type": "application/octet-stream" });
    res.end("ttf");
  },
  "/face.woff2": (res) => {
    res.writeHead(200, { "content-type": "font/woff2" });
    res.end("woff2");
  },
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

/** A host on the web, here: its address, the paths it was asked for, and who asked. */
const aHost = Effect.acquireRelease(
  Effect.callback<{
    agents: string[];
    asked: string[];
    url: string;
    close: () => void;
  }>((resume) => {
    const agents: string[] = [];
    const asked: string[] = [];
    const server = createServer((req, res) => {
      asked.push(req.url ?? "");
      agents.push(req.headers["user-agent"] ?? "");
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
          agents,
          asked,
          close: () => server.close(),
          url: `http://127.0.0.1:${port}`,
        })
      );
    });
  }),
  ({ close }) => Effect.sync(close)
);

/** Why the file at `url` is not given, or "given". */
const refusalOf = (url: string) =>
  RemoteFiles.use((files) => files.get(url)).pipe(
    Effect.map(() => "given"),
    Effect.catchTag("RemoteFileRefused", (e) => Effect.succeed(e.message))
  );

describe("RemoteFiles", () => {
  // real clock: what is under test is a fetch from a server over a socket.
  it.live(
    "gives an image from the web, fetched once for the server's life",
    () =>
      Effect.gen(function* () {
        const host = yield* aHost;
        const files = yield* RemoteFiles;
        const first = yield* files.get(`${host.url}/heart.svg`);
        const again = yield* files.get(`${host.url}/heart.svg`);
        assert.strictEqual(first.type, "image/svg+xml");
        assert.strictEqual(Buffer.from(first.bytes).toString(), SVG);
        assert.strictEqual(again, first);
        assert.deepStrictEqual(host.asked, ["/heart.svg"]);
      }).pipe(Effect.provide(RemoteFiles.layer), Effect.scoped)
  );

  /** A test of the service against a host of its own, on the real clock. */
  const onAHost = (
    name: string,
    body: (
      host: Effect.Success<typeof aHost>
    ) => Effect.Effect<void, never, RemoteFiles>,
    timeout?: number
  ) =>
    // real clock: what is under test is a fetch from a server over a socket.
    it.live(
      name,
      () =>
        Effect.flatMap(aHost, body).pipe(
          Effect.provide(RemoteFiles.layer),
          Effect.scoped
        ),
      timeout
    );

  onAHost(
    "gives a web font's stylesheet and its files, a picture's text drawn in its face (ADR 0008)",
    (host) =>
      Effect.gen(function* () {
        const files = yield* RemoteFiles;
        const css = yield* files.get(`${host.url}/face.css`);
        assert.strictEqual(Buffer.from(css.bytes).toString(), FACE_CSS);
        assert.strictEqual(css.type, "text/css; charset=utf-8");
        const woff2 = yield* files.get(`${host.url}/face.woff2`);
        assert.strictEqual(woff2.type, "font/woff2");
        const ttf = yield* files.get(`${host.url}/face.ttf`);
        assert.strictEqual(ttf.type, "application/octet-stream");
      }).pipe(Effect.orDie)
  );

  onAHost(
    "asks as a browser does, so that a font host gives what the canvas draws",
    (host) =>
      Effect.gen(function* () {
        yield* refusalOf(`${host.url}/face.css`);
        assert.match(host.agents[0] ?? "", BROWSER_RE);
      })
  );

  onAHost("refuses what is not an image, a font or a stylesheet", (host) =>
    Effect.gen(function* () {
      assert.include(
        yield* refusalOf(`${host.url}/page.html`),
        "answered 200 text/html"
      );
      // Bytes of no named type are a font only at a font's path.
      assert.include(
        yield* refusalOf(`${host.url}/blob.bin`),
        "answered 200 application/octet-stream"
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
      const files = yield* RemoteFiles;
      yield* files.get(`${host.url}/photo.png`);
      yield* files.get(`${host.url}/photo.png`);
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
