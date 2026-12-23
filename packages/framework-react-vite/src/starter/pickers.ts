import {
  CHECK_ICON,
  CHEVRON_ICON,
  END_BUTTON,
  fieldVariants,
  GROUP_LABEL,
  LIST_ITEM,
  LIST_POPUP,
  POINTING_LABEL,
} from "./kit.ts";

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
        className="${LIST_POPUP}"
        render={<div data-slot="select-popup" />}
        sideOffset={6}
      >
        <SelectList>
          {options.map((option) => (
            <SelectItem
              className="${LIST_ITEM} pl-7"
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

const COMBOBOX = `import {
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxItemText,
  ComboboxList,
  Combobox as ComboboxPrimitive,
  ComboboxTrigger,
} from "@ui-sdk/react/combobox";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";
import { type Item, itemsOf } from "@/lib/items";
import { overlayContainer } from "@/lib/overlay";

${fieldVariants("combobox")}

/** A choice of one among a list long enough to search: typing leaves the items that match. */
function Combobox({
  "aria-label": ariaLabel,
  className,
  disabled,
  empty = "No results",
  invalid,
  items = [],
  label,
  name,
  onValueChange,
  open,
  placeholder,
  size = "md",
  value,
}: {
  /** What a field that no label names is called; its placeholder when not given. */
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  /** What the list says when nothing matches. */
  empty?: string;
  invalid?: boolean;
  items?: readonly Item[] | string;
  label?: string;
  name?: string;
  onValueChange?: (value: string | null) => void;
  open?: boolean;
  placeholder?: string;
  value?: string;
} & VariantProps<typeof comboboxVariants>) {
  const { id, labelId, labelledBy } = useInField(label);
  return (
    <ComboboxPrimitive
      container={overlayContainer()}
      defaultOpen={open}
      defaultValue={value || null}
      disabled={disabled}
      name={name}
      onValueChange={(next) => onValueChange?.(next)}
    >
      <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
        ${POINTING_LABEL}
        <div className="relative flex min-w-0 flex-col">
          <ComboboxInput
            aria-invalid={invalid || undefined}
            aria-label={ariaLabel ?? (labelledBy ? undefined : placeholder || "Search")}
            aria-labelledby={labelledBy}
            className={cn(comboboxVariants({ size }), "pe-9")}
            data-slot="combobox-input"
            id={id}
            placeholder={placeholder}
          />
          <ComboboxTrigger aria-label="Show the list" className="${END_BUTTON} end-1.5" data-slot="combobox-trigger">
            ${CHEVRON_ICON}
          </ComboboxTrigger>
        </div>
      </div>
      <ComboboxContent
        align="start"
        className="${LIST_POPUP}"
        render={<div data-slot="combobox-popup" />}
        sideOffset={6}
      >
        <ComboboxList>
          {itemsOf(items).map((option) => (
            <ComboboxItem className="${LIST_ITEM} pl-7" data-slot="combobox-item" key={option.label} value={option.label}>
              <ComboboxItemIndicator className="absolute left-2 flex" data-slot="combobox-item-indicator">
                ${CHECK_ICON}
              </ComboboxItemIndicator>
              <ComboboxItemText>{option.label}</ComboboxItemText>
            </ComboboxItem>
          ))}
        </ComboboxList>
        <ComboboxEmpty className="px-2 py-1.5 text-muted-foreground empty:hidden" data-slot="combobox-empty">
          {empty}
        </ComboboxEmpty>
      </ComboboxContent>
    </ComboboxPrimitive>
  );
}

export { Combobox, comboboxVariants };
`;

const AUTOCOMPLETE = `import {
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteItemText,
  AutocompleteList,
  Autocomplete as AutocompletePrimitive,
} from "@ui-sdk/react/autocomplete";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";
import { type Item, itemsOf } from "@/lib/items";
import { overlayContainer } from "@/lib/overlay";

${fieldVariants("autocomplete")}

/** A text field that suggests what to type; any other text is a value too. */
function Autocomplete({
  "aria-label": ariaLabel,
  className,
  disabled,
  invalid,
  items = [],
  label,
  name,
  onValueChange,
  open,
  placeholder,
  size = "md",
  value,
}: {
  /** What a field that no label names is called; its placeholder when not given. */
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  invalid?: boolean;
  items?: readonly Item[] | string;
  label?: string;
  name?: string;
  onValueChange?: (value: string) => void;
  open?: boolean;
  placeholder?: string;
  value?: string;
} & VariantProps<typeof autocompleteVariants>) {
  const { id, labelId, labelledBy } = useInField(label);
  return (
    <AutocompletePrimitive
      container={overlayContainer()}
      defaultOpen={open}
      defaultValue={value}
      disabled={disabled}
      name={name}
      onValueChange={(next) => onValueChange?.(next)}
    >
      <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
        ${POINTING_LABEL}
        <AutocompleteInput
          aria-invalid={invalid || undefined}
          aria-label={ariaLabel ?? (labelledBy ? undefined : placeholder || "Search")}
          aria-labelledby={labelledBy}
          className={autocompleteVariants({ size })}
          data-slot="autocomplete-input"
          id={id}
          placeholder={placeholder}
        />
      </div>
      <AutocompleteContent
        align="start"
        className="${LIST_POPUP}"
        render={<div data-slot="autocomplete-popup" />}
        sideOffset={6}
      >
        <AutocompleteList>
          {itemsOf(items).map((option) => (
            <AutocompleteItem className="${LIST_ITEM} pl-2" data-slot="autocomplete-item" key={option.label} value={option.label}>
              <AutocompleteItemText>{option.label}</AutocompleteItemText>
            </AutocompleteItem>
          ))}
        </AutocompleteList>
      </AutocompleteContent>
    </AutocompletePrimitive>
  );
}

export { Autocomplete, autocompleteVariants };
`;

const LISTBOX = `import { ListboxItem, ListboxItemIndicator, Listbox as ListboxPrimitive } from "@ui-sdk/react/listbox";
import { cn } from "@/lib/cn";
import { useInField } from "@/lib/field";
import { type Item, itemsOf } from "@/lib/items";

/** A list always in view to pick one item from, or several (\`multiple\`). */
function Listbox({
  "aria-label": ariaLabel,
  className,
  disabled,
  items = [],
  label,
  multiple = false,
  onValueChange,
  value = [],
}: {
  /** What a list that no label names is called; "Options" when not given. */
  "aria-label"?: string;
  className?: string;
  disabled?: boolean;
  items?: readonly Item[] | string;
  label?: string;
  multiple?: boolean;
  /** What is picked, in one list whether one or several can be. */
  onValueChange?: (value: string[]) => void;
  value?: readonly Item[] | string;
}) {
  const { labelId, labelledBy } = useInField(label);
  const picked = itemsOf(value).map((item) => item.label);
  const shared = {
    "aria-label": ariaLabel ?? (labelledBy ? undefined : "Options"),
    "aria-labelledby": labelledBy,
    children: itemsOf(items).map((option) => (
      <ListboxItem
        className="${LIST_ITEM} pl-7 data-disabled:cursor-not-allowed data-disabled:opacity-50"
        data-slot="listbox-item"
        key={option.label}
        value={option.label}
      >
        <ListboxItemIndicator className="absolute left-2 flex" data-slot="listbox-item-indicator">
          ${CHECK_ICON}
        </ListboxItemIndicator>
        {option.label}
      </ListboxItem>
    )),
    className: "min-w-0 overflow-auto rounded-md border border-input p-1 text-sm outline-none transition-[border-color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35",
    disabled,
    virtualFocus: true,
  };
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)} data-slot="root">
      ${GROUP_LABEL}
      {multiple ? (
        <ListboxPrimitive
          {...shared}
          data-slot="listbox"
          defaultValue={picked}
          multiple
          onValueChange={(next) => onValueChange?.([...next])}
        />
      ) : (
        <ListboxPrimitive
          {...shared}
          data-slot="listbox"
          defaultValue={picked[0] ?? null}
          onValueChange={(next) => onValueChange?.(next === null ? [] : [next])}
        />
      )}
    </div>
  );
}

export { Listbox };
`;

/** The family's sources, by component. */
export const PICKERS_STARTERS: Readonly<Record<string, string>> = {
  Autocomplete: AUTOCOMPLETE,
  Combobox: COMBOBOX,
  Listbox: LISTBOX,
  Select: SELECT,
};
