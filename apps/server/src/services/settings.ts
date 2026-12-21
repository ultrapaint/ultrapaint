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
  codeSourceName,
  inCode,
  inRepository,
  type Reference,
  withoutFolder,
} from "@ultrapaint/contracts/sources";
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
import { AppLog } from "../app-log.ts";
import { makeWriteAtomic } from "../atomic-write.ts";
import { ServerConfig } from "../config.ts";
import { makeExists } from "../fs-exists.ts";
import { configText, toConfig, toSettings } from "./project-config.ts";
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

/** Where the settings file is and how it is written, for the current storage target. */
interface SettingsFile {
  readonly baseDir: string;
  readonly path: string;
  /** A file in a repository is shared: no absolute path goes into it. */
  readonly relative: boolean;
}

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
    /** Whether the settings in force are detected ones nobody has saved. */
    readonly detected: Effect.Effect<boolean>;
    readonly get: Effect.Effect<Settings | null>;
    /**
     * The references chats are given now (ADR 0028): those that are on, none relative or opening
     * the home. The briefing tells them and the sandbox opens them from this one list.
     */
    readonly readableReferences: Effect.Effect<readonly Reference[]>;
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
      const yours = makeYourLayer(fs, path, userDir);
      const layerScope = yield* Effect.scope;
      const writeAtomic = makeWriteAtomic(fs, path);
      const external = yield* PubSub.unbounded<Settings>();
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

      const read = Effect.fnUntraced(function* (file: SettingsFile) {
        const text = yield* fs.readFileString(file.path);
        const config = yield* decodeConfig(text);
        lastText = text;
        schemaRef = config.$schema;
        return yield* withYours(toSettings(path, config, file.baseDir));
      });

      /**
       * Settings as they are saved: with the project's id, made on its first save (ADR 0028), and
       * the person's layer kept under it: their references, clones and own code sources.
       */
      const saved = Effect.fnUntraced(function* (settings: Settings) {
        const id = settings.id ?? (yield* newProjectId);
        yield* yours.keep(id, layerOf(settings));
        return {
          ...settings,
          id,
          repoPath: path.resolve(settings.repoPath),
        } satisfies Settings;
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
          problems.push(...(yield* referenceProblems(reference.path)));
        }
        return {
          ok: problems.length === 0,
          problems,
        } satisfies SettingsValidation;
      });

      const store = Effect.fnUntraced(function* (settings: Settings) {
        const file = yield* settingsFile;
        // Kept only in memory, nothing of the project is written: neither its id nor the layer.
        const next = file
          ? yield* Effect.orDie(saved(settings))
          : { ...settings, repoPath: path.resolve(settings.repoPath) };
        if (file) {
          yield* write(file, next);
        }
        yield* Ref.set(current, next);
        detected = false;
      });

      const set = Effect.fn("SettingsService.set")(function* (
        settings: Settings
      ) {
        const validation = yield* validate(settings);
        if (validation.ok) {
          yield* store(settings);
        }
        return validation;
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
        yield* Ref.set(current, kept);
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
            yield* store(settings);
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
          yield* Ref.set(current, next);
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

      return SettingsService.of({
        adopt,
        changes: Stream.fromPubSub(external),
        detected: Effect.sync(() => detected),
        followDesigns,
        get: Ref.get(current),
        persist,
        readableReferences: Effect.map(Ref.get(current), (settings) =>
          readableReferences(path, machine.home, settings?.references ?? [])
        ),
        renameConfig,
        set,
        validate,
      });
    })
  );
}
