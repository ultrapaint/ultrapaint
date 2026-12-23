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
    // `detail` counts the clicks: without one it is a key's click, which a control takes as another.
    target.dispatchEvent(new MouseEvent("click", { ...PRESS, detail: 1 }));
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

/**
 * Adds `data` to what a field holds, through the element's own setter as the browser does: React
 * watches what is assigned to `value`. The caret goes to the end with it; moving it there by hand
 * tells ui-sdk of a selection before the input, which puts the old value back.
 */
const write = (field: HTMLInputElement | HTMLTextAreaElement, data: string) =>
  Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(field),
    "value"
  )?.set?.call(field, field.value + data);

/** Types `text` at the end of a field that is focused for it, a character at a time. */
export const typeIn = async (
  field: HTMLInputElement | HTMLTextAreaElement | null,
  text: string
) => {
  if (!field) {
    throw new Error("nothing to type in");
  }
  act(() => field.focus());
  for (const data of text) {
    act(() => {
      const typed = {
        bubbles: true,
        composed: true,
        data,
        inputType: "insertText",
      };
      if (
        field.dispatchEvent(
          new InputEvent("beforeinput", { ...typed, cancelable: true })
        )
      ) {
        write(field, data);
        field.dispatchEvent(new InputEvent("input", typed));
      }
    });
    // biome-ignore lint/performance/noAwaitInLoops: one key follows the other
    await settled();
  }
};
