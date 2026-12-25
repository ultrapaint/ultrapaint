// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { Thread } from "@ultrapaint/contracts/threads";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDesignSystem } from "../state/design-system.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { ScopePicture } from "./scope-picture.tsx";

const refreshPreviews = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("../state/thread-previews.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../state/thread-previews.ts")>()),
  refreshPreviews,
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";
const thread: Thread = {
  agentId: "claude",
  createdAt: 1,
  id: "on-home",
  scope: { file: `designs/${HOME}`, name: "Home" },
  status: "idle",
  title: "On home",
  updatedAt: 1,
};

const initialDesignSystem = useDesignSystem.getState();
const initialEditor = useEditor.getState();
const initialProject = useProject.getState();
let mounted: Root;

/** How many times the picture was asked for once `change` settled. */
const askedAfter = (change: () => void) => {
  refreshPreviews.mockClear();
  act(change);
  act(() => vi.runAllTimers());
  return refreshPreviews.mock.calls.length;
};

const inThemes = (...themes: string[]) =>
  useDesignSystem.setState({
    designSystem: { ...emptyDesignSystem(), themes },
  });

beforeEach(() => {
  vi.useFakeTimers();
  useProject.setState({
    pages: [
      {
        canvas: "main",
        file: `designs/${HOME}`,
        id: HOME,
        name: "Home",
        path: HOME,
      },
    ],
  });
  inThemes("light", "dark");
  mounted = createRoot(document.createElement("div"));
  act(() => mounted.render(<ScopePicture thread={thread} />));
  act(() => vi.runAllTimers());
});

afterEach(() => {
  act(() => mounted.unmount());
  vi.useRealTimers();
  useDesignSystem.setState(initialDesignSystem, true);
  useEditor.setState(initialEditor, true);
  useProject.setState(initialProject, true);
});

describe("the picture of what a chat works on, while it is shown (ADR 0011)", () => {
  it("is asked for again once the design system's default changes, and only then", () => {
    expect(askedAfter(() => inThemes("light"))).toBe(0);
    expect(askedAfter(() => inThemes("dark", "light"))).toBe(1);
  });

  it("is asked for again once its page is set to another theme", () => {
    const setTo = (theme: string) =>
      useEditor.setState({
        frames: {
          [HOME]: {
            height: 900,
            preset: "desktop",
            theme,
            width: 1440,
            x: 0,
            y: 0,
          },
        },
      });
    expect(askedAfter(() => setTo("light"))).toBe(0);
    expect(askedAfter(() => setTo("dark"))).toBe(1);
  });
});
