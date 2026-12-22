/**
 * The server as a bundle that runs without the workspace: `dist/bin.mjs` and the files it loads
 * when it needs them (a dynamic `import` in the sources is a file of its own), Effect bundled in, the
 * DESIGN.md linter's configuration copied beside it, where the linter looks, and the design skill's
 * files, from the release the server pins (`@ultrapaint/skills`), which the server reads when it
 * starts (ADR 0022).
 */
import { cpSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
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
  entryPoints: { bin: path.join(serverDir, "src/entry.ts") },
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

console.log("server built");
