import {
  AccordionHeader as HeaderPrimitive,
  AccordionItem as ItemPrimitive,
  AccordionPanel as PanelPrimitive,
  Accordion as RootPrimitive,
  AccordionTrigger as TriggerPrimitive,
} from "@ui-sdk/react/accordion";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { classed, type Styled } from "./styled.ts";

const Accordion: typeof RootPrimitive = ({ className, ...props }) => (
  <RootPrimitive
    className={classed("flex w-full flex-col", className)}
    {...props}
  />
);

const AccordionItem: typeof ItemPrimitive = ItemPrimitive;

function AccordionHeader({
  className,
  ...props
}: Styled<typeof HeaderPrimitive>) {
  return <HeaderPrimitive className={cn("flex", className)} {...props} />;
}

/** A row whose chevron turns as its panel opens. */
function AccordionTrigger({
  className,
  children,
  ...props
}: Styled<typeof TriggerPrimitive>) {
  return (
    <TriggerPrimitive
      className={cn(
        "group/accordion-trigger flex min-h-control w-full cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1 text-left font-control outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-disabled:pointer-events-none data-disabled:opacity-50",
        className
      )}
      {...props}
    >
      <span className="min-w-0 flex-1">{children}</span>
      <ChevronDownIcon
        aria-hidden
        className="size-3.5 shrink-0 text-muted-foreground transition-transform duration-150 group-not-data-open/accordion-trigger:-rotate-90 motion-reduce:transition-none"
      />
    </TriggerPrimitive>
  );
}

function AccordionPanel({
  className,
  children,
  ...props
}: Styled<typeof PanelPrimitive>) {
  return (
    <PanelPrimitive
      className="h-(--accordion-panel-height) overflow-hidden transition-[height] duration-150 ease-enter data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none"
      {...props}
    >
      <div className={cn("px-2 pt-1 pb-3 font-body", className)}>
        {children}
      </div>
    </PanelPrimitive>
  );
}

export {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
};
