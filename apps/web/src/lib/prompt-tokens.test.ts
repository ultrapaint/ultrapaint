import "../testing/fake-browser.ts";
import { describe, expect, it, vi } from "vitest";
import type { Chip } from "../state/attachments.ts";
import {
  commandToken,
  promptText,
  promptValue,
  referenceToken,
} from "./prompt-tokens.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const page = (name: string): Chip => ({
  file: `designs/${name}.page.json`,
  kind: "page",
  name,
  pageId: name,
});

const token = (name: string): Chip => ({
  file: "designs/design-system.json",
  kind: "board",
  name,
  pick: "token",
});

const home = page("Home");
const homeOld = page("Home old");
const primary = token("color-primary-600");

describe("a draft as the prompt's field holds it", () => {
  it("has what the prompt attaches as tokens where the text names it", () => {
    expect(
      promptValue("Use #color-primary-600 on @Home.", [home, primary], [])
    ).toEqual([
      "Use ",
      referenceToken(primary),
      " on ",
      referenceToken(home),
      ".",
    ]);
  });

  it("takes the longest name that fits", () => {
    expect(promptValue("@Home old", [home, homeOld], [])).toEqual([
      referenceToken(homeOld),
    ]);
  });

  it.each(["me@Home", "@Homes", "@Home-page", "Home", "@Pricing"])(
    "leaves %s as text",
    (text) => {
      expect(promptValue(text, [home], [])).toEqual([text]);
    }
  );

  it("has a command it starts with as a token, when there is one by that name", () => {
    expect(promptValue("/sync now", [], ["sync"])).toEqual([
      commandToken("sync"),
      " now",
    ]);
    expect(promptValue("/syncs /sync", [], ["sync"])).toEqual(["/syncs /sync"]);
  });

  it.each([
    "",
    "@Home",
    " @Home\n(@Home) #color-primary-600, ok",
    "/sync @Home old and @Home",
  ])("reads as it was written: %j", (text) => {
    expect(
      promptText(promptValue(text, [home, homeOld, primary], ["sync"]))
    ).toBe(text);
  });
});
