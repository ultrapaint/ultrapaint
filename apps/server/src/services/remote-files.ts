/**
 * Files from the web, for the pictures the editor takes (ADR 0008, ADR 0008). The desktop app's
 * page connects to nothing but its own servers (ADR 0005), so a picture asks here for what the
 * canvas draws from the web: an image a design links (an icon set's file on a CDN, an avatar), and
 * a web font, its stylesheet and its files (a design system's Google Font). An `http` or `https`
 * URL, answered with an image, a font or a stylesheet of at most 20 MB in 10 seconds. What was
 * fetched is kept for the server's life, up to 1 MB each; what could not be is asked again the
 * next time.
 */
import { Cache, Context, Duration, Effect, Exit, Layer, Schema } from "effect";
import { MAX_IMAGE_BYTES } from "./documents.ts";

/** Why a file from the web is not given: what it was, or that it could not be had. */
export class RemoteFileRefused extends Schema.TaggedError<RemoteFileRefused>()(
  "RemoteFileRefused",
  { message: Schema.String }
) {}

/** A file from the web: its bytes, and its type as its server gave it. */
export interface RemoteFile {
  readonly bytes: Uint8Array;
  readonly type: string;
}

const FETCH_SECONDS = 10;
/** How many files are kept: more than any canvas links. */
const KEPT = 256;
/** The largest file kept, so that what is kept stays small: an icon, an avatar, a font; a photo is fetched again. */
const KEPT_BYTES = 1024 * 1024;

/** The body, or null once it is longer than `cap`: the rest is not read. */
const readCapped = async (
  body: ReadableStream<Uint8Array> | null,
  cap: number
): Promise<Uint8Array | null> => {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body ?? []) {
    size += chunk.byteLength;
    if (size > cap) {
      return null;
    }
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks));
};

/** The types a picture draws: an image, a font, and the stylesheet that declares one. */
const DRAWN_TYPE_RE =
  /^(image\/|font\/|text\/css\b|application\/(font-|x-font-|vnd\.ms-fontobject\b))/i;
/** A font's file, at a host that names no type for it (`application/octet-stream`). */
const FONT_PATH_RE = /\.(woff2?|ttf|otf)$/i;

/** Whether a picture draws a file of `type` at `at`. */
const drawn = (type: string, at: URL) =>
  DRAWN_TYPE_RE.test(type) ||
  (type.startsWith("application/octet-stream") &&
    FONT_PATH_RE.test(at.pathname));

/**
 * Who the server says it is when it asks: a browser. A font host answers what it gives a browser,
 * Google Fonts a stylesheet of small `woff2` files by range of characters, of which a picture takes
 * the ones its text uses, where it would give a program one whole font file (5.7 MB for Noto Sans
 * JP), too large to keep and slow to embed.
 */
const BROWSER_AGENT =
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** The file at `url`, or why it is not given: one fetch, its body read within the time. */
const fetchFile = Effect.fn("RemoteFiles.fetch")(function* (url: string) {
  const refused = (why: string) =>
    new RemoteFileRefused({ message: `${url} ${why}` });
  const at = URL.canParse(url) ? new URL(url) : undefined;
  if (!(at && (at.protocol === "http:" || at.protocol === "https:"))) {
    return yield* refused("is not an http or https URL");
  }
  return yield* Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      catch: () => refused("could not be fetched"),
      try: (signal) =>
        fetch(at, { headers: { "user-agent": BROWSER_AGENT }, signal }),
    });
    // The body not read is given back to the connection, whatever ends the read.
    yield* Effect.addFinalizer(() =>
      Effect.promise(() => response.body?.cancel() ?? Promise.resolve())
    );
    const type = response.headers.get("content-type") ?? "";
    if (!(response.ok && drawn(type, at))) {
      return yield* refused(`answered ${response.status} ${type}`);
    }
    const declared = Number(response.headers.get("content-length") ?? 0);
    const bytes =
      declared > MAX_IMAGE_BYTES
        ? null
        : yield* Effect.tryPromise({
            catch: () => refused("could not be read"),
            try: () => readCapped(response.body, MAX_IMAGE_BYTES),
          });
    if (bytes === null) {
      return yield* refused("is larger than 20 MB");
    }
    return { bytes, type } satisfies RemoteFile;
  }).pipe(
    Effect.scoped,
    Effect.timeoutOrElse({
      duration: Duration.seconds(FETCH_SECONDS),
      orElse: () =>
        Effect.fail(refused(`did not answer in ${FETCH_SECONDS} seconds`)),
    })
  );
});

export class RemoteFiles extends Context.Service<
  RemoteFiles,
  {
    /** The file at `url`, fetched once for the server's life. */
    readonly get: (url: string) => Effect.Effect<RemoteFile, RemoteFileRefused>;
  }
>()("ultrapaint/server/RemoteFiles") {
  static readonly layer = Layer.effect(
    RemoteFiles,
    Effect.gen(function* () {
      const kept = yield* Cache.makeWith(fetchFile, {
        capacity: KEPT,
        // A host that did not answer may the next time: only a file it gave is kept, a small one.
        timeToLive: (exit) =>
          Exit.isSuccess(exit) && exit.value.bytes.byteLength <= KEPT_BYTES
            ? Duration.infinity
            : Duration.zero,
      });
      const get = Effect.fn("RemoteFiles.get")(function* (url: string) {
        return yield* Cache.get(kept, url);
      });
      return RemoteFiles.of({ get });
    })
  );
}
