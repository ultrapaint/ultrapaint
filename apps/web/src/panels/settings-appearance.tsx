/**
 * Settings › Appearance: how the editor's own interface looks, its theme and its colours (a look,
 * each theme's background, accent and contrast), its text size, its motion and how an agent's
 * work is marked. The person's, in every project, kept in the browser and drawn at once; the
 * colours may be kept for this project instead, the person's or everyone's. The designs keep their
 * own look, and the canvas's behaviour is Settings › Canvas.
 */
import type * as React from "react";
import { useMemo, useState } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/cn";
import { ColorField } from "../components/color-field.tsx";
import { NumberSlider } from "../components/number-slider.tsx";
import { Segmented } from "../components/segmented.tsx";
import {
  EDITOR_CONTRAST,
  LOOKS,
  type Look,
  type LookTheme,
} from "../lib/editor-theme.ts";
import {
  type AgentsAtWork,
  DEFAULT_PREFERENCES,
  drawColors,
  type LookChoice,
  type LookScope,
  type LookSetting,
  lookInForce,
  lookNow,
  type Motion,
  type Preferences,
  preferencesNow,
  scopeInForce,
  settingOf,
  type TextSize,
  usePreferences,
  useProjectLooks,
} from "../state/preferences.ts";
import { useProject } from "../state/project.ts";
import { setLookFor } from "../state/project-looks.ts";
import { type ThemePreference, useTheme } from "../state/theme.ts";
import { Group, Row } from "./settings-group.tsx";

/** A drawing of the editor in one theme: its two cards beside a page on the canvas. */
const Editor = ({ dark }: { dark: boolean }) => (
  <div
    className={cn(
      "flex h-full min-w-0 flex-1 gap-1 p-1.5",
      dark ? "bg-[oklch(0.165_0.004_70)]" : "bg-[oklch(0.945_0.004_80)]"
    )}
  >
    {[9, 6].map((width, i) => (
      <div
        className={cn(
          "flex flex-col gap-1 rounded-[3px] p-1",
          dark ? "bg-[oklch(0.235_0.004_70)]" : "bg-[oklch(0.995_0.001_80)]",
          i === 1 && "order-3"
        )}
        key={width}
        style={{ width: `${width * 4}px` }}
      >
        {[1, 0.6, 0.8].map((w) => (
          <span
            className={cn(
              "h-[3px] rounded-full",
              dark ? "bg-[oklch(0.4_0.004_70)]" : "bg-[oklch(0.85_0.004_70)]"
            )}
            key={w}
            style={{ width: `${w * 100}%` }}
          />
        ))}
      </div>
    ))}
    <div className="order-2 flex flex-1 items-center justify-center">
      <span className="h-7 w-10 rounded-[2px] bg-white" />
    </div>
  </div>
);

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
                {value === "dark" ? null : <Editor dark={false} />}
                {value === "light" ? null : <Editor dark />}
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

/** A theme of a look as a round swatch: its page, the accent a dot on it. */
const LookSwatch = ({ theme }: { theme: LookTheme }) => (
  <span
    className="flex size-8 items-center justify-center rounded-full shadow-[inset_0_0_0_1px_var(--color-border)]"
    style={{ background: theme.background }}
  >
    <span
      className="size-3 rounded-full"
      style={{ background: theme.accent }}
    />
  </span>
);

/** Where a look is kept, as the picker names it. */
const SCOPES: readonly { label: string; value: LookScope }[] = [
  { label: "Me everywhere", value: "everywhere" },
  { label: "Me in this project", value: "mine" },
  { label: "Everyone in this project", value: "project" },
];

/** Whose look is drawn, as the line under the picker says it. */
const IN_FORCE: Readonly<Record<LookScope, string>> = {
  everywhere: "your own for every project",
  mine: "yours for this project",
  project: "the project’s for everyone",
};

/** A choice of look by its name: Custom, or the look's. */
const nameOf = (setting: LookSetting) =>
  setting.look === "custom"
    ? "Custom"
    : (LOOKS.find((l) => l.id === setting.look)?.label ?? setting.look);

/** Draws the look in force again: a preview let go. */
const drawInForce = () =>
  drawColors(lookInForce(preferencesNow(), useProjectLooks.getState()));

/**
 * The looks as cards, each its light and its dark swatch over its name, Custom the last: seen
 * before it is picked. A radio group: the arrows move between them. None is chosen in a scope
 * that holds no look.
 */
const LookCards = ({
  custom,
  onPick,
  setting,
}: {
  /** What Custom shows: the scope's own colours, or those it would start from. */
  custom: Look;
  onPick: (choice: LookChoice) => void;
  setting: LookSetting | null;
}) => {
  const cards: readonly { id: LookChoice; label: string; look: Look }[] = [
    ...LOOKS,
    { id: "custom", label: "Custom", look: custom },
  ];
  const chosenAt = cards.findIndex((c) => c.id === setting?.look);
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
        ?.querySelector<HTMLElement>(`[data-look-card=${next.id}]`)
        ?.focus();
    }
  };
  return (
    <div
      aria-label="Colours"
      className="grid w-full grid-cols-3 gap-3"
      role="radiogroup"
    >
      {cards.map(({ id, label, look: shown }, i) => {
        const chosen = i === chosenAt;
        return (
          // biome-ignore lint/a11y/useSemanticElements: a picture of the look, as a radio
          <button
            aria-checked={chosen}
            className={cn(
              "flex min-w-0 flex-col items-center gap-2 rounded-lg border px-3 pt-3 pb-2 outline-none transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar",
              chosen
                ? "border-primary ring-1 ring-primary"
                : "hover:border-input-hover"
            )}
            data-look-card={id}
            key={id}
            onClick={() => onPick(id)}
            onKeyDown={onKeyDown}
            role="radio"
            tabIndex={chosen || (chosenAt < 0 && i === 0) ? 0 : -1}
            type="button"
          >
            <span aria-hidden className="flex gap-1.5">
              <LookSwatch theme={shown.light} />
              <LookSwatch theme={shown.dark} />
            </span>
            <span className="font-body-medium">{label}</span>
          </button>
        );
      })}
    </div>
  );
};

const THEME_LABELS = { dark: "Dark", light: "Light" } as const;

/**
 * One theme of a Custom look: its background, its accent and its contrast, each drawn as it is
 * picked or dragged (where the look is the one in force) and kept once it is let go.
 */
const CustomTheme = ({
  customLook,
  drawn,
  onKeep,
  theme,
}: {
  customLook: Look;
  /** Whether the look is the one in force, so a change is drawn as it is made. */
  drawn: boolean;
  onKeep: (look: Look) => void;
  theme: "light" | "dark";
}) => {
  const [dragged, setDragged] = useState<number | null>(null);
  const own = customLook[theme];
  const lookWith = (change: Partial<LookTheme>): Look => ({
    ...customLook,
    [theme]: { ...own, ...change },
  });
  const preview = (change: Partial<LookTheme>) => {
    if (drawn) {
      drawColors(lookWith(change));
    }
  };
  const keep = (change: Partial<LookTheme>) => onKeep(lookWith(change));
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
 * project, or the project's for everyone), the look that scope holds, and Custom's colours for
 * light and dark. The picker opens on the scope in force; a scope that is not says whose is.
 */
const ColourRows = () => {
  const look = usePreferences((s) => s.look);
  const customLook = usePreferences((s) => s.customLook);
  const everywhere = useMemo(() => ({ customLook, look }), [customLook, look]);
  const looks = useProjectLooks();
  const hasProject = useProject((s) => s.settings !== null);
  const inForce = scopeInForce(looks);
  const [picked, setPicked] = useState<LookScope | null>(null);
  const scope = hasProject ? (picked ?? inForce) : "everywhere";
  const setting = settingOf(scope, everywhere, looks);
  const shown = setting ? lookNow(setting) : lookInForce(everywhere, looks);
  const custom = setting?.customLook ?? shown;
  const pick = (choice: LookChoice) =>
    setLookFor(scope, {
      customLook: choice === "custom" ? custom : (setting?.customLook ?? null),
      look: choice,
    });
  const keepCustom = (own: Look) =>
    setLookFor(scope, { customLook: own, look: "custom" });
  let onReset: (() => void) | undefined;
  if (scope === "everywhere") {
    onReset =
      look === DEFAULT_PREFERENCES.look
        ? undefined
        : () => setLookFor("everywhere", null);
  } else if (setting) {
    onReset = () => setLookFor(scope, null);
  }
  const inForceSetting = settingOf(inForce, everywhere, looks) ?? everywhere;
  return (
    <>
      <Row
        description="A background, an accent and a contrast for light and for dark."
        layout="below"
        onReset={onReset}
        setting="look"
        title="Colours"
      >
        <div className="flex w-full flex-col gap-3">
          {hasProject ? (
            <div className="flex flex-col items-start gap-1.5">
              <Segmented<LookScope>
                aria-label="Colours for"
                onChange={setPicked}
                options={SCOPES.map((s) => ({ ...s }))}
                value={scope}
              />
              {scope === inForce ? null : (
                <p className="text-muted-foreground" data-look-in-force>
                  {setting ? "" : "None picked here. "}In force here:{" "}
                  {nameOf(inForceSetting)}, {IN_FORCE[inForce]}.
                </p>
              )}
            </div>
          ) : null}
          <LookCards custom={custom} onPick={pick} setting={setting} />
        </div>
      </Row>
      {setting?.look === "custom" && setting.customLook
        ? (["light", "dark"] as const).map((theme) => (
            <Row
              key={theme}
              layout="below"
              setting={`look-${theme}`}
              title={THEME_LABELS[theme]}
            >
              <CustomTheme
                customLook={setting.customLook ?? custom}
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
