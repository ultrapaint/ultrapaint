import type { ComponentProps, ReactNode } from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { CutText } from "./cut-text.tsx";

export interface SelectOption {
  /** Muted second line in the list, e.g. the route the option links to. */
  description?: string;
  /** Options with the same group are listed together under its name, in first-seen order. */
  group?: string;
  label: string;
  preview?: ReactNode;
  value: string;
}

/** The options under their groups, the groups in the order they first appear. */
const groupsOf = (options: readonly SelectOption[]) => {
  const groups = new Map<string, SelectOption[]>();
  for (const o of options) {
    const key = o.group ?? "";
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  return [...groups];
};

const Item = ({ option: o }: { option: SelectOption }) => (
  <SelectItem label={o.label} value={o.value}>
    {o.preview}
    {o.description ? (
      <span className="flex flex-col">
        <span>{o.label}</span>
        <span className="font-body-small text-muted-foreground">
          {o.description}
        </span>
      </span>
    ) : (
      o.label
    )}
  </SelectItem>
);

/**
 * A select drawn from its options, flat or grouped. What else it is given is its trigger's, so a
 * tooltip can be put on it.
 */
export const OptionSelect = ({
  value,
  onChange,
  options,
  placeholder = "—",
  size = "default",
  className,
  disabled,
  hint,
  ...trigger
}: Omit<
  ComponentProps<typeof SelectTrigger>,
  "children" | "className" | "disabled" | "onChange" | "size" | "value"
> & {
  value: string | null;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  size?: "sm" | "default";
  className?: string;
  disabled?: boolean;
  /** Muted text at the end of the trigger, e.g. where the current value comes from. */
  hint?: string;
}) => {
  const onValueChange = (v: string | null) => {
    if (v !== null) {
      onChange(v);
    }
  };
  return (
    <Select<string>
      disabled={disabled}
      // In the list's order, known before the list opens: a letter typed on the closed trigger
      // finds its option, and the closed lists of a panel stay out of the page.
      items={groupsOf(options).flatMap(([, items]) => items)}
      onValueChange={onValueChange}
      value={value}
    >
      <SelectTrigger
        className={cn("w-full min-w-0", className)}
        size={size}
        {...trigger}
      >
        <SelectValue className="truncate">
          {options.find((o) => o.value === value)?.label ?? placeholder}
        </SelectValue>
        {hint ? (
          <CutText className="min-w-0 max-w-[55%] shrink truncate font-body-small text-muted-foreground">
            {hint}
          </CutText>
        ) : null}
      </SelectTrigger>
      <SelectContent className="w-auto min-w-[max(8rem,var(--anchor-width))]">
        {options.some((o) => o.group)
          ? groupsOf(options).map(([name, items]) => (
              <SelectGroup key={name}>
                {name ? <SelectGroupLabel>{name}</SelectGroupLabel> : null}
                {items.map((o) => (
                  <Item key={o.value} option={o} />
                ))}
              </SelectGroup>
            ))
          : options.map((o) => <Item key={o.value} option={o} />)}
      </SelectContent>
    </Select>
  );
};
