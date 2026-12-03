/**
 * What the lab's own files say was read of each item (ADR 0199): a study's notes, and what a
 * capture wrote beside the pictures it took. Each says, per item, its aspects (`color`, `motion`)
 * with the fields the study's notes held (`color.mutedText`), and its tags (`screenKind:settings`,
 * a source's own `Notes`). The catalog keeps them (`backfill` in `catalog.ts`).
 */
import path from "node:path";
import { Effect, FileSystem, Option, Predicate, Schema } from "effect";

/** An aspect a study or a capture read of one item. */
export interface ItemAspect {
  readonly aspect: string;
  readonly item: string;
}

/** A tag a study's note or a capture gave an item. */
export interface Tag {
  readonly item: string;
  readonly study: string;
  /** `<name>:<value>`, or a source's own tag as it wrote it. */
  readonly tag: string;
}

/** What one study or capture read: per item its aspects and tags, and the fields its notes held. */
export interface Reading {
  readonly aspects: readonly ItemAspect[];
  readonly fields: readonly string[];
  readonly tags: readonly Tag[];
}

/** A note's keys that say how it was made or name it, not what was read. */
const BOOKKEEPING = new Set([
  "app",
  "at",
  "capture",
  "captureFaults",
  "corpus",
  "craftWhy",
  "effort",
  "file",
  "genre",
  "how",
  "id",
  "key",
  "kind",
  "meta",
  "model",
  "moodHow",
  "observations",
  "path",
  "pictures",
  "questions",
  "screenshotsChecked",
  // A model's slip: the type's count of sizes, written outside it.
  "sizes",
  "source",
  "tags",
  "title",
  "topic",
  "useful",
]);
/** A note's keys that say what an item is, kept as its tags (`screenKind:settings`), not aspects. */
const TAG_KEYS = [
  "character",
  "domain",
  "expression",
  "pageKind",
  "platformLook",
  "productClass",
  "screenKind",
] as const;
/** The same aspect under the name an older study gave it. */
const ASPECT_ALIASES: Readonly<Record<string, string>> = {
  content: "words",
  product: "brief",
  screenJob: "brief",
  typography: "type",
};
/** A field that only places the aspect on the picture. */
const PLACEMENT = "box";
const MAX_TAG = 48;
const SPACES = /\s+/g;

/** What a study read, without its wrapper: the phone study's `answer`, beside its `meta`. */
const bodyOf = (note: unknown): Readonly<Record<string, unknown>> => {
  if (!Predicate.isObject(note)) {
    return {};
  }
  const answer = "answer" in note ? note.answer : undefined;
  return "meta" in note && Predicate.isObject(answer)
    ? (answer as Readonly<Record<string, unknown>>)
    : (note as Readonly<Record<string, unknown>>);
};

/**
 * What a note says its study read of the item: each aspect (`color`), and each field of it
 * (`color.mutedText`), under one name whatever the study called it.
 */
export const aspectsOf = (note: unknown): readonly string[] => {
  const fields = new Set<string>();
  for (const [key, value] of Object.entries(bodyOf(note))) {
    if (
      BOOKKEEPING.has(key) ||
      (TAG_KEYS as readonly string[]).includes(key) ||
      value === null ||
      value === undefined
    ) {
      continue;
    }
    const aspect = ASPECT_ALIASES[key] ?? key;
    fields.add(aspect);
    if (Predicate.isObject(value) && !Array.isArray(value)) {
      for (const field of Object.keys(value)) {
        if (field !== PLACEMENT) {
          fields.add(`${aspect}.${field}`);
        }
      }
    }
  }
  return [...fields].sort();
};

const tagValue = (name: string, value: unknown) => {
  if (!Predicate.isString(value)) {
    return;
  }
  const slug = value.trim().toLowerCase().replace(SPACES, "-");
  return slug === "" || slug.length > MAX_TAG ? undefined : `${name}:${slug}`;
};

/** A source's own tags, as it wrote them: the strings among them, none empty or too long. */
const ownTags = (tags: unknown): readonly string[] =>
  (Array.isArray(tags) ? tags : [])
    .filter(Predicate.isString)
    .map((t) => t.trim())
    .filter((t) => t !== "" && t.length <= MAX_TAG);

/**
 * What a note says the item is: the source's own tags as the study kept them
 * (`category:clean`), and the kinds it was sorted into (`screenKind:settings`, `theme:dark`,
 * `platform:ios`).
 */
export const tagsOf = (note: unknown): readonly string[] => {
  const body = bodyOf(note);
  const tags = new Set(
    ownTags(Predicate.isObject(note) && "tags" in note ? note.tags : [])
  );
  const { color } = body;
  const meta =
    Predicate.isObject(note) && "meta" in note ? note.meta : undefined;
  const kinds = [
    ...TAG_KEYS.map((key) => tagValue(key, body[key])),
    tagValue(
      "theme",
      Predicate.isObject(color) && "theme" in color ? color.theme : undefined
    ),
    tagValue(
      "platform",
      Predicate.isObject(meta) && "platform" in meta ? meta.platform : undefined
    ),
  ];
  for (const tag of kinds) {
    if (tag !== undefined) {
      tags.add(tag);
    }
  }
  return [...tags].sort();
};

/** The studies a capture's own files count as, in the catalog's uses. */
export const CAPTURE_STUDY = {
  app: "captures/apps",
  motion: "captures/motion",
} as const;
/** The fields a capture's reads hold, per study. */
const CAPTURE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  [CAPTURE_STUDY.app]: ["description", "flow", "type", "type.fonts"],
  [CAPTURE_STUDY.motion]: [
    "motion",
    "motion.animations",
    "motion.hover",
    "motion.libraries",
  ],
};

const Motion = Schema.Struct({
  animations: Schema.Array(Schema.Unknown),
  page: Schema.Struct({
    gsap: Schema.optional(Schema.Unknown),
    hover: Schema.optional(Schema.Array(Schema.Unknown)),
    libraries: Schema.optional(Schema.Record(Schema.String, Schema.Boolean)),
  }),
});
const LIBRARY_TAGS: Readonly<Record<string, string>> = {
  framerMotion: "motionLibrary:framer-motion",
  lenis: "motionLibrary:lenis",
  locomotive: "motionLibrary:locomotive",
  reducedMotionQuery: "reducedMotion:respected",
};

/**
 * What a site capture's `motion.json` says of the site: that its motion was read, and whether it
 * moves (`motion:animated`, `motion:still`), with what (`motionLibrary:gsap`), and whether it asks
 * for reduced motion (`reducedMotion:respected`).
 */
export const motionTags = (capture: typeof Motion.Type): readonly string[] => {
  const tags = [
    capture.animations.length > 0 ? "motion:animated" : "motion:still",
  ];
  if (capture.page.gsap !== undefined && capture.page.gsap !== null) {
    tags.push("motionLibrary:gsap");
  }
  for (const [library, used] of Object.entries(capture.page.libraries ?? {})) {
    const tag = LIBRARY_TAGS[library];
    if (used && tag !== undefined) {
      tags.push(tag);
    }
  }
  return tags.sort();
};

const AppCatalog = Schema.Struct({
  label: Schema.optional(Schema.String),
  screens: Schema.Array(
    Schema.Struct({
      branch: Schema.optional(Schema.Unknown),
      image: Schema.String,
      notes: Schema.optional(Schema.String),
      transitions: Schema.optional(Schema.Unknown),
    })
  ),
  tags: Schema.optional(Schema.Array(Schema.String)),
});

/**
 * What an app capture's `catalog.json` says of each of its screens: a description of it (`notes`,
 * read as `description`), where it leads (`transitions`, `branch`: `flow`), the app's fonts when
 * a `tokens.json` was written beside it (`type`), and the app's own tags and kind
 * (`category:notes`).
 */
export const appScreens = (
  source: string,
  capture: typeof AppCatalog.Type,
  hasTokens: boolean
): { readonly aspects: ItemAspect[]; readonly tags: Tag[] } => {
  const study = CAPTURE_STUDY.app;
  const appTags = [
    ...ownTags(capture.tags),
    ...[tagValue("category", capture.label)].filter(Predicate.isNotUndefined),
  ];
  const aspects: ItemAspect[] = [];
  const tags: Tag[] = [];
  for (const screen of capture.screens) {
    const item = `${source}__${path.basename(screen.image, path.extname(screen.image))}`;
    const read = [
      screen.notes === undefined ? undefined : "description",
      screen.transitions === undefined && screen.branch === undefined
        ? undefined
        : "flow",
      hasTokens ? "type" : undefined,
    ].filter(Predicate.isNotUndefined);
    aspects.push(...read.map((aspect) => ({ aspect, item })));
    tags.push(...appTags.map((tag) => ({ item, study, tag })));
  }
  return { aspects, tags };
};

const parseJson = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Unknown)
);
const decodeMotion = Schema.decodeUnknownEffect(Schema.fromJsonString(Motion));
const decodeAppCatalog = Schema.decodeUnknownEffect(
  Schema.fromJsonString(AppCatalog)
);

/** A note: when it was written, and what it holds unless it was cut short. */
const readNote = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  const stat = yield* fs.stat(file);
  // A note cut short (a run stopped while writing it) still counts as read; it says nothing more.
  const note = yield* fs
    .readFileString(file)
    .pipe(Effect.flatMap(parseJson), Effect.option);
  return { at: Option.getOrUndefined(stat.mtime)?.toISOString(), note };
});

/** A read of an item: by which study, and when. */
export interface Read {
  readonly at?: string | undefined;
  readonly item: string;
  readonly study: string;
}

/**
 * What one study's notes say: a read of each item named by a note, the aspects read of it and the
 * tags given it, and every field its notes held. A note named for no item in `known` is counted.
 */
export const readStudy = Effect.fnUntraced(function* (
  folder: string,
  study: string,
  known: ReadonlySet<string>
) {
  const fs = yield* FileSystem.FileSystem;
  const reads: Read[] = [];
  const aspects: ItemAspect[] = [];
  const tags: Tag[] = [];
  const fields = new Set<string>();
  let unknown = 0;
  let unreadable = 0;
  for (const file of yield* fs.readDirectory(folder)) {
    if (!file.endsWith(".json")) {
      continue;
    }
    const item = file.slice(0, -".json".length);
    if (!known.has(item)) {
      unknown += 1;
      continue;
    }
    const note = yield* readNote(path.join(folder, file));
    reads.push({ at: note.at, item, study });
    if (Option.isNone(note.note)) {
      unreadable += 1;
      continue;
    }
    for (const field of aspectsOf(note.note.value)) {
      fields.add(field);
      if (!field.includes(".")) {
        aspects.push({ aspect: field, item });
      }
    }
    for (const tag of tagsOf(note.note.value)) {
      tags.push({ item, study, tag });
    }
  }
  return {
    reading: { aspects, fields: [...fields].sort(), tags } satisfies Reading,
    reads,
    unknown,
    unreadable,
  };
});

/** What a capture read, as one of its files says: undefined when the file is unreadable. */
interface CaptureFile {
  readonly at: string | undefined;
  readonly read:
    | { readonly aspects: readonly ItemAspect[]; readonly tags: readonly Tag[] }
    | undefined;
  readonly study: string;
}

/** The captures' files in one item's or app's folder: its `motion.json`, its `catalog.json`. */
const capturesIn = Effect.fnUntraced(function* (
  dir: string,
  source: string,
  folder: string
) {
  const fs = yield* FileSystem.FileSystem;
  const writtenAt = (file: string) =>
    fs
      .stat(file)
      .pipe(
        Effect.map((stat) => Option.getOrUndefined(stat.mtime)?.toISOString())
      );
  const files: CaptureFile[] = [];
  const motion = path.join(dir, "motion.json");
  if (yield* fs.exists(motion)) {
    const item = `${source}__${folder}`;
    const read = yield* fs
      .readFileString(motion)
      .pipe(Effect.flatMap(decodeMotion), Effect.option);
    files.push({
      at: yield* writtenAt(motion),
      read: Option.getOrUndefined(
        Option.map(read, (capture) => ({
          aspects: [{ aspect: "motion", item }],
          tags: motionTags(capture).map((tag) => ({
            item,
            study: CAPTURE_STUDY.motion,
            tag,
          })),
        }))
      ),
      study: CAPTURE_STUDY.motion,
    });
  }
  const app = path.join(dir, "catalog.json");
  if (yield* fs.exists(app)) {
    const hasTokens = yield* fs.exists(path.join(dir, "tokens.json"));
    const read = yield* fs
      .readFileString(app)
      .pipe(Effect.flatMap(decodeAppCatalog), Effect.option);
    files.push({
      at: yield* writtenAt(app),
      read: Option.getOrUndefined(
        Option.map(read, (capture) => appScreens(source, capture, hasTokens))
      ),
      study: CAPTURE_STUDY.app,
    });
  }
  return files;
});

/**
 * What the captures wrote beside their pictures, in `screens/<source>/<folder>/`: a site's
 * `motion.json`, an app's `catalog.json` (with its `tokens.json`). Each capture counts as a study
 * of its own (`CAPTURE_STUDY`); a file that is unreadable, or names no item in `known`, is counted.
 */
export const readCaptures = Effect.fnUntraced(function* (
  screens: string,
  known: ReadonlySet<string>
) {
  const fs = yield* FileSystem.FileSystem;
  const found = new Map<
    string,
    { aspects: ItemAspect[]; reads: Read[]; tags: Tag[] }
  >(
    Object.values(CAPTURE_STUDY).map((study) => [
      study,
      { aspects: [], reads: [], tags: [] },
    ])
  );
  let unreadable = 0;
  let unknown = 0;
  /** One capture file's reads, of the items the catalog holds. */
  const add = (
    study: string,
    at: string | undefined,
    read: {
      readonly aspects: readonly ItemAspect[];
      readonly tags: readonly Tag[];
    }
  ) => {
    const into = found.get(study);
    for (const item of new Set(read.aspects.map((a) => a.item))) {
      if (known.has(item)) {
        into?.reads.push({ at, item, study });
      } else {
        unknown += 1;
      }
    }
    into?.aspects.push(...read.aspects.filter((a) => known.has(a.item)));
    into?.tags.push(...read.tags.filter((t) => known.has(t.item)));
  };
  if (!(yield* fs.exists(screens))) {
    return { captures: [], unknown, unreadable };
  }
  for (const source of (yield* fs.readDirectory(screens)).sort()) {
    const sourceDir = path.join(screens, source);
    if ((yield* fs.stat(sourceDir)).type !== "Directory") {
      continue;
    }
    for (const folder of (yield* fs.readDirectory(sourceDir)).sort()) {
      const dir = path.join(sourceDir, folder);
      // A source keeps files of its own beside its items' folders (`index.json`).
      if ((yield* fs.stat(dir)).type !== "Directory") {
        continue;
      }
      for (const capture of yield* capturesIn(dir, source, folder)) {
        if (capture.read === undefined) {
          unreadable += 1;
        } else {
          add(capture.study, capture.at, capture.read);
        }
      }
    }
  }
  return {
    captures: [...found.entries()].map(([study, f]) => ({
      reading: {
        aspects: f.aspects,
        fields: CAPTURE_FIELDS[study] ?? [],
        tags: f.tags,
      } satisfies Reading,
      reads: f.reads,
      study,
    })),
    unknown,
    unreadable,
  };
});
