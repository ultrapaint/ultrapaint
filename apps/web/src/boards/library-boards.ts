/**
 * The Library's places and their boards (ADR 0016): the Overview, every component in its default
 * look; a system component's matrix, every member of an axis in each state under the states'
 * names, and a board a further axis, its members side by side; an app component's variants, a
 * board a member of each choice, each an instance drawn live. Generated documents the canvas's
 * renderer draws, pure. A node a board draws for something that can be picked is named for it: a
 * component on the Overview (`item:Button`), which a click opens, and a cell for the place of the
 * look it shows (`cell:variant=outline:hover`) and an app component's board for its variant
 * (`variant:tone=featured`), which a click picks.
 */
import type { ComponentMeta } from "@ultrapaint/contracts/catalogue";
import {
  APP_FROM,
  type AppComponentFile,
  COMPONENT_STATES,
  type ComponentFile,
  type ComponentState,
  type LookPlace,
  SYSTEM_FROM,
  type SystemComponentFile,
} from "@ultrapaint/contracts/components";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { STATE_ATTRIBUTE } from "@ultrapaint/design-document/component-look";
import { newInstance } from "@ultrapaint/design-document/factories";
import type { IdGenerator } from "@ultrapaint/design-document/ids";
import { tokenRef } from "@ultrapaint/design-document/tokens";
import { walk } from "@ultrapaint/design-document/tree";
import {
  axesOf,
  systemComponentOf,
} from "@ultrapaint/system-components/catalogue";
import {
  type OpenedLayout,
  type Opens,
  openedCss,
  opensOf,
} from "@ultrapaint/system-components/opened";
import { label, nameText, nodeCss, RULE } from "./board-nodes.ts";
import { cellId, pickId } from "./pick.ts";
import type { Board, Boards } from "./system-boards.ts";

/** The Library's first item: every component, one click away from its board. */
export const OVERVIEW = "overview";

/**
 * The axes and members a look is drawn in: the catalogue's, those it adds among them, and any
 * other it styles besides, but for a member it takes out (ADR 0015), which it no longer offers.
 */
export const boardAxesOf = (
  spec: SystemComponentFile,
  meta: ComponentMeta | undefined
) => {
  const axes: Record<string, string[]> = {};
  for (const [axis, members] of Object.entries(meta?.variants ?? {})) {
    axes[axis] = [...members];
  }
  const built = systemComponentOf(spec.name);
  const taken = built ? axesOf(built, spec) : {};
  for (const [axis, members] of Object.entries(spec.variants)) {
    const removed = taken[axis]?.removed ?? [];
    axes[axis] = [
      ...new Set([
        ...(axes[axis] ?? []),
        ...Object.keys(members).filter((m) => !removed.includes(m)),
      ]),
    ];
  }
  return axes;
};

/** The axis the matrix draws a row per member of: the one asked for, else one a state is set in a member of, else the first. */
export const rowAxisOf = (
  component: SystemComponentFile,
  axes: Readonly<Record<string, readonly string[]>>,
  asked: string | undefined
) => {
  const names = Object.keys(axes);
  if (asked && names.includes(asked)) {
    return asked;
  }
  return (
    names.find((a) => component.variantStates?.[a] !== undefined) ?? names[0]
  );
};

/** What the system component of that name opens; null for one that opens nothing, or an app's. */
const opensOfNamed = (name: string): Opens | null => {
  const entry = systemComponentOf(name);
  return entry ? opensOf(entry) : null;
};

/** The states an instance is put in by a prop of the same name, which draws more than its look. */
const PROP_STATES: readonly string[] = ["disabled", "invalid"];

/**
 * The states a look is drawn in, of those its component can be given: those it sets, in every
 * member or in one, and the usual ones.
 */
const drawnStates = (component: SystemComponentFile): ComponentState[] => {
  const set = new Set<string>(Object.keys(component.states));
  for (const members of Object.values(component.variantStates ?? {})) {
    for (const states of Object.values(members)) {
      for (const s of Object.keys(states)) {
        set.add(s);
      }
    }
  }
  // Only the states its look can be given for: the server refuses any other (UP-227).
  const own = systemComponentOf(component.name)?.states ?? [];
  const usual: readonly string[] = [
    "hover",
    "focus",
    ...PROP_STATES,
    // Closed, its look says nothing of what it opens.
    ...(opensOfNamed(component.name)?.always === false ? ["open"] : []),
  ];
  return COMPONENT_STATES.filter(
    (s) => own.includes(s) && (set.has(s) || usual.includes(s))
  );
};

/** How wide a board draws what a page would fill: an app component without a width of its own. */
const BOARD_PAGE_WIDTH = 1200;

/** How wide a system component's board draws one that `takesWidth`, unless its entry has a `boardWidth`. */
const CELL_WIDTH = 240;

/** A tile of the Overview, its padding, and the gap between two. */
const TILE = 200;
const TILE_PADDING = 12;
const TILE_GAP = 16;

/** What a tile shows a component in: its width but its padding, over its name. */
const STAGE_WIDTH = TILE - 2 * TILE_PADDING;
const STAGE_HEIGHT = 104;

/** The widest page the Overview opens a component over: twice its tile's, so its words still read. */
const STAGE_PAGE = 2 * STAGE_WIDTH;

/**
 * How big the Overview drew a component: a system component's height too, for it is shown whole;
 * an app component, which can be a page tall, is shown from its top.
 */
export interface DrawnSize {
  readonly height?: number;
  readonly width: number;
}

/** How much the Overview scales a component drawn that big to fit its tile. */
const stageScale = ({ height = 0, width }: DrawnSize) =>
  Math.min(
    1,
    STAGE_WIDTH / Math.max(width, 1),
    STAGE_HEIGHT / Math.max(height, 1)
  );

/** How wide an app component's tree draws by itself; null when it hugs what it holds. */
const drawnWidth = (tree: DesignNode): number | null => {
  const { width } = tree as { width?: unknown };
  if (typeof width === "number") {
    return width;
  }
  return width === "fill" ? BOARD_PAGE_WIDTH : null;
};

/** Whether two sizes are the same to the pixel. */
const sameSize = (a: DrawnSize, b: DrawnSize) =>
  Math.abs(a.width - b.width) < 1 &&
  Math.abs((a.height ?? 0) - (b.height ?? 0)) < 1;

/**
 * How big the Overview drew its components, from what it measured of them (`example:<Name>`)
 * drawn at the scale the sizes it knew gave them: the same record while none moved by a pixel or
 * more, so that drawing them again at the scale they give measures them the same.
 */
export const drawnSizes = (
  catalogue: readonly ComponentMeta[],
  rects: Readonly<
    Record<string, { readonly height: number; readonly width: number }>
  >,
  was: Readonly<Record<string, DrawnSize>>
): Readonly<Record<string, DrawnSize>> => {
  const next: Record<string, DrawnSize> = {};
  for (const { importFrom, name } of catalogue) {
    const rect = rects[`example:${name}`];
    const known = was[name];
    // Measured as scaled: its own size is the scale undone.
    const scale = known ? stageScale(known) : 1;
    const size: DrawnSize | undefined = rect
      ? {
          width: rect.width / scale,
          ...(importFrom !== APP_FROM && { height: rect.height / scale }),
        }
      : known;
    if (size) {
      next[name] = known && sameSize(known, size) ? known : size;
    }
  }
  const same =
    Object.keys(next).length === Object.keys(was).length &&
    Object.entries(next).every(([k, v]) => was[k] === v);
  return same ? was : next;
};

/**
 * The Overview's stylesheet: a tile shows what fits in it, and a component bigger than a tile
 * scaled down to it (a document cannot scale what it draws; B12's one exception, a board's own).
 * An app component is laid out scaled, from its top. A system component is laid out at its own
 * size and drawn scaled about its middle, so what is measured of it does not follow its scale.
 */
const overviewCss = (
  sizes: ReadonlyMap<string, DrawnSize>,
  framed: ReadonlyMap<string, OpenedLayout>
) => {
  const stages = nodeCss("stage:", "^=");
  const systems = `${nodeCss(`section:${SYSTEM_SECTION}`)} ${stages}`;
  return [
    `${stages} { overflow: hidden; justify-content: safe center; }`,
    // Its edge and its shadow are drawn around the size it is fitted by.
    `${systems} { overflow: clip; overflow-clip-margin: ${TILE_PADDING / 2}px; justify-content: center; }`,
    `${systems} > * { flex-shrink: 0; transition: none; }`,
    ...[...sizes].flatMap(([name, size]) => {
      const scale = stageScale(size);
      if (scale === 1) {
        return [];
      }
      const drawn =
        size.height === undefined
          ? `zoom: ${scale.toFixed(4)}; flex-shrink: 0;`
          : `transform: scale(${scale.toFixed(4)});`;
      return [`${nodeCss(`example:${name}`)} { ${drawn} }`];
    }),
    ...[...framed].map(([id, layout]) => openedCss(nodeCss(id), layout)),
  ].join("\n");
};

/** The Overview's section of the components Ultrapaint has by itself. */
const SYSTEM_SECTION = "System components";

/** Four tiles a row, and their gaps and margins. */
const OVERVIEW_WIDTH = 4 * TILE + 3 * TILE_GAP + 2 * 32;

/** A page's frame, as an app component that fills one is drawn at on its board. */
export interface PageSize {
  readonly height: number;
  readonly width: number;
}

/** The page a component that fills one is drawn at when no page places it: a desktop's. */
const DEFAULT_PAGE: PageSize = { height: 900, width: 1440 };

/** The margin of a board's sheet around what it holds. */
const SHEET_PADDING = 24;

/** A board's root: a sheet of the design's background, at a width of its own. */
const sheet = (
  id: string,
  children: DesignNode[],
  width: number | "fill" | "hug",
  padding = SHEET_PADDING
): DesignNode => ({
  children,
  fill: tokenRef("color-background"),
  gap: 32,
  id,
  padding,
  radius: 12,
  type: "column",
  width,
});

/** Ids by their order: the same each time a board is made, so what stayed on it is not mounted again. */
const boardIds = (): IdGenerator => {
  let made = 0;
  return (prefix = "n") => {
    made += 1;
    return `${prefix}_${made}`;
  };
};

/** A component drawn on a board: its node, and how the frame it is alone in is laid out, if in one. */
interface Example {
  readonly framed: OpenedLayout | null;
  readonly node: DesignNode;
}

/** The plain words a slot is given on a board: its name, as the inspector has it. */
const slotWords = (
  c: ComponentMeta,
  look: ComponentFile | undefined,
  next: IdGenerator
): DesignNode[] => {
  const content = look?.origin === "system" ? look.content : undefined;
  return (systemComponentOf(c.name)?.slots ?? []).flatMap((slot) =>
    (slot.name === "trigger" || slot.holds === "default") &&
    content?.[slot.name] === undefined
      ? [
          {
            id: next("text"),
            role: "paragraph",
            ...(slot.holds !== "default" && { slot: slot.name }),
            text: slot.label,
            type: "text",
          } as DesignNode,
        ]
      : []
  );
};

/**
 * A component as its catalogue's example has it, open or closed as the board asks (ADR 0016):
 * what it opens is drawn by the props its entry says open it, whatever its example does.
 */
const exampleOf = (
  c: ComponentMeta,
  look: ComponentFile | undefined,
  open: boolean,
  next: IdGenerator
): Example => {
  const instance = newInstance(c, next);
  const opens = c.importFrom === APP_FROM ? null : opensOfNamed(c.name);
  if (!opens) {
    return { framed: null, node: instance };
  }
  if (!open) {
    return {
      framed: null,
      node:
        instance.props?.open === true
          ? { ...instance, props: { ...instance.props, open: false } }
          : instance,
    };
  }
  const { layout } = opens;
  // One given no words for its trigger, or for what it opens beside it or in place, has nothing
  // there to show. What opens over the page has its example's words.
  const words =
    layout?.kind !== "over" && instance.text === undefined
      ? slotWords(c, look, next)
      : [];
  return {
    framed: layout,
    node: {
      ...instance,
      ...(words.length > 0 && { children: words }),
      props: { ...instance.props, ...opens.props },
    },
  };
};

/**
 * Whether a component is drawn open in a state, null for its default: always where closed it would
 * be blank, and in the states of what it opens.
 */
const isOpenIn = (name: string, state: ComponentState | null): boolean => {
  const opens = opensOfNamed(name);
  return (
    opens !== null &&
    (opens.always || (state !== null && opens.openStates.includes(state)))
  );
};

/** The frame a component drawn open is alone in: what it opens is placed in it and cut to it. */
const ownFrame = (
  id: string,
  layout: OpenedLayout,
  node: DesignNode,
  /** The widest it can be. */
  most = Number.POSITIVE_INFINITY
): DesignNode => ({
  children: [node],
  id,
  type: "column",
  ...(layout.kind === "over"
    ? {
        radius: 8,
        // Its edge, drawn around it: a border would take from the width it gives.
        shadow: `0 0 0 1px ${RULE}`,
        width: Math.min(layout.width, most),
      }
    : {
        crossAlign: layout.centred ? "center" : "start",
        gap: layout.gap,
        padding: layout.padding,
      }),
});

/**
 * Every component in its default look, App components then System components, each in a tile
 * named for it (`item:<Name>`) under its name.
 */
export const overviewBoard = (
  catalogue: readonly ComponentMeta[],
  fileOf: (name: string) => ComponentFile | undefined = () => undefined,
  /** How big the Overview drew its components, by name. */
  drawn: Readonly<Record<string, DrawnSize>> = {}
): Board => {
  const next = boardIds();
  // The width a component is drawn at when it has none by itself: the one its tree gives an app
  // component, a page's or its board's for a system component that takes the width it is given.
  const ownWidth = (c: ComponentMeta): number | null => {
    if (c.importFrom !== APP_FROM) {
      const entry = systemComponentOf(c.name);
      return entry?.takesWidth ? (entry.boardWidth ?? STAGE_WIDTH) : null;
    }
    const file = fileOf(c.name);
    return file?.origin === "app" ? drawnWidth(file.tree) : null;
  };
  // What each is scaled down to its tile from. A system component is laid out at its own size, so
  // it is scaled once it is measured, its height with its width; an app component that gives its
  // width is drawn scaled from the first.
  const sizes = new Map<string, DrawnSize>();
  const framed = new Map<string, OpenedLayout>();
  const example = (c: ComponentMeta): DesignNode => {
    const own = ownWidth(c);
    const size =
      c.importFrom === APP_FROM && own !== null
        ? { width: own }
        : drawn[c.name];
    if (size) {
      sizes.set(c.name, size);
    }
    const id = `example:${c.name}`;
    const shown = exampleOf(c, fileOf(c.name), isOpenIn(c.name, null), next);
    if (shown.framed) {
      framed.set(id, shown.framed);
      return ownFrame(id, shown.framed, shown.node, STAGE_PAGE);
    }
    return {
      ...shown.node,
      id,
      ...(own !== null && { width: own }),
      // As wide as what it holds, to be scaled whole: a row's width would cut or wrap it.
      ...(own === null &&
        c.importFrom !== APP_FROM && { minWidth: "max-content" }),
    } as DesignNode;
  };
  const section = (
    title: string,
    items: readonly ComponentMeta[]
  ): DesignNode => ({
    children: [
      nameText(`section-label:${title}`, title, 14, { weight: 600 }),
      {
        children: items.map(
          (c): DesignNode => ({
            border: { color: RULE, width: 1 },
            children: [
              {
                align: "center",
                children: [example(c)],
                crossAlign: "center",
                height: STAGE_HEIGHT,
                id: `stage:${c.name}`,
                type: "row",
                width: "fill",
              },
              nameText(`title:${c.name}`, c.name, 13),
            ],
            gap: 12,
            id: pickId({ kind: "item", name: c.name }),
            padding: TILE_PADDING,
            radius: 10,
            type: "column",
            width: TILE,
          })
        ),
        gap: TILE_GAP,
        id: `section-items:${title}`,
        type: "row",
        wrap: true,
      },
    ],
    gap: 12,
    id: `section:${title}`,
    type: "column",
  });
  const byName = [...catalogue].sort((a, b) => a.name.localeCompare(b.name));
  const app = byName.filter((c) => c.importFrom === APP_FROM);
  const system = byName.filter((c) => c.importFrom !== APP_FROM);
  const root = sheet(
    "overview",
    [
      ...(app.length > 0 ? [section("App components", app)] : []),
      section(SYSTEM_SECTION, system),
    ],
    OVERVIEW_WIDTH,
    32
  );
  return {
    css: overviewCss(sizes, framed),
    frames: [...framed.keys()],
    name: "overview",
    root,
    title: "Every component",
  };
};

// ---- A system component's board ----

/** How a row or a column of the base is named: no member, no state. */
const BASE_WORD = "base";

/** A state's name over its column: the base is what an instance shows by default. */
const stateTitle = (state: ComponentState | null) =>
  state === null ? "Default" : `${state[0]?.toUpperCase()}${state.slice(1)}`;

/** A member that draws a square for an icon alone: Button's `icon`, an `icon-sm`. */
const ICON_MEMBER = /^icon(?:-|$)/;

/** A plus, drawn in the colour of what holds it: what an icon-sized component shows on its board. */
const PLUS_ICON = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round"><path d="M5 12h14M12 5v14"/></svg>'
)}`;

/** An example in an icon's size shows an icon in its label's place, as it would be used. */
const withIcon = (example: DesignNode, next: IdGenerator): DesignNode => {
  if (example.type !== "instance") {
    return example;
  }
  const { text: _label, ...instance } = example;
  return {
    ...instance,
    children: [
      {
        alt: "",
        height: 16,
        id: next("image"),
        src: PLUS_ICON,
        tint: "currentColor",
        type: "image",
        width: 16,
      },
    ],
  };
};

/** The frame a cell draws its component open in. */
const FRAME = "frame:";

/**
 * The component in one place of its look: its example, given the member and pinned in the state,
 * open where that place is seen only open.
 */
const cellOf = (
  meta: ComponentMeta | undefined,
  file: SystemComponentFile,
  place: LookPlace,
  next: IdGenerator
): DesignNode => {
  const { name } = file;
  const { state, variant } = place;
  const { framed, node: shown }: Example = meta
    ? exampleOf(meta, file, isOpenIn(name, state), next)
    : {
        framed: null,
        node: {
          component: name,
          from: SYSTEM_FROM,
          id: next("instance"),
          text: name,
          type: "instance",
        },
      };
  const example =
    variant && ICON_MEMBER.test(variant.member) ? withIcon(shown, next) : shown;
  const props = {
    ...(example.type === "instance" ? example.props : undefined),
    ...(variant && { [variant.axis]: variant.member }),
    ...(state && { [STATE_ATTRIBUTE]: state }),
    // What these draw besides their look: a Field shows its error while it is invalid.
    ...(state && PROP_STATES.includes(state) && { [state]: true }),
  };
  const entry = systemComponentOf(name);
  const drawn = {
    ...example,
    ...(Object.keys(props).length > 0 && { props }),
    ...(entry?.takesWidth && { width: entry.boardWidth ?? CELL_WIDTH }),
  } as DesignNode;
  // Named for what it stands for (B6): a click on it picks that place of the look.
  const id = cellId(place);
  return {
    align: "center",
    children: [framed ? ownFrame(`${FRAME}${id}`, framed, drawn) : drawn],
    crossAlign: "center",
    id,
    padding: 6,
    radius: 6,
    type: "row",
  };
};

/**
 * The matrix's stylesheet: a grid of a column for the members' names and one a state, so that a
 * state's cells line up under its name whatever each draws. A document lays out rows and
 * columns only, so the grid is written here (as Motion's animation is, B12).
 */
const gridCss = (id: string, columns: number) =>
  [
    `${nodeCss(id)} { display: grid !important; grid-template-columns: max-content repeat(${columns}, max-content); align-items: center; justify-items: center; column-gap: 16px; row-gap: 8px; }`,
    `${nodeCss(id)} > ${nodeCss("member:", "^=")} { justify-self: start; padding-right: 16px; }`,
    `${nodeCss(id)} > ${nodeCss("state:", "^=")} { padding-bottom: 4px; }`,
  ].join("\n");

/** The frames of their own a board's cells hold, and what they add to its stylesheet. */
const framesIn = (
  file: SystemComponentFile,
  root: DesignNode,
  css = ""
): Pick<Board, "css" | "frames"> => {
  const frames = [...walk(root)].flatMap(({ id }) =>
    id.startsWith(FRAME) ? [id] : []
  );
  const layout = opensOfNamed(file.name)?.layout;
  if (!layout || frames.length === 0) {
    return css ? { css } : {};
  }
  return {
    css: [css, openedCss(nodeCss(FRAME, "^="), layout)]
      .filter(Boolean)
      .join("\n"),
    frames,
  };
};

/**
 * A system component's boards: its matrix, a row a member of the axis its states are set in (or
 * its first), a column for its default and each state it is drawn in, the members and the states
 * named; then a board for each other axis, its members side by side under their names, each in
 * its default state. A component without an axis is one row of states.
 */
const systemComponentBoards = (
  file: SystemComponentFile,
  meta: ComponentMeta | undefined
): Board[] => {
  const next = boardIds();
  const axes = boardAxesOf(file, meta);
  const axis = rowAxisOf(file, axes, undefined);
  const members = axis ? (axes[axis] ?? []) : [];
  const states: (ComponentState | null)[] = [null, ...drawnStates(file)];
  const rows = members.length > 0 ? members : [null];
  const grid: DesignNode[] = [
    label("corner", "", 12),
    ...states.map((s) =>
      label(`state:${s ?? BASE_WORD}`, stateTitle(s), 12, { weight: 500 })
    ),
    ...rows.flatMap((member) => [
      nameText(`member:${member ?? BASE_WORD}`, member ?? "", 12),
      ...states.map((state) =>
        cellOf(
          meta,
          file,
          {
            state,
            variant: axis && member ? { axis, member } : null,
          },
          next
        )
      ),
    ]),
  ];
  const matrixRoot = sheet(
    "sheet",
    [{ children: grid, id: "matrix", type: "column" }],
    "hug"
  );
  const matrix: Board = {
    ...framesIn(file, matrixRoot, gridCss("matrix", states.length)),
    name: "matrix",
    root: matrixRoot,
    title: axis ? `${axis} × state` : "state",
  };
  const others = Object.keys(axes).filter((a) => a !== axis);
  return [
    matrix,
    ...others.map((other): Board => {
      const root = sheet(
        "sheet",
        [
          {
            children: (axes[other] ?? []).map(
              (member): DesignNode => ({
                children: [
                  cellOf(
                    meta,
                    file,
                    { state: null, variant: { axis: other, member } },
                    next
                  ),
                  label(`member:${other}=${member}`, member, 12),
                ],
                crossAlign: "center",
                gap: 4,
                id: `members:${other}=${member}`,
                type: "column",
              })
            ),
            crossAlign: "end",
            gap: 32,
            id: `axis:${other}`,
            type: "row",
          },
        ],
        "hug"
      );
      return {
        ...framesIn(file, root),
        name: `axis-${other}`,
        root,
        title: other,
      };
    }),
  ];
};

// ---- An app component's board ----

/** A variant of an app component as its board's name says it: `tone=featured`. */
export interface AppVariant {
  readonly member: string;
  readonly property: string;
}

/** The board showing the component with no choice set: one without choices has only this one. */
export const APP_DEFAULT_BOARD = "component";

/** The variants an app component is drawn in, a member of each choice, in the properties' order. */
export const appVariantsOf = (file: AppComponentFile): AppVariant[] =>
  file.properties.flatMap((p) =>
    p.kind === "choice"
      ? (p.members ?? []).map((member) => ({ member, property: p.name }))
      : []
  );

/** The board a variant is drawn on; `APP_DEFAULT_BOARD` for none. */
export const appBoardName = (variant: AppVariant | null) =>
  variant ? `${variant.property}=${variant.member}` : APP_DEFAULT_BOARD;

/** The variant a board of an app component draws; null for the component with no choice set. */
export const appVariantOfBoard = (name: string): AppVariant | null => {
  const eq = name.indexOf("=");
  return eq < 0
    ? null
    : { member: name.slice(eq + 1), property: name.slice(0, eq) };
};

/** The instance a board of an app component draws, which a click edits in place (ADR 0015). */
const APP_INSTANCE = "instance";

/**
 * How wide an app component's sheet is: its tree's width and the margins around it, a page's
 * when it fills what holds it, else as wide as it draws, but never so narrow that an empty
 * component cannot be found.
 */
const appSheetWidth = (tree: DesignNode): number | "hug" => {
  const { width } = tree as { width?: unknown };
  if (typeof width === "number") {
    return width + 48;
  }
  return width === "fill" ? BOARD_PAGE_WIDTH : "hug";
};

/**
 * What a board of an app component edits in place: its instance, given the variant's member, and
 * where the edits land, the variant's member, or the component's own fields for its choice's
 * default member and for none.
 */
export const appInPlace = (
  file: AppComponentFile,
  variant: AppVariant | null
): NonNullable<Board["inPlace"]> => {
  const own =
    variant !== null &&
    file.properties.find((p) => p.name === variant.property)?.default ===
      variant.member;
  return {
    instance: {
      component: file.name,
      from: APP_FROM,
      id: APP_INSTANCE,
      ...(variant && { props: { [variant.property]: variant.member } }),
      type: "instance",
    },
    variant: own ? null : variant,
  };
};

/**
 * An app component's boards (ADR 0016): a board a member of each choice, side by side, its
 * instance given that member (`tone=featured`); one with no choice is drawn once, as every
 * instance that sets nothing draws it.
 */
export const appComponentBoards = (
  file: AppComponentFile,
  /** The frame of the first page that places it, which a component filling a page is drawn at. */
  page: PageSize = DEFAULT_PAGE
): Board[] => {
  const variants = appVariantsOf(file);
  // A page's layout fills the page's height: drawn alone it would have none (ADR 0015).
  const fillsPage = (file.tree as { height?: unknown }).height === "fill";
  return (variants.length > 0 ? variants : [null]).map((variant): Board => {
    const inPlace = appInPlace(file, variant);
    const drawn: DesignNode = fillsPage
      ? ({ ...inPlace.instance, height: "fill", width: "fill" } as DesignNode)
      : inPlace.instance;
    return {
      inPlace,
      name: appBoardName(variant),
      root: {
        // Named for the variant it draws (B6): a click picks it, for the agents to be told.
        ...sheet(
          pickId({ board: appBoardName(variant), kind: "variant" }),
          [drawn],
          fillsPage ? page.width + 2 * SHEET_PADDING : appSheetWidth(file.tree)
        ),
        ...(fillsPage && { height: page.height + 2 * SHEET_PADDING }),
        minWidth: 240,
      },
      title: variant ? appBoardName(variant) : "as an instance",
    };
  });
};

/**
 * The boards of an item of the Library: the Overview's, a system component's (in its file, or
 * its default look when the project has none) or an app component's. None for a component the
 * Library does not have.
 */
export const libraryBoards = (
  item: string,
  catalogue: readonly ComponentMeta[],
  fileOf: (name: string) => ComponentFile | undefined,
  /** How big the Overview drew its components. */
  drawn: Readonly<Record<string, DrawnSize>> = {},
  /** The frame of the first page that places a component, by its name. */
  pageOf: (name: string) => PageSize | undefined = () => undefined
): Boards => {
  if (item === OVERVIEW) {
    return {
      boards: [overviewBoard(catalogue, fileOf, drawn)],
      direction: "column",
    };
  }
  const file = fileOf(item);
  if (!file) {
    return { boards: [], direction: "column" };
  }
  if (file.origin === "app") {
    return {
      boards: appComponentBoards(file, pageOf(item)),
      direction: "wrap",
    };
  }
  const meta = catalogue.find((c) => c.name === item);
  return {
    boards: systemComponentBoards(file, meta),
    direction: "column",
  };
};
