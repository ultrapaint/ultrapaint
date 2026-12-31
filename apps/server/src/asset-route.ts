/**
 * The images a canvas's pages show (ADR 0015): a design names a file inside the canvas
 * (`assets/hero.png`), and a canvas may keep its own `assets/`, whose files take the place of the
 * shared ones of the same name at the root of the designs directory (ADR 0011). The editor draws
 * the frames itself, so it asks here: `GET /api/asset?canvas=&src=`. The project's own images,
 * its icon among them, are at `GET /api/project-image?path=` (ADR 0005), and a file from the web a
 * picture draws, an image or a web font, at `GET /api/remote-file?url=` (ADR 0008, ADR 0008). The
 * faces a design system names, from a package installed in the project or a file of the
 * repository, are at `GET /api/font?source=` (ADR 0013). A picture sent with a chat's prompt is at
 * `GET /api/sent-picture?thread=&file=` (ADR 0019).
 */
import path from "node:path";
import { FONT_ROUTE } from "@ultrapaint/contracts/font-source";
import { PROJECT_IMAGE_ROUTE } from "@ultrapaint/contracts/project";
import { REMOTE_FILE_ROUTE } from "@ultrapaint/contracts/screenshots";
import { SENT_PICTURE_ROUTE } from "@ultrapaint/contracts/threads";
import { Effect, FileSystem } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { ServerConfig } from "./config.ts";
import { fromEditor, originRefused } from "./origins.ts";
import { OpenProject } from "./project.ts";
import { FontFaces } from "./services/font-faces.ts";
import { imageType, ProjectImages } from "./services/project-images.ts";
import { ProjectPaths } from "./services/project-paths.ts";
import { RemoteFiles } from "./services/remote-files.ts";
import { SentPictures } from "./services/threads/sent-pictures.ts";

export const ASSET_ROUTE = "/api/asset";

/**
 * What an image of the project or a canvas, or a file from the web, is answered with. Its file is
 * the repository's to write, or anyone's on the web, and an SVG
 * opened as a document of the server's origin would run its script there: as a document it runs
 * nothing (sandboxed, no script, no request), its type is the one given, and an `<img>` draws it
 * as before.
 */
export const FILE_HEADERS = {
  "cache-control": "no-cache",
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  "x-content-type-options": "nosniff",
} as const;

/**
 * Where the file `src` names for a canvas may be, in order: the canvas's own, then the shared one;
 * a path that leaves the designs directory is none.
 */
const assetCandidates = (
  designsDir: string,
  canvas: string,
  src: string
): string[] =>
  [
    ...(canvas ? [path.resolve(designsDir, canvas, src)] : []),
    path.resolve(designsDir, src),
  ].filter((file) => file.startsWith(`${designsDir}${path.sep}`));

const notFound = HttpServerResponse.text("not found", { status: 404 });

export const AssetRoute = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const project = yield* OpenProject;
    const fs = yield* FileSystem.FileSystem;
    yield* router.add(
      "GET",
      ASSET_ROUTE,
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const url = new URL(request.url, "http://localhost");
        const src = url.searchParams.get("src") ?? "";
        const canvas = url.searchParams.get("canvas") ?? "";
        const type = imageType(src);
        if (!(src && type)) {
          return notFound;
        }
        const found = yield* project
          .use(
            Effect.gen(function* () {
              // Absolute already: joined to the root again, it named a directory that is not there.
              const { designsDir } = yield* ProjectPaths;
              for (const file of assetCandidates(designsDir, canvas, src)) {
                const info = yield* Effect.option(fs.stat(file));
                if (info._tag === "Some" && info.value.type === "File") {
                  return file;
                }
              }
              return null;
            })
          )
          // No project open: there is no canvas to find an image in.
          .pipe(Effect.catchTag("NotConfigured", () => Effect.succeed(null)));
        if (!found) {
          return notFound;
        }
        return yield* HttpServerResponse.file(found, {
          contentType: type,
          headers: FILE_HEADERS,
        }).pipe(
          // Gone or unreadable between the look and the read: not found, as it now is.
          Effect.orElseSucceed(() => notFound)
        );
      })
    );
  })
);

/**
 * An image of the open project (ADR 0005), its icon or one offered for it: `GET
 * /api/project-image?path=`, by its path from the project's folder; none outside it, nor a file
 * that is not an image.
 */
export const ProjectImageRoute = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const images = (yield* OpenProject).service(ProjectImages);
    yield* router.add(
      "GET",
      PROJECT_IMAGE_ROUTE,
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const rel =
          new URL(request.url, "http://localhost").searchParams.get("path") ??
          "";
        const found = yield* images((i) => i.file(rel))
          // No project open: there is no image to find.
          .pipe(Effect.catchTag("NotConfigured", () => Effect.succeed(null)));
        const type = imageType(rel);
        if (!(found && type)) {
          return notFound;
        }
        return HttpServerResponse.uint8Array(found, {
          contentType: type,
          headers: FILE_HEADERS,
        });
      })
    );
  })
);

/**
 * A picture sent with a prompt of a chat (ADR 0019): `GET /api/sent-picture?thread=&file=`. It is
 * named by what it holds, so a browser that has it never asks again.
 */
export const SentPictureRoute = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const pictures = yield* SentPictures;
    yield* router.add(
      "GET",
      SENT_PICTURE_ROUTE,
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const asked = new URL(request.url, "http://localhost").searchParams;
        const found = yield* pictures.file(
          asked.get("thread") ?? "",
          asked.get("file") ?? ""
        );
        return found
          ? HttpServerResponse.uint8Array(found.bytes, {
              contentType: found.type,
              headers: {
                ...FILE_HEADERS,
                "cache-control": "private, max-age=31536000, immutable",
              },
            })
          : notFound;
      })
    );
  })
);

/**
 * A face the design system names, or the stylesheet that declares it (ADR 0013): `GET
 * /api/font?source=&file=`, `source` as the font gives it and `file` a file inside its package;
 * a stylesheet answered with its `@font-face` rules alone. None outside the project or the
 * package, nor a file that is no face nor stylesheet.
 */
export const FontRoute = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const faces = (yield* OpenProject).service(FontFaces);
    yield* router.add(
      "GET",
      FONT_ROUTE,
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const query = new URL(request.url, "http://localhost").searchParams;
        const found = yield* faces((f) =>
          f.served(query.get("source") ?? "", query.get("file"))
        )
          // No project open: there is no face to find.
          .pipe(Effect.catchTag("NotConfigured", () => Effect.succeed(null)));
        if (found === null) {
          return notFound;
        }
        return HttpServerResponse.uint8Array(found.bytes, {
          contentType: found.type,
          headers: FILE_HEADERS,
        });
      })
    );
  })
);

/**
 * A file from the web, for a picture the editor takes (ADR 0008, ADR 0008): an image, or a web
 * font's stylesheet or file, at `GET /api/remote-file?url=`. The editor's page in the desktop app
 * connects to its own servers only (ADR 0005). Answered to the editor alone, since it reaches out
 * of the machine; what is none of those, or not to be had, is not found.
 */
export const RemoteFileRoute = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const files = yield* RemoteFiles;
    const { allowedOrigins } = yield* ServerConfig;
    yield* router.add(
      "GET",
      REMOTE_FILE_ROUTE,
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        if (!fromEditor(request.headers, allowedOrigins)) {
          return originRefused();
        }
        const url =
          new URL(request.url, "http://localhost").searchParams.get("url") ??
          "";
        return yield* files.get(url).pipe(
          Effect.map(({ bytes, type }) =>
            HttpServerResponse.uint8Array(bytes, {
              contentType: type,
              headers: FILE_HEADERS,
            })
          ),
          // Why it is not given is the picture's to say, by its URL: the editor knows it.
          Effect.catchTag("RemoteFileRefused", () => Effect.succeed(notFound))
        );
      })
    );
  })
);
