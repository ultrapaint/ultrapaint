// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { defaultSettings } from "@ultrapaint/contracts/settings";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { editorColorsCss, lookOf } from "../lib/editor-theme.ts";
import { fakeApi } from "../testing/fake-api.ts";
import {
  DEFAULT_PREFERENCES,
  followPreferences,
  lookInForce,
  preferencesNow,
  scopeInForce,
  usePreferences,
  useProjectLooks,
} from "./preferences.ts";
import { useProject } from "./project.ts";
import {
  followProjectLooks,
  setLookFor,
  usePersonalLooks,
} from "./project-looks.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const initialProject = useProject.getState();
const MOSS = { customLook: null, look: "moss" } as const;
const CLAY = { customLook: null, look: "clay" } as const;

describe("the editor's colours for a project (ADR 0013)", () => {
  let stop: () => void = () => undefined;

  beforeEach(() => {
    fakeApi.reset();
    fakeApi.respond("profile.set", (input) => input);
    usePreferences.getState().setAll(DEFAULT_PREFERENCES);
    usePersonalLooks.setState({ byProject: {}, changed: new Set() });
    useProject.setState({ settings: defaultSettings("/repo") });
    const stops = [followPreferences(), followProjectLooks()];
    stop = () => {
      for (const s of stops) {
        s();
      }
    };
  });

  afterEach(() => {
    stop();
    useProject.setState(initialProject, true);
    useProjectLooks.setState({ mine: null, project: null });
  });

  it("draws the person's own look where the project sets none", () => {
    usePreferences.getState().set("look", "tide");
    expect(scopeInForce(useProjectLooks.getState())).toBe("everywhere");
    expect(
      lookInForce(preferencesNow(), useProjectLooks.getState()).light.accent
    ).toBe(lookOf("tide").light.accent);
  });

  it("draws the project's look over the person's own, and theirs for the project over both", () => {
    usePreferences.getState().set("look", "tide");
    useProject.setState({
      settings: { ...defaultSettings("/repo"), editorColors: MOSS },
    });
    expect(useProjectLooks.getState().project).toEqual(MOSS);
    expect(scopeInForce(useProjectLooks.getState())).toBe("project");
    expect(document.getElementById("editor-colors")?.textContent).toBe(
      editorColorsCss(lookOf("moss"))
    );
    usePersonalLooks.getState().set("/repo", CLAY);
    expect(scopeInForce(useProjectLooks.getState())).toBe("mine");
    expect(
      lookInForce(preferencesNow(), useProjectLooks.getState()).light.accent
    ).toBe(lookOf("clay").light.accent);
  });

  it("reads only the open project's look of the person's", () => {
    usePersonalLooks.getState().set("/other", CLAY);
    expect(useProjectLooks.getState().mine).toBeNull();
  });

  it("ignores a project's look it cannot read", () => {
    useProject.setState({
      settings: {
        ...defaultSettings("/repo"),
        editorColors: { customLook: null, look: "custom" },
      },
    });
    expect(useProjectLooks.getState().project).toBeNull();
  });

  it("keeps the person's look for the project in their profile, under the project's own name", async () => {
    await setLookFor("mine", CLAY);
    expect(usePersonalLooks.getState().byProject["/repo"]).toEqual(CLAY);
    expect(
      fakeApi.calls.find((c) => c.method === "profile.set")?.input
    ).toEqual({ preferences: { "editorColors:/repo": CLAY } });
  });

  it("keeps the project's look in its settings, and takes it out again", async () => {
    fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
    await setLookFor("project", MOSS);
    const saves = () =>
      fakeApi.calls
        .filter((c) => c.method === "settings.set")
        .map((c) => c.input as { editorColors?: unknown });
    expect(saves()[0]?.editorColors).toEqual(MOSS);
    await setLookFor("project", null);
    expect(saves()[1]).not.toHaveProperty("editorColors");
  });

  it("keeps the person's own look for every project in their preferences", async () => {
    await setLookFor("everywhere", CLAY);
    expect(usePreferences.getState().look).toBe("clay");
    await setLookFor("everywhere", null);
    expect(usePreferences.getState().look).toBe(DEFAULT_PREFERENCES.look);
  });
});
