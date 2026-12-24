import type * as React from "react";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * A segmented control drawn from its options. An option drawn as an icon is named by its `title`,
 * which its tooltip shows.
 */
export const Segmented = <T extends string>({
  "aria-label": ariaLabel,
  value,
  onChange,
  options,
  className,
  disabled,
  id,
}: {
  /** The group's name where no label names it: a settings row's title. */
  "aria-label"?: string;
  value: T | null;
  onChange: (v: T) => void;
  options: readonly { value: T; label: React.ReactNode; title?: string }[];
  className?: string;
  disabled?: boolean;
  /** For the label of a field that holds other controls too. */
  id?: string;
}) => (
  <SegmentedControl<T>
    aria-label={ariaLabel}
    className={className}
    disabled={disabled}
    id={id}
    onValueChange={(next) => next !== null && onChange(next)}
    value={value}
  >
    {options.map((o) => {
      const item = (
        <SegmentedControlItem
          aria-label={o.title}
          key={o.value}
          value={o.value}
        >
          {o.label}
        </SegmentedControlItem>
      );
      if (!o.title) {
        return item;
      }
      return (
        <Tooltip key={o.value}>
          <TooltipTrigger render={item} />
          <TooltipContent>{o.title}</TooltipContent>
        </Tooltip>
      );
    })}
  </SegmentedControl>
);
