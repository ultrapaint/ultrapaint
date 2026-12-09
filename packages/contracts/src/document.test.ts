import { describe, expect, it } from "@effect/vitest";
import { Cause, Exit, Option, Schema } from "effect";
import { DesignNode } from "./document.ts";

const decode = Schema.decodeUnknownExit(DesignNode);

/** Why a node does not decode, as an agent is told. */
const refusalOf = (node: unknown) =>
  Exit.match(decode(node), {
    onFailure: (cause) =>
      Option.match(Cause.findErrorOption(cause), {
        onNone: () => "",
        onSome: (error) => error.message,
      }),
    onSuccess: () => "",
  });

describe("a node's size", () => {
  it("refused, names every form it takes and the fields a percentage or a token goes on", () => {
    for (const [field, value, lengths] of [
      ["width", "50%", ["maxWidth", "minWidth"]],
      ["width", "$container-3xl", ["maxWidth", "minWidth"]],
      ["height", "auto", ["maxHeight", "minHeight"]],
    ] as const) {
      const refusal = refusalOf({
        children: [],
        id: "c_1",
        type: "column",
        [field]: value,
      });
      for (const named of [
        `${field} takes`,
        "a number",
        '"fill"',
        '"hug"',
        ...lengths,
      ]) {
        expect(refusal, `${field}: ${value}`).toContain(named);
      }
    }
  });

  it("refused at a breakpoint, says the same", () => {
    expect(
      refusalOf({
        at: { md: { width: "50%" } },
        children: [],
        id: "c_1",
        type: "column",
      })
    ).toContain("maxWidth");
  });

  it("takes pixels, fill and hug", () => {
    for (const width of [320, "fill", "hug"]) {
      expect(
        Exit.isSuccess(
          decode({ children: [], id: "c_1", type: "column", width })
        ),
        String(width)
      ).toBe(true);
    }
  });
});

describe("a node's animation (ADR 0012)", () => {
  it("is a node's own field, its ends and transition held to their ranges", () => {
    const moving = (animation: unknown) =>
      refusalOf({ animation, children: [], id: "c_1", type: "column" });
    expect(
      moving({
        delay: 120,
        from: { at: "c_2", opacity: 0, y: 24 },
        transition: { bounce: 0.2, duration: 500, type: "spring" },
      })
    ).toBe("");
    expect(
      moving({
        transition: { curve: [0.22, 1, 0.36, 1], duration: 320, type: "ease" },
      })
    ).toBe("");
    expect(moving({ transition: { bounce: 3, type: "spring" } })).not.toBe("");
    expect(moving({ transition: { type: "bounce" } })).not.toBe("");
    expect(
      moving({ from: { opacity: 2 }, transition: { type: "instant" } })
    ).not.toBe("");
  });

  it("plays on its page entering, its page leaving, or a press of an element of it", () => {
    const moving = (animation: unknown) =>
      refusalOf({ animation, children: [], id: "c_1", type: "column" });
    const spring = { duration: 300, type: "spring" };
    const before = { from: { opacity: 0 }, transition: spring };
    expect(moving(before)).toBe("");
    expect(
      Schema.decodeUnknownSync(DesignNode)({
        animation: before,
        children: [],
        id: "c_1",
        type: "column",
      })
    ).toMatchObject({ animation: before });
    expect(moving({ ...before, on: "leave" })).toBe("");
    expect(moving([before, { ...before, on: { press: "c_2" } }])).toBe("");
    expect(moving({ ...before, on: "hover" })).not.toBe("");
    expect(moving({ ...before, on: "enter" })).not.toBe("");
    expect(moving({ ...before, on: { press: "" } })).not.toBe("");
    expect(moving({ ...before, on: { press: 2 } })).not.toBe("");
  });
});

describe("a link's page change (ADR 0012)", () => {
  const leading = (pageChange: unknown) =>
    refusalOf({
      children: [],
      id: "c_1",
      link: "next.page.json",
      pageChange,
      type: "column",
    });

  it("is a style, a push's way, a transition and a morph's pairs", () => {
    expect(leading({ style: "cut" })).toBe("");
    expect(leading({ style: "fade" })).toBe("");
    expect(
      leading({
        direction: "up",
        style: "push",
        transition: { bounce: 0, duration: 450, type: "spring" },
      })
    ).toBe("");
    expect(leading({ pairs: { card: "hero" }, style: "morph" })).toBe("");
    // A pair to none breaks the match the editor would make.
    expect(leading({ pairs: { badge: null }, style: "morph" })).toBe("");
  });

  it("refuses a style or a way there is none of, and a pair to no id", () => {
    expect(leading({ style: "slide" })).not.toBe("");
    expect(leading({ direction: "back", style: "push" })).not.toBe("");
    expect(leading({ pairs: { card: 2 }, style: "morph" })).not.toBe("");
    expect(leading({})).not.toBe("");
  });

  it("is the node's own: a breakpoint's fields hold none", () => {
    const decoded = Schema.decodeUnknownSync(DesignNode)({
      at: { md: { gap: 8, pageChange: { style: "fade" } } },
      children: [],
      id: "c_1",
      type: "column",
    });
    expect(decoded.at).toEqual({ md: { gap: 8 } });
  });
});

describe("a node turned, scaled and clipped", () => {
  it("keeps its designed turn, scale, origin and clip, at a breakpoint too", () => {
    const node = {
      at: { md: { origin: "center", rotate: 0, scale: 1 } },
      children: [],
      clip: true,
      id: "c_1",
      origin: "top left",
      rotate: -6,
      scale: 1.1,
      type: "row",
    };
    expect(Schema.decodeUnknownSync(DesignNode)(node)).toEqual(node);
  });

  it("refuses an origin that is not a point of its box, and a scale below 0", () => {
    const box = (fields: object) =>
      refusalOf({ children: [], id: "c_1", type: "group", ...fields });
    expect(box({ origin: "middle" })).not.toBe("");
    expect(box({ scale: -1 })).not.toBe("");
  });
});
