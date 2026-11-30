/**
 * Images from the web, for the pictures the editor takes (ADR 0166). The desktop app's page
 * connects to nothing but its own servers (ADR 0100), so a picture asks here for an image a design
 * links (an icon set's file on a CDN, an avatar), as the canvas draws it: an `http` or `https`
 * URL, answered with an image of at most 20 MB in 10 seconds. What was fetched is kept for the
 * server's life; what could not be is asked again the next time.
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
/** How many images are kept: more than any canvas links, far fewer than would fill the memory. */
const KEPT = 256;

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

/** What a fetch gave: the image, or why it is not one to give. */
type Fetched = RemoteImage | { readonly problem: string };

const fetchImage = Effect.fnUntraced(function* (url: string) {
  const refused = (why: string) =>
    new RemoteImageRefused({ message: `${url} ${why}` });
  const at = URL.canParse(url) ? new URL(url) : undefined;
  if (!(at && (at.protocol === "http:" || at.protocol === "https:"))) {
    return yield* refused("is not an http or https URL");
  }
  const answer = yield* Effect.tryPromise({
    catch: () => refused("could not be fetched"),
    try: async (signal): Promise<Fetched> => {
      const response = await fetch(at, { signal });
      const type = response.headers.get("content-type") ?? "";
      const declared = Number(response.headers.get("content-length") ?? 0);
      if (!(response.ok && type.startsWith("image/"))) {
        await response.body?.cancel();
        return { problem: `answered ${response.status} ${type}` };
      }
      const bytes =
        declared > MAX_IMAGE_BYTES
          ? null
          : await readCapped(response.body, MAX_IMAGE_BYTES);
      if (bytes === null) {
        await response.body?.cancel();
        return { problem: "is larger than 20 MB" };
      }
      return { bytes, type };
    },
  }).pipe(
    Effect.timeoutOrElse({
      duration: Duration.seconds(FETCH_SECONDS),
      orElse: () =>
        Effect.fail(refused(`did not answer in ${FETCH_SECONDS} seconds`)),
    })
  );
  if ("problem" in answer) {
    return yield* refused(answer.problem);
  }
  return answer;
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
        // A host that did not answer may the next time: only an image is kept.
        timeToLive: (exit) =>
          Exit.isSuccess(exit) ? Duration.infinity : Duration.zero,
      });
      return RemoteImages.of({
        get: (url) => Cache.get(kept, url),
      });
    })
  );
}
