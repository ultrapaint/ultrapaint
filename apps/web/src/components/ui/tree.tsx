import { type TreePrimitive, tree } from "@ui-sdk/core/tree";
import { PartAttributesProvider } from "@ui-sdk/react/primitive";
import {
  TreeItemCheckbox as CheckboxPrimitive,
  createTreeController as createController,
  TreeGroup as GroupPrimitive,
  TreeItemIndicator as IndicatorPrimitive,
  TreeItem as ItemPrimitive,
  TreeItems as ItemsPrimitive,
  TreeItemLabel as LabelPrimitive,
  Tree as RootPrimitive,
} from "@ui-sdk/react/tree";
import {
  CheckIcon,
  ChevronRightIcon,
  LoaderCircleIcon,
  MinusIcon,
  RotateCwIcon,
} from "lucide-react";
import type { ComponentProps, KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { rowClass } from "./looks.ts";
import { partsLook } from "./styled.ts";

const look = partsLook<TreePrimitive>(
  {
    // Before the label, in the row the label draws, past its chevron.
    checkbox:
      "absolute top-1.5 left-[calc(var(--tree-level)*--spacing(4)+--spacing(2))] flex size-4 cursor-pointer items-center justify-center rounded-sm border border-muted-foreground after:absolute after:-inset-1 data-disabled:pointer-events-none data-checked:border-primary data-indeterminate:border-primary data-checked:bg-primary data-indeterminate:bg-primary data-checked:text-primary-foreground data-disabled:opacity-50 data-indeterminate:text-primary-foreground data-unchecked:[&_svg]:hidden [&_svg]:size-3.5",
    group: "flex flex-col gap-0.5",
    indicator:
      "relative flex size-4 shrink-0 cursor-pointer items-center justify-center text-muted-foreground after:absolute after:-inset-1 not-data-branch:invisible data-failed:text-destructive data-expanded:rotate-90 [&_svg]:size-3",
    item: "relative flex flex-col gap-0.5 outline-none",
    label: cn(
      rowClass,
      "gap-1 pl-[calc((var(--tree-level)-1)*--spacing(4)+--spacing(1))] hover:bg-accent/50 data-selected:bg-accent data-current:font-control data-pending:text-muted-foreground data-disabled:opacity-50 [[data-slot=tree-checkbox]+&>[data-slot=tree-indicator]]:mr-6 [[data-slot=tree-item]:focus-visible>&]:ring-2 [[data-slot=tree-item]:focus-visible>&]:ring-ring [[data-slot=tree-item]:focus-visible>&]:ring-inset"
    ),
    root: "flex w-full min-w-0 flex-col gap-0.5",
  },
  {
    checkbox: (children) =>
      children ?? (
        <>
          <CheckIcon aria-hidden className="[[data-indeterminate]>&]:hidden" />
          <MinusIcon
            aria-hidden
            className="[:not([data-indeterminate])>&]:hidden"
          />
        </>
      ),
    label: (children) => (
      <>
        <IndicatorPrimitive>
          <ChevronRightIcon
            aria-hidden
            className="[:is([data-loading],[data-failed])>&]:hidden"
          />
          <LoaderCircleIcon
            aria-hidden
            className="animate-spin motion-reduce:animate-none [:not([data-loading])>&]:hidden"
          />
          <RotateCwIcon
            aria-hidden
            className="[:not([data-failed])>&]:hidden"
          />
        </IndicatorPrimitive>
        {typeof children === "string" ? (
          <span className="truncate">{children}</span>
        ) : (
          children
        )}
      </>
    ),
  }
);

/** The keys that walk a tree and fold it, pressed alone. */
const WALK_KEYS: ReadonlySet<string> = new Set([
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "End",
  "Home",
]);

const isRow = (target: EventTarget) =>
  (target as Element).getAttribute("role") === "treeitem";

const held = (e: KeyboardEvent) =>
  e.altKey || e.ctrlKey || e.metaKey || e.shiftKey;

/** Every other key a row acts on: it presses, picks, searches by name, or walks further. */
const isRowKey = (e: KeyboardEvent) =>
  e.key === "Enter" ||
  WALK_KEYS.has(e.key) ||
  (e.key.length === 1 &&
    (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() === "a"));

type TreeProps = ComponentProps<typeof RootPrimitive> & {
  /** Draws no look of its own: the rows bring theirs. */
  bare?: boolean;
  /**
   * The rows answer the keys that walk and fold the tree, which stop there, and no other: Enter,
   * Space and letters go on to whoever listens around the tree, prevented so that the rows leave
   * them alone. `data-walk-only` on the tree says so to who reads that as a key taken.
   */
  walkOnly?: boolean;
};

/**
 * Rows that hold rows, opened and folded from the chevron each label starts with. Named by
 * `aria-label`.
 */
const Tree = ({
  bare = false,
  onKeyDown,
  onKeyDownCapture,
  walkOnly = false,
  ...props
}: TreeProps) => {
  const root = (
    <RootPrimitive
      data-walk-only={walkOnly || undefined}
      {...props}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        // At either end of the tree too, where an arrow has nowhere to go.
        if (walkOnly && isRow(e.target) && WALK_KEYS.has(e.key) && !held(e)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onKeyDownCapture={(e) => {
        onKeyDownCapture?.(e);
        // A row leaves alone a key that is already prevented.
        if (
          walkOnly &&
          isRow(e.target) &&
          isRowKey(e) &&
          !(WALK_KEYS.has(e.key) && !held(e))
        ) {
          e.preventDefault();
        }
      }}
    />
  );
  return bare ? (
    root
  ) : (
    <PartAttributesProvider attributes={look} primitive={tree}>
      {root}
    </PartAttributesProvider>
  );
};

/** The rows a branch holds. */
const TreeGroup = GroupPrimitive;

type TreeItemProps = ComponentProps<typeof ItemPrimitive> & {
  /**
   * Whether Tab reaches this row, for a tree that keeps one itself. Without it, it is the row last
   * focused, else the one selected.
   */
  tabStop?: boolean;
};

const TreeItem = ({ tabStop, ...props }: TreeItemProps) => (
  <ItemPrimitive
    {...props}
    {...(tabStop !== undefined && {
      // Only what is on the element itself is put over the row's own `tabindex`.
      render: <div tabIndex={tabStop ? 0 : -1} />,
    })}
  />
);

/** A row's box, for a tree that is `checkable`: it comes right before the row's label. */
const TreeItemCheckbox = CheckboxPrimitive;
/** What opens the row, which every label starts with: a chevron, a spinner while the rows it holds load, and a way to try again once they did not. */
const TreeItemIndicator = IndicatorPrimitive;
/** The row itself: its chevron, in line with every other row's, then what it is given. */
const TreeItemLabel = LabelPrimitive;
const TreeItems = ItemsPrimitive;

/** Drives the tree from outside it. */
const createTreeController = createController;

export {
  createTreeController,
  Tree,
  TreeGroup,
  TreeItem,
  TreeItemCheckbox,
  TreeItemIndicator,
  TreeItemLabel,
  TreeItems,
};
