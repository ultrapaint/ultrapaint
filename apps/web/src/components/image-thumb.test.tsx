// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ImageChip } from "../lib/file-chips.ts";
import { ImageThumbs } from "./image-thumb.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: Root;
let container: HTMLElement;

const chip = (id: string, name: string): ImageChip => ({
  dataUrl: `data:image/png;base64,${id}`,
  id,
  kind: "image",
  name,
});

/** A message box with pictures over it, as each place that takes them has. */
const Box = ({ given }: { given: readonly ImageChip[] }) => {
  const [chips, setChips] = useState(given);
  return (
    <>
      <ImageThumbs
        chips={chips}
        onEmptied={() => container.querySelector("textarea")?.focus()}
        onRemove={(gone) => setChips((now) => now.filter((c) => c !== gone))}
      />
      <textarea aria-label="Message" />
    </>
  );
};

const show = (...given: ImageChip[]) =>
  act(() => mounted.render(<Box given={given} />));
const labels = () =>
  [...container.querySelectorAll("button")].map((b) =>
    b.getAttribute("aria-label")
  );
const remove = (label: string) =>
  act(() => {
    const button = container.querySelector<HTMLElement>(
      `button[aria-label='${label}']`
    );
    button?.focus();
    button?.click();
  });
const focused = () => document.activeElement?.getAttribute("aria-label");

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
});

describe("the pictures over a message box (ADR 0019)", () => {
  it("say their place when they share a name, and only then", async () => {
    await show(chip("a", "Pasted image"), chip("b", "Pasted image"));
    expect(labels()).toEqual([
      "Open picture 1 of 2, Pasted image",
      "Remove picture 1 of 2, Pasted image",
      "Open picture 2 of 2, Pasted image",
      "Remove picture 2 of 2, Pasted image",
    ]);
  });

  it("hand the focus on as they go: to the next one, then the one before, then the text", async () => {
    await show(chip("a", "a.png"), chip("b", "b.png"), chip("c", "c.png"));
    await remove("Remove b.png");
    expect(focused()).toBe("Remove c.png");
    await remove("Remove c.png");
    expect(focused()).toBe("Remove a.png");
    await remove("Remove a.png");
    expect(focused()).toBe("Message");
  });
});
