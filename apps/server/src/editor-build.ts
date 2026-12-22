/**
 * The built editor, served when `--web-dist` is given; in development Vite serves it. Its
 * `assets/` are named by their contents, so a browser keeps each for good and never asks for it
 * again: a second start, over SSH above all, loads the editor from its cache. The pages
 * (`index.html`, `welcome.html`) name the assets of their build, so they are asked for each time,
 * and a new build is taken at once.
 *
 * A browser on another machine is sent them compressed, a third of their size. One on this machine
 * is not: there it takes longer to compress them than to send them.
 */
import { Effect, Layer, Option } from "effect";
import {
  HttpMiddleware,
  HttpPlatform,
  HttpRouter,
  HttpServerRequest,
  HttpStaticServer,
} from "effect/http";
import { isLoopback } from "./config.ts";

/** What a file named by its contents may be kept for: a year, never asked for again. */
const FOREVER = "public, max-age=31536000, immutable";

/** What an IPv6 socket writes before an IPv4 address. */
const MAPPED_RE = /^::ffff:/;

const compress = HttpMiddleware.compression();

const CompressedAfar = HttpRouter.middleware(
  Effect.gen(function* () {
    const platform = yield* HttpPlatform.HttpPlatform;
    return Effect.fnUntraced(function* (handler) {
      const { remoteAddress } = yield* HttpServerRequest.HttpServerRequest;
      const afar = Option.exists(
        remoteAddress,
        (from) => !isLoopback(from.replace(MAPPED_RE, ""))
      );
      return yield* afar
        ? compress(handler).pipe(
            Effect.provideService(HttpPlatform.HttpPlatform, platform)
          )
        : handler;
    });
  })
);

export const editorBuild = (webDist: string) =>
  Layer.mergeAll(
    HttpStaticServer.layer({
      cacheControl: FOREVER,
      prefix: "/assets",
      root: `${webDist}/assets`,
    }),
    HttpStaticServer.layer({
      cacheControl: "no-cache",
      root: webDist,
      spa: true,
    })
  ).pipe(Layer.provide(CompressedAfar.layer));
