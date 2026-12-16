// @vitest-environment happy-dom
import "../../testing/fake-browser.ts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: Root;
let container: HTMLElement;

const shown = () =>
  document.querySelector('[data-slot="tooltip-content"][data-open]') !== null;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
});

describe("a tooltip", () => {
  it("closes on Escape and lets the key go on to what the person opened", () => {
    act(() =>
      mounted.render(
        <Tooltip>
          <TooltipTrigger render={<button type="button">Resolve</button>} />
          <TooltipContent>Resolve</TooltipContent>
        </Tooltip>
      )
    );
    const button = container.querySelector("button") as HTMLButtonElement;
    act(() => {
      button.dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" })
      );
    });
    expect(shown()).toBe(true);

    const heard: string[] = [];
    const listen = (e: KeyboardEvent) => heard.push(e.key);
    window.addEventListener("keydown", listen);
    act(() => {
      button.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
      );
    });
    window.removeEventListener("keydown", listen);

    expect(shown()).toBe(false);
    expect(heard).toEqual(["Escape"]);
  });
});
