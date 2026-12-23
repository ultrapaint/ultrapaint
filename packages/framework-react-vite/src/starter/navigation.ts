import { CHECK_ICON, CHEVRON_ICON } from "./kit.ts";

/** A button of the family: its shape, its words and the line around it while the keys are on it. */
const BUTTON =
  "inline-flex cursor-pointer items-center justify-center whitespace-nowrap font-medium text-sm leading-tight outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring data-disabled:cursor-not-allowed data-disabled:opacity-50";
/** One that is quiet until the pointer is on it. */
const QUIET = `${BUTTON} text-foreground hover:bg-accent hover:text-accent-foreground`;
/** A step to the page before or after. */
const PAGE_STEP = `${QUIET} h-9 gap-1 rounded-md px-3`;

const PAGINATION = `import {
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
  Pagination as PaginationPrimitive,
} from "@ui-sdk/react/pagination";
import { useState } from "react";

/**
 * The pages of a long list: \`page\` is the one it starts on, \`onPageChange\` says where it goes.
 * \`siblings\` is how many it shows on each side of its own. An empty \`previous\` or \`next\`
 * leaves its step the arrow alone.
 */
function Pagination({
  "aria-label": ariaLabel = "Pagination",
  className,
  disabled = false,
  next = "Next",
  onPageChange,
  page = 1,
  pageCount = 1,
  previous = "Previous",
  siblings = 1,
}: {
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  next?: string;
  onPageChange?: (page: number) => void;
  page?: number;
  pageCount?: number;
  previous?: string;
  siblings?: number;
}) {
  const [current, setCurrent] = useState(page);
  return (
    <PaginationPrimitive
      aria-label={ariaLabel}
      className={className}
      disabled={disabled}
      onPageChange={(to) => {
        setCurrent(to);
        onPageChange?.(to);
      }}
      page={current}
      pageCount={pageCount}
      render={<nav data-slot="root" />}
      siblings={siblings}
    >
      <PaginationList className="flex flex-wrap items-center gap-1" data-slot="pagination-list">
        {({ items }) => (
          <>
            <PaginationItem key="previous">
              <PaginationPrevious
                aria-label={previous || "Previous"}
                className="${PAGE_STEP}"
                render={<button data-slot="pagination-previous" type="button" />}
              >
                <span className="flex rotate-90">${CHEVRON_ICON}</span>
                {previous}
              </PaginationPrevious>
            </PaginationItem>
            {items.map((item) => (
              <PaginationItem key={item}>
                {typeof item === "number" ? (
                  <PaginationLink
                    className="${QUIET} h-9 min-w-9 rounded-md border border-transparent px-2 tabular-nums data-current:border-input"
                    page={item}
                    render={<button data-slot="pagination-link" type="button" />}
                  >
                    {item}
                  </PaginationLink>
                ) : (
                  <PaginationEllipsis
                    className="inline-flex w-9 items-center justify-center text-muted-foreground"
                    data-slot="pagination-ellipsis"
                  />
                )}
              </PaginationItem>
            ))}
            <PaginationItem key="next">
              <PaginationNext
                aria-label={next || "Next"}
                className="${PAGE_STEP}"
                render={<button data-slot="pagination-next" type="button" />}
              >
                {next}
                <span className="flex -rotate-90">${CHEVRON_ICON}</span>
              </PaginationNext>
            </PaginationItem>
          </>
        )}
      </PaginationList>
    </PaginationPrimitive>
  );
}

export { Pagination };
`;

const STEPPER = `import {
  StepperDescription,
  StepperIndicator,
  StepperItem,
  StepperList,
  StepperNext,
  StepperPanel,
  StepperPrevious,
  Stepper as StepperPrimitive,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from "@ui-sdk/react/stepper";
import { cva, type VariantProps } from "class-variance-authority";
import { type ReactNode, useState } from "react";
import { cn } from "@/lib/cn";
import { type Item, itemsOf } from "@/lib/items";

const stepperVariants = cva("flex", {
  defaultVariants: {
    orientation: "horizontal",
  },
  variants: {
    orientation: {
      horizontal: "flex-col gap-6",
      vertical: "flex-row gap-10",
    },
  },
});

/**
 * The steps of a task, those before \`value\` done: the children are the current step's panel,
 * which \`onValueChange\` says. An empty \`previous\` or \`next\` leaves its button out. With
 * \`linear\`, only the step after the current one can be gone on to.
 */
function Stepper({
  "aria-label": ariaLabel = "Steps",
  children,
  className,
  items = [],
  linear = false,
  next = "Continue",
  onValueChange,
  orientation = "horizontal",
  previous = "Back",
  value,
}: {
  "aria-label"?: string;
  children?: ReactNode;
  className?: string;
  items?: readonly Item[] | string;
  linear?: boolean;
  next?: string;
  onValueChange?: (value: string) => void;
  previous?: string;
  /** The step it starts on; the first when not given. */
  value?: string;
} & VariantProps<typeof stepperVariants>) {
  const steps = itemsOf(items);
  const [asked, setAsked] = useState(value);
  const current = steps.some((step) => step.label === asked) ? asked : steps[0]?.label;
  return (
    <StepperPrimitive
      aria-label={ariaLabel}
      className={cn(stepperVariants({ className, orientation }))}
      linear={linear}
      onValueChange={(to) => {
        if (to !== null) {
          setAsked(to);
          onValueChange?.(to);
        }
      }}
      orientation={orientation ?? "horizontal"}
      render={<div data-slot="root" />}
      value={current}
    >
      <StepperList
        className="flex gap-3 data-[orientation=vertical]:flex-col data-[orientation=vertical]:gap-2"
        data-slot="stepper-list"
      >
        {steps.map((step, at) => (
          <StepperItem
            className="flex flex-auto items-center gap-[inherit] last:flex-initial data-[orientation=vertical]:flex-none data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-start"
            key={step.label}
            value={step.label}
          >
            <StepperTrigger
              className="group inline-flex cursor-pointer items-center gap-2.5 rounded-sm text-start font-medium text-muted-foreground text-sm leading-tight outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-complete:text-foreground data-current:text-foreground"
              render={<button data-slot="stepper-trigger" type="button" />}
            >
              <StepperIndicator
                className="inline-flex size-7 flex-none items-center justify-center rounded-full border text-[0.8125rem] tabular-nums transition-colors data-complete:border-primary data-current:border-primary data-complete:bg-primary data-complete:text-primary-foreground"
                data-slot="stepper-indicator"
              >
                <span className="group-data-complete:hidden">{at + 1}</span>
                <span className="hidden group-data-complete:block">${CHECK_ICON}</span>
              </StepperIndicator>
              <span>
                <StepperTitle render={<span className="block" data-slot="stepper-title" />}>{step.label}</StepperTitle>
                {step.description ? (
                  <StepperDescription
                    render={
                      <span
                        className="block font-normal text-[0.8125rem] text-muted-foreground"
                        data-slot="stepper-description"
                      />
                    }
                  >
                    {step.description}
                  </StepperDescription>
                ) : null}
              </span>
            </StepperTrigger>
            {at < steps.length - 1 ? (
              <StepperSeparator
                className="h-px min-w-1 flex-1 bg-border data-[orientation=vertical]:ms-3.5 data-[orientation=vertical]:h-5 data-[orientation=vertical]:w-px data-[orientation=vertical]:min-w-0 data-[orientation=vertical]:flex-none data-complete:bg-primary"
                data-slot="stepper-separator"
              />
            ) : null}
          </StepperItem>
        ))}
      </StepperList>
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        {current === undefined ? children : (
          <StepperPanel
            className="flex min-w-0 flex-col gap-3"
            render={<div data-slot="stepper-panel" />}
            value={current}
          >
            {children}
          </StepperPanel>
        )}
        {previous || next ? (
          <div className="flex justify-between gap-2">
            {previous ? (
              <StepperPrevious
                className="${QUIET} h-9 rounded-md border border-input px-4"
                render={<button data-slot="stepper-previous" type="button" />}
              >
                {previous}
              </StepperPrevious>
            ) : null}
            {next ? (
              <StepperNext
                className="${BUTTON} ms-auto h-9 rounded-md border border-transparent bg-primary px-4 text-primary-foreground hover:bg-primary-hover"
                render={<button data-slot="stepper-next" type="button" />}
              >
                {next}
              </StepperNext>
            ) : null}
          </div>
        ) : null}
      </div>
    </StepperPrimitive>
  );
}

export { Stepper };
`;

const TOOLBAR = `import {
  ToolbarButton,
  ToolbarLink,
  Toolbar as ToolbarPrimitive,
  ToolbarSeparator,
} from "@ui-sdk/react/toolbar";
import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { everyItemOf, type Item, isSeparator } from "@/lib/items";

const toolbarVariants = cva("flex w-fit max-w-full flex-wrap gap-0.5 rounded-md border bg-background p-1", {
  defaultVariants: {
    orientation: "horizontal",
  },
  variants: {
    orientation: {
      horizontal: "flex-row items-center",
      vertical: "flex-col items-stretch",
    },
  },
});

/**
 * A bar of tools, one stop of the Tab key: an item is a button that \`onSelect\` says was
 * pressed, one with an \`href\` a link, \`-\` a separator. The children come after them; a
 * ToggleGroup there joins its arrow keys.
 */
function Toolbar({
  "aria-label": ariaLabel = "Toolbar",
  children,
  className,
  disabled = false,
  items = [],
  onSelect,
  orientation = "horizontal",
}: {
  "aria-label"?: string;
  children?: ReactNode;
  className?: string;
  disabled?: boolean;
  items?: readonly Item[] | string;
  onSelect?: (item: string) => void;
} & VariantProps<typeof toolbarVariants>) {
  const button = "${QUIET} h-8 gap-2 rounded-sm px-2.5";
  return (
    <ToolbarPrimitive
      aria-label={ariaLabel}
      className={cn(toolbarVariants({ className, orientation }))}
      disabled={disabled}
      orientation={orientation ?? "horizontal"}
      render={<div data-slot="root" />}
    >
      {everyItemOf(items).map((item, at) => {
        if (isSeparator(item)) {
          return (
            <ToolbarSeparator
              className="m-1 w-px flex-none self-stretch bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-auto"
              // biome-ignore lint/suspicious/noArrayIndexKey: separators have no other name.
              key={at}
              render={<div data-slot="toolbar-separator" />}
            />
          );
        }
        return item.href ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: two items may have the same label.
          <ToolbarLink className={button} href={item.href} key={at} render={<a data-slot="toolbar-button" />}>
            {item.label}
          </ToolbarLink>
        ) : (
          <ToolbarButton
            className={button}
            focusableWhenDisabled={false}
            // biome-ignore lint/suspicious/noArrayIndexKey: two items may have the same label.
            key={at}
            onClick={() => {
              onSelect?.(item.label);
            }}
            render={<button data-slot="toolbar-button" type="button" />}
          >
            {item.label}
          </ToolbarButton>
        );
      })}
      {children}
    </ToolbarPrimitive>
  );
}

export { Toolbar };
`;

const TABS = `import { TabsIndicator, TabsList, TabsPanel, Tabs as TabsPrimitive, TabsTab } from "@ui-sdk/react/tabs";
import { type ReactNode, useState } from "react";
import { cn } from "@/lib/cn";
import { type Item, itemsOf } from "@/lib/items";

/** Tabs, one panel at a time: the children are the selected tab's panel, which \`onValueChange\` says. */
function Tabs({
  children,
  className,
  items = [],
  onValueChange,
  value,
}: {
  children?: ReactNode;
  className?: string;
  items?: readonly Item[] | string;
  onValueChange?: (value: string) => void;
  /** The tab it starts on; the first when not given. */
  value?: string;
}) {
  const labels = itemsOf(items).map((item) => item.label);
  const [selected, setSelected] = useState(value ?? labels[0]);
  return (
    <TabsPrimitive
      activation="manual"
      className={cn("flex flex-col gap-4", className)}
      onValueChange={(next) => {
        if (next !== null) {
          setSelected(next);
          onValueChange?.(next);
        }
      }}
      render={<div data-slot="root" />}
      value={selected}
    >
      <TabsList className="relative flex gap-1 border-b" data-slot="tabs-list">
        {labels.map((label) => (
          <TabsTab
            className="cursor-pointer px-3 py-2 font-medium text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:text-foreground data-selected:text-foreground"
            key={label}
            render={<button data-slot="tab" type="button" />}
            value={label}
          >
            {label}
          </TabsTab>
        ))}
        <TabsIndicator
          className="absolute bottom-[-1px] left-(--active-tab-left) h-0.5 w-(--active-tab-width) bg-primary transition-[left,width]"
          data-slot="tabs-indicator"
        />
      </TabsList>
      <TabsPanel className="flex flex-col gap-3" render={<div data-slot="tab-panel" />} value={selected}>
        {children}
      </TabsPanel>
    </TabsPrimitive>
  );
}

export { Tabs };
`;

/** The family's sources, by component. */
export const NAVIGATION_STARTERS: Readonly<Record<string, string>> = {
  Pagination: PAGINATION,
  Stepper: STEPPER,
  Tabs: TABS,
  Toolbar: TOOLBAR,
};
