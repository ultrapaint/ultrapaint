/**
 * The Colour foundation's colour system (ADR 0013), in the board inspector with nothing picked:
 * the few choices the design system's colours are made from, each change making them again on
 * the boards. Without a system, a template to start from and the button that makes the colours.
 * With one: the template, the method and what it needs (the page's colour and the contrast, or
 * the scale and how vivid), which tokens are written (the steps with roles, or the roles alone)
 * and how the roles are named, then the families, the neutral and the primary first and the
 * statuses and accents under their labels, each with its usage on one line and opened for its
 * name, colours and usage, and the components brought onto the colours by an agent's draft. A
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
import { DEFAULT_CONTRAST } from "@ultrapaint/design-document/color-background";
import {
  colorTemplate,
  tokenPresetOf,
} from "@ultrapaint/design-document/color-system";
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
import { pickerHex } from "../lib/picker-hex.ts";
import { startPrompt } from "../lib/start-thread.ts";
import { commitEdits, draftEdits } from "../state/design-system.ts";
import { Row, Section, SectionAction } from "./inspector-fields.tsx";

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

/** Makes the colours from a template, its families and its names. */
const makeTemplate = (template: ColorTemplate) => {
  const chosen = colorTemplate(template);
  make(chosen.system, chosen.tokenPreset);
};

/** Draws the colours `system` makes on the boards, until they are made or let go. */
const preview = (system: ColorSystem) => draftEdits([edit(system)]);

/**
 * What an agent is asked to bring onto the colours made: what reads them and does not follow
 * them on its own, the system components following through their colour variables.
 */
export const COMPONENTS_PROMPT =
  "Bring the project's components onto the design system's colour system. In each system component whose look a project file changes, have every part's colour read one of the component's colour variables in place of a role or a raw colour, and point each variable at the role whose job it is with setColor. In each app component, set every colour to the role's token in place of a raw colour or a token the colour system no longer makes. Then make the components in the product's code read the same roles. Keep every other choice as it is, and the colour system too.";

/** The prompt that has an agent write each family's usage, for the person to send. */
export const USAGE_PROMPT =
  "Write the usage of each family of the design system's colour system: for each, a sentence or two on when to use its colour and when not, from how the product's pages and components use it. Keep every other choice of the colour system as it is.";

/**
 * A colour: its swatch, a picker over it, and its value typed. Drawn while it is picked or
 * typed, made on leaving it; Escape lets a typed value go. Without a value of its own, the
 * colour it takes from the light theme is drawn faded and named "As light".
 */
const ColorChoice = ({
  inherits,
  label,
  onPreview,
  onSet,
  value,
}: {
  /** The light theme's colour it takes while it has none of its own. */
  inherits?: string;
  label: string;
  onPreview: (color: string) => void;
  onSet: (color: string) => void;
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
        className="relative size-7 shrink-0 cursor-pointer overflow-hidden rounded-md shadow-[inset_0_0_0_1px_var(--color-input)] focus-within:ring-2 focus-within:ring-ring/25"
        style={{ background: shown || inherits }}
      >
        {shown ? null : <span className="absolute inset-0 bg-background/60" />}
        <input
          aria-label={`Pick ${label}`}
          className="absolute inset-0 cursor-pointer opacity-0"
          onBlur={commit}
          onChange={(e) => type(e.target.value)}
          type="color"
          value={pickerHex(shown || inherits)}
        />
      </span>
      <Input
        aria-label={label}
        className="h-7 font-body"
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
        placeholder={inherits === undefined ? undefined : "As light"}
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
  const preset = tokenPresetOf(ds);
  return (
    <Section
      action={
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger
              render={
                <DropdownMenuTrigger
                  render={
                    <Button
                      aria-label="Colour system: more"
                      className="text-muted-foreground data-popup-open:bg-accent data-popup-open:text-foreground"
                      size="icon-sm"
                      variant="ghost"
                    />
                  }
                />
              }
            >
              <Ellipsis />
            </TooltipTrigger>
            <TooltipContent>More</TooltipContent>
          </Tooltip>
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
          onChange={(value) => makeTemplate(value as ColorTemplate)}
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
          <Row label="Vividness">
            <Segmented
              aria-label="Vividness"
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
      <Row label="Tokens">
        <Segmented
          aria-label="Tokens"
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

/** A family's row, its usage on one line under its name, opened for its name, colours and usage. */
const FamilyRow = ({
  family,
  onOpen,
  open,
  system,
  usageShown,
}: {
  family: ColorFamily;
  /** Opens the family of a name, or none. */
  onOpen: (name: string | null) => void;
  open: boolean;
  system: ColorSystem;
  /** Whether its usage is on its row: not when its group shows the usage they all share. */
  usageShown: boolean;
}) => {
  const [name, setName] = useState<string | null>(null);
  const [usage, setUsage] = useState<string | null>(null);
  const changed = (patch: Partial<ColorFamily>) =>
    withFamily(system, family.name, patch);
  // From a background the neutral is the page's colour: the Background above sets it.
  const fromPage = system.method === "background" && family.kind === "neutral";
  const seeds = system.method === "seeds";
  const removable = family.kind === "status" || family.kind === "accent";
  return (
    <div className={cn("flex flex-col", open && "pb-4")}>
      <div className="flex min-h-8 items-center gap-2 py-0.5">
        <span
          className="size-5 shrink-0 rounded-sm shadow-[inset_0_0_0_1px_var(--color-input)]"
          style={{
            background: fromPage ? system.background : family.color,
          }}
        />
        <button
          aria-expanded={open}
          className="flex min-h-7 min-w-0 flex-1 items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
          onClick={() => onOpen(open ? null : family.name)}
          type="button"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <CutText className="truncate font-body-medium">
              {family.name}
            </CutText>
            {family.usage && usageShown && !open ? (
              <CutText className="truncate font-body-small text-muted-foreground">
                {family.usage}
              </CutText>
            ) : null}
          </span>
          <ChevronRight
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-150",
              open && "rotate-90"
            )}
          />
        </button>
      </div>
      {open ? (
        <div className="flex flex-col gap-1">
          <Row label="Name">
            <Input
              aria-label={`${family.name}'s name`}
              className="h-7 font-body"
              onBlur={() => {
                const next = name?.trim();
                if (next && next !== family.name) {
                  onOpen(next);
                  make(changed({ name: next }));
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
                onPreview={(color) => preview(changed({ color }))}
                onSet={(color) => make(changed({ color }))}
                value={family.color}
              />
            </Row>
          )}
          {seeds ? (
            <Row label="Dark">
              <ColorChoice
                inherits={family.color}
                label={`${family.name}'s colour in dark`}
                onPreview={(darkColor) => preview(changed({ darkColor }))}
                onSet={(darkColor) =>
                  make(changed({ darkColor: darkColor || undefined }))
                }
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
                  make(changed({ usage: usage.trim() || undefined }));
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
              className="mt-1 self-end"
              onClick={() => make(withoutFamily(system, family.name))}
              size="sm"
              variant="destructive"
            >
              <Trash2 />
              Remove family
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

/** The groups the families are listed in: the neutral and the primary first, unlabelled. */
const FAMILY_GROUPS = [
  { kinds: ["neutral", "primary"], label: null },
  { kinds: ["status"], label: "Statuses" },
  { kinds: ["accent"], label: "Accents" },
] as const satisfies readonly {
  kinds: readonly ColorFamily["kind"][];
  label: string | null;
}[];

/**
 * The families, the neutral and the primary first, then the statuses and the accents under
 * their labels; a status or an accent added from the +, their usage drafted for an agent.
 */
const Families = ({ system }: { system: ColorSystem }) => {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Section
      action={
        <>
          <SectionAction
            onClick={() => startPrompt(USAGE_PROMPT)}
            tooltip="Write the usage with an agent"
          >
            <Sparkles />
          </SectionAction>
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger
                render={
                  <DropdownMenuTrigger
                    render={
                      <Button
                        aria-label="Add a family"
                        className="text-muted-foreground data-popup-open:bg-accent data-popup-open:text-foreground"
                        size="icon-sm"
                        variant="ghost"
                      />
                    }
                  />
                }
              >
                <Plus />
              </TooltipTrigger>
              <TooltipContent>Add a family</TooltipContent>
            </Tooltip>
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
        </>
      }
      title="Families"
    >
      {FAMILY_GROUPS.map(({ kinds, label }) => {
        const families = system.families.filter((f) =>
          (kinds as readonly string[]).includes(f.kind)
        );
        // A usage every family of a labelled group shares is said once, under its label.
        const first = families[0]?.usage;
        const shared =
          label &&
          families.length > 1 &&
          families.every((f) => f.usage === first)
            ? first
            : undefined;
        return families.length > 0 ? (
          <div className="flex flex-col" key={label ?? "main"}>
            {label ? (
              <div className="flex flex-col pt-3 pb-1">
                <h4 className="font-body-small-medium">{label}</h4>
                {shared ? (
                  <p className="font-body-small text-muted-foreground">
                    {shared}
                  </p>
                ) : null}
              </div>
            ) : null}
            {families.map((family) => (
              <FamilyRow
                family={family}
                key={family.name}
                onOpen={setOpen}
                open={open === family.name}
                system={system}
                usageShown={!shared}
              />
            ))}
          </div>
        ) : null;
      })}
    </Section>
  );
};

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
        onClick={() => makeTemplate(template)}
        size="sm"
        variant="secondary"
      >
        Make the colours
      </Button>
    </Section>
  );
};

/**
 * What reads the colours beyond the system components, which follow them through their colour
 * variables: the project's own components and its code, brought onto them by an agent.
 */
const Components = () => (
  <Section title="Components">
    <p className="font-body-small text-muted-foreground">
      The system's components follow the roles on their own. Your components and
      code are brought onto them by an agent.
    </p>
    <Button
      className="mt-1 self-end"
      onClick={() => startPrompt(COMPONENTS_PROMPT)}
      size="sm"
      variant="secondary"
    >
      <Sparkles />
      Update components
    </Button>
  </Section>
);

/**
 * The Colour foundation's colour system: its choices and families and what updates the
 * components onto them, or a template to start.
 */
export const ColorSystemInspector = ({ ds }: { ds: DesignSystem }) =>
  ds.colorSystem ? (
    <>
      <Choices ds={ds} system={ds.colorSystem} />
      <Families system={ds.colorSystem} />
      <Components />
    </>
  ) : (
    <Start ds={ds} />
  );
