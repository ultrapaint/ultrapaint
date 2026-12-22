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

const PRESS = { bubbles: true, button: 0, cancelable: true, composed: true };
/** A whole press of the primary button on `target`, as the browser sends it. */
export const press = async (target: Element | null) => {
  if (!target) {
    throw new Error("nothing to press");
  }
  act(() => {
    target.dispatchEvent(
      new PointerEvent("pointerdown", { ...PRESS, pointerType: "mouse" })
    );
    target.dispatchEvent(new MouseEvent("mousedown", PRESS));
    target.dispatchEvent(
      new PointerEvent("pointerup", { ...PRESS, pointerType: "mouse" })
    );
    target.dispatchEvent(new MouseEvent("mouseup", PRESS));
    target.dispatchEvent(new MouseEvent("click", PRESS));
  });
  await settled();
};

/** Presses `key` where the focus is: in the document, or in a frame's own tree (`at.shadow`). */
export const pressKey = async (
  key: string,
  root: DocumentOrShadowRoot = document
) => {
  act(() => {
    root.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        composed: true,
        key,
      })
    );
  });
  await settled();
};
