/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import {
  Pagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
} from "@ui-sdk/react/pagination";
import {
  Stepper,
  StepperDescription,
  StepperIndicator,
  StepperItem,
  StepperList,
  StepperNext,
  StepperPrevious,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from "@ui-sdk/react/stepper";
import { Tabs, TabsIndicator, TabsList, TabsTab } from "@ui-sdk/react/tabs";
import {
  Toolbar,
  ToolbarButton,
  ToolbarLink,
  ToolbarSeparator,
} from "@ui-sdk/react/toolbar";
import type { ComponentProps, ReactNode } from "react";
import { useComponentFrame } from "../../frame.ts";
import {
  bool,
  Check,
  Chevron,
  isSeparator,
  itemBody,
  items,
  linkTo,
  marksOf,
  named,
  num,
  optionsOf,
  orientationOf,
  rootOf,
  type SystemComponentProps,
  type SystemComponentViews,
  startKey,
  startsAt,
  str,
} from "../views-kit.tsx";

/** The marks ui-sdk gives the page it is on, the current step and the steps done. */
interface Marks {
  readonly "data-complete"?: string;
  readonly "data-current"?: string;
}
/** A part so marked, in the states a look draws a selected one and a checked one in. */
const Marked = ({
  slot,
  tag: Tag = "span",
  ...part
}: ComponentProps<"button"> &
  Marks & {
    readonly slot: string;
    readonly tag?: "button" | "div" | "span";
  }) => {
  const Element = Tag as "button";
  return (
    <Element
      {...part}
      data-active={part["data-current"]}
      data-checked={part["data-complete"]}
      data-slot={slot}
    />
  );
};

function SystemPagination(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const pageCount = Math.max(1, Math.floor(num(props.pageCount, 1)));
  const page = Math.min(pageCount, Math.max(1, Math.floor(num(props.page, 1))));
  const previous = str(props.previous, "Previous");
  const next = str(props.next, "Next");
  return (
    <Pagination
      {...(interactive ? { defaultPage: page } : { page })}
      aria-label="Pagination"
      disabled={bool(props.disabled)}
      key={startKey(interactive, String(page))}
      pageCount={pageCount}
      render={<nav {...rootOf(props, "pagination")} />}
      siblings={Math.max(0, Math.floor(num(props.siblings, 1)))}
    >
      <PaginationList>
        {({ items: shown }) => (
          <>
            <PaginationItem key="previous">
              <PaginationPrevious aria-label={previous || "Previous"}>
                <Chevron />
                {previous}
              </PaginationPrevious>
            </PaginationItem>
            {shown.map((item) => (
              <PaginationItem key={item}>
                {typeof item === "number" ? (
                  <PaginationLink
                    page={item}
                    render={<Marked slot="pagination-link" tag="button" />}
                  >
                    {item}
                  </PaginationLink>
                ) : (
                  <PaginationEllipsis>…</PaginationEllipsis>
                )}
              </PaginationItem>
            ))}
            <PaginationItem key="next">
              <PaginationNext aria-label={next || "Next"}>
                {next}
                <Chevron />
              </PaginationNext>
            </PaginationItem>
          </>
        )}
      </PaginationList>
    </Pagination>
  );
}

/** A step's number, and the mark of one that is done in its place. */
const StepNumber = ({
  children,
  ...part
}: Marks & { readonly children?: ReactNode }) => (
  <Marked {...part} slot="stepper-indicator">
    {part["data-complete"] === undefined ? children : <Check />}
  </Marked>
);

function SystemStepper(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const steps = optionsOf(props.items);
  const asked = str(props.value);
  const designed = steps.some((step) => step.label === asked)
    ? asked
    : (steps[0]?.label ?? "");
  const previous = str(props.previous, "Back");
  const next = str(props.next, "Continue");
  return (
    <Stepper
      {...startsAt(interactive, designed)}
      aria-label="Steps"
      key={startKey(interactive, designed)}
      linear={bool(props.linear)}
      orientation={orientationOf(props)}
      render={<div {...rootOf(props, "stepper")} />}
    >
      <StepperList>
        {steps.map((step, at) => (
          <StepperItem key={step.label} value={step.label}>
            <StepperTrigger
              render={<Marked slot="stepper-trigger" tag="button" />}
            >
              <StepperIndicator render={<StepNumber />}>
                {at + 1}
              </StepperIndicator>
              <span>
                <StepperTitle render={<Marked slot="stepper-title" />}>
                  {step.label}
                </StepperTitle>
                {step.description ? (
                  <StepperDescription
                    render={<Marked slot="stepper-description" />}
                  >
                    {step.description}
                  </StepperDescription>
                ) : null}
              </span>
            </StepperTrigger>
            {at < steps.length - 1 && (
              <StepperSeparator
                render={<Marked slot="stepper-separator" tag="div" />}
              />
            )}
          </StepperItem>
        ))}
      </StepperList>
      <div data-system="stepper-body">
        {/* The children are the designed step's panel: what another step shows is not drawn. */}
        <div data-slot="stepper-panel">{props.children}</div>
        {previous || next ? (
          <div data-system="stepper-actions">
            {previous ? <StepperPrevious>{previous}</StepperPrevious> : null}
            {next ? <StepperNext>{next}</StepperNext> : null}
          </div>
        ) : null}
      </div>
    </Stepper>
  );
}

function SystemTabs(props: SystemComponentProps) {
  const labels = items(props.items).map((item) => item.label);
  const designed = str(props.value) || labels[0] || "";
  const { interactive } = useComponentFrame();
  return (
    <Tabs
      {...marksOf(props)}
      activation="manual"
      data-system="tabs"
      // Designed, the design's tab is selected; running, it is where the user starts.
      key={interactive ? `run:${designed}` : "designed"}
      render={named("root")}
      {...(interactive ? { defaultValue: designed } : { value: designed })}
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      <TabsList data-slot="tabs-list">
        {labels.map((label) => (
          <TabsTab key={label} render={named("tab", "button")} value={label}>
            {label}
          </TabsTab>
        ))}
        <TabsIndicator data-slot="tabs-indicator" />
      </TabsList>
      {/* The children are the designed tab's panel: what another tab shows is not drawn. */}
      <div data-slot="tab-panel">{props.children}</div>
    </Tabs>
  );
}

function SystemToolbar(props: SystemComponentProps) {
  return (
    <Toolbar
      aria-label="Toolbar"
      disabled={bool(props.disabled)}
      orientation={orientationOf(props)}
      render={<div {...rootOf(props, "toolbar")} />}
    >
      {items(props.items).map((item, at) => {
        // A tool a template draws as a picture alone still says its name.
        const name = props.drawItem ? item.label : undefined;
        if (isSeparator(item)) {
          // biome-ignore lint/suspicious/noArrayIndexKey: two items may have the same label
          return <ToolbarSeparator key={at} />;
        }
        return item.href ? (
          <ToolbarLink
            aria-label={name}
            // biome-ignore lint/suspicious/noArrayIndexKey: two items may have the same label
            key={at}
            render={
              <a
                {...linkTo(item.href)}
                data-slot="toolbar-button"
                // The bar is one stop of the Tab key, and says which of its tools that is.
                tabIndex={undefined}
              />
            }
          >
            {itemBody(props, item)}
          </ToolbarLink>
        ) : (
          <ToolbarButton
            aria-label={name}
            focusableWhenDisabled={false}
            // biome-ignore lint/suspicious/noArrayIndexKey: two items may have the same label
            key={at}
          >
            {itemBody(props, item)}
          </ToolbarButton>
        );
      })}
      {props.children}
    </Toolbar>
  );
}

/** The family's views, by the name an instance gives. */
export const NAVIGATION_VIEWS: SystemComponentViews = {
  Pagination: SystemPagination,
  Stepper: SystemStepper,
  Tabs: SystemTabs,
  Toolbar: SystemToolbar,
};
