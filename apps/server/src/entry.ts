/**
 * What the server's bundle starts at (`dist/bin.mjs`): `bin.ts`, its code kept compiled between
 * two starts. Compiling is most of what starting costs, and only code loaded after the cache is on
 * is kept, so this file loads next to nothing itself. `ultrapaint mcp` needs none of that code: it
 * becomes the relay's program here (ADR 0003). The sources run `bin.ts` directly, under tsx.
 */
import { readdirSync, rmSync, statSync, utimesSync } from "node:fs";
import { enableCompileCache, flushCompileCache } from "node:module";
import { homedir } from "node:os";
import path from "node:path";
import { setFlagsFromString } from "node:v8";
import { systemStateFolder } from "@ultrapaint/contracts/system-folders";
import product from "../../../package.json" with { type: "json" };
import { becomeRelay, startsRelay } from "./relay-program.ts";

if (startsRelay(process.argv.slice(2))) {
  // Coming back, it has no program for this system: the command itself says so (`mcp-command.ts`).
  becomeRelay(process.argv.slice(3));
}

/**
 * Each release's compiled code apart, so that a release gone takes its own with it. In the
 * system's per-user state folder and not the caches: a confined agent writes those
 * (`agent-sandbox.ts`), and this code runs outside the sandbox (ADR 0002).
 */
const releases = path.join(
  systemStateFolder({
    env: process.env,
    home: homedir(),
    platform: process.platform,
  }),
  "ultrapaint",
  "compiled"
);
const own = path.join(releases, product.version);

/**
 * Whether compiled code is kept. Not where the system names no folder of the person's (no home, a
 * relative one): it would land in the project, which agents write. Nor from an AppImage, mounted at
 * another path each time: code is kept by its path, so none would be found again.
 */
const kept =
  path.isAbsolute(releases) &&
  !(process.env.APPDIR && import.meta.dirname.startsWith(process.env.APPDIR));

/** How long a release's compiled code is kept after its last start. */
const KEPT_MS = 30 * 24 * 60 * 60 * 1000;

/** After the start is over, so that neither costs it anything. */
const SETTLED_MS = 5000;

/** Marks this release as started now, and drops the code of those not started for a while. */
const forgetOldReleases = () => {
  // Node writes in a folder of its own inside, which leaves this one's time as it was.
  const now = new Date();
  utimesSync(own, now, now);
  for (const release of readdirSync(releases)) {
    const dir = path.join(releases, release);
    if (
      release !== product.version &&
      Date.now() - statSync(dir).mtimeMs > KEPT_MS
    ) {
      rmSync(dir, { force: true, recursive: true });
    }
  }
};

// A server is idle for most of its life, beside an editor, a browser and agents that want the
// memory more: V8 keeps its heap near what is in use rather than growing it for throughput. An
// agent's calls take some 15% longer, and leave less than half the memory taken. Set before the
// cache is on: compiled code is kept for the flags it was compiled with.
setFlagsFromString("--optimize-for-size");

if (kept) {
  // A folder that cannot be written only means that the code is compiled again: nothing throws.
  enableCompileCache(own);
}

await import("./bin.ts");

const keep = () => {
  // Kept now rather than when the server ends, for the next project opened while this one runs.
  flushCompileCache();
  try {
    forgetOldReleases();
  } catch {
    // Another start is at it, or the folder is not there: the next start does it.
  }
};

if (kept) {
  setTimeout(keep, SETTLED_MS).unref();
}
