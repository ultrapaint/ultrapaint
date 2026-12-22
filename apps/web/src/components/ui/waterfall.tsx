import { type WaterfallPrimitive, waterfall } from "@ui-sdk/core/waterfall";
import { PartAttributesProvider } from "@ui-sdk/react/primitive";
import {
  WaterfallAxis as AxisPrimitive,
  WaterfallBar as BarPrimitive,
  WaterfallCell as CellPrimitive,
  WaterfallColumnHeader as ColumnHeaderPrimitive,
  createWaterfallController as createController,
  WaterfallHeaderRow as HeaderRowPrimitive,
  WaterfallIndicator as IndicatorPrimitive,
  WaterfallMark as MarkPrimitive,
  Waterfall as RootPrimitive,
  WaterfallRowHeader as RowHeaderPrimitive,
  WaterfallRow as RowPrimitive,
  WaterfallTick as TickPrimitive,
} from "@ui-sdk/react/waterfall";
import { ChevronRightIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { partsLook } from "./styled.ts";

const cellClass =
  "min-w-0 truncate rounded-md px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

/** The columns of the table, which each row takes. */
const rowGridClass = "col-span-full grid grid-cols-subgrid items-center";

/** The time axis and the bars on it start and end at the same place, clear of the edge. */
const axisInset = {
  bar: "mx-6",
  header:
    "has-data-[slot=waterfall-axis]:mx-6 has-data-[slot=waterfall-axis]:px-0",
};

const look = partsLook<WaterfallPrimitive>(
  {
    axis: "relative h-control w-full",
    bar: `relative h-5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${axisInset.bar}`,
    cell: cn(cellClass, "text-muted-foreground tabular-nums"),
    "column-header": cn(
      "relative flex min-h-control min-w-0 items-center px-2 font-body-small text-muted-foreground first:pl-6 has-data-[slot=waterfall-mark]:mb-5",
      axisInset.header
    ),
    "header-row": cn(rowGridClass, "items-start"),
    indicator:
      "relative mr-1 inline-flex size-4 cursor-pointer items-center justify-center align-middle text-muted-foreground after:absolute after:-inset-1 data-expanded:rotate-90 [&_svg]:size-3",
    mark: "pointer-events-none absolute top-7 left-(--waterfall-mark) h-dvh whitespace-nowrap border-foreground/40 border-l border-dashed pl-1.5 font-body-small text-foreground data-outside:hidden",
    root: "relative grid w-full min-w-0 grid-cols-[minmax(--spacing(24),auto)_minmax(0,1fr)] gap-y-0.5 overflow-clip font-field",
    row: cn(
      rowGridClass,
      "min-h-control rounded-md outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-selected:bg-accent"
    ),
    "row-header": cn(
      cellClass,
      "not-data-branch:pl-[calc((var(--waterfall-level)-1)*--spacing(4)+--spacing(6))] pl-[calc((var(--waterfall-level)-1)*--spacing(4)+--spacing(1))]"
    ),
    tick: "absolute left-(--waterfall-tick) flex h-full -translate-x-1/2 items-center whitespace-nowrap tabular-nums",
  },
  {
    bar: (children) => (
      <>
        <span className="absolute inset-y-1.5 left-(--waterfall-start) w-(--waterfall-size) min-w-0.5 rounded-xs bg-muted-foreground [[data-slot=waterfall-row][data-selected]_&]:bg-foreground" />
        {children}
      </>
    ),
    indicator: (children) => children ?? <ChevronRightIcon aria-hidden />,
  }
);

/**
 * Spans on one time axis, a row for each. A table with more than the name and the bar says its
 * columns: `className="grid-cols-[auto_auto_minmax(0,1fr)]"`.
 */
const Waterfall = (props: ComponentProps<typeof RootPrimitive>) => (
  <PartAttributesProvider attributes={look} primitive={waterfall}>
    <RootPrimitive {...props} />
  </PartAttributesProvider>
);

const WaterfallAxis = AxisPrimitive;
/** The cell on the axis, with the span's bar drawn in it. */
const WaterfallBar = BarPrimitive;
const WaterfallCell = CellPrimitive;
const WaterfallColumnHeader = ColumnHeaderPrimitive;
const WaterfallHeaderRow = HeaderRowPrimitive;
const WaterfallIndicator = IndicatorPrimitive;
/** A moment across every row, named at its top. It goes in the axis's column header. */
const WaterfallMark = MarkPrimitive;
const WaterfallRow = RowPrimitive;
const WaterfallRowHeader = RowHeaderPrimitive;
const WaterfallTick = TickPrimitive;

/** Drives the table from outside it. */
const createWaterfallController = createController;

export {
  createWaterfallController,
  Waterfall,
  WaterfallAxis,
  WaterfallBar,
  WaterfallCell,
  WaterfallColumnHeader,
  WaterfallHeaderRow,
  WaterfallIndicator,
  WaterfallMark,
  WaterfallRow,
  WaterfallRowHeader,
  WaterfallTick,
};
