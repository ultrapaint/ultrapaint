// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stepBack } from "../lib/shortcuts.ts";
import { openBoard, pickOnBoard, useBoard } from "../state/board.ts";
import { useEditor } from "../state/editor.ts";
import { BackToCanvas } from "./back-to-canvas.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const initialBoard = useBoard.getState();
const initialEditor = useEditor.getState();
const VIEW = { x: 40, y: 20, zoom: 0.5 };

let mounted: Root;
let container: HTMLElement;

const back = () =>
  [...container.querySelectorAll<HTMLButtonElement>("button")].find(
    (b) => b.textContent === "Back to canvas"
  );

beforeEach(() => {
  useEditor.setState({
    leftTab: "designSystem",
    view: VIEW,
    workspace: "design",
  });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  act(() => mounted.render(<BackToCanvas />));
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  useBoard.setState(initialBoard, true);
  useEditor.setState(initialEditor, true);
});

describe("Back to canvas (ADR 0016)", () => {
  it("is drawn only while a board view is shown", () => {
    expect(back()).toBeUndefined();
    act(() => openBoard({ item: "color", view: "system" }));
    expect(back()).toBeDefined();
  });

  it("takes the page canvas back as it was left, the panel kept", () => {
    act(() => openBoard({ item: "color", view: "system" }));
    act(() => openBoard({ item: "typography", view: "system" }));
    act(() => back()?.click());
    expect(useBoard.getState().open).toBeNull();
    expect(useEditor.getState()).toMatchObject({
      leftTab: "designSystem",
      view: VIEW,
    });
    expect(back()).toBeUndefined();
  });

  it("is what Escape does once nothing is picked on the board", () => {
    act(() => openBoard({ item: "color", view: "system" }));
    pickOnBoard({ frame: "board:system/color/palette", nodeId: "token:x" });
    act(() => {
      stepBack();
    });
    expect(useBoard.getState().open).not.toBeNull();
    act(() => {
      stepBack();
    });
    expect(useBoard.getState().open).toBeNull();
    expect(useEditor.getState().view).toEqual(VIEW);
  });
});
