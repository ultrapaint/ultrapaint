/**
 * Settings › Appearance: how the editor's own interface looks, its theme and its colours (a colour preset,
 * each theme's background, accent and contrast), its text size, its motion and how an agent's
 * work is marked. The person's, in every project, kept in the browser and drawn at once; the
 * colours may be kept for this project instead, the person's or everyone's. The designs keep their
 * own colours, and the canvas's behaviour is Settings › Canvas.
 */
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Label } from "@/components/ui/label";
import { RadioCard, RadioGroup, RadioMark } from "@/components/ui/radio";
import { cn } from "@/lib/cn";
import { ColorField } from "../components/color-field.tsx";
import { NumberSlider } from "../components/number-slider.tsx";
import { Segmented } from "../components/segmented.tsx";
import { OptionSelect } from "../components/ui/select.tsx";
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
  type Contrast,
  colorPresetInForce,
  colorPresetNow,
  DEFAULT_PREFERENCES,
  drawColors,
  type Motion,
  ownContrast,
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
  canvas,
  colors,
}: {
  /** What the panels float over: under them in both themes. */
  canvas: string;
  colors: Readonly<Record<EditorColor, string>>;
}) => (
  <div
    className="flex h-full min-w-0 flex-1 gap-1 p-1.5"
    style={{ background: canvas }}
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
  const contrast = usePreferences((s) => s.contrast);
  const customColorPreset = usePreferences((s) => s.customColorPreset);
  const colorPresets = useProjectColorPresets();
  return useMemo(
    () =>
      editorColors(
        colorPresetInForce(
          { colorPreset, contrast, customColorPreset },
          colorPresets
        )
      ),
    [contrast, customColorPreset, colorPreset, colorPresets]
  );
};

const THEMES: readonly { label: string; value: ThemePreference }[] = [
  { label: "System", value: "system" },
  { label: "Light", value: "light" },
  { label: "Dark", value: "dark" },
];

/**
 * The theme as three pictures of the editor, System split down the middle: seen before it is
 * picked.
 */
const ThemeCards = () => {
  const preference = useTheme((s) => s.preference);
  const colors = useColorsInForce();
  return (
    <RadioGroup
      aria-label="Theme"
      className="grid grid-cols-3 gap-3"
      onValueChange={(next) =>
        next !== null && useTheme.getState().set(next as ThemePreference)
      }
      value={preference}
    >
      {THEMES.map(({ label, value }) => (
        <RadioCard
          className="flex min-w-0 flex-col gap-2"
          key={value}
          value={value}
        >
          <span className="flex h-24 overflow-hidden rounded-lg border p-0.5 transition-colors duration-100 group-hover/radio:border-input-hover group-data-checked/radio:border-primary group-data-checked/radio:ring-1 group-data-checked/radio:ring-primary">
            <span className="flex flex-1 overflow-hidden rounded-md">
              {value === "dark" ? null : (
                <Editor canvas={colors.light.muted} colors={colors.light} />
              )}
              {value === "light" ? null : (
                <Editor canvas={colors.dark.background} colors={colors.dark} />
              )}
            </span>
          </span>
          <span className="flex items-center gap-2 px-0.5 font-body-medium">
            <RadioMark />
            {label}
          </span>
        </RadioCard>
      ))}
    </RadioGroup>
  );
};

/**
 * A colour preset as one tile: its light page beside its dark one, its accents a dot over the
 * line between them. Without colours, a dashed tile: Custom before it has any.
 */
const ColorPresetTile = ({ preset }: { preset: ColorPreset | null }) => (
  <span
    aria-hidden
    className={cn(
      "relative flex h-12 w-full overflow-hidden rounded-lg border transition-colors duration-100 group-hover/radio:border-input-hover group-data-checked/radio:border-primary group-data-checked/radio:ring-1 group-data-checked/radio:ring-primary",
      preset === null && "border-input border-dashed"
    )}
  >
    {preset ? (
      <>
        <span
          className="flex-1"
          style={{ background: preset.light.background }}
        />
        <span
          className="flex-1"
          style={{ background: preset.dark.background }}
        />
        <span
          className="absolute top-1/2 left-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background: `linear-gradient(90deg, ${preset.light.accent} 50%, ${preset.dark.accent} 50%)`,
          }}
        />
      </>
    ) : (
      <Plus className="m-auto size-4 text-muted-foreground" />
    )}
  </span>
);

/** Where a colour preset is kept, as the picker names it. */
const SCOPES: readonly { label: string; value: ColorPresetScope }[] = [
  { label: "For me, everywhere", value: "everywhere" },
  { label: "For me, in this project", value: "mine" },
  { label: "For everyone in this project", value: "project" },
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
 * The colour presets in one row, each a tile over its name, Custom the last: seen before it is
 * picked. None is chosen in a scope that holds no colour preset.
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
  return (
    <RadioGroup
      aria-label="Colours"
      className="grid w-full @md:grid-cols-6 grid-cols-3 gap-3"
      onValueChange={(next) => {
        const card = cards.find((c) => c.id === next);
        if (card) {
          onPick(card.id);
        }
      }}
      value={setting?.colorPreset ?? null}
    >
      {cards.map(({ id, label, colorPreset: shown }) => (
        <RadioCard
          className="flex min-w-0 flex-col items-center gap-1.5 text-muted-foreground transition-colors duration-100 hover:text-foreground data-checked:text-foreground"
          key={id}
          value={id}
        >
          <ColorPresetTile preset={shown} />
          <span className="max-w-full truncate font-body-small-medium">
            {label}
          </span>
        </RadioCard>
      ))}
    </RadioGroup>
  );
};

const THEME_LABELS = { dark: "Dark", light: "Light" } as const;

/**
 * One theme of a Custom colour preset: its background, its accent and its contrast, each drawn as it is
 * picked or dragged (where the colour preset is the one in force) and kept once it is let go.
 */
const CustomTheme = ({
  contrastHere,
  customColorPreset,
  drawn,
  onKeep,
  theme,
}: {
  /** Whether the contrast drawn is this one's, which the Contrast row leaves to it. */
  contrastHere: boolean;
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
        <Label className="text-muted-foreground">Background</Label>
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
        <Label className="text-muted-foreground">Accent</Label>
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
      <div
        className="flex min-w-0 flex-col gap-1.5"
        // Searching Settings for the contrast comes here while its own row is away.
        data-setting={contrastHere ? "contrast" : undefined}
      >
        <Label className="text-muted-foreground">Contrast</Label>
        <NumberSlider
          aria-label={`Contrast in ${name}`}
          className="h-control"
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
  const contrast = usePreferences((s) => s.contrast);
  const everywhere = useMemo(
    () => ({ colorPreset, contrast, customColorPreset }),
    [contrast, customColorPreset, colorPreset]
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
        aside={
          hasProject ? (
            <OptionSelect
              aria-label="Colours for"
              className="w-fit"
              onChange={(next) => setPicked(next as ColorPresetScope)}
              options={SCOPES}
              size="sm"
              value={scope}
            />
          ) : null
        }
        layout="below"
        onReset={onReset}
        setting="color-preset"
        title="Colours"
      >
        <div className="flex w-full flex-col gap-3">
          {scope === inForce ? null : (
            <p
              className="font-body-small text-muted-foreground"
              data-color-preset-in-force
            >
              {setting ? "" : "None picked here. "}In force here:{" "}
              {nameOf(inForceSetting)}, {IN_FORCE[inForce]}.
            </p>
          )}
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
                contrastHere={
                  scope === inForce && ownContrast(everywhere, colorPresets)
                }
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

/**
 * How far apart the colours stand: the preset's own, High, or whichever the computer asks for.
 * A Custom set of the person's own keeps the contrast it was given, so the row leaves with it.
 */
const ContrastRow = () => {
  const preferences = usePreferences();
  const colorPresets = useProjectColorPresets();
  if (ownContrast(preferences, colorPresets)) {
    return null;
  }
  return (
    <Row
      onReset={resetOf("contrast", preferences.contrast)}
      setting="contrast"
      title="Contrast"
    >
      <Segmented<Contrast>
        aria-label="Contrast"
        onChange={(v) => preferences.set("contrast", v)}
        options={[
          { label: "System", value: "system" },
          { label: "Standard", value: "standard" },
          { label: "High", value: "high" },
        ]}
        value={preferences.contrast}
      />
    </Row>
  );
};

export const AppearanceSection = () => {
  const preferences = usePreferences();
  const { set } = preferences;
  return (
    <>
      <Group>
        <Row layout="below" setting="theme" title="Theme">
          <ThemeCards />
        </Row>
        <ColourRows />
        <ContrastRow />
      </Group>
      <Group>
        <Row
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
