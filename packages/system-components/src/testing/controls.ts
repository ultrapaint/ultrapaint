import { act } from "react";
import { vi } from "vitest";

/**
 * Lets ui-sdk's controls finish what they do a microtask or a frame after a press (placing a
 * popup, moving the focus). The test runs under `vi.useFakeTimers()`.
 */
export const settled = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(20);
  });

/** Presses `key` where the focus is. */
export const pressKey = async (key: string) => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key })
    );
  });
  await settled();
};
