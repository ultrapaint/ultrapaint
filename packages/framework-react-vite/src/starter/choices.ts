import { CHECK_ICON, GROUP_LABEL, TOGGLE_CLASSES } from "./kit.ts";

const CHECKBOX = `import { CheckboxIndicator, Checkbox as CheckboxPrimitive } from "@ui-sdk/react/checkbox";
import type * as React from "react";
import { cn } from "@/lib/cn";

/** A box that is ticked or not, with its label. */
function Checkbox({
  className,
  invalid,
  label,
  ...props
}: Omit<React.ComponentProps<typeof CheckboxPrimitive>, "children" | "className"> & {
  className?: string;
  invalid?: boolean;
  label?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: ui-sdk's control, inside the label, is a button with its role.
    <label className={cn("inline-flex cursor-pointer items-center gap-2 text-sm", className)} data-slot="root">
      <CheckboxPrimitive
        aria-invalid={invalid || undefined}
        className={cn(
          "inline-grid cursor-pointer size-4 shrink-0 place-items-center rounded-[0.25rem] border border-input bg-transparent text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring data-checked:border-primary data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50",
          invalid && "border-destructive"
        )}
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
  invalid,
  label,
  ...props
}: Omit<React.ComponentProps<typeof SwitchPrimitive>, "children" | "className"> & {
  className?: string;
  invalid?: boolean;
  label?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: ui-sdk's control, inside the label, is a button with its role.
    <label className={cn("inline-flex cursor-pointer items-center gap-2 text-sm", className)} data-slot="root">
      <SwitchPrimitive
        aria-invalid={invalid || undefined}
        className={cn(
          "relative inline-flex cursor-pointer h-5 w-9 shrink-0 items-center rounded-full bg-input p-0.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50",
          invalid && "ring-1 ring-destructive"
        )}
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
  invalid,
  items = [],
  label,
  name,
  onValueChange,
  orientation = "vertical",
  value,
}: {
  className?: string;
  disabled?: boolean;
  invalid?: boolean;
  items?: readonly Item[] | string;
  label?: string;
  /** What the form sends it as. */
  name?: string;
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
        aria-invalid={invalid || undefined}
        aria-labelledby={label ? labelId : undefined}
        className={radioGroupVariants({ orientation })}
        data-slot="radio-group"
        defaultValue={value}
        disabled={disabled}
        name={name}
        onValueChange={(next) => next !== null && onValueChange?.(next)}
      >
        {itemsOf(items).map((item) => (
          // biome-ignore lint/a11y/noLabelWithoutControl: ui-sdk's radio, inside the label, is a button with its role.
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm" data-slot="radio-item" key={item.label}>
            <Radio
              className={cn(
                "inline-grid cursor-pointer size-4 shrink-0 place-items-center rounded-full border border-input bg-transparent outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35 data-checked:border-primary data-disabled:cursor-not-allowed data-disabled:opacity-50",
                invalid && "border-destructive"
              )}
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

const TOGGLE = `import { useFieldControl } from "@ui-sdk/react/field";
import { Toggle as TogglePrimitive } from "@ui-sdk/react/toggle";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/cn";

const toggleVariants = cva(
  "rounded-md ${TOGGLE_CLASSES}",
  {
    defaultVariants: {
      size: "md",
      variant: "default",
    },
    variants: {
      size: {
        lg: "h-11 px-4",
        md: "h-9 px-3",
        sm: "h-8 px-2.5",
      },
      variant: {
        default: "",
        outline: "border-input",
      },
    },
  }
);

/** A button that stays on until it is pressed again. */
function Toggle({
  className,
  disabled,
  pressed,
  size = "md",
  variant = "default",
  ...props
}: Omit<React.ComponentProps<typeof TogglePrimitive>, "className" | "defaultPressed" | "pressed" | "render"> &
  VariantProps<typeof toggleVariants> & { className?: string; pressed?: boolean }) {
  const field = useFieldControl();
  return (
    <TogglePrimitive
      className={cn(toggleVariants({ size, variant }), className)}
      defaultPressed={pressed}
      disabled={disabled || field?.disabled}
      render={<button data-slot="root" type="button" />}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };
`;

const TOGGLE_GROUP = `import { ToggleGroup as ToggleGroupPrimitive, Toggle as TogglePrimitive } from "@ui-sdk/react/toggle";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";
import { type Item, itemsOf } from "@/lib/items";

const toggleGroupVariants = cva("flex w-fit max-w-full gap-0.5 rounded-md border border-input p-0.5", {
  defaultVariants: {
    orientation: "horizontal",
  },
  variants: {
    orientation: {
      horizontal: "flex-row",
      vertical: "flex-col",
    },
  },
});

const toggleGroupItemVariants = cva(
  "rounded-sm ${TOGGLE_CLASSES}",
  {
    defaultVariants: {
      size: "md",
    },
    variants: {
      size: {
        lg: "h-9.5 px-4",
        md: "h-7.5 px-3",
        sm: "h-6.5 px-2.5",
      },
    },
  }
);

/** Toggles in one box under an optional label, one on at a time or several (\`multiple\`). */
function ToggleGroup({
  className,
  disabled,
  items = [],
  label,
  multiple = false,
  onValueChange,
  orientation = "horizontal",
  size = "md",
  value = [],
}: {
  className?: string;
  disabled?: boolean;
  items?: readonly Item[] | string;
  label?: string;
  multiple?: boolean;
  onValueChange?: (value: string[]) => void;
  value?: readonly Item[] | string;
} & VariantProps<typeof toggleGroupVariants> &
  VariantProps<typeof toggleGroupItemVariants>) {
  const { disabled: off, labelId, labelledBy } = useInField(label);
  const options = itemsOf(items);
  const on = itemsOf(value)
    .map((item) => item.label)
    .filter((asked) => options.some((option) => option.label === asked));
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      ${GROUP_LABEL}
      <ToggleGroupPrimitive
        aria-label={labelledBy ? undefined : "Options"}
        aria-labelledby={labelledBy}
        className={toggleGroupVariants({ orientation })}
        data-slot="toggle-group"
        defaultValue={multiple ? on : on.slice(0, 1)}
        disabled={disabled || off}
        multiple={multiple}
        onValueChange={(next) => onValueChange?.([...next])}
        orientation={orientation ?? "horizontal"}
      >
        {options.map((item) => (
          <TogglePrimitive
            className={toggleGroupItemVariants({ size })}
            key={item.label}
            render={<button data-slot="toggle-group-item" type="button" />}
            value={item.label}
          >
            {item.label}
          </TogglePrimitive>
        ))}
      </ToggleGroupPrimitive>
    </div>
  );
}

export { ToggleGroup, toggleGroupItemVariants, toggleGroupVariants };
`;

const SEGMENTED_CONTROL = `import {
  SegmentedControlItem,
  SegmentedControl as SegmentedControlPrimitive,
} from "@ui-sdk/react/segmented-control";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";
import { type Item, itemsOf } from "@/lib/items";

const segmentedControlItemVariants = cva(
  "inline-flex min-w-max flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm border border-transparent bg-transparent font-medium text-foreground text-sm outline-none transition-[background-color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35 data-checked:bg-background data-checked:shadow-sm data-disabled:cursor-not-allowed data-disabled:opacity-50",
  {
    defaultVariants: {
      size: "md",
    },
    variants: {
      size: {
        lg: "h-10 px-4",
        md: "h-8 px-3",
        sm: "h-7 px-2.5",
      },
    },
  }
);

/** One choice among a few short options side by side, the first until another is picked. */
function SegmentedControl({
  className,
  disabled,
  items = [],
  label,
  onValueChange,
  size = "md",
  value,
}: {
  className?: string;
  disabled?: boolean;
  items?: readonly Item[] | string;
  label?: string;
  onValueChange?: (value: string) => void;
  value?: string;
} & VariantProps<typeof segmentedControlItemVariants>) {
  const { labelId, labelledBy } = useInField(label);
  const options = itemsOf(items);
  const picked = options.find((option) => option.label === value) ?? options[0];
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      ${GROUP_LABEL}
      <SegmentedControlPrimitive
        aria-label={labelledBy ? undefined : "Options"}
        aria-labelledby={labelledBy}
        className="relative flex gap-0.5 rounded-md bg-muted p-0.5"
        data-slot="segmented-control"
        defaultValue={picked?.label}
        disabled={disabled}
        onValueChange={(next) => next !== null && onValueChange?.(next)}
      >
        {options.map((item) => (
          <SegmentedControlItem
            className={segmentedControlItemVariants({ size })}
            data-slot="segmented-control-item"
            key={item.label}
            value={item.label}
          >
            {item.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControlPrimitive>
    </div>
  );
}

export { SegmentedControl, segmentedControlItemVariants };
`;

const SLIDER = `import {
  SliderControl,
  SliderIndicator,
  Slider as SliderPrimitive,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@ui-sdk/react/slider";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";

/** A number picked along a track, its label and its value (\`showValue\`) above it. */
function Slider({
  className,
  disabled,
  label,
  max = 100,
  min = 0,
  onValueChange,
  showValue = false,
  step = 1,
  value,
}: {
  className?: string;
  disabled?: boolean;
  label?: string;
  max?: number;
  min?: number;
  onValueChange?: (value: number) => void;
  showValue?: boolean;
  step?: number;
  value?: number;
}) {
  const { labelId, labelledBy } = useInField(label);
  return (
    <SliderPrimitive
      className={cn("flex min-w-0 flex-col gap-2", className)}
      defaultValue={value ?? min}
      disabled={disabled}
      max={max}
      min={min}
      onValueChange={(next) => onValueChange?.(next)}
      render={<div data-slot="root" />}
      step={step}
      thumbAlignment="edge"
    >
      {label || showValue ? (
        <div className="flex items-baseline justify-between gap-2">
          ${GROUP_LABEL}
          {showValue ? (
            <SliderValue
              className="ms-auto text-muted-foreground text-sm leading-tight tabular-nums"
              data-slot="slider-value"
            />
          ) : null}
        </div>
      ) : null}
      <SliderControl
        className="relative flex h-6 cursor-pointer items-center data-disabled:cursor-not-allowed data-disabled:opacity-50"
        data-slot="slider-control"
      >
        <SliderTrack className="h-1.5 min-w-0 flex-[1_1_10rem] rounded-full bg-input" data-slot="slider-track">
          <SliderIndicator className="rounded-full bg-primary" data-slot="slider-indicator" />
        </SliderTrack>
        <SliderThumb
          aria-label={labelledBy ? undefined : "Value"}
          aria-labelledby={labelledBy}
          className="size-5 rounded-full border border-primary bg-background shadow-sm has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/35"
          data-slot="slider-thumb"
        />
      </SliderControl>
    </SliderPrimitive>
  );
}

export { Slider };
`;

const RATING = `import { RatingItem, Rating as RatingPrimitive } from "@ui-sdk/react/rating";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";

const ratingItemVariants = cva(
  "relative block shrink-0 rounded-sm p-1 text-muted-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/35 data-disabled:opacity-50 [&_button:disabled]:cursor-not-allowed [&_button]:cursor-pointer [&_button]:outline-none",
  {
    defaultVariants: {
      size: "md",
    },
    variants: {
      size: {
        lg: "size-9",
        md: "size-7",
        sm: "size-6",
      },
    },
  }
);

function Star({ filled = false }: { filled?: boolean }) {
  return (
    <svg aria-hidden="true" className="block size-full" viewBox="0 0 24 24">
      <path
        d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.2-5.9 3.2 1.2-6.5L2.5 9.4l6.6-.9z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth={2}
      />
    </svg>
  );
}

/** A score in stars, whole or by \`halves\`; \`readOnly\`, it shows one given. */
function Rating({
  className,
  disabled,
  halves = false,
  label,
  max = 5,
  onValueChange,
  readOnly = false,
  size = "md",
  value,
}: {
  className?: string;
  disabled?: boolean;
  halves?: boolean;
  label?: string;
  max?: number;
  onValueChange?: (value: number | null) => void;
  readOnly?: boolean;
  value?: number;
} & VariantProps<typeof ratingItemVariants>) {
  const { id, labelId, labelledBy } = useInField(label);
  const step = halves ? 0.5 : 1;
  // A score that is shown is drawn as it is (an average); one to be given is one a person can give.
  const score = readOnly ? value : Math.round((value ?? 0) / step) * step;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      ${GROUP_LABEL}
      <RatingPrimitive
        // Read-only, it is a picture named by its score: read after its label.
        aria-label={labelledBy || readOnly ? undefined : "Rating"}
        aria-labelledby={readOnly ? undefined : labelledBy}
        className="flex w-fit"
        data-slot="rating"
        defaultValue={score || null}
        disabled={disabled}
        id={id}
        max={max}
        onValueChange={(next) => onValueChange?.(next)}
        readOnly={readOnly}
        render={readOnly && labelledBy ? <div aria-labelledby={\`\${labelledBy} \${id}\`} /> : undefined}
        step={step}
      >
        <RatingItem className={ratingItemVariants({ size })} data-slot="rating-item">
          <Star />
          {/* The star again, filled from its start as far as the score reaches it. */}
          <span
            className="absolute inset-0 p-[inherit] text-primary [clip-path:inset(0_calc((1-var(--rating-fill))*100%)_0_0)]"
            data-slot="rating-fill"
          >
            <Star filled />
          </span>
        </RatingItem>
      </RatingPrimitive>
    </div>
  );
}

export { Rating, ratingItemVariants };
`;

/** The family's sources, by component. */
export const CHOICES_STARTERS: Readonly<Record<string, string>> = {
  Checkbox: CHECKBOX,
  RadioGroup: RADIO_GROUP,
  Rating: RATING,
  SegmentedControl: SEGMENTED_CONTROL,
  Slider: SLIDER,
  Switch: SWITCH,
  Toggle: TOGGLE,
  ToggleGroup: TOGGLE_GROUP,
};
