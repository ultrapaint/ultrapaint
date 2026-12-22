import { CopyIcon } from "lucide-react";
import { Button } from "../../components/ui/button.tsx";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../../components/ui/tooltip.tsx";
import { Specimen } from "../specimen.tsx";

const sides = ["top", "right", "bottom", "left"] as const;

export default () => (
  <>
    {sides.map((side) => (
      <Specimen className="w-28" key={side} name={`On its ${side}`}>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button aria-label="Copy link" size="icon" variant="ghost" />
            }
          >
            <CopyIcon />
          </TooltipTrigger>
          <TooltipContent side={side}>Copy link</TooltipContent>
        </Tooltip>
      </Specimen>
    ))}
  </>
);
