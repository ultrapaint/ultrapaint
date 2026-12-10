/**
 * Settings › Appearance: how the editor's own interface looks, its theme, accent and contrast,
 * its text size, its motion and how an agent's work is marked. The person's, in every project,
 * kept in the browser and drawn at once; the designs keep their own look, and the canvas's
 * behaviour is Settings › Canvas.
 */
import { Check } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { NumberSlider } from "../components/number-slider.tsx";
import { Segmented } from "../components/segmented.tsx";
import { EDITOR_CONTRAST } from "../lib/editor-theme.ts";
import {
  ACCENTS,
  type Accent,
  type AgentsAtWork,
  DEFAULT_PREFERENCES,
  drawColors,
  type Motion,
  type Preferences,
  type TextSize,
  usePreferences,
} from "../state/preferences.ts";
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

/** The swatch's colour: each accent's primary as the light theme draws it (lib/editor-theme.ts). */
const SWATCH: Record<Accent, string> = {
  graphite: "bg-foreground",
  green: "bg-[oklch(0.5_0.13_150)]",
  orange: "bg-[oklch(0.54_0.16_45)]",
  teal: "bg-[oklch(0.5_0.1_195)]",
  ultramarine: "bg-[oklch(0.53_0.21_263)]",
};

/** The accents as swatches, the chosen one checked; each named by its tooltip. */
const AccentSwatches = () => {
  const accent = usePreferences((s) => s.accent);
  return (
    <div aria-label="Accent" className="flex gap-2" role="radiogroup">
      {ACCENTS.map(({ label, value }) => {
        const chosen = value === accent;
        return (
          <Tooltip key={value}>
            <TooltipTrigger
              render={
                // biome-ignore lint/a11y/useSemanticElements: a swatch, as a radio named by its tooltip
                <button
                  aria-checked={chosen}
                  aria-label={label}
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full outline-none ring-offset-2 ring-offset-sidebar focus-visible:ring-2 focus-visible:ring-ring",
                    SWATCH[value],
                    chosen && "ring-2 ring-foreground/40"
                  )}
                  onClick={() => usePreferences.getState().set("accent", value)}
                  role="radio"
                  type="button"
                />
              }
            >
              {chosen ? (
                <Check
                  className={cn(
                    "size-3.5",
                    value === "graphite" ? "text-background" : "text-white"
                  )}
                />
              ) : null}
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
};

/** The contrast, the editor redrawn as it is dragged and the value kept once it is let go. */
const ContrastSlider = () => {
  const { accent, contrast } = usePreferences();
  const [dragged, setDragged] = useState<number | null>(null);
  return (
    <NumberSlider
      aria-label="Contrast"
      className="w-full"
      max={EDITOR_CONTRAST.max}
      min={EDITOR_CONTRAST.min}
      onCommit={(value) => {
        setDragged(null);
        usePreferences.getState().set("contrast", value);
      }}
      onDrag={(value) => {
        setDragged(value);
        drawColors(accent, value);
      }}
      surface="sidebar"
      value={dragged ?? contrast}
    />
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
        <Row
          description="What you act on: the main button, a switch on, the focus ring."
          onReset={resetOf("accent", preferences.accent)}
          setting="accent"
          title="Accent"
        >
          <AccentSwatches />
        </Row>
        <Row
          description="How far text, edges and fills stand from the background."
          layout="field"
          onReset={resetOf("contrast", preferences.contrast)}
          setting="contrast"
          title="Contrast"
        >
          <ContrastSlider />
        </Row>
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
