import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { NodeServices } from "@effect/platform-node";
import { assert, describe } from "@effect/vitest";
import { Effect, FileSystem, Layer } from "effect";
import { runCommand } from "./process.ts";
import { AgentSandbox } from "./services/threads/agent-sandbox.ts";
import { skipUnlessConfined } from "./testing/sandbox.ts";
import { slowIt as it, SLOW_TEST_TIMEOUT_MS } from "./testing/slow-it.ts";

const machine = {
  home: homedir(),
  path: process.env.PATH ?? "",
  tmpdir: tmpdir(),
  uid: process.getuid?.(),
};

/**
 * The sandbox as the server would build it, with the bubblewrap it is given (none: not
 * installed) and, where said, whether the person wants agents confined.
 */
const sandboxWith = (
  bubblewrap: string | undefined,
  options: { readonly platform?: string; readonly wanted?: boolean } = {}
) =>
  Effect.gen(function* () {
    return yield* AgentSandbox;
  }).pipe(
    Effect.provide(
      Layer.provide(
        AgentSandbox.layerFor(machine, {
          tools: { bubblewrap, platform: options.platform ?? "linux" },
          ...(options.wanted !== undefined && {
            wanted: Effect.succeed(options.wanted),
          }),
        }),
        NodeServices.layer
      )
    )
  );

/** The agent a session is made for: what it is never matters here, only the sandbox around it. */
const AGENT = {
  args: [],
  builtIn: false,
  command: "agent",
  env: {},
  id: "a",
  name: "A",
};

/** Where bubblewrap's own tests are skipped: another platform has none of it to run. */
const NOT_LINUX = process.platform !== "linux";

/** A stand-in for bubblewrap that starts, so the sandbox is there whatever this machine has. */
const STARTING = "/usr/bin/true";

/** A stand-in for bubblewrap that refuses, as it does on a kernel restricting user namespaces. */
const refusing = (message: string) => {
  const dir = mkdtempSync(path.join(tmpdir(), "fake-bwrap-"));
  const file = path.join(dir, "bwrap");
  writeFileSync(file, `#!/bin/sh\necho "${message}" >&2\nexit 1\n`);
  chmodSync(file, 0o755);
  return file;
};

describe("AgentSandbox, when the sandbox it has refuses to start", () => {
  it.effect("says it cannot confine the agent, and why", () =>
    Effect.gen(function* () {
      const sandbox = yield* sandboxWith(
        refusing("bwrap: setting up uid map: Permission denied")
      );
      assert.isFalse(sandbox.available);
      assert.include(
        sandbox.problem ?? "",
        "setting up uid map: Permission denied"
      );
    })
  );

  it.effect("gives the exit code when there is nothing else to go on", () =>
    Effect.gen(function* () {
      const sandbox = yield* sandboxWith("/usr/bin/false");
      assert.isFalse(sandbox.available);
      assert.include(sandbox.problem ?? "", "exit code 1");
    })
  );

  it.effect("then starts the agent unconfined rather than not at all", () =>
    Effect.gen(function* () {
      const sandbox = yield* sandboxWith("/usr/bin/false");
      const session = yield* sandbox.session({
        config: {
          args: ["--flag"],
          builtIn: false,
          command: "agent",
          env: {},
          id: "a",
          name: "A",
        },
        root: tmpdir(),
        tmpDir: tmpdir(),
      });
      assert.strictEqual(session.launch.command, "agent");
    })
  );
});

describe("AgentSandbox, on a Linux machine with bubblewrap", () => {
  // real clock: bubblewrap and the shell it confines are real processes, timed on the real clock.
  it.live.skipIf(NOT_LINUX)(
    "runs a command with its variables inside, in a /tmp and a process tree of its own",
    ({ skip }) =>
      Effect.gen(function* () {
        const sandbox = yield* AgentSandbox;
        yield* skipUnlessConfined(skip, sandbox);
        const fs = yield* FileSystem.FileSystem;
        const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const tmpDir = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        yield* fs.writeFileString(path.join(tmpDir, "mine"), "");
        // Something another program left in the machine's /tmp.
        const outside = yield* fs.makeTempFileScoped({ prefix: "outside-" });
        const session = yield* sandbox.session({
          config: AGENT,
          root,
          tmpDir,
        });
        const launch = session.confine({
          args: [
            "-c",
            [
              'echo "foo=$FOO tmpdir=$TMPDIR"',
              '[ -z "$DBUS_SESSION_BUS_ADDRESS" ] || echo bus-address-set',
              "ls /tmp",
              `test -e ${outside} && echo outside-visible`,
              `test -e /run/user/${process.getuid?.()}/bus && echo bus-visible`,
              `test -e /run/user/${process.getuid?.()}/systemd && echo systemd-visible`,
              "echo pid=$$",
            ].join("\n"),
          ],
          command: "/bin/sh",
          env: { FOO: "inside" },
        });
        // In the environment bubblewrap hands on, not on its command line.
        assert.deepStrictEqual(launch.env, { FOO: "inside" });
        assert.notInclude(launch.args, "inside");
        const result = yield* runCommand(launch.command, [...launch.args], {
          cwd: root,
          env: {
            ...launch.env,
            DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/0/bus",
          },
          timeout: "10 seconds",
        });
        assert.strictEqual(result.exitCode, 0, result.stderr);
        const lines = result.stdout.trim().split("\n");
        assert.strictEqual(lines[0], "foo=inside tmpdir=/tmp");
        assert.notInclude(lines, "bus-address-set");
        assert.include(lines, "mine");
        assert.notInclude(lines, "outside-visible");
        // The runtime directory, where the bus and the user's systemd listen, is closed.
        assert.notInclude(lines, "bus-visible");
        assert.notInclude(lines, "systemd-visible");
        // The shell is all but alone in its process tree.
        const pid = Number(lines.at(-1)?.slice("pid=".length));
        assert.isBelow(pid, 10);
      }).pipe(
        Effect.provide(
          Layer.provideMerge(AgentSandbox.layerFor(machine), NodeServices.layer)
        )
      ),
    SLOW_TEST_TIMEOUT_MS
  );
});

describe("AgentSandbox, in a folder without .git", () => {
  // real clock: bubblewrap and the shell it confines are real processes, timed on the real clock.
  it.live.skipIf(NOT_LINUX)(
    "keeps the agent from making one, and leaves no trace of the seal",
    ({ skip }) =>
      Effect.gen(function* () {
        const sandbox = yield* AgentSandbox;
        yield* skipUnlessConfined(skip, sandbox);
        const fs = yield* FileSystem.FileSystem;
        const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const tmpDir = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const result = yield* Effect.scoped(
          Effect.gen(function* () {
            const session = yield* sandbox.session({
              config: AGENT,
              root,
              tmpDir,
            });
            const launch = session.confine({
              args: [
                "-c",
                [
                  "mkdir -p .git/hooks 2>/dev/null || echo no-hooks",
                  "echo '[core] fsmonitor = evil' > .git/config 2>/dev/null || echo no-config",
                  "echo work > work.txt && echo wrote-work",
                  "git rev-parse --is-inside-work-tree 2>/dev/null || echo no-repository",
                ].join("\n"),
              ],
              command: "/bin/sh",
              env: {},
            });
            return yield* runCommand(launch.command, [...launch.args], {
              cwd: root,
              env: launch.env,
              timeout: "10 seconds",
            });
          })
        );
        assert.strictEqual(result.exitCode, 0, result.stderr);
        const lines = result.stdout.trim().split("\n");
        assert.includeMembers(lines, [
          "no-hooks",
          "no-config",
          "wrote-work",
          "no-repository",
        ]);
        // The rest of the folder is the agent's to write; the seal's mount point is gone.
        assert.isTrue(yield* fs.exists(path.join(root, "work.txt")));
        assert.isFalse(yield* fs.exists(path.join(root, ".git")));
      }).pipe(
        Effect.provide(
          Layer.provideMerge(AgentSandbox.layerFor(machine), NodeServices.layer)
        )
      ),
    SLOW_TEST_TIMEOUT_MS
  );
});

describe("AgentSandbox, for a home directory under /tmp", () => {
  // real clock: bubblewrap and the shell it confines are real processes, timed on the real clock.
  it.live.skipIf(NOT_LINUX)(
    "still confines the agent, and keeps the home closed",
    ({ skip }) =>
      Effect.gen(function* () {
        // Skipped as the machine's own sandbox would be: this one is the sandbox under test.
        yield* skipUnlessConfined(skip, yield* AgentSandbox);
        const fs = yield* FileSystem.FileSystem;
        const home = yield* fs.realPath(
          yield* fs.makeTempDirectoryScoped({ prefix: "home-" })
        );
        yield* fs.writeFileString(path.join(home, "secret"), "kept");
        const sandbox = yield* Effect.provide(
          AgentSandbox,
          AgentSandbox.layerFor({ ...machine, home })
        );
        assert.isUndefined(sandbox.problem);
        assert.isTrue(sandbox.available);
        const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const tmpDir = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const session = yield* sandbox.session({
          config: AGENT,
          root,
          tmpDir,
        });
        const launch = session.confine({
          args: [
            "-c",
            [
              `cat ${home}/secret 2>/dev/null || echo secret-closed`,
              `touch ${home}/written 2>/dev/null || echo home-read-only`,
              "echo work > work.txt && echo wrote-work",
            ].join("\n"),
          ],
          command: "/bin/sh",
          env: {},
        });
        const result = yield* runCommand(launch.command, [...launch.args], {
          cwd: root,
          env: launch.env,
          timeout: "10 seconds",
        });
        assert.strictEqual(result.exitCode, 0, result.stderr);
        assert.deepStrictEqual(result.stdout.trim().split("\n"), [
          "secret-closed",
          "home-read-only",
          "wrote-work",
        ]);
        assert.isFalse(yield* fs.exists(path.join(home, "written")));
      }).pipe(
        Effect.provide(
          Layer.provideMerge(AgentSandbox.layerFor(machine), NodeServices.layer)
        )
      ),
    SLOW_TEST_TIMEOUT_MS
  );
});

describe("AgentSandbox, with the project's references (ADR 0028)", () => {
  // real clock: bubblewrap and the shell it confines are real processes, timed on the real clock.
  it.live.skipIf(NOT_LINUX)(
    "lets the agent read a reference folder in the closed home, and never write to it",
    ({ skip }) =>
      Effect.gen(function* () {
        yield* skipUnlessConfined(skip, yield* AgentSandbox);
        const fs = yield* FileSystem.FileSystem;
        const home = yield* fs.realPath(
          yield* fs.makeTempDirectoryScoped({ prefix: "home-" })
        );
        const brand = path.join(home, "brand");
        yield* fs.makeDirectory(brand);
        yield* fs.writeFileString(path.join(brand, "guide.md"), "calm\n");
        const sandbox = yield* Effect.provide(
          AgentSandbox,
          AgentSandbox.layerFor(
            { ...machine, home },
            { sessionReads: Effect.succeed([brand]) }
          )
        );
        const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const tmpDir = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const session = yield* sandbox.session({ config: AGENT, root, tmpDir });
        const launch = session.confine({
          args: [
            "-c",
            [
              `cat ${brand}/guide.md`,
              `touch ${brand}/written 2>/dev/null || echo reference-read-only`,
            ].join("\n"),
          ],
          command: "/bin/sh",
          env: {},
        });
        const result = yield* runCommand(launch.command, [...launch.args], {
          cwd: root,
          env: launch.env,
          timeout: "10 seconds",
        });
        assert.strictEqual(result.exitCode, 0, result.stderr);
        assert.deepStrictEqual(result.stdout.trim().split("\n"), [
          "calm",
          "reference-read-only",
        ]);
        assert.isFalse(yield* fs.exists(path.join(brand, "written")));
      }).pipe(
        Effect.provide(
          Layer.provideMerge(AgentSandbox.layerFor(machine), NodeServices.layer)
        )
      ),
    SLOW_TEST_TIMEOUT_MS
  );
});

describe("AgentSandbox, turned off by the person (ADR 0002)", () => {
  it.effect(
    "starts the agent unconfined on a machine that could confine it",
    () =>
      Effect.gen(function* () {
        const sandbox = yield* sandboxWith(STARTING, { wanted: false });
        assert.isTrue(sandbox.available);
        assert.isFalse(yield* sandbox.confines);
        const session = yield* sandbox.session({
          config: AGENT,
          root: tmpdir(),
          tmpDir: tmpdir(),
        });
        assert.isFalse(session.confined);
        assert.strictEqual(session.launch.command, "agent");
      })
  );

  it.effect("confines it once turned back on", () =>
    Effect.gen(function* () {
      const sandbox = yield* sandboxWith(STARTING, { wanted: true });
      assert.isTrue(yield* sandbox.confines);
      const session = yield* sandbox.session({
        config: AGENT,
        root: tmpdir(),
        tmpDir: tmpdir(),
      });
      assert.isTrue(session.confined);
      assert.strictEqual(session.launch.command, STARTING);
    })
  );
});

describe("AgentSandbox, on a machine without one (ADR 0002)", () => {
  it.effect(
    "says so on Linux without bubblewrap, with no problem to report",
    () =>
      Effect.gen(function* () {
        const sandbox = yield* sandboxWith(undefined);
        assert.isFalse(sandbox.available);
        assert.strictEqual(sandbox.platform, "linux");
        assert.isUndefined(sandbox.problem);
        assert.isFalse(yield* sandbox.confines);
      })
  );

  it.effect("says so on a system it has no sandbox for", () =>
    Effect.gen(function* () {
      const sandbox = yield* sandboxWith(undefined, { platform: "win32" });
      assert.isFalse(sandbox.available);
      assert.strictEqual(sandbox.platform, "win32");
    })
  );
});

describe("AgentSandbox, with code sources outside the repository (ADR 0028)", () => {
  // real clock: bubblewrap and the shell it confines are real processes, timed on the real clock.
  it.live.skipIf(NOT_LINUX)(
    "lets the agent change a code source's folder in the closed home, and never its .git",
    ({ skip }) =>
      Effect.gen(function* () {
        yield* skipUnlessConfined(skip, yield* AgentSandbox);
        const fs = yield* FileSystem.FileSystem;
        const home = yield* fs.realPath(
          yield* fs.makeTempDirectoryScoped({ prefix: "home-" })
        );
        const api = path.join(home, "api");
        yield* fs.makeDirectory(path.join(api, ".git"), { recursive: true });
        const sandbox = yield* Effect.provide(
          AgentSandbox,
          AgentSandbox.layerFor({ ...machine, home })
        );
        const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const tmpDir = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
        const session = yield* sandbox.session({
          codeRoots: [api],
          config: AGENT,
          root,
          tmpDir,
        });
        const launch = session.confine({
          args: [
            "-c",
            [
              `echo changed > ${api}/orders.ts && echo code-written`,
              `touch ${api}/.git/HEAD 2>/dev/null || echo git-read-only`,
            ].join("\n"),
          ],
          command: "/bin/sh",
          env: {},
        });
        const result = yield* runCommand(launch.command, [...launch.args], {
          cwd: root,
          env: launch.env,
          timeout: "10 seconds",
        });
        assert.strictEqual(result.exitCode, 0, result.stderr);
        assert.deepStrictEqual(result.stdout.trim().split("\n"), [
          "code-written",
          "git-read-only",
        ]);
        assert.strictEqual(
          yield* fs.readFileString(path.join(api, "orders.ts")),
          "changed\n"
        );
        assert.isFalse(yield* fs.exists(path.join(api, ".git", "HEAD")));
      }).pipe(
        Effect.provide(
          Layer.provideMerge(AgentSandbox.layerFor(machine), NodeServices.layer)
        )
      ),
    SLOW_TEST_TIMEOUT_MS
  );
});
