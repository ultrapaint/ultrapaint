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
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import { tokenRef } from "@ultrapaint/design-document/tokens";
import {
  axesOf,
  systemComponentOf,
} from "@ultrapaint/system-components/catalogue";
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
  return COMPONENT_STATES.filter(
    (s) =>
      own.includes(s) &&
      (set.has(s) || ["hover", "focus", ...PROP_STATES].includes(s))
  );
};

/** How wide a board draws what a page would fill: an app component without a width of its own. */
const BOARD_PAGE_WIDTH = 1200;

/** How wide a system component's board draws one that `takesWidth`, unless its entry says how wide. */
const CELL_WIDTH = 240;

/** A tile of the Overview, its padding, and the gap between two. */
const TILE = 200;
const TILE_PADDING = 12;
const TILE_GAP = 16;

/** What a tile shows a component in: its width but its padding. */
const STAGE_WIDTH = TILE - 2 * TILE_PADDING;

/** How much the Overview scales an app component drawn `width` wide to fit its tile. */
const stageScale = (width: number) =>
  width > STAGE_WIDTH ? STAGE_WIDTH / width : 1;

/** How wide an app component's tree draws by itself; null when it hugs what it holds. */
const drawnWidth = (tree: DesignNode): number | null => {
  const { width } = tree as { width?: unknown };
  if (typeof width === "number") {
    return width;
  }
  return width === "fill" ? BOARD_PAGE_WIDTH : null;
};

/**
 * How wide the Overview drew its app components, from what it measured of them (`example:<Name>`)
 * drawn at the scale the widths it knew gave them: the same record while none moved by a pixel or
 * more, so that drawing them again at the scale they give measures them the same.
 */
export const drawnWidths = (
  apps: readonly string[],
  rects: Readonly<Record<string, { readonly width: number }>>,
  was: Readonly<Record<string, number>>
): Readonly<Record<string, number>> => {
  const next: Record<string, number> = {};
  for (const name of apps) {
    const rect = rects[`example:${name}`];
    const known = was[name];
    // Measured as scaled: its own width is the scale undone.
    const width = rect
      ? rect.width / (known === undefined ? 1 : stageScale(known))
      : known;
    if (width !== undefined) {
      next[name] =
        known !== undefined && Math.abs(known - width) < 1 ? known : width;
    }
  }
  const same =
    Object.keys(next).length === Object.keys(was).length &&
    Object.entries(next).every(([k, v]) => was[k] === v);
  return same ? was : next;
};

/**
 * The Overview's stylesheet: a tile shows what fits in it, and an app component wider than a tile
 * scaled down to it (a document cannot scale what it draws; B12's one exception, a board's own).
 */
const overviewCss = (
  wide: readonly { readonly name: string; readonly width: number }[]
) =>
  [
    `${nodeCss("stage:", "^=")} { overflow: hidden; justify-content: safe center; }`,
    ...wide.map(
      (w) =>
        `${nodeCss(`example:${w.name}`)} { zoom: ${stageScale(w.width).toFixed(4)}; flex-shrink: 0; }`
    ),
  ].join("\n");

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

/**
 * A component as its catalogue's example has it, closed when the example is open: a dialog drawn
 * open covers the whole board, and a toast goes to its corner.
 */
const exampleOf = (
  c: ComponentMeta,
  next: ReturnType<typeof makeIdGenerator>
): DesignNode => {
  const instance = newInstance(c, next);
  return instance.props?.open === true
    ? { ...instance, props: { ...instance.props, open: false } }
    : instance;
};

/**
 * Every component in its default look, App components then System components, each in a tile
 * named for it (`item:<Name>`) under its name.
 */
export const overviewBoard = (
  catalogue: readonly ComponentMeta[],
  fileOf: (name: string) => ComponentFile | undefined = () => undefined,
  /** How wide the app components that hug what they hold were drawn, by name. */
  drawn: Readonly<Record<string, number>> = {}
): Board => {
  const next = makeIdGenerator();
  // An app component wider than a tile is drawn at its width and scaled down to the tile: the
  // width its tree gives, else the one it was drawn at.
  const widths = new Map(
    catalogue.flatMap((c) => {
      const file = c.importFrom === APP_FROM ? fileOf(c.name) : undefined;
      const own = file?.origin === "app" ? drawnWidth(file.tree) : null;
      const width = own ?? drawn[c.name];
      return width === undefined ? [] : [[c.name, { own, width }] as const];
    })
  );
  const wide = [...widths].flatMap(([name, { width }]) =>
    width > STAGE_WIDTH ? [{ name, width }] : []
  );
  const example = (c: ComponentMeta): DesignNode => {
    const own = widths.get(c.name)?.own;
    return {
      ...exampleOf(c, next),
      id: `example:${c.name}`,
      ...(typeof own === "number" && { width: own }),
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
                height: 104,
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
  return {
    css: overviewCss(wide),
    name: "overview",
    root: sheet(
      "overview",
      [
        ...(app.length > 0 ? [section("App components", app)] : []),
        section("System components", system),
      ],
      OVERVIEW_WIDTH,
      32
    ),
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
const withIcon = (
  example: DesignNode,
  next: ReturnType<typeof makeIdGenerator>
): DesignNode => {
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

/** The component in one place of its look: its example, given the member and pinned in the state. */
const cellOf = (
  meta: ComponentMeta | undefined,
  name: string,
  place: LookPlace,
  next: ReturnType<typeof makeIdGenerator>
): DesignNode => {
  const { state, variant } = place;
  const shown: DesignNode = meta
    ? exampleOf(meta, next)
    : {
        component: name,
        from: SYSTEM_FROM,
        id: next("instance"),
        text: name,
        type: "instance",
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
  const takesWidth = systemComponentOf(name)?.takesWidth;
  return {
    align: "center",
    children: [
      {
        ...example,
        ...(Object.keys(props).length > 0 && { props }),
        ...(takesWidth && {
          width: takesWidth === true ? CELL_WIDTH : takesWidth,
        }),
      } as DesignNode,
    ],
    crossAlign: "center",
    // Named for what it stands for (B6): a click on it picks that place of the look.
    id: cellId(place),
    padding: 6,
    radius: 6,
    type: "row",
  };
};

/**
 * The matrix's stylesheet: a grid of a column for the members' names and one a state, so that a
 * state's cells line up under its name whatever each draws. A document lays out rows and
 * columns only; a grid is the one thing written here (as Motion's animation is, B12).
 */
const gridCss = (id: string, columns: number) =>
  [
    `${nodeCss(id)} { display: grid !important; grid-template-columns: max-content repeat(${columns}, max-content); align-items: center; justify-items: center; column-gap: 16px; row-gap: 8px; }`,
    `${nodeCss(id)} > ${nodeCss("member:", "^=")} { justify-self: start; padding-right: 16px; }`,
    `${nodeCss(id)} > ${nodeCss("state:", "^=")} { padding-bottom: 4px; }`,
  ].join("\n");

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
  const next = makeIdGenerator();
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
          file.name,
          {
            state,
            variant: axis && member ? { axis, member } : null,
          },
          next
        )
      ),
    ]),
  ];
  const matrix: Board = {
    css: gridCss("matrix", states.length),
    name: "matrix",
    root: sheet(
      "sheet",
      [{ children: grid, id: "matrix", type: "column" }],
      "hug"
    ),
    title: axis ? `${axis} × state` : "state",
  };
  const others = Object.keys(axes).filter((a) => a !== axis);
  return [
    matrix,
    ...others.map(
      (other): Board => ({
        name: `axis-${other}`,
        root: sheet(
          "sheet",
          [
            {
              children: (axes[other] ?? []).map(
                (member): DesignNode => ({
                  children: [
                    cellOf(
                      meta,
                      file.name,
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
        ),
        title: other,
      })
    ),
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
  /** How wide the Overview drew the app components that hug what they hold. */
  drawn: Readonly<Record<string, number>> = {},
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
