/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@ui-sdk/react/accordion";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/react/collapsible";
import {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
} from "@ui-sdk/react/meter";
import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@ui-sdk/react/progress";
import type { ReactNode } from "react";
import { useComponentFrame } from "../../frame.ts";
import {
  bool,
  Chevron,
  labelsOf,
  named,
  num,
  optionsOf,
  rootOf,
  type SystemComponentProps,
  type SystemComponentViews,
  startKey,
  startsAt,
  str,
} from "../views-kit.tsx";

/** The mark of what is open, on a part of the view's own as ui-sdk has it on its own: a look finds the state by it. */
const openMark = (open: boolean) => ({ "data-open": open ? "" : undefined });

/** Whether the view is markup at rest (ADR 0010): what is closed is kept in it, hidden, as nothing opens it there. */
const useAtRest = () => useComponentFrame().container === null;

function SystemAccordion(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const atRest = useAtRest();
  const multiple = bool(props.multiple);
  const sections = optionsOf(props.items);
  const asked = labelsOf(props.value).filter((label) =>
    sections.some((section) => section.label === label)
  );
  const open = multiple ? asked : asked.slice(0, 1);
  // The children are the open section's; none open, they wait in the first.
  const holder = open[0] ?? sections[0]?.label;
  return (
    <Accordion
      {...startsAt(interactive, open)}
      disabled={bool(props.disabled)}
      keepMounted={atRest}
      key={startKey(interactive, open.join("\n"))}
      multiple={multiple}
      render={<div {...rootOf(props, "accordion")} />}
    >
      {sections.map((section) => (
        <AccordionItem key={section.label} value={section.label}>
          <AccordionHeader>
            <AccordionTrigger>
              {(state) => (
                <>
                  {section.label}
                  <span
                    data-slot="accordion-indicator"
                    {...openMark(state.open)}
                  >
                    <Chevron />
                  </span>
                </>
              )}
            </AccordionTrigger>
          </AccordionHeader>
          <AccordionPanel render={named("accordion-body")}>
            {(state) => (
              <div data-slot="accordion-panel" {...openMark(state.open)}>
                {section.description ? (
                  <p
                    data-slot="accordion-description"
                    {...openMark(state.open)}
                  >
                    {section.description}
                  </p>
                ) : null}
                {section.label === holder && props.children}
              </div>
            )}
          </AccordionPanel>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

function SystemCollapsible(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const atRest = useAtRest();
  const open = bool(props.open);
  return (
    <Collapsible
      {...(interactive ? { defaultOpen: open } : { open })}
      disabled={bool(props.disabled)}
      key={startKey(interactive, String(open))}
      render={<div {...rootOf(props, "collapsible")} />}
    >
      <CollapsibleTrigger>
        {(state) => (
          <>
            {str(props.label)}
            <span data-slot="collapsible-indicator" {...openMark(state.open)}>
              <Chevron />
            </span>
          </>
        )}
      </CollapsibleTrigger>
      <CollapsiblePanel keepMounted={atRest} render={named("collapsible-body")}>
        {(state) => (
          <div data-slot="collapsible-panel" {...openMark(state.open)}>
            {props.children}
          </div>
        )}
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** The line over a bar: its label and its value; none without either. */
const headOf = (label: ReactNode, value: ReactNode) =>
  label || value ? (
    <div data-system="field-head">
      {label}
      {value}
    </div>
  ) : null;

function SystemProgress(props: SystemComponentProps) {
  const label = str(props.label);
  const indeterminate = bool(props.indeterminate);
  const showValue = bool(props.showValue) && !indeterminate;
  return (
    <Progress
      aria-label={label ? undefined : "Progress"}
      max={num(props.max, 100)}
      render={<div {...rootOf(props, "progress")} />}
      value={indeterminate ? null : num(props.value, 0)}
    >
      {headOf(
        label && <ProgressLabel>{label}</ProgressLabel>,
        showValue ? <ProgressValue /> : null
      )}
      <ProgressTrack>
        <ProgressIndicator />
      </ProgressTrack>
    </Progress>
  );
}

function SystemMeter(props: SystemComponentProps) {
  const label = str(props.label);
  const showValue = bool(props.showValue);
  const min = num(props.min, 0);
  return (
    <Meter
      aria-label={label ? undefined : "Meter"}
      max={num(props.max, 100)}
      min={min}
      render={<div {...rootOf(props, "meter")} />}
      value={num(props.value, min)}
    >
      {headOf(
        label && <MeterLabel>{label}</MeterLabel>,
        showValue ? <MeterValue /> : null
      )}
      <MeterTrack>
        <MeterIndicator />
      </MeterTrack>
    </Meter>
  );
}

/** The family's views, by the name an instance gives. */
export const CONTENT_VIEWS: SystemComponentViews = {
  Accordion: SystemAccordion,
  Collapsible: SystemCollapsible,
  Meter: SystemMeter,
  Progress: SystemProgress,
};
