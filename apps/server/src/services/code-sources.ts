import { BadRequest } from "@ultrapaint/contracts/errors";
import type { Settings } from "@ultrapaint/contracts/settings";
import {
  CODE_SOURCE_NAME_RE,
  type CodeSource,
  codeSourceName,
  inRepository,
  lastName,
  REPOSITORY_CODE,
} from "@ultrapaint/contracts/sources";
import { Context, Effect, FileSystem, Layer, Path } from "effect";
import { ChildProcessSpawner } from "effect/process";
import { toPosix } from "../hash.ts";
import { runGit } from "./git.ts";
import { SetupService } from "./setup.ts";

/** Git never stops to ask for a password the editor has no way to type: it fails instead. */
const NO_PROMPT = { GIT_TERMINAL_PROMPT: "0" };

const SCP_RE = /^([^@/:]+@)?([^/:]+):(?!\/)(.*)$/;
const URL_RE = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.*)$/i;
const TRAILING_GIT_RE = /(\.git)?\/*$/;
const NOT_A_NAME_RE = /[^A-Za-z0-9._-]+/g;
const EDGE_DASHES_RE = /^[-.]+|-+$/g;
const FILE_URL_RE = /^file:\/\//;

/** A host whose repository paths are the same in any case: `acme/API` is `acme/api` there. */
const CASELESS_HOST = "github.com";

/** A host and a repository path, as one: lowercase on a host that ignores case. */
const hosted = (host: string | undefined, repository: string | undefined) => {
  const at = (host ?? "").toLowerCase();
  const where = (repository ?? "").replace(TRAILING_GIT_RE, "");
  return `${at}/${at === CASELESS_HOST ? where.toLowerCase() : where}`;
};

/**
 * A remote as one place, however it is written: `git@github.com:acme/api.git`,
 * `https://github.com/acme/api` and `ssh://git@github.com/acme/API.git` are one repository; a
 * folder used as a remote is its resolved path.
 */
const remoteKey = (path: Path.Path, remote: string): string => {
  const trimmed = remote.trim();
  const url: RegExpExecArray | null = URL_RE.exec(trimmed);
  if (url !== null && !trimmed.startsWith("file:")) {
    return hosted(url[1], url[2]);
  }
  const scp: RegExpExecArray | null = SCP_RE.exec(trimmed);
  if (scp !== null && !path.isAbsolute(trimmed)) {
    return hosted(scp[2], scp[3]);
  }
  return path
    .resolve(trimmed.replace(FILE_URL_RE, ""))
    .replace(TRAILING_GIT_RE, "");
};

/** A name links can carry, from a folder's or a remote's last name: `acme/My App.git` is `My-App`. */
const nameFrom = (where: string, taken: readonly string[]) => {
  const base =
    (lastName(where) ?? "")
      .replace(NOT_A_NAME_RE, "-")
      .replace(EDGE_DASHES_RE, "") || "code";
  const named = CODE_SOURCE_NAME_RE.test(base) ? base : `${base}-code`;
  let name = named;
  for (let n = 2; taken.includes(name); n += 1) {
    name = `${named}-${n}`;
  }
  return name;
};

/**
 * Code sources outside the project's repository (ADR 0028): what a folder the person picks is as
 * a code source, a shared one cloned where they choose, and a clone they already have, checked
 * against the remote everyone clones it from.
 */
export class CodeSources extends Context.Service<
  CodeSources,
  {
    /**
     * Where `remote` is cloned in `into`: a new folder there named after it. Fails when one is
     * there already, when it would be in the project's repository, or git cannot clone it.
     */
    readonly clone: (
      remote: string,
      into: string,
      settings: Settings
    ) => Effect.Effect<string, BadRequest>;
    /**
     * The clone `folder` is in, when it is one of `remote`: its top folder. Fails, saying where it
     * comes from, when it is not.
     */
    readonly locate: (
      remote: string,
      folder: string,
      settings: Settings
    ) => Effect.Effect<string, BadRequest>;
    /**
     * `folder` as a code source of the project, its applications and component folders
     * detected: in the repository, a folder of it; in a git repository with a remote, a shared one
     * named by the remote; anywhere else, the person's own. A folder that holds the repository
     * is refused: the project's files would be in two sources.
     */
    readonly propose: (
      folder: string,
      settings: Settings
    ) => Effect.Effect<CodeSource, BadRequest>;
  }
>()("ultrapaint/server/CodeSources") {
  static readonly layer = Layer.effect(
    CodeSources,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const setup = yield* SetupService;

      const git = (cwd: string, args: readonly string[]) =>
        runGit(cwd, args, NO_PROMPT).pipe(
          Effect.provideService(
            ChildProcessSpawner.ChildProcessSpawner,
            spawner
          )
        );

      /** Git's answer in `cwd`, its output trimmed, or undefined where it has none. */
      const gitSays = (cwd: string, args: readonly string[]) =>
        git(cwd, args).pipe(
          Effect.map((result) =>
            result.exitCode === 0 ? result.stdout.trim() : undefined
          ),
          // Git not there, or not runnable, says nothing about the folder.
          Effect.catchTag("CommandFailed", () => Effect.succeed(undefined))
        );

      /**
       * A folder with its links followed. One that cannot be followed (gone, or not readable)
       * compares as it is written: the checks that use it refuse what is not there anyway.
       */
      const realOf = (folder: string) =>
        Effect.orElseSucceed(fs.realPath(folder), () => folder);

      const folderOf = Effect.fnUntraced(function* (folder: string) {
        if (!path.isAbsolute(folder)) {
          return yield* new BadRequest({
            message: `Choose a whole path: ${folder}`,
          });
        }
        return yield* fs.realPath(folder).pipe(
          Effect.mapError(
            () =>
              new BadRequest({
                message: `That folder is not there: ${folder}`,
              })
          )
        );
      });

      /** The repository's real folder, so that a folder reached through a link compares with it. */
      const repositoryOf = (settings: Settings) => realOf(settings.repoPath);

      const within = (folder: string, p: string) =>
        p === folder || p.startsWith(folder + path.sep);

      /** Every remote of the clone at `top`, as git lists them (`origin` first). */
      const remotesOf = Effect.fnUntraced(function* (top: string) {
        const listed = (yield* gitSays(top, ["remote"])) ?? "";
        const names = listed.split("\n").filter(Boolean);
        const ordered = [
          ...names.filter((name) => name === "origin"),
          ...names.filter((name) => name !== "origin"),
        ];
        const urls = yield* Effect.forEach(ordered, (name) =>
          gitSays(top, ["remote", "get-url", name])
        );
        return urls.filter(
          (url): url is string => url !== undefined && url !== ""
        );
      });

      /** What the folder's code holds: its applications, the libraries aside, and their components. */
      const detected = Effect.fnUntraced(function* (root: string) {
        const found = yield* setup.detect(root);
        const libraries = new Set(
          found.libraries.map((library) => library.dir)
        );
        return {
          apps: found.anchors
            .map((anchor) => anchor.dir)
            .filter((dir) => !libraries.has(dir)),
          components: found.libraries.map((library) => library.sourceDir),
        };
      });

      const propose = Effect.fn("CodeSources.propose")(function* (
        folder: string,
        settings: Settings
      ) {
        const real = yield* folderOf(folder);
        const repo = yield* repositoryOf(settings);
        if (real !== repo && within(real, repo)) {
          return yield* new BadRequest({
            message:
              "That folder holds the project’s repository: choose a folder in it, or one beside it.",
          });
        }
        const held = yield* detected(real);
        if (within(repo, real)) {
          const inside = toPosix(path.relative(repo, real)) || ".";
          if (
            settings.code.some(
              (code) => inRepository(code) && code.path === inside
            )
          ) {
            return yield* new BadRequest({
              message: "That folder is in the project’s code already.",
            });
          }
          return { ...REPOSITORY_CODE, ...held, path: inside };
        }
        const taken = settings.code
          .filter((code) => !inRepository(code))
          .flatMap((code) => codeSourceName(code) ?? []);
        const top = yield* gitSays(real, ["rev-parse", "--show-toplevel"]);
        const [remote] = top === undefined ? [] : yield* remotesOf(top);
        if (top !== undefined && remote !== undefined) {
          const topReal = yield* realOf(top);
          return {
            ...held,
            folder: topReal,
            name: nameFrom(remote, taken),
            path: toPosix(path.relative(topReal, real)) || ".",
            remote,
            stylesheets: [],
          } satisfies CodeSource;
        }
        return {
          ...held,
          folder: real,
          name: nameFrom(real, taken),
          path: ".",
          stylesheets: [],
        } satisfies CodeSource;
      });

      const clone = Effect.fn("CodeSources.clone")(function* (
        remote: string,
        into: string,
        settings: Settings
      ) {
        const parent = yield* folderOf(into);
        if (within(yield* repositoryOf(settings), parent)) {
          return yield* new BadRequest({
            message: `Clone it outside the project’s repository: ${into} is in it.`,
          });
        }
        const target = path.join(parent, nameFrom(remote, []));
        // A target that cannot be checked is never cloned over: it counts as there.
        if (yield* Effect.orElseSucceed(fs.exists(target), () => true)) {
          return yield* new BadRequest({
            message: `${target} is there already: choose another folder, or Locate… it if it is this clone.`,
          });
        }
        const result = yield* git(parent, [
          "clone",
          "--quiet",
          "--",
          remote,
          target,
        ]).pipe(
          Effect.mapError((error) => new BadRequest({ message: error.message }))
        );
        if (result.exitCode !== 0) {
          return yield* new BadRequest({
            message: `Git could not clone ${remote}: ${result.stderr.trim()}`,
          });
        }
        return target;
      });

      const locate = Effect.fn("CodeSources.locate")(function* (
        remote: string,
        folder: string,
        settings: Settings
      ) {
        const real = yield* folderOf(folder);
        const top = yield* gitSays(real, ["rev-parse", "--show-toplevel"]);
        if (top === undefined) {
          return yield* new BadRequest({
            message: `That folder is not a git repository: ${folder}`,
          });
        }
        const topReal = yield* realOf(top);
        const repo = yield* repositoryOf(settings);
        if (within(repo, topReal) || within(topReal, repo)) {
          return yield* new BadRequest({
            message: `That is the project’s repository, or holds it: ${folder}`,
          });
        }
        const remotes = yield* remotesOf(top);
        const wanted = remoteKey(path, remote);
        if (!remotes.some((url) => remoteKey(path, url) === wanted)) {
          return yield* new BadRequest({
            message:
              remotes.length === 0
                ? `That repository has no remote, so it is not a clone of ${remote}.`
                : `That repository comes from ${remotes[0]}, not ${remote}.`,
          });
        }
        return topReal;
      });

      return CodeSources.of({ clone, locate, propose });
    })
  );
}
