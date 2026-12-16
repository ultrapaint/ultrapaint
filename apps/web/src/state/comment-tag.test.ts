import { describe, expect, it } from "vitest";
import { mentionAt, pickMention, tagParts, tagsAgent } from "./comment-tag.ts";

describe("the agent tag", () => {
  it.each([
    "@Ultrapaint make it bolder",
    "Make it bolder @ultrapaint",
    "make it bolder, @ULTRAPAINT.",
    "(@Ultrapaint) bigger",
    "line one\n@Ultrapaint",
  ])("is found in %j", (text) => {
    expect(tagsAgent(text)).toBe(true);
  });

  it.each([
    "Make it bolder",
    "@Ultrapaintx make it bolder",
    "@Ultrapaint-bot make it bolder",
    "write to me@ultrapaint",
    "@@Ultrapaint",
    "Ultrapaint, make it bolder",
  ])("is not found in %j", (text) => {
    expect(tagsAgent(text)).toBe(false);
  });

  it("cuts the text at each tag, as written", () => {
    expect(tagParts("Hey @ultrapaint, bolder; @Ultrapaint")).toEqual([
      { tag: false, text: "Hey " },
      { tag: true, text: "@ultrapaint" },
      { tag: false, text: ", bolder; " },
      { tag: true, text: "@Ultrapaint" },
    ]);
    expect(tagParts("No tag")).toEqual([{ tag: false, text: "No tag" }]);
  });
});

describe("the tag being typed", () => {
  it("is an @ at the start or after a space, then the start of the name", () => {
    expect(mentionAt("@", 1)).toEqual({ start: 0 });
    expect(mentionAt("Bolder @ul", 10)).toEqual({ start: 7 });
    expect(mentionAt("Bolder @ULTRA", 13)).toEqual({ start: 7 });
    expect(mentionAt("Bolder (@u", 10)).toEqual({ start: 8 });
  });

  it("is none inside a word, past the name, or after a space", () => {
    expect(mentionAt("me@", 3)).toBeNull();
    expect(mentionAt("@@u", 3)).toBeNull();
    expect(mentionAt("@ux", 3)).toBeNull();
    expect(mentionAt("@ul ", 4)).toBeNull();
    expect(mentionAt("Bolder", 6)).toBeNull();
  });

  it("is looked for before the caret alone", () => {
    expect(mentionAt("@ul bolder", 3)).toEqual({ start: 0 });
    expect(mentionAt("@ul bolder", 10)).toBeNull();
  });

  it("is completed with a space after it, and the caret past the space", () => {
    expect(pickMention("Bolder @ul", 10, 7)).toEqual({
      caret: 19,
      text: "Bolder @Ultrapaint ",
    });
    // A space already there is kept, not doubled.
    expect(pickMention("@u bolder", 2, 0)).toEqual({
      caret: 12,
      text: "@Ultrapaint bolder",
    });
  });
});
