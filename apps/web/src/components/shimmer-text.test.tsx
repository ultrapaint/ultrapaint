// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ShimmerText } from "./shimmer-text.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// Through a path: happy-dom's own `URL` is not one Node reads a file by.
const CSS = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");

/** Each `@keyframes` block of styles.css (closed by a `}` at the line's start), by name. */
const KEYFRAMES_RE = /^@keyframes ([\w-]+) \{\n([\s\S]*?)\n\}/gm;
/** A property set in a block. */
const PROPERTY_RE = /([\w-]+)\s*:/g;
/** The keyframes a utility's animation runs. */
const ANIMATION_RE = /^@utility ([\w-]+) \{[^@]*?animation: ([\w-]+)/gm;

const keyframes = new Map(
  [...CSS.matchAll(KEYFRAMES_RE)].map(([, name, steps]) => [
    name,
    new Set([...(steps ?? "").matchAll(PROPERTY_RE)].map((m) => m[1])),
  ])
);
const animations = new Map(
  [...CSS.matchAll(ANIMATION_RE)].map(([, utility, name]) => [utility, name])
);

let mounted: Root;
let container: HTMLElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
});

describe("ShimmerText", () => {
  it("is read once while it shimmers: its light is a copy hidden from assistive technology", () => {
    act(() => mounted.render(<ShimmerText>Thinking</ShimmerText>));
    const text = container.firstElementChild as HTMLElement;
    const windowEl = text.querySelector('[aria-hidden="true"]');
    expect(windowEl?.className).toBe("shimmer-window");
    expect(windowEl?.firstElementChild?.className).toBe("shimmer-light");
    expect(windowEl?.textContent).toBe("Thinking");
    expect(text.textContent).toBe("ThinkingThinking");
  });

  it("is the text alone when it does not shimmer", () => {
    act(() =>
      mounted.render(
        <ShimmerText className="truncate" on={false}>
          Thinking
        </ShimmerText>
      )
    );
    expect(container.innerHTML).toBe('<span class="truncate">Thinking</span>');
  });

  it("moves its window and its light by transforms alone, which the compositor runs without painting the page (ADR 0008)", () => {
    for (const utility of ["shimmer-window", "shimmer-light"]) {
      const name = animations.get(utility) ?? "";
      expect(keyframes.get(name)).toEqual(new Set(["transform"]));
    }
  });
});
