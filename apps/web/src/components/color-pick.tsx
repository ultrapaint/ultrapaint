/**
 * The swatch of a colour field and the picker it opens: an area of lightness and chroma, the hue,
 * the opacity, each channel as a number, the screen's own colours where the browser can take one,
 * and the design system's colours, its palettes in rows (ADR 0024). The picker holds a colour in
 * OKLCH, so a wide one stays as it is; what it gives is written as the value was (ADR 0023).
 */

import type { DesignSystem } from "@ultrapaint/contracts/design-system";
import { defaultTheme, valueInTheme } from "@ultrapaint/contracts/themes";
import { parseColor } from "@ultrapaint/contracts/token-value";
import {
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaCanvas,
  ColorPickerAreaThumb,
  ColorPickerEyeDropper,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from "@/components/ui/color-picker";
import { ringOffClass } from "@/components/ui/looks";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { splitPalettes, tokenOptions } from "../lib/token-options.tsx";
import {
  asOklch,
  type Color,
  fromCss,
  pickingIn,
  writtenLike,
} from "../lib/written-color.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { NumberField } from "./number-field.tsx";

/** A colour of the design system to take: its short name and what it comes to. */
interface Offer {
  readonly css: string;
  readonly name: string;
  /**
   * What its swatch goes by, one of its own: ui-sdk tells swatches apart by their colour's text,
   * and a role has the same as the shade it is, so each one more of a colour is a space longer.
   */
  readonly value: string;
}

/** The colours offered: a row for those of no palette, then one per palette, null at an empty step. */
interface OfferRow {
  readonly offers: readonly (Offer | null)[];
  readonly palette?: string;
}

/** The design system's colours as they are in a theme, less any that comes to no plain colour. */
const offersOf = (ds: DesignSystem, theme: string): OfferRow[] => {
  const met = new Map<string, number>();
  const offer = (o: { label: string; value: string } | null): Offer | null => {
    const css =
      o && valueInTheme(ds, o.value.slice(1), theme, { follow: true })?.trim();
    if (!(o && css && parseColor(css))) {
      return null;
    }
    const times = met.get(css) ?? 0;
    met.set(css, times + 1);
    return { css, name: o.label, value: css + " ".repeat(times) };
  };
  const { list, palettes } = splitPalettes(tokenOptions(ds, "color"));
  return [
    { offers: list.map(offer).filter((o) => o !== null) },
    ...palettes.map(({ name, shades }) => ({
      offers: shades.map(offer),
      palette: name,
    })),
  ].filter(({ offers }) => offers.some((o) => o !== null));
};

/** Up and down go to the swatch over or under this one; the list takes along a row itself. */
const toNextRow = (e: KeyboardEvent<HTMLElement>) => {
  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") {
    return;
  }
  e.preventDefault();
  const here = e.currentTarget.getBoundingClientRect();
  const down = e.key === "ArrowDown" ? 1 : -1;
  const list = e.currentTarget.closest('[role="listbox"]');
  const beyond = [
    ...(list?.querySelectorAll<HTMLElement>("[data-color]") ?? []),
  ]
    .map((el) => ({ box: el.getBoundingClientRect(), el }))
    .filter(({ box }) => (box.top - here.top) * down >= here.height);
  const [next] = beyond.sort(
    (a, b) =>
      (a.box.top - b.box.top) * down ||
      Math.abs(a.box.left - here.left) - Math.abs(b.box.left - here.left)
  );
  next?.el.focus();
};

const Swatches = ({ rows }: { rows: readonly OfferRow[] }) => {
  // The name and value of the swatch the pointer or the keyboard is on.
  const [on, setOn] = useState<Offer | null>(null);
  const item = (offer: Offer) => (
    <ColorPickerSwatchItem
      aria-label={offer.name}
      className="size-4 rounded-sm"
      data-color={offer.css}
      key={offer.name}
      onFocus={() => setOn(offer)}
      onKeyDown={toNextRow}
      onPointerEnter={() => setOn(offer)}
      value={offer.value}
    />
  );
  return (
    <div className="flex flex-col gap-1.5">
      <ColorPickerSwatches
        aria-label="The design system's colours"
        className="-mx-1 max-h-36 flex-col flex-nowrap gap-2 overflow-y-auto overscroll-contain p-1"
        onPointerLeave={() => setOn(null)}
      >
        {rows.map(({ offers, palette }) =>
          palette ? (
            // biome-ignore lint/a11y/useSemanticElements: a group of a listbox, which a fieldset cannot be
            <div
              aria-label={palette}
              className="flex items-center gap-1"
              key={palette}
              role="group"
            >
              <span
                aria-hidden
                className="w-16 shrink-0 truncate pr-1 font-body-small text-muted-foreground"
              >
                {palette}
              </span>
              {offers.map((offer, i) =>
                offer ? (
                  item(offer)
                ) : (
                  // biome-ignore lint/suspicious/noArrayIndexKey: an empty step is told by its place
                  <span className="size-4 shrink-0" key={i} />
                )
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5" key="" role="presentation">
              {offers.map((offer) => offer && item(offer))}
            </div>
          )
        )}
      </ColorPickerSwatches>
      <div
        aria-hidden
        className="flex h-4 min-w-0 items-center gap-2 font-body-small text-muted-foreground"
      >
        {on ? (
          <>
            <span className="shrink-0 text-foreground">{on.name}</span>
            <span className="truncate">{on.css}</span>
          </>
        ) : null}
      </div>
    </div>
  );
};

/** A channel as its field shows it; one a colour has not, a grey's hue, is 0. */
const rounded = (n: number | null, decimals: number) =>
  Number((n ?? 0).toFixed(decimals));

/** The channels as numbers, each with the letter its field is scrubbed by. */
const CHANNELS: readonly {
  readonly fine?: number;
  readonly letter: string;
  readonly max?: number;
  readonly name: string;
  readonly of: (color: Color) => number;
  readonly step?: number;
  readonly to: (color: Color, value: number) => Color;
}[] = [
  {
    letter: "L",
    max: 100,
    name: "Lightness",
    of: ({ coords: [l] }) => rounded((l ?? 0) * 100, 1),
    to: ({ coords: [, c, h], ...color }, l) => ({
      ...color,
      coords: [l / 100, c, h],
    }),
  },
  {
    fine: 0.001,
    letter: "C",
    name: "Chroma",
    of: ({ coords: [, c] }) => rounded(c, 3),
    step: 0.01,
    to: ({ coords: [l, , h], ...color }, c) => ({
      ...color,
      coords: [l, c, h],
    }),
  },
  {
    letter: "H",
    max: 360,
    name: "Hue",
    of: ({ coords: [, , h] }) => rounded(h, 1),
    to: ({ coords: [l, c], ...color }, h) => ({ ...color, coords: [l, c, h] }),
  },
  {
    letter: "A",
    max: 100,
    name: "Opacity",
    of: ({ alpha }) => rounded(alpha * 100, 1),
    to: (color, alpha) => ({ ...color, alpha: alpha / 100 }),
  },
];

/** What the picker holds once something is picked in it. */
interface Held {
  readonly css: string;
  /** The value when the drag, or the key held, began: the field may draw what it is given since. */
  readonly from: string | undefined;
  /** What it gave, written as `from` is. */
  readonly gave: string;
  /** Whether the drag, or the key, is still held. */
  readonly holding: boolean;
}

/** The picker itself, for a popup of its own (`ColorPick`) or a tab of a colour field's list. */
export const Picker = ({
  label,
  onCancel,
  onPreview,
  onSet,
  opaque,
  swatches = true,
  theme,
  value,
}: Omit<ColorPickProps, "drawn"> & {
  /** Whether it offers the design system's colours, which a list beside it may already. */
  swatches?: boolean;
}) => {
  // As saved: a token drawn while it is dragged does not redraw what is offered.
  const ds = useDesignSystem((s) => s.saved);
  const rows = useMemo(
    () => (ds && swatches ? offersOf(ds, theme ?? defaultTheme(ds)) : []),
    [ds, swatches, theme]
  );
  const [held, setHeld] = useState<Held | null>(null);
  /** Takes back what is drawn and not yet set, should the picker close in the middle of a drag. */
  const takeBack = useRef<(() => void) | null>(null);
  useEffect(() => () => takeBack.current?.(), []);
  // A value that changed under the open picker, an undo or an agent's edit, is what it shows.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (held && value !== held.gave) {
      setHeld(null);
    }
  }
  const from = held?.holding ? held.from : value;
  const own = useMemo(() => asOklch(fromCss(value)), [value]);
  const css = held?.css ?? own;
  const gamut = useMemo(() => pickingIn(from), [from]);
  const give = (color: Color) =>
    writtenLike(opaque ? { ...color, alpha: 1 } : color, from);
  const set = (color: Color, shown = asOklch(color)) => {
    const gave = give(color);
    takeBack.current = null;
    setHeld({ css: shown, from, gave, holding: false });
    if (gave === from) {
      onCancel(from);
    } else {
      onSet(gave);
    }
  };
  const channels = opaque ? CHANNELS.slice(0, -1) : CHANNELS;
  return (
    <ColorPicker
      aria-label={label}
      gamut={gamut}
      onValueChange={(next, { color }) => {
        const gave = give(color);
        // Read by the release that may come in the same frame as the last move.
        flushSync(() => setHeld({ css: next, from, gave, holding: true }));
        // Back where it began, a drag may end with nothing more said.
        if (gave === from) {
          takeBack.current = null;
          onCancel(from);
        } else {
          takeBack.current = () => onCancel(from);
          onPreview(gave);
        }
      }}
      onValueCommit={(next, { color, event }) => {
        if (event?.type === "pointercancel") {
          takeBack.current = null;
          setHeld(null);
          onCancel(from);
          return;
        }
        // A swatch is taken whole, past the gamut a drag keeps to.
        const taken =
          event?.target instanceof Element
            ? event.target.closest<HTMLElement>("[data-color]")?.dataset.color
            : undefined;
        if (taken) {
          set(fromCss(taken));
        } else {
          set(color, next);
        }
      }}
      space="oklch"
      value={css}
    >
      <ColorPickerArea>
        <ColorPickerAreaCanvas />
        <ColorPickerAreaThumb />
      </ColorPickerArea>
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <ColorPickerSlider channel="hue">
            <ColorPickerSliderThumb />
          </ColorPickerSlider>
          {opaque ? null : (
            <ColorPickerSlider channel="alpha">
              <ColorPickerSliderThumb aria-label="Opacity" />
            </ColorPickerSlider>
          )}
        </div>
        <ColorPickerEyeDropper />
      </div>
      <div className="flex gap-1.5">
        {channels.map(({ fine, letter, max, name, of, step, to }) => (
          <NumberField
            fine={fine}
            key={name}
            label={letter}
            max={max}
            min={0}
            onCommit={(n) => {
              if (n !== undefined) {
                set(to(fromCss(css), n));
              }
            }}
            step={step}
            title={name}
            value={of(fromCss(css))}
          />
        ))}
      </div>
      {rows.length > 0 ? <Swatches rows={rows} /> : null}
    </ColorPicker>
  );
};

interface ColorPickProps {
  /** What the swatch shows where it is not the value: an inherited colour, drawn faded. */
  drawn?: { readonly css: string | undefined; readonly faded?: boolean };
  /** What is picked, as its trigger says after "Pick": `primary's colour`. */
  label: string;
  /** What was previewed goes back to the colour from before: the drag was cut short, or ended there. */
  onCancel: (from: string | undefined) => void;
  /** Each step of a drag or of a held key, written as the value is. */
  onPreview: (color: string) => void;
  /** Once, when a drag or a key is let go, or a swatch is taken. */
  onSet: (color: string) => void;
  /** For a colour that has no opacity of its own. */
  opaque?: boolean;
  /** The theme the design system's colours are offered in; its first when not given. */
  theme?: string;
  /** The colour, a plain one: what is picked is written as this is. */
  value: string | undefined;
}

export const ColorPick = ({ drawn, ...picker }: ColorPickProps) => (
  <Popover>
    <Tooltip>
      <TooltipTrigger
        render={
          <PopoverTrigger
            render={
              <button
                aria-label={`Pick ${picker.label}`}
                className={cn(
                  ringOffClass,
                  "relative size-control shrink-0 cursor-pointer overflow-hidden rounded-md shadow-[inset_0_0_0_1px_var(--color-input)]"
                )}
                style={{ background: drawn ? drawn.css : picker.value }}
                type="button"
              />
            }
          />
        }
      >
        {drawn?.faded ? (
          <span className="absolute inset-0 bg-background/60" />
        ) : null}
      </TooltipTrigger>
      <TooltipContent>Pick {picker.label}</TooltipContent>
    </Tooltip>
    <PopoverContent
      align="start"
      aria-label={`Pick ${picker.label}`}
      className="max-h-(--available-height) w-76 overflow-y-auto p-3"
    >
      <Picker {...picker} />
    </PopoverContent>
  </Popover>
);
