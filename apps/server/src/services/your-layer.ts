import type { Settings } from "@ultrapaint/contracts/settings";
import {
  type FolderReference,
  isShared,
  isYours,
  keptEntry,
  PROJECTS_DIR,
  type Reference,
  withoutFolder,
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
): readonly FolderReference[] =>
  references
    .filter(
      (reference): reference is FolderReference =>
        reference.storage === "folder" &&
        reference.enabled &&
        path.isAbsolute(reference.path) &&
        !opensHome(path, home, reference.path)
    )
    .map((reference) => ({ ...reference, path: path.resolve(reference.path) }));

/** An id as it may name a folder: anything else is no id this server wrote, and keeps no layer. */
const FOLDER_SAFE = /^[A-Za-z0-9_-]+$/;

/**
 * The settings with the person's layer over them (ADR 0028): the shared references on unless they
 * turned one off, their own references after them, their own code sources after the shared ones,
 * and each shared code source at their clone of it, or at none when they have none.
 */
export const overSettings = (
  settings: Settings,
  layer: YourLayerFile
): Settings => ({
  ...settings,
  code: [
    ...settings.code.map(withoutFolder).map((source) => {
      const clone =
        source.remote === undefined ? undefined : layer.clones?.[source.remote];
      return clone === undefined ? source : { ...source, folder: clone };
    }),
    ...(layer.code ?? []),
  ],
  references: [
    ...settings.references.filter(isShared).map((reference) => ({
      ...reference,
      enabled: !layer.off?.includes(reference.name),
    })),
    ...(layer.references ?? []),
  ],
});

/** A reference as it is kept: its secrets where they are, with nothing the editor was told. */
const withoutTold = (reference: Reference): Reference => {
  switch (reference.storage) {
    case "folder":
      return reference;
    case "git": {
      const { copy: _copy, ...kept } = reference;
      return kept;
    }
    case "s3": {
      const { copy: _copy, secrets, ...kept } = reference;
      return { ...kept, ...(secrets && { secrets: secrets.map(keptEntry) }) };
    }
    case "mcp":
      return reference.secrets === undefined
        ? reference
        : { ...reference, secrets: reference.secrets.map(keptEntry) };
    default:
      return reference satisfies never;
  }
};

/** The person's layer in the settings: what `overSettings` put there, to keep. */
export const layerOf = (settings: Settings): YourLayerFile => {
  const clones = Object.fromEntries(
    settings.code.flatMap((source) =>
      source.remote !== undefined && source.folder !== undefined
        ? [[source.remote, source.folder] as const]
        : []
    )
  );
  const code = settings.code.filter(isYours);
  const off = settings.references.flatMap((reference) =>
    isShared(reference) && !reference.enabled ? [reference.name] : []
  );
  const references = settings.references
    .filter((reference) => !isShared(reference))
    .map(withoutTold);
  return {
    ...(Object.keys(clones).length > 0 && { clones }),
    ...(code.length > 0 && { code }),
    ...(off.length > 0 && { off }),
    ...(references.length > 0 && { references }),
  };
};

/**
 * The person's layer over each project (ADR 0028): what is theirs alone for it, in their folder
 * under the project's id (`projects/<id>/you.json`), never in the settings file a team shares:
 * their references, their own code sources and where their clones are.
 */
export const makeYourLayer = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  userDir: string
) => {
  const writeAtomic = makeWriteAtomic(fs, path);
  const fileOf = (id: string) =>
    path.join(userDir, PROJECTS_DIR, id, YOUR_LAYER_FILE);

  /** The person's layer over the project; empty when they have kept nothing. Fails on a file it cannot read. */
  const read = (id: string | undefined) =>
    Effect.gen(function* () {
      if (id === undefined || !FOLDER_SAFE.test(id)) {
        return {} as YourLayerFile;
      }
      const file = fileOf(id);
      if (!(yield* fs.exists(file))) {
        return {} as YourLayerFile;
      }
      return yield* decodeLayer(yield* fs.readFileString(file));
    });

  /** Keeps the person's layer over the project; a layer never written stays unwritten while it is empty. */
  const keep = (id: string, kept: YourLayerFile) =>
    Effect.gen(function* () {
      if (!FOLDER_SAFE.test(id)) {
        return;
      }
      const file = fileOf(id);
      if (Object.keys(kept).length === 0 && !(yield* fs.exists(file))) {
        return;
      }
      const encoded = yield* encodeLayer(kept);
      // Only the person reads their layer: it says where their folders are.
      yield* writeAtomic(file, configText(encoded), { mode: 0o600 });
    });

  return { keep, read };
};
