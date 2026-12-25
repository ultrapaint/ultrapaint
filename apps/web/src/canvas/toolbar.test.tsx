// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressWindowKey } from "../lib/keymap.ts";
import { stepBack } from "../lib/shortcuts.ts";
import { useBoard } from "../state/board.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { type Mode, useEditor } from "../state/editor.ts";
import { pressEnter } from "../testing/press-enter.ts";
import { pressWithPointer } from "../testing/press-with-pointer.ts";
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

  it.each([
    ["h", "pan", "Pan"],
    ["i", "interact", "Interact"],
    ["v", "select", "Select"],
  ])("are picked by their letters: %s", (key, mode, label) => {
    setMode(mode === "select" ? "pan" : "select");
    window.addEventListener("keydown", pressWindowKey);
    act(() => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key })
      );
    });
    window.removeEventListener("keydown", pressWindowKey);
    expect(useEditor.getState().mode).toBe(mode);
    expect(labels()).toContain(label);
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
    const text = toolbar().querySelector('button[aria-label="Text"]');
    pressWithPointer(text);
    expect(useEditor.getState().mode).toBe("text");
    expect(document.activeElement).toBe(document.body);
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

describe("the tools from the keyboard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const button = (label: string) => {
    const found = toolbar().querySelector<HTMLElement>(
      `[aria-label="${label}"]`
    );
    if (!found) {
      throw new Error(`no ${label} button`);
    }
    return found;
  };

  /** Where Tab stops in the tools. */
  const stops = () =>
    [...toolbar().querySelectorAll<HTMLElement>("button")].filter(
      (b) => b.tabIndex === 0
    );

  const focused = () => document.activeElement?.getAttribute("aria-label");

  it("are one stop of Tab, the arrows going through every one of them and round again", async () => {
    await settled();
    expect(stops()).toHaveLength(1);
    act(() => stops()[0]?.focus());
    const walked = [focused()];
    for (let i = 1; i < labels().length; i += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: each press starts where the one before it left the focus.
      await pressKey("ArrowRight");
      walked.push(focused());
    }
    expect(walked).toEqual(labels());
    await pressKey("ArrowRight");
    expect(focused()).toBe(labels()[0]);
    await pressKey("ArrowLeft");
    expect(focused()).toBe(labels().at(-1));
  });

  it("are pressed by Enter, which leaves the focus on the one it presses", async () => {
    act(() => button("Text").focus());
    await pressEnter();
    expect(useEditor.getState().mode).toBe("text");
    expect(focused()).toBe("Text");
  });

  it("open the pointer tools' menu from its caret, which has the focus back once it closes", async () => {
    act(() => button("Pointer tools").focus());
    await pressKey("ArrowDown");
    expect(document.activeElement?.getAttribute("role")).toBe("menuitemradio");
    await pressKey("ArrowDown");
    await pressKey("Enter");
    expect(useEditor.getState().mode).toBe("pan");
    expect(focused()).toBe("Pointer tools");
  });

  it("keep no focus once a menu a press opened closes", async () => {
    act(() => {
      button("Insert").dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          cancelable: true,
          pointerType: "mouse",
        })
      );
    });
    await settled();
    expect(document.querySelector('[role="menu"]')).not.toBeNull();
    await pressKey("Escape");
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(document.body);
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

describe("the theme of the boards", () => {
  const initialSystem = useDesignSystem.getState();
  const initialBoard = useBoard.getState();
  afterEach(() => {
    act(() => {
      useDesignSystem.setState(initialSystem, true);
      useBoard.setState(initialBoard, true);
    });
  });

  /** The boards' two themes as the switch shows them: each one's icon, and the one pressed. */
  const shownFor = (...themes: string[]) => {
    act(() => {
      useDesignSystem.setState({
        designSystem: { ...emptyDesignSystem(), themes },
      });
      useBoard.setState({ open: { item: "spacing", view: "system" } });
    });
    return themes.map((theme) => {
      const button = host.querySelector(`[aria-label="Draw in ${theme}"]`);
      return [
        theme,
        button?.querySelector(".lucide-moon") ? "moon" : "sun",
        button?.getAttribute("aria-pressed") === "true",
      ];
    });
  };

  it("has the moon on the dark one, first or second, and the default pressed", () => {
    expect(shownFor("light", "dark")).toEqual([
      ["light", "sun", true],
      ["dark", "moon", false],
    ]);
    expect(shownFor("dark", "light")).toEqual([
      ["dark", "moon", true],
      ["light", "sun", false],
    ]);
  });
});
