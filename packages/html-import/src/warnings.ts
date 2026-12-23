/**
 * What pasted markup had that the layers do not carry (ADR 0010), each kind counted, so the
 * editor's toast can say it once with how often: "4 classes not read". Pure.
 */

/** Each kind of thing left behind, said of one and of several. */
export const WARNINGS = {
  backgroundImage: [
    "a background image left out",
    "background images left out",
  ],
  borderSides: [
    "a border's sides of different styles drawn in one",
    "borders' sides of different styles drawn in one",
  ],
  button: [
    "a button's look kept without its behaviour",
    "buttons' looks kept without their behaviour",
  ],
  controlLook: ["a control's own look", "controls' own looks"],
  corners: [
    "corners of different radii left out",
    "boxes' corners of different radii left out",
  ],
  currentPage: [
    "a list of pages that marks none put on its first",
    "lists of pages that mark none put on their first",
  ],
  dataImage: [
    "an image held in the markup (data:) left out",
    "images held in the markup (data:) left out",
  ],
  depth: ["layers nested too deep cut off", "layers nested too deep cut off"],
  disclosure: [
    "a section that opens and closes kept as its layers, all shown",
    "sections that open and close kept as their layers, all shown",
  ],
  form: ["a form control left out", "form controls left out"],
  grid: ["a grid laid out as a column", "grids laid out as columns"],
  inFlow: [
    "a child positioned absolutely put in the flow",
    "children positioned absolutely put in the flow",
  ],
  inline: [
    "inline formatting (bold, italic, a colour) flattened into its text",
    "texts' inline formatting (bold, italic, a colour) flattened",
  ],
  itemDetail: [
    "a second line, a state or a link of a menu's, a bar's or a radio group's item left out",
    "second lines, states or links of menus', bars' and radio groups' items left out",
  ],
  link: [
    "a link in a control's label kept as its words alone",
    "links in controls' labels kept as their words alone",
  ],
  media: [
    "a canvas, video or frame left out",
    "canvases, videos or frames left out",
  ],
  option: [
    "an option that cannot be chosen, or an option group's name, left out of its list",
    "options that cannot be chosen, or option groups' names, left out of their lists",
  ],
  position: [
    "a position not in px, or from the right or the bottom, put at its group's top left",
    "positions not in px, or from the right or the bottom, put at their group's top left",
  ],
  reversed: [
    "a reversed direction laid out forwards",
    "reversed directions laid out forwards",
  ],
  size: ["a size in %, vw or calc left out", "sizes in %, vw or calc left out"],
  svg: ["an SVG left out", "SVGs left out"],
  unread: ["a class not read", "classes not read"],
  variant: [
    "a class for a breakpoint or a state not read",
    "classes for a breakpoint or a state not read",
  ],
} as const satisfies Readonly<Record<string, readonly [string, string]>>;

export type WarningKind = keyof typeof WARNINGS;

/** One kind of thing left behind, and how many times. */
export interface Warning {
  readonly count: number;
  readonly kind: WarningKind;
  /** How it is said, with its count when there are several: `4 classes not read`. */
  readonly text: string;
}

/** Counts one kind, `times` times (once when left out; never for none). */
export type Warn = (kind: WarningKind, times?: number) => void;

/** A tally of warnings, in the order each kind was first met. */
export const makeWarnings = () => {
  const counts = new Map<WarningKind, number>();
  const warn: Warn = (kind, times = 1) => {
    if (times > 0) {
      counts.set(kind, (counts.get(kind) ?? 0) + times);
    }
  };
  const list = (): Warning[] =>
    [...counts].map(([kind, count]) => {
      const [one, many] = WARNINGS[kind];
      return { count, kind, text: count === 1 ? one : `${count} ${many}` };
    });
  return { list, warn };
};
