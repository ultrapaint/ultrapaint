/**
 * Settings › Appearance: how the editor's own interface looks, its theme and its colours (a colour preset,
 * each theme's background, accent and contrast), its text size, its motion and how an agent's
 * work is marked. The person's, in every project, kept in the browser and drawn at once; the
 * colours may be kept for this project instead, the person's or everyone's. The designs keep their
 * own colours, and the canvas's behaviour is Settings › Canvas.
 */
import { Check } from "lucide-react";
import type * as React from "react";
import { useMemo, useState } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/cn";
import { ColorField } from "../components/color-field.tsx";
import { NumberSlider } from "../components/number-slider.tsx";
import { Segmented } from "../components/segmented.tsx";
import {
  COLOR_PRESETS,
  type ColorPreset,
  type ColorPresetTheme,
  EDITOR_CONTRAST,
  type EditorColor,
  editorColors,
} from "../lib/editor-theme.ts";
import {
  type AgentsAtWork,
  type ColorPresetChoice,
  type ColorPresetScope,
  type ColorPresetSetting,
  colorPresetInForce,
  colorPresetNow,
  DEFAULT_PREFERENCES,
  drawColors,
  type Motion,
  type Preferences,
  preferencesNow,
  scopeInForce,
  settingOf,
  type TextSize,
  usePreferences,
  useProjectColorPresets,
} from "../state/preferences.ts";
import { useProject } from "../state/project.ts";
import { setColorPresetFor } from "../state/project-color-presets.ts";
import { type ThemePreference, useTheme } from "../state/theme.ts";
import { Group, Row } from "./settings-group.tsx";

/**
 * A drawing of the editor in one theme, in the colours in force: its two cards beside a page on
 * the canvas, the first line of the left card the chosen row in the accent.
 */
const Editor = ({
  colors,
}: {
  colors: Readonly<Record<EditorColor, string>>;
}) => (
  <div
    className="flex h-full min-w-0 flex-1 gap-1 p-1.5"
    style={{ background: colors.muted }}
  >
    {[9, 6].map((width, i) => (
      <div
        className={cn(
          "flex flex-col gap-1 rounded-[3px] p-1",
          i === 1 && "order-3"
        )}
        key={width}
        style={{
          background: colors.card,
          boxShadow: `inset 0 0 0 1px ${colors.border}`,
          width: `${width * 4}px`,
        }}
      >
        {[1, 0.6, 0.8].map((w, line) => (
          <span
            className="h-[3px] rounded-full"
            key={w}
            style={{
              background:
                i === 0 && line === 0 ? colors.primary : colors.border,
              width: `${w * 100}%`,
            }}
          />
        ))}
      </div>
    ))}
    <div className="order-2 flex flex-1 items-center justify-center">
      <span className="h-7 w-10 rounded-[2px] bg-white" />
    </div>
  </div>
);

/** The editor's colours in each theme, for the colour preset in force. */
const useColorsInForce = () => {
  const colorPreset = usePreferences((s) => s.colorPreset);
  const customColorPreset = usePreferences((s) => s.customColorPreset);
  const colorPresets = useProjectColorPresets();
  return useMemo(
    () =>
      editorColors(
        colorPresetInForce({ colorPreset, customColorPreset }, colorPresets)
      ),
    [customColorPreset, colorPreset, colorPresets]
  );
};

const THEMES: readonly { label: string; value: ThemePreference }[] = [
  { label: "System", value: "system" },
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
];

/**
 * The theme as three pictures of the editor, System split down the middle: seen before it is
 * picked. A radio group: the arrows move between them.
 */
const ThemeCards = () => {
  const preference = useTheme((s) => s.preference);
  const colors = useColorsInForce();
  const pick = (value: ThemePreference) => useTheme.getState().set(value);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step === undefined) {
      return;
    }
    e.preventDefault();
    const at = THEMES.findIndex((t) => t.value === preference);
    const next = THEMES[(at + step + THEMES.length) % THEMES.length];
    if (next) {
      pick(next.value);
      e.currentTarget.parentElement
        ?.querySelector<HTMLElement>(`[data-theme-card=${next.value}]`)
        ?.focus();
    }
  };
  return (
    <div
      aria-label="Theme"
      className="grid grid-cols-3 gap-3"
      role="radiogroup"
    >
      {THEMES.map(({ label, value }) => {
        const chosen = value === preference;
        return (
          // biome-ignore lint/a11y/useSemanticElements: a picture of the theme, as a radio
          <button
            aria-checked={chosen}
            className="group flex min-w-0 flex-col gap-2 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar"
            data-theme-card={value}
            key={value}
            onClick={() => pick(value)}
            onKeyDown={onKeyDown}
            role="radio"
            tabIndex={chosen ? 0 : -1}
            type="button"
          >
            <span
              className={cn(
                "flex h-24 overflow-hidden rounded-lg border p-0.5 transition-colors duration-100",
                chosen
                  ? "border-primary ring-1 ring-primary"
                  : "group-hover:border-input-hover"
              )}
            >
              <span className="flex flex-1 overflow-hidden rounded-md">
                {value === "dark" ? null : <Editor colors={colors.light} />}
                {value === "light" ? null : <Editor colors={colors.dark} />}
              </span>
            </span>
            <span className="flex items-center gap-2 px-0.5 font-body-medium">
              <span
                aria-hidden
                className={cn(
                  "flex size-4 items-center justify-center rounded-full border",
                  chosen
                    ? "border-primary bg-primary"
                    : "border-muted-foreground"
                )}
              >
                {chosen ? (
                  <span className="size-1.5 rounded-full bg-primary-foreground" />
                ) : null}
              </span>
              {label}
            </span>
          </button>
        );
      })}
    </div>
  );
};

/**
 * A theme of a colour preset as a round swatch: its page, lit by its accent from one side, light from the
 * top right and dark from the bottom left, so the two read as a pair. Without a theme, an empty
 * circle: Custom before it has colours of its own.
 */
const ColorPresetSwatch = ({
  dark,
  theme,
}: {
  dark: boolean;
  theme: ColorPresetTheme | null;
}) => {
  if (theme === null) {
    return (
      <span className="size-11 rounded-full border border-input border-dashed" />
    );
  }
  const at = dark ? "28% 78%" : "72% 22%";
  return (
    <span className="relative size-11 overflow-hidden rounded-full">
      <span
        className="absolute inset-0 scale-110 blur-[3px]"
        style={{
          background: `radial-gradient(circle at ${at} in oklab, ${theme.accent} 0%, color-mix(in oklab, ${theme.accent} 66%, transparent) 28%, transparent 60%), ${theme.background}`,
        }}
      />
      <span className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-border ring-inset" />
    </span>
  );
};

/** Where a colour preset is kept, as the picker names it. */
const SCOPES: readonly { label: string; value: ColorPresetScope }[] = [
  { label: "Me everywhere", value: "everywhere" },
  { label: "Me in this project", value: "mine" },
  { label: "Everyone in this project", value: "project" },
];

/** Whose colour preset is drawn, as the line under the picker says it. */
const IN_FORCE: Readonly<Record<ColorPresetScope, string>> = {
  everywhere: "your own for every project",
  mine: "yours for this project",
  project: "the project’s for everyone",
};

/** A choice of colour preset by its name: Custom, or the colour preset's. */
const nameOf = (setting: ColorPresetSetting) =>
  setting.colorPreset === "custom"
    ? "Custom"
    : (COLOR_PRESETS.find((l) => l.id === setting.colorPreset)?.label ??
      setting.colorPreset);

/** Draws the colour preset in force again: a preview let go. */
const drawInForce = () =>
  drawColors(
    colorPresetInForce(preferencesNow(), useProjectColorPresets.getState())
  );

/**
 * The colour presets as cards, each its light and its dark swatch over its name, Custom the last: seen
 * before it is picked. A radio group: the arrows move between them. None is chosen in a scope
 * that holds no colour preset.
 */
const ColorPresetCards = ({
  custom,
  onPick,
  setting,
}: {
  /** What Custom shows: the scope's own colours, or none before it has them. */
  custom: ColorPreset | null;
  onPick: (choice: ColorPresetChoice) => void;
  setting: ColorPresetSetting | null;
}) => {
  const cards: readonly {
    id: ColorPresetChoice;
    label: string;
    colorPreset: ColorPreset | null;
  }[] = [
    ...COLOR_PRESETS,
    { colorPreset: custom, id: "custom", label: "Custom" },
  ];
  const chosenAt = cards.findIndex((c) => c.id === setting?.colorPreset);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step === undefined) {
      return;
    }
    e.preventDefault();
    const at = Math.max(chosenAt, 0);
    const next = cards[(at + step + cards.length) % cards.length];
    if (next) {
      onPick(next.id);
      e.currentTarget.parentElement
        ?.querySelector<HTMLElement>(`[data-color-preset-card=${next.id}]`)
        ?.focus();
    }
  };
  return (
    <div
      aria-label="Colours"
      className="grid w-full grid-cols-3 gap-3"
      role="radiogroup"
    >
      {cards.map(({ id, label, colorPreset: shown }, i) => {
        const chosen = i === chosenAt;
        return (
          // biome-ignore lint/a11y/useSemanticElements: a picture of the colour preset, as a radio
          <button
            aria-checked={chosen}
            className={cn(
              "flex min-w-0 flex-col overflow-hidden rounded-lg border bg-card text-left outline-none transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar",
              chosen
                ? "border-primary ring-1 ring-primary"
                : "hover:border-input-hover"
            )}
            data-color-preset-card={id}
            key={id}
            onClick={() => onPick(id)}
            onKeyDown={onKeyDown}
            role="radio"
            tabIndex={chosen || (chosenAt < 0 && i === 0) ? 0 : -1}
            type="button"
          >
            <span aria-hidden className="flex h-18 items-center gap-2 px-3">
              <ColorPresetSwatch dark={false} theme={shown?.light ?? null} />
              <ColorPresetSwatch dark theme={shown?.dark ?? null} />
            </span>
            <span className="flex h-9 items-center justify-between gap-2 px-3 font-body-medium">
              <span className="truncate">{label}</span>
              {chosen ? (
                <span
                  aria-hidden
                  className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
                >
                  <Check className="size-3" strokeWidth={2.5} />
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
};

const THEME_LABELS = { dark: "Dark", light: "Light" } as const;

/**
 * One theme of a Custom colour preset: its background, its accent and its contrast, each drawn as it is
 * picked or dragged (where the colour preset is the one in force) and kept once it is let go.
 */
const CustomTheme = ({
  customColorPreset,
  drawn,
  onKeep,
  theme,
}: {
  customColorPreset: ColorPreset;
  /** Whether the colour preset is the one in force, so a change is drawn as it is made. */
  drawn: boolean;
  onKeep: (colorPreset: ColorPreset) => void;
  theme: "light" | "dark";
}) => {
  const [dragged, setDragged] = useState<number | null>(null);
  const own = customColorPreset[theme];
  const colorPresetWith = (change: Partial<ColorPresetTheme>): ColorPreset => ({
    ...customColorPreset,
    [theme]: { ...own, ...change },
  });
  const preview = (change: Partial<ColorPresetTheme>) => {
    if (drawn) {
      drawColors(colorPresetWith(change));
    }
  };
  const keep = (change: Partial<ColorPresetTheme>) =>
    onKeep(colorPresetWith(change));
  const name = THEME_LABELS[theme].toLowerCase();
  return (
    <div className="grid @xl:grid-cols-3 gap-3">
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label>Background</Label>
        <div className="flex items-center gap-2">
          <ColorField
            label={`Background in ${name}`}
            onCancel={drawInForce}
            onPreview={(background) => preview({ background })}
            onSet={(background) => keep({ background })}
            value={own.background}
          />
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label>Accent</Label>
        <div className="flex items-center gap-2">
          <ColorField
            label={`Accent in ${name}`}
            onCancel={drawInForce}
            onPreview={(accent) => preview({ accent })}
            onSet={(accent) => keep({ accent })}
            value={own.accent}
          />
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label>Contrast</Label>
        <NumberSlider
          aria-label={`Contrast in ${name}`}
          className="h-7"
          max={EDITOR_CONTRAST.max}
          min={EDITOR_CONTRAST.min}
          onCommit={(contrast) => {
            setDragged(null);
            keep({ contrast });
          }}
          onDrag={(contrast) => {
            setDragged(contrast);
            preview({ contrast });
          }}
          surface="sidebar"
          value={dragged ?? own.contrast}
        />
      </div>
    </div>
  );
};

/**
 * The editor's colours: where they are kept (the person's own for every project, theirs for this
 * project, or the project's for everyone), the colour preset that scope holds, and Custom's colours for
 * light and dark. The picker opens on the scope in force; a scope that is not says whose is.
 */
const ColourRows = () => {
  const colorPreset = usePreferences((s) => s.colorPreset);
  const customColorPreset = usePreferences((s) => s.customColorPreset);
  const everywhere = useMemo(
    () => ({ colorPreset, customColorPreset }),
    [customColorPreset, colorPreset]
  );
  const colorPresets = useProjectColorPresets();
  const hasProject = useProject((s) => s.settings !== null);
  const inForce = scopeInForce(colorPresets);
  const [picked, setPicked] = useState<ColorPresetScope | null>(null);
  const scope = hasProject ? (picked ?? inForce) : "everywhere";
  const setting = settingOf(scope, everywhere, colorPresets);
  const shown = setting
    ? colorPresetNow(setting)
    : colorPresetInForce(everywhere, colorPresets);
  const custom = setting?.customColorPreset ?? shown;
  const pick = (choice: ColorPresetChoice) =>
    setColorPresetFor(scope, {
      colorPreset: choice,
      customColorPreset:
        choice === "custom" ? custom : (setting?.customColorPreset ?? null),
    });
  const keepCustom = (own: ColorPreset) =>
    setColorPresetFor(scope, { colorPreset: "custom", customColorPreset: own });
  let onReset: (() => void) | undefined;
  if (scope === "everywhere") {
    onReset =
      colorPreset === DEFAULT_PREFERENCES.colorPreset
        ? undefined
        : () => setColorPresetFor("everywhere", null);
  } else if (setting) {
    onReset = () => setColorPresetFor(scope, null);
  }
  const inForceSetting =
    settingOf(inForce, everywhere, colorPresets) ?? everywhere;
  return (
    <>
      <Row
        description="A background, an accent and a contrast for light and for dark."
        layout="below"
        onReset={onReset}
        setting="color-preset"
        title="Colours"
      >
        <div className="flex w-full flex-col gap-3">
          {hasProject ? (
            <div className="flex flex-col items-start gap-1.5">
              <Segmented<ColorPresetScope>
                aria-label="Colours for"
                onChange={setPicked}
                options={SCOPES.map((s) => ({ ...s }))}
                value={scope}
              />
              {scope === inForce ? null : (
                <p className="text-muted-foreground" data-color-preset-in-force>
                  {setting ? "" : "None picked here. "}In force here:{" "}
                  {nameOf(inForceSetting)}, {IN_FORCE[inForce]}.
                </p>
              )}
            </div>
          ) : null}
          <ColorPresetCards
            custom={setting?.customColorPreset ?? null}
            onPick={pick}
            setting={setting}
          />
        </div>
      </Row>
      {setting?.colorPreset === "custom" && setting.customColorPreset
        ? (["light", "dark"] as const).map((theme) => (
            <Row
              key={theme}
              layout="below"
              setting={`color-preset-${theme}`}
              title={THEME_LABELS[theme]}
            >
              <CustomTheme
                customColorPreset={setting.customColorPreset ?? custom}
                drawn={scope === inForce}
                onKeep={keepCustom}
                theme={theme}
              />
            </Row>
          ))
        : null}
    </>
  );
};

/** A preference's reset, while it differs from its default. */
export const resetOf = <K extends keyof Preferences>(
  key: K,
  value: Preferences[K]
) =>
  value === DEFAULT_PREFERENCES[key]
    ? undefined
    : () => usePreferences.getState().reset(key);

export const AppearanceSection = () => {
  const preferences = usePreferences();
  const { set } = preferences;
  return (
    <>
      <Group>
        <Row
          description="The editor’s light and dark. Designs keep their own themes."
          layout="below"
          setting="theme"
          title="Theme"
        >
          <ThemeCards />
        </Row>
        <ColourRows />
      </Group>
      <Group>
        <Row
          description="The panels’ text. The canvas keeps its own zoom."
          onReset={resetOf("textSize", preferences.textSize)}
          setting="text-size"
          title="Text size"
        >
          <Segmented<TextSize>
            aria-label="Text size"
            onChange={(v) => set("textSize", v)}
            options={[
              { label: "Small", value: "small" },
              { label: "Default", value: "default" },
              { label: "Large", value: "large" },
            ]}
            value={preferences.textSize}
          />
        </Row>
        <Row
          description="System follows your computer’s Reduce motion setting."
          onReset={resetOf("motion", preferences.motion)}
          setting="motion"
          title="Motion"
        >
          <Segmented<Motion>
            aria-label="Motion"
            onChange={(v) => set("motion", v)}
            options={[
              { label: "System", value: "system" },
              { label: "Reduced", value: "reduced" },
              { label: "Full", value: "full" },
            ]}
            value={preferences.motion}
          />
        </Row>
        <Row
          description="Calm marks what an agent is changing with a still outline."
          onReset={resetOf("agentsAtWork", preferences.agentsAtWork)}
          setting="agents-at-work"
          title="Agents at work"
        >
          <Segmented<AgentsAtWork>
            aria-label="Agents at work"
            onChange={(v) => set("agentsAtWork", v)}
            options={[
              { label: "Animated", value: "animated" },
              { label: "Calm", value: "calm" },
            ]}
            value={preferences.agentsAtWork}
          />
        </Row>
      </Group>
    </>
  );
};
