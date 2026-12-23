// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FileDropBox, useFilePicker } from "../components/file-drop.tsx";
import { Canvas } from "./canvas.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const addImages = vi.hoisted(() => vi.fn());
vi.mock("./items.ts", async (original) => ({
  ...(await original<typeof import("./items.ts")>()),
  addImages,
}));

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

let root: Root;

const canvas = () => document.querySelector("[data-canvas]");

/** A drag event over the canvas that carries files, and what the canvas made of it. */
const dragged = (type: string, files: readonly File[] = []) => {
  const e = new DragEvent(type, { bubbles: true, cancelable: true });
  const data = { dropEffect: "none", files, types: ["Files"] };
  Object.defineProperty(e, "dataTransfer", { value: data });
  canvas()?.dispatchEvent(e);
  return data;
};

beforeEach(async () => {
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild as HTMLElement);
  await act(async () => {
    root.render(
      <>
        <Canvas />
        <AnotherBox />
      </>
    );
    await Promise.resolve();
  });
});

afterEach(() => {
  act(() => root.unmount());
  addImages.mockClear();
});

it("takes the pictures dropped on it while a composer is open beside it", () => {
  const picture = new File(["x"], "shot.png", { type: "image/png" });
  dragged("dragover", [picture]);
  act(() => {
    dragged("drop", [picture]);
  });
  expect(addImages).toHaveBeenCalledExactlyOnceWith(
    [picture],
    expect.anything()
  );
});

it("takes pictures dragged from the desktop while a composer is open beside it", () => {
  expect(dragged("dragover").dropEffect).toBe("copy");
});

it("takes a pasted picture, unless something on the page took it first", () => {
  const picture = new File(["x"], "shot.png", { type: "image/png" });
  const paste = () => {
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", { value: { files: [picture] } });
    act(() => {
      canvas()?.dispatchEvent(e);
    });
  };
  const take = (e: Event) => e.preventDefault();
  document.addEventListener("paste", take);
  paste();
  document.removeEventListener("paste", take);
  expect(addImages).not.toHaveBeenCalled();
  paste();
  expect(addImages).toHaveBeenCalledOnce();
});
