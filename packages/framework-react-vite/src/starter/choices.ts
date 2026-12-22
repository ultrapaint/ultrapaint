import { CHECK_ICON } from "./kit.ts";

const CHECKBOX = `import { CheckboxIndicator, Checkbox as CheckboxPrimitive } from "@ui-sdk/react/checkbox";
import type * as React from "react";
import { cn } from "@/lib/cn";

/** A box that is ticked or not, with its label. */
function Checkbox({
  className,
  label,
  ...props
}: Omit<React.ComponentProps<typeof CheckboxPrimitive>, "children" | "className"> & {
  className?: string;
  label?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: ui-sdk's control, inside the label, is a button with its role.
    <label className={cn("inline-flex cursor-pointer items-center gap-2 text-sm", className)} data-slot="root">
      <CheckboxPrimitive
        className="inline-grid cursor-pointer size-4 shrink-0 place-items-center rounded-[0.25rem] border border-input bg-transparent text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring data-checked:border-primary data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50"
        data-slot="checkbox"
        {...props}
      >
        <CheckboxIndicator className="flex" data-slot="checkbox-indicator">
          ${CHECK_ICON}
        </CheckboxIndicator>
      </CheckboxPrimitive>
      {label ? <span data-slot="field-label">{label}</span> : null}
    </label>
  );
}

export { Checkbox };
`;

const SWITCH = `import { Switch as SwitchPrimitive, SwitchThumb } from "@ui-sdk/react/switch";
import type * as React from "react";
import { cn } from "@/lib/cn";

/** A switch that is on or off, with its label. */
function Switch({
  className,
  label,
  ...props
}: Omit<React.ComponentProps<typeof SwitchPrimitive>, "children" | "className"> & {
  className?: string;
  label?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: ui-sdk's control, inside the label, is a button with its role.
    <label className={cn("inline-flex cursor-pointer items-center gap-2 text-sm", className)} data-slot="root">
      <SwitchPrimitive
        className="relative inline-flex cursor-pointer h-5 w-9 shrink-0 items-center rounded-full bg-input p-0.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50"
        data-slot="switch"
        {...props}
      >
        <SwitchThumb
          className="block size-4 rounded-full bg-background shadow-sm transition-transform data-checked:translate-x-4"
          data-slot="switch-thumb"
        />
      </SwitchPrimitive>
      {label ? <span data-slot="field-label">{label}</span> : null}
    </label>
  );
}

export { Switch };
`;

const RADIO_GROUP = `import { Radio, RadioGroup as RadioGroupPrimitive, RadioIndicator } from "@ui-sdk/react/radio";
import { cva, type VariantProps } from "class-variance-authority";
import { useId } from "react";
import { cn } from "@/lib/cn";
import { type Item, itemsOf } from "@/lib/items";

const radioGroupVariants = cva("flex", {
  defaultVariants: {
    orientation: "vertical",
  },
  variants: {
    orientation: {
      horizontal: "flex-row gap-4",
      vertical: "flex-col gap-2",
    },
  },
});

/** One choice among a few options, each a circle with its label, under an optional label. */
function RadioGroup({
  className,
  disabled,
  items = [],
  label,
  onValueChange,
  orientation = "vertical",
  value,
}: {
  className?: string;
  disabled?: boolean;
  items?: readonly Item[] | string;
  label?: string;
  onValueChange?: (value: string) => void;
  value?: string;
} & VariantProps<typeof radioGroupVariants>) {
  const labelId = useId();
  return (
    <div className={cn("flex min-w-0 flex-col gap-3", className)} data-slot="root">
      {label ? (
        <span className="font-medium text-foreground text-sm leading-tight" data-slot="field-label" id={labelId}>
          {label}
        </span>
      ) : null}
      <RadioGroupPrimitive
        aria-labelledby={label ? labelId : undefined}
        className={radioGroupVariants({ orientation })}
        data-slot="radio-group"
        defaultValue={value}
        disabled={disabled}
        onValueChange={(next) => next !== null && onValueChange?.(next)}
      >
        {itemsOf(items).map((item) => (
          // biome-ignore lint/a11y/noLabelWithoutControl: ui-sdk's radio, inside the label, is a button with its role.
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm" data-slot="radio-item" key={item.label}>
            <Radio
              className="inline-grid cursor-pointer size-4 shrink-0 place-items-center rounded-full border border-input bg-transparent outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35 data-checked:border-primary data-disabled:cursor-not-allowed data-disabled:opacity-50"
              data-slot="radio"
              value={item.label}
            >
              <RadioIndicator className="block size-2 rounded-full bg-primary" data-slot="radio-indicator" />
            </Radio>
            <span className={cn("text-foreground", disabled && "opacity-50")} data-slot="radio-label">
              {item.label}
            </span>
          </label>
        ))}
      </RadioGroupPrimitive>
    </div>
  );
}

export { RadioGroup, radioGroupVariants };
`;

/** The family's sources, by component. */
export const CHOICES_STARTERS: Readonly<Record<string, string>> = {
  Checkbox: CHECKBOX,
  RadioGroup: RADIO_GROUP,
  Switch: SWITCH,
};
