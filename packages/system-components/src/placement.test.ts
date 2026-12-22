import { describe, expect, it } from "vitest";
import { type AskedPlacement, placementIn, type Room } from "./placement.ts";

/** A phone's page, 300 by 400, with a trigger 40 by 20 at a place on it. */
const at = (left: number, top: number, popup: Room["popup"]): Room => ({
  boundary: { bottom: 400, left: 0, right: 300, top: 0 },
  popup,
  trigger: { bottom: top + 20, left, right: left + 40, top },
});

const MENU: AskedPlacement = { align: "start", offset: 6, side: "bottom" };
const BESIDE: AskedPlacement = {
  align: "center",
  anyAxis: true,
  offset: 8,
  side: "right",
};

describe("where a popup opens in its frame", () => {
  it("opens as asked where there is room", () => {
    const room = at(100, 100, { height: 100, width: 80 });
    expect(placementIn(MENU, room)).toEqual({ align: "start", side: "bottom" });
    expect(placementIn(BESIDE, room)).toEqual({
      align: "center",
      side: "right",
    });
  });

  it("lines up with its trigger's other edge where it would leave the frame", () => {
    const wide = { height: 100, width: 160 };
    expect(placementIn(MENU, at(250, 100, wide)).align).toBe("end");
    expect(
      placementIn({ ...MENU, align: "end" }, at(10, 100, wide)).align
    ).toBe("start");
  });

  it("keeps the edge asked for where neither fits", () => {
    const room = at(130, 100, { height: 100, width: 200 });
    expect(placementIn(MENU, room).align).toBe("start");
  });

  it("opens below, else above, where neither side has the room", () => {
    const wide = { height: 100, width: 280 };
    expect(placementIn(BESIDE, at(130, 100, wide)).side).toBe("bottom");
    expect(placementIn(BESIDE, at(130, 370, wide)).side).toBe("top");
  });

  it("leaves the turn to the opposite side to ui-sdk", () => {
    const room = at(200, 100, { height: 100, width: 150 });
    expect(placementIn(BESIDE, room).side).toBe("right");
  });

  it("stays on its axis where nothing has the room, or it may not leave it", () => {
    const huge = { height: 390, width: 290 };
    expect(placementIn(BESIDE, at(130, 100, huge)).side).toBe("right");
    const tall = { height: 380, width: 80 };
    expect(placementIn(MENU, at(100, 200, tall)).side).toBe("bottom");
  });
});
