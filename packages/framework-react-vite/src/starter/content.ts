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

const TIMELINE = `import {
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  Timeline as TimelinePrimitive,
  TimelineTime,
  TimelineTitle,
} from "@ui-sdk/react/timeline";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { everyItemOf, type Item } from "@/lib/items";

const timelineVariants = cva("flex min-w-0", {
  defaultVariants: {
    orientation: "vertical",
  },
  variants: {
    orientation: {
      horizontal: "flex-row",
      vertical: "flex-col",
    },
  },
});

/** Where an event is from the one the list is at: none where it is at none. */
const statusOf = (at: number, current: number) => {
  if (current < 0) {
    return undefined;
  }
  if (at === current) {
    return "current";
  }
  return at < current ? "complete" : "upcoming";
};

/**
 * Events in order: an activity feed, an order's history. An item is its title, or
 * \`{ label, time, description }\`. With \`value\`, the title of the event it is at (the first
 * of that title), those before it are done.
 */
function Timeline({
  "aria-label": ariaLabel = "Timeline",
  className,
  items = [],
  orientation,
  value,
}: {
  "aria-label"?: string;
  className?: string;
  items?: readonly Item[] | string;
  value?: string;
} & VariantProps<typeof timelineVariants>) {
  const events = everyItemOf(items);
  const current = events.findIndex((event) => event.label === value);
  return (
    <TimelinePrimitive
      aria-label={ariaLabel}
      className={cn(timelineVariants({ className, orientation }))}
      orientation={orientation ?? "vertical"}
      render={<ol data-slot="root" />}
    >
      {events.map((event, at) => (
        <TimelineItem
          className="group flex min-w-0 gap-3 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring data-[orientation=horizontal]:flex-1 data-[orientation=horizontal]:flex-col"
          data-slot="timeline-item"
          key={at}
          render={<li />}
          status={statusOf(at, current)}
        >
          <div className="flex flex-none flex-col items-center gap-1 pt-[0.1875rem] group-data-[orientation=horizontal]:flex-row group-data-[orientation=horizontal]:pt-0">
            <TimelineMarker
              className="size-3 flex-none rounded-full border border-muted-foreground data-complete:border-primary data-current:border-4 data-current:border-primary data-complete:bg-primary"
              data-slot="timeline-marker"
            />
            {at < events.length - 1 ? (
              <TimelineConnector
                className="w-px flex-1 bg-border data-[orientation=horizontal]:me-1 data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-auto data-complete:bg-primary"
                data-slot="timeline-connector"
              />
            ) : null}
          </div>
          <div
            className="flex min-w-0 flex-1 flex-col gap-0.5 pb-6 text-sm leading-tight group-last:pb-0 group-data-[orientation=horizontal]:pe-6 group-data-[orientation=horizontal]:pb-0"
            data-slot="timeline-content"
          >
            <TimelineTitle className="font-medium text-foreground" data-slot="timeline-title">
              {event.label}
            </TimelineTitle>
            {event.time ? (
              <TimelineTime
                className="text-[0.8125rem] text-muted-foreground"
                render={<div data-slot="timeline-time" />}
              >
                {event.time}
              </TimelineTime>
            ) : null}
            {event.description ? (
              <TimelineDescription
                className="text-muted-foreground leading-normal"
                data-slot="timeline-description"
              >
                {event.description}
              </TimelineDescription>
            ) : null}
          </div>
        </TimelineItem>
      ))}
    </TimelinePrimitive>
  );
}

export { Timeline, timelineVariants };
`;

const TREE = `import {
  TreeGroup,
  TreeItem,
  TreeItemIndicator,
  TreeItemLabel,
  Tree as TreePrimitive,
} from "@ui-sdk/react/tree";
import { cn } from "@/lib/cn";
import { type Item, itemsOf } from "@/lib/items";

/** An item of the tree; a branch has the items under it, none yet or some. */
interface TreeNode {
  children?: TreeNode[];
  label: string;
  /** Its whole path. */
  value: string;
}

/** The names a path goes through. */
const namesOf = (path: string) => path.split("/").map((name) => name.trim());
/** A path without the slashes and spaces around its names. */
const pathOf = (path: string) => namesOf(path).filter(Boolean).join("/");

/**
 * The items by their paths, in the order they are first named: a path makes the branches it goes
 * through, and one that ends in \`/\` is a branch with nothing in it.
 */
function treeOf(paths: readonly string[]): TreeNode[] {
  const top: TreeNode[] = [];
  const known = new Map<string, TreeNode>();
  for (const path of paths) {
    const names = namesOf(path);
    let into = top;
    let value = "";
    for (const [at, label] of names.entries()) {
      if (label === "") {
        continue;
      }
      value = value ? \`\${value}/\${label}\` : label;
      const node = known.get(value) ?? { label, value };
      if (!known.has(value)) {
        known.set(value, node);
        into.push(node);
      }
      if (at < names.length - 1) {
        node.children ??= [];
        into = node.children;
      }
    }
  }
  return top;
}

function Rows({ nodes }: { nodes: readonly TreeNode[] }) {
  return nodes.map((node) => (
    <TreeItem
      branch={node.children !== undefined}
      className="outline-none"
      key={node.value}
      render={<li />}
      value={node.value}
    >
      <TreeItemLabel
        className="flex cursor-pointer items-center gap-1.5 rounded-sm px-2 py-1 text-foreground text-sm not-data-disabled:not-data-selected:hover:bg-muted data-disabled:cursor-not-allowed not-data-disabled:data-selected:bg-accent not-data-disabled:data-selected:font-medium not-data-disabled:data-selected:text-accent-foreground data-disabled:opacity-50 [:focus-visible>&]:ring-2 [:focus-visible>&]:ring-ring"
        render={<div data-slot="tree-label" />}
      >
        {node.children ? (
          <TreeItemIndicator
            className="flex w-4 flex-none -rotate-90 text-muted-foreground transition-[rotate] data-expanded:rotate-0 motion-reduce:transition-none"
            data-slot="tree-indicator"
          >
            ${CHEVRON_ICON}
          </TreeItemIndicator>
        ) : (
          <span
            aria-hidden="true"
            className="invisible w-4 flex-none"
            data-slot="tree-indicator"
          />
        )}
        <span className="truncate">{node.label}</span>
      </TreeItemLabel>
      {node.children ? (
        <TreeGroup className="pl-4" render={<ul data-slot="tree-group" />}>
          <Rows nodes={node.children} />
        </TreeGroup>
      ) : null}
    </TreeItem>
  ));
}

/**
 * Files, folders or pages inside each other. An item is its path (\`src/lib/format.ts\`), which
 * makes the branches it goes through; one that ends in \`/\` is an empty branch. \`value\` is the
 * path that starts selected, and \`expanded\` the branches that start open.
 */
function Tree({
  "aria-label": ariaLabel = "Tree",
  className,
  disabled = false,
  expanded = [],
  items = [],
  onValueChange,
  value = "",
}: {
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  expanded?: readonly Item[] | string;
  items?: readonly Item[] | string;
  onValueChange?: (value: string) => void;
  value?: string;
}) {
  const nodes = treeOf(itemsOf(items).map((item) => item.label));
  return (
    <TreePrimitive
      aria-label={ariaLabel}
      className={cn("min-w-0", className)}
      defaultExpanded={itemsOf(expanded).map((item) => pathOf(item.label))}
      defaultValue={pathOf(value) || null}
      disabled={disabled}
      items={nodes}
      onValueChange={(to) => {
        if (to !== null) {
          onValueChange?.(to);
        }
      }}
      render={<ul data-slot="root" />}
    >
      <Rows nodes={nodes} />
    </TreePrimitive>
  );
}

export { Tree };
`;

const WATERFALL = `import {
  WaterfallAxis,
  WaterfallBar,
  WaterfallCell,
  WaterfallColumnHeader,
  WaterfallHeaderRow,
  WaterfallIndicator,
  WaterfallMark,
  Waterfall as WaterfallPrimitive,
  WaterfallRow,
  WaterfallRowHeader,
  WaterfallTick,
} from "@ui-sdk/react/waterfall";
import { cn } from "@/lib/cn";
import { everyItemOf, type Item, itemsOf } from "@/lib/items";

/** A span of time, inside another or not, with those inside it. */
interface TimeSpan {
  children?: TimeSpan[];
  detail: string;
  duration: number;
  /** What is left of its name inside the span it is in. */
  label: string;
  start: number;
  /** Its whole name, with a number after it where another before it has the same. */
  value: string;
}

/** What parts a span's name from that of the one it is in: spaced, for a request has slashes of its own. */
const INSIDE = " / ";
const wholeName = (name: string) =>
  name
    .trim()
    .split(/\\s+\\/\\s+/)
    .filter(Boolean)
    .join(INSIDE);

/** The spans of a list, each in the nearest one its name goes through. */
function spansOf(items: readonly Item[] | string): TimeSpan[] {
  const listed = everyItemOf(items).flatMap((item) => {
    const name = wholeName(item.label);
    return name ? [{ ...item, name }] : [];
  });
  const names = new Set(listed.map((item) => item.name));
  const known = new Map<string, TimeSpan>();
  const placed = listed.map(({ description = "", duration = 0, name, start = 0 }) => {
    const parts = name.split(INSIDE);
    let cut = parts.length - 1;
    while (cut > 0 && !names.has(parts.slice(0, cut).join(INSIDE))) {
      cut -= 1;
    }
    let value = name;
    // Never the name another span is listed by.
    for (let count = 2; known.has(value) || (value !== name && names.has(value)); count += 1) {
      value = \`\${name} (\${count})\`;
    }
    const label = parts.slice(cut).join(INSIDE);
    const span: TimeSpan = { detail: description, duration: Math.max(0, duration), label, start, value };
    known.set(value, span);
    return { into: parts.slice(0, cut).join(INSIDE), span };
  });
  const top: TimeSpan[] = [];
  for (const { into, span } of placed) {
    const around = known.get(into);
    if (around) {
      around.children ??= [];
      around.children.push(span);
    } else {
      top.push(span);
    }
  }
  return top;
}
/** Every span, each before those inside it. */
const allOf = (spans: readonly TimeSpan[]): TimeSpan[] =>
  spans.flatMap((span) => [span, ...allOf(span.children ?? [])]);

const HEADER = "flex h-7 min-w-0 items-center whitespace-nowrap px-2 text-muted-foreground";
const CELL = "min-w-0 whitespace-nowrap rounded-sm px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring";
const ROW = "col-span-full grid grid-cols-subgrid";

/**
 * Spans of time on one axis, a row each: a trace, a page's requests. An item is
 * \`{ label, start, duration }\` in milliseconds, with what a column beside its name says as
 * \`description\`; one named under another (\`Checkout / Charge\`) is inside it. \`value\` is the one
 * that starts selected and \`expanded\` those that start open, by whole name; \`marks\` are moments
 * across the rows (\`{ label, start }\`).
 */
function Waterfall({
  "aria-label": ariaLabel = "Waterfall",
  className,
  expanded = [],
  items = [],
  label = "Name",
  locale,
  marks = [],
  onValueChange,
  value = "",
}: {
  "aria-label"?: string;
  className?: string;
  expanded?: readonly Item[] | string;
  items?: readonly Item[] | string;
  /** The heading of the column of names. */
  label?: string;
  /** The language its times are written in, that of the page when not given. */
  locale?: string;
  marks?: readonly Item[] | string;
  onValueChange?: (value: string) => void;
  value?: string;
}) {
  const top = spansOf(items);
  const spans = allOf(top);
  const moments = everyItemOf(marks).map((mark) => ({ label: mark.label, start: mark.start ?? 0 }));
  const times = [
    ...spans.flatMap(({ duration, start }) => [start, start + duration]),
    ...moments.map(({ start }) => start),
  ];
  const nested = spans.length > top.length;
  const detailed = spans.some((span) => span.detail);
  return (
    <WaterfallPrimitive
      aria-label={ariaLabel}
      className={cn(
        "relative grid min-w-0 grid-cols-[fit-content(45%)_fit-content(25%)_minmax(0,1fr)] text-[0.8125rem] text-foreground leading-5",
        className
      )}
      defaultExpanded={itemsOf(expanded).map((item) => wholeName(item.label))}
      defaultValue={wholeName(value) || null}
      items={top}
      locale={locale}
      onValueChange={(to) => {
        if (to !== null) {
          onValueChange?.(to);
        }
      }}
      range={times.length > 0 ? [Math.min(...times), Math.max(...times)] : undefined}
      render={<div data-slot="root" />}
    >
      <WaterfallHeaderRow className={ROW} data-slot="waterfall-header-row">
        <WaterfallColumnHeader className={HEADER} data-slot="waterfall-column-header">
          {label}
        </WaterfallColumnHeader>
        {detailed ? (
          <WaterfallColumnHeader aria-label="Detail" className={HEADER} data-slot="waterfall-column-header" />
        ) : null}
        <WaterfallColumnHeader
          aria-label={["Time", ...moments.map((mark) => mark.label)].join(", ")}
          className={cn("col-start-3 min-w-0 text-muted-foreground", moments.length > 0 && "pb-5")}
          data-slot="waterfall-column-header"
        >
          <WaterfallAxis className="@container relative mx-5 h-7 tabular-nums" maxTicks={4}>
            {({ ticks }) =>
              ticks.map(({ time }) => (
                <WaterfallTick
                  className="absolute inset-y-0 start-(--waterfall-tick) flex w-0 items-center justify-center whitespace-nowrap @max-[15rem]:even:hidden"
                  data-slot="waterfall-tick"
                  key={time}
                  time={time}
                />
              ))
            }
          </WaterfallAxis>
          <div className="pointer-events-none absolute inset-x-0 top-7 bottom-0 col-start-3 col-end-4 row-start-1 mx-5">
            {moments.map((mark, at) => (
              <WaterfallMark
                className="absolute inset-y-0 start-(--waterfall-mark) flex w-0 flex-col whitespace-nowrap text-foreground after:flex-1 after:border-current after:border-s after:border-dashed after:opacity-50"
                data-slot="waterfall-mark"
                key={at}
                time={mark.start}
              >
                <span className="w-max translate-x-[calc(var(--waterfall-mark)*-1)] rtl:translate-x-(--waterfall-mark)">
                  {mark.label}
                </span>
              </WaterfallMark>
            ))}
          </div>
        </WaterfallColumnHeader>
      </WaterfallHeaderRow>
      {spans.map((span) => (
        <WaterfallRow
          className={cn(
            ROW,
            "group h-8 cursor-pointer items-center rounded-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring data-selected:bg-accent"
          )}
          data-slot="waterfall-row"
          key={span.value}
          value={span.value}
        >
          <WaterfallRowHeader
            className={cn(
              CELL,
              "flex items-center gap-1 group-data-selected:font-medium group-data-selected:text-accent-foreground"
            )}
            data-slot="waterfall-row-header"
          >
            {nested && span.children ? (
              <WaterfallIndicator
                className="ms-[calc((var(--waterfall-level)-1)*1rem)] flex w-4 flex-none -rotate-90 text-muted-foreground transition-[rotate] data-expanded:rotate-0 motion-reduce:transition-none"
                data-slot="waterfall-indicator"
              >
                ${CHEVRON_ICON}
              </WaterfallIndicator>
            ) : null}
            {nested && !span.children ? (
              <span
                aria-hidden="true"
                className="invisible ms-[calc((var(--waterfall-level)-1)*1rem)] w-4 flex-none"
                data-slot="waterfall-indicator"
              />
            ) : null}
            <span className="truncate">{span.label}</span>
          </WaterfallRowHeader>
          {detailed ? (
            <WaterfallCell
              className={cn(CELL, "truncate text-muted-foreground tabular-nums")}
              data-slot="waterfall-cell"
            >
              {span.detail}
            </WaterfallCell>
          ) : null}
          <WaterfallBar
            className="col-start-3 flex h-full min-w-0 items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            render={<div data-slot="waterfall-track" />}
          >
            <div className="mx-5 min-w-0 flex-1">
              <div
                className="ms-(--waterfall-start) h-2 w-[max(2px,var(--waterfall-size))] rounded-[2px] bg-muted-foreground group-data-selected:bg-primary"
                data-slot="waterfall-bar"
              />
            </div>
          </WaterfallBar>
        </WaterfallRow>
      ))}
    </WaterfallPrimitive>
  );
}

export { Waterfall };
`;

/** The family's sources, by the component's name. */
export const CONTENT_STARTERS: Readonly<Record<string, string>> = {
  Accordion: ACCORDION,
  Collapsible: COLLAPSIBLE,
  Meter: METER,
  Progress: PROGRESS,
  Timeline: TIMELINE,
  Tree: TREE,
  Waterfall: WATERFALL,
};
