import {
  StepperDescription as DescriptionPrimitive,
  StepperIndicator as IndicatorPrimitive,
  StepperItem as ItemPrimitive,
  StepperList as ListPrimitive,
  StepperNext as NextPrimitive,
  StepperPanel as PanelPrimitive,
  StepperPrevious as PreviousPrimitive,
  Stepper as RootPrimitive,
  StepperSeparator as SeparatorPrimitive,
  StepperTitle as TitlePrimitive,
  StepperTrigger as TriggerPrimitive,
} from "@ui-sdk/react/stepper";
import type { VariantProps } from "class-variance-authority";
import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { buttonVariants } from "./button.tsx";
import { classed, type Styled } from "./styled.ts";

/** A task in steps. Named by `aria-label`. */
const Stepper: typeof RootPrimitive = ({ className, ...props }) => (
  <RootPrimitive
    className={classed("flex w-full flex-col gap-4", className)}
    {...props}
  />
);

function StepperList({ className, ...props }: Styled<typeof ListPrimitive>) {
  return (
    <ListPrimitive
      className={cn(
        "flex w-full gap-3 data-[orientation=vertical]:flex-col data-[orientation=vertical]:gap-1",
        className
      )}
      {...props}
    />
  );
}

/** A step: its number, what it is called, and the line to the next. */
function StepperItem({ className, ...props }: Styled<typeof ItemPrimitive>) {
  return (
    <ItemPrimitive
      className={cn(
        "grid min-w-0 flex-1 grid-cols-[auto_auto_minmax(--spacing(4),1fr)] items-center gap-x-2 last:flex-none data-[orientation=vertical]:grid-cols-[auto_minmax(0,1fr)] data-disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
}

function StepperTrigger({
  className,
  ...props
}: Styled<typeof TriggerPrimitive>) {
  return (
    <TriggerPrimitive
      className={cn(
        "cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-disabled:pointer-events-none",
        className
      )}
      {...props}
    />
  );
}

/** The step's number, and a tick once it is done. */
function StepperIndicator({
  children,
  className,
  ...props
}: Styled<typeof IndicatorPrimitive>) {
  return (
    <IndicatorPrimitive
      className={cn(
        "group/stepper-indicator flex size-control-sm shrink-0 items-center justify-center rounded-full bg-muted font-body-small-medium text-muted-foreground tabular-nums data-complete:bg-foreground/15 data-current:bg-primary data-complete:text-foreground data-current:text-primary-foreground [&_svg]:size-3.5",
        className
      )}
      {...props}
    >
      <span className="group-[[data-complete]:not([data-current])]/stepper-indicator:hidden">
        {children}
      </span>
      <CheckIcon
        aria-hidden
        className="hidden group-[[data-complete]:not([data-current])]/stepper-indicator:block"
      />
    </IndicatorPrimitive>
  );
}

function StepperTitle({ className, ...props }: Styled<typeof TitlePrimitive>) {
  return (
    <TitlePrimitive
      className={cn(
        "truncate font-control data-upcoming:text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

function StepperDescription({
  className,
  ...props
}: Styled<typeof DescriptionPrimitive>) {
  return (
    <DescriptionPrimitive
      className={cn(
        "col-start-2 row-start-2 truncate font-body-small text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

function StepperSeparator({
  className,
  ...props
}: Styled<typeof SeparatorPrimitive>) {
  return (
    <SeparatorPrimitive
      className={cn(
        "bg-foreground/15 data-[orientation=horizontal]:col-start-3 data-[orientation=vertical]:col-start-1 data-[orientation=horizontal]:row-start-1 data-[orientation=vertical]:row-start-2 data-[orientation=horizontal]:h-px data-[orientation=vertical]:min-h-4 data-[orientation=vertical]:w-px data-[orientation=vertical]:self-stretch data-[orientation=vertical]:justify-self-center data-complete:bg-foreground/50",
        className
      )}
      {...props}
    />
  );
}

function StepperPanel({ className, ...props }: Styled<typeof PanelPrimitive>) {
  return (
    <PanelPrimitive
      className={cn(
        "rounded-md font-body outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
      {...props}
    />
  );
}

function StepperPrevious({
  className,
  size = "default",
  variant = "outline",
  ...props
}: Styled<typeof PreviousPrimitive> & VariantProps<typeof buttonVariants>) {
  return (
    <PreviousPrimitive
      className={cn(buttonVariants({ className, size, variant }))}
      {...props}
    />
  );
}

function StepperNext({
  className,
  size = "default",
  variant = "default",
  ...props
}: Styled<typeof NextPrimitive> & VariantProps<typeof buttonVariants>) {
  return (
    <NextPrimitive
      className={cn(buttonVariants({ className, size, variant }))}
      {...props}
    />
  );
}

export {
  Stepper,
  StepperDescription,
  StepperIndicator,
  StepperItem,
  StepperList,
  StepperNext,
  StepperPanel,
  StepperPrevious,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
};
