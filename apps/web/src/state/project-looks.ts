/**
 * The looks the open project brings (ADR 0013): the one its settings set for everyone who opens
 * it, kept in its configuration file, and the one the person picked for it alone, kept in their
 * profile by project. Both are taken into `useProjectLooks`, which the colours are drawn from.
 */
import type { Settings } from "@ultrapaint/contracts/settings";
import { create } from "zustand";
import { saveWith } from "../lib/settings-actions.ts";
import { api } from "./connection.ts";
import {
  DEFAULT_PREFERENCES,
  type LookScope,
  type LookSetting,
  lookSettingOf,
  preferencesNow,
  usePreferences,
  useProjectLooks,
} from "./preferences.ts";
import { reportError, useProject } from "./project.ts";

/**
 * The profile's preference a person's look for one project is kept under, by its repository's
 * path: one name per project, which the server merges one name at a time.
 */
export const LOOK_PREFIX = "editorColors:";

interface PersonalLooks {
  /** The person's look for each project (its repository's path); none where they picked none. */
  readonly byProject: Readonly<Record<string, LookSetting | null>>;
  /** The projects whose look was set here since the editor started: the profile's is older. */
  readonly changed: ReadonlySet<string>;
  /** One project's look, set here. */
  readonly set: (repo: string, setting: LookSetting | null) => void;
  /** The looks the profile holds, but those set here meanwhile. */
  readonly take: (byProject: Readonly<Record<string, unknown>>) => void;
}

/** The looks the person picked for one project alone, kept in their profile. */
export const usePersonalLooks = create<PersonalLooks>((set) => ({
  byProject: {},
  changed: new Set(),
  set: (repo, setting) =>
    set((s) => ({
      byProject: { ...s.byProject, [repo]: setting },
      changed: new Set([...s.changed, repo]),
    })),
  take: (kept) =>
    set((s) => ({
      byProject: {
        ...s.byProject,
        ...Object.fromEntries(
          Object.entries(kept)
            .filter(([repo]) => !s.changed.has(repo))
            .map(([repo, value]) => [repo, lookSettingOf(value)])
        ),
      },
    })),
}));

/** The open project's looks, from its settings and the person's profile. */
const looksOf = (
  settings: Settings | null,
  byProject: PersonalLooks["byProject"]
) => ({
  mine: settings ? (byProject[settings.repoPath] ?? null) : null,
  project: lookSettingOf(settings?.editorColors),
});

/**
 * Takes the open project's looks into `useProjectLooks` now and whenever the project, its
 * settings or the person's looks change. Returns what stops it.
 */
export const followProjectLooks = () => {
  const take = () => {
    const next = looksOf(
      useProject.getState().settings,
      usePersonalLooks.getState().byProject
    );
    const now = useProjectLooks.getState();
    if (
      JSON.stringify(next.mine) !== JSON.stringify(now.mine) ||
      JSON.stringify(next.project) !== JSON.stringify(now.project)
    ) {
      useProjectLooks.setState(next);
    }
  };
  take();
  const stops = [
    useProject.subscribe((s, p) => {
      if (s.settings !== p.settings) {
        take();
      }
    }),
    usePersonalLooks.subscribe(take),
  ];
  return () => {
    for (const stop of stops) {
      stop();
    }
  };
};

/**
 * Keeps a look for a scope, or none for the project's scopes (`null`): the person's for every
 * project in their preferences, theirs for the open project in their profile, and the project's
 * for everyone in its settings, saved in turn with every other save of them.
 */
export const setLookFor = async (
  scope: LookScope,
  setting: LookSetting | null
) => {
  if (scope === "everywhere") {
    usePreferences.getState().setAll({
      ...preferencesNow(),
      customLook: setting?.customLook ?? preferencesNow().customLook,
      look: setting?.look ?? DEFAULT_PREFERENCES.look,
    });
    return;
  }
  const { settings } = useProject.getState();
  if (!settings) {
    return;
  }
  const repo = settings.repoPath;
  if (scope === "mine") {
    usePersonalLooks.getState().set(repo, setting);
    await api()
      .request("profile.set", {
        preferences: { [LOOK_PREFIX + repo]: setting },
      })
      .catch(reportError);
    return;
  }
  try {
    // On the project it was asked in: another one opened meanwhile is left as it is.
    const problems = await saveWith((now) => {
      if (!now || now.repoPath !== repo) {
        return null;
      }
      const { editorColors: _was, ...rest } = now;
      return setting ? { ...rest, editorColors: setting } : rest;
    });
    if (problems.length > 0) {
      reportError(problems.join(" "));
    }
  } catch (error) {
    reportError(error);
  }
};
