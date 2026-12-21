/**
 * The server's build ships the design skill beside its bundle (ADR 0022). Run with Node's own
 * runner. It takes a few seconds: it runs the whole build, as nothing short of it copies the skill.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");

test("the server's build copies the design skill and the editor's references beside the bundle", () => {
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
      readFileSync(path.join(ROOT, "skills/ultrapaint/SKILL.md"), "utf8")
    );
    assert.ok(existsSync(path.join(outdir, "skills/editor/system/figma.md")));
  } finally {
    rmSync(outdir, { force: true, recursive: true });
  }
});
