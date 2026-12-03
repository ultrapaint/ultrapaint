/**
 * The catalog (ADR 0193): every source the lab holds or reads (screens, texts, books), every item
 * of them (a site, a screen, a page, a chapter), every use of an item by a study or a round, and
 * the claims a text study extracts with the items they came from. One SQLite file in the data
 * directory, `catalog.sqlite`, through Node's own SQLite: rebuilt from the folders (`scan`) and the
 * studies' notes (`backfill`), so only claims live in it alone.
 *
 *   pnpm evals catalog scan | backfill | fresh | stats | check-skill
 */
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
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

export const KINDS = ["screens", "text", "book"] as const;
export type Kind = (typeof KINDS)[number];
export const ITEM_KINDS = ["site", "screen", "page", "chapter"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
/** A source's class: copies kept, notes only, or never read (ADR 0193). */
export const CLASSES = ["keep", "notes", "out"] as const;
export const PURPOSES = ["read", "reference", "brief", "held-out"] as const;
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

/** Items with no use for the purpose yet, of one source or kind or any. */
export interface FreshQuery {
  readonly kind?: ItemKind | undefined;
  readonly limit: number;
  readonly purpose: Purpose;
  readonly source?: string | undefined;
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
`;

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
const decodeItem = Schema.decodeUnknownSync(ItemRow);
const decodeSource = Schema.decodeUnknownSync(SourceRow);
const decodeCount = Schema.decodeUnknownSync(CountRow);
const orUndefined = (value: string | null) => value ?? undefined;

const failure = (what: string) => (cause: unknown) =>
  new EvalsError({ message: `catalog: ${what}: ${String(cause)}` });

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
    readonly itemIds: Effect.Effect<ReadonlySet<string>, EvalsError>;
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
        const db = yield* Effect.acquireRelease(
          Effect.try({
            catch: failure(`cannot open ${file}`),
            try: () => {
              const opened = new DatabaseSync(file);
              opened.exec(SCHEMA);
              return opened;
            },
          }),
          (opened) => Effect.sync(() => opened.close())
        );
        const run = <A>(what: string, body: () => A) =>
          Effect.try({ catch: failure(what), try: body });
        /** A write in one transaction: committed when it succeeds, rolled back when it fails. */
        const inTransaction = <A>(what: string, body: () => A) =>
          Effect.acquireUseRelease(
            run(`${what}: begin`, () => db.exec("begin")),
            () =>
              run(what, () => {
                const result = body();
                db.exec("commit");
                return result;
              }),
            (_, exit) =>
              Exit.isSuccess(exit)
                ? Effect.void
                : // The write's own failure is the one reported; a failed rollback adds nothing.
                  Effect.ignore(
                    run(`${what}: rollback`, () => db.exec("rollback"))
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

        const itemIds = run(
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

        const addUses = (uses: readonly Use[]) =>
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
          });

        const fresh = (query: FreshQuery) =>
          run("listing fresh items", () =>
            db
              .prepare(
                `select i.id, i.source, i.key, i.kind, i.path, i.url, i.title
                 from items i join sources s on s.id = i.source
                 where (?1 is null or i.source = ?1) and (?2 is null or i.kind = ?2)
                   and s.class is not 'out'
                   and not exists (select 1 from uses u where u.item = i.id and u.purpose = ?3)
                 order by i.id limit ?4`
              )
              .all(
                query.source ?? null,
                query.kind ?? null,
                query.purpose,
                query.limit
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
          );

        const counts = run("counting", () =>
          db
            .prepare(
              `select i.source as source, i.kind as kind, count(*) as items,
                 sum(exists (select 1 from uses u where u.item = i.id and u.purpose = 'read')) as read
               from items i group by i.source, i.kind order by i.source, i.kind`
            )
            .all()
            .map((row): Count => decodeCount(row))
        );

        const sources = run("listing sources", () =>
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

        return Catalog.of({
          addItems,
          addSources,
          addUses,
          counts,
          fresh,
          itemIds,
          sources,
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
/** A phone screen of an app's states (`gallery-d`). */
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

/**
 * Every note a study wrote as a `read` use of the item it is named for. A note named for no item
 * the catalog holds (a source not in `screens/`, a picture named by its hash) is counted, not kept.
 */
export const backfill = Effect.fn("backfill")(function* () {
  const { data } = yield* EvalsConfig;
  const fs = yield* FileSystem.FileSystem;
  const catalog = yield* Catalog;
  const known = yield* catalog.itemIds;
  for (const folder of yield* noteFolders()) {
    const study = data.fromData(path.dirname(folder));
    const uses: Use[] = [];
    let unknown = 0;
    for (const file of yield* fs.readDirectory(folder)) {
      if (!file.endsWith(".json")) {
        continue;
      }
      const item = file.slice(0, -".json".length);
      if (!known.has(item)) {
        unknown += 1;
        continue;
      }
      const stat = yield* fs.stat(path.join(folder, file));
      const at = Option.getOrUndefined(stat.mtime)?.toISOString();
      uses.push({ at, item, purpose: "read", study });
    }
    const added = yield* catalog.addUses(uses);
    yield* Console.log(
      `${study.padEnd(44)} ${String(uses.length).padStart(6)} read, ${added} new${unknown > 0 ? `, ${unknown} not in the catalog` : ""}`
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
