import { describe, expect, it } from "vitest";
import { settle, stepFor } from "./number-field.tsx";

describe("a number field's steps", () => {
  it("are ten with Shift and the fine step with Alt", () => {
    const keys = { altKey: false, shiftKey: false };
    expect(stepFor(keys, 10, 1)).toBe(10);
    expect(stepFor({ ...keys, shiftKey: true }, 10, 1)).toBe(100);
    expect(stepFor({ ...keys, altKey: true }, 10, 1)).toBe(1);
  });

  it("settle on the fine step, within the bounds", () => {
    expect(settle(0.1 + 0.2, { fine: 0.01 })).toBe(0.3);
    expect(settle(1.4, { fine: 0.01, max: 1, min: 0 })).toBe(1);
    expect(settle(-3, { fine: 1, min: 0 })).toBe(0);
  });
});
