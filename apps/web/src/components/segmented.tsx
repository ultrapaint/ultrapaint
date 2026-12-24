import type * as React from "react";
import { useState } from "react";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { CutText } from "./cut-text.tsx";
import { useFieldName } from "./field-name.tsx";

/**
 * A segmented control drawn from its options. An option drawn as an icon is named by its `title`,
 * which its tooltip shows. In a narrow row of the inspector (`@container/fields`), a label that no
 * longer fits is cut, the whole of it in its tooltip, which the keyboard's focus on the option
 * shows too.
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
  /** The group's name; the label of the inspector's row it is in when left out. */
  "aria-label"?: string;
  value: T | null;
  onChange: (v: T) => void;
  options: readonly { value: T; label: React.ReactNode; title?: string }[];
  className?: string;
  disabled?: boolean;
  /** For the label of a field that holds other controls too. */
  id?: string;
}) => {
  /** The option the keyboard's focus is on. */
  const [focused, setFocused] = useState<T | null>(null);
  return (
    <SegmentedControl<T>
      aria-label={useFieldName(ariaLabel)}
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
            className={cn(
              typeof o.label === "string" &&
                "@max-[11rem]/fields:min-w-0 @max-[11rem]/fields:flex-auto"
            )}
            key={o.value}
            onBlur={() => setFocused(null)}
            onFocus={(e) =>
              setFocused(
                e.currentTarget.matches(":focus-visible") ? o.value : null
              )
            }
            value={o.value}
          >
            {typeof o.label === "string" && !o.title ? (
              <CutText className="block truncate" reveal={focused === o.value}>
                {o.label}
              </CutText>
            ) : (
              o.label
            )}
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
};
