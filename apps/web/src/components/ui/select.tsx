import {
  SelectContent as ContentPrimitive,
  SelectGroupLabel as GroupLabelPrimitive,
  SelectGroup as GroupPrimitive,
  SelectItemIndicator as ItemIndicatorPrimitive,
  SelectItem as ItemPrimitive,
  SelectItemText as ItemTextPrimitive,
  SelectList as ListPrimitive,
  Select as RootPrimitive,
  SelectScrollDownArrow as ScrollDownArrowPrimitive,
  SelectScrollUpArrow as ScrollUpArrowPrimitive,
  SelectSeparator as SeparatorPrimitive,
  SelectTrigger as TriggerPrimitive,
  SelectValue as ValuePrimitive,
} from "@ui-sdk/react/select";
import { CheckIcon, ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { isNothing } from "@/lib/shared-value";
import { quietTrigger, trayTrigger } from "../composer-style.ts";
import { CutText } from "../cut-text.tsx";
import { buttonVariants } from "./button.tsx";
import { useDense } from "./density.ts";
import { overlayContainer, WINDOW_EDGE } from "./overlay-container.ts";
import type { Styled } from "./styled.ts";

const Select: typeof RootPrimitive = (props) => (
  <RootPrimitive container={overlayContainer()} {...props} />
);

function SelectGroup({ className, ...props }: Styled<typeof GroupPrimitive>) {
  return (
    <GroupPrimitive className={cn("scroll-my-1 p-1", className)} {...props} />
  );
}

function SelectValue({ className, ...props }: Styled<typeof ValuePrimitive>) {
  return (
    <ValuePrimitive
      className={cn("flex flex-1 text-left", className)}
      {...props}
    />
  );
}

/**
 * The trigger's look: an outline, as something is chosen here, where a fill says something is typed.
 * For a select, and for a control that opens something else as a select would (a popover).
 */
const selectTriggerClass =
  "flex h-control w-fit items-center justify-between gap-1.5 whitespace-nowrap rounded-md border bg-transparent px-2 py-1.5 font-field outline-none transition-colors hover:border-input-hover focus-visible:border-ring focus-visible:ring-(length:--field-ring) focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:aria-invalid:ring-destructive/40 [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:pointer-events-none [&_svg]:shrink-0";

/** How a select is drawn: a field, or one of the two a composer's row of text and its tray hold. */
type SelectLook = "field" | "quiet" | "tray";

const TRIGGER_LOOKS: Record<SelectLook, string> = {
  field: selectTriggerClass,
  quiet: cn(buttonVariants({ variant: "ghost" }), quietTrigger),
  tray: cn(buttonVariants({ variant: "ghost" }), trayTrigger),
};

function SelectTrigger({
  className,
  look = "field",
  size = "default",
  children,
  ...props
}: Styled<typeof TriggerPrimitive> & {
  look?: SelectLook;
  /** A field's height, and the text that goes with it. */
  size?: "sm" | "default";
}) {
  return (
    <TriggerPrimitive
      className={cn(
        TRIGGER_LOOKS[look],
        size === "sm" && "h-control-sm font-body-small",
        className
      )}
      {...props}
    >
      {children}
      <ChevronDownIcon
        aria-hidden
        className="pointer-events-none size-3.5 text-muted-foreground"
        data-icon="inline-end"
      />
    </TriggerPrimitive>
  );
}

/**
 * An arrow starts hidden, and ui-sdk shows it once there is more to scroll to: the list is laid
 * over its trigger from its first measure, which an arrow shown for nothing would push down.
 */
const scrollArrowClass =
  "z-10 flex w-full shrink-0 cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-3.5";

function SelectContent({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  align = "center",
  alignItemWithTrigger = true,
  ...props
}: Styled<typeof ContentPrimitive>) {
  const dense = useDense();
  return (
    <ContentPrimitive
      align={align}
      alignItemWithTrigger={alignItemWithTrigger}
      className={cn(
        dense,
        "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:fade-in-0 data-open:zoom-in-95 data-closed:fade-out-0 data-closed:zoom-out-95 relative flex max-h-(--available-height) w-(--anchor-width) min-w-32 origin-(--transform-origin) flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-overlay ring-1 ring-border transition-none duration-150 ease-enter data-[align-trigger=true]:animate-none data-closed:animate-out data-open:animate-in",
        className
      )}
      collisionPadding={WINDOW_EDGE}
      data-align-trigger={alignItemWithTrigger}
      side={side}
      sideOffset={sideOffset}
      {...props}
    >
      <ScrollUpArrowPrimitive className={scrollArrowClass} hidden>
        <ChevronUpIcon />
      </ScrollUpArrowPrimitive>
      <ListPrimitive className="min-h-0 overflow-y-auto overflow-x-hidden outline-none">
        {children}
      </ListPrimitive>
      <ScrollDownArrowPrimitive className={scrollArrowClass} hidden>
        <ChevronDownIcon />
      </ScrollDownArrowPrimitive>
    </ContentPrimitive>
  );
}

function SelectGroupLabel({
  className,
  ...props
}: Styled<typeof GroupLabelPrimitive>) {
  return (
    <GroupLabelPrimitive
      className={cn(
        "px-2 pt-2 pb-1 font-body-small text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

function SelectItem({
  className,
  children,
  ...props
}: Styled<typeof ItemPrimitive>) {
  return (
    <ItemPrimitive
      className={cn(
        "relative flex min-h-row w-full cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1 font-field outline-hidden focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:pointer-events-none [&_svg]:shrink-0 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        className
      )}
      {...props}
    >
      <ItemTextPrimitive className="flex flex-1 shrink-0 gap-2 whitespace-nowrap">
        {children}
      </ItemTextPrimitive>
      <ItemIndicatorPrimitive className="pointer-events-none absolute right-2 flex items-center justify-center">
        <CheckIcon className="pointer-events-none" />
      </ItemIndicatorPrimitive>
    </ItemPrimitive>
  );
}

function SelectSeparator({
  className,
  ...props
}: Styled<typeof SeparatorPrimitive>) {
  return (
    <SeparatorPrimitive
      className={cn("pointer-events-none -mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

interface SelectOption {
  /** Muted second line in the list, e.g. the route the option links to. */
  description?: string;
  /** Options with the same group are listed together under its name, in first-seen order. */
  group?: string;
  label: string;
  preview?: ReactNode;
  /** Nothing is set while it is chosen ("None"): the field shows it a step quieter than a value. */
  unset?: boolean;
  value: string;
}

/** An entry after the options that does something rather than being chosen: "Choose a folder…". */
interface SelectAction {
  label: string;
  run: () => unknown;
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

const Option = ({ option: o }: { option: SelectOption }) => (
  <SelectItem label={o.label} value={o.value}>
    {o.preview}
    {o.description ? (
      <span className="flex min-w-0 flex-col">
        <span>{o.label}</span>
        <span className="whitespace-normal font-body-small text-muted-foreground">
          {o.description}
        </span>
      </span>
    ) : (
      o.label
    )}
  </SelectItem>
);

const Options = ({ options }: { options: readonly SelectOption[] }) =>
  options.some((o) => o.group)
    ? groupsOf(options).map(([name, items]) => (
        <SelectGroup key={name}>
          {/* A group of one named as its group ("Codex" alone) says it once. */}
          {name && !(items.length === 1 && items[0]?.label === name) ? (
            <SelectGroupLabel>{name}</SelectGroupLabel>
          ) : null}
          {items.map((o) => (
            <Option key={o.value} option={o} />
          ))}
        </SelectGroup>
      ))
    : options.map((o) => <Option key={o.value} option={o} />);

const actionValue = (label: string) => `action:${label}`;

/** The list's box: a field's is over its field, a composer's under its name and value. */
const CONTENT_LOOKS: Record<SelectLook, string> = {
  field: "w-auto min-w-[max(8rem,var(--anchor-width))]",
  quiet: "w-60",
  tray: "w-auto min-w-32",
};

/** What names a select for a screen reader: `id` is the one a label's `htmlFor` points at. */
type SelectName = { "aria-label": string } | { id: string } | { name: string };

/**
 * A select drawn from its options, flat or grouped. What else it is given is its trigger's, so a
 * tooltip can be put on it.
 */
function OptionSelect<T extends string = string>({
  actions = [],
  align,
  className,
  disabled,
  finalFocus,
  hint,
  icon,
  look = "field",
  name,
  onChange,
  options,
  placeholder = "—",
  value,
  ...trigger
}: Omit<
  ComponentProps<typeof SelectTrigger>,
  "children" | "disabled" | "onChange" | "value"
> & {
  actions?: readonly SelectAction[];
  /** Where a list under its trigger lines up with it: `end` for one at its row's end. */
  align?: "start" | "end";
  disabled?: boolean;
  /** Where the focus goes when the list closes, when not to the trigger. */
  finalFocus?: ComponentProps<typeof SelectContent>["finalFocus"];
  /** Muted text at the end of the trigger, e.g. where the current value comes from. */
  hint?: string;
  icon?: ReactNode;
  /** What it chooses, where no label names it: read before the value, and drawn before it in a tray. */
  name?: string;
  onChange: (value: T) => void;
  options: readonly (SelectOption & { value: T })[];
  placeholder?: string;
  value: T | null;
} & SelectName) {
  const option = options.find((o) => o.value === value);
  const chosen = option?.label;
  const overField = look === "field";
  const onValueChange = (next: string | null) => {
    const action = actions.find((a) => actionValue(a.label) === next);
    if (action) {
      action.run();
    } else if (next !== null) {
      onChange(next as T);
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
        aria-label={name && `${name}: ${chosen ?? "none"}`}
        className={cn(overField && "w-full min-w-0", className)}
        look={look}
        {...trigger}
      >
        {icon}
        {look === "tray" ? name : null}
        <SelectValue
          className={cn(
            "truncate",
            !overField && "block min-w-0",
            look === "tray" && "text-foreground",
            overField &&
              (option === undefined || option.unset) &&
              (isNothing(chosen ?? placeholder)
                ? "text-muted-foreground"
                : "text-base-foreground")
          )}
        >
          {chosen ?? placeholder}
        </SelectValue>
        {hint ? (
          <CutText
            className={
              overField
                ? "min-w-0 max-w-[55%] shrink truncate font-body-small text-muted-foreground"
                : "@max-sm:hidden shrink-0"
            }
          >
            {hint}
          </CutText>
        ) : null}
      </SelectTrigger>
      <SelectContent
        align={align ?? (overField ? "center" : "start")}
        alignItemWithTrigger={overField}
        className={cn(
          CONTENT_LOOKS[look],
          look === "tray" && options.some((o) => o.description) && "w-64"
        )}
        finalFocus={finalFocus}
      >
        <Options options={options} />
        {actions.length > 0 ? (
          <>
            <SelectSeparator />
            <SelectGroup>
              {actions.map((a) => (
                <SelectItem key={a.label} value={actionValue(a.label)}>
                  {a.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </>
        ) : null}
      </SelectContent>
    </Select>
  );
}

export {
  OptionSelect,
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  type SelectOption,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
  selectTriggerClass,
};
