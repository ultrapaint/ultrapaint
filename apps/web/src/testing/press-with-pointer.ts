import { act } from "react";

/**
 * A press of the mouse on `el` as a browser makes it: the focus goes to it unless the press is
 * prevented, and its click says it was one press (`detail`), which a click made by a key does not.
 */
export const pressWithPointer = (el: Element | null) => {
  const init = { bubbles: true, button: 0, cancelable: true, detail: 1 };
  act(() => {
    if (el?.dispatchEvent(new MouseEvent("mousedown", init))) {
      (el as HTMLElement).focus();
    }
    el?.dispatchEvent(new MouseEvent("mouseup", init));
    el?.dispatchEvent(new MouseEvent("click", init));
  });
};
