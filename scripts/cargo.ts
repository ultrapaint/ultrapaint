/**
 * Runs cargo on the relay (`apps/relay`, ADR 0003), which is a Rust program: its tests and its
 * checks, with the arguments given, in the folder it is run in. Where there is no Rust it says so
 * and checks nothing, so that the rest can be worked on without it; in CI that is a failure.
 */
import { spawnSync } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** A tool of Rust's: on the PATH, else where rustup puts it, which an agent's PATH may not name. */
export const rustTool = (name: string) =>
  [
    ...(process.env.PATH ?? "").split(path.delimiter),
    path.join(homedir(), ".cargo", "bin"),
  ]
    .map((dir) => path.join(dir, name))
    .find((file) => {
      try {
        accessSync(file, constants.X_OK);
        return true;
      } catch {
        // Not there, or not to run: the next.
        return false;
      }
    });

/** The systems a release has a relay for, as Node names them, and as Rust does. */
export const RELAY_TARGETS: Readonly<Record<string, string>> = {
  "darwin-arm64": "aarch64-apple-darwin",
  "darwin-x64": "x86_64-apple-darwin",
  "linux-arm64": "aarch64-unknown-linux-musl",
  "linux-x64": "x86_64-unknown-linux-musl",
};

export const NO_CARGO =
  "ultrapaint mcp is a Rust program, and there is no cargo here to build it: install Rust with rustup";

if (import.meta.main) {
  const cargo = rustTool("cargo");
  if (cargo === undefined) {
    console.error(`[relay] ${NO_CARGO}`);
    process.exitCode = process.env.CI ? 1 : 0;
  } else {
    // cargo finds its own subcommands (`cargo-clippy`) on the PATH.
    const env = {
      ...process.env,
      PATH: `${path.dirname(cargo)}${path.delimiter}${process.env.PATH ?? ""}`,
    };
    const { status } = spawnSync(cargo, process.argv.slice(2), {
      env,
      stdio: "inherit",
    });
    process.exitCode = status ?? 1;
  }
}
