/**
 * Who gets the project, from where its settings file is (ADR 0028): a file in a git repository
 * goes to whoever clones it once committed; one outside any, or ignored, stays on this computer.
 */
import type { ProjectFile } from "@ultrapaint/contracts/sources";
import { Effect, type Path } from "effect";
import { runGit } from "./git.ts";

/**
 * The state of a settings file that exists, as git sees it. A git that cannot answer (none
 * installed, no repository) leaves the file on this computer.
 */
export const projectFileOf = Effect.fnUntraced(function* (
  path: Path.Path,
  file: string
) {
  const dir = path.dirname(file);
  const name = path.basename(file);
  const git = (args: readonly string[]) =>
    runGit(dir, args).pipe(Effect.orElseSucceed(() => null));
  const top = yield* git(["rev-parse", "--show-toplevel"]);
  if (top === null || top.exitCode !== 0) {
    return { path: file, state: "local" } satisfies ProjectFile;
  }
  const repository = path.basename(top.stdout.trim());
  const at = (state: ProjectFile["state"]): ProjectFile => ({
    path: file,
    repository,
    state,
  });
  // `check-ignore` answers 0 for an ignored file, 1 for one that is not.
  if ((yield* git(["check-ignore", "-q", "--", name]))?.exitCode === 0) {
    return at("local");
  }
  if (
    (yield* git(["ls-files", "--error-unmatch", "--", name]))?.exitCode !== 0
  ) {
    return at("untracked");
  }
  const status = yield* git(["status", "--porcelain", "--", name]);
  return at(
    status !== null && status.stdout.trim() !== "" ? "changed" : "committed"
  );
});
