// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useClipboardEvents } from "./shortcuts.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const onPasteEvent = vi.hoisted(() => vi.fn());
vi.mock("./clipboard.ts", async (original) => ({
  ...(await original<typeof import("./clipboard.ts")>()),
  onPasteEvent,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const Clipboard = () => {
  useClipboardEvents();
  return null;
};

it("takes a paste, unless something on the page took it first", () => {
  const root = createRoot(document.createElement("div"));
  act(() => root.render(<Clipboard />));
  const paste = () =>
    document.body.dispatchEvent(
      new Event("paste", { bubbles: true, cancelable: true })
    );
  const take = (e: Event) => e.preventDefault();
  document.addEventListener("paste", take);
  paste();
  document.removeEventListener("paste", take);
  expect(onPasteEvent).not.toHaveBeenCalled();
  paste();
  expect(onPasteEvent).toHaveBeenCalledOnce();
  act(() => root.unmount());
});
