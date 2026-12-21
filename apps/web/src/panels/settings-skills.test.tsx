// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type {
  DesignSkillCopy,
  Skill,
  SkillsConfig,
} from "@ultrapaint/contracts/skills";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSkills } from "../state/skills.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { SkillsGroup, skillsWith, skillToggled } from "./settings-agents.tsx";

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

  /**
   * Settings › Skills with the server's list of `skills` read, the project's `copy` of the design
   * skill when it keeps one, and the settings' skills `config`; what the form is told is `changed`.
   */
  const open = (
    skills: readonly Skill[],
    options: { config?: SkillsConfig; copy?: DesignSkillCopy } = {}
  ) => {
    useSkills.setState({
      ...(options.copy && { copy: options.copy }),
      installed: [],
      loaded: true,
      skills: [...skills],
    });
    container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    mounted = root;
    act(() =>
      root.render(
        <SkillsGroup
          config={options.config}
          onChange={(config) => changed.push(config)}
        />
      )
    );
  };
  let changed: (SkillsConfig | undefined)[] = [];

  /** The design skill as the server lists it, at Ultrapaint's release. */
  const shipped = listed({ ...design, title: "Ultrapaint", version: "0.1.0" });

  /** The project's copy of the design skill, an older release. */
  const olderCopy: DesignSkillCopy = {
    folder: ".agents/skills/ultrapaint",
    missing: [],
    unsupported: [],
    version: "0.0.9",
  };

  /** The button whose text is `text`. */
  const buttonOf = (text: string) =>
    [...container.querySelectorAll("button")].find(
      (b) => b.textContent === text
    );

  /** What the row of the setting `setting` says. */
  const rowText = (setting: string) =>
    container.querySelector(`[data-setting="${setting}"]`)?.textContent ?? "";

  /** What a row's title says, by the switch it labels. */
  const titleOf = (name: string) =>
    container.querySelector(`label[for="settings-skill-${name}"]`)?.textContent;

  afterEach(() => {
    act(() => mounted?.unmount());
    container.remove();
    mounted = undefined;
    changed = [];
    fakeApi.reset();
    useSkills.setState({
      copy: undefined,
      installed: [],
      loaded: false,
      skills: [],
    });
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

  it("says which design skill the project's chats are told, and the version of each", () => {
    open([shipped], {
      config: { designSkill: "project" },
      copy: olderCopy,
    });
    expect(titleOf("ultrapaint")).toBe("Ultrapaintv0.1.0");
    const row = rowText("skills-copy-used");
    expect(row).toContain("v0.0.9");
    expect(row).toContain(".agents/skills/ultrapaint");
    expect(buttonOf("This project’s")?.getAttribute("aria-pressed")).toBe(
      "true"
    );
    expect(buttonOf("Ultrapaint’s")?.getAttribute("aria-pressed")).toBe(
      "false"
    );
  });

  it("chooses between Ultrapaint's skill and this project's copy, Ultrapaint's when never chosen", () => {
    open([shipped], { copy: olderCopy });
    expect(buttonOf("Ultrapaint’s")?.getAttribute("aria-pressed")).toBe("true");
    act(() => buttonOf("This project’s")?.click());
    expect(changed).toEqual([{ designSkill: "project" }]);
  });

  it("keeps no choice in the settings once Ultrapaint's, the default, is chosen again", () => {
    expect(
      skillsWith({ designSkill: "project" }, { designSkill: "ultrapaint" })
    ).toBeUndefined();
  });

  it("says when the project's copy is another version, and saves Ultrapaint's over it", async () => {
    fakeApi.respond("skills.install", ({ into }) => `${into}/ultrapaint`);
    open([shipped], { copy: olderCopy });
    const row = rowText("skills-copy-used");
    expect(row).toContain(
      "This project’s is v0.0.9, in .agents/skills/ultrapaint."
    );
    expect(row).toContain("Ultrapaint’s is v0.1.0.");
    expect(row.match(/v0\.0\.9/g)).toHaveLength(1);
    act(() => buttonOf("Save Ultrapaint’s in .agents/skills")?.click());
    await act(() => fakeApi.requested("skills.install"));
    expect(fakeApi.calls).toContainEqual({
      input: { into: ".agents/skills" },
      method: "skills.install",
    });
  });

  it("offers to save Ultrapaint's over a copy that says no version", () => {
    const { version: _, ...unnumbered } = olderCopy;
    open([shipped], { copy: unnumbered });
    const row = rowText("skills-copy-used");
    expect(row).toContain("in .agents/skills/ultrapaint, with no version.");
    expect(row).toContain("Ultrapaint’s is v0.1.0.");
    expect(buttonOf("Save Ultrapaint’s in .agents/skills")).toBeDefined();
  });

  it("says which capabilities a chosen copy names that Ultrapaint gives chats nothing for", () => {
    open([shipped], {
      config: { designSkill: "project" },
      copy: { ...olderCopy, unsupported: ["a sketchpad", "a whiteboard"] },
    });
    expect(rowText("skills-copy-used")).toContain(
      "Ultrapaint gives chats nothing for “a sketchpad” and “a whiteboard”, which this copy names."
    );
  });

  it("says which files reviews read that a chosen copy lacks", () => {
    open([shipped], {
      config: { designSkill: "project" },
      copy: { ...olderCopy, missing: ["references/review.md"] },
    });
    expect(rowText("skills-copy-used")).toContain(
      "This copy has no references/review.md, which reviews read: they go on without it."
    );
  });

  it("says chats get Ultrapaint's while the chosen copy can't be read, which file to fix, and offers to save over it", () => {
    open([shipped], {
      config: { designSkill: "project" },
      copy: {
        folder: ".agents/skills/ultrapaint",
        missing: [],
        unreadable: ".agents/skills/ultrapaint/SKILL.md",
        unsupported: [],
      },
    });
    const row = rowText("skills-copy-used");
    expect(row).toContain(
      "This project’s copy can’t be read, so chats get Ultrapaint’s. Fix .agents/skills/ultrapaint/SKILL.md, or save Ultrapaint’s over the copy."
    );
    expect(row).not.toContain("with no version");
    expect(buttonOf("Save Ultrapaint’s in .agents/skills")).toBeDefined();
  });

  it("says chats get Ultrapaint's once the chosen copy is gone", () => {
    open([shipped], { config: { designSkill: "project" } });
    expect(rowText("skills-copy-used")).toContain(
      "This project has no copy of the design skill now, so chats get Ultrapaint’s."
    );
    expect(buttonOf("This project’s")?.getAttribute("aria-pressed")).toBe(
      "true"
    );
  });

  it("shows only Ultrapaint's skill and how to save it in the project when the project keeps no copy", () => {
    open([shipped]);
    expect(rowText("skills-copy-used")).toBe("");
    expect(buttonOf("This project’s")).toBeUndefined();
    expect(rowText("install-skill")).toContain("Save in this repository");
  });
});
