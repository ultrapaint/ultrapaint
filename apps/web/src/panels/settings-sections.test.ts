import { describe, expect, it } from "vitest";
import {
  SECTIONS,
  SETTINGS_INDEX,
  searchSettings,
  sectionNamed,
} from "./settings-sections.ts";

describe("the settings' search", () => {
  it("finds a setting by its name, its own first", () => {
    expect(searchSettings("text size")[0]?.id).toBe("text-size");
    expect(searchSettings("send")[0]?.id).toBe("send-key");
  });

  it("finds a setting by the words it is looked for by", () => {
    expect(searchSettings("dark").map((e) => e.id)).toContain("theme");
    expect(searchSettings("hotkeys").map((e) => e.id)).toEqual(["shortcuts"]);
  });

  it("finds Agents at work by calm, agent or animation", () => {
    for (const words of ["calm", "agent", "animation"]) {
      expect(searchSettings(words).map((e) => e.id)).toContain(
        "agents-at-work"
      );
    }
  });

  it("finds the outside agents' rows by connect (ADR 0003)", () => {
    expect(searchSettings("connect")[0]?.id).toBe("mcp");
  });

  it("leaves out the sections not shown", () => {
    expect(
      searchSettings("review", (s) => s !== "review").some(
        (e) => e.section === "review"
      )
    ).toBe(false);
  });

  it("leaves out a row the shell does not give, as in a browser", () => {
    expect(searchSettings("node").map((e) => e.id)).toContain("node");
    expect(
      searchSettings("node", undefined, (c) => c !== "node").map((e) => e.id)
    ).not.toContain("node");
  });

  it("finds the project's references and its file in Sources", () => {
    const [found] = searchSettings("references");
    expect(found?.id).toBe("references");
    expect(found?.section).toBe("sources");
    expect(searchSettings("config").map((e) => e.id)).toContain("project-file");
  });

  it("finds nothing for nothing typed", () => {
    expect(searchSettings("  ")).toEqual([]);
  });

  it("finds the canvas's settings in Canvas, apart from how the editor looks", () => {
    const sectionOf = (id: string) =>
      SETTINGS_INDEX.find((e) => e.id === id)?.section;
    for (const id of ["grid", "comments", "scroll-wheel", "component-click"]) {
      expect(sectionOf(id)).toBe("canvas");
    }
    expect(sectionOf("color-preset")).toBe("appearance");
  });

  it("names each setting once, in a section that exists", () => {
    const ids = SETTINGS_INDEX.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of SETTINGS_INDEX) {
      expect(SECTIONS.some((s) => s.id === e.section)).toBe(true);
    }
  });
});

describe("a section's name", () => {
  it("takes the earlier Preferences to General, and refuses one that doesn't exist", () => {
    expect(sectionNamed("editor")).toBe("general");
    expect(sectionNamed("repository")).toBe("sources");
    expect(sectionNamed("review")).toBe("review");
    expect(sectionNamed("nowhere")).toBeNull();
  });
});
