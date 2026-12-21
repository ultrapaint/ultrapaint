// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { Skill } from "@ultrapaint/contracts/skills";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSkills } from "../state/skills.ts";
import { SkillsGroup, skillToggled } from "./settings-agents.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const design = { name: "ultrapaint", source: "built-in" as const };
const grilling = {
  file: ".claude/skills/grilling/SKILL.md",
  name: "grilling",
  source: "project" as const,
};

describe("a skill turned on or off", () => {
  it("turns a project's skill on by its file, kept in the settings", () => {
    expect(skillToggled(undefined, grilling, true)).toEqual({
      enabled: [".claude/skills/grilling/SKILL.md"],
    });
    expect(
      skillToggled({ enabled: [grilling.file] }, grilling, false)
    ).toBeUndefined();
  });

  it("turns a linked skill off whichever of its files the settings name, and on by its own", () => {
    const linked = {
      ...grilling,
      aliases: [".agents/skills/grilling/SKILL.md"],
    };
    expect(
      skillToggled(
        { enabled: [".agents/skills/grilling/SKILL.md"] },
        linked,
        false
      )
    ).toBeUndefined();
    expect(
      skillToggled(
        { enabled: [".agents/skills/grilling/SKILL.md"] },
        linked,
        true
      )
    ).toEqual({ enabled: [".claude/skills/grilling/SKILL.md"] });
  });

  it("turns the design skill off by its name, and on again by leaving it out", () => {
    const off = skillToggled({ briefing: "full" }, design, false);
    expect(off).toEqual({ briefing: "full", disabled: ["ultrapaint"] });
    expect(skillToggled(off, design, true)).toEqual({ briefing: "full" });
  });
});

/** A skill as the server lists it. */
const listed = (skill: Partial<Skill> & Pick<Skill, "name" | "source">) => ({
  enabled: true,
  summary: "",
  text: "",
  title: skill.name,
  ...skill,
});

describe("Settings › Skills", () => {
  let mounted: Root | undefined;
  let container: HTMLElement;

  /** Settings › Skills with the server's list of `skills` read. */
  const open = (skills: readonly Skill[]) => {
    useSkills.setState({ installed: [], loaded: true, skills: [...skills] });
    container = document.createElement("div");
    const root = createRoot(container);
    mounted = root;
    act(() =>
      root.render(<SkillsGroup config={undefined} onChange={() => undefined} />)
    );
  };

  /** What a row's title says, by the switch it labels. */
  const titleOf = (name: string) =>
    container.querySelector(`label[for="settings-skill-${name}"]`)?.textContent;

  afterEach(() => {
    act(() => mounted?.unmount());
    mounted = undefined;
    useSkills.setState({ installed: [], loaded: false, skills: [] });
  });

  it("says which release of the design skill this Ultrapaint carries, beside its name", () => {
    open([
      listed({ ...design, title: "Ultrapaint", version: "0.1.0" }),
      listed({ ...grilling, title: "grilling" }),
    ]);
    expect(titleOf("ultrapaint")).toBe("Ultrapaintv0.1.0");
    expect(titleOf("grilling")).toBe("grilling");
  });

  it("says no release for a design skill that names none", () => {
    open([listed({ ...design, title: "Ultrapaint" })]);
    expect(titleOf("ultrapaint")).toBe("Ultrapaint");
  });

  it("gives the command that installs the design skill from its own repository", () => {
    open([listed({ ...design, title: "Ultrapaint", version: "0.1.0" })]);
    expect(container.textContent).toContain("npx skills add ultrapaint/skills");
  });
});
