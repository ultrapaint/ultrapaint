/**
 * The read-only copies of a project's git and S3 references (ADR 0028), kept in the person's
 * folder under the project's id, where chats read them like a folder reference. A copy is made
 * again on Refresh, and before a chat when it is older than an hour. A refresh that fails keeps
 * the copy it had, and says why.
 */
import { createHash } from "node:crypto";
import {
  type CopyReference,
  type CopyState,
  GITHUB_REPOSITORY_RE,
  type GitReference,
  PROJECTS_DIR,
  S3_KEYS,
  type S3Reference,
  type SharedGitReference,
} from "@ultrapaint/contracts/sources";
import {
  Cause,
  Clock,
  Context,
  Duration,
  Effect,
  FileSystem,
  Layer,
  Path,
  Schema,
  Semaphore,
} from "effect";
import { ChildProcessSpawner } from "effect/process";
import { AppLog } from "../app-log.ts";
import { makeWriteAtomic } from "../atomic-write.ts";
import { HTTP_URL_RE, inTheClear, ServerConfig } from "../config.ts";
import { runCommand } from "../process.ts";
import { githubSignIn, NO_PROMPT } from "./git.ts";
import {
  getObject,
  listObjects,
  type S3Keys,
  type S3Place,
} from "./s3-objects.ts";
import { SecretStore } from "./secret-store.ts";

/** A copy could not be made, with why, as the reference's row says it. */
export class CopyFailed extends Schema.TaggedError<CopyFailed>()("CopyFailed", {
  message: Schema.String,
}) {}

/** The folder in the person's project folder the copies are kept in. */
const REFERENCES_DIR = "references";
/** A copy's files, in its folder. */
const COPY_DIR = "copy";
/** What the editor is told of a copy, in its folder. */
const STATE_FILE = "state.json";

/** A copy older than this is made again before a chat reads it. */
export const STALE_AFTER = Duration.hours(1);
/** How long git may take to clone. */
const CLONE_TIMEOUT = Duration.minutes(2);
/** Most files a bucket's copy keeps. */
const MOST_FILES = 2000;
/** Most megabytes a bucket's copy keeps. */
const MOST_MEGABYTES = 200;
const MOST_BYTES = MOST_MEGABYTES * 1024 * 1024;

/** An id as it may name a folder. */
const FOLDER_SAFE = /^[A-Za-z0-9_-]+$/;
/** An AWS endpoint names its region: `https://s3.<region>.amazonaws.com`. */
const AWS_REGION_RE = /^https:\/\/s3[.-]([a-z0-9-]+)\.amazonaws\.com/i;
/** A prefix's last slashes, which a listing's prefix ends in exactly one of. */
const PREFIX_END_RE = /\/*$/;
/** A key that would leave the copy's folder, or is no file. */
const UNSAFE_KEY_RE = /(^|\/)\.\.?(\/|$)|^\/|\/$/;
/** A folder in a repository that would leave it: absolute, or with a `..` step. */
const LEAVING_PATH_RE = /^\/|(^|\/)\.\.(\/|$)/;

/** The region an AWS endpoint names, if it is one. */
const awsRegionOf = (endpoint: string | undefined): string | undefined => {
  const match: RegExpExecArray | null = AWS_REGION_RE.exec(endpoint ?? "");
  return match === null ? undefined : match[1];
};

/** A git remote: `owner/name` on GitHub, or an address or a path git clones from. */
const GIT_REMOTE_RE =
  /^(?:[\w.-]+\/[\w.-]+|(?:https|ssh|file):\/\/\S+|[\w.-]+@[\w.-]+:\S+|\/\S*)$/;

/** An S3 bucket's name, as S3 takes one. */
const BUCKET_RE = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

/**
 * What is wrong with a git reference (ADR 0028): where git would clone it from, with no key in
 * the address the settings file would show everyone, and a folder inside the repository.
 */
const gitProblems = ({ name, path, remote }: GitReference): string[] => {
  const problems: string[] = [];
  if (!GIT_REMOTE_RE.test(remote)) {
    problems.push(
      `Repository ${name} must be owner/name, an https://, ssh:// or git@ address, or a path`
    );
  } else if (URL.canParse(remote) && new URL(remote).password !== "") {
    problems.push(
      `Repository ${name} has a key in its address: remove it, and sign in to git instead`
    );
  }
  if (path !== undefined && LEAVING_PATH_RE.test(path)) {
    problems.push(`Repository ${name} folder must be inside it: ${path}`);
  }
  return problems;
};

/**
 * What is wrong with an S3 reference (ADR 0028): its bucket, its endpoint, and its keys. A
 * shared one takes each person's keys from their own store, never a profile or a variable the
 * settings file would choose for everyone.
 */
const s3Problems = (reference: S3Reference): string[] => {
  const { bucket, endpoint, name } = reference;
  const problems: string[] = [];
  if (!BUCKET_RE.test(bucket)) {
    problems.push(
      `Bucket ${name} must be named in lower-case letters, digits, "." or "-": ${bucket}`
    );
  }
  const entries = reference.secrets ?? [];
  const keyed = entries.length > 0 || reference.profile !== undefined;
  if (endpoint !== undefined) {
    if (!HTTP_URL_RE.test(endpoint)) {
      problems.push(
        `Bucket ${name} endpoint must start with https:// or http://`
      );
    } else if (keyed && inTheClear(endpoint)) {
      problems.push(
        `Bucket ${name} would send your key in the clear: its endpoint on another computer must start with https://`
      );
    }
  }
  for (const entry of entries) {
    if (!(S3_KEYS as readonly string[]).includes(entry.name)) {
      problems.push(
        `Bucket ${name} takes ${S3_KEYS.join(" and ")}, not ${entry.name}`
      );
    }
  }
  const names = entries.map((entry) => entry.name);
  if (new Set(names).size !== names.length) {
    problems.push(`Bucket ${name} names a key twice`);
  }
  const ownWay =
    reference.profile !== undefined ||
    entries.some(
      (entry) => entry.secret !== undefined && entry.secret.from !== "store"
    );
  if (reference.shared === true && ownWay) {
    problems.push(`Bucket ${name} is shared: each person keeps their own keys`);
  }
  return problems;
};

/** What is wrong with a git or S3 reference: a reference with any is never copied. */
export const copyProblems = (reference: CopyReference): string[] =>
  reference.storage === "git" ? gitProblems(reference) : s3Problems(reference);

/** A copy's state as its folder keeps it: what the editor is told, and when it was last tried. */
const KeptState = Schema.Struct({
  at: Schema.optional(Schema.String),
  problem: Schema.optional(Schema.String),
  /** When a refresh last ran, made or failed: one that failed is not tried again for an hour. */
  tried: Schema.optional(Schema.String),
});
type KeptState = typeof KeptState.Type;
const decodeState = Schema.decodeUnknownEffect(
  Schema.fromJsonString(KeptState)
);

const readKept = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  folder: string
): Effect.Effect<KeptState> =>
  fs.readFileString(path.join(folder, STATE_FILE)).pipe(
    Effect.flatMap(decodeState),
    // A copy never made, or a state file broken by hand, is no copy yet.
    Effect.orElseSucceed((): KeptState => ({}))
  );

/** Where a reference is copied from, as one string: its copy's folder is named by it. */
const placeOf = (reference: CopyReference): string =>
  reference.storage === "git"
    ? JSON.stringify([
        "git",
        reference.remote,
        reference.ref ?? "",
        reference.path ?? "",
      ])
    : JSON.stringify([
        "s3",
        reference.endpoint ?? "",
        reference.region ?? "",
        reference.bucket,
        reference.prefix ?? "",
      ]);

/**
 * The folder a reference's copy is kept in: under the project's id, named by where it is copied
 * from, so renaming it keeps its copy. None for a project not saved yet.
 */
export const copyFolder = (
  path: Path.Path,
  userDir: string,
  projectId: string | undefined,
  reference: CopyReference
): string | undefined =>
  projectId === undefined || !FOLDER_SAFE.test(projectId)
    ? undefined
    : path.join(
        userDir,
        PROJECTS_DIR,
        projectId,
        REFERENCES_DIR,
        `${reference.storage}-${createHash("sha256").update(placeOf(reference)).digest("hex").slice(0, 12)}`
      );

/** The folder chats read in a copy: the folder named in the repository, or all of it. */
export const readFolder = (
  path: Path.Path,
  folder: string,
  reference: CopyReference
) =>
  reference.storage === "git" && reference.path !== undefined
    ? path.join(folder, COPY_DIR, reference.path)
    : path.join(folder, COPY_DIR);

/** What the editor is told of a copy: when it was made, and why the last refresh failed. */
export const readCopyState = (
  fs: FileSystem.FileSystem,
  path: Path.Path,
  folder: string
): Effect.Effect<CopyState> =>
  Effect.map(readKept(fs, path, folder), ({ tried: _tried, ...told }) => told);

/** The URL git clones a remote from: `acme/brand` is GitHub's. */
const cloneUrl = (remote: string) =>
  GITHUB_REPOSITORY_RE.test(remote)
    ? `https://github.com/${remote}.git`
    : remote;

/** Keys as the AWS CLI exports a profile's. */
const ExportedKeys = Schema.Struct({
  AccessKeyId: Schema.NonEmptyString,
  SecretAccessKey: Schema.NonEmptyString,
  SessionToken: Schema.optional(Schema.String),
});
const decodeExported = Schema.decodeUnknownEffect(
  Schema.fromJsonString(ExportedKeys)
);

/** `[profile x]` or `[x]`: a section of an AWS file. */
const SECTION_RE = /^\s*\[\s*(?:profile\s+)?([^\]]+?)\s*\]\s*$/;
const SETTING_RE = /^\s*([A-Za-z_]+)\s*=\s*(.*?)\s*$/;

/** One section of an AWS credentials or config file, by its profile name. */
const sectionOf = (text: string, profile: string) => {
  const values: Record<string, string> = {};
  let inside = false;
  for (const line of text.split("\n")) {
    const section: RegExpExecArray | null = SECTION_RE.exec(line);
    if (section) {
      inside = section[1] === profile;
      continue;
    }
    const setting = inside ? SETTING_RE.exec(line) : null;
    if (setting?.[1] !== undefined && setting[2] !== undefined) {
      values[setting[1].toLowerCase()] = setting[2];
    }
  }
  return values;
};

/**
 * The project's git and S3 references as copies chats read (ADR 0028).
 */
export class ReferenceCopies extends Context.Service<
  ReferenceCopies,
  {
    /**
     * Makes the reference's copy again, and says what it is now: a failure keeps the copy it
     * had, and says why.
     */
    readonly refresh: (
      projectId: string | undefined,
      reference: CopyReference
    ) => Effect.Effect<CopyState>;
    /**
     * Refreshes each copy that is on and was last tried more than an hour ago, or never: one
     * that failed waits its hour too, so a chat does not wait on it each time. Says whether it
     * refreshed any.
     */
    readonly freshen: (
      projectId: string | undefined,
      references: readonly CopyReference[]
    ) => Effect.Effect<boolean>;
  }
>()("ultrapaint/server/ReferenceCopies") {
  static readonly layer = Layer.effect(
    ReferenceCopies,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { machine, userDir } = yield* ServerConfig;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const secrets = yield* SecretStore;
      const log = yield* AppLog;
      const writeAtomic = makeWriteAtomic(fs, path);
      // One refresh of each copy at a time: a second waits, then makes it again. Copies of
      // other references are made meanwhile.
      const locks = new Map<string, Semaphore.Semaphore>();
      const lockOf = (folder: string) => {
        const lock = locks.get(folder) ?? Semaphore.makeUnsafe(1);
        locks.set(folder, lock);
        return lock;
      };

      const failed = (message: string) => new CopyFailed({ message });
      const withSpawner = Effect.provideService(
        ChildProcessSpawner.ChildProcessSpawner,
        spawner
      );

      const gitCopy = Effect.fnUntraced(function* (
        reference: SharedGitReference,
        into: string
      ) {
        const url = cloneUrl(reference.remote);
        const sparse = reference.path !== undefined;
        const run = (cwd: string, args: readonly string[]) =>
          runCommand("git", args, {
            cwd,
            env: NO_PROMPT,
            timeout: CLONE_TIMEOUT,
          }).pipe(
            withSpawner,
            Effect.mapError((error) =>
              failed(
                Cause.isTimeoutError(error)
                  ? `Git did not copy ${reference.remote} within ${Duration.format(CLONE_TIMEOUT)}`
                  : `Git could not be run: ${error.message}`
              )
            )
          );
        const cloned = yield* run(path.dirname(into), [
          ...githubSignIn(url),
          // A link in the repository is copied as a file naming its target: chats never follow
          // one out of the copy.
          "-c",
          "core.symlinks=false",
          "clone",
          "--quiet",
          "--depth",
          "1",
          "--no-tags",
          ...(sparse ? ["--filter=blob:none", "--sparse"] : []),
          ...(reference.ref === undefined ? [] : ["--branch", reference.ref]),
          "--",
          url,
          into,
        ]);
        if (cloned.exitCode !== 0) {
          return yield* failed(
            `Git could not copy ${reference.remote}: ${cloned.stderr.trim().split("\n").at(-1) ?? ""}`
          );
        }
        if (reference.path !== undefined) {
          const set = yield* run(into, [
            "sparse-checkout",
            "set",
            "--",
            reference.path,
          ]);
          if (set.exitCode !== 0) {
            return yield* failed(
              `Git could not take ${reference.path} from ${reference.remote}: ${set.stderr.trim()}`
            );
          }
          // A folder that cannot be read is as good as none: the copy says it has no such folder.
          const there = yield* Effect.orElseSucceed(
            fs.stat(path.join(into, reference.path)),
            () => undefined
          );
          if (there?.type !== "Directory") {
            return yield* failed(
              `${reference.remote} has no folder ${reference.path}`
            );
          }
        }
        // Chats read the files, never git's own.
        yield* fs
          .remove(path.join(into, ".git"), { recursive: true })
          .pipe(Effect.mapError(() => failed("The copy could not be made")));
      });

      /** The keys an S3 reference is read with: the person's, a profile's, or none for a public bucket. */
      const s3Keys = Effect.fnUntraced(function* (reference: S3Reference) {
        const entries = reference.secrets ?? [];
        if (entries.length > 0) {
          const [id, secret] = yield* Effect.forEach(
            S3_KEYS,
            Effect.fnUntraced(function* (name) {
              const ref = entries.find((each) => each.name === name)?.secret;
              // A key the person never gave, as a teammate's of a shared bucket, is asked for.
              const given =
                ref !== undefined &&
                (ref.from !== "store" || (yield* secrets.told(ref.id)).set);
              if (!given) {
                return yield* failed(`Needs your ${name}`);
              }
              return yield* secrets
                .resolve(ref)
                .pipe(
                  Effect.mapError((error) =>
                    failed(`Your ${name} cannot be read: ${error.message}`)
                  )
                );
            })
          );
          return { id, secret } as S3Keys;
        }
        if (reference.profile !== undefined) {
          return yield* profileKeys(reference.profile);
        }
      });

      const awsFile = (variable: string, name: string) =>
        machine.env[variable] ?? path.join(machine.home, ".aws", name);

      /** A profile's keys as the AWS CLI exports them: a profile signed in through SSO. */
      const exportedKeys = Effect.fnUntraced(function* (profile: string) {
        const exported = yield* runCommand(
          "aws",
          [
            "configure",
            "export-credentials",
            "--profile",
            profile,
            "--format",
            "process",
          ],
          { cwd: machine.home, timeout: Duration.seconds(30) }
        ).pipe(withSpawner);
        const keys = yield* decodeExported(
          exported.exitCode === 0 ? exported.stdout : ""
        );
        return {
          id: keys.AccessKeyId,
          secret: keys.SecretAccessKey,
          token: keys.SessionToken,
        };
      });

      /**
       * A profile's keys: from the person's AWS credentials file, else as the AWS CLI exports
       * them (a profile signed in through SSO).
       */
      const profileKeys = Effect.fnUntraced(function* (profile: string) {
        const noKeys = failed(
          `The AWS profile ${profile} has no keys on this computer`
        );
        // No credentials file is a profile kept elsewhere: the AWS CLI is asked next.
        const text = yield* Effect.orElseSucceed(
          fs.readFileString(
            awsFile("AWS_SHARED_CREDENTIALS_FILE", "credentials")
          ),
          () => ""
        );
        const section = sectionOf(text, profile);
        const written = {
          id: section.aws_access_key_id,
          secret: section.aws_secret_access_key,
          token: section.aws_session_token,
        };
        const keys =
          written.id && written.secret
            ? written
            : yield* exportedKeys(profile).pipe(Effect.mapError(() => noKeys));
        if (!(keys.id && keys.secret)) {
          return yield* noKeys;
        }
        yield* log.conceal(keys.secret);
        if (keys.token) {
          yield* log.conceal(keys.token);
        }
        return {
          id: keys.id,
          secret: keys.secret,
          ...(keys.token && { token: keys.token }),
        } satisfies S3Keys;
      });

      /** A profile's region, from the person's AWS config file. */
      const profileRegion = (profile: string | undefined) =>
        profile === undefined
          ? Effect.succeed(undefined)
          : Effect.map(
              // No config file names no region: the next place is asked.
              Effect.orElseSucceed(
                fs.readFileString(awsFile("AWS_CONFIG_FILE", "config")),
                () => ""
              ),
              (text) => sectionOf(text, profile).region
            );

      const s3Copy = Effect.fnUntraced(function* (
        reference: S3Reference,
        into: string
      ) {
        const keys = yield* s3Keys(reference);
        const region =
          reference.region ??
          awsRegionOf(reference.endpoint) ??
          (yield* profileRegion(reference.profile)) ??
          machine.env.AWS_REGION ??
          machine.env.AWS_DEFAULT_REGION ??
          "us-east-1";
        const prefix = reference.prefix
          ? reference.prefix.replace(PREFIX_END_RE, "/")
          : "";
        const place: S3Place = {
          bucket: reference.bucket,
          ...(reference.endpoint !== undefined && {
            endpoint: reference.endpoint,
          }),
          prefix,
          region,
        };
        const at = new Date(yield* Clock.currentTimeMillis);
        const objects = yield* listObjects(place, keys, at, MOST_FILES).pipe(
          Effect.mapError((error) => failed(error.message))
        );
        const files = objects.flatMap((object) => {
          const key = object.key.slice(prefix.length);
          return object.key.startsWith(prefix) &&
            key !== "" &&
            !UNSAFE_KEY_RE.test(key)
            ? [{ ...object, file: key }]
            : [];
        });
        const bytes = files.reduce((sum, object) => sum + object.size, 0);
        if (bytes > MOST_BYTES) {
          return yield* failed(
            `Bucket ${reference.bucket} holds more than ${MOST_MEGABYTES} MB there: choose a folder in it`
          );
        }
        yield* fs
          .makeDirectory(into, { recursive: true })
          .pipe(Effect.mapError(() => failed("The copy could not be made")));
        yield* Effect.forEach(
          files,
          Effect.fnUntraced(
            function* (object) {
              const content = yield* getObject(
                place,
                object.key,
                keys,
                at
              ).pipe(Effect.mapError((error) => failed(error.message)));
              const file = path.join(into, object.file);
              yield* fs.makeDirectory(path.dirname(file), { recursive: true });
              yield* fs.writeFile(file, content);
            },
            Effect.mapError((error) =>
              error._tag === "CopyFailed"
                ? error
                : failed("The copy could not be written")
            )
          ),
          { concurrency: 8, discard: true }
        );
      });

      const writeState = (folder: string, state: KeptState) =>
        fs.makeDirectory(folder, { recursive: true }).pipe(
          Effect.andThen(
            writeAtomic(path.join(folder, STATE_FILE), JSON.stringify(state))
          ),
          // The copy is still read; only its row would not say when it was made.
          Effect.catch((error) =>
            log.log(
              "server",
              "warn",
              `a reference's copy state could not be kept: ${error.message}`
            )
          )
        );

      const refreshIn = Effect.fnUntraced(function* (
        folder: string,
        reference: CopyReference
      ) {
        const before = yield* readCopyState(fs, path, folder);
        const tried = new Date(yield* Clock.currentTimeMillis).toISOString();
        // Settings read from a file are told as they are: one a person could not have saved is
        // refused here, before git or a bucket is asked anything.
        const [problem] = copyProblems(reference);
        if (problem !== undefined) {
          const state: CopyState = {
            ...(before.at !== undefined && { at: before.at }),
            problem,
          };
          yield* writeState(folder, { ...state, tried });
          return state;
        }
        const next = path.join(folder, "next");
        const current = path.join(folder, COPY_DIR);
        const old = path.join(folder, "old");
        const made = yield* Effect.result(
          Effect.gen(function* () {
            yield* fs.remove(next, { force: true, recursive: true });
            yield* fs.makeDirectory(folder, { recursive: true });
            if (reference.storage === "git") {
              yield* gitCopy(reference, next);
            } else {
              yield* s3Copy(reference, next);
            }
            // The copy chats read is swapped whole: a chat reads the last one or this one.
            yield* fs.remove(old, { force: true, recursive: true });
            if (yield* fs.exists(current)) {
              yield* fs.rename(current, old);
            }
            yield* fs.rename(next, current);
            yield* fs.remove(old, { force: true, recursive: true });
          }).pipe(
            Effect.mapError((error) =>
              error._tag === "CopyFailed"
                ? error
                : failed(`The copy could not be made: ${error.message}`)
            )
          )
        );
        if (made._tag === "Failure") {
          // A half-made copy left behind is removed by the next refresh before it starts.
          yield* fs
            .remove(next, { force: true, recursive: true })
            .pipe(Effect.ignore);
          const state: CopyState = {
            ...(before.at !== undefined && { at: before.at }),
            problem: made.failure.message,
          };
          yield* writeState(folder, { ...state, tried });
          yield* log.log(
            "server",
            "warn",
            `reference ${reference.name} could not be refreshed: ${made.failure.message}`
          );
          return state;
        }
        yield* writeState(folder, { at: tried, tried });
        return { at: tried } satisfies CopyState;
      });

      const refresh = Effect.fn("ReferenceCopies.refresh")(function* (
        projectId: string | undefined,
        reference: CopyReference
      ) {
        const folder = copyFolder(path, userDir, projectId, reference);
        if (folder === undefined) {
          return { problem: "Save the project first" } satisfies CopyState;
        }
        return yield* lockOf(folder).withPermits(1)(
          refreshIn(folder, reference)
        );
      });

      const freshen = Effect.fn("ReferenceCopies.freshen")(function* (
        projectId: string | undefined,
        references: readonly CopyReference[]
      ) {
        const now = yield* Clock.currentTimeMillis;
        const stale = yield* Effect.filter(
          references.filter((reference) => reference.enabled),
          (reference) => {
            const folder = copyFolder(path, userDir, projectId, reference);
            return folder === undefined
              ? Effect.succeed(false)
              : Effect.map(readKept(fs, path, folder), (state) => {
                  const last = state.tried ?? state.at;
                  return (
                    last === undefined ||
                    now - Date.parse(last) > Duration.toMillis(STALE_AFTER)
                  );
                });
          }
        );
        yield* Effect.forEach(
          stale,
          (reference) => refresh(projectId, reference),
          { concurrency: 4, discard: true }
        );
        return stale.length > 0;
      });

      return ReferenceCopies.of({ freshen, refresh });
    })
  );
}
