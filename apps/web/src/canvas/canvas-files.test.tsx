// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { FileDropBox, useFilePicker } from "../components/file-drop.tsx";
import { Canvas } from "./canvas.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** The chat's composer, for what it does to the page: files are taken in its box. */
const AnotherBox = () => {
  const picker = useFilePicker();
  return (
    <FileDropBox hint="Drop to attach" onFiles={vi.fn()} picker={picker} />
  );
};

it("takes pictures dragged from the desktop while a composer is open beside it", async () => {
  document.body.innerHTML = "<div></div>";
  const root = createRoot(document.body.firstElementChild as HTMLElement);
  await act(async () => {
    root.render(
      <>
        <Canvas />
        <AnotherBox />
      </>
    );
    await Promise.resolve();
  });
  const over = new DragEvent("dragover", { bubbles: true, cancelable: true });
  const data = { dropEffect: "none", types: ["Files"] };
  Object.defineProperty(over, "dataTransfer", { value: data });
  document.querySelector("[data-canvas]")?.dispatchEvent(over);
  expect(data.dropEffect).toBe("copy");
  act(() => root.unmount());
});
