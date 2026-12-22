// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bindings, shortcuts } from "../lib/commands.ts";
import { isMac } from "../lib/keys.ts";
import { recordKeys } from "../lib/rebind.ts";
import { useKeybindings } from "../state/keybindings.ts";
import { openShortcutSheet, ShortcutSheet } from "./shortcut-sheet.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);

afterEach(() => {
  act(() => root.render(null));
  useKeybindings.getState().resetAll();
});

describe("the shortcut sheet", () => {
  it("lists every command that has keys, each with the person's own", () => {
    const undo = bindings().find((b) => b.id === "undo");
    if (!undo) {
      throw new Error("no command undo");
    }
    expect(recordKeys(undo, "mod+u")).toBeNull();
    act(() => root.render(<ShortcutSheet />));
    act(() => openShortcutSheet());
    const rows = new Map(
      [...document.querySelectorAll('[role="dialog"] section > div')].map(
        (row) => [
          row.querySelector("span")?.textContent,
          row.querySelector("kbd")?.textContent,
        ]
      )
    );
    expect(rows).toEqual(new Map(shortcuts().map((s) => [s.title, s.keys])));
    expect(rows.get("Undo")).toBe(isMac ? "⌘U" : "Ctrl+U");
  });
});
