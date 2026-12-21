/**
 * The server as a bundle that runs without the workspace: `dist/bin.mjs`, Effect bundled in, the
 * DESIGN.md linter's configuration copied beside it, where the linter looks, and the design skill's
 * files, which the server reads when it starts (ADR 0022).
 */
import { cpSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { CHECKOUT_SKILL, readSkillSource } from "../src/skills/source.ts";

const serverDir = path.resolve(import.meta.dirname, "..");
// `--outdir <dir>`: somewhere else than `dist`, as the desktop app stages its own copy.
const outdirFlag = process.argv.indexOf("--outdir");
const dist =
  outdirFlag === -1
    ? path.join(serverDir, "dist")
    : path.resolve(process.argv[outdirFlag + 1] ?? "dist");

await build({
  // Bundled CommonJS dependencies require Node's own modules, which ESM has no `require` for.
  banner: {
    js: "import { createRequire as __ultrapaintRequire } from 'node:module'; const require = __ultrapaintRequire(import.meta.url);",
  },
  bundle: true,
  entryNames: "[name]",
  entryPoints: [path.join(serverDir, "src/bin.ts")],
  format: "esm",
  logLevel: "warning",
  outdir: dist,
  outExtension: { ".js": ".mjs" },
  platform: "node",
  target: "node24",
});

// The DESIGN.md linter reads its configuration from beside its own module, which the bundle is.
const linter = fileURLToPath(import.meta.resolve("@google/design.md/linter"));
cpSync(
  path.join(path.dirname(linter), "spec-config.yaml"),
  path.join(dist, "spec-config.yaml")
);

// The design skill and the editor's own references, beside the bundle as `skills/ultrapaint/` and
// `skills/editor/`, where `bin.ts` looks first: their markdown and its folders, nothing else. Read
// first, so a skill the server could not read fails the build instead; a file the skill no longer
// has goes with the last build's copy.
readSkillSource(CHECKOUT_SKILL);
rmSync(path.join(dist, "skills"), { force: true, recursive: true });
const markdownOnly = (file: string) =>
  file.endsWith(".md") || statSync(file).isDirectory();
for (const [from, to] of [
  [CHECKOUT_SKILL.skill, "ultrapaint"],
  [CHECKOUT_SKILL.editor, "editor"],
] as const) {
  cpSync(from, path.join(dist, "skills", to), {
    filter: markdownOnly,
    recursive: true,
  });
}

console.log("server built");
