import { vi } from "vitest";

/**
 * Has every `Image` load at once, as large as a small button's picture: happy-dom loads none. The
 * test undoes it with `vi.unstubAllGlobals()`.
 */
export const loadImagesAtOnce = () => {
  vi.stubGlobal(
    "Image",
    class {
      naturalHeight = 80;
      naturalWidth = 160;
      onload: (() => void) | null = null;
      set src(_: string) {
        this.onload?.();
      }
    }
  );
};
