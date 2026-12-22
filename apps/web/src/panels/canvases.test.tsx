// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { CanvasPicker } from "./canvases.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const initialProject = useProject.getState();
const initialEditor = useEditor.getState();

let mounted: Root;
let container: HTMLElement;

/** The button of a canvas in the open list. */
const rowOf = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("[data-row-button]")].find(
    (button) => button.textContent?.startsWith(name)
  );

const nameField = () =>
  document.querySelector<HTMLInputElement>("input[aria-label^='Name of']");

/** What the server was asked to call the canvases. */
const renames = () =>
  fakeApi.calls
    .filter(({ method }) => method === "canvases.rename")
    .map(({ input }) => input);

beforeEach(async () => {
  vi.useFakeTimers();
  fakeApi.reset();
  fakeApi.respond("canvases.rename", ({ id, name }) => ({
    home: "/",
    id,
    name,
  }));
  useProject.setState({
    canvases: [
      { home: "/", id: "main", name: "Main" },
      { home: "/", id: "next", name: "Next" },
    ],
    info: { configured: true, storage: { mode: "managed" } },
  });
  useEditor.setState({ canvas: "main" });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  act(() => mounted.render(<CanvasPicker />));
  act(() => container.querySelector("button")?.click());
  await settled();
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  useProject.setState(initialProject, true);
  useEditor.setState(initialEditor, true);
  vi.useRealTimers();
});

describe("a canvas in the list", () => {
  it("is opened with Ctrl+Enter", async () => {
    rowOf("Next")?.focus();
    act(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          ctrlKey: true,
          key: "Enter",
        })
      );
    });
    await settled();
    expect(fakeApi.calls).toEqual([
      { input: { canvas: "next" }, method: "canvas.get" },
    ]);
    expect(nameField()).toBeNull();
  });
});

describe("a canvas renamed in the list", () => {
  it("takes the name typed on Enter, the focus back on its row", async () => {
    rowOf("Next")?.focus();
    await pressKey("Enter");
    (nameField() as HTMLInputElement).value = "Autumn";
    await pressKey("Enter");
    expect(renames()).toEqual([{ id: "next", name: "Autumn" }]);
    expect(nameField()).toBeNull();
    expect(document.activeElement).toBe(rowOf("Next"));
  });

  it("keeps its name on Escape, the list still open", async () => {
    act(() => {
      rowOf("Next")?.dispatchEvent(
        new MouseEvent("dblclick", { bubbles: true })
      );
    });
    (nameField() as HTMLInputElement).value = "Autumn";
    await pressKey("Escape");
    expect(renames()).toEqual([]);
    expect(nameField()).toBeNull();
    expect(rowOf("Next")).toBeDefined();
  });
});
