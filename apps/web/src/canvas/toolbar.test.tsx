// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stepBack } from "../lib/shortcuts.ts";
import { type Mode, useEditor } from "../state/editor.ts";
import { Toolbar } from "./toolbar.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);

/** A field outside the tools, as an inspector's is. */
const field = document.createElement("input");

const toolbar = () => host.querySelector('[role="toolbar"]') as HTMLElement;

/** The tools' buttons, by the names a screen reader reads. */
const labels = () =>
  [...toolbar().querySelectorAll("button[aria-label]")].map((b) =>
    b.getAttribute("aria-label")
  );

const setMode = (mode: Mode) => act(() => useEditor.setState({ mode }));

beforeEach(() => {
  useEditor.setState({
    mode: "select",
    selection: null,
    spacePan: false,
    workspace: "design",
  });
  document.body.append(field);
  act(() => root.render(<Toolbar />));
});

afterEach(() => {
  act(() => root.render(null));
  field.remove();
});

describe("the pointer's tools", () => {
  it("are one button, the tool in use, with its menu beside it", () => {
    const shown = labels();
    expect(shown).toContain("Select");
    expect(shown).toContain("Pointer tools");
    expect(shown).not.toContain("Pan");
    expect(shown).not.toContain("Interact");
  });

  it("show the one picked by its keys, and keep it while another tool is in use", () => {
    setMode("pan");
    expect(labels()).toContain("Pan");
    expect(labels()).not.toContain("Select");
    setMode("text");
    expect(labels()).toContain("Pan");
  });

  it("show the hand while Space is held, the tool in use again once released", () => {
    act(() => useEditor.setState({ spacePan: true }));
    expect(labels()).toContain("Pan");
    act(() => useEditor.setState({ spacePan: false }));
    expect(labels()).toContain("Select");
  });
});

describe("a press on the tools", () => {
  it("moves no focus to them, and takes it from a field", () => {
    field.focus();
    const press = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      toolbar().querySelector("button")?.dispatchEvent(press);
    });
    expect(press.defaultPrevented).toBe(true);
    expect(document.activeElement).not.toBe(field);
  });
});

describe("a menu the tools open", () => {
  it("keeps its own presses and Space, which pick its items", () => {
    const caret = toolbar().querySelector(
      'button[aria-label="Pointer tools"]'
    ) as HTMLButtonElement;
    act(() => caret.click());
    // The menu lists Select, Pan and Interact: Pan is the one not in use.
    const [, item] = document.querySelectorAll<HTMLElement>(
      '[role="menuitemradio"]'
    );
    expect(item).not.toBeNull();
    const press = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    const space = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: " ",
    });
    act(() => {
      item?.focus();
      item?.dispatchEvent(press);
      item?.dispatchEvent(space);
      item?.dispatchEvent(
        new KeyboardEvent("keyup", {
          bubbles: true,
          cancelable: true,
          key: " ",
        })
      );
    });
    expect(press.defaultPrevented).toBe(false);
    expect(useEditor.getState().mode).toBe("pan");
  });
});

describe("Escape", () => {
  it("picks Select again once nothing else is left to let go of", () => {
    setMode("comment");
    expect(stepBack()).toBe(true);
    expect(useEditor.getState().mode).toBe("select");
    // Select already: the key is the browser's.
    expect(stepBack()).toBe(false);
  });
});
