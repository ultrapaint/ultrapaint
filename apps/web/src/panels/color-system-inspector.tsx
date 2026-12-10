/**
 * The Colour foundation's colour system (ADR 0013), in the board inspector with nothing picked:
 * the few choices the design system's colours are made from, each change making them again on
 * the boards. Without a system, a template to start from and the button that makes the colours.
 * With one: the template, the method and what it needs (the page's colour and the contrast, or
 * the scale and how colourful), what is written (the steps with roles, or the roles alone) and
 * how the roles are named, then the families, each opened for its name, colours and usage. A
 * colour or the contrast is drawn while it is dragged (`draftEdits`) and made once it is let go,
 * one undo step a change.
 */
import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import {
  COLOR_TEMPLATES,
  type ColorFamily,
  type ColorSystem,
  type ColorTemplate,
} from "@ultrapaint/contracts/color-system";
import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignSystemEdit } from "@ultrapaint/contracts/design-system-edit";
import type { TokenPreset } from "@ultrapaint/contracts/token-presets";
import { hexOf, parseColor } from "@ultrapaint/contracts/token-value";
import { DEFAULT_CONTRAST } from "@ultrapaint/design-document/color-background";
import { colorTemplate } from "@ultrapaint/design-document/color-system";
import { ChevronRight, Ellipsis, Plus, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { CutText } from "../components/cut-text.tsx";
import { OptionSelect } from "../components/option-select.tsx";
import { Segmented } from "../components/segmented.tsx";
import {
  withFamily,
  withMethod,
  withNewFamily,
  withoutFamily,
} from "../lib/color-system-choices.ts";
import { startPrompt } from "../lib/start-thread.ts";
import { commitEdits, draftEdits } from "../state/design-system.ts";
import { Row, Section } from "./inspector-fields.tsx";

/** What each template is called, and what it starts with. */
export const TEMPLATES: Record<
  ColorTemplate,
  { readonly description: string; readonly label: string }
> = {
  custom: {
    description: "A neutral and a primary, to build on",
    label: "Custom",
  },
  detailed: {
    description: "Five statuses, ten accents, roles named by property",
    label: "Detailed",
  },
  epicparty: {
    description: "Seven statuses, ten accents, simple roles",
    label: "EpicParty",
  },
  "three-inputs": {
    description: "Roles alone, from a background, a primary and a contrast",
    label: "Three inputs",
  },
};

const TEMPLATE_OPTIONS = COLOR_TEMPLATES.map((value) => ({
  description: TEMPLATES[value].description,
  label: TEMPLATES[value].label,
  value,
}));

/** The lowest and highest contrast a background takes. */
const CONTRAST = { max: 100, min: 15 } as const;

/** What a family is, beside a name that does not say it. */
const KIND_LABELS: Record<ColorFamily["kind"], string> = {
  accent: "Accent",
  neutral: "Neutral",
  primary: "Primary",
  status: "Status",
};

/** A colour as the picker takes it: `#rrggbb`, or black for what is no colour. */
const pickerHex = (css: string | undefined) => {
  const color = css ? parseColor(css) : null;
  return color ? hexOf(color).slice(0, 7) : "#000000";
};

const edit = (
  system: ColorSystem | null,
  tokenPreset?: TokenPreset
): DesignSystemEdit => ({
  op: "setColorSystem",
  system,
  ...(tokenPreset ? { tokenPreset } : {}),
});

/** Makes the colours from `system`, one undo step. */
const make = (system: ColorSystem, tokenPreset?: TokenPreset) =>
  commitEdits([edit(system, tokenPreset)]);

/** Draws the colours `system` makes on the boards, until they are made or let go. */
const preview = (system: ColorSystem) => draftEdits([edit(system)]);

/** The prompt that has an agent write each family's usage, for the person to send. */
export const USAGE_PROMPT =
  "Write the usage of each family of the design system's colour system: for each, a sentence or two on when to use its colour and when not, from how the product's pages and components use it. Keep every other choice of the colour system as it is.";

/**
 * A colour: its swatch, a picker over it, and its value typed. Drawn while it is picked or
 * typed, made on leaving it; Escape lets a typed value go.
 */
const ColorChoice = ({
  disabled,
  label,
  onPreview,
  onSet,
  placeholder,
  value,
}: {
  disabled?: boolean;
  label: string;
  onPreview: (color: string) => void;
  onSet: (color: string) => void;
  placeholder?: string;
  value: string | undefined;
}) => {
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? value ?? "";
  const commit = () => {
    if (typed !== null && typed.trim() !== (value ?? "")) {
      onSet(typed.trim());
    } else {
      draftEdits(null);
    }
    setTyped(null);
  };
  const type = (color: string) => {
    setTyped(color);
    if (CSS.supports("color", color)) {
      onPreview(color);
    }
  };
  return (
    <>
      <span
        className={cn(
          "relative size-7 shrink-0 overflow-hidden rounded-md shadow-[inset_0_0_0_1px_var(--color-input)] focus-within:ring-2 focus-within:ring-ring/25",
          disabled ? "opacity-50" : "cursor-pointer"
        )}
        style={{ background: shown || placeholder }}
      >
        <input
          aria-label={`Pick ${label}`}
          className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-default"
          disabled={disabled}
          onBlur={commit}
          onChange={(e) => type(e.target.value)}
          type="color"
          value={pickerHex(shown || placeholder)}
        />
      </span>
      <Input
        aria-label={label}
        className="h-7 font-body"
        disabled={disabled}
        onBlur={commit}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            setTyped(null);
            draftEdits(null);
          }
        }}
        placeholder={placeholder}
        value={shown}
      />
    </>
  );
};

/** The contrast from a background: a track drawn as it is dragged, made once it is let go. */
const ContrastSlider = ({ system }: { system: ColorSystem }) => {
  const contrast = system.contrast ?? DEFAULT_CONTRAST;
  const [dragged, setDragged] = useState<number | null>(null);
  const shown = dragged ?? contrast;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <SliderPrimitive.Root
        aria-label="Contrast"
        className="min-w-0 flex-1"
        max={CONTRAST.max}
        min={CONTRAST.min}
        onValueChange={(value) => {
          const next = value as number;
          setDragged(next);
          preview({ ...system, contrast: next });
        }}
        onValueCommitted={(value) => {
          setDragged(null);
          if (value === contrast) {
            draftEdits(null);
          } else {
            make({ ...system, contrast: value as number });
          }
        }}
        step={1}
        value={shown}
      >
        <SliderPrimitive.Control className="relative flex h-6 cursor-pointer touch-none items-center">
          <SliderPrimitive.Track className="relative h-1 w-full rounded-full bg-foreground/15">
            <SliderPrimitive.Indicator className="rounded-full bg-primary" />
            <SliderPrimitive.Thumb className="size-3.5 rounded-full bg-foreground outline-none after:absolute after:-inset-1.5 after:content-[''] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover" />
          </SliderPrimitive.Track>
        </SliderPrimitive.Control>
      </SliderPrimitive.Root>
      <span className="w-7 text-right font-body-small text-muted-foreground tabular-nums">
        {shown}
      </span>
    </div>
  );
};

/** The system's own choices: its template, its method and what it needs, what it writes. */
const Choices = ({ ds, system }: { ds: DesignSystem; system: ColorSystem }) => {
  const preset = ds.tokenPreset ?? "simple";
  return (
    <Section
      action={
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                aria-label="Colour system: more"
                className="size-6 text-muted-foreground"
                size="icon"
                variant="ghost"
              >
                <Ellipsis />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => commitEdits([edit(null)])}>
              Edit the colours by hand
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      }
      title="Colour system"
    >
      <Row label="Template">
        <OptionSelect
          aria-label="Template"
          onChange={(value) => {
            const chosen = colorTemplate(value as ColorTemplate);
            make(chosen.system, chosen.tokenPreset);
          }}
          options={TEMPLATE_OPTIONS}
          value={system.template}
        />
      </Row>
      <Row label="Made from">
        <Segmented
          aria-label="Made from"
          onChange={(method) => make(withMethod(system, method))}
          options={[
            { label: "Seeds", value: "seeds" },
            { label: "Background", value: "background" },
          ]}
          value={system.method}
        />
      </Row>
      {system.method === "background" ? (
        <>
          <Row label="Background">
            <ColorChoice
              label="Background"
              onPreview={(background) => preview({ ...system, background })}
              onSet={(background) => make({ ...system, background })}
              value={system.background}
            />
          </Row>
          <Row label="Contrast">
            <ContrastSlider system={system} />
          </Row>
        </>
      ) : (
        <>
          <Row label="Steps">
            <Segmented
              aria-label="Steps"
              onChange={(scale) => make({ ...system, scale })}
              options={[
                {
                  label: "Mixed",
                  title: "Mixed with white and black",
                  value: "mixed",
                },
                {
                  label: "Even",
                  title: "Evenly apart in lightness",
                  value: "even",
                },
              ]}
              value={system.scale ?? "mixed"}
            />
          </Row>
          <Row label="Colour">
            <Segmented
              aria-label="Colour"
              onChange={(chroma) => make({ ...system, chroma })}
              options={[
                {
                  label: "Full",
                  title: "Each hue as colourful as it can be",
                  value: "max",
                },
                {
                  label: "Matched",
                  title: "Every hue as colourful as the least",
                  value: "even",
                },
              ]}
              value={system.chroma ?? "max"}
            />
          </Row>
        </>
      )}
      <Row label="Writes">
        <Segmented
          aria-label="Writes"
          onChange={(layout) => make({ ...system, layout })}
          options={[
            { label: "Steps and roles", value: "steps" },
            { label: "Roles", value: "roles" },
          ]}
          value={system.layout}
        />
      </Row>
      <Row label="Names">
        <Segmented
          aria-label="Names"
          onChange={(next) => make(system, next)}
          options={[
            { label: "Simple", title: "color-primary", value: "simple" },
            {
              label: "Detailed",
              title: "background-color-brand-bold",
              value: "detailed",
            },
          ]}
          value={preset}
        />
      </Row>
    </Section>
  );
};

/** A family's row, opened for its name, its colours and its usage. */
const FamilyRow = ({
  family,
  system,
}: {
  family: ColorFamily;
  system: ColorSystem;
}) => {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [usage, setUsage] = useState<string | null>(null);
  const change = (patch: Partial<ColorFamily>) =>
    withFamily(system, family.name, patch);
  // From a background the neutral is the page's colour: the Background above sets it.
  const fromPage = system.method === "background" && family.kind === "neutral";
  const seeds = system.method === "seeds";
  const removable = family.kind === "status" || family.kind === "accent";
  return (
    <div className="flex flex-col">
      <div className="flex h-8 items-center gap-2">
        <span
          className="size-5 shrink-0 rounded-sm shadow-[inset_0_0_0_1px_var(--color-input)]"
          style={{
            background: fromPage ? system.background : family.color,
          }}
        />
        <button
          aria-expanded={open}
          className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
          onClick={() => setOpen(!open)}
          type="button"
        >
          <CutText className="min-w-0 flex-1 truncate font-body-medium">
            {family.name}
          </CutText>
          {family.name === family.kind ? null : (
            <span className="shrink-0 font-body-small text-muted-foreground">
              {KIND_LABELS[family.kind]}
            </span>
          )}
          <ChevronRight
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-150",
              open && "rotate-90"
            )}
          />
        </button>
      </div>
      {open ? (
        <div className="flex flex-col gap-1 pb-2">
          <Row label="Name">
            <Input
              aria-label={`${family.name}'s name`}
              className="h-7 font-body"
              onBlur={() => {
                const next = name?.trim();
                if (next && next !== family.name) {
                  make(change({ name: next }));
                }
                setName(null);
              }}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.currentTarget.blur();
                }
              }}
              value={name ?? family.name}
            />
          </Row>
          {fromPage ? null : (
            <Row label="Colour">
              <ColorChoice
                label={`${family.name}'s colour`}
                onPreview={(color) => preview(change({ color }))}
                onSet={(color) => make(change({ color }))}
                value={family.color}
              />
            </Row>
          )}
          {seeds ? (
            <Row label="Dark">
              <ColorChoice
                label={`${family.name}'s colour in dark`}
                onPreview={(darkColor) => preview(change({ darkColor }))}
                onSet={(darkColor) =>
                  make(
                    darkColor
                      ? change({ darkColor })
                      : change({ darkColor: undefined })
                  )
                }
                placeholder={family.color}
                value={family.darkColor}
              />
            </Row>
          ) : null}
          <Row label="Usage" top>
            <Textarea
              aria-label={`When to use ${family.name}`}
              className="min-h-14 resize-none font-body"
              onBlur={() => {
                if (usage !== null && usage.trim() !== (family.usage ?? "")) {
                  make(
                    change({ usage: usage.trim() ? usage.trim() : undefined })
                  );
                }
                setUsage(null);
              }}
              onChange={(e) => setUsage(e.target.value)}
              placeholder="When to use it, and when not"
              value={usage ?? family.usage ?? ""}
            />
          </Row>
          {removable ? (
            <Button
              className="self-end text-muted-foreground"
              onClick={() => make(withoutFamily(system, family.name))}
              size="sm"
              variant="ghost"
            >
              <Trash2 />
              Remove {family.name}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

/** The families, the neutral and the primary first, a status or an accent added from the +. */
const Families = ({ system }: { system: ColorSystem }) => (
  <Section
    action={
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label="Add a family"
              className="size-6 text-muted-foreground"
              size="icon"
              variant="ghost"
            >
              <Plus />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem
            onClick={() => make(withNewFamily(system, "status"))}
          >
            Add a status
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => make(withNewFamily(system, "accent"))}
          >
            Add an accent
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    }
    title="Families"
  >
    <div className="flex flex-col">
      {system.families.map((family) => (
        <FamilyRow family={family} key={family.name} system={system} />
      ))}
    </div>
    <Button
      className="mt-1 self-start text-muted-foreground"
      onClick={() => startPrompt(USAGE_PROMPT)}
      size="sm"
      variant="ghost"
    >
      <Sparkles />
      Write the usage with an agent
    </Button>
  </Section>
);

/** A design system's colours made by hand: a template to make them from instead. */
const Start = ({ ds }: { ds: DesignSystem }) => {
  const [template, setTemplate] = useState<ColorTemplate>("epicparty");
  const madeByHand = ds.colors.some((g) => g.tokens.length > 0);
  return (
    <Section title="Colour system">
      <p className="font-body-small text-muted-foreground">
        Make the palettes and roles from a few colours.
        {madeByHand ? " Tokens you made by hand stay." : ""}
      </p>
      <Row label="Template">
        <OptionSelect
          aria-label="Template"
          onChange={(value) => setTemplate(value as ColorTemplate)}
          options={TEMPLATE_OPTIONS}
          value={template}
        />
      </Row>
      <Button
        className="mt-1 self-end"
        onClick={() => {
          const chosen = colorTemplate(template);
          make(chosen.system, chosen.tokenPreset);
        }}
        size="sm"
        variant="secondary"
      >
        Make the colours
      </Button>
    </Section>
  );
};

/** The Colour foundation's colour system: its choices and families, or a template to start. */
export const ColorSystemInspector = ({ ds }: { ds: DesignSystem }) =>
  ds.colorSystem ? (
    <>
      <Choices ds={ds} system={ds.colorSystem} />
      <Families system={ds.colorSystem} />
    </>
  ) : (
    <Start ds={ds} />
  );
