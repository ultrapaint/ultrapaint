import {
  PROJECTS_DIR,
  type Reference,
  YOUR_LAYER_FILE,
  YourLayerFile,
} from "@ultrapaint/contracts/sources";
import { Effect, type FileSystem, type Path, Random, Schema } from "effect";
import { makeWriteAtomic } from "../atomic-write.ts";
import { configText } from "./project-config.ts";

const LayerJson = Schema.fromJsonString(YourLayerFile);
const decodeLayer = Schema.decodeUnknownEffect(LayerJson);
const encodeLayer = Schema.encodeEffect(YourLayerFile);

/** Letters a project's id is made of. */
const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const ID_LENGTH = 12;

/** A new project id (ADR 0028): `p_` and twelve letters and digits, unguessable enough to never meet another. */
export const newProjectId = Effect.gen(function* () {
  let id = "p_";
  for (let index = 0; index < ID_LENGTH; index += 1) {
    id +=
      ID_ALPHABET[
        yield* Random.nextIntBetween(0, ID_ALPHABET.length, { halfOpen: true })
      ];
  }
  return id;
});

/**
 * Whether giving chats `folder` would open the person's whole home, or more: home itself, a
 * folder around it, or the file system's root (ADR 0028). Such a folder is never a reference.
 */
export const opensHome = (path: Path.Path, home: string, folder: string) => {
  const resolved = path.resolve(folder);
  const ownHome = path.resolve(home);
  return (
    resolved === ownHome ||
    ownHome.startsWith(`${resolved}${path.sep}`) ||
    resolved === path.parse(resolved).root
  );
};

/**
 * The references chats are given, each at its resolved path: every one that is on, and none that
 * is relative or opens the home. The briefing names them and the sandbox opens them, from this one
 * list, so a chat is never told a folder it cannot read.
 */
export const readableReferences = (
  path: Path.Path,
  home: string,
  references: readonly Reference[]
): readonly Reference[] =>
  references
    .filter(
      (reference) =>
        reference.enabled &&
        path.isAbsolute(reference.path) &&
        !opensHome(path, home, reference.path)
    )
    .map((reference) => ({ ...reference, path: path.resolve(reference.path) }));

/** An id as it may name a folder: anything else is no id this server wrote, and keeps no layer. */
const FOLDER_SAFE = /^[A-Za-z0-9_-]+$/;

/**
 * The person's layer over each project (ADR 0028): what is theirs alone for it, in their folder
 * under the project's id (`projects/<id>/you.json`), never in the settings file a team shares.
 * Today it holds their references.
 */
export const makeYourLayer = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  userDir: string
) => {
  const writeAtomic = makeWriteAtomic(fs, path);
  const fileOf = (id: string) =>
    path.join(userDir, PROJECTS_DIR, id, YOUR_LAYER_FILE);

  /** The person's references for the project; none when they have kept none. Fails on a file it cannot read. */
  const references = (id: string | undefined) =>
    Effect.gen(function* () {
      if (id === undefined || !FOLDER_SAFE.test(id)) {
        return [] as readonly Reference[];
      }
      const file = fileOf(id);
      if (!(yield* fs.exists(file))) {
        return [] as readonly Reference[];
      }
      const layer = yield* decodeLayer(yield* fs.readFileString(file));
      return layer.references ?? [];
    });

  /** Keeps the person's references for the project; a layer never written stays unwritten while there are none. */
  const keep = (id: string, kept: readonly Reference[]) =>
    Effect.gen(function* () {
      if (!FOLDER_SAFE.test(id)) {
        return;
      }
      const file = fileOf(id);
      if (kept.length === 0 && !(yield* fs.exists(file))) {
        return;
      }
      const encoded = yield* encodeLayer({ references: kept });
      // Only the person reads their layer: it may say where their folders are.
      yield* writeAtomic(file, configText(encoded), { mode: 0o600 });
    });

  return { keep, references };
};
