/**
 * Images from the web, for the pictures the editor takes (ADR 0166). The desktop app's page
 * connects to nothing but its own servers (ADR 0100), so a picture asks here for an image a design
 * links (an icon set's file on a CDN, an avatar), as the canvas draws it: an `http` or `https`
 * URL, answered with an image of at most 20 MB in 10 seconds. What was fetched is kept for the
 * server's life, up to 1 MB each; what could not be is asked again the next time.
 */
import { Cache, Context, Duration, Effect, Exit, Layer, Schema } from "effect";
import { MAX_IMAGE_BYTES } from "./documents.ts";

/** Why an image from the web is not given: what it was, or that it could not be had. */
export class RemoteImageRefused extends Schema.TaggedError<RemoteImageRefused>()(
  "RemoteImageRefused",
  { message: Schema.String }
) {}

/** An image from the web: its bytes, and its type as its server gave it. */
export interface RemoteImage {
  readonly bytes: Uint8Array;
  readonly type: string;
}

const FETCH_SECONDS = 10;
/** How many images are kept: more than any canvas links. */
const KEPT = 256;
/** The largest image kept, so that what is kept stays small: an icon, an avatar; a photo is fetched again. */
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

/** The image at `url`, or why it is not given: one fetch, its body read within the time. */
const fetchImage = Effect.fn("RemoteImages.fetch")(function* (url: string) {
  const refused = (why: string) =>
    new RemoteImageRefused({ message: `${url} ${why}` });
  const at = URL.canParse(url) ? new URL(url) : undefined;
  if (!(at && (at.protocol === "http:" || at.protocol === "https:"))) {
    return yield* refused("is not an http or https URL");
  }
  return yield* Effect.gen(function* () {
    const response = yield* Effect.tryPromise({
      catch: () => refused("could not be fetched"),
      try: (signal) => fetch(at, { signal }),
    });
    // The body not read is given back to the connection, whatever ends the read.
    yield* Effect.addFinalizer(() =>
      Effect.promise(() => response.body?.cancel() ?? Promise.resolve())
    );
    const type = response.headers.get("content-type") ?? "";
    if (!(response.ok && type.startsWith("image/"))) {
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
    return { bytes, type } satisfies RemoteImage;
  }).pipe(
    Effect.scoped,
    Effect.timeoutOrElse({
      duration: Duration.seconds(FETCH_SECONDS),
      orElse: () =>
        Effect.fail(refused(`did not answer in ${FETCH_SECONDS} seconds`)),
    })
  );
});

export class RemoteImages extends Context.Service<
  RemoteImages,
  {
    /** The image at `url`, fetched once for the server's life. */
    readonly get: (
      url: string
    ) => Effect.Effect<RemoteImage, RemoteImageRefused>;
  }
>()("ultrapaint/server/RemoteImages") {
  static readonly layer = Layer.effect(
    RemoteImages,
    Effect.gen(function* () {
      const kept = yield* Cache.makeWith(fetchImage, {
        capacity: KEPT,
        // A host that did not answer may the next time: only an image is kept, a small one.
        timeToLive: (exit) =>
          Exit.isSuccess(exit) && exit.value.bytes.byteLength <= KEPT_BYTES
            ? Duration.infinity
            : Duration.zero,
      });
      const get = Effect.fn("RemoteImages.get")(function* (url: string) {
        return yield* Cache.get(kept, url);
      });
      return RemoteImages.of({ get });
    })
  );
}
