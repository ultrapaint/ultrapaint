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
import { splitPalettes } from "../lib/token-options.tsx";
import { CutText } from "./cut-text.tsx";
import { useFieldName } from "./field-name.tsx";

export interface StyleOption {
  /** Muted text after the label, e.g. the size the step resolves to. */
  description?: string;
  /** Its value is the editor's own (Clear's), so the list neither shows it nor searches it. */
  internal?: boolean;
  label: string;
  preview?: React.ReactNode;
  /**
   * The palette's shade the option is (`blue-600` of Blue at 600), drawn as a swatch in its
   * palette's row while nothing is typed.
   */
  shade?: PaletteShade;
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
  /** What a way's token comes to, after its name: `#2563eb`. */
  shown?: string;
  /** A way onto the design system for the value outside it, drawn at the top (ADR 0013). */
  way?: "nearest" | "new";
}

/** The nearest token to a value outside the design system, as its list offers it (ADR 0013). */
export interface NearestRow {
  /** What it is called: `primary`, `spacing-4.5`. */
  readonly name: string;
  /** What it comes to: `#2563eb`, `18px`. */
  readonly shown: string;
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
          ...(nearest.shown !== nearest.name && { shown: nearest.shown }),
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
          className={cn("size-1.5 shrink-0 rounded-full bg-warning", className)}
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

/** Whether a query finds an option: by its label, its description, or a value the list shows. */
export const matches = (o: StyleOption, q: string) =>
  `${o.label} ${o.internal ? "" : o.value} ${o.description ?? ""}`
    .toLowerCase()
    .includes(q);

/**
 * The muted text after an option's label: its description, then its value when that says more,
 * which it never does where the field writes its values itself (`textOf`).
 */
export const hintsOf = (o: StyleOption, written = false): string[] => [
  ...(o.description ? [o.description] : []),
  ...(o.internal || written || o.description === o.value ? [] : [o.value]),
];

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
    : [...found, { custom: true, label: typed, value }];
};

interface StyleComboboxProps {
  /** Opens the list as soon as it is drawn: the field was just added, to be given a value. */
  autoOpen?: boolean;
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
  /**
   * How the field writes a value, where it is not shown as it is saved (`40%` for `0.4`): what is
   * typed is then offered so, and no option shows the value it saves beside its label.
   */
  textOf?: ((value: string) => string) | undefined;
  /** What the system tooltip over it shows: its name, unless `name` says it. */
  title?: string;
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
  "h-full min-w-0 flex-1 cursor-default bg-transparent px-2 font-field tabular-nums outline-none placeholder:text-muted-foreground focus:cursor-text disabled:cursor-not-allowed";
const TRIGGER_CLASS =
  "flex size-5 @max-[11rem]/fields:-mx-0.5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none";

/** In a narrow row of the inspector, what stands around the value gives its room to it. */
const GROUP_CLASS =
  "min-w-0 flex-1 @max-[11rem]/fields:has-[>[data-align=inline-start]]:[&>input]:pl-1 @max-[11rem]/fields:has-[>[data-align=inline-end]]:[&>input]:pr-0";
const LEADING_CLASS = "py-0 pr-0 pl-2 font-field @max-[11rem]/fields:pl-1";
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
  title,
}: StyleComboboxProps & { onActivate: (how: Activation) => void }) => {
  const selected = options.find((o) => o.value === current) ?? null;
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
          disabled={disabled}
          onFocus={() => onActivate("focus")}
          onPointerDown={open}
          placeholder={selected?.label ?? display}
          readOnly
          role="combobox"
          value={selected?.label ?? display}
        />
        <InputGroupAddon align="inline-end" className={TRAILING_CLASS}>
          {hint && !selected ? (
            <CutText className="min-w-0 max-w-24 truncate font-body-small">
              {hint}
            </CutText>
          ) : null}
          {current && outside?.(current) ? <ArbitraryDot /> : null}
          <button
            aria-label={openLabel(name)}
            className={TRIGGER_CLASS}
            disabled={disabled}
            onPointerDown={open}
            tabIndex={-1}
            type="button"
          >
            <ChevronDownIcon className="size-3" />
          </button>
        </InputGroupAddon>
      </InputGroup>
    </NamedGroup>
  );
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
  textOf,
  title,
}: StyleComboboxProps & { activated: Activation }) => {
  const [open, setOpen] = useState(activated === "open");
  const group = useRef<HTMLDivElement>(null);
  // It takes the place of the field that was focused or clicked: the focus goes on to it.
  useEffect(() => {
    group.current
      ?.querySelector<HTMLInputElement>('[data-name="input-group-control"]')
      ?.focus();
  }, []);
  const [query, setQuery] = useState("");
  const selected = options.find((o) => o.value === current) ?? null;
  const arbitrary = current ? (outside?.(current) ?? false) : false;

  const ways =
    open && arbitrary && query.trim() === ""
      ? waysFor(nearest?.() ?? null, onNewToken !== undefined)
      : [];
  // While nothing is typed, a colour field's palettes are rows of swatches (ADR 0024).
  const swatches = query.trim() === "" ? swatchGridOf(ways, options) : null;
  const items = swatches
    ? swatches.flatMap((row) => row.cells)
    : [...ways, ...itemsFor(options, query, custom, textOf)];
  // The list goes by keys: Use nearest and its token's swatch share a value.
  const itemOf = (key: string | null) =>
    items.find((item) => keyOf(item) === key) ?? null;
  // The item the keyboard or the pointer is on: a swatch is read under the palettes.
  const [highlighted, setHighlighted] = useState<Item | null>(null);
  const [list] = useState(createComboboxController<string>);
  /**
   * The arrow keys go through the palettes by row and step, which the list's own cannot: to it
   * the swatches are items one after another.
   */
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const next =
      swatches && highlighted && goneTo(swatches, highlighted, e.key);
    if (next && list.highlight(keyOf(next))) {
      e.preventDefault();
    }
  };

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setQuery("");
      onPreview?.(null);
    }
  };
  const onHighlight = (key: string | null) => {
    const item = itemOf(key);
    setHighlighted(item);
    onPreview?.(item && item.way !== "new" ? item.value : null);
  };
  const onQueryChange = (v: string, details: { reason: string }) => {
    if (details.reason === "input-change") {
      setQuery(v);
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
      query={open ? query : (selected?.label ?? display)}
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
            onFocus={selectAll}
            onKeyDown={onKeyDown}
            placeholder={selected?.label ?? display}
          />
          <InputGroupAddon align="inline-end" className={TRAILING_CLASS}>
            {hint && !selected ? (
              <CutText className="min-w-0 max-w-24 truncate font-body-small">
                {hint}
              </CutText>
            ) : null}
            {arbitrary ? <ArbitraryDot /> : null}
            <ComboboxTrigger
              aria-label={openLabel(name)}
              className={TRIGGER_CLASS}
              disabled={disabled}
            >
              <ChevronDownIcon className="size-3" />
            </ComboboxTrigger>
          </InputGroupAddon>
        </InputGroup>
      </NamedGroup>
      <ComboboxContent
        // A palette is wider than its field, at the window's right: it keeps to the field's end.
        align={swatches ? "end" : "start"}
        className="w-auto min-w-[max(10rem,var(--anchor-width))]"
      >
        <ComboboxEmpty>
          {emptyText(custom !== undefined, query.trim().toLowerCase())}
        </ComboboxEmpty>
        <ComboboxList>
          {swatches
            ? swatches.map((row, i) =>
                row.palette ? (
                  <Fragment key={`palette:${row.palette}`}>
                    <PaletteSwatches row={row} />
                    {swatches[i + 1]?.palette ? null : (
                      <SwatchReadout
                        swatch={
                          highlighted?.shade
                            ? highlighted
                            : (selected?.shade && selected) || null
                        }
                      />
                    )}
                  </Fragment>
                ) : (
                  row.cells.map((item) => (
                    <ListItem
                      item={item}
                      key={keyOf(item)}
                      outside={outside}
                      written={textOf !== undefined}
                    />
                  ))
                )
              )
            : items.map((item) => (
                <ListItem
                  item={item}
                  key={keyOf(item)}
                  outside={outside}
                  written={textOf !== undefined}
                />
              ))}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
};

const keyOf = (item: Item) => (item.way ? `way:${item.way}` : item.value);

interface ItemRowProps {
  item: Item;
  outside: ((value: string) => boolean) | undefined;
  /** Whether the field writes its values itself, so that a label says all there is to say. */
  written: boolean;
}

/** One row of the list: an option, a way onto the system, or the value typed. */
const ListItem = ({ item, outside, written }: ItemRowProps) => (
  <ComboboxItem
    className={cn(
      "pr-7",
      item.custom && "border-t border-dashed first:border-t-0",
      item.way === "new" && "border-b"
    )}
    label={item.label}
    value={keyOf(item)}
  >
    <ItemRow item={item} outside={outside} written={written} />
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
 * A colour field's items laid out as the grid draws them, or null when it has no palette: the
 * ways onto the system and the other options a row each, the palettes, then Clear. Its items in
 * order are the combobox's.
 */
const swatchGridOf = (
  ways: readonly Item[],
  options: readonly StyleOption[]
): readonly GridRow[] | null => {
  const { list, palettes } = splitPalettes(options);
  if (palettes.length === 0) {
    return null;
  }
  const rowOf = (item: Item): GridRow => ({ cells: [item] });
  return [
    ...ways.map(rowOf),
    ...list.filter((o) => !o.internal).map(rowOf),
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
    ...list.filter((o) => o.internal).map(rowOf),
  ];
};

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
  <ComboboxGroup
    aria-label={row.palette}
    className="flex items-center gap-1 px-2 py-1"
  >
    <span
      aria-hidden
      className="w-16 shrink-0 truncate pr-1 font-body-small text-muted-foreground"
    >
      {row.palette}
    </span>
    {row.cells.map((cell) => (
      <ComboboxCell
        aria-label={cell.empty ? undefined : cell.label}
        className="size-4 shrink-0 cursor-pointer rounded-sm border border-foreground/15 outline-none data-highlighted:ring-2 data-highlighted:ring-ring data-selected:ring-2 data-selected:ring-foreground data-highlighted:ring-offset-1 data-highlighted:ring-offset-popover data-selected:ring-offset-1 data-selected:ring-offset-popover"
        disabled={cell.empty}
        key={cell.value}
        style={
          cell.empty
            ? { visibility: "hidden" }
            : { background: cell.shade?.color }
        }
        value={keyOf(cell)}
      />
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

const Option = ({ item, written }: { item: Item; written: boolean }) => (
  <>
    {item.preview}
    <span className="truncate">{item.label}</span>
    <span className="ml-auto flex items-center gap-1.5 pl-3 font-body-small text-muted-foreground">
      {hintsOf(item, written).map((hint) => (
        <span key={hint}>{hint}</span>
      ))}
    </span>
  </>
);

/** One item of the list as it is drawn: a way onto the system, a value typed, or an option. */
const ItemRow = ({ item, outside, written }: ItemRowProps) => {
  if (item.way) {
    return <WayItem item={item} />;
  }
  if (item.custom) {
    return (
      <ArbitraryItem arbitrary={outside?.(item.value) ?? false} item={item} />
    );
  }
  return <Option item={item} written={written} />;
};

const WayItem = ({ item }: { item: Item }) => (
  <>
    <span className="truncate">{item.label}</span>
    {item.way === "nearest" ? (
      <span className="ml-auto flex items-center gap-1.5 pl-3 font-body-small text-muted-foreground">
        <span>{item.description}</span>
        {item.shown ? <span>{item.shown}</span> : null}
      </span>
    ) : null}
  </>
);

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
