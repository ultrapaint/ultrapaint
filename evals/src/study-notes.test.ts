import { assert, describe, it } from "@effect/vitest";
import { aspectsOf, motionTags, tagsOf } from "./study-notes.ts";

describe("a study's note", () => {
  it("names what it read by aspect and field, whatever the study called it", () => {
    assert.deepStrictEqual(
      aspectsOf({
        capture: "ok",
        color: { mutedText: "#666", text: "#111" },
        domain: "finance",
        key: "site-one",
        surfaces: { box: [0, 0, 1, 1], elevation: 1 },
        typography: { sizes: 4 },
      }),
      [
        "color",
        "color.mutedText",
        "color.text",
        "surfaces",
        "surfaces.elevation",
        "type",
        "type.sizes",
      ]
    );
  });

  it("is read through the phone study's wrapper, to its answer", () => {
    const note = {
      answer: { color: { theme: "light" }, screenKind: "Settings Page" },
      meta: { platform: "ios" },
    };
    assert.deepStrictEqual(aspectsOf(note), ["color", "color.theme"]);
  });

  it("tags the item with the kinds it was sorted into", () => {
    assert.deepStrictEqual(
      tagsOf({
        answer: { color: { theme: "light" }, screenKind: "Settings Page" },
        meta: { platform: "ios" },
      }),
      ["platform:ios", "screenKind:settings-page", "theme:light"]
    );
  });

  it("keeps a source's own tags as the study wrote them", () => {
    assert.deepStrictEqual(
      tagsOf({ character: "expressive", tags: ["category:clean", "", 3] }),
      ["category:clean", "character:expressive"]
    );
  });
});

describe("a motion capture", () => {
  it("tags a site that does not move as still, and one that asks for reduced motion", () => {
    assert.deepStrictEqual(
      motionTags({
        animations: [],
        page: { gsap: null, libraries: { reducedMotionQuery: true } },
      }),
      ["motion:still", "reducedMotion:respected"]
    );
  });
});
