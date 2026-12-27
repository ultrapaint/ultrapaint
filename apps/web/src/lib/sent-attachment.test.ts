import { describe, expect, it } from "vitest";
import { sentAttachment } from "./sent-attachment.ts";

const FILE_WORDS = /json|\//;

describe("what a sent prompt had attached", () => {
  it.each([
    ["Hero @ designs/shop/home.page.json", "layer", "Hero"],
    [
      "Save @ checkout @ designs/shop/home.page.json",
      "layer",
      "Save @ checkout",
    ],
    ["sketch.PNG", "image", "sketch.PNG"],
    ["Home screenshot", "image", "Home screenshot"],
    ["notes/brief.md", "file", "brief.md"],
    ["notes @ home.txt", "file", "notes @ home.txt"],
    ["Radius 12 px", "pick", "Radius 12 px"],
  ] as const)("%s is a %s named %s", (label, kind, name) => {
    expect(sentAttachment(label)).toEqual({ kind, name });
  });

  it("names a page as the editor does, never by its file", () => {
    const page = sentAttachment("designs/shop/home.page.json");
    expect(page.kind).toBe("page");
    expect(page.name).not.toMatch(FILE_WORDS);
  });
});
