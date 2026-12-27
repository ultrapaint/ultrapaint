import { describe, expect, it } from "vitest";
import { fullMessageTime, messageTime } from "./message-time.ts";

const DAY = /May|14/;
const WHOLE = /Thursday.*2026/;
const at = (...parts: [number, number, number, number, number]) =>
  new Date(...parts).getTime();
const now = at(2026, 4, 14, 18, 0);

describe("a message's time", () => {
  it("is the hour alone today", () => {
    const said = messageTime(at(2026, 4, 14, 9, 5), now);
    expect(said).toContain("9:05");
    expect(said).not.toMatch(DAY);
  });

  it("has its day before today, and its year before this one", () => {
    const day = messageTime(at(2026, 4, 13, 9, 5), now);
    expect(day).toContain("13");
    expect(day).not.toContain("2026");
    expect(messageTime(at(2025, 4, 13, 9, 5), now)).toContain("2025");
  });

  it("is whole in the tooltip, its weekday included", () => {
    expect(fullMessageTime(at(2026, 4, 14, 9, 5))).toMatch(WHOLE);
  });
});
