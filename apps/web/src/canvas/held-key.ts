/**
 * A key that ended something on the canvas, still held: its repeats are for what its press was, so
 * they do nothing more until it is let go or another key is pressed.
 */
export const ignoreHeld = (key: string) => {
  const onKey = (e: KeyboardEvent) => {
    if (e.key === key && e.repeat) {
      e.preventDefault();
      e.stopPropagation();
    } else {
      window.removeEventListener("keydown", onKey, true);
    }
  };
  window.addEventListener("keydown", onKey, true);
};
