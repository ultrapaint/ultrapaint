/**
 * What the editor does with the settings, from the settings dialog, Sync and a
 * new application alike: nothing else asks the server to save them. The server puts what it
 * saves in force; a save here then leaves the project store holding what the server has, its
 * settings, its info and the pages of the project it opened.
 */

import {
  type PersistInput,
  type PersistResult,
  pagePngsPlace,
  pagePngsSettings,
  type Settings,
} from "@ultrapaint/contracts/settings";
import {
  applySuggestions,
  type SetupSuggestions,
} from "@ultrapaint/contracts/setup";
import { api } from "../state/connection.ts";
import { useProject } from "../state/project.ts";

/** The saves under way, one after another. */
let saving: Promise<unknown> = Promise.resolve();

/**
 * Saves the settings `change` makes of the ones the project has when its turn comes, and reads
 * the project again: the server's `project` event brings the settings, but may come after the
 * answer, and the pages are read again only when another repository opened. Saves go one at a
 * time, each on what the one before it saved: a save replaces the whole settings, so two at once
 * would undo each other (the dialog's, and Problems' ignores, ADR 0016). Returns what is wrong
 * with them, nothing when they were saved or `change` had nothing to save.
 */
export const saveWith = (
  change: (now: Settings | null) => Settings | null
): Promise<readonly string[]> => {
  const run = saving.then(async () => {
    const read = useProject.getState().settings;
    const next = change(read);
    if (next === null) {
      return [];
    }
    const validation = await api().request("settings.set", next);
    if (validation.ok) {
      // What the server took holds until the project is read again: a read that fails leaves
      // it, never the settings from before, for the next save to build on. Settings that
      // changed meanwhile (another project opened) are left as they are.
      if (useProject.getState().settings === read) {
        useProject.setState({ settings: next });
      }
      await useProject.getState().load();
    }
    return validation.problems;
  });
  saving = run.catch(() => undefined);
  return run;
};

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * `draft`, opened on the settings `base`, on the ones the project has `now`: what the draft left
 * as it was is as it is now (a command or a file's edit changed it, or Problems' ignores,
 * ADR 0016), and what it changed is kept.
 */
export const withChangesSince = (
  draft: Settings,
  base: Settings | null,
  now: Settings | null
): Settings =>
  base && now
    ? {
        ...(Object.fromEntries(
          Object.keys({ ...now, ...draft }).map((name) => {
            const key = name as keyof Settings;
            return [key, same(draft[key], base[key]) ? now[key] : draft[key]];
          })
        ) as unknown as Settings),
        // Two settings that say one place: of two places chosen, both are the draft's.
        ...pagePngsSettings(
          pagePngsPlace(
            pagePngsPlace(draft) === pagePngsPlace(base) ? now : draft
          )
        ),
      }
    : draft;

/** Whether two settings say the same, in whatever order. */
export const sameSettings = (a: Settings, b: Settings): boolean =>
  Object.keys({ ...a, ...b }).every((key) =>
    same(a[key as keyof Settings], b[key as keyof Settings])
  );

/** Saves the settings as they are given, in turn with any other save. */
export const save = (next: Settings): Promise<readonly string[]> =>
  saveWith(() => next);

/**
 * Saves an unsaved session to a configuration file, with the settings it runs, and reads the
 * project again. A file already there is a conflict, unless `overwrite`.
 */
export const saveToFile = async (
  input: PersistInput
): Promise<PersistResult> => {
  const result = await api().request("settings.persist", input);
  if (result.validation.ok) {
    await useProject.getState().load();
  }
  return result;
};

/** What detection found in a repository, and how it proposes to change settings. */
export interface Detection {
  readonly found: SetupSuggestions;
  /**
   * `draft` with where the stylesheets and the application are, the hints for implementing, and
   * where the pages go unless `keepDesignsDir`; every other field as `draft` has it.
   * Given the draft as it is when detection answers, it keeps what was typed meanwhile, and is a
   * state updater as it is.
   */
  readonly onto: (draft: Settings) => Settings;
}

/** Reads the repository at `repoPath` for what it proposes. */
export const detect = async (
  repoPath: string,
  options: { readonly keepDesignsDir?: boolean } = {}
): Promise<Detection> => {
  const found = await api().request("setup.detect", { repoPath });
  return {
    found,
    onto: (draft) =>
      applySuggestions(
        draft,
        options.keepDesignsDir
          ? { ...found, designsDirs: [draft.designsDir] }
          : found
      ),
  };
};

/**
 * Creates the designs directory the settings name when it is not there yet (nothing else is
 * written), then saves them. Returns what is wrong with them, nothing when they were saved.
 */
export const setUpDesigns = async (
  next: Settings
): Promise<readonly string[]> => {
  await api().request("setup.createDesigns", {
    designsDir: next.designsDir,
    repoPath: next.repoPath,
  });
  return await save(next);
};
