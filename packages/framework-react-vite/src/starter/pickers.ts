import { CHECK_ICON, CHEVRON_ICON, POPUP } from "./kit.ts";

const SELECT = `import {
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectLabel,
  SelectList,
  Select as SelectPrimitive,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";
import { type Item, itemsOf } from "@/lib/items";
import { overlayContainer } from "@/lib/overlay";

/** A choice of one among a list, which opens below its trigger. */
function Select({
  "aria-label": ariaLabel,
  className,
  disabled,
  items = [],
  label,
  onValueChange,
  open,
  placeholder = "Choose…",
  value,
}: {
  /** What a select that no label names is called; its placeholder when not given. */
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  items?: readonly Item[] | string;
  label?: string;
  onValueChange?: (value: string | null) => void;
  open?: boolean;
  placeholder?: string;
  value?: string;
}) {
  const options = itemsOf(items);
  const { labelledBy } = useInField(label);
  return (
    <SelectPrimitive
      container={overlayContainer()}
      defaultOpen={open}
      defaultValue={value ?? null}
      disabled={disabled}
      items={options.map((option) => ({ label: option.label, value: option.label }))}
      onValueChange={(next) => onValueChange?.(next)}
    >
      <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
        {label ? (
          <SelectLabel
            className="font-medium text-foreground text-sm leading-tight"
            render={<div data-slot="field-label" />}
          >
            {label}
          </SelectLabel>
        ) : null}
        <SelectTrigger
          aria-label={ariaLabel ?? (labelledBy ? undefined : placeholder)}
          className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-left text-sm outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35 data-disabled:cursor-not-allowed data-open:border-ring data-disabled:opacity-50"
          data-slot="select-trigger"
        >
          <SelectValue
            className="truncate data-placeholder:text-muted-foreground"
            data-slot="select-value"
            placeholder={placeholder}
          />
          <span aria-hidden="true" className="flex text-muted-foreground" data-slot="select-icon">
            ${CHEVRON_ICON}
          </span>
        </SelectTrigger>
      </div>
      <SelectContent
        align="center"
        alignItemWithTrigger={false}
        className="${POPUP} max-h-(--available-height) w-max min-w-(--anchor-width) max-w-(--available-width) overflow-auto p-1"
        render={<div data-slot="select-popup" />}
        sideOffset={6}
      >
        <SelectList>
          {options.map((option) => (
            <SelectItem
              className="relative flex cursor-default select-none items-center gap-2 rounded-sm py-1.5 pr-2 pl-7 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
              data-slot="select-item"
              key={option.label}
              value={option.label}
            >
              <SelectItemIndicator className="absolute left-2 flex" data-slot="select-item-indicator">
                ${CHECK_ICON}
              </SelectItemIndicator>
              <SelectItemText>{option.label}</SelectItemText>
            </SelectItem>
          ))}
        </SelectList>
      </SelectContent>
    </SelectPrimitive>
  );
}

export { Select };
`;

/** The family's sources, by component. */
export const PICKERS_STARTERS: Readonly<Record<string, string>> = {
  Select: SELECT,
};
