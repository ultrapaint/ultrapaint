/**
 * The server's build ships the design skill, from the release the server pins, beside its bundle
 * (ADR 0022). Run with Node's own runner. It takes a few seconds: it runs the whole build, as
 * nothing short of it copies the skill.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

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

test("the server's build copies the pinned design skill, its licence and the editor's references beside the bundle", () => {
  const outdir = mkdtempSync(path.join(tmpdir(), "ultrapaint-build-"));
  try {
    execFileSync(
      process.execPath,
      [path.join(ROOT, "apps/server/scripts/build.ts"), "--outdir", outdir],
      { stdio: "pipe" }
    );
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
  } finally {
    rmSync(outdir, { force: true, recursive: true });
  }
});
