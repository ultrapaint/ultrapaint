import { BadRequest, Conflict } from "@ultrapaint/contracts/errors";
import {
  CONFIG_FILE_NAME,
  CONFIG_FILE_NAMES,
  LEGACY_CONFIG_FILE_NAME,
  type PersistInput,
  type PersistResult,
  ProjectConfig,
  type Settings,
  type SettingsValidation,
} from "@ultrapaint/contracts/settings";
import {
  CODE_SOURCE_NAME_RE,
  type CodeSource,
  type CopyState,
  codeSourceName,
  type FolderReference,
  inCode,
  inRepository,
  isCopy,
  MCP_NAME_RE,
  type McpReference,
  type Reference,
  withoutFolder,
} from "@ultrapaint/contracts/sources";
import { EDITOR_MCP_SERVER } from "@ultrapaint/contracts/threads";
import {
  Context,
  Effect,
  Exit,
  FiberHandle,
  FileSystem,
  Layer,
  Path,
  PubSub,
  Ref,
  Schema,
  Semaphore,
  Stream,
} from "effect";
import { ChildProcessSpawner } from "effect/process";
import { AppLog } from "../app-log.ts";
import { makeWriteAtomic } from "../atomic-write.ts";
import { HTTP_URL_RE, inTheClear, ServerConfig } from "../config.ts";
import { makeExists } from "../fs-exists.ts";
import { runCommand } from "../process.ts";
import { configText, toConfig, toSettings } from "./project-config.ts";
import {
  copyFolder,
  copyProblems,
  ReferenceCopies,
  readCopyState,
  readFolder,
} from "./reference-copies.ts";
import {
  holdsSecrets,
  keyedOf,
  seal,
  storeIds,
  told,
} from "./reference-secrets.ts";
import { SecretFailure, SecretStore } from "./secret-store.ts";
import { Storage } from "./storage.ts";
import {
  layerOf,
  makeYourLayer,
  newProjectId,
  opensHome,
  overSettings,
  readableReferences,
} from "./your-layer.ts";

const ConfigJson = Schema.fromJsonString(ProjectConfig);
const decodeConfig = Schema.decodeUnknownEffect(ConfigJson);
const encodeConfig = Schema.encodeEffect(ProjectConfig);

/** A configuration file the user pointed at, or that sits in the repository, cannot be read. */
export class ConfigInvalid extends Schema.TaggedError<ConfigInvalid>()(
  "ConfigInvalid",
  { file: Schema.String, message: Schema.String }
) {}

/** Why a settings file cannot be used as it is; null for one that reads. */
export const configProblem = (text: string) =>
  decodeConfig(text).pipe(
    Effect.as(null),
    Effect.catch((error) => Effect.succeed(error.message))
  );

/** Where the settings file is and how it is written, for the current storage target. */
interface SettingsFile {
  readonly baseDir: string;
  readonly path: string;
  /** A file in a repository is shared: no absolute path goes into it. */
  readonly relative: boolean;
}

/** A header's or a variable's name. */
const SECRET_NAME_RE = /^[A-Za-z0-9_-]+$/;

/** What is wrong with where an MCP server is: an address or a command, one of the two. */
const whereProblems = (reference: McpReference): string[] => {
  const { name, url } = reference;
  if ((url === undefined) === (reference.command === undefined)) {
    return [`MCP server ${name} needs an address or a command`];
  }
  if (url === undefined) {
    return [];
  }
  if (!HTTP_URL_RE.test(url)) {
    return [`MCP server ${name} address must start with https:// or http://`];
  }
  return (reference.secrets ?? []).length > 0 && inTheClear(url)
    ? [
        `MCP server ${name} would send your key in the clear: its address on another computer must start with https://`,
      ]
    : [];
};

/** The keys a settings file holds as themselves, which a save would move to the person's store. */
const writtenKeys = (settings: Settings): string[] =>
  keyedOf(settings.references).flatMap((reference) =>
    (reference.secrets ?? []).flatMap((entry) =>
      entry.value === undefined || entry.value.trim() === ""
        ? []
        : [entry.value.trim()]
    )
  );

/** File an unsaved session keeps its settings in, inside the directory the command lends it. */
const SESSION_FILE = "session.json";

/** A path a POSIX shell reads as one word without quoting. */
const PLAIN_WORD = /^[\w./-]+$/;

/**
 * A path as one word of a command typed in a POSIX shell: as it is when it is plain, else in
 * single quotes, a single quote of its own closing them, escaped, and opening them again.
 */
const shellWord = (value: string) =>
  PLAIN_WORD.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;

/**
 * The settings, wherever the storage target keeps them: a home directory's `settings.json`, an
 * `ultrapaint.config.json` in the repository, the `session.json` of an unsaved session the command
 * keeps across restarts, or only memory.
 */
export class SettingsService extends Context.Service<
  SettingsService,
  {
    /**
     * Takes settings detected in the repository the server was started in. They are kept in
     * memory only, so the next start detects again; saving them makes them the user's.
     */
    readonly adopt: (settings: Settings) => Effect.Effect<SettingsValidation>;
    /** Settings that arrived because someone else changed the configuration file. */
    readonly changes: Stream.Stream<Settings>;
    /** Each time a copy's state changed in the settings in force: one was refreshed (ADR 0028). */
    readonly copiesTold: Stream.Stream<void>;
    /** Whether the settings in force are detected ones nobody has saved. */
    readonly detected: Effect.Effect<boolean>;
    readonly get: Effect.Effect<Settings | null>;
    /**
     * The references chats are given now (ADR 0028): those that are on, none relative or opening
     * the home. The briefing tells them and the sandbox opens them from this one list.
     */
    readonly readableReferences: Effect.Effect<readonly FolderReference[]>;
    /**
     * Makes the copy of the git or S3 reference named `name` again (ADR 0028), and tells the
     * settings in force its new state. Fails when no such reference is in them.
     */
    readonly refreshReference: (
      name: string
    ) => Effect.Effect<CopyState, BadRequest>;
    /** Refreshes the copies that are on and old, as a chat is about to read them. */
    readonly freshen: Effect.Effect<void>;
    /** Saves an unsaved session to a new configuration file and keeps saving from then on. */
    readonly persist: (
      input: PersistInput
    ) => Effect.Effect<PersistResult, BadRequest | Conflict>;
    /**
     * Keeps the settings at `configPath` from now on, with the state beside it (ADR 0028): the
     * designs moved, and the settings file goes with them. A run whose settings are kept
     * elsewhere (a home of its own, memory only) only saves them. The file there is written
     * first; the one left behind is the caller's to remove. Returns the validation either way.
     */
    readonly followDesigns: (
      configPath: string,
      settings: Settings
    ) => Effect.Effect<SettingsValidation, Conflict>;
    /**
     * Renames a configuration file still called `ultrapaint.json` to `ultrapaint.config.json`,
     * and goes on saving to it. Returns the new path.
     */
    readonly renameConfig: Effect.Effect<string, BadRequest | Conflict>;
    /** Validates and, when valid, persists. Returns the validation either way. */
    readonly set: (settings: Settings) => Effect.Effect<SettingsValidation>;
    readonly validate: (
      settings: Settings
    ) => Effect.Effect<SettingsValidation>;
  }
>()("ultrapaint/server/SettingsService") {
  static readonly layer = Layer.effect(
    SettingsService,
    Effect.gen(function* () {
      const storage = yield* Storage;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const log = yield* AppLog;
      const { machine, userDir } = yield* ServerConfig;
      const secrets = yield* SecretStore;
      const copies = yield* ReferenceCopies;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const yours = makeYourLayer(fs, path, userDir);
      const layerScope = yield* Effect.scope;
      const writeAtomic = makeWriteAtomic(fs, path);
      const external = yield* PubSub.unbounded<Settings>();
      const copiesTold = yield* PubSub.sliding<void>(1);
      // Where the settings are kept changes one way at a time: a file that appears, a save to a
      // file and a rename each see the others' end, never their middle.
      const moving = yield* Semaphore.make(1);

      const exists = makeExists(fs);

      const settingsFile = Effect.map(
        storage.target,
        (target): SettingsFile | null => {
          if (target.mode === "managed") {
            return {
              baseDir: target.home,
              path: path.join(target.home, "settings.json"),
              relative: false,
            };
          }
          if (target.mode === "file") {
            return {
              baseDir: path.dirname(target.configPath),
              path: target.configPath,
              relative: true,
            };
          }
          if (target.sessionDir) {
            return {
              baseDir: target.sessionDir,
              path: path.join(target.sessionDir, SESSION_FILE),
              relative: false,
            };
          }
          return null;
        }
      );

      // What this process last read or wrote, to tell our own writes from someone else's.
      let lastText: string | null = null;
      let schemaRef: string | undefined;

      /**
       * The settings with the person's layer over them (ADR 0028): their references, clones and
       * own code sources. A layer that cannot be read costs those, never the project, and says
       * so in the log.
       */
      const withYours = Effect.fnUntraced(function* (settings: Settings) {
        // A layer the person broke by hand costs them what is in it, never the project.
        const layer = yield* yours
          .read(settings.id)
          .pipe(
            Effect.catch((error) =>
              Effect.as(
                log.log(
                  "server",
                  "warn",
                  `ignoring your layer for ${settings.id}: ${error.message}`
                ),
                {}
              )
            )
          );
        const over = overSettings(settings, layer);
        // A clone removed since it was made is not on this computer any more: it is cloned or
        // located again, and the next save forgets where it was.
        const code = yield* Effect.forEach(over.code, (source) =>
          source.remote === undefined || source.folder === undefined
            ? Effect.succeed(source)
            : Effect.map(exists(source.folder), (is) =>
                is ? source : withoutFolder(source)
              )
        );
        return { ...over, code };
      });

      /**
       * The settings as the editor is told them: each secret's state, never the secret, and when
       * each copy was made.
       */
      const tell = Effect.fnUntraced(function* (settings: Settings) {
        const withSecrets = yield* told(secrets, machine.env, settings);
        const references = yield* Effect.forEach(
          withSecrets.references,
          (reference) => {
            if (!isCopy(reference)) {
              return Effect.succeed(reference);
            }
            const folder = copyFolder(path, userDir, settings.id, reference);
            return folder === undefined
              ? Effect.succeed(reference)
              : Effect.map(
                  readCopyState(fs, path, folder),
                  (copy): Reference => ({ ...reference, copy })
                );
          }
        );
        return { ...withSecrets, references };
      });

      /**
       * The settings with every secret given as itself moved to the person's store (ADR 0028), and
       * the project's id, made here when it has none yet: the store keeps secrets under it.
       */
      const sealed = Effect.fnUntraced(function* (settings: Settings) {
        const id = settings.id ?? (yield* newProjectId);
        return { ...(yield* seal(secrets, id, settings)), id };
      });

      /**
       * Settings as they are saved: sealed, with the project's id, made on its first save (ADR
       * 0028), and the person's layer kept under it: their references, clones and own code
       * sources.
       */
      const saved = Effect.fnUntraced(function* (settings: Settings) {
        const next = yield* sealed(settings);
        yield* yours.keep(next.id, layerOf(next));
        return {
          ...next,
          repoPath: path.resolve(settings.repoPath),
        } satisfies Settings;
      });

      const read = Effect.fnUntraced(function* (file: SettingsFile) {
        const text = yield* fs.readFileString(file.path);
        const config = yield* decodeConfig(text);
        lastText = text;
        schemaRef = config.$schema;
        const settings = yield* withYours(
          toSettings(path, config, file.baseDir)
        );
        if (!holdsSecrets(settings)) {
          return yield* tell(settings);
        }
        // A key committed with the file is everyone's who has the repository: moving it would
        // only hide that. It is not used, and its row says to take it out and change it.
        if (yield* committed(file, writtenKeys(settings))) {
          yield* log.log(
            "server",
            "warn",
            `${file.path} holds a key in git: it is not used`
          );
          return yield* tell(settings);
        }
        // A key pasted into the file by hand is moved to the person's store, and the file names
        // where it is instead. One that cannot be moved keeps the file from being read.
        const kept = yield* saved(settings).pipe(
          Effect.mapError(
            (error) =>
              new SecretFailure({
                message: `it holds a key as it is, which could not be moved to your ${secrets.keeping === "keychain" ? "keychain" : "secrets folder"}: ${error.message}`,
              })
          )
        );
        yield* writeFile(file, kept);
        yield* log.log(
          "server",
          "info",
          `moved the keys written in ${file.path} to your ${secrets.keeping}`
        );
        return yield* tell(kept);
      });

      /**
       * Whether the file as git last committed it holds any of these keys. A file outside a
       * repository, or never committed, holds none there.
       */
      const committed = Effect.fnUntraced(function* (
        file: SettingsFile,
        keys: readonly string[]
      ) {
        const shown = yield* runCommand(
          "git",
          ["show", `HEAD:./${path.basename(file.path)}`],
          { cwd: path.dirname(file.path), timeout: "10 seconds" }
        ).pipe(
          Effect.provideService(
            ChildProcessSpawner.ChildProcessSpawner,
            spawner
          ),
          // No git, or one that does not answer in time: nothing is known to be committed.
          Effect.orElseSucceed(() => undefined)
        );
        return (
          shown?.exitCode === 0 &&
          keys.some((key) => shown.stdout.includes(key))
        );
      });

      const writeFile = Effect.fnUntraced(function* (
        file: SettingsFile,
        settings: Settings
      ) {
        const config = toConfig(path, settings, file.baseDir, {
          relative: file.relative,
          schema: schemaRef,
        });
        const encoded = yield* encodeConfig(config);
        const text = configText(encoded);
        yield* writeAtomic(file.path, text);
        lastText = text;
      });
      const write = (file: SettingsFile, settings: Settings) =>
        Effect.orDie(writeFile(file, settings));

      const load = Effect.gen(function* () {
        const file = yield* settingsFile;
        if (!(file && (yield* exists(file.path)))) {
          return null;
        }
        const loaded = read(file);
        if (file.relative) {
          // A shared file is never silently replaced: say what is wrong with it and stop.
          return yield* Effect.mapError(
            loaded,
            (error) =>
              new ConfigInvalid({ file: file.path, message: error.message })
          );
        }
        // The home directory's own file: an outdated one must not stop the app from starting.
        return yield* Effect.catch(loaded, (error) =>
          Effect.as(
            log.log(
              "server",
              "warn",
              `ignoring invalid settings at ${file.path}: ${error.message}`
            ),
            null
          )
        );
      });

      const current = yield* Ref.make<Settings | null>(yield* load);
      let detected = false;

      // ---- changes made to the file by someone else (an editor, `git pull`) ----
      const reload = Effect.fnUntraced(function* (file: SettingsFile) {
        const text = yield* fs.readFileString(file.path);
        if (text === lastText) {
          return;
        }
        const settings = yield* read(file);
        yield* Ref.set(current, settings);
        detected = false;
        yield* log.log("server", "info", `reloaded ${file.path}`);
        yield* PubSub.publish(external, settings);
      });

      // One watcher, on the file the settings are saved to now: saving a session to a file or
      // renaming it moves the watch, and the file it left is no longer heard.
      const watching = yield* FiberHandle.make<void, never>();
      const watch = (file: SettingsFile) =>
        fs.watch(path.dirname(file.path)).pipe(
          Stream.filter(
            (event) => path.basename(event.path) === path.basename(file.path)
          ),
          Stream.debounce("120 millis"),
          Stream.runForEach(() =>
            reload(file).pipe(
              // A half-written or invalid file keeps the last good settings in force.
              Effect.catch((error) =>
                log.log(
                  "server",
                  "warn",
                  `ignoring change to ${file.path}: ${error.message}`
                )
              )
            )
          ),
          // A directory that cannot be watched only means external edits need a restart.
          Effect.ignore({ log: true }),
          (watcher) => FiberHandle.run(watching, watcher),
          Effect.asVoid
        );

      const initialFile = yield* settingsFile;
      if (initialFile?.relative) {
        yield* watch(initialFile);
      }

      // ---- a configuration file that appears while nothing is saved ----
      // Someone wrote one (a teammate's pull, an editor, a script): the session takes it as if
      // it had been started with it, rather than waiting for a restart nobody knows to do.
      const follow = Effect.fnUntraced(function* (configPath: string) {
        const target = yield* storage.target;
        if (target.mode !== "ephemeral") {
          return;
        }
        const file: SettingsFile = {
          baseDir: path.dirname(configPath),
          path: configPath,
          relative: true,
        };
        const settings = yield* read(file);
        yield* storage.promote(configPath);
        yield* Ref.set(current, settings);
        detected = false;
        yield* watch(file);
        yield* log.log(
          "server",
          "info",
          `${configPath} appeared: the session now saves to it`
        );
        yield* PubSub.publish(external, settings);
      }, moving.withPermits(1));

      const startInfo = yield* storage.info;
      if (startInfo.mode === "ephemeral" && startInfo.defaultRepoPath) {
        const repo = startInfo.defaultRepoPath;
        yield* fs.watch(repo).pipe(
          Stream.map((event) => path.basename(event.path)),
          Stream.filter((name) =>
            (CONFIG_FILE_NAMES as readonly string[]).includes(name)
          ),
          Stream.debounce("200 millis"),
          Stream.runForEach(() =>
            Effect.gen(function* () {
              for (const name of CONFIG_FILE_NAMES) {
                const candidate = path.join(repo, name);
                if (yield* exists(candidate)) {
                  return yield* follow(candidate);
                }
              }
            }).pipe(
              // A half-written or invalid file is left alone until it reads.
              Effect.catch((error) =>
                log.log(
                  "server",
                  "warn",
                  `ignoring the configuration file in ${repo}: ${error.message}`
                )
              )
            )
          ),
          // A directory that cannot be watched only means the file needs a restart.
          Effect.ignore({ log: true }),
          Effect.forkIn(layerScope)
        );
      }

      // ---- validation ----
      /**
       * Why a reference folder cannot be given to chats (ADR 0028): it must be a folder of this
       * computer, and never the person's home or a folder around it, which would open all of it.
       */
      /** A folder as the file system finds it; as written when it cannot say. */
      const realOr = (folder: string) =>
        fs.realPath(folder).pipe(Effect.orElseSucceed(() => folder));

      const referenceProblems = Effect.fnUntraced(function* (folder: string) {
        if (!path.isAbsolute(folder)) {
          return [`Reference folder must be absolute: ${folder}`];
        }
        if (opensHome(path, machine.home, folder)) {
          return [
            `Reference folder would open your whole home folder: ${folder}`,
          ];
        }
        const resolved = path.resolve(folder);
        if (!(yield* exists(resolved))) {
          return [`Reference folder does not exist: ${folder}`];
        }
        // A link to the home, or to a folder around it, opens it just as well.
        const real = yield* realOr(resolved);
        if (opensHome(path, yield* realOr(machine.home), real)) {
          return [
            `Reference folder would open your whole home folder: ${folder}`,
          ];
        }
        return [];
      });

      /** What is wrong with where a code source outside the repository is: its name, its folder. */
      const placeProblem = (code: CodeSource): string | undefined => {
        const name = codeSourceName(code) ?? "";
        if (!CODE_SOURCE_NAME_RE.test(name)) {
          return `Code source name must be letters, digits, ".", "_" or "-": ${name}`;
        }
        if (code.folder !== undefined && !path.isAbsolute(code.folder)) {
          return `Code folder must be an absolute path: ${code.folder}`;
        }
        return undefined;
      };

      /**
       * Whether a code source's folder and the repository hold one another: the project's files
       * would then be in two sources, and the designs in a code source.
       */
      const overlaps = Effect.fnUntraced(function* (
        repo: string,
        folder: string
      ) {
        const [a, b] = [yield* realOr(repo), yield* realOr(folder)];
        const within = (outer: string, inner: string) =>
          inner === outer || inner.startsWith(outer + path.sep);
        return within(a, b) || within(b, a);
      });

      /**
       * The code is optional, and so is an application: the pages draw Ultrapaint's own
       * components, and a folder with no package.json is designed in as it is (ADR 0007).
       * One named must be a package. A code source outside the repository is checked in its
       * folder, and one not on this computer is not checked at all (ADR 0028).
       */
      const codeProblems = Effect.fnUntraced(function* (
        repo: string,
        code: CodeSource
      ) {
        const own = inRepository(code);
        const misplaced = own ? undefined : placeProblem(code);
        if (misplaced !== undefined) {
          return [misplaced];
        }
        if (!own && code.folder === undefined) {
          return [];
        }
        const name = codeSourceName(code) ?? "";
        const named = (relative: string) =>
          own ? inCode(code, relative) : `${name}:${inCode(code, relative)}`;
        const folder = path.resolve(code.folder ?? repo, code.path);
        if (!(yield* exists(folder))) {
          return [`Code folder does not exist: ${own ? code.path : folder}`];
        }
        if (!own && (yield* overlaps(repo, folder))) {
          return [
            `Code folder holds the project’s repository or is in it: ${folder}`,
          ];
        }
        const apps = yield* Effect.filter(code.apps, (app) =>
          Effect.map(
            exists(path.join(folder, app, "package.json")),
            (is) => !is
          )
        );
        const components = yield* Effect.filter(code.components, (dir) =>
          Effect.map(exists(path.join(folder, dir)), (is) => !is)
        );
        return [
          ...apps.map(
            (app) => `Application has no package.json: ${named(app)}`
          ),
          ...components.map(
            (dir) => `Component directory does not exist: ${named(dir)}`
          ),
        ];
      });

      /** Two code sources outside the repository by one name: links could not tell them apart. */
      const sameNames = (code: readonly CodeSource[]) => {
        const names = code
          .filter((source) => !inRepository(source))
          .map((source) => codeSourceName(source) ?? "");
        return [
          ...new Set(
            names.filter((name, index) => names.indexOf(name) !== index)
          ),
        ].map((name) => `Two code sources are named ${name}`);
      };

      /**
       * What is wrong with an MCP server reference (ADR 0028): its name, where it is (an address or
       * a command, one of the two), and its secrets. A shared one takes each person's secret
       * from their own store, never a variable or a command the settings file would choose for
       * everyone.
       */
      const mcpProblems = (reference: McpReference): string[] => {
        const { name } = reference;
        if (!MCP_NAME_RE.test(name) || name === EDITOR_MCP_SERVER) {
          return [
            `MCP server name must be letters, digits, ".", "_" or "-", and not ${EDITOR_MCP_SERVER}: ${name}`,
          ];
        }
        const problems = whereProblems(reference);
        const entries = reference.secrets ?? [];
        const names = entries.map((entry) => entry.name);
        for (const entry of entries) {
          if (!SECRET_NAME_RE.test(entry.name)) {
            problems.push(
              `MCP server ${name} key name must be letters, digits, "_" or "-": ${entry.name}`
            );
          }
          if (
            reference.shared === true &&
            entry.secret !== undefined &&
            entry.secret.from !== "store"
          ) {
            problems.push(
              `MCP server ${name} is shared: each person keeps their own ${entry.name}`
            );
          }
        }
        if (new Set(names).size !== names.length) {
          problems.push(`MCP server ${name} names a key twice`);
        }
        return problems;
      };

      /** Two named references by one name: chats, and the person turning one off, could not tell them apart. */
      const referencesNamedTwice = (references: readonly Reference[]) => {
        const names = references.flatMap((reference) =>
          reference.storage === "folder" ? [] : [reference.name]
        );
        return [
          ...new Set(
            names.filter((name, index) => names.indexOf(name) !== index)
          ),
        ].map((name) => `Two references are named ${name}`);
      };

      const problemsOf = Effect.fnUntraced(function* (reference: Reference) {
        switch (reference.storage) {
          case "folder":
            return yield* referenceProblems(reference.path);
          case "mcp":
            return mcpProblems(reference);
          case "git":
          case "s3":
            return copyProblems(reference);
          default:
            return reference satisfies never;
        }
      });

      const validate = Effect.fn("SettingsService.validate")(function* (
        settings: Settings,
        /** Detected settings' designs directory is made by the first change (ADR 0007). */
        designs: "exists" | "made later" = "exists"
      ) {
        const problems: string[] = [];
        const repo = path.resolve(settings.repoPath);
        if (!path.isAbsolute(settings.repoPath)) {
          problems.push("Repository path must be absolute.");
        }
        // Any folder will do: git is read when it is there, and never needed (PLAN-desktop D9).
        if (!(yield* exists(repo))) {
          problems.push(`Repository path does not exist: ${repo}`);
        }
        if (
          designs === "exists" &&
          !(yield* exists(path.join(repo, settings.designsDir)))
        ) {
          problems.push(
            `Designs directory does not exist: ${settings.designsDir}`
          );
        }
        for (const code of settings.code) {
          problems.push(...(yield* codeProblems(repo, code)));
        }
        problems.push(...sameNames(settings.code));
        for (const reference of settings.references) {
          problems.push(...(yield* problemsOf(reference)));
        }
        problems.push(...referencesNamedTwice(settings.references));
        return {
          ok: problems.length === 0,
          problems,
        } satisfies SettingsValidation;
      });

      /** Forgets the secrets the settings in force kept and `next` no longer names. */
      const forgetDropped = Effect.fnUntraced(function* (next: Settings) {
        const before = yield* Ref.get(current);
        if (before === null) {
          return;
        }
        const still = storeIds(next);
        for (const id of storeIds(before)) {
          if (!still.has(id)) {
            yield* secrets.remove(id).pipe(
              // A key left behind is the person's still, and harms nothing: said, not refused.
              Effect.catchTag("SecretFailure", (error) =>
                log.log("server", "warn", `kept key ${id}: ${error.message}`)
              )
            );
          }
        }
      });

      const store = Effect.fnUntraced(function* (settings: Settings) {
        const file = yield* settingsFile;
        // Kept only in memory, nothing of the project is written: neither its id nor the layer.
        // Its secrets go to the store all the same: none is ever held as it is.
        const next = file
          ? yield* saved(settings).pipe(
              Effect.catchTags({
                PlatformError: Effect.die,
                SchemaError: Effect.die,
              })
            )
          : {
              ...(yield* sealed(settings)),
              repoPath: path.resolve(settings.repoPath),
            };
        if (file) {
          yield* write(file, next);
        }
        yield* forgetDropped(next);
        yield* Ref.set(current, yield* tell(next));
        detected = false;
      });

      const set = Effect.fn("SettingsService.set")(function* (
        settings: Settings
      ) {
        const validation = yield* validate(settings);
        if (!validation.ok) {
          return validation;
        }
        return yield* store(settings).pipe(
          Effect.as(validation),
          Effect.catchTag("SecretFailure", (error) =>
            Effect.succeed({
              ok: false,
              problems: [`Your key could not be kept: ${error.message}`],
            } satisfies SettingsValidation)
          )
        );
      });

      const adopt = Effect.fn("SettingsService.adopt")(function* (
        settings: Settings
      ) {
        const validation = yield* validate(settings, "made later");
        if (!validation.ok) {
          return validation;
        }
        const next = { ...settings, repoPath: path.resolve(settings.repoPath) };
        // Settings someone set while the repository was being read win over detected ones.
        const taken = yield* Ref.modify(current, (now) =>
          now === null ? [true, next] : [false, now]
        );
        if (!taken) {
          return {
            ok: false,
            problems: ["Settings were set in the meantime."],
          } satisfies SettingsValidation;
        }
        detected = true;
        return validation;
      });

      /**
       * Whether a file already at `configPath` may be replaced: only when asked to, and only a
       * configuration. Any other JSON file, a package.json or an application's settings, is not
       * this tool's to write over.
       */
      const checkReplace = Effect.fnUntraced(function* (
        configPath: string,
        overwrite: boolean
      ) {
        if (!(yield* exists(configPath))) {
          return;
        }
        if (!overwrite) {
          return yield* new Conflict({
            message: `${configPath} already exists`,
          });
        }
        const isConfig =
          (CONFIG_FILE_NAMES as readonly string[]).includes(
            path.basename(configPath)
          ) ||
          Exit.isSuccess(
            yield* Effect.exit(
              Effect.flatMap(fs.readFileString(configPath), decodeConfig)
            )
          );
        if (!isConfig) {
          return yield* new BadRequest({
            message: `${configPath} is not an Ultrapaint configuration, and is not replaced.`,
          });
        }
      });

      const persist = Effect.fn("SettingsService.persist")(function* (
        input: PersistInput
      ) {
        const target = yield* storage.target;
        if (target.mode !== "ephemeral") {
          return yield* new BadRequest({
            message: "this session already saves its configuration",
          });
        }
        const { configPath } = input;
        if (!(path.isAbsolute(configPath) && configPath.endsWith(".json"))) {
          return yield* new BadRequest({
            message:
              "The configuration file must be an absolute path to a .json file.",
          });
        }
        if (!(yield* exists(path.dirname(configPath)))) {
          return yield* new BadRequest({
            message: `Directory does not exist: ${path.dirname(configPath)}`,
          });
        }
        yield* checkReplace(configPath, input.overwrite === true);
        const validation = yield* validate(input.settings);
        if (!validation.ok) {
          return { validation } satisfies PersistResult;
        }
        const kept = yield* saved(input.settings).pipe(
          Effect.mapError(
            (error) =>
              new Conflict({
                message: `Couldn’t keep your references: ${error.message}`,
              })
          )
        );
        // Written first: a folder that refuses the file leaves the session as it was.
        yield* writeFile(
          {
            baseDir: path.dirname(configPath),
            path: configPath,
            relative: true,
          },
          kept
        ).pipe(
          Effect.mapError(
            (error) =>
              new Conflict({
                message: `Couldn’t write ${configPath}: ${error.message}`,
              })
          )
        );
        yield* storage.promote(configPath);
        // The file holds them already: in force, not written a second time.
        yield* Ref.set(current, yield* tell(kept));
        detected = false;
        const file = yield* settingsFile;
        if (file) {
          yield* watch(file);
        }
        yield* log.log(
          "server",
          "info",
          `configuration saved to ${configPath}`
        );
        return {
          command: (CONFIG_FILE_NAMES as readonly string[]).includes(
            path.basename(configPath)
          )
            ? `cd ${shellWord(path.dirname(configPath))} && ultrapaint`
            : `ultrapaint --config ${shellWord(configPath)}`,
          configPath,
          validation,
        } satisfies PersistResult;
      }, moving.withPermits(1));

      const followDesigns = Effect.fn("SettingsService.followDesigns")(
        function* (configPath: string, settings: Settings) {
          const target = yield* storage.target;
          // A home of its own, or memory only, keeps the settings where it always does.
          const movesWithThem =
            (target.mode === "file" && target.configPath !== configPath) ||
            (target.mode === "ephemeral" && target.saveOnChange === true);
          const validation = yield* validate(settings);
          if (!validation.ok) {
            return validation;
          }
          if (!movesWithThem) {
            yield* store(settings).pipe(
              Effect.mapError(
                (error) =>
                  new Conflict({
                    message: `Your key could not be kept: ${error.message}`,
                  })
              )
            );
            return validation;
          }
          const next = yield* saved(settings).pipe(
            Effect.mapError(
              (error) =>
                new Conflict({
                  message: `Couldn’t keep your references: ${error.message}`,
                })
            )
          );
          const file: SettingsFile = {
            baseDir: path.dirname(configPath),
            path: configPath,
            relative: true,
          };
          // Written first: a folder that refuses the file leaves the project where it was.
          yield* writeFile(file, next).pipe(
            Effect.mapError(
              (error) =>
                new Conflict({
                  message: `Couldn’t write ${configPath}: ${error.message}`,
                })
            )
          );
          yield* storage.promote(configPath);
          yield* Ref.set(current, yield* tell(next));
          detected = false;
          yield* watch(file);
          yield* log.log(
            "server",
            "info",
            `configuration moved to ${configPath}`
          );
          return validation;
        },
        moving.withPermits(1)
      );

      const renameConfig = Effect.gen(function* () {
        const target = yield* storage.target;
        if (
          target.mode !== "file" ||
          path.basename(target.configPath) !== LEGACY_CONFIG_FILE_NAME
        ) {
          return yield* new BadRequest({
            message: `Only a configuration file named ${LEGACY_CONFIG_FILE_NAME} is renamed.`,
          });
        }
        const next = path.join(
          path.dirname(target.configPath),
          CONFIG_FILE_NAME
        );
        if (yield* exists(next)) {
          return yield* new Conflict({ message: `${next} already exists` });
        }
        yield* fs.rename(target.configPath, next).pipe(
          Effect.mapError(
            (error) =>
              new Conflict({
                message: `${target.configPath} could not be renamed: ${error.message}`,
              })
          )
        );
        yield* storage.rename(next);
        const file = yield* settingsFile;
        if (file) {
          yield* watch(file);
        }
        yield* log.log("server", "info", `configuration renamed to ${next}`);
        return next;
      }).pipe(
        moving.withPermits(1),
        Effect.withSpan("SettingsService.renameConfig")
      );

      /**
       * The settings in force told again: each copy's state as it is now. Settings put in force
       * meanwhile are left as they are, told already.
       */
      const retell = Effect.gen(function* () {
        const before = yield* Ref.get(current);
        if (before === null) {
          return;
        }
        const again = yield* tell(before);
        const kept = yield* Ref.modify(current, (now) =>
          now === before ? [true, again] : [false, now]
        );
        if (kept) {
          yield* PubSub.publish(copiesTold, undefined);
        }
      });

      const refreshReference = Effect.fn("SettingsService.refreshReference")(
        function* (name: string) {
          const settings = yield* Ref.get(current);
          const reference = settings?.references.find(
            (each) => isCopy(each) && each.name === name
          );
          if (!(settings && reference && isCopy(reference))) {
            return yield* new BadRequest({
              message: `No repository or bucket is named ${name}`,
            });
          }
          const state = yield* copies.refresh(settings.id, reference);
          yield* retell;
          return state;
        }
      );

      /**
       * The folders chats read: the folder references, and each copy that is on and has been
       * made, at the folder in it the reference names.
       */
      const readable = Effect.gen(function* () {
        const settings = yield* Ref.get(current);
        const references = settings?.references ?? [];
        const made = yield* Effect.forEach(
          references.filter(isCopy),
          (reference) => {
            const folder = copyFolder(path, userDir, settings?.id, reference);
            if (!reference.enabled || folder === undefined) {
              return Effect.succeed([]);
            }
            const at = readFolder(path, folder, reference);
            return Effect.map(
              // A copy that cannot be looked at is not given: the chat reads the others.
              Effect.orElseSucceed(fs.exists(at), () => false),
              (there): FolderReference[] =>
                there
                  ? [
                      {
                        enabled: true,
                        path: at,
                        purpose: reference.purpose || reference.name,
                        storage: "folder",
                      },
                    ]
                  : []
            );
          }
        );
        return [
          ...readableReferences(path, machine.home, references),
          ...made.flat(),
        ];
      });

      return SettingsService.of({
        adopt,
        changes: Stream.fromPubSub(external),
        copiesTold: Stream.fromPubSub(copiesTold),
        detected: Effect.sync(() => detected),
        followDesigns,
        freshen: Effect.gen(function* () {
          const settings = yield* Ref.get(current);
          if (settings === null) {
            return;
          }
          const refreshed = yield* copies.freshen(
            settings.id,
            settings.references.filter(isCopy)
          );
          if (refreshed) {
            yield* retell;
          }
        }),
        get: Ref.get(current),
        persist,
        readableReferences: readable,
        refreshReference,
        renameConfig,
        set,
        validate,
      });
    })
  );
}
