/**
 * `pnpm pack:local`: the `ultrapaint` command as a package that runs in any repository without
 * this checkout, written to `dist/ultrapaint-<version>.tgz`. It holds the command (`packed.ts`) as
 * `cli.mjs`, the server's bundle in `server/` and the editor's build in `web/`. Installing it
 * fetches nothing: the canvas draws the editor's system components (ADR 0015).
 *
 * `pnpm add -g ./dist/ultrapaint-<version>.tgz` puts the command on the PATH. The release
 * publishes this package to npm as `ultrapaint` (ADR 0006), so `npx ultrapaint` runs it; its
 * `repository` is what npm checks a publish from the release workflow against.
 *
 * It holds the relay `ultrapaint mcp` is (ADR 0003) for this machine. With `--relays <dir>`, as the
 * release packs it, it holds one for each system the command runs on, as `relay.ts` built them there.
 */
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { buildSync } from "esbuild";
import { RELAY_TARGETS } from "./cargo.ts";

interface PackageJson {
  version?: string;
}

const root = path.resolve(import.meta.dirname, "..");
const serverDir = path.join(root, "apps", "server");
const out = path.join(root, "dist");
const stage = path.join(out, "pack");

const readJson = (file: string) =>
  JSON.parse(readFileSync(file, "utf8")) as PackageJson;
const sh = (command: string, args: readonly string[], cwd = root) =>
  execFileSync(command, args, { cwd, stdio: ["ignore", "pipe", "inherit"] })
    .toString()
    .trim();

const { relays } = parseArgs({
  options: { relays: { type: "string" } },
}).values;

const { version } = readJson(path.join(root, "package.json"));
console.log("[pack] building the server and the editor");
execFileSync("pnpm", ["-F", "@ultrapaint/server", "build"], {
  cwd: root,
  stdio: "inherit",
});
execFileSync("pnpm", ["-F", "@ultrapaint/web", "build"], {
  cwd: root,
  stdio: "inherit",
});

rmSync(stage, { force: true, recursive: true });
mkdirSync(stage, { recursive: true });

buildSync({
  bundle: true,
  entryPoints: [path.join(root, "scripts", "packed.ts")],
  format: "esm",
  logLevel: "warning",
  outfile: path.join(stage, "cli.mjs"),
  platform: "node",
  target: "node24",
});
cpSync(path.join(serverDir, "dist"), path.join(stage, "server"), {
  recursive: true,
});
if (relays !== undefined) {
  for (const system of Object.keys(RELAY_TARGETS)) {
    const program = path.join(system, "ultrapaint-relay");
    const packed = path.join(stage, "server", "relay", program);
    // One that is not there stops the packing: a system would be without `ultrapaint mcp`.
    cpSync(path.join(relays, program), packed);
    // What a workflow hands from one job to another loses its mode.
    chmodSync(packed, 0o755);
  }
}
// The editor's source maps are three quarters of its build and help no one running it.
cpSync(path.join(root, "apps", "web", "dist"), path.join(stage, "web"), {
  filter: (file) => !file.endsWith(".map"),
  recursive: true,
});

cpSync(path.join(root, "LICENSE"), path.join(stage, "LICENSE"));
// npm shows it on the package's page, its relative links resolved against the repository.
cpSync(path.join(root, "README.md"), path.join(stage, "README.md"));

writeFileSync(
  path.join(stage, "package.json"),
  `${JSON.stringify(
    {
      bin: { ultrapaint: "cli.mjs" },
      bugs: { url: "https://github.com/ultrapaint/ultrapaint/issues" },
      description:
        "A design tool for teams that work with coding agents, run in the repository",
      engines: { node: ">=24" },
      homepage: "https://github.com/ultrapaint/ultrapaint",
      keywords: ["design", "editor", "agents", "mcp", "react", "tailwind"],
      license: "AGPL-3.0-only",
      name: "ultrapaint",
      repository: {
        type: "git",
        url: "git+https://github.com/ultrapaint/ultrapaint.git",
      },
      type: "module",
      version,
    },
    null,
    2
  )}\n`
);

const tarball = sh(
  "npm",
  ["pack", "--silent", "--pack-destination", out],
  stage
);
console.log(`[pack] ${path.join(out, tarball)}`);
console.log(`[pack] install it with: pnpm add -g ${path.join(out, tarball)}`);
