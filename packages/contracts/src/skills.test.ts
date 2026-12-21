import { describe, expect, it } from "vitest";
import { skillFrontMatter } from "./skills.ts";

describe("a skill's front matter", () => {
  it("gives its name and description, quoted or not", () => {
    expect(
      skillFrontMatter(
        '---\nname: tdd\ndescription: "Test-driven development."\nother: x\n---\n# TDD\n'
      )
    ).toEqual({ description: "Test-driven development.", name: "tdd" });
  });

  it("folds a description over its indented lines", () => {
    expect(
      skillFrontMatter(
        "---\nname: grilling\ndescription: >\n  Ask about a plan\n  one question at a time.\nlicense: MIT\n---\nbody\n"
      )
    ).toEqual({
      description: "Ask about a plan one question at a time.",
      license: "MIT",
      name: "grilling",
    });
  });

  it("gives the release its metadata names, and its licence", () => {
    expect(
      skillFrontMatter(
        '---\nname: ultrapaint\ndescription: "Design rules."\nlicense: MIT\nmetadata:\n  author: someone\n  version: "0.1.0"\n---\n# Ultrapaint\n'
      )
    ).toEqual({
      description: "Design rules.",
      license: "MIT",
      name: "ultrapaint",
      version: "0.1.0",
    });
  });

  it("gives no release when its metadata names none, nor one written outside its metadata", () => {
    expect(
      skillFrontMatter(
        "---\nname: voice\nversion: 2.0.0\nmetadata:\n  author: someone\n---\n# Voice\n"
      )
    ).toEqual({ name: "voice" });
  });

  it("is empty for a file with none", () => {
    expect(skillFrontMatter("# Voice\n\nPlain words.\n")).toEqual({});
  });
});
