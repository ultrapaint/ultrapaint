import { Effect, FileSystem, Path } from "effect";

/** A stand-in for Chrome: it writes the arguments it is started with, one a line, and stops. */
const PROGRAM = `#!/bin/sh
printf '%s\\n' "$@" > "$(dirname "$0")/started-with"
`;

/** What keeps Chrome from the computer's keyring, on Linux and on a Mac. */
export const ASKS_NO_KEYRING = [
  "--password-store=basic",
  "--use-mock-keychain",
];

/**
 * A folder for a Linux machine's `PATH` whose `google-chrome` only records how it is started:
 * `startedWith` reads its arguments, once it stopped.
 */
export const aRecordingBrowser = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* fs.makeTempDirectoryScoped({ prefix: "up-recorder-" });
  const program = path.join(dir, "google-chrome");
  yield* fs.writeFileString(program, PROGRAM);
  yield* fs.chmod(program, 0o755);
  const startedWith = fs
    .readFileString(path.join(dir, "started-with"))
    .pipe(Effect.map((said) => said.trim().split("\n")));
  return { dir, startedWith };
});
