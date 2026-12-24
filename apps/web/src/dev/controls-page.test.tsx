// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usePreferences } from "../state/preferences.ts";
import { followTheme, useTheme } from "../state/theme.ts";
import { CONTROLS, ControlsPage, controlsOf } from "./controls-page.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The cap on a test that draws every control at once: about two seconds alone and more on a
 * loaded machine, so the cap catches one that hangs (docs/TESTING.md rule 7).
 */
const PAGE_TIMEOUT_MS = 30_000;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);

let unfollow: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  unfollow = followTheme();
});

afterEach(() => {
  act(() => root.render(null));
  act(() => {
    useTheme.getState().set("system");
    usePreferences.setState(usePreferences.getInitialState());
  });
  unfollow();
  vi.useRealTimers();
});

const Wrapper = () => null;

it("every wrapper of components/ui has a section", () => {
  expect(
    CONTROLS.filter(({ Section }) => !Section).map(({ file }) => file)
  ).toEqual([]);
  expect(CONTROLS.map(({ file }) => file)).toContain("button");
});

it("a wrapper without a section is listed as missing one", () => {
  const controls = controlsOf(
    {
      "../components/ui/date-input.test.tsx": { DateInput: Wrapper },
      "../components/ui/date-input.tsx": {
        DateInput: Wrapper,
        DateInputSegment: Wrapper,
      },
      "../components/ui/helpers.tsx": { helper: Wrapper },
      "../components/ui/meter.tsx": { Meter: Wrapper },
    },
    { "./sections/meter.tsx": Wrapper }
  );
  expect(controls).toEqual([
    { file: "date-input", name: "DateInput", Section: undefined },
    { file: "meter", name: "Meter", Section: Wrapper },
  ]);

  act(() => root.render(<ControlsPage controls={controls} />));
  expect(host.querySelector("[data-missing]")?.textContent).toContain(
    "date-input.tsx"
  );
});

it("shows each control in its section, under its name", {
  timeout: PAGE_TIMEOUT_MS,
}, () => {
  act(() => root.render(<ControlsPage />));
  const sections = [...host.querySelectorAll("main section")];
  expect(sections.map((section) => section.id)).toEqual(
    CONTROLS.map(({ name }) => name)
  );
  for (const section of sections) {
    expect(section.querySelectorAll("figure").length).toBeGreaterThan(0);
  }
});

it("switches the theme as the editor's settings do", () => {
  act(() => root.render(<ControlsPage controls={[]} />));
  const themes = [...host.querySelectorAll<HTMLElement>("[role=radio]")];
  for (const [name, dark] of [
    ["Dark", true],
    ["Light", false],
  ] as const) {
    act(() => themes.find((theme) => theme.textContent === name)?.click());
    expect(document.documentElement.classList.contains("dark")).toBe(dark);
  }
});

it("switches the colour preset as the editor's settings do", async () => {
  act(() => root.render(<ControlsPage controls={[]} />));
  host.querySelector<HTMLElement>("[aria-label='Colour preset']")?.click();
  await settled();
  await pressKey("m");
  await pressKey("Enter");
  expect(usePreferences.getState().colorPreset).toBe("moss");
});
