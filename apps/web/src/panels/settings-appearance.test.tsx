// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { pressKey } from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { colorPresetOf } from "../lib/editor-theme.ts";
import { DEFAULT_PREFERENCES, usePreferences } from "../state/preferences.ts";
import { useTheme } from "../state/theme.ts";
import { AppearanceSection } from "./settings-appearance.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe("Settings › Appearance's Agents at work", () => {
  let mounted: Root;
  let container: HTMLElement;

  const row = (setting: string) =>
    container.querySelector<HTMLElement>(`[data-setting="${setting}"]`);
  const button = (name: string) =>
    [...(row("agents-at-work")?.querySelectorAll("button") ?? [])].find(
      (b) => b.textContent === name || b.getAttribute("aria-label") === name
    );

  beforeEach(() => {
    act(() => usePreferences.getState().setAll(DEFAULT_PREFERENCES));
    container = document.createElement("div");
    document.body.append(container);
    // fake clock: ui-sdk moves the focus among the choices a frame after a key.
    vi.useFakeTimers();
    mounted = createRoot(container);
    act(() => mounted.render(<AppearanceSection />));
  });

  afterEach(() => {
    act(() => mounted.unmount());
    container.remove();
    act(() => useTheme.getState().set("system"));
    vi.useRealTimers();
    usePreferences.getState().setAll(DEFAULT_PREFERENCES);
  });

  it("picks a theme with the arrow keys", async () => {
    const themes = [
      ...container.querySelectorAll<HTMLElement>(
        "[aria-label=Theme] [role=radio]"
      ),
    ];
    act(() => themes[0]?.focus());
    await pressKey("ArrowRight");
    expect(useTheme.getState().preference).toBe("light");
    expect(document.activeElement).toBe(themes[1]);
  });

  it("sits under Motion", () => {
    const settings = [...container.querySelectorAll("[data-setting]")].map(
      (el) => el.getAttribute("data-setting")
    );
    expect(settings.indexOf("agents-at-work")).toBe(
      settings.indexOf("motion") + 1
    );
  });

  it("keeps the contrast picked, and leaves it to a Custom of the person's own", () => {
    const high = [
      ...(row("contrast")?.querySelectorAll<HTMLElement>("[role=radio]") ?? []),
    ].find((b) => b.textContent === "High");
    act(() => high?.click());
    expect(usePreferences.getState().contrast).toBe("high");
    act(() =>
      usePreferences.getState().setAll({
        ...DEFAULT_PREFERENCES,
        colorPreset: "custom",
        customColorPreset: colorPresetOf("moss"),
      })
    );
    // The Custom's own slider takes the row's place.
    expect(row("contrast")?.querySelector("[role=radio]")).toBeNull();
    expect(row("contrast")?.querySelector("input")).not.toBeNull();
  });

  it("has Animated picked, with no reset, until something else is", () => {
    expect(button("Animated")?.getAttribute("aria-checked")).toBe("true");
    expect(button("Reset Agents at work to its default")).toBeUndefined();
  });

  it("keeps Calm the moment it is picked", () => {
    act(() => button("Calm")?.click());
    expect(usePreferences.getState().agentsAtWork).toBe("calm");
    expect(
      JSON.parse(localStorage.getItem("ultrapaint:preferences") ?? "{}")
    ).toMatchObject({ agentsAtWork: "calm" });
  });

  it("goes back to Animated by its reset", () => {
    act(() => button("Calm")?.click());
    act(() => button("Reset Agents at work to its default")?.click());
    expect(usePreferences.getState().agentsAtWork).toBe("animated");
  });
});
