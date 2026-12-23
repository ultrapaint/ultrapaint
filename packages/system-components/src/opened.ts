/**
 * A system component drawn open in a frame of its own (ADR 0016), as the Library's boards draw one
 * beside others: what its catalogue entry says it opens, what opens it, and the stylesheet that
 * puts what it opens in its frame's flow, so the frame is as big as what it holds. On a page a
 * popup is over the page and has no size there (`frame.ts`).
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { SystemComponentMeta } from "./families/catalogue-kit.ts";

/** The space between a trigger and what it opens beside it, and around the two. */
const BESIDE_GAP = 8;
const BESIDE_PADDING = 16;

/** How what a component opens is laid out in a frame of its own. */
export type OpenedLayout =
  /** Over a page this wide, which the frame is. */
  | { readonly kind: "over"; readonly width: number }
  /** Beside what opens it, from its start or centred on it, under it or above. */
  | {
      readonly above: boolean;
      readonly centred: boolean;
      readonly gap: number;
      readonly kind: "beside";
      readonly padding: number;
    };

/** What a component opens, and how. */
export interface Opens {
  /** Closed it draws nothing, or no more than what opens it: it has no control of its own. */
  readonly always: boolean;
  /** Null for one that opens in the page's own flow, which needs no frame. */
  readonly layout: OpenedLayout | null;
  /** The states a control, closed in its others, is drawn open in: its open one, and those of what it opens. */
  readonly openStates: readonly string[];
  /** The props it is drawn open with. */
  readonly props: Readonly<Record<string, JsonValue>>;
}

const propOf = (entry: SystemComponentMeta, name: string) =>
  entry.props.find((p) => p.name === name);

const layoutOf = (entry: SystemComponentMeta): OpenedLayout | null => {
  if (entry.opensInPlace) {
    return null;
  }
  if (entry.boardWidth !== undefined) {
    return { kind: "over", width: entry.boardWidth };
  }
  const side = propOf(entry, "side");
  return {
    above: side?.defaultValue === "top",
    // One that can go to any side is centred on what opens it; a list starts where its field does.
    centred: side !== undefined,
    gap: BESIDE_GAP,
    kind: "beside",
    padding: BESIDE_PADDING,
  };
};

/** What the component opens, as its entry declares it; null for one that opens nothing. */
export const opensOf = (entry: SystemComponentMeta): Opens | null =>
  propOf(entry, "open")
    ? {
        always: !entry.states.includes("focus"),
        layout: layoutOf(entry),
        openStates: ["open", ...(entry.openedStates ?? [])],
        props: {
          open: true,
          // A search in the page's flow opens over it only as a dialog.
          ...(propOf(entry, "dialog") && { dialog: true }),
        },
      }
    : null;

/** What a component puts in its frame, whichever way it opens: a popup, a toast, a drawer's track. */
const OPENED =
  ':is([data-system-portal], [data-system-toasts], [data-slot="drawer-viewport"])';

/** The space around what opens over a page, where its backdrop shows. */
const OVER_MARGIN = 24;

/**
 * What the frames `selector` names add to the looks. A popup is placed by what ui-sdk writes on it,
 * over the page: here it is in its frame's flow, at rest, so its frame alone says where it is and
 * is as tall as it. Its backdrop, `fixed`, is over the whole frame, which holds it.
 */
export const openedCss = (selector: string, layout: OpenedLayout): string =>
  [
    `${selector} { contain: layout; overflow: hidden; }`,
    `${selector} > * { transition: none !important; animation: none !important; }`,
    // After what opens it wherever React put it in the frame, or before one that opens above.
    `${selector} > ${OPENED} { position: relative !important; inset: auto !important; margin: ${layout.kind === "over" ? `${OVER_MARGIN}px auto` : "0"} !important; flex: none; order: ${layout.kind === "beside" && layout.above ? -1 : 1}; transform: none !important; translate: none !important; scale: none !important; opacity: 1 !important; }`,
    ...(layout.kind === "over"
      ? [
          // From an edge of the page to the other: a drawer has no margin, and a height to fill.
          `${selector} > [data-slot="drawer-viewport"] { margin: 0 !important; width: 100%; height: 15rem !important; }`,
          `${selector} > [data-slot="drawer-viewport"] > * { transform: none !important; translate: none !important; transition: none !important; }`,
        ]
      : []),
  ].join("\n");
