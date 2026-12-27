// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { defaultSettings } from "@ultrapaint/contracts/settings";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { colorPresetOf, editorColorsCss } from "../lib/editor-theme.ts";
import { fakeApi } from "../testing/fake-api.ts";
import {
  colorPresetInForce,
  DEFAULT_PREFERENCES,
  followPreferences,
  preferencesNow,
  scopeInForce,
  usePreferences,
  useProjectColorPresets,
} from "./preferences.ts";
import { useProject } from "./project.ts";
import {
  followProjectColorPresets,
  setColorPresetFor,
  usePersonalColorPresets,
} from "./project-color-presets.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const initialProject = useProject.getState();
const MOSS = { colorPreset: "moss", customColorPreset: null } as const;
const CLAY = { colorPreset: "clay", customColorPreset: null } as const;

describe("the editor's colours for a project (ADR 0013)", () => {
  let stop: () => void = () => undefined;

  beforeEach(() => {
    fakeApi.reset();
    fakeApi.respond("profile.set", (input) => input);
    usePreferences.getState().setAll(DEFAULT_PREFERENCES);
    usePersonalColorPresets.setState({ byProject: {}, changed: new Set() });
    useProject.setState({ settings: defaultSettings("/repo") });
    const stops = [followPreferences(), followProjectColorPresets()];
    stop = () => {
      for (const s of stops) {
        s();
      }
    };
  });

  afterEach(() => {
    stop();
    useProject.setState(initialProject, true);
    useProjectColorPresets.setState({ mine: null, project: null });
  });

  it("draws the person's own colorPreset where the project sets none", () => {
    usePreferences.getState().set("colorPreset", "tide");
    expect(scopeInForce(useProjectColorPresets.getState())).toBe("everywhere");
    expect(
      colorPresetInForce(preferencesNow(), useProjectColorPresets.getState())
        .light.accent
    ).toBe(colorPresetOf("tide").light.accent);
  });

  it("draws the project's colorPreset over the person's own, and theirs for the project over both", () => {
    usePreferences.getState().set("colorPreset", "tide");
    useProject.setState({
      settings: { ...defaultSettings("/repo"), editorColors: MOSS },
    });
    expect(useProjectColorPresets.getState().project).toEqual(MOSS);
    expect(scopeInForce(useProjectColorPresets.getState())).toBe("project");
    expect(document.getElementById("editor-colors")?.textContent).toBe(
      editorColorsCss(colorPresetOf("moss"))
    );
    usePersonalColorPresets.getState().set("/repo", CLAY);
    expect(scopeInForce(useProjectColorPresets.getState())).toBe("mine");
    expect(
      colorPresetInForce(preferencesNow(), useProjectColorPresets.getState())
        .light.accent
    ).toBe(colorPresetOf("clay").light.accent);
  });

  it("raises the colorPreset in force under High, the project's too, but never the person's own Custom", () => {
    const inForce = () =>
      colorPresetInForce(preferencesNow(), useProjectColorPresets.getState());
    usePreferences.getState().set("contrast", "high");
    expect(inForce().dark.contrast).toBe(70);
    expect(inForce().light.contrast).toBe(70);
    const custom = {
      colorPreset: "custom",
      customColorPreset: colorPresetOf("moss"),
    } as const;
    usePersonalColorPresets.getState().set("/repo", custom);
    expect(inForce()).toEqual(colorPresetOf("moss"));
    usePersonalColorPresets.setState({ byProject: {}, changed: new Set() });
    useProject.setState({
      settings: { ...defaultSettings("/repo"), editorColors: custom },
    });
    expect(inForce().dark.contrast).toBe(70);
  });

  it("follows the computer's contrast under System, and not under Standard", () => {
    const media = vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          addEventListener: () => undefined,
          matches: query === "(prefers-contrast: more)",
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList
    );
    const contrast = () =>
      colorPresetInForce(preferencesNow(), useProjectColorPresets.getState())
        .light.contrast;
    expect(contrast()).toBe(70);
    usePreferences.getState().set("contrast", "standard");
    expect(contrast()).toBe(colorPresetOf("paper").light.contrast);
    media.mockRestore();
  });

  it("reads only the open project's colorPreset of the person's", () => {
    usePersonalColorPresets.getState().set("/other", CLAY);
    expect(useProjectColorPresets.getState().mine).toBeNull();
  });

  it("ignores a project's colorPreset it cannot read", () => {
    useProject.setState({
      settings: {
        ...defaultSettings("/repo"),
        editorColors: { colorPreset: "custom", customColorPreset: null },
      },
    });
    expect(useProjectColorPresets.getState().project).toBeNull();
  });

  it("keeps the person's colorPreset for the project in their profile, under the project's own name", async () => {
    await setColorPresetFor("mine", CLAY);
    expect(usePersonalColorPresets.getState().byProject["/repo"]).toEqual(CLAY);
    expect(
      fakeApi.calls.find((c) => c.method === "profile.set")?.input
    ).toEqual({ preferences: { "editorColors:/repo": CLAY } });
  });

  it("keeps the project's colorPreset in its settings, and takes it out again", async () => {
    fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
    await setColorPresetFor("project", MOSS);
    const saves = () =>
      fakeApi.calls
        .filter((c) => c.method === "settings.set")
        .map((c) => c.input as { editorColors?: unknown });
    expect(saves()[0]?.editorColors).toEqual(MOSS);
    await setColorPresetFor("project", null);
    expect(saves()[1]).not.toHaveProperty("editorColors");
  });

  it("keeps the person's own colorPreset for every project in their preferences", async () => {
    await setColorPresetFor("everywhere", CLAY);
    expect(usePreferences.getState().colorPreset).toBe("clay");
    await setColorPresetFor("everywhere", null);
    expect(usePreferences.getState().colorPreset).toBe(
      DEFAULT_PREFERENCES.colorPreset
    );
  });
});
