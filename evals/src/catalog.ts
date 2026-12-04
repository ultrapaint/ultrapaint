/**
 * The catalog (ADR 0193): every source the lab holds or reads (screens, texts, books), every item
 * of them (a site, a screen, a page, a chapter), every use of an item by a study or a round, and
 * the claims a text study extracts with the items they came from. One SQLite file in the data
 * directory, `catalog.sqlite`, through Node's own SQLite: rebuilt from the folders (`scan`) and the
 * studies' notes (`backfill`), so only claims (and the queue's jobs, `job-queue.ts`) live in it
 * alone.
 *
 * A study's notes also say what it read of each item, its aspects (`color`, `surfaces`), with the
 * fields its notes held (`color.mutedText`), and what each item is, its tags (`screenKind:settings`,
 * a source's own `category:clean`); so do the files a capture wrote beside its pictures (ADR 0199,
 * `study-notes.ts`).
 *
 *   pnpm evals catalog scan | backfill | fresh | stats | aspects | tags | item | check-skill
 */
import path from "node:path";
import {
  Console,
  Context,
  Effect,
  Exit,
  FileSystem,
  Layer,
  Option,
  Schema,
} from "effect";
import { EvalsConfig } from "./config.ts";
import { EvalsError } from "./errors.ts";
import { readJson } from "./layout.ts";
import { openSqlite, sqlStep } from "./sqlite.ts";
import {
  type Read,
  type Reading,
  readCaptures,
  readStudy,
  type Tag,
} from "./study-notes.ts";

export type { Reading, Tag } from "./study-notes.ts";

export const KINDS = ["screens", "text", "book"] as const;
export type Kind = (typeof KINDS)[number];
export const ITEM_KINDS = ["site", "screen", "page", "chapter"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
/** A source's class: copies kept, notes only, or never read (ADR 0193). */
export const CLASSES = ["keep", "notes", "out"] as const;
/** `capture`: a capture's own files say what it read of the item; a study has not read it. */
export const PURPOSES = [
  "read",
  "reference",
  "brief",
  "held-out",
  "capture",
] as const;
export type Purpose = (typeof PURPOSES)[number];

/** What a source's folder says of it in `source.json`: its class and the names it goes by. */
const SourceFile = Schema.Struct({
  checked: Schema.optional(Schema.String),
  class: Schema.optional(Schema.Literals(CLASSES)),
  licence: Schema.optional(Schema.String),
  /** Names the skill must never hold: authors, other titles, the site's own name. */
  names: Schema.optional(Schema.Array(Schema.String)),
  priority: Schema.optional(Schema.Number),
  terms: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
  url: Schema.optional(Schema.String),
});

export type Source = typeof SourceFile.Type & {
  readonly id: string;
  readonly kind: Kind;
};

export interface Item {
  /** `<source>__<key>`: the name of a study's note on it. */
  readonly id: string;
  readonly key: string;
  readonly kind: ItemKind;
  /** From the data directory, when a copy is kept. */
  readonly path?: string | undefined;
  readonly source: string;
  readonly title?: string | undefined;
  readonly url?: string | undefined;
}

export interface Use {
  readonly at?: string | undefined;
  readonly item: string;
  readonly purpose: Purpose;
  /** What used it: `studies/<name>`, or a round's name. */
  readonly study: string;
}

/**
 * Items with no use for the purpose yet, of one source or kind or any. With an aspect, items no
 * study or capture read that aspect of (`surfaces`), or that field of (`color.mutedText`: read
 * of it by a study whose notes held the field), whatever the purpose; with a tag, only items that
 * have it.
 */
export interface FreshQuery {
  readonly aspect?: string | undefined;
  readonly kind?: ItemKind | undefined;
  readonly limit: number;
  readonly purpose: Purpose;
  readonly source?: string | undefined;
  readonly tag?: string | undefined;
}

/** How many of a source's items some study or capture read for an aspect: the board's coverage. */
export interface Coverage {
  readonly aspect: string;
  readonly items: number;
  readonly source: string;
}

/** One item, with each study that read it and what it read, and its tags. */
export interface ItemReport {
  readonly item: Item;
  readonly tags: readonly Tag[];
  readonly uses: readonly (Use & { readonly aspects: readonly string[] })[];
}

export interface Count {
  readonly items: number;
  readonly kind: string;
  readonly read: number;
  readonly source: string;
}

const SCHEMA = `
create table if not exists sources (
  id text primary key, kind text not null, title text, url text, licence text, class text,
  terms text, checked text, priority integer, names text not null default '[]'
);
create table if not exists items (
  id text primary key, source text not null references sources(id), key text not null,
  kind text not null, path text, url text, title text
);
create table if not exists uses (
  item text not null references items(id), study text not null, purpose text not null, at text,
  primary key (item, study, purpose)
);
create table if not exists claims (
  id text primary key, study text not null, dimension text, rule text not null, evidence text,
  status text not null default 'candidate', gap text
);
create table if not exists claim_items (
  claim text not null references claims(id), item text not null references items(id),
  primary key (claim, item)
);
create table if not exists study_fields (
  study text not null, field text not null, primary key (study, field)
);
create table if not exists item_aspects (
  item text not null references items(id), study text not null, aspect text not null,
  primary key (item, study, aspect)
);
create index if not exists item_aspects_aspect on item_aspects (aspect);
create table if not exists item_tags (
  item text not null references items(id), tag text not null, study text not null,
  primary key (item, tag, study)
);
create index if not exists item_tags_tag on item_tags (tag);
`;

/** The aspect of the field `?5`: what comes before its first dot. */
const ASPECT_OF_QUERY = "substr(?5, 1, instr(?5 || '.', '.') - 1)";

const optionalText = Schema.NullOr(Schema.String);
const ItemRow = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  kind: Schema.Literals(ITEM_KINDS),
  path: optionalText,
  source: Schema.String,
  title: optionalText,
  url: optionalText,
});
const SourceRow = Schema.Struct({
  id: Schema.String,
  kind: Schema.Literals(KINDS),
  names: Schema.fromJsonString(Schema.Array(Schema.String)),
  title: optionalText,
  url: optionalText,
});
const CountRow = Schema.Struct({
  items: Schema.Number,
  kind: Schema.String,
  read: Schema.Number,
  source: Schema.String,
});
const UseRow = Schema.Struct({
  at: optionalText,
  item: Schema.String,
  purpose: Schema.Literals(PURPOSES),
  study: Schema.String,
});
const TagRow = Schema.Struct({
  item: Schema.String,
  study: Schema.String,
  tag: Schema.String,
});
const CoverageRow = Schema.Struct({
  aspect: Schema.String,
  items: Schema.Number,
  source: Schema.String,
});
const TagCountRow = Schema.Struct({ items: Schema.Number, tag: Schema.String });
const decodeItem = Schema.decodeUnknownSync(ItemRow);
const decodeUse = Schema.decodeUnknownSync(UseRow);
const decodeTag = Schema.decodeUnknownSync(TagRow);
const decodeCoverage = Schema.decodeUnknownSync(CoverageRow);
const decodeTagCount = Schema.decodeUnknownSync(TagCountRow);
const decodeSource = Schema.decodeUnknownSync(SourceRow);
const decodeCount = Schema.decodeUnknownSync(CountRow);
const orUndefined = (value: string | null) => value ?? undefined;

const failure = (what: string) => (cause: unknown) =>
  new EvalsError({ message: `catalog: ${what}: ${String(cause)}` });
const step = sqlStep(failure);

/** The catalog's file, open for the scope of the layer. */
export class Catalog extends Context.Service<
  Catalog,
  {
    readonly addSources: (
      sources: readonly Source[]
    ) => Effect.Effect<void, EvalsError>;
    /** New items are added and known ones updated; the count is of items new to the catalog. */
    readonly addItems: (
      items: readonly Item[]
    ) => Effect.Effect<number, EvalsError>;
    /** Uses of items the catalog holds; the count is of uses new to it. */
    readonly addUses: (
      uses: readonly Use[]
    ) => Effect.Effect<number, EvalsError>;
    /**
     * What a study or a capture read, in place of what the catalog held of it: each item's aspects
     * and tags, and the fields its notes held.
     */
    readonly setReading: (
      study: string,
      reading: Reading
    ) => Effect.Effect<void, EvalsError>;
    /** Per source and aspect, the items some study or capture read it of. */
    readonly coverage: Effect.Effect<readonly Coverage[], EvalsError>;
    /** An item, the studies that used it with what they read, and its tags. */
    readonly item: (
      id: string
    ) => Effect.Effect<Option.Option<ItemReport>, EvalsError>;
    readonly itemIds: Effect.Effect<ReadonlySet<string>, EvalsError>;
    /** Each tag and how many items have it, most first; of one source or all. */
    readonly tagCounts: (query: {
      readonly limit: number;
      readonly source?: string | undefined;
    }) => Effect.Effect<
      readonly { readonly items: number; readonly tag: string }[],
      EvalsError
    >;
    /** Items with no use for the purpose yet; a source classed `out` has none. */
    readonly fresh: (
      query: FreshQuery
    ) => Effect.Effect<readonly Item[], EvalsError>;
    readonly counts: Effect.Effect<readonly Count[], EvalsError>;
    readonly sources: Effect.Effect<readonly Source[], EvalsError>;
  }
>()("ultrapaint/evals/Catalog") {
  static readonly layerAt = (file: string) =>
    Layer.effect(
      Catalog,
      Effect.gen(function* () {
        const db = yield* openSqlite(file, SCHEMA, failure);
        /** A write in one transaction: committed when it succeeds, rolled back when it fails. */
        const inTransaction = <A>(what: string, body: () => A) =>
          Effect.acquireUseRelease(
            step(`${what}: begin`, () => db.exec("begin")),
            () =>
              step(what, () => {
                const result = body();
                db.exec("commit");
                return result;
              }),
            (_, exit) =>
              Exit.isSuccess(exit)
                ? Effect.void
                : // The write's own failure is the one reported; a failed rollback adds nothing.
                  Effect.ignore(
                    step(`${what}: rollback`, () => db.exec("rollback"))
                  )
          );

        const addSources = (list: readonly Source[]) =>
          inTransaction("adding sources", () => {
            const upsert = db.prepare(
              `insert into sources (id, kind, title, url, licence, class, terms, checked, priority, names)
               values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               on conflict (id) do update set kind = excluded.kind, title = excluded.title,
                 url = excluded.url, licence = excluded.licence, class = excluded.class,
                 terms = excluded.terms, checked = excluded.checked, priority = excluded.priority,
                 names = excluded.names`
            );
            for (const s of list) {
              upsert.run(
                s.id,
                s.kind,
                s.title ?? null,
                s.url ?? null,
                s.licence ?? null,
                s.class ?? null,
                s.terms ?? null,
                s.checked ?? null,
                s.priority ?? null,
                JSON.stringify(s.names ?? [])
              );
            }
          });

        const itemIds = step(
          "listing items",
          () =>
            new Set(
              db
                .prepare("select id from items")
                .all()
                .map((row) => String(row.id))
            )
        );

        const addItems = Effect.fn("Catalog.addItems")(function* (
          items: readonly Item[]
        ) {
          const known = yield* itemIds;
          return yield* inTransaction("adding items", () => {
            const upsert = db.prepare(
              `insert into items (id, source, key, kind, path, url, title) values (?, ?, ?, ?, ?, ?, ?)
               on conflict (id) do update set path = coalesce(excluded.path, path),
                 url = coalesce(excluded.url, url), title = coalesce(excluded.title, title)`
            );
            for (const i of items) {
              upsert.run(
                i.id,
                i.source,
                i.key,
                i.kind,
                i.path ?? null,
                i.url ?? null,
                i.title ?? null
              );
            }
            return items.filter((i) => !known.has(i.id)).length;
          });
        });

        const addUses = Effect.fn("Catalog.addUses")((uses: readonly Use[]) =>
          inTransaction("adding uses", () => {
            const insert = db.prepare(
              "insert or ignore into uses (item, study, purpose, at) values (?, ?, ?, ?)"
            );
            let added = 0;
            for (const u of uses) {
              added += Number(
                insert.run(u.item, u.study, u.purpose, u.at ?? null).changes
              );
            }
            return added;
          })
        );

        const fresh = Effect.fn("Catalog.fresh")((query: FreshQuery) =>
          step("listing fresh items", () =>
            db
              .prepare(
                `select i.id, i.source, i.key, i.kind, i.path, i.url, i.title
                 from items i join sources s on s.id = i.source
                 where (?1 is null or i.source = ?1) and (?2 is null or i.kind = ?2)
                   and s.class is not 'out'
                   and (?6 is null or exists (select 1 from item_tags t where t.item = i.id and t.tag = ?6))
                   and (?5 is not null or not exists (
                     select 1 from uses u where u.item = i.id and u.purpose = ?3))
                   and (?5 is null or not exists (
                     select 1 from item_aspects a where a.item = i.id and a.aspect = ${ASPECT_OF_QUERY}
                       and (instr(?5, '.') = 0 or exists (
                         select 1 from study_fields f where f.study = a.study and f.field = ?5))))
                 order by i.id limit ?4`
              )
              .all(
                query.source ?? null,
                query.kind ?? null,
                query.purpose,
                query.limit,
                query.aspect ?? null,
                query.tag ?? null
              )
              .map((row): Item => {
                const item = decodeItem(row);
                return {
                  ...item,
                  path: orUndefined(item.path),
                  title: orUndefined(item.title),
                  url: orUndefined(item.url),
                };
              })
          )
        );

        const counts = step("counting", () =>
          db
            .prepare(
              `select i.source as source, i.kind as kind, count(*) as items,
                 sum(exists (select 1 from uses u where u.item = i.id and u.purpose = 'read')) as read
               from items i group by i.source, i.kind order by i.source, i.kind`
            )
            .all()
            .map((row): Count => decodeCount(row))
        );

        const sources = step("listing sources", () =>
          db
            .prepare(
              "select id, kind, names, title, url from sources order by id"
            )
            .all()
            .map((row): Source => {
              const source = decodeSource(row);
              return {
                ...source,
                title: orUndefined(source.title),
                url: orUndefined(source.url),
              };
            })
        );

        const setReading = Effect.fn("Catalog.setReading")(
          (study: string, reading: Reading) =>
            inTransaction(`replacing what ${study} read`, () => {
              for (const table of [
                "study_fields",
                "item_aspects",
                "item_tags",
              ]) {
                db.prepare(`delete from ${table} where study = ?`).run(study);
              }
              const field = db.prepare(
                "insert or ignore into study_fields (study, field) values (?, ?)"
              );
              for (const f of reading.fields) {
                field.run(study, f);
              }
              const aspect = db.prepare(
                "insert or ignore into item_aspects (item, study, aspect) values (?, ?, ?)"
              );
              for (const a of reading.aspects) {
                aspect.run(a.item, study, a.aspect);
              }
              const tag = db.prepare(
                "insert or ignore into item_tags (item, tag, study) values (?, ?, ?)"
              );
              for (const t of reading.tags) {
                tag.run(t.item, t.tag, study);
              }
            })
        );

        const coverage = step("counting what was read of each source", () =>
          db
            .prepare(
              `select i.source as source, a.aspect as aspect, count(distinct i.id) as items
               from item_aspects a join items i on i.id = a.item
               group by i.source, a.aspect order by i.source, a.aspect`
            )
            .all()
            .map((row): Coverage => decodeCoverage(row))
        );

        const item = Effect.fn("Catalog.item")((id: string) =>
          step(`reading ${id}`, () => {
            const row = db
              .prepare(
                "select id, source, key, kind, path, url, title from items where id = ?"
              )
              .get(id);
            if (row === undefined) {
              return Option.none<ItemReport>();
            }
            const found = decodeItem(row);
            const aspectsOf = db.prepare(
              "select aspect from item_aspects where item = ? and study = ? order by aspect"
            );
            const uses = db
              .prepare(
                "select item, study, purpose, at from uses where item = ? order by at, study"
              )
              .all(id)
              .map((u) => {
                const use = decodeUse(u);
                return {
                  aspects: aspectsOf
                    .all(id, use.study)
                    .map((a) => String(a.aspect)),
                  at: orUndefined(use.at),
                  item: use.item,
                  purpose: use.purpose,
                  study: use.study,
                };
              });
            const tags = db
              .prepare(
                "select item, tag, study from item_tags where item = ? order by tag, study"
              )
              .all(id)
              .map((t): Tag => decodeTag(t));
            return Option.some<ItemReport>({
              item: {
                ...found,
                path: orUndefined(found.path),
                title: orUndefined(found.title),
                url: orUndefined(found.url),
              },
              tags,
              uses,
            });
          })
        );

        const tagCounts = Effect.fn("Catalog.tagCounts")(
          (query: {
            readonly limit: number;
            readonly source?: string | undefined;
          }) =>
            step("counting tags", () =>
              db
                .prepare(
                  `select t.tag as tag, count(distinct t.item) as items
                 from item_tags t join items i on i.id = t.item
                 where (?1 is null or i.source = ?1)
                 group by t.tag order by items desc, t.tag limit ?2`
                )
                .all(query.source ?? null, query.limit)
                .map((row) => decodeTagCount(row))
            )
        );

        return Catalog.of({
          addItems,
          addSources,
          addUses,
          counts,
          coverage,
          fresh,
          item,
          itemIds,
          setReading,
          sources,
          tagCounts,
        });
      })
    );

  /** The data directory's catalog. */
  static readonly layer = Layer.unwrap(
    Effect.gen(function* () {
      const { data } = yield* EvalsConfig;
      return Catalog.layerAt(data.catalog);
    })
  );
}

const IMAGE = /\.(jpe?g|png|webp)$/i;
/** A site's pictures, kept together as one item (`collect-*`, ADR 0082). */
const SITE_PICTURE = /^([^/]+)\/(desktop|mobile|phone-\d+|slice-\d+)\.jpg$/;
/** A phone screen of an app's states (`apps/<app>/states/`). */
const APP_STATE = /^apps\/([^/]+)\/states\/screen_(\d+)\.\w+$/;
const MARKDOWN = /\.md$/;
const REGEXP_SPECIAL = /[.*+?^${}()|[\]\\]/g;
const WWW = /^www\./;

/**
 * The item a screen's file belongs to, named as the studies name their notes: a site's folder, an
 * app's state as `<app>-<n>`, or else the file's own name.
 */
export const screenKey = (
  file: string
): { readonly key: string; readonly kind: ItemKind } | undefined => {
  // `tiles/` holds a source's sites cut into tiles for a study: pictures of items, not items.
  if (!IMAGE.test(file) || file.startsWith("tiles/")) {
    return undefined;
  }
  const site: RegExpExecArray | null = SITE_PICTURE.exec(file);
  if (site) {
    return { key: String(site[1]), kind: "site" };
  }
  const state: RegExpExecArray | null = APP_STATE.exec(file);
  if (state) {
    return { key: `${String(state[1])}-${String(state[2])}`, kind: "screen" };
  }
  return { key: path.basename(file).replace(IMAGE, ""), kind: "screen" };
};

/** A text's or a chapter's key: its path in the source, without `.md`, with `__` for `/`. */
export const textKey = (file: string) =>
  file.replace(MARKDOWN, "").split("/").join("__");

/** The item a file of a source belongs to, if any: a screen's, or a text's or a chapter's. */
const itemOf = (
  kind: Kind,
  file: string
): { readonly key: string; readonly kind: ItemKind } | undefined => {
  if (kind === "screens") {
    return screenKey(file);
  }
  if (!MARKDOWN.test(file)) {
    return undefined;
  }
  return { key: textKey(file), kind: kind === "book" ? "chapter" : "page" };
};

/** A source's folder: its `source.json` and its items, into the catalog. */
const scanSource = Effect.fn("scanSource")(function* (
  kind: Kind,
  id: string,
  dir: string
) {
  const { data } = yield* EvalsConfig;
  const fs = yield* FileSystem.FileSystem;
  const catalog = yield* Catalog;
  const meta = path.join(dir, "source.json");
  const about = (yield* fs.exists(meta))
    ? yield* readJson(SourceFile, meta)
    : {};
  yield* catalog.addSources([{ id, kind, ...about }]);
  const items = new Map<string, Item>();
  for (const file of (yield* fs.readDirectory(dir, {
    recursive: true,
  })).sort()) {
    const found = itemOf(kind, file);
    if (found !== undefined) {
      const at =
        found.kind === "site"
          ? path.join(dir, found.key)
          : path.join(dir, file);
      items.set(found.key, {
        id: `${id}__${found.key}`,
        key: found.key,
        kind: found.kind,
        path: data.fromData(at),
        source: id,
      });
    }
  }
  const added = yield* catalog.addItems([...items.values()]);
  yield* Console.log(
    `${kind.padEnd(7)} ${id.padEnd(24)} ${String(items.size).padStart(6)} items, ${added} new`
  );
});

/** Every source and item in `screens/`, `texts/` and `books/`, into the catalog. */
export const scan = Effect.fn("scan")(function* () {
  const { data } = yield* EvalsConfig;
  const fs = yield* FileSystem.FileSystem;
  const folders: readonly [Kind, string][] = [
    ["screens", data.screens],
    ["text", data.texts],
    ["book", data.books],
  ];
  for (const [kind, root] of folders) {
    if (!(yield* fs.exists(root))) {
      continue;
    }
    for (const id of (yield* fs.readDirectory(root)).sort()) {
      const dir = path.join(root, id);
      // `books/inbox/` holds what the person dropped in, before it is cut into chapters.
      if (id !== "inbox" && (yield* fs.stat(dir)).type === "Directory") {
        yield* scanSource(kind, id, dir);
      }
    }
  }
});

/** The studies' note folders: `studies/<study>/notes/`, at any depth. */
const noteFolders = Effect.fn("noteFolders")(function* () {
  const { data } = yield* EvalsConfig;
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(data.studies))) {
    return [];
  }
  const all = yield* fs.readDirectory(data.studies, { recursive: true });
  return all
    .filter((p) => path.basename(p) === "notes")
    .map((p) => path.join(data.studies, p))
    .sort();
});

/** A study's or a capture's reads, as uses of the purpose, and what it read, into the catalog. */
const keepReading = Effect.fnUntraced(function* (
  study: string,
  purpose: Purpose,
  reads: readonly Read[],
  reading: Reading
) {
  const catalog = yield* Catalog;
  const added = yield* catalog.addUses(reads.map((r) => ({ ...r, purpose })));
  yield* catalog.setReading(study, reading);
  const aspects = new Set(reading.aspects.map((a) => a.aspect)).size;
  return `${study.padEnd(44)} ${String(reads.length).padStart(6)} ${purpose}, ${added} new, ${aspects} aspects, ${reading.tags.length} tags`;
});

/**
 * Every note a study wrote, as a `read` use of the item it is named for, with what the study read
 * of it (its aspects; the fields the study's notes held) and the tags it gave the item; and what
 * the captures wrote beside their pictures, as `capture` uses. A note named for no item the
 * catalog holds (a source not in `screens/`, a picture named by its hash) is counted, not kept.
 * With `study` (`studies/<name>`, from the data directory), only that study's notes.
 */
export const backfill = Effect.fn("backfill")(function* (study?: string) {
  const { data } = yield* EvalsConfig;
  const catalog = yield* Catalog;
  const known = yield* catalog.itemIds;
  const folders = (yield* noteFolders()).filter(
    (folder) =>
      study === undefined || data.fromData(path.dirname(folder)) === study
  );
  for (const folder of folders) {
    const name = data.fromData(path.dirname(folder));
    const read = yield* readStudy(folder, name, known);
    const line = yield* keepReading(name, "read", read.reads, read.reading);
    yield* Console.log(
      `${line}${read.unknown > 0 ? `, ${read.unknown} not in the catalog` : ""}${read.unreadable > 0 ? `, ${read.unreadable} unreadable` : ""}`
    );
  }
  if (study !== undefined) {
    return;
  }
  const captured = yield* readCaptures(data.screens, known);
  for (const capture of captured.captures) {
    yield* Console.log(
      yield* keepReading(
        capture.study,
        "capture",
        capture.reads,
        capture.reading
      )
    );
  }
  if (captured.unknown + captured.unreadable > 0) {
    yield* Console.log(
      `captures: ${captured.unknown} not in the catalog, ${captured.unreadable} unreadable`
    );
  }
});

/** Prints the fresh items: their id, and their path or URL. */
export const listFresh = Effect.fn("listFresh")(function* (query: FreshQuery) {
  const catalog = yield* Catalog;
  for (const item of yield* catalog.fresh(query)) {
    yield* Console.log(`${item.id}\t${item.path ?? item.url ?? ""}`);
  }
});

/** Prints items, read and fresh, per source and kind. */
export const printStats = Effect.fn("printStats")(function* () {
  const catalog = yield* Catalog;
  for (const c of yield* catalog.counts) {
    yield* Console.log(
      `${c.source.padEnd(24)} ${c.kind.padEnd(8)} ${String(c.items).padStart(6)} items ${String(c.read).padStart(6)} read ${String(c.items - c.read).padStart(6)} fresh`
    );
  }
});

/** Prints, per source, how many of its items some study read for each aspect. */
export const printAspects = Effect.fn("printAspects")(function* (
  aspect?: string
) {
  const catalog = yield* Catalog;
  const totals = new Map<string, number>();
  for (const c of yield* catalog.counts) {
    totals.set(c.source, (totals.get(c.source) ?? 0) + c.items);
  }
  for (const c of yield* catalog.coverage) {
    if (aspect === undefined || c.aspect === aspect) {
      yield* Console.log(
        `${c.source.padEnd(24)} ${c.aspect.padEnd(16)} ${String(c.items).padStart(6)} of ${totals.get(c.source) ?? 0} read`
      );
    }
  }
});

/** Prints the tags and how many items have each. */
export const printTags = Effect.fn("printTags")(function* (query: {
  readonly limit: number;
  readonly source?: string | undefined;
}) {
  const catalog = yield* Catalog;
  for (const t of yield* catalog.tagCounts(query)) {
    yield* Console.log(`${String(t.items).padStart(6)}  ${t.tag}`);
  }
});

/** Prints one item: where it is, each study that read it and what it read, and its tags. */
export const printItem = Effect.fn("printItem")(function* (id: string) {
  const catalog = yield* Catalog;
  const found = yield* catalog.item(id);
  if (Option.isNone(found)) {
    return yield* new EvalsError({
      message: `catalog: no item ${id}; items are named <source>__<key>, as \`catalog fresh\` lists them`,
    });
  }
  const { item, tags, uses } = found.value;
  yield* Console.log(
    `${item.id} (${item.kind})  ${item.path ?? item.url ?? ""}`
  );
  for (const use of uses) {
    yield* Console.log(
      `  ${use.purpose.padEnd(9)} ${use.study}  ${use.at?.slice(0, 10) ?? ""}  ${use.aspects.join(" ")}`
    );
  }
  if (tags.length > 0) {
    yield* Console.log(
      `  tags  ${[...new Set(tags.map((t) => t.tag))].join("  ")}`
    );
  }
});

/** The names a source goes by, for a text or a book: its title, its site, and those it lists. */
export const namesOf = (source: Source): readonly string[] => {
  const own = source.kind === "screens" ? [] : [source.title];
  const host =
    source.kind !== "screens" && source.url !== undefined
      ? [new URL(source.url).hostname.replace(WWW, "")]
      : [];
  return [...own, ...host, ...(source.names ?? [])].filter(
    (n): n is string => n !== undefined && n.trim().length > 0
  );
};

/** The names a text holds, matched whole and in any case. */
export const namesIn = (text: string, names: readonly string[]) =>
  names.filter((name) =>
    new RegExp(
      `(?<![\\w])${name.replace(REGEXP_SPECIAL, "\\$&")}(?![\\w])`,
      "i"
    ).test(text)
  );

/** Fails when the skill holds a name the catalog lists for a source (ADR 0193, 0068). */
export const checkSkill = Effect.fn("checkSkill")(function* () {
  const { checkout } = yield* EvalsConfig;
  const fs = yield* FileSystem.FileSystem;
  const catalog = yield* Catalog;
  const names = (yield* catalog.sources).flatMap((s) =>
    namesOf(s).map((name) => ({ name, source: s.id }))
  );
  const skill = path.join(checkout, "skills", "ultrapaint");
  const found: string[] = [];
  for (const file of (yield* fs.readDirectory(skill, {
    recursive: true,
  })).sort()) {
    if (!file.endsWith(".md")) {
      continue;
    }
    const text = yield* fs.readFileString(path.join(skill, file));
    for (const name of namesIn(
      text,
      names.map((n) => n.name)
    )) {
      const source = names.find((n) => n.name === name)?.source ?? "?";
      found.push(`skills/ultrapaint/${file}: "${name}" (${source})`);
    }
  }
  if (found.length > 0) {
    return yield* new EvalsError({
      message: `the skill names its sources (ADR 0193):\n${found.join("\n")}`,
    });
  }
  yield* Console.log(
    `skills/ultrapaint names none of the catalog's ${names.length} source names`
  );
});
