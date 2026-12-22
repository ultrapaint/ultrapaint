// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { showMenu } from "../state/context-menu.ts";
import { ContextMenuHost } from "./context-menu-host.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const under = document.createElement("button");
const host = document.createElement("div");
document.body.append(under, host);
const root = createRoot(host);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  act(() => root.render(null));
  vi.useRealTimers();
});

it("takes the keyboard when it opens, and Escape gives the focus back where it was", async () => {
  act(() => root.render(<ContextMenuHost />));
  under.focus();
  act(() => showMenu({ at: { x: 0, y: 0 }, kind: "canvas" }, { x: 10, y: 10 }));
  await settled();
  const menu = document.querySelector("[role=menu]");
  expect(document.activeElement).toBe(menu);
  expect(document.querySelector("[data-highlighted]")).toBeNull();

  await pressKey("ArrowDown");
  expect(document.querySelector("[data-highlighted]")).toBe(
    menu?.querySelector("[role=menuitem]")
  );

  await pressKey("Escape");
  expect(document.querySelector("[role=menu][data-open]")).toBeNull();
  expect(document.activeElement).toBe(under);
});
