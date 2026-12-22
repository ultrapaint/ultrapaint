import { ChevronRightIcon } from "lucide-react";
import { Button } from "../../components/ui/button.tsx";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "../../components/ui/collapsible.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <>
    {[false, true].map((open) => (
      <Specimen key={String(open)} name={open ? "Open" : "Closed"}>
        <Collapsible defaultOpen={open}>
          <CollapsibleTrigger
            render={<Button className="group/shown" variant="ghost" />}
          >
            <ChevronRightIcon className="group-data-open/shown:rotate-90" />
            Details
          </CollapsibleTrigger>
          <CollapsiblePanel className="px-2 py-1 font-body text-muted-foreground">
            Saved 12 minutes ago.
          </CollapsiblePanel>
        </Collapsible>
      </Specimen>
    ))}
  </>
);
