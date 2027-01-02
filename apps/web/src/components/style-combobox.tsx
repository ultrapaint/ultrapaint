import { ChevronDownIcon } from "lucide-react";
import type * as React from "react";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  Combobox,
  ComboboxCell,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  createComboboxController,
} from "@/components/ui/combobox";
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { isNothing } from "../lib/shared-value.ts";
import { splitPalettes } from "../lib/token-options.tsx";
import {
  ColorTabs,
  itemsOnTab,
  useColorTabs,
  useTabThroughList,
} from "./color-tabs.tsx";
import { CutText } from "./cut-text.tsx";
import { useFieldName } from "./field-name.tsx";

export interface StyleOption {
  /** One muted fact after the label that the label does not say: the size a step comes to. */
  description?: string;
  /** What the option is of, `Semantic`: searched, and told by a line where the next one begins. */
  group?: string;
  /** Its value is the editor's own (Clear's), so the list neither shows it nor searches it. */
  internal?: boolean;
  /** Other words that find it, never shown. */
  keywords?: string;
  label: string;
  preview?: React.ReactNode;
  /**
   * The palette's shade the option is (`blue-600` of Blue at 600), drawn as a swatch in its
   * palette's row while nothing is typed.
   */
  shade?: PaletteShade;
  /** A usual value, offered while the design system has none of its own: it is outside the system. */
  usual?: boolean;
  /** The value the option sets, e.g. `$color-primary` or `16`. */
  value: string;
}

/** A colour option's place in its palette: the palette, the step, and the colour its swatch is. */
export interface PaletteShade {
  readonly color: string;
  readonly palette: string;
  readonly step: number;
}

interface Item extends StyleOption {
  /** Built from the query rather than taken from the design system's options. */
  custom?: boolean;
  /** A palette's place at a step it has no shade at: kept, unseen, so the steps line up. */
  empty?: boolean;
  /** A way onto the design system for the value outside it, drawn at the top (ADR 0013). */
  way?: "nearest" | "new";
}

/** The nearest token to a value outside the design system, as its list offers it (ADR 0013). */
export interface NearestRow {
  /** What it is called: `primary`, `spacing-4.5`. */
  readonly name: string;
  /** What picking it sets, as an option's value does. */
  readonly value: string;
}

/** What New token from this value… picks, which no field takes as a value. */
const NEW_TOKEN = "__newToken";

/**
 * The ways onto the design system the list starts with while nothing is typed and the value is
 * outside it: Use nearest, when a token is near, then New token from this value….
 */
export const waysFor = (
  nearest: NearestRow | null,
  newToken: boolean
): Item[] => [
  ...(nearest
    ? [
        {
          description: nearest.name,
          label: "Use nearest",
          value: nearest.value,
          way: "nearest" as const,
        },
      ]
    : []),
  ...(newToken
    ? [
        {
          internal: true,
          label: "New token from this value…",
          value: NEW_TOKEN,
          way: "new" as const,
        },
      ]
    : []),
];

export const ArbitraryDot = ({ className }: { className?: string }) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <span
          aria-label="Outside the design system"
          className={cn("size-1 shrink-0 rounded-full bg-warning", className)}
          role="img"
        />
      }
    />
    <TooltipContent>Outside the design system</TooltipContent>
  </Tooltip>
);

/**
 * The field's group, named by its title, which the system tooltip shows over it. The tooltip is
 * there with or without a title, so a title that comes or goes never mounts the field again.
 */
const NamedGroup = ({
  children,
  title,
}: {
  children: React.ReactElement<React.HTMLAttributes<HTMLElement>>;
  title: string | undefined;
}) => (
  <Tooltip>
    <TooltipTrigger render={children} />
    {title ? <TooltipContent>{title}</TooltipContent> : null}
  </Tooltip>
);

/** What an empty list says: what to type, or that what was typed is no value. */
const emptyText = (typed: boolean, query: string) => {
  if (!typed) {
    return "No values match";
  }
  return query ? "Not a value this field takes" : "Type a value";
};

/** Whether a query finds an option: by what it shows, its value, its group or its other words. */
export const matches = (o: StyleOption, q: string) =>
  [o.label, o.internal ? "" : o.value, o.description, o.group, o.keywords]
    .join(" ")
    .toLowerCase()
    .includes(q);

/** The one muted fact after an option's label, left out where the label already says it. */
export const hintOf = (o: StyleOption): string | undefined =>
  o.description === o.label ? undefined : o.description;

/**
 * The list for a query: the options it finds, and the value it types, when it can be one: first
 * when it is an option, else last. A field that writes its values itself (`textOf`) offers no
 * tokens, only a few of its numbers, so there the number typed is always first: `5` is 5%, not the
 * 75% its digit is found in. An internal value typed is neither an option found nor a value of its
 * own.
 */
export const itemsFor = (
  options: readonly StyleOption[],
  query: string,
  custom?: (query: string) => string | null,
  textOf?: (value: string) => string
): Item[] => {
  const typed = query.trim();
  const q = typed.toLowerCase();
  const found: Item[] = q ? options.filter((o) => matches(o, q)) : [...options];
  const value = q && custom ? custom(typed) : null;
  if (!value || options.some((o) => o.internal && o.value === value)) {
    return found;
  }
  const known = options.find((o) => o.value === value);
  if (known) {
    return [known, ...found.filter((o) => o !== known)];
  }
  return textOf
    ? [{ custom: true, label: textOf(value), value }, ...found]
    : // What a sum comes to, where a sum was typed.
      [...found, { custom: true, label: value, value }];
};

interface StyleComboboxProps {
  /** Opens the list as soon as it is drawn: the field was just added, to be given a value. */
  autoOpen?: boolean;
  /** Its value is picked by name, not typed, a font: its chevron shows at rest. */
  byName?: boolean;
  className?: string;
  /** The value currently set, if any. */
  current: string | undefined;
  /** Value for a free-form query, or null when the query can't become one. */
  custom?: (query: string) => string | null;
  disabled?: boolean;
  /** Text shown while closed when `current` is not one of the options, e.g. the computed value. */
  display: string;
  /**
   * Muted text at the end of the field, e.g. where the value comes from. Left out when the value is
   * one of the options, whose label already says it.
   */
  hint?: string;
  leading?: React.ReactNode;
  /**
   * What a screen reader calls it, where the title says more than its name (where its value comes
   * from); its title, else its row's label, when left out.
   */
  name?: string;
  /**
   * The nearest token to the value while it is outside the design system, offered first as Use
   * nearest; asked for when the list opens.
   */
  nearest?: (() => NearestRow | null) | undefined;
  /**
   * Offers New token from this value… while the value is outside the design system; picked, it
   * is told the field, to name the token by.
   */
  onNewToken?: ((field: HTMLElement) => void) | undefined;
  onPick: (cls: string) => void;
  /**
   * The value the list has highlighted while it is open (an option gone through, a value typed),
   * to be drawn before it is picked; null once none is.
   */
  onPreview?: (value: string | null) => void;
  options: readonly StyleOption[];
  /** Whether a value is outside the design system, marked so; none is when it is left out. */
  outside?: (value: string) => boolean;
  /** A colour field's own picker, which its list has a tab for (ADR 0024). */
  picker?: (() => React.ReactNode) | undefined;
  /**
   * What it shows while it is not typed in, where that says more than its value's name: the size a
   * Hug comes to, with the word at the field's end.
   */
  rest?: { readonly hint: string; readonly shown: string } | undefined;
  /**
   * How the field writes a value, where it is not shown as it is saved (`40%` for `0.4`): what is
   * typed is then offered so.
   */
  textOf?: ((value: string) => string) | undefined;
  /** What the system tooltip over it shows: its name, unless `name` says it. */
  title?: string;
  /**
   * What it displays is not a value anyone set: a value in effect (`Auto`) is a step quieter than
   * one set, and a word for nothing (`None`, `Mixed`) one more.
   */
  unset?: boolean;
}

/** How a field became a combobox: focused from the keyboard, or clicked, which opens it. */
type Activation = "focus" | "open";

/**
 * Searchable field over the values a style can take. The list is the design system's options;
 * when the query is none of them, `custom` turns it into a value offered last (`itemsFor` says
 * when first), and marked when it is `outside` the design system, so the defined values stay the
 * easy path.
 *
 * It is drawn as a plain field that looks the same until it is focused or clicked: the inspector
 * shows thirty of them and is drawn again for each selection, and a combobox is costly to set up
 * while only the one in use needs to be one.
 */
export const StyleCombobox = (props: StyleComboboxProps) => {
  const [activated, setActivated] = useState<Activation | null>(
    props.autoOpen ? "open" : null
  );
  const name = useFieldName(props.name ?? props.title);
  return activated ? (
    <ActiveCombobox {...props} activated={activated} name={name} />
  ) : (
    <IdleCombobox {...props} name={name} onActivate={setActivated} />
  );
};

const INPUT_CLASS =
  "min-w-0 flex-1 cursor-default bg-transparent px-2 font-field outline-none placeholder:text-faint-foreground focus:cursor-text disabled:cursor-not-allowed data-set:placeholder:text-foreground data-[unset=nothing]:text-muted-foreground data-[unset=value]:text-base-foreground";
const TRIGGER_CLASS =
  "flex size-5 @max-[11rem]/fields:-mx-0.5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none";
/** The whole field opens its list, so its chevron shows only while it is pointed at or in use. */
const CHEVRON_CLASS =
  "opacity-0 transition-opacity duration-100 group-focus-within/input-group:opacity-100 group-hover/input-group:opacity-100 pointer-coarse:opacity-100";
/** A hint takes the chevron's place at rest, so a short field keeps its room for the value. */
const HINT_CLASS =
  "-mr-6 pr-1 transition-opacity duration-100 group-focus-within/input-group:opacity-0 group-hover/input-group:opacity-0 pointer-coarse:mr-0 pointer-coarse:opacity-100";

/** In a narrow row of the inspector, what stands around the value gives its room to it. */
const GROUP_CLASS =
  "min-w-0 flex-1 has-[>[data-align=inline-start]]:[&>input]:pl-0 @max-[11rem]/fields:has-[>[data-align=inline-end]]:[&>input]:pr-0";
/** What leads a field is centred in a square as high as it, so the values of a column line up. */
const LEADING_CLASS =
  "w-control shrink-0 justify-center gap-0 p-0 font-field has-[>button]:ml-0 @max-[11rem]/fields:w-5";
const TRAILING_CLASS =
  "min-w-0 gap-1 py-0 pr-1 @max-[11rem]/fields:gap-0.5 @max-[11rem]/fields:pr-0.5";

/** What the button that opens a field's list is called, told apart from every other field's. */
const openLabel = (name: string | undefined) =>
  name ? `Open ${name}` : "Open";

/** The field as it looks closed: what it shows, and nothing to set up. */
const IdleCombobox = ({
  className,
  current,
  disabled,
  display,
  hint,
  leading,
  name,
  onActivate,
  options,
  outside,
  byName,
  rest,
  title,
  unset,
}: StyleComboboxProps & { onActivate: (how: Activation) => void }) => {
  const selected = options.find((o) => o.value === current) ?? null;
  const closed = closedAs(selected, { display, hint, rest });
  const open = (e: React.PointerEvent) => {
    if (!disabled && e.button === 0) {
      e.preventDefault();
      onActivate("open");
    }
  };
  return (
    <NamedGroup title={title}>
      <InputGroup aria-label={title} className={cn(GROUP_CLASS, className)}>
        {leading ? (
          <InputGroupAddon className={LEADING_CLASS}>{leading}</InputGroupAddon>
        ) : null}
        <input
          aria-expanded={false}
          aria-haspopup="listbox"
          aria-label={name}
          className={INPUT_CLASS}
          data-name="input-group-control"
          data-unset={unsetMark(unset, closed.shown)}
          disabled={disabled}
          onFocus={() => onActivate("focus")}
          onPointerDown={open}
          placeholder={closed.shown}
          readOnly
          role="combobox"
          value={closed.shown}
        />
        <InputGroupAddon align="inline-end" className={TRAILING_CLASS}>
          <FieldHint hint={closed.hint} yields={!byName} />
          <button
            aria-label={openLabel(name)}
            className={TRIGGER_CLASS}
            disabled={disabled}
            onPointerDown={open}
            tabIndex={-1}
            type="button"
          >
            <FieldEnd
              arbitrary={current ? (outside?.(current) ?? false) : false}
              byName={byName}
            />
          </button>
        </InputGroupAddon>
      </InputGroup>
    </NamedGroup>
  );
};

const focusFieldIn = (group: HTMLElement | null) =>
  group
    ?.querySelector<HTMLInputElement>('[data-name="input-group-control"]')
    ?.focus();

/** Why a list closes when the person goes elsewhere: the next field, the canvas. */
const LEAVING = new Set(["focus-out", "outside-press"]);

/** What an open field holds: a word for nothing set, Default, stays the placeholder. */
const editable = (shown: string, unset: boolean | undefined): string =>
  unset && isNothing(shown) ? "" : shown;

/** Sets what was typed in a field that is left: an option's name or a value, never half a word. */
const setTyped = (
  query: string,
  {
    current,
    custom,
    onPick,
    options,
  }: Pick<StyleComboboxProps, "current" | "custom" | "onPick" | "options">
) => {
  const typed = query.trim();
  if (typed === "") {
    return;
  }
  const known = options.find(
    (o) => !o.internal && o.label.toLowerCase() === typed.toLowerCase()
  );
  const value = known?.value ?? custom?.(typed) ?? null;
  if (value !== null && value !== current) {
    onPick(value);
  }
};

/**
 * Enter or Escape on the open list ends the edit, as in a number's field, and gives the keys back to
 * the canvas. The field is left as the key comes up, once the list has let go of it.
 */
const useEndKeys = (open: boolean) => {
  const ending = useRef<boolean>(false);
  return {
    onKeyDownCapture: (e: React.KeyboardEvent) => {
      ending.current = open && (e.key === "Enter" || e.key === "Escape");
    },
    onKeyUp: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (ending.current && !open) {
        e.currentTarget.blur();
      }
      ending.current = false;
    },
  };
};

/**
 * The muted word at a field's end: what an inherited value resolves to, or that a measured size is
 * the content's. `yields`: it stands where the chevron shows, and gives way to it.
 */
const FieldHint = ({
  hint,
  yields,
}: {
  hint: string | null | undefined;
  yields: boolean;
}) =>
  hint ? (
    <CutText
      className={cn(
        "min-w-0 max-w-24 truncate font-body-small",
        yields && HINT_CLASS
      )}
    >
      {hint}
    </CutText>
  ) : null;

/**
 * `data-unset`: whether what a field nobody set shows is a value in effect or a word for nothing;
 * a field being typed in is read as any other.
 */
const unsetMark = (
  unset: boolean | undefined,
  shown: string,
  typing = false
) => {
  if (!unset || typing) {
    return;
  }
  return isNothing(shown) ? "nothing" : "value";
};

/** `data-set`: a set value stays plain while the open field shows it behind what is typed. */
const setMark = (unset: boolean | undefined) => !unset || undefined;

/** At the field's end: the dot of a value of its own, else the chevron. */
const FieldEnd = ({
  arbitrary,
  byName,
}: {
  arbitrary: boolean;
  byName: boolean | undefined;
}) =>
  arbitrary ? (
    <ArbitraryDot />
  ) : (
    <ChevronDownIcon className={cn("size-3", !byName && CHEVRON_CLASS)} />
  );

/** What a field shows closed, and the muted word at its end. */
const closedAs = (
  selected: StyleOption | null,
  { display, hint, rest }: Pick<StyleComboboxProps, "display" | "hint" | "rest">
) => {
  if (rest) {
    return rest;
  }
  return selected
    ? { hint: null, shown: selected.label }
    : { hint, shown: display };
};

/** The combobox itself, once the field is in use: focused, and open when it was clicked. */
const ActiveCombobox = ({
  activated,
  className,
  current,
  custom,
  disabled,
  display,
  hint,
  leading,
  name,
  nearest,
  onNewToken,
  onPick,
  onPreview,
  options,
  outside,
  byName,
  picker,
  rest,
  textOf,
  title,
  unset,
}: StyleComboboxProps & { activated: Activation }) => {
  const [open, setOpen] = useState(activated === "open");
  const group = useRef<HTMLDivElement>(null);
  // The box the list hangs off, as state: this mounts open, before the ref has its element.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  // It takes the place of the field that was focused or clicked: the focus goes on to it.
  useEffect(() => {
    setBox(group.current);
    focusFieldIn(group.current);
  }, []);
  // Null until something is typed: the open field holds its value, selected, to type over or edit.
  const [typedText, setTypedText] = useState<string | null>(null);
  const query = typedText ?? "";
  const selected = options.find((o) => o.value === current) ?? null;
  const closed = closedAs(selected, { display, hint, rest });
  const arbitrary = current ? (outside?.(current) ?? false) : false;

  const typing = query.trim() !== "";
  const held = editable(closed.shown, unset);
  const ways =
    open && arbitrary && !typing
      ? waysFor(nearest?.() ?? null, onNewToken !== undefined)
      : [];
  // While nothing is typed, a colour field's list is one tab at a time (ADR 0024).
  const { chooseTab, tab, tabs } = useColorTabs({
    options,
    outside: arbitrary,
    picker: picker !== undefined,
    selected,
    typing,
  });
  // Its width and its end hold while a query has the tabs away.
  const isColor = tabs.length > 0;
  const listed = tab
    ? itemsOnTab<Item>(tab, options, ways)
    : [...ways, ...itemsFor(options, query, custom, textOf)];
  const swatches = tab === "palettes" ? swatchGridOf(listed) : null;
  const items = swatches ? swatches.flatMap((row) => row.cells) : listed;
  // The list goes by keys: Use nearest and its token's swatch share a value.
  const itemOf = (key: string | null) =>
    items.find((item) => keyOf(item) === key) ?? null;
  // The item the keyboard or the pointer is on: a swatch is read under the palettes.
  const [highlighted, setHighlighted] = useState<Item | null>(null);
  const [list] = useState(createComboboxController<string>);
  const { intoList, onListKeyDown, popup } = useTabThroughList(() =>
    focusFieldIn(group.current)
  );
  /**
   * The arrow keys go through the palettes by row and step, which the list's own cannot: to it
   * the swatches are items one after another.
   */
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (open && intoList(e)) {
      return;
    }
    // Nothing typed and nothing chosen: Enter keeps the value and is done with the field.
    if (e.key === "Enter" && open && typedText === null && !highlighted) {
      setOpen(false);
      e.currentTarget.blur();
      return;
    }
    const next =
      swatches && highlighted && goneTo(swatches, highlighted, e.key);
    if (next && list.highlight(keyOf(next))) {
      e.preventDefault();
    }
  };

  const onOpenChange = (next: boolean, { reason }: { reason: string }) => {
    setOpen(next);
    if (next) {
      return;
    }
    if (LEAVING.has(reason)) {
      setTyped(query, { current, custom, onPick, options });
    }
    setTypedText(null);
    setHighlighted(null);
    chooseTab(null);
    onPreview?.(null);
  };
  const onHighlight = (key: string | null) => {
    const item = itemOf(key);
    setHighlighted(item);
    onPreview?.(previewOf(item));
  };
  const onQueryChange = (v: string, details: { reason: string }) => {
    if (details.reason === "input-change") {
      setTypedText(v);
    }
  };
  const onValueChange = (key: string | null) => {
    const item = itemOf(key);
    if (item?.way === "new") {
      if (group.current) {
        onNewToken?.(group.current);
      }
      return;
    }
    if (item && item.value !== current) {
      onPick(item.value);
    }
  };
  const endKeys = useEndKeys(open);
  const selectAll = (e: React.FocusEvent<HTMLInputElement>) =>
    e.target.select();

  return (
    <Combobox<string>
      autoHighlight
      controller={list}
      disabled={disabled}
      filter={false}
      itemToLabel={(key) => itemOf(key)?.label ?? selected?.label ?? ""}
      onHighlight={onHighlight}
      onOpenChange={onOpenChange}
      onQueryChange={onQueryChange}
      onValueChange={onValueChange}
      open={open}
      query={open ? (typedText ?? held) : closed.shown}
      value={selected?.value ?? null}
    >
      <NamedGroup title={title}>
        <InputGroup
          aria-label={title}
          className={cn(GROUP_CLASS, className)}
          ref={group}
        >
          {leading ? (
            <InputGroupAddon className={LEADING_CLASS}>
              {leading}
            </InputGroupAddon>
          ) : null}
          <ComboboxInput
            aria-label={name}
            className={INPUT_CLASS}
            data-name="input-group-control"
            data-set={setMark(unset)}
            data-unset={unsetMark(unset, closed.shown, open)}
            onFocus={selectAll}
            onKeyDown={onKeyDown}
            {...endKeys}
            placeholder={closed.shown}
          />
          <InputGroupAddon align="inline-end" className={TRAILING_CLASS}>
            <FieldHint hint={closed.hint} yields={!byName} />
            <ComboboxTrigger
              aria-label={openLabel(name)}
              className={TRIGGER_CLASS}
              disabled={disabled}
            >
              <FieldEnd arbitrary={arbitrary} byName={byName} />
            </ComboboxTrigger>
          </InputGroupAddon>
        </InputGroup>
      </NamedGroup>
      <ComboboxContent
        // A colour's list is wider than its field, at the window's right: it keeps to its end.
        align={isColor ? "end" : "start"}
        anchor={box ?? undefined}
        className={
          isColor ? "w-84" : "w-auto min-w-[max(10rem,var(--anchor-width))]"
        }
        onKeyDown={onListKeyDown}
        ref={popup}
      >
        <ColorTabs
          onChange={(next) => {
            chooseTab(next);
            onPreview?.(null);
          }}
          onPress={() => focusFieldIn(group.current)}
          tab={tab}
          tabs={tabs}
        />
        <ListBody
          empty={emptyText(custom !== undefined, query.trim().toLowerCase())}
          items={items}
          outside={outside}
          picker={tab === "custom" ? picker : undefined}
          shown={highlighted?.shade ? highlighted : selected}
          swatches={swatches}
          typing={typing}
        />
      </ComboboxContent>
    </Combobox>
  );
};

/** Under the tabs: the colour picker on its own tab, then the items, or the palettes' grid. */
const ListBody = ({
  empty,
  items,
  outside,
  picker,
  shown,
  swatches,
  typing,
}: {
  empty: string;
  items: readonly Item[];
  outside: ((value: string) => boolean) | undefined;
  picker: (() => React.ReactNode) | undefined;
  shown: Item | null;
  swatches: readonly GridRow[] | null;
  typing: boolean;
}) => (
  <>
    {picker ? (
      <div className="flex flex-col p-3">{picker()}</div>
    ) : (
      <ComboboxEmpty>{empty}</ComboboxEmpty>
    )}
    <ComboboxList className={cn(picker && "border-t data-empty:hidden")}>
      {swatches ? (
        <SwatchGrid outside={outside} rows={swatches} shown={shown} />
      ) : (
        items.map((item, i) => (
          <Fragment key={keyOf(item)}>
            {isSetOff(items[i - 1], item, typing) ? <ItemLine /> : null}
            <ListItem item={item} outside={outside} />
          </Fragment>
        ))
      )}
    </ComboboxList>
  </>
);

/** What an item draws before it is picked: its value, none for New token from this value…. */
const previewOf = (item: Item | null) =>
  item && item.way !== "new" ? item.value : null;

const keyOf = (item: Item) => (item.way ? `way:${item.way}` : item.value);

interface ItemRowProps {
  item: Item;
  outside: ((value: string) => boolean) | undefined;
}

/** What a list draws a line between: the ways onto the system, a group, a value typed, Clear. */
const partOf = (item: Item) => {
  if (item.way) {
    return "way";
  }
  if (item.internal) {
    return "internal";
  }
  return item.custom ? "custom" : (item.group ?? "");
};

/** Whether an item starts another part of the list; what a query finds is one part. */
const isSetOff = (before: Item | undefined, item: Item, typing: boolean) =>
  before !== undefined &&
  (typing
    ? (before.custom ?? false) !== (item.custom ?? false)
    : partOf(before) !== partOf(item));

const ItemLine = () => <div aria-hidden className="mx-2 my-1 h-px bg-border" />;

/** One row of the list: an option, a way onto the system, or the value typed. */
const ListItem = ({ item, outside }: ItemRowProps) => (
  <ComboboxItem className="pr-7" label={item.label} value={keyOf(item)}>
    <ItemRow item={item} outside={outside} />
  </ComboboxItem>
);

/**
 * A row of the grid: a palette's, its places from the lightest (an empty one hidden where it has
 * no shade, which no key or pointer lands on), or a list row of one item.
 */
interface GridRow {
  readonly cells: readonly Item[];
  readonly palette?: string;
}

/**
 * The Palettes tab's items laid out as its grid draws them: a row per palette, then Clear. Its
 * items in order are the combobox's.
 */
const swatchGridOf = (options: readonly StyleOption[]): readonly GridRow[] => {
  const { list, palettes } = splitPalettes(options);
  return [
    ...palettes.map((palette) => ({
      cells: palette.shades.map(
        (shade, i) =>
          shade ?? {
            empty: true,
            label: "",
            value: `__empty:${palette.name}:${i}`,
          }
      ),
      palette: palette.name,
    })),
    ...list.map((item) => ({ cells: [item] })),
  ];
};

/** The Palettes tab: a row of swatches a palette, the one it is on read under them, then Clear. */
const SwatchGrid = ({
  outside,
  rows,
  shown,
}: {
  outside: ((value: string) => boolean) | undefined;
  rows: readonly GridRow[];
  shown: Item | null;
}) =>
  rows.map((row, i) =>
    row.palette ? (
      <Fragment key={`palette:${row.palette}`}>
        <PaletteSwatches row={row} />
        {rows[i + 1]?.palette ? null : (
          <SwatchReadout swatch={shown?.shade ? shown : null} />
        )}
      </Fragment>
    ) : (
      row.cells.map((item) => (
        <Fragment key={keyOf(item)}>
          <ItemLine />
          <ListItem item={item} outside={outside} />
        </Fragment>
      ))
    )
  );

/**
 * Where up or down goes from an item when it leaves or enters a palette, or null to leave it to
 * the list: from a list row to a palette's first shade; from a palette to the nearest shade at
 * the same place, the lower of two as near; to a list row's item. An item is told by its key
 * (`keyOf`): Use nearest and its token's swatch share a value.
 */
const stepTo = (
  rows: readonly GridRow[],
  item: Item,
  direction: number
): Item | null => {
  const key = keyOf(item);
  const from = rows.findIndex((row) => row.cells.some((c) => keyOf(c) === key));
  const source = rows[from];
  const target = rows[from + direction];
  if (!(source && target && (source.palette || target.palette))) {
    return null;
  }
  const shades = target.cells.filter((c) => !c.empty);
  if (!source.palette) {
    return shades[0] ?? null;
  }
  const place = source.cells.findIndex((c) => keyOf(c) === key);
  const distance = (c: Item) => Math.abs(target.cells.indexOf(c) - place);
  return shades.reduce<Item | null>(
    (best, c) => (best === null || distance(c) < distance(best) ? c : best),
    null
  );
};

/** The palette's next or previous shade, round its ends; null where it is no palette's. */
const beside = (
  rows: readonly GridRow[],
  item: Item,
  direction: number
): Item | null => {
  const key = keyOf(item);
  const row = rows.find((r) => r.cells.some((c) => keyOf(c) === key));
  if (!row?.palette) {
    return null;
  }
  const shades = row.cells.filter((c) => !c.empty);
  const from = shades.findIndex((c) => keyOf(c) === key);
  return shades.at((from + direction) % shades.length) ?? null;
};

/** Where an arrow key goes from an item, or null to leave the key to the list and the field. */
const goneTo = (
  rows: readonly GridRow[],
  item: Item,
  key: string
): Item | null => {
  switch (key) {
    case "ArrowDown":
      return stepTo(rows, item, 1);
    case "ArrowUp":
      return stepTo(rows, item, -1);
    case "ArrowRight":
      return beside(rows, item, 1);
    case "ArrowLeft":
      return beside(rows, item, -1);
    default:
      return null;
  }
};

/** A palette's row: its name, then a swatch at each of its places, lightest first. */
const PaletteSwatches = ({ row }: { row: GridRow }) => (
  <ComboboxGroup aria-label={row.palette} className="flex items-center px-2">
    <span
      aria-hidden
      className="min-w-0 flex-1 truncate pr-1 font-body-small text-muted-foreground"
    >
      {row.palette}
    </span>
    {row.cells.map((cell) => (
      <ComboboxCell
        aria-label={cell.empty ? undefined : cell.label}
        // The target is the whole cell; the swatch in it leaves a gap to the next.
        className="group/swatch grid size-6 shrink-0 cursor-pointer place-items-center outline-none"
        disabled={cell.empty}
        key={cell.value}
        style={cell.empty ? { visibility: "hidden" } : undefined}
        value={keyOf(cell)}
      >
        <span
          className="size-4 rounded-sm border border-foreground/15 group-data-highlighted/swatch:ring-2 group-data-highlighted/swatch:ring-ring group-data-selected/swatch:ring-2 group-data-selected/swatch:ring-foreground group-data-highlighted/swatch:ring-offset-1 group-data-highlighted/swatch:ring-offset-popover group-data-selected/swatch:ring-offset-1 group-data-selected/swatch:ring-offset-popover"
          style={{ background: cell.shade?.color }}
        />
      </ComboboxCell>
    ))}
  </ComboboxGroup>
);

/** The name and value of the swatch the keyboard or the pointer is on, or of the field's own. */
const SwatchReadout = ({ swatch }: { swatch: StyleOption | null }) => (
  <div
    aria-hidden
    className="flex h-6 items-center gap-2 px-2 font-body-small text-muted-foreground"
    data-slot="swatch-readout"
  >
    {swatch?.shade ? (
      <>
        <span className="text-foreground">{swatch.label}</span>
        <span>{swatch.shade.color}</span>
      </>
    ) : null}
  </div>
);

const Option = ({ item }: { item: Item }) => {
  const hint = hintOf(item);
  return (
    <>
      {item.preview}
      <span className="truncate">{item.label}</span>
      {hint ? (
        <span className="ml-auto shrink-0 pl-3 font-body-small text-muted-foreground">
          {hint}
        </span>
      ) : null}
    </>
  );
};

/** One item of the list as it is drawn: a value typed, or an option. */
const ItemRow = ({ item, outside }: ItemRowProps) => {
  if (item.custom) {
    return (
      <ArbitraryItem arbitrary={outside?.(item.value) ?? false} item={item} />
    );
  }
  return <Option item={item} />;
};

const ArbitraryItem = ({
  arbitrary,
  item,
}: {
  arbitrary: boolean;
  item: Item;
}) => (
  <>
    {arbitrary ? <ArbitraryDot /> : null}
    <span className={cn("truncate", arbitrary && "text-warning")}>
      {arbitrary ? "Use arbitrary" : "Use"}
    </span>
    <span className="ml-auto pl-3 font-body-small text-muted-foreground">
      {item.label}
    </span>
  </>
);
