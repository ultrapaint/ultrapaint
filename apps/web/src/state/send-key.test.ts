import "../testing/fake-browser.ts";
import { describe, expect, it } from "vitest";
import { isComposing, isSendKey } from "./send-key.ts";

const enter = (nativeEvent: { isComposing: boolean; keyCode: number }) => ({
  ctrlKey: false,
  key: "Enter",
  metaKey: false,
  nativeEvent,
  shiftKey: false,
});

describe("an input method's keys", () => {
  it("are the method's while it composes", () => {
    expect(isComposing(enter({ isComposing: true, keyCode: 229 }))).toBe(true);
  });

  it("are the method's on the key that ends composing, as Safari sends it", () => {
    const ending = enter({ isComposing: false, keyCode: 229 });
    expect(isComposing(ending)).toBe(true);
    expect(isSendKey(ending, "enter")).toBe(false);
  });

  it("leave a plain Enter to the field", () => {
    const plain = enter({ isComposing: false, keyCode: 13 });
    expect(isComposing(plain)).toBe(false);
    expect(isSendKey(plain, "enter")).toBe(true);
  });
});
