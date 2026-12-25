/**
 * How the two sides of a component are held against each other (ADR 0015), whether the sizes are
 * those its stylesheets declare (`component-sizes.test.ts`) or those a browser measures
 * (`pnpm measure:components`).
 */
import type { Drawn } from "./drawn.ts";

/** The column each component is drawn in, and the most two sizes may differ, in pixels. */
export const COLUMN = 640;
export const TOLERANCE = 0.5;

/** A part by its slot, and by its place among the elements of it from the second on. */
export const partAt = (slot: string, index: number): string =>
  index === 0 ? slot : `${slot} ${index + 1}`;

/** The sizes of each part a side draws, by name. */
export type Parts<Size> = ReadonlyMap<string, Readonly<Record<string, Size>>>;

interface Difference {
  readonly application: string;
  readonly canvas: string;
  readonly drawn: Drawn;
  /** The size that differs, or `part` where only one side draws the part. */
  readonly measured: string;
  readonly part: string;
  /** The reason for it, where there is one. */
  readonly why: string | undefined;
}

/** How wide a side draws a part, by its slot. */
type WidthOf = (part: string) => number;

/** What the border and the padding of a list take from the width of its items. */
const LIST_EDGES = 10;

const isAsWide = (a: number, b: number) => Math.abs(a - b) <= TOLERANCE;

/**
 * The differences there is a reason for, by the parts and the sizes that differ. The widths and
 * limits of what opens are settled in UP-215.
 */
const KNOWN: readonly {
  /**
   * The two sizes it holds for, with the widths the application draws its other parts at: others
   * are a difference of their own.
   */
  readonly between: (
    canvas: string,
    application: string,
    widthOf: WidthOf
  ) => boolean;
  readonly measured: RegExp;
  readonly part: RegExp;
  readonly why: string;
}[] = [
  {
    between: (canvas, application, widthOf) =>
      canvas === "160" &&
      isAsWide(Number(application), widthOf("select-trigger")),
    measured: /^width$/,
    part: /^select-popup$/,
    why: "the canvas's list is 10rem wide at least, as every menu is on both sides, and the application's only as wide as its field",
  },
  {
    between: (canvas, application, widthOf) =>
      canvas === "150" &&
      isAsWide(Number(application), widthOf("select-trigger") - LIST_EDGES),
    measured: /^width$/,
    part: /^select-item( \d+)?$/,
    why: "it is as wide as its list has room for",
  },
  {
    between: (canvas, application) => canvas === "160" && application === "0",
    measured: /^min-width$/,
    part: /^(popover|navigation-menu-popup)$/,
    why: "the canvas gives all it opens the least width of a list, and these have a wider one of their own on both sides",
  },
  {
    between: (canvas, application) =>
      canvas === "320" && application === "nothing",
    measured: /^max-height$/,
    part: /^(popover|hover-card|navigation-menu-popup)$/,
    why: "the canvas gives all it opens the most height of a list, which these meet only with more than 20rem in them",
  },
  {
    between: (canvas) => canvas === "drawn",
    measured: /^part$/,
    part: /^drawer-handle$/,
    why: "the canvas hides the handle of a drawer at a side, and the application leaves it out",
  },
];

/** Why two sides differ, where there is a reason for it. */
const reasonOf = (
  d: Omit<Difference, "why">,
  widthOf: WidthOf
): string | undefined =>
  KNOWN.find(
    (k) =>
      k.measured.test(d.measured) &&
      k.part.test(d.part) &&
      k.between(d.canvas, d.application, widthOf)
  )?.why;

export const saidOf = (d: Difference): string =>
  `${d.drawn.component} ${d.part} ${d.measured}: ${d.canvas} on the canvas, ${d.application} in the application, at ${JSON.stringify(d.drawn.props)}`;

/** Every part only one side draws, and every size of the others that `isOther` finds different. */
export const differencesOf = <Size extends string | number>(
  drawn: Drawn,
  canvas: Parts<Size>,
  application: Parts<Size>,
  isOther: (a: Size | undefined, b: Size | undefined) => boolean
): readonly Difference[] =>
  [...new Set([...canvas.keys(), ...application.keys()])]
    .flatMap((part): Omit<Difference, "why">[] => {
      const [a, b] = [canvas.get(part), application.get(part)];
      if (!(a && b)) {
        return [
          {
            application: b ? "drawn" : "not drawn",
            canvas: a ? "drawn" : "not drawn",
            drawn,
            measured: "part",
            part,
          },
        ];
      }
      return [...new Set([...Object.keys(a), ...Object.keys(b)])]
        .filter((name) => isOther(a[name], b[name]))
        .map((name) => ({
          application: String(b[name] ?? "nothing"),
          canvas: String(a[name] ?? "nothing"),
          drawn,
          measured: name,
          part,
        }));
    })
    .map((d) => ({
      ...d,
      why: reasonOf(d, (part) => Number(application.get(part)?.width)),
    }));
