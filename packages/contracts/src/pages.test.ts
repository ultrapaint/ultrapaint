import { describe, expect, it } from "@effect/vitest";
import { Exit, Schema } from "effect";
import { CanvasLayout } from "./pages.ts";

const decode = Schema.decodeUnknownExit(CanvasLayout);

const layoutWith = (animations: unknown) => ({
  animations,
  frames: {},
  version: 1,
});

describe("a canvas's saved animations (ADR 0012)", () => {
  it("are each an id, a name, a start page and its presses, each waiting a while or not", () => {
    const animations = [
      {
        id: "a_1",
        name: "Checkout",
        presses: [{ node: "buy" }, { after: 400, node: "done" }],
        start: "cart.page.json",
      },
    ];
    expect(
      Schema.decodeUnknownSync(CanvasLayout)(layoutWith(animations))
    ).toMatchObject({ animations });
  });

  it("are left out of a layout written before there were any", () => {
    expect(Exit.isSuccess(decode({ frames: {}, version: 1 }))).toBe(true);
  });

  it("refuse a press of no element, a wait below 0, and one with no start", () => {
    const one = (fields: object) =>
      decode(
        layoutWith([
          {
            id: "a_1",
            name: "Checkout",
            presses: [],
            start: "cart.page.json",
            ...fields,
          },
        ])
      );
    expect(Exit.isSuccess(one({}))).toBe(true);
    expect(Exit.isFailure(one({ presses: [{ node: "" }] }))).toBe(true);
    expect(Exit.isFailure(one({ presses: [{ after: -1, node: "buy" }] }))).toBe(
      true
    );
    expect(Exit.isFailure(one({ start: "" }))).toBe(true);
  });
});
