import { settled } from "@ultrapaint/system-components/testing/controls";
import { act } from "react";

/**
 * Enter pressed where the focus is, as a browser does it: a button that leaves the key alone is
 * clicked by it, and a field's form submitted, neither of which happy-dom does for a key sent by a
 * script. The test runs under `vi.useFakeTimers()`.
 */
export const pressEnter = async () => {
  const at = document.activeElement;
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key: "Enter",
  });
  act(() => {
    if (!at?.dispatchEvent(event)) {
      return;
    }
    if (at instanceof HTMLButtonElement) {
      at.click();
    } else if (at instanceof HTMLInputElement) {
      at.form?.requestSubmit();
    }
  });
  await settled();
};
