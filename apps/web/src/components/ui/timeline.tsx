import {
  TimelineConnector as ConnectorPrimitive,
  TimelineDescription as DescriptionPrimitive,
  TimelineItem as ItemPrimitive,
  TimelineMarker as MarkerPrimitive,
  Timeline as RootPrimitive,
  TimelineTime as TimePrimitive,
  TimelineTitle as TitlePrimitive,
} from "@ui-sdk/react/timeline";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";

/** What happened, or will, in order. Named by `aria-label`. */
function Timeline({ className, ...props }: Styled<typeof RootPrimitive>) {
  return (
    <RootPrimitive
      className={cn(
        "flex w-full flex-col data-[orientation=horizontal]:grid data-[orientation=horizontal]:grid-cols-[repeat(var(--timeline-count,1),minmax(0,1fr))]",
        className
      )}
      {...props}
    />
  );
}

function TimelineItem({ className, ...props }: Styled<typeof ItemPrimitive>) {
  return (
    <ItemPrimitive
      className={cn(
        "group/timeline-item grid min-w-0 grid-cols-[--spacing(5)_minmax(0,1fr)_auto] items-baseline gap-x-2 rounded-md px-1.5 pt-1 pb-3 outline-none focus-visible:ring-2 focus-visible:ring-ring data-[orientation=horizontal]:grid-cols-[auto_minmax(0,1fr)] data-[orientation=horizontal]:gap-y-1 data-[orientation=horizontal]:pb-1 data-last:pb-0",
        className
      )}
      {...props}
    />
  );
}

/** The event's place on the line: a dot, or the icon given. */
function TimelineMarker({
  className,
  ...props
}: Styled<typeof MarkerPrimitive>) {
  return (
    <MarkerPrimitive
      className={cn(
        "col-start-1 row-start-1 flex size-2 shrink-0 items-center justify-center self-center justify-self-center rounded-full border border-transparent bg-muted-foreground has-[svg]:size-5 has-[svg]:bg-muted has-[svg]:text-muted-foreground data-upcoming:border-muted-foreground data-current:bg-primary data-upcoming:bg-transparent has-[svg]:data-current:bg-primary has-[svg]:data-upcoming:bg-transparent has-[svg]:data-current:text-primary-foreground [&_svg]:size-3",
        className
      )}
      {...props}
    />
  );
}

/** The line to the next event; the last one draws none. */
function TimelineConnector({
  className,
  ...props
}: Styled<typeof ConnectorPrimitive>) {
  return (
    <ConnectorPrimitive
      className={cn(
        "bg-foreground/15 data-[orientation=horizontal]:col-start-2 data-[orientation=vertical]:col-start-1 data-[orientation=vertical]:row-span-2 data-[orientation=horizontal]:row-start-1 data-[orientation=vertical]:row-start-2 data-[orientation=horizontal]:mr-2 data-[orientation=vertical]:-mb-4 data-[orientation=horizontal]:h-px data-[orientation=vertical]:min-h-4 data-[orientation=vertical]:w-px data-[orientation=horizontal]:self-center data-[orientation=vertical]:self-stretch data-[orientation=vertical]:justify-self-center group-data-last/timeline-item:hidden",
        className
      )}
      {...props}
    />
  );
}

function TimelineTitle({ className, ...props }: Styled<typeof TitlePrimitive>) {
  return (
    <TitlePrimitive
      className={cn(
        "font-control data-[orientation=horizontal]:col-span-2 data-[orientation=vertical]:col-start-2 data-[orientation=vertical]:row-start-1 data-upcoming:text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

function TimelineTime({ className, ...props }: Styled<typeof TimePrimitive>) {
  return (
    <TimePrimitive
      className={cn(
        "whitespace-nowrap font-body-small text-muted-foreground data-[orientation=horizontal]:col-span-2 data-[orientation=vertical]:col-start-3 data-[orientation=vertical]:row-start-1",
        className
      )}
      {...props}
    />
  );
}

function TimelineDescription({
  className,
  ...props
}: Styled<typeof DescriptionPrimitive>) {
  return (
    <DescriptionPrimitive
      className={cn(
        "font-body-small text-muted-foreground data-[orientation=horizontal]:col-span-2 data-[orientation=vertical]:col-span-2 data-[orientation=vertical]:col-start-2",
        className
      )}
      {...props}
    />
  );
}

export {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTime,
  TimelineTitle,
};
