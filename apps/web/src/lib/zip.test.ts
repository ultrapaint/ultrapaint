import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { zipOf } from "./zip.ts";

/** The cap on a test that starts `unzip`, a real process (docs/TESTING.md rule 7). */
const PROCESS_TIMEOUT_MS = 30_000;

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { force: true, recursive: true });
  }
});

/** The zip written to a file of a temporary folder of the test's own. */
const written = async (blob: Blob) => {
  const dir = mkdtempSync(path.join(tmpdir(), "zip-test-"));
  dirs.push(dir);
  const file = path.join(dir, "screens.zip");
  writeFileSync(file, new Uint8Array(await blob.arrayBuffer()));
  return file;
};

/** What Info-ZIP's `unzip` reads of it: the names, and one file's bytes. */
const unzip = (...args: string[]) => execFileSync("unzip", args);

const bytes = (n: number, seed: number) =>
  Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) % 256);

describe("zipOf", () => {
  it("opens as a zip holding the files given, byte for byte, in their order", {
    timeout: PROCESS_TIMEOUT_MS,
  }, async () => {
    const files = [
      { bytes: bytes(5000, 1), name: "01-basket@1440.png" },
      { bytes: bytes(0, 0), name: "02-empty@390.png" },
      { bytes: bytes(70_000, 7), name: "03-réçu@834.png" },
    ];
    const zip = await written(zipOf(files));
    // `-t` checks every file against its CRC.
    expect(unzip("-tq", zip).toString()).toContain("No errors detected");
    expect(unzip("-Z1", zip).toString().trim().split("\n")).toEqual(
      files.map((f) => f.name)
    );
    for (const file of files) {
      expect(new Uint8Array(unzip("-p", zip, file.name))).toEqual(file.bytes);
    }
  });
});
