/**
 * The server as a bundle that runs without the workspace: `dist/bin.mjs` and the files it loads
 * when it needs them (a dynamic `import` in the sources is a file of its own), Effect bundled in, the
 * DESIGN.md linter's configuration copied beside it, where the linter looks, and the design skill's
 * files, from the release the server pins (`@ultrapaint/skills`), which the server reads when it
 * starts (ADR 0022). An agent's filter runs in a worker (`design-filter-worker.mjs`) on `jq.wasm`,
 * whose licences go with it (ADR 0003). Beside them goes the relay that `ultrapaint mcp` is
 * (`relay/`, ADR 0003), for this machine, or for each `--system <platform>-<arch>` as a program any
 * such system runs (`relay.ts`).
 */
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { checkoutSkill, readSkillSource } from "../src/skills/source.ts";

const serverDir = path.resolve(import.meta.dirname, "..");
// `--outdir <dir>`: somewhere else than `dist`, as the desktop app stages its own copy.
const outdirFlag = process.argv.indexOf("--outdir");
const dist =
  outdirFlag === -1
    ? path.join(serverDir, "dist")
    : path.resolve(process.argv[outdirFlag + 1] ?? "dist");

// The last build's files: a file is named by its contents, so nothing writes over them.
mkdirSync(dist, { recursive: true });
for (const file of readdirSync(dist, { withFileTypes: true }).filter(
  (entry) => entry.isFile() && entry.name.endsWith(".mjs")
)) {
  rmSync(path.join(dist, file.name));
}

await build({
  // Bundled CommonJS dependencies require Node's own modules, which ESM has no `require` for.
  banner: {
    js: "import { createRequire as __ultrapaintRequire } from 'node:module'; const require = __ultrapaintRequire(import.meta.url);",
  },
  bundle: true,
  chunkNames: "[name]-[hash]",
  // The libraries' production code: React's development half is as large again.
  define: { "process.env.NODE_ENV": '"production"' },
  entryNames: "[name]",
  entryPoints: {
    bin: path.join(serverDir, "src/entry.ts"),
    // A thread of its own, which the server starts by its file.
    "design-filter-worker": path.join(
      serverDir,
      "src/services/mcp/design-filter-worker.ts"
    ),
  },
  format: "esm",
  logLevel: "warning",
  // Not the names: an error's stack in someone's log still says where it came from.
  minifySyntax: true,
  minifyWhitespace: true,
  outdir: dist,
  outExtension: { ".js": ".mjs" },
  platform: "node",
  splitting: true,
  target: "node24",
});

// The DESIGN.md linter reads its configuration from beside its own module, which the bundle is.
const linter = fileURLToPath(import.meta.resolve("@google/design.md/linter"));
cpSync(
  path.join(path.dirname(linter), "spec-config.yaml"),
  path.join(dist, "spec-config.yaml")
);

// jq, which the worker's filters run on: its program, and the licences of all that is in it.
const { resolve } = createRequire(import.meta.url);
cpSync(resolve("jq-wasm/jq.wasm"), path.join(dist, "jq.wasm"));
writeFileSync(
  path.join(dist, "jq.LICENSES.txt"),
  [
    path.join(path.dirname(resolve("jq-wasm/package.json")), "LICENSE"),
    path.join(serverDir, "licenses/jq.txt"),
  ]
    .map((file) => readFileSync(file, "utf8").trim())
    .join(`\n\n${"-".repeat(80)}\n\n`)
);

// The pinned design skill and the editor's own references, beside the bundle as
// `skills/ultrapaint/` and `skills/editor/`, where `bin.ts` looks first: their markdown and its
// folders, and the skill's licence, which goes wherever the skill does. Read first, so a skill the
// server could not read fails the build instead; a file the skill no longer has goes with the last
// build's copy.
const folders = checkoutSkill();
readSkillSource(folders);
rmSync(path.join(dist, "skills"), { force: true, recursive: true });
const skillFile = (file: string) =>
  file.endsWith(".md") ||
  path.basename(file) === "LICENSE" ||
  statSync(file).isDirectory();
for (const [from, to] of [
  [folders.skill, "ultrapaint"],
  [folders.editor, "editor"],
] as const) {
  cpSync(from, path.join(dist, "skills", to), {
    filter: skillFile,
    recursive: true,
  });
}

// Asked for by the package and the installers, which run elsewhere than here.
const systems = process.argv.flatMap((arg, i) =>
  arg === "--system" ? ["--system", process.argv[i + 1] ?? ""] : []
);
rmSync(path.join(dist, "relay"), { force: true, recursive: true });
execFileSync(
  process.execPath,
  [
    path.join(import.meta.dirname, "relay.ts"),
    "--outdir",
    path.join(dist, "relay"),
    ...systems,
  ],
  { stdio: "inherit" }
);

console.log("server built");
