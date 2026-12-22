// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Markdown } from "./markdown.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);

// Drawn from a module loaded apart: there before a test waits for what it draws, however long a
// busy machine takes to load it.
beforeAll(async () => {
  await import("./markdown-render.tsx");
});

afterEach(() => {
  act(() => root.render(null));
});

describe("markdown's links", () => {
  it("ask before an agent's link opens", async () => {
    await act(() =>
      root.render(<Markdown>{"[the page](https://example.com/page)"}</Markdown>)
    );
    const link = await vi.waitFor(() => {
      const found = host.querySelector<HTMLElement>("[data-streamdown='link']");
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(link.tagName).toBe("BUTTON");
    await act(() => link.click());
    expect(
      document.body.querySelector("[data-streamdown='link-safety-modal']")
    ).not.toBeNull();
  });
});
