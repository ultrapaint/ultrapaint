import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { assert, describe, it } from "@effect/vitest";
import { BUILT_IN_AGENTS } from "@ultrapaint/acp/built-in";
import { releasesFor } from "./agent-releases.ts";

/** The versions the app bundles: the adapters its package pins, which `parts.ts` builds from. */
const { devDependencies: pinned } = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../package.json"), "utf8")
) as { devDependencies: Readonly<Record<string, string>> };

const SHA256_RE = /^[0-9a-f]{64}$/;

const parts = (version: string) => version.split(".").map(Number);

/**
 * Whether `version` is in the caret `range`, as npm reads one: no lower than it, and the same
 * up to its first part that is not zero (`^0.119.2` is 0.119.x from .2, `^2.1.1` any 2.x from 2.1.1).
 */
const inCaretRange = (version: string, range: string) => {
  const [major = 0, minor = 0, patch = 0] = parts(version);
  const [lowMajor = 0, lowMinor = 0, lowPatch = 0] = parts(range.slice(1));
  if (!range.startsWith("^") || major !== lowMajor) {
    return false;
  }
  if (major > 0) {
    return minor > lowMinor || (minor === lowMinor && patch >= lowPatch);
  }
  return minor > 0
    ? minor === lowMinor && patch >= lowPatch
    : minor === lowMinor && patch === lowPatch;
};

describe("the adapters the app bundles", () => {
  it("reads a caret as npm does: one minor only below 1.0", () => {
    assert.isTrue(inCaretRange("2.2.2", "^2.1.1"));
    assert.isFalse(inCaretRange("2.1.0", "^2.1.1"));
    assert.isFalse(inCaretRange("3.0.0", "^2.1.1"));
    assert.isTrue(inCaretRange("0.119.3", "^0.119.2"));
    assert.isFalse(inCaretRange("0.119.2", "^0.95.0"));
  });

  it.each(Object.values(BUILT_IN_AGENTS).map((agent) => agent.adapter))(
    "$package is a version the command asks npx for",
    (adapter) => {
      const bundled = pinned[adapter.package] ?? "";
      assert.isTrue(
        inCaretRange(bundled, adapter.range),
        `the app bundles ${adapter.package} ${bundled}, and the command asks for ${adapter.range}`
      );
    }
  );
});

describe("the Claude Code the app works with", () => {
  const { minimum = "" } = BUILT_IN_AGENTS["claude-code"].executable;

  it("is refused from the version its bundled adapter refuses it from", () => {
    const { minimumClaudeCodeVersion } = createRequire(import.meta.url)(
      `${BUILT_IN_AGENTS["claude-code"].adapter.package}/package.json`
    ) as { minimumClaudeCodeVersion: string };
    assert.strictEqual(minimum, minimumClaudeCodeVersion);
  });

  it.each([
    "darwin-arm64",
    "darwin-x64",
    "linux-arm64",
    "linux-arm64-musl",
    "linux-x64",
    "linux-x64-musl",
  ])("is downloaded whole on %s, new enough for the adapter", (platform) => {
    const release = releasesFor(platform)["claude-code"];
    assert(release?.kind === "zst-binary");
    assert.isTrue(
      inCaretRange(release.version, `^${minimum}`),
      `the app downloads ${release.version}, and its adapter needs ${minimum}`
    );
    assert.include(release.url, `/${release.version}/${platform}/`);
    assert.match(release.sha256, SHA256_RE);
    assert.match(release.zstSha256, SHA256_RE);
    assert.isAbove(release.zstSize, 0);
    assert.isAbove(release.size, release.zstSize);
  });
});
