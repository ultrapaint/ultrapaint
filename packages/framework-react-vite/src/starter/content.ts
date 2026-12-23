import { CHEVRON_ICON } from "./kit.ts";

/** What is pressed to open a section or a collapsible: a line of text and its arrow. */
const OPENER =
  "group flex cursor-pointer items-center justify-between gap-3 rounded-sm text-start font-medium text-foreground text-sm outline-none transition-colors hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring data-disabled:cursor-not-allowed data-disabled:opacity-50";
const ARROW =
  "flex shrink-0 text-muted-foreground transition-[rotate] group-data-open:rotate-180 motion-reduce:transition-none";
/** What opens grows from nothing to the height ui-sdk measures. */
const OPENS =
  "overflow-clip transition-[height] data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none";

const ACCORDION = `import {
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Accordion as AccordionPrimitive,
  AccordionTrigger,
} from "@ui-sdk/react/accordion";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { type Item, itemsOf } from "@/lib/items";

/**
 * Titled sections that open and close, one at a time or, with \`multiple\`, several. An item is a
 * label, or \`{ label, description }\` with what its section says. \`value\` lists the sections that
 * start open; the children go in that one, else in the first, after what it says.
 */
function Accordion({
  children,
  className,
  disabled = false,
  items = [],
  multiple = false,
  onValueChange,
  value = [],
}: {
  children?: ReactNode;
  className?: string;
  disabled?: boolean;
  items?: readonly Item[] | string;
  multiple?: boolean;
  onValueChange?: (value: string[]) => void;
  value?: readonly Item[] | string;
}) {
  const sections = itemsOf(items);
  const asked = itemsOf(value)
    .map((item) => item.label)
    .filter((label) => sections.some((section) => section.label === label));
  const open = multiple ? asked : asked.slice(0, 1);
  const holder = open[0] ?? sections[0]?.label;
  return (
    <AccordionPrimitive
      className={cn("flex min-w-0 flex-col", className)}
      defaultValue={[...open]}
      disabled={disabled}
      multiple={multiple}
      onValueChange={(next) => onValueChange?.([...next])}
      render={<div data-slot="root" />}
    >
      {sections.map((section) => (
        <AccordionItem
          className="border-border border-b"
          data-slot="accordion-item"
          key={section.label}
          value={section.label}
        >
          <AccordionHeader>
            <AccordionTrigger className="${OPENER} w-full py-3.5" data-slot="accordion-trigger">
              {section.label}
              <span className="${ARROW}" data-slot="accordion-indicator">
                ${CHEVRON_ICON}
              </span>
            </AccordionTrigger>
          </AccordionHeader>
          <AccordionPanel
            className="h-(--accordion-panel-height) ${OPENS}"
            render={<div data-slot="accordion-body" />}
          >
            <div className="flex min-w-0 flex-col gap-3 pb-4" data-slot="accordion-panel">
              {section.description ? (
                <p className="text-muted-foreground text-sm leading-normal" data-slot="accordion-description">
                  {section.description}
                </p>
              ) : null}
              {section.label === holder ? children : null}
            </div>
          </AccordionPanel>
        </AccordionItem>
      ))}
    </AccordionPrimitive>
  );
}

export { Accordion };
`;

const COLLAPSIBLE = `import {
  CollapsiblePanel,
  Collapsible as CollapsiblePrimitive,
  CollapsibleTrigger,
} from "@ui-sdk/react/collapsible";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** A label that shows and hides its children; with \`open\` it starts showing them. */
function Collapsible({
  children,
  className,
  disabled = false,
  label,
  onOpenChange,
  open = false,
}: {
  children?: ReactNode;
  className?: string;
  disabled?: boolean;
  label: ReactNode;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
}) {
  return (
    <CollapsiblePrimitive
      className={cn("flex min-w-0 flex-col", className)}
      defaultOpen={open}
      disabled={disabled}
      onOpenChange={(next) => onOpenChange?.(next)}
      render={<div data-slot="root" />}
    >
      <CollapsibleTrigger className="${OPENER} max-w-full self-start" data-slot="collapsible-trigger">
        {label}
        <span className="${ARROW}" data-slot="collapsible-indicator">
          ${CHEVRON_ICON}
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel
        className="h-(--collapsible-panel-height) ${OPENS}"
        render={<div data-slot="collapsible-body" />}
      >
        <div className="flex min-w-0 flex-col gap-3 pt-3" data-slot="collapsible-panel">
          {children}
        </div>
      </CollapsiblePanel>
    </CollapsiblePrimitive>
  );
}

export { Collapsible };
`;

/** The track of a bar, by its size, exported as the component's `<name>TrackVariants`. */
const trackVariants = (name: string) => `const ${name}TrackVariants = cva(
  // As wide as the page gives it, wide enough to see in a row.
  "relative overflow-hidden rounded-full bg-muted before:block before:w-40",
  {
    defaultVariants: {
      size: "md",
    },
    variants: {
      size: {
        lg: "h-3",
        md: "h-2",
        sm: "h-1",
      },
    },
  }
);
`;

/** The label and the value over a bar's track. */
const head = (component: string, slot: string) => `{label || showValue ? (
        <div className="flex items-baseline justify-between gap-2">
          {label ? (
            <${component}Label className="font-medium text-foreground text-sm leading-tight" data-slot="${slot}-label">
              {label}
            </${component}Label>
          ) : null}
          {showValue ? (
            <${component}Value
              className="ms-auto text-muted-foreground text-sm leading-tight tabular-nums"
              data-slot="${slot}-value"
            />
          ) : null}
        </div>
      ) : null}`;

const PROGRESS = `import {
  ProgressIndicator,
  ProgressLabel,
  Progress as ProgressPrimitive,
  ProgressTrack,
  ProgressValue,
} from "@ui-sdk/react/progress";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

${trackVariants("progress")}
/**
 * How far a task is: \`value\` of \`max\`, in percent beside its label with \`showValue\`;
 * \`indeterminate\` while that is not known.
 */
function Progress({
  "aria-label": ariaLabel,
  className,
  indeterminate = false,
  label,
  max = 100,
  showValue: valueShown = false,
  size,
  value = 0,
}: VariantProps<typeof progressTrackVariants> & {
  "aria-label"?: string;
  className?: string;
  indeterminate?: boolean;
  label?: string;
  max?: number;
  showValue?: boolean;
  value?: number;
}) {
  const showValue = valueShown && !indeterminate;
  return (
    <ProgressPrimitive
      aria-label={label ? ariaLabel : (ariaLabel ?? "Progress")}
      className={cn("flex min-w-0 flex-col gap-2", className)}
      max={max}
      render={<div data-slot="root" />}
      value={indeterminate ? null : value}
    >
      ${head("Progress", "progress")}
      <ProgressTrack className={progressTrackVariants({ size })} data-slot="progress-track">
        <ProgressIndicator
          className="absolute inset-y-0 start-0 rounded-full bg-primary transition-[width] duration-200 data-indeterminate:w-2/5 data-indeterminate:animate-[progress-sweep_1.2s_ease-in-out_infinite_alternate] motion-reduce:transition-none motion-reduce:data-indeterminate:w-full motion-reduce:data-indeterminate:animate-none motion-reduce:data-indeterminate:opacity-50"
          data-slot="progress-indicator"
        />
      </ProgressTrack>
    </ProgressPrimitive>
  );
}

export { Progress, progressTrackVariants };
`;

const METER = `import {
  MeterIndicator,
  MeterLabel,
  Meter as MeterPrimitive,
  MeterTrack,
  MeterValue,
} from "@ui-sdk/react/meter";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

${trackVariants("meter")}
const meterIndicatorVariants = cva(
  "absolute inset-y-0 rounded-full transition-[width] duration-200 motion-reduce:transition-none",
  {
    defaultVariants: {
      variant: "default",
    },
    variants: {
      variant: {
        default: "bg-primary",
        destructive: "bg-destructive",
        success: "bg-success",
        warning: "bg-warning",
      },
    },
  }
);

/**
 * A quantity within a known range (storage used, a score): \`value\` between \`min\` and \`max\`, in
 * percent beside its label with \`showValue\`. For a task under way, a Progress.
 */
function Meter({
  "aria-label": ariaLabel,
  className,
  label,
  max = 100,
  min = 0,
  showValue = false,
  size,
  value = min,
  variant,
}: VariantProps<typeof meterTrackVariants> &
  VariantProps<typeof meterIndicatorVariants> & {
    "aria-label"?: string;
    className?: string;
    label?: string;
    max?: number;
    min?: number;
    showValue?: boolean;
    value?: number;
  }) {
  return (
    <MeterPrimitive
      aria-label={label ? ariaLabel : (ariaLabel ?? "Meter")}
      className={cn("flex min-w-0 flex-col gap-2", className)}
      max={max}
      min={min}
      render={<div data-slot="root" />}
      value={value}
    >
      ${head("Meter", "meter")}
      <MeterTrack className={meterTrackVariants({ size })} data-slot="meter-track">
        <MeterIndicator className={meterIndicatorVariants({ variant })} data-slot="meter-indicator" />
      </MeterTrack>
    </MeterPrimitive>
  );
}

export { Meter, meterIndicatorVariants, meterTrackVariants };
`;

/** The family's sources, by the component's name. */
export const CONTENT_STARTERS: Readonly<Record<string, string>> = {
  Accordion: ACCORDION,
  Collapsible: COLLAPSIBLE,
  Meter: METER,
  Progress: PROGRESS,
};
