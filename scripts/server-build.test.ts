/**
 * The server's build and the package made of it. The build ships the design skill, from the
 * release the server pins, beside its bundle (ADR 0022); the package's command (`packed.ts`) is
 * that server in its own process, serving the editor's build and opening the browser on it
 * (ADR 0005). Run with Node's own runner. It takes a few seconds: it runs the whole build once, as
 * nothing short of it copies the skill or splits the bundle.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  appendFileSync,
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { after, before, type TestContext, test } from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");

/** The pinned skill's folder, as the server's workspace installed it. */
const PINNED = path.join(
  path.dirname(
    createRequire(path.join(ROOT, "apps/server/package.json")).resolve(
      "@ultrapaint/skills/package.json"
    )
  ),
  "skills/ultrapaint"
);

const { version } = JSON.parse(
  readFileSync(path.join(ROOT, "package.json"), "utf8")
) as { version: string };

/** A package as `pack.ts` lays it out, with a page in place of the editor. */
const pack = mkdtempSync(path.join(tmpdir(), "ultrapaint-build-"));
const outdir = path.join(pack, "server");
const command = path.join(pack, "cli.ts");
const PAGE = "<title>the editor's build</title>";
const NO_SUCH_FLAG = /unrecognized flag/i;
const NO_MCP = /has no ultrapaint mcp for/;
const PNGS_OFF = /^PNGs are off\./;
const NO_SOURCES = /--dev runs a checkout's sources/;
const state = path.join(pack, "state");
const bin = path.join(pack, "bin");
const project = path.join(pack, "project");

/** The addresses the browser was opened on, each answered by the test that waits for one. */
const opened = createServer((request, response) => {
  opened.emit("opened", new URL(request.url ?? "", "http://x").searchParams);
  response.end();
});

/** The command's environment: a state folder of its own, and a browser that tells the test instead. */
const environment = () => ({
  HOME: pack,
  OPENED: `http://127.0.0.1:${(opened.address() as AddressInfo).port}/`,
  PATH: `${bin}${path.delimiter}${process.env.PATH}`,
  XDG_STATE_HOME: state,
});

/** The relay for this system, as the build puts it beside the bundle. */
const relay = path.join(
  outdir,
  "relay",
  `${process.platform}-${process.arch}`,
  "ultrapaint-relay"
);

/** A test that starts the command: capped, so that one that never answers fails instead. */
const CAPPED = { timeout: 30_000 };

/** The next address the browser is opened on. */
const nextOpened = async (signal: AbortSignal) => {
  const [asked] = (await once(opened, "opened", { signal })) as [
    URLSearchParams,
  ];
  return asked.get("url") ?? "";
};

/** Starts the command in the project, until the test ends. */
const start = (t: TestContext, ...args: readonly string[]) => {
  const child = spawn(
    process.execPath,
    [command, "--port", "0", "--no-discovery", ...args],
    { cwd: project, env: environment(), stdio: ["ignore", "pipe", "ignore"] }
  );
  const said: string[] = [];
  const lines = createInterface(child.stdout);
  lines.on("line", (line) => said.push(line));
  const speaks = once(lines, "line");
  // Closed rather than exited: its last line has been read by then.
  const exited = once(child, "close");
  const stop = async () => {
    child.kill("SIGINT");
    await exited;
  };
  t.after(stop);
  return { child, exited, said, speaks, stop };
};

/** Starts the command on a home of its own and waits for the browser it opens. */
const startOpened = async (t: TestContext, home: string) => {
  const shown = nextOpened(t.signal);
  const server = start(t, "--home", home);
  const [url] = await Promise.all([shown, server.speaks]);
  return { ...server, url };
};

before(async () => {
  execFileSync(
    process.execPath,
    [path.join(ROOT, "apps/server/scripts/build.ts"), "--outdir", outdir],
    { stdio: "pipe" }
  );
  cpSync(path.join(ROOT, "scripts/packed.ts"), command);
  cpSync(
    path.join(ROOT, "scripts/command-line.ts"),
    path.join(pack, "command-line.ts")
  );
  for (const dir of [bin, project, path.join(pack, "web")]) {
    mkdirSync(dir);
  }
  writeFileSync(path.join(pack, "web", "index.html"), PAGE);
  for (const opener of ["open", "xdg-open"]) {
    writeFileSync(
      path.join(bin, opener),
      `#!${process.execPath}\nfetch(process.env.OPENED + "?url=" + encodeURIComponent(process.argv[2]));\n`
    );
    chmodSync(path.join(bin, opener), 0o755);
  }
  opened.listen(0, "127.0.0.1");
  await once(opened, "listening");
});

after(() => {
  opened.close();
  rmSync(pack, { force: true, recursive: true });
});

test("the server's build copies the pinned design skill, its licence and the editor's references beside the bundle", () => {
  assert.ok(existsSync(path.join(outdir, "bin.mjs")));
  assert.equal(
    readFileSync(path.join(outdir, "skills/ultrapaint/SKILL.md"), "utf8"),
    readFileSync(path.join(PINNED, "SKILL.md"), "utf8")
  );
  assert.equal(
    readFileSync(path.join(outdir, "skills/ultrapaint/LICENSE"), "utf8"),
    readFileSync(path.join(PINNED, "LICENSE"), "utf8")
  );
  assert.ok(existsSync(path.join(outdir, "skills/editor/system/figma.md")));
});

test("the server's build has jq beside the bundle with the licences of the release it is", () => {
  assert.ok(existsSync(path.join(outdir, "jq.wasm")));
  const { dependencies } = JSON.parse(
    readFileSync(path.join(ROOT, "apps/server/package.json"), "utf8")
  ) as { dependencies: { "jq-wasm": string } };
  const [, release] = dependencies["jq-wasm"].split("-jq-");
  const licences = readFileSync(path.join(outdir, "jq.LICENSES.txt"), "utf8");
  for (const said of ["Owen Ou", `jq ${release},`, "Oniguruma LICENSE"]) {
    assert.ok(licences.includes(said), said);
  }
});

test("the package's command answers --version, and refuses --dev, which needs a checkout's sources", () => {
  const run = (...args: readonly string[]) =>
    spawnSync(process.execPath, [command, ...args], {
      ...CAPPED,
      cwd: project,
      encoding: "utf8",
      env: environment(),
    });
  const asked = run("--version");
  assert.equal(asked.status, 0);
  assert.match(asked.stdout, new RegExp(`v${version.replaceAll(".", "\\.")}`));
  const dev = run("--dev");
  assert.equal(dev.status, 1);
  assert.match(dev.stderr, NO_SOURCES);
});

/** What the build's relay needs, on a machine with no cargo to build it. */
const NEEDS_RELAY = "no cargo here to build the relay";

/** Starts the package's `mcp` until the test ends, and asks it one thing. */
const askMcp = async (
  t: TestContext,
  env: Readonly<Record<string, string | undefined>>,
  asked: { readonly method: string; readonly params?: object }
) => {
  const child = spawn(process.execPath, [command, "mcp"], {
    cwd: project,
    env,
    stdio: ["pipe", "pipe", "ignore"],
  });
  const exited = once(child, "close");
  t.after(async () => {
    child.kill();
    await exited;
  });
  const answered = once(createInterface(child.stdout), "line");
  child.stdin.write(`${JSON.stringify({ id: 1, jsonrpc: "2.0", ...asked })}\n`);
  const [line] = (await answered) as [string];
  const { result } = JSON.parse(line) as { result: unknown };
  return { child, exited, result };
};

test(
  "the package's mcp is the relay, in the process the agent started, and answers it",
  CAPPED,
  async (t) => {
    if (!existsSync(relay)) {
      t.skip(NEEDS_RELAY);
      return;
    }
    const asked = await askMcp(t, environment(), {
      method: "initialize",
      params: {
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
        protocolVersion: "2025-06-18",
      },
    });
    const { child, exited } = asked;
    const result = asked.result as {
      serverInfo: { name: string; version: string };
    };
    assert.equal(result.serverInfo.name, "ultrapaint");
    assert.equal(result.serverInfo.version, version);
    // Nothing of Node is left in it.
    if (process.platform === "linux") {
      assert.equal(readlinkSync(`/proc/${child.pid}/exe`), relay);
    }
    child.stdin.end();
    assert.deepEqual(await exited, [0, null]);
  }
);

test(
  "the package's mcp answers about the skill folder ULTRAPAINT_SKILL_DIR names",
  CAPPED,
  async (t) => {
    if (!existsSync(relay)) {
      t.skip(NEEDS_RELAY);
      return;
    }
    const own = path.join(pack, "own-skill");
    cpSync(PINNED, own, { recursive: true });
    const said = "A line of the person's own.";
    appendFileSync(path.join(own, "SKILL.md"), `\n${said}\n`);
    const { result } = await askMcp(
      t,
      { ...environment(), ULTRAPAINT_SKILL_DIR: own },
      {
        method: "resources/read",
        params: { uri: "skill://ultrapaint/SKILL.md" },
      }
    );
    const { contents } = result as { contents: { text: string }[] };
    assert.ok(contents[0]?.text.includes(said));
  }
);

test(
  "the package's mcp in an AppImage runs a copy that stays when the image goes",
  CAPPED,
  async (t) => {
    if (!existsSync(relay)) {
      t.skip(NEEDS_RELAY);
      return;
    }
    // Linux alone has AppImages, and a way to see which program a process is.
    if (process.platform !== "linux") {
      t.skip("no AppImage here");
      return;
    }
    const { child, result } = await askMcp(
      t,
      { ...environment(), APPDIR: pack },
      { method: "ping" }
    );
    assert.deepEqual(result, {});
    const program = readlinkSync(`/proc/${child.pid}/exe`);
    assert.ok(program.startsWith(path.join(state, "ultrapaint", "relay")));
    assert.deepEqual(readFileSync(program), readFileSync(relay));
  }
);

/** A program each that runs, and what it gives; the page's own id alone comes from the designs. */
const FILTERS = [
  [".root.id", '"root"'],
  ["$ENV.HOME", '"/home/web_user"'],
] as const;
/**
 * Those that are refused, and how: the machine's files, memory and time are not a filter's. The
 * last takes the five seconds it is ended after.
 */
const REFUSED_FILTERS = [
  // The page itself, a file that is there: jq adds the ".json" to a module's name.
  [
    `import "home.page" as $x {search: "${project}/designs"}; $x`,
    "module not found",
  ],
  ["[range(1e12)]", "cannot allocate memory"],
  ["range(1e15) | debug", "ran longer than 5 seconds"],
] as const;

test(
  "an agent's filter runs from the package, on the designs and nothing else",
  CAPPED,
  async (t) => {
    if (!existsSync(relay)) {
      t.skip(NEEDS_RELAY);
      return;
    }
    const config = path.join(project, "ultrapaint.config.json");
    const designs = path.join(project, "designs");
    t.after(() => {
      rmSync(config);
      rmSync(designs, { recursive: true });
    });
    writeFileSync(config, '{"designsDir":"designs"}');
    mkdirSync(designs);
    writeFileSync(
      path.join(designs, "home.page.json"),
      '{"root":{"children":[],"id":"root","type":"page"},"version":1}'
    );
    const shown = nextOpened(t.signal);
    start(t);
    await shown;
    const filtered = async (filter: string) => {
      const { result } = await askMcp(t, environment(), {
        method: "tools/call",
        params: {
          _meta: {
            "io.modelcontextprotocol/clientCapabilities": {},
            "io.modelcontextprotocol/clientInfo": { name: "t", version: "1" },
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          },
          arguments: { cwd: project, filter, route: "/home" },
          name: "read_page",
        },
      });
      const { content } = result as { content: { text: string }[] };
      return content[0]?.text ?? "";
    };
    await Promise.all([
      ...FILTERS.map(async ([filter, gives]) =>
        assert.equal((await filtered(filter)).split("\n")[1], gives)
      ),
      ...REFUSED_FILTERS.map(async ([filter, why]) => {
        const said = await filtered(filter);
        assert.ok(said.includes(why), `${filter}: ${said}`);
      }),
    ]);
  }
);

test(
  "the package's pngs answers with no editor open, from a server it starts, and opens none",
  CAPPED,
  (t) => {
    if (!existsSync(relay)) {
      t.skip(NEEDS_RELAY);
      return;
    }
    const config = path.join(project, "ultrapaint.config.json");
    t.after(() => rmSync(config));
    writeFileSync(config, '{"designsDir":"designs"}');
    const asked = spawnSync(process.execPath, [command, "pngs"], {
      ...CAPPED,
      cwd: project,
      encoding: "utf8",
      env: environment(),
    });
    assert.equal(asked.status, 0, asked.stderr);
    assert.match(asked.stdout, PNGS_OFF);
    assert.equal(readFileSync(config, "utf8"), '{"designsDir":"designs"}');
  }
);

test("the package's mcp says when the build has none for the system", () => {
  const aside = path.join(pack, "relay-aside");
  const relays = path.join(outdir, "relay");
  const built = existsSync(relays);
  if (built) {
    renameSync(relays, aside);
  }
  try {
    const asked = spawnSync(process.execPath, [command, "mcp"], {
      ...CAPPED,
      cwd: project,
      encoding: "utf8",
      env: environment(),
    });
    assert.equal(asked.status, 1);
    assert.match(asked.stderr, NO_MCP);
  } finally {
    if (built) {
      renameSync(aside, relays);
    }
  }
});

test("a subcommand of the package's command takes no notice of --no-open", () => {
  const asked = spawnSync(process.execPath, [command, "inspect", "--no-open"], {
    ...CAPPED,
    cwd: project,
    encoding: "utf8",
    env: environment(),
  });
  assert.doesNotMatch(asked.stdout + asked.stderr, NO_SUCH_FLAG);
});

test("with no home to keep it in, the server's compiled code is not kept in the project", () => {
  const { XDG_STATE_HOME: _, ...env } = environment();
  const asked = spawnSync(process.execPath, [command, "--version"], {
    ...CAPPED,
    cwd: project,
    encoding: "utf8",
    env: { ...env, HOME: "" },
  });
  assert.equal(asked.status, 0);
  assert.ok(!existsSync(path.join(project, ".local")));
});

test(
  "the package's command serves the editor's build in its own process and opens the browser on it",
  CAPPED,
  async (t) => {
    const home = path.join(pack, "serves");
    const { child, said, url } = await startOpened(t, home);
    assert.deepEqual(said, [`[ultrapaint] ${url}`]);
    assert.equal(await fetch(url).then((r) => r.text()), PAGE);
    const run = JSON.parse(
      readFileSync(path.join(home, "run.json"), "utf8")
    ) as {
      pid: number;
    };
    assert.equal(run.pid, child.pid);
  }
);

test(
  "a second start of the package's command opens the browser on the first's editor and ends",
  CAPPED,
  async (t) => {
    const home = path.join(pack, "twice");
    const { url } = await startOpened(t, home);
    const again = nextOpened(t.signal);
    const second = start(t, "--home", home);
    assert.equal(await again, url);
    assert.deepEqual(await second.exited, [0, null]);
    assert.deepEqual(second.said, [`[ultrapaint] ${url}`]);
  }
);

test(
  "the package's command with --no-open says where the editor is and opens nothing",
  CAPPED,
  async (t) => {
    const home = path.join(pack, "unopened");
    const { url } = await startOpened(t, home);
    const asked: URLSearchParams[] = [];
    const keep = (search: URLSearchParams) => asked.push(search);
    opened.on("opened", keep);
    t.after(() => opened.off("opened", keep));
    // It ends once its browser has opened, so by then one would have been asked for.
    const second = start(t, "--home", home, "--no-open");
    assert.deepEqual(await second.exited, [0, null]);
    assert.deepEqual(second.said, [`[ultrapaint] ${url}`]);
    assert.deepEqual(asked, []);
  }
);

test(
  "stopping the package's command takes its run file away and keeps its code compiled",
  CAPPED,
  async (t) => {
    const home = path.join(pack, "stopped");
    const { stop } = await startOpened(t, home);
    assert.ok(existsSync(path.join(home, "run.json")));
    await stop();
    assert.ok(!existsSync(path.join(home, "run.json")));
    // Elsewhere the system's state folder is not one a test can name.
    if (process.platform === "linux") {
      const compiled = path.join(state, "ultrapaint", "compiled", version);
      assert.ok(readdirSync(compiled).length > 0);
    }
  }
);
