/**
 * A button of the canvas's bars, the tools' and the presentation's: an item of the toolbar, so the
 * arrows reach it, with a tooltip above it. A menu's trigger is one too, given
 * `render={<MenuTrigger />}`.
 */
import { type ComponentProps, useState } from "react";
import type { Menu } from "@/components/ui/menu";
import { ToolbarButton } from "@/components/ui/toolbar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import type { Named } from "../components/icon-button.tsx";
import { clickedByPointer } from "../lib/clicked-by-pointer.ts";
import { TOOL } from "./tool-style.ts";

export const ToolButton = ({
  className,
  label,
  tooltip,
  ...props
}: ComponentProps<typeof ToolbarButton> & Named) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <ToolbarButton
          aria-label={
            label ?? (typeof tooltip === "string" ? tooltip : undefined)
          }
          className={cn(TOOL, className)}
          size="icon"
          {...props}
        />
      }
    />
    <TooltipContent side="top">{tooltip}</TooltipContent>
  </Tooltip>
);

/** Whether a key opened a menu: pressed on its trigger, or the click Enter makes of itself. */
const openedByKey = (event: Event | undefined) =>
  event?.type === "keydown" ||
  (event?.type === "click" && !clickedByPointer(event as MouseEvent));

/**
 * Where a menu of the tools leaves the focus as it closes. Opened by a press, it gives it to
 * nothing, as a press on the tools takes none: Space, the arrows and the tools' keys stay the
 * canvas's. Opened from the keyboard, it gives it back to its trigger, the person's place among the
 * tools.
 */
export const useMenuFocus = (): {
  finalFocus: "none" | "trigger";
  onOpenChange: NonNullable<ComponentProps<typeof Menu>["onOpenChange"]>;
} => {
  const [byKey, setByKey] = useState(false);
  return {
    finalFocus: byKey ? "trigger" : "none",
    onOpenChange: (open, { event }) => {
      if (open) {
        setByKey(openedByKey(event));
      }
    },
  };
};
