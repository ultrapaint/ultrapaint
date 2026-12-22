import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import type { Settings } from "@ultrapaint/contracts/settings";
import {
  type GitReference,
  REPOSITORY_CODE,
  type Reference,
  type S3Reference,
} from "@ultrapaint/contracts/sources";
import { Effect, FileSystem, Layer } from "effect";
import { TestClock } from "effect/testing";
import { AppLog } from "./app-log.ts";
import { ServerConfig, type StorageTarget } from "./config.ts";
import { EventBus } from "./events.ts";
import { runCommand } from "./process.ts";
import { ReferenceCopies } from "./services/reference-copies.ts";
import { SecretStore } from "./services/secret-store.ts";
import { SettingsService } from "./services/settings.ts";
import { Storage } from "./services/storage.ts";
import { REAL_CLOCK_TIMEOUT_MS } from "./testing/each-test.ts";
import { makeRepository } from "./testing/harness.ts";

const tempDir = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
});

/** The settings of the project whose file is in `repo`, for the person whose folder is `userDir`. */
const settingsOf = (repo: string, userDir: string) => {
  const storage: StorageTarget = {
    configPath: `${repo}/ultrapaint.config.json`,
    mode: "file",
    stateDir: `${repo}/.ultrapaint`,
  };
  return SettingsService.layer.pipe(
    Layer.provideMerge(ReferenceCopies.layer),
    Layer.provideMerge(SecretStore.layer),
    Layer.provideMerge(Storage.layer),
    Layer.provideMerge(AppLog.layer),
    Layer.provide(EventBus.layer),
    Layer.provide(
      ServerConfig.layerTest({
        cwd: repo,
        machine: { env: {}, home: userDir },
        storage,
        userDir,
      })
    )
  );
};

const withReferences = (
  repo: string,
  references: readonly Reference[]
): Settings => ({
  code: [REPOSITORY_CODE],
  designsDir: "designs",
  references,
  repoPath: repo,
});

const git = (cwd: string, ...args: string[]) =>
  runCommand("git", args, { cwd });

/** A repository of brand guidelines: `brand/` holds them, `drafts/` what is not ready. */
const BRAND_FOLDER_RE = /\/brand$/;
const SIGNED_WITH_KEYS_RE =
  /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/us-east-1\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/;
const SIGNED_WITH_PROFILE_RE =
  /^AWS4-HMAC-SHA256 Credential=AKIDPROFILE\/\d{8}\/eu-central-2\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date;x-amz-security-token, /;

const brandRepository = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const remote = yield* makeRepository;
  yield* fs.makeDirectory(`${remote}/brand`);
  yield* fs.makeDirectory(`${remote}/drafts`);
  yield* fs.writeFileString(`${remote}/brand/colors.md`, "Ink is #14161a.");
  yield* fs.writeFileString(`${remote}/drafts/later.md`, "Not yet.");
  yield* git(remote, "add", ".");
  yield* git(remote, "commit", "-q", "-m", "brand");
  return remote;
});

const brand = (
  remote: string,
  extra?: Partial<GitReference>
): GitReference => ({
  enabled: true,
  name: "brand",
  path: "brand",
  purpose: "The brand's colours and type.",
  remote,
  storage: "git",
  ...extra,
});

/** What a test does with the settings service of `repo`'s project, for the person in `userDir`. */
const withSettings = <A, E, R>(
  repo: string,
  userDir: string,
  body: (service: SettingsService["Service"]) => Effect.Effect<A, E, R>
) =>
  Effect.scoped(
    Effect.flatMap(SettingsService, body).pipe(
      Effect.provide(settingsOf(repo, userDir))
    )
  );

/** What a test does with the copies of the project whose file is in `repo`. */
const withCopies = <A, E, R>(
  repo: string,
  userDir: string,
  body: (copies: ReferenceCopies["Service"]) => Effect.Effect<A, E, R>
) =>
  Effect.scoped(
    Effect.flatMap(ReferenceCopies, body).pipe(
      Effect.provide(settingsOf(repo, userDir))
    )
  );

/** The copy state the settings tell of their first reference. */
const copyOf = (settings: Settings | null) => {
  const reference = settings?.references[0];
  return reference !== undefined && "copy" in reference
    ? reference.copy
    : undefined;
};

describe("git references (ADR 0028)", () => {
  it.effect(
    "copies a repository's folder for chats to read, and nothing else of it",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const remote = yield* brandRepository;
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const { readable, settings, state } = yield* withSettings(
          repo,
          mine,
          (service) =>
            Effect.gen(function* () {
              const set = yield* service.set(
                withReferences(repo, [brand(remote)])
              );
              assert.deepStrictEqual(set.problems, []);
              const refreshed = yield* service.refreshReference("brand");
              return {
                readable: yield* service.readableReferences,
                settings: yield* service.get,
                state: refreshed,
              };
            })
        );
        assert.isUndefined(state.problem);
        assert.isString(state.at);
        assert.deepStrictEqual(copyOf(settings), state);
        const [folder] = readable;
        assert.strictEqual(readable.length, 1);
        assert.isTrue(folder?.path.startsWith(`${mine}/projects/`));
        assert.isTrue(folder?.path.endsWith("/copy/brand"));
        assert.strictEqual(folder?.purpose, "The brand's colours and type.");
        assert.strictEqual(
          yield* fs.readFileString(`${folder?.path}/colors.md`),
          "Ink is #14161a."
        );
        // Only the folder it names, and none of git's own files.
        const copy = folder?.path.replace(BRAND_FOLDER_RE, "") ?? "";
        assert.isFalse(yield* fs.exists(`${copy}/drafts`));
        assert.isFalse(yield* fs.exists(`${copy}/.git`));
        // The copy is the person's: the project's file names the repository, never the copy.
        const kept = yield* fs.readFileString(`${repo}/ultrapaint.config.json`);
        assert.notInclude(kept, "copy");
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "takes the repository's new commits on Refresh",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const remote = yield* brandRepository;
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const readable = yield* withSettings(repo, mine, (service) =>
          Effect.gen(function* () {
            yield* service.set(withReferences(repo, [brand(remote)]));
            yield* service.refreshReference("brand");
            yield* fs.writeFileString(`${remote}/brand/type.md`, "Inter.");
            yield* git(remote, "add", ".");
            yield* git(remote, "commit", "-q", "-m", "type");
            yield* service.refreshReference("brand");
            return yield* service.readableReferences;
          })
        );
        assert.strictEqual(
          yield* fs.readFileString(`${readable[0]?.path}/type.md`),
          "Inter."
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "keeps the last copy when a refresh fails, and says why",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const remote = yield* brandRepository;
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const { first, readable, second, settings } = yield* withSettings(
          repo,
          mine,
          (service) =>
            Effect.gen(function* () {
              yield* service.set(withReferences(repo, [brand(remote)]));
              const made = yield* service.refreshReference("brand");
              yield* fs.rename(remote, `${remote}-gone`);
              const failed = yield* service.refreshReference("brand");
              return {
                first: made,
                readable: yield* service.readableReferences,
                second: failed,
                settings: yield* service.get,
              };
            })
        );
        assert.strictEqual(second.at, first.at);
        assert.include(second.problem ?? "", `Git could not copy ${remote}`);
        assert.deepStrictEqual(copyOf(settings), second);
        assert.strictEqual(
          yield* fs.readFileString(`${readable[0]?.path}/colors.md`),
          "Ink is #14161a."
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "says so when the repository has no such folder",
    () =>
      Effect.gen(function* () {
        const remote = yield* brandRepository;
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const { readable, state } = yield* withSettings(repo, mine, (service) =>
          Effect.gen(function* () {
            yield* service.set(
              withReferences(repo, [brand(remote, { path: "guides" })])
            );
            const tried = yield* service.refreshReference("brand");
            return {
              readable: yield* service.readableReferences,
              state: tried,
            };
          })
        );
        assert.strictEqual(state.problem, `${remote} has no folder guides`);
        assert.isUndefined(state.at);
        assert.deepStrictEqual(readable, []);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "copies the references that are on and were never copied, as a chat starts",
    () =>
      Effect.gen(function* () {
        const remote = yield* brandRepository;
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const readable = yield* withSettings(repo, mine, (service) =>
          Effect.gen(function* () {
            yield* service.set(
              withReferences(repo, [
                brand(remote),
                brand(remote, { enabled: false, name: "off", path: "drafts" }),
              ])
            );
            yield* service.freshen;
            return yield* service.readableReferences;
          })
        );
        assert.deepStrictEqual(
          readable.map((folder) => folder.path.endsWith("/copy/brand")),
          [true]
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "copies again before a chat only once the copy is an hour old",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const remote = yield* brandRepository;
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const typeIn = (readable: readonly { path: string }[]) =>
          fs.exists(`${readable[0]?.path}/type.md`);
        const { early, late } = yield* withSettings(repo, mine, (service) =>
          Effect.gen(function* () {
            yield* service.set(withReferences(repo, [brand(remote)]));
            yield* service.freshen;
            yield* fs.writeFileString(`${remote}/brand/type.md`, "Inter.");
            yield* git(remote, "add", ".");
            yield* git(remote, "commit", "-q", "-m", "type");
            yield* TestClock.adjust("59 minutes");
            yield* service.freshen;
            const before = yield* typeIn(yield* service.readableReferences);
            yield* TestClock.adjust("2 minutes");
            yield* service.freshen;
            return {
              early: before,
              late: yield* typeIn(yield* service.readableReferences),
            };
          })
        );
        assert.isFalse(early);
        assert.isTrue(late);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses a remote that carries a key in its address",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const result = yield* withSettings(repo, mine, (service) =>
          service.validate(
            withReferences(repo, [
              brand("https://me:ghp_0123@github.com/acme/brand.git"),
            ])
          )
        );
        assert.deepStrictEqual(result.problems, [
          "Repository brand has a key in its address: remove it, and sign in to git instead",
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses a folder outside the repository",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const result = yield* withSettings(repo, mine, (service) =>
          service.validate(
            withReferences(repo, [brand("acme/brand", { path: "../home" })])
          )
        );
        assert.deepStrictEqual(result.problems, [
          "Repository brand folder must be inside it: ../home",
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "never copies a reference a settings file holds wrong, and says why",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const state = yield* withCopies(repo, mine, (copies) =>
          copies.refresh(
            "p_1",
            brand("https://me:ghp_0123@github.com/acme/brand.git")
          )
        );
        assert.deepStrictEqual(state, {
          problem:
            "Repository brand has a key in its address: remove it, and sign in to git instead",
        });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses a remote git could not clone from",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const result = yield* withSettings(repo, mine, (service) =>
          service.validate(
            withReferences(repo, [
              brand("brand guidelines", { path: undefined }),
            ])
          )
        );
        assert.deepStrictEqual(result.problems, [
          "Repository brand must be owner/name, an https://, ssh:// or git@ address, or a path",
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );
});

/** What the fake storage was asked, and what it holds. */
interface FakeBucket {
  readonly asked: IncomingMessage[];
  readonly endpoint: string;
}

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
};

/**
 * An S3-compatible storage on this computer holding `objects` in bucket `brand-assets`, listing
 * one object a page so that every page is read.
 */
const fakeStorage = (objects: Readonly<Record<string, string>>) =>
  Effect.acquireRelease(
    Effect.promise(
      () =>
        new Promise<FakeBucket & { close: () => void }>((resolve) => {
          const asked: IncomingMessage[] = [];
          const server = createServer((request, response) => {
            asked.push(request);
            const url = new URL(request.url ?? "/", "http://storage");
            if (!url.pathname.startsWith("/brand-assets/")) {
              response
                .writeHead(404)
                .end("<Error><Code>NoSuchBucket</Code></Error>");
              return;
            }
            if (url.searchParams.get("list-type") === "2") {
              const prefix = url.searchParams.get("prefix") ?? "";
              const keys = Object.keys(objects).filter((name) =>
                name.startsWith(prefix)
              );
              const from = Number(
                url.searchParams.get("continuation-token") ?? 0
              );
              const key = keys[from];
              const more = from + 1 < keys.length;
              const escaped = (key ?? "").replace(
                /[&<>]/g,
                (c) => XML_ESCAPES[c] ?? c
              );
              response
                .writeHead(200, { "content-type": "application/xml" })
                .end(
                  `<ListBucketResult>${
                    key === undefined
                      ? ""
                      : `<Contents><Key>${escaped}</Key><Size>${objects[key]?.length}</Size></Contents>`
                  }<IsTruncated>${more}</IsTruncated>${
                    more
                      ? `<NextContinuationToken>${from + 1}</NextContinuationToken>`
                      : ""
                  }</ListBucketResult>`
                );
              return;
            }
            const key = decodeURIComponent(
              url.pathname.slice("/brand-assets/".length)
            );
            const body = objects[key];
            if (body === undefined) {
              response
                .writeHead(404)
                .end("<Error><Code>NoSuchKey</Code></Error>");
              return;
            }
            response.writeHead(200).end(body);
          });
          server.listen(0, "127.0.0.1", () => {
            const { port } = server.address() as AddressInfo;
            resolve({
              asked,
              close: () => server.close(),
              endpoint: `http://127.0.0.1:${port}`,
            });
          });
        })
    ),
    (fake) => Effect.sync(fake.close)
  );

const assets = (
  endpoint: string,
  extra?: Partial<S3Reference>
): S3Reference => ({
  bucket: "brand-assets",
  enabled: true,
  endpoint,
  name: "assets",
  prefix: "guides",
  purpose: "Logos and photography.",
  storage: "s3",
  ...extra,
});

const GUIDES = {
  "guides/../escape.md": "Out of the copy.",
  "guides/logo & mark.md": "Keep clear space.",
  "guides/photo/people.md": "Daylight only.",
  "other/secret.md": "Not in the folder.",
};

describe("S3 references (ADR 0028)", () => {
  it.effect(
    "copies a bucket's folder with the person's keys, signed, for chats to read",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const fake = yield* fakeStorage(GUIDES);
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const { readable, state } = yield* withSettings(repo, mine, (service) =>
          Effect.gen(function* () {
            const set = yield* service.set(
              withReferences(repo, [
                assets(fake.endpoint, {
                  secrets: [
                    { name: "AWS_ACCESS_KEY_ID", value: "AKIDEXAMPLE" },
                    {
                      name: "AWS_SECRET_ACCESS_KEY",
                      value: "wJalrXUtnFEMI/K7MDENG",
                    },
                  ],
                }),
              ])
            );
            assert.deepStrictEqual(set.problems, []);
            const tried = yield* service.refreshReference("assets");
            return {
              readable: yield* service.readableReferences,
              state: tried,
            };
          })
        );
        assert.isUndefined(state.problem);
        const folder = readable[0]?.path ?? "";
        assert.strictEqual(
          yield* fs.readFileString(`${folder}/logo & mark.md`),
          "Keep clear space."
        );
        assert.strictEqual(
          yield* fs.readFileString(`${folder}/photo/people.md`),
          "Daylight only."
        );
        assert.isFalse(yield* fs.exists(`${folder}/../escape.md`));
        assert.isFalse(yield* fs.exists(`${folder}/secret.md`));
        // Every request carries the person's key id, signed; the secret itself never travels.
        assert.isAbove(fake.asked.length, 2);
        for (const request of fake.asked) {
          assert.match(
            request.headers.authorization ?? "",
            SIGNED_WITH_KEYS_RE
          );
          assert.notInclude(JSON.stringify(request.headers), "wJalrXUtnFEMI");
        }
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "reads a bucket with the person's AWS profile and its region",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const fake = yield* fakeStorage(GUIDES);
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        yield* fs.makeDirectory(`${mine}/.aws`);
        yield* fs.writeFileString(
          `${mine}/.aws/credentials`,
          "[default]\naws_access_key_id = AKIDDEFAULT\naws_secret_access_key = other\n\n[design]\naws_access_key_id = AKIDPROFILE\naws_secret_access_key = profile-secret\naws_session_token = session-token\n"
        );
        yield* fs.writeFileString(
          `${mine}/.aws/config`,
          "[profile design]\nregion = eu-central-2\n"
        );
        const state = yield* withSettings(repo, mine, (service) =>
          Effect.gen(function* () {
            yield* service.set(
              withReferences(repo, [
                assets(fake.endpoint, { profile: "design" }),
              ])
            );
            return yield* service.refreshReference("assets");
          })
        );
        assert.isUndefined(state.problem);
        const [first] = fake.asked;
        assert.match(
          first?.headers.authorization ?? "",
          SIGNED_WITH_PROFILE_RE
        );
        assert.strictEqual(
          first?.headers["x-amz-security-token"],
          "session-token"
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "says what the storage answered when the bucket cannot be read",
    () =>
      Effect.gen(function* () {
        const fake = yield* fakeStorage(GUIDES);
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const state = yield* withSettings(repo, mine, (service) =>
          Effect.gen(function* () {
            yield* service.set(
              withReferences(repo, [
                assets(fake.endpoint, { bucket: "not-there" }),
              ])
            );
            return yield* service.refreshReference("assets");
          })
        );
        assert.strictEqual(
          state.problem,
          "Bucket not-there answered 404 NoSuchBucket"
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "shares a bucket and asks each teammate for their own keys",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const theirs = yield* tempDir;
        yield* withSettings(repo, mine, (service) =>
          service.set(
            withReferences(repo, [
              assets("https://storage.example.com", {
                secrets: [
                  { name: "AWS_ACCESS_KEY_ID", value: "AKIDMINE" },
                  { name: "AWS_SECRET_ACCESS_KEY", value: "mine-secret" },
                ],
                shared: true,
              }),
            ])
          )
        );
        const kept = yield* fs.readFileString(`${repo}/ultrapaint.config.json`);
        assert.notInclude(kept, "mine-secret");
        assert.notInclude(kept, "AKIDMINE");
        const told = yield* withSettings(
          repo,
          theirs,
          (service) => service.get
        );
        const bucket = told?.references[0];
        assert.strictEqual(bucket?.storage, "s3");
        assert.deepStrictEqual(
          bucket?.storage === "s3"
            ? [
                bucket.shared,
                ...(bucket.secrets ?? []).map((entry) => entry.set),
              ]
            : [],
          [true, false, false]
        );
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  /** The problems the settings of `repo` would have with `references`. */
  const problemsWith = (references: readonly Reference[]) =>
    Effect.gen(function* () {
      const repo = yield* makeRepository;
      const mine = yield* tempDir;
      const result = yield* withSettings(repo, mine, (service) =>
        service.validate(withReferences(repo, references))
      );
      return result.problems;
    });

  it.effect(
    "refuses a shared bucket read with one person's profile",
    () =>
      Effect.gen(function* () {
        const problems = yield* problemsWith([
          assets("https://storage.example.com", {
            profile: "design",
            shared: true,
          }),
        ]);
        assert.deepStrictEqual(problems, [
          "Bucket assets is shared: each person keeps their own keys",
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses a bucket name S3 would not take",
    () =>
      Effect.gen(function* () {
        const problems = yield* problemsWith([
          assets("https://storage.example.com", { bucket: "Brand_Assets" }),
        ]);
        assert.deepStrictEqual(problems, [
          'Bucket assets must be named in lower-case letters, digits, "." or "-": Brand_Assets',
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "refuses keys sent in the clear to another computer",
    () =>
      Effect.gen(function* () {
        const problems = yield* problemsWith([
          assets("http://storage.example.com", { profile: "design" }),
        ]);
        assert.deepStrictEqual(problems, [
          "Bucket assets would send your key in the clear: its endpoint on another computer must start with https://",
        ]);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "never sends keys in the clear a settings file asks for",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const state = yield* withCopies(repo, mine, (copies) =>
          copies.refresh(
            "p_1",
            assets("http://storage.example.com", { profile: "design" })
          )
        );
        assert.deepStrictEqual(state, {
          problem:
            "Bucket assets would send your key in the clear: its endpoint on another computer must start with https://",
        });
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );

  it.effect(
    "tells a teammate a shared bucket needs their keys before it is copied",
    () =>
      Effect.gen(function* () {
        const repo = yield* makeRepository;
        const mine = yield* tempDir;
        const theirs = yield* tempDir;
        yield* withSettings(repo, mine, (service) =>
          service.set(
            withReferences(repo, [
              assets("https://storage.example.com", {
                secrets: [
                  { name: "AWS_ACCESS_KEY_ID", value: "AKIDMINE" },
                  { name: "AWS_SECRET_ACCESS_KEY", value: "mine-secret" },
                ],
                shared: true,
              }),
            ])
          )
        );
        const { readable, state } = yield* withSettings(
          repo,
          theirs,
          (service) =>
            Effect.gen(function* () {
              const tried = yield* service.refreshReference("assets");
              return {
                readable: yield* service.readableReferences,
                state: tried,
              };
            })
        );
        assert.deepStrictEqual(state, {
          problem: "Needs your AWS_ACCESS_KEY_ID",
        });
        assert.deepStrictEqual(readable, []);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
    REAL_CLOCK_TIMEOUT_MS
  );
});
