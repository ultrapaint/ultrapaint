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
import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTime,
  TimelineTitle,
} from "@ui-sdk/react/timeline";
import {
  Tree,
  TreeGroup,
  TreeItem,
  TreeItemIndicator,
  TreeItemLabel,
} from "@ui-sdk/react/tree";
import type { ComponentProps, FocusEvent, ReactNode } from "react";
import { useComponentFrame } from "../../frame.ts";
import {
  bool,
  Chevron,
  items,
  labelsOf,
  Marked,
  named,
  num,
  optionsOf,
  rootOf,
  type SystemComponentProps,
  type SystemComponentViews,
  startKey,
  startsAt,
  str,
  useAtRest,
  useFocusMark,
} from "../views-kit.tsx";

/** The mark of what is open, on a part of the view's own as ui-sdk has it on its own: a look finds the state by it. */
const openMark = (open: boolean) => ({ "data-open": open ? "" : undefined });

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

/** Where an event is from the one the list is at: none where it is at none. */
const statusOf = (at: number, current: number) => {
  if (current < 0) {
    return;
  }
  if (at === current) {
    return "current";
  }
  return at < current ? "complete" : "upcoming";
};

function SystemTimeline(props: SystemComponentProps) {
  const events = items(props.items);
  const asked = str(props.value);
  const current = events.findIndex((event) => event.label === asked);
  const orientation =
    str(props.orientation) === "horizontal" ? "horizontal" : "vertical";
  return (
    <Timeline
      aria-label="Timeline"
      orientation={orientation}
      render={<ol {...rootOf(props, "timeline")} />}
    >
      {events.map((event, at) => (
        <TimelineItem
          // biome-ignore lint/suspicious/noArrayIndexKey: two events may have the same title
          key={at}
          render={<Marked slot="timeline-item" tag="li" />}
          status={statusOf(at, current)}
        >
          <div data-system="timeline-rail">
            <TimelineMarker
              render={<Marked slot="timeline-marker" tag="div" />}
            />
            {at < events.length - 1 && (
              <TimelineConnector
                render={<Marked slot="timeline-connector" tag="div" />}
              />
            )}
          </div>
          <Marked
            data-complete={at < current ? "" : undefined}
            data-current={at === current ? "" : undefined}
            slot="timeline-content"
            tag="div"
          >
            <TimelineTitle render={<Marked slot="timeline-title" tag="div" />}>
              {event.label}
            </TimelineTitle>
            {event.time ? (
              // Written for people ("Yesterday"), which a `<time>` could not say.
              <TimelineTime render={<Marked slot="timeline-time" tag="div" />}>
                {event.time}
              </TimelineTime>
            ) : null}
            {event.description ? (
              <TimelineDescription
                render={<Marked slot="timeline-description" tag="div" />}
              >
                {event.description}
              </TimelineDescription>
            ) : null}
          </Marked>
        </TimelineItem>
      ))}
    </Timeline>
  );
}

/** An item of a tree; a branch has the items under it, none yet or some. */
interface TreeNode {
  children?: TreeNode[];
  readonly label: string;
  /** Its whole path. */
  readonly value: string;
}
/** The names a path goes through. */
const namesOf = (path: string) => path.split("/").map((name) => name.trim());
/** A path without the slashes and spaces around its names. */
const pathOf = (path: string) => namesOf(path).filter(Boolean).join("/");
/**
 * The items of a tree by their paths (`src/lib/format.ts`), in the order they are first named: a
 * path makes the branches it goes through, and one that ends in `/` is a branch with nothing in it.
 * ui-sdk's own `treeFromPaths` puts the branches first and has an item twice when it is named both by
 * itself and by what is in it.
 */
const treeOf = (paths: readonly string[]): TreeNode[] => {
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
      value = value ? `${value}/${label}` : label;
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
};
/** The element of an item's row, open as its branch is, for a look to find. */
const TreeRow = ({
  slot,
  ...part
}: ComponentProps<"div"> & {
  readonly "data-expanded"?: string;
  readonly slot: string;
}) => <div {...part} data-open={part["data-expanded"]} data-slot={slot} />;

const TreeNodeView = ({ node }: { readonly node: TreeNode }) => {
  // The keys have the focus on the item, which holds the rows under it too: its own row says so.
  const { onBlur, onFocus, ...mark } = useFocusMark();
  const onItemFocus = (event: FocusEvent<HTMLElement>) => {
    if (event.target === event.currentTarget) {
      onFocus(event);
    }
  };
  return (
    <TreeItem
      branch={node.children !== undefined}
      onBlur={onBlur}
      onFocus={onItemFocus}
      render={<li />}
      value={node.value}
    >
      <TreeItemLabel render={<TreeRow {...mark} slot="tree-label" />}>
        {node.children ? (
          <TreeItemIndicator render={<TreeRow slot="tree-indicator" />}>
            <Chevron />
          </TreeItemIndicator>
        ) : (
          <div aria-hidden data-slot="tree-indicator" />
        )}
        <span data-system="tree-name">{node.label}</span>
      </TreeItemLabel>
      {node.children ? (
        <TreeGroup render={<ul />}>
          {node.children.map((child) => (
            <TreeNodeView key={child.value} node={child} />
          ))}
        </TreeGroup>
      ) : null}
    </TreeItem>
  );
};

function SystemTree(props: SystemComponentProps) {
  const { interactive } = useComponentFrame();
  const atRest = useAtRest();
  const nodes = treeOf(labelsOf(props.items));
  const selected = pathOf(str(props.value)) || null;
  const expanded = labelsOf(props.expanded).map(pathOf);
  return (
    <Tree
      {...startsAt(interactive, selected)}
      {...(interactive ? { defaultExpanded: expanded } : { expanded })}
      aria-label="Tree"
      disabled={bool(props.disabled)}
      items={nodes}
      keepMounted={atRest}
      key={startKey(interactive, [selected, ...expanded].join("\n"))}
      render={<ul {...rootOf(props, "tree")} />}
    >
      {nodes.map((node) => (
        <TreeNodeView key={node.value} node={node} />
      ))}
    </Tree>
  );
}

/** The family's views, by the name an instance gives. */
export const CONTENT_VIEWS: SystemComponentViews = {
  Accordion: SystemAccordion,
  Collapsible: SystemCollapsible,
  Meter: SystemMeter,
  Progress: SystemProgress,
  Timeline: SystemTimeline,
  Tree: SystemTree,
};
