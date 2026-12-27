/**
 * A line of a turn that opens what is under it (ADR 0019): its words, then the chevron right after
 * them, on the chat's own ground. The steps and the review fold in it.
 */
import { ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

export const Fold = ({
  children,
  label,
  trail,
}: {
  children: ReactNode;
  label: ReactNode;
  /** A fact read with the line: the review's scores. */
  trail?: ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible onOpenChange={setOpen} open={open}>
      <CollapsibleTrigger className="group/fold -ml-1.5 flex h-6 max-w-full items-center gap-1.5 rounded-md px-1.5 text-left font-body text-muted-foreground outline-none transition-colors duration-100 hover:bg-accent/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0 truncate">{label}</span>
        {trail}
        <ChevronRight className="size-3.5 shrink-0 text-faint-foreground transition-transform duration-150 group-data-open/fold:rotate-90" />
      </CollapsibleTrigger>
      <CollapsiblePanel className="pt-2 pb-1">{children}</CollapsiblePanel>
    </Collapsible>
  );
};
