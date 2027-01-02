// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  type ColorPreset,
  colorPresetOf,
  editorColorsCss,
} from "../lib/editor-theme.ts";
import {
  type AgentsAtWork,
  agentSweeps,
  applyPreferences,
  colorPresetNow,
  DEFAULT_PREFERENCES,
  type Motion,
  readPreferences,
} from "./preferences.ts";

describe("the person's preferences", () => {
  it("are the defaults when nothing was kept, or something unreadable", () => {
    expect(readPreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(readPreferences("not json")).toEqual(DEFAULT_PREFERENCES);
  });

  it("keep each value only when it is one of its choices", () => {
    expect(
      readPreferences(
        JSON.stringify({
          colorPreset: "moss",
          motion: "sideways",
          textSize: "large",
        })
      )
    ).toEqual({
      ...DEFAULT_PREFERENCES,
      colorPreset: "moss",
      textSize: "large",
    });
  });

  it("keep how the chat list is grouped, By state when nothing or an unknown grouping was kept", () => {
    expect(DEFAULT_PREFERENCES.chatGrouping).toBe("state");
    expect(
      readPreferences(JSON.stringify({ chatGrouping: "page" })).chatGrouping
    ).toBe("page");
    expect(
      readPreferences(JSON.stringify({ chatGrouping: "colour" })).chatGrouping
    ).toBe("state");
  });

  it("mark an agent at work as Animated, unless Calm was kept", () => {
    expect(DEFAULT_PREFERENCES.agentsAtWork).toBe("animated");
    expect(
      readPreferences(JSON.stringify({ agentsAtWork: "calm" })).agentsAtWork
    ).toBe("calm");
    expect(
      readPreferences(JSON.stringify({ agentsAtWork: "still" })).agentsAtWork
    ).toBe("animated");
  });

  it("draw Paper until another colorPreset is picked, and the person's own under Custom", () => {
    expect(DEFAULT_PREFERENCES.colorPreset).toBe("paper");
    expect(colorPresetNow(DEFAULT_PREFERENCES)).toEqual(colorPresetOf("paper"));
    expect(
      colorPresetNow({ colorPreset: "custom", customColorPreset: null })
    ).toEqual(colorPresetOf("paper"));
    const own: ColorPreset = {
      dark: { accent: "#7c3aed", background: "#101014", contrast: 50 },
      light: { accent: "#6d28d9", background: "#fafaff", contrast: 40 },
    };
    expect(
      colorPresetNow({ colorPreset: "custom", customColorPreset: own })
    ).toEqual(own);
    expect(
      colorPresetNow({ colorPreset: "moss", customColorPreset: own })
    ).toEqual(colorPresetOf("moss"));
  });

  it("keep the person's own colorPreset, each colour and contrast checked, the default's for one it can't read", () => {
    const kept = readPreferences(
      JSON.stringify({
        colorPreset: "custom",
        customColorPreset: {
          dark: { accent: "plaid", background: "#101014", contrast: 500 },
          light: { accent: "#6d28d9", background: "#fafaff", contrast: 40 },
        },
      })
    );
    const paper = colorPresetOf("paper");
    expect(kept.colorPreset).toBe("custom");
    expect(kept.customColorPreset).toEqual({
      dark: {
        accent: paper.dark.accent,
        background: "#101014",
        contrast: paper.dark.contrast,
      },
      light: { accent: "#6d28d9", background: "#fafaff", contrast: 40 },
    });
    expect(
      readPreferences(JSON.stringify({ colorPreset: "custom" })).colorPreset
    ).toBe("paper");
  });

  it("make an older accent the person's own colorPreset on Paper's backgrounds, and Increase contrast High", () => {
    const paper = colorPresetOf("paper");
    const teal = readPreferences(JSON.stringify({ accent: "teal" }));
    expect(teal.colorPreset).toBe("custom");
    expect(teal.customColorPreset?.light).toEqual({
      ...paper.light,
      accent: "oklch(50% 0.1 195)",
    });
    const more = readPreferences(JSON.stringify({ contrast: true }));
    expect(more).toEqual({ ...DEFAULT_PREFERENCES, contrast: "high" });
    // Custom keeps its own contrast, so both together are colours at the high one.
    const both = readPreferences(
      JSON.stringify({ accent: "teal", contrast: true })
    );
    expect(both.customColorPreset?.light.contrast).toBe(70);
    expect(both.customColorPreset?.dark.contrast).toBe(70);
    expect(
      readPreferences(
        JSON.stringify({ accent: "ultramarine", contrast: false })
      )
    ).toEqual(DEFAULT_PREFERENCES);
  });

  it("draw the text size and motion on the root, and the colours the colorPreset makes", () => {
    const root = document.documentElement;
    applyPreferences({ ...DEFAULT_PREFERENCES, colorPreset: "graphite" }, root);
    expect(root.dataset).toMatchObject({
      motion: "system",
      textSize: "default",
    });
    const css = editorColorsCss(colorPresetOf("graphite"));
    expect(document.getElementById("editor-colors")?.textContent).toBe(css);
    expect(localStorage.getItem("ultrapaint:editor-colors")).toBe(css);
    applyPreferences(DEFAULT_PREFERENCES, root);
    expect(document.querySelectorAll("#editor-colors")).toHaveLength(1);
    expect(document.getElementById("editor-colors")?.textContent).toBe(
      editorColorsCss(colorPresetOf("paper"))
    );
  });

  it("leave Agents at work off the root: the canvas's overlays read it", () => {
    const root = document.createElement("html");
    applyPreferences({ ...DEFAULT_PREFERENCES, agentsAtWork: "calm" }, root);
    expect(root.dataset.agentsAtWork).toBeUndefined();
  });
});

describe("the light passing through an agent's work", () => {
  const under = (
    agentsAtWork: AgentsAtWork,
    motion: Motion,
    systemReduces = false
  ) => agentSweeps({ agentsAtWork, motion }, systemReduces);

  it("passes under Animated while motion is not reduced", () => {
    expect(under("animated", "system")).toBe(true);
    expect(under("animated", "full")).toBe(true);
  });

  it("passes under Full even when the computer asks for reduced motion", () => {
    expect(under("animated", "full", true)).toBe(true);
  });

  it("is still under Reduced, and under System when the computer asks for reduced motion", () => {
    expect(under("animated", "reduced")).toBe(false);
    expect(under("animated", "system", true)).toBe(false);
  });

  it("is still under Calm, whatever the motion", () => {
    expect(under("calm", "full")).toBe(false);
    expect(under("calm", "system")).toBe(false);
  });
});
