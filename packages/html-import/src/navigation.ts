/**
 * The menus and bars HTML names for a system component, each as that component and its props
 * (ADR 0010): by its role, or for a list of pages by its name, and for a site's menu by its lists
 * that open. One that holds more than its component's items can say is left to the rules, which
 * draw it as the boxes it is: every function here is null for it. Pure, and reads the DOM it is
 * given.
 */
import {
  attribute,
  collapsed,
  control,
  type Drawn,
  every,
  HELD,
  holdsOnly,
  isElement,
  LETTER_RE,
  type Named,
  namedBy,
  PRESSED,
  shownWords,
} from "./markup.ts";

/** An item of a list prop: its label, with where it goes and its keys. */
type Item = string | Readonly<Record<string, string>>;

/** An item, the element it is read from and how many of that one's details it does not say. */
interface Entry {
  readonly from: Element;
  readonly item: Item;
  readonly label: string;
  readonly left: number;
}

const PAGES_RE = /\bpagination\b/i;
const NUMBER_RE = /^(?:\d+|\d{1,3}(?:[,.'’ ]\d{3})+)$/;
const NOT_DIGITS_RE = /\D/g;
const WORD_RE = /[\p{L}\p{N}]/u;
const DOTS_RE = /^[.…⋯·\s]+$/;
/** What stands around a word that says a step: its arrow. */
const ARROWS_RE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const STEP_RE = /^(?:back|newer|next|older|prev)/i;
/** What ends a label and is not of it: a colon, and the arrow of what opens. */
const ENDS_RE = /[\s:▾▼▿⌄⏷]+$/;
const GAPS_RE = /[\s:▾▼▿⌄⏷]+/g;
/** The keys of a shortcut, as a menu writes them after its item's words. */
const KEYS_RE = /[⌘⌃⌥⇧⏎⌫]|^(?:alt|cmd|ctrl|shift)\b|^f\d{1,2}$/i;
/** A link that goes to no page: to its own, or to code it runs. */
const NOWHERE_RE = /^(?:#|javascript:)/i;
/** What words are read without: the keys beside them and the lists that open from them. */
const BESIDE = "kbd, ul, ol, [role=menu]";
const LISTS = "ul, ol";
/** A list that is only that: not a menubar, a tree or tabs. */
const PLAIN_LISTS =
  "ul:not([role]), ol:not([role]), ul[role=list], ol[role=list]";
const POPS = "[aria-haspopup]:not([aria-haspopup=false])";
const CURRENT = "[aria-current]:not([aria-current=false])";
/** The page a list of pages is on, by what it says of it or by its class. */
const CURRENT_PAGE = `${CURRENT}, .active, .current, .is-active, .is-current, .selected`;
/** The states of an item that no list of items has. */
const STATES =
  "[aria-checked=true], [aria-disabled=true], [aria-pressed=true], [disabled]";
const SEPARATORS = "hr, [role=separator]";
const SEPARATOR = "-";

/** The words an element holds, whatever opens from it left out. */
const wordsIn = (element: Element): string => {
  const copy = element.cloneNode(true) as Element;
  for (const beside of copy.querySelectorAll(BESIDE)) {
    beside.remove();
  }
  const own = [...copy.childNodes].some(
    (node) => !isElement(node) && collapsed(node.textContent) !== ""
  );
  const [first, ...more] = own
    ? []
    : [...copy.children].filter((part) => collapsed(part.textContent) !== "");
  // A name over a line about it: the name.
  return first && more.length > 0
    ? wordsIn(first)
    : collapsed(copy.textContent);
};
/** What names an element: its label, else its words. */
const nameOf = (element: Element) =>
  attribute(element, "aria-label") ?? wordsIn(element);

const hrefOf = (element: Element) => {
  const href = attribute(element, "href");
  return href && !NOWHERE_RE.test(href) ? href : undefined;
};

/** An element as the item called `label`; null for a label no item can have. */
const entryOf = (
  from: Element,
  called: string,
  drawn: Drawn,
  {
    href,
    shortcut = "",
  }: { readonly href?: string | undefined; readonly shortcut?: string } = {}
): Entry | null => {
  const label = called.replace(ENDS_RE, "");
  if (!label || label === SEPARATOR) {
    return null;
  }
  const shows = shownWords(from, drawn).replace(GAPS_RE, "");
  const saysMore =
    !from.hasAttribute("aria-label") &&
    shows !== `${label}${shortcut}`.replace(GAPS_RE, "");
  const states =
    from.querySelectorAll(STATES).length + Number(from.matches(STATES));
  return {
    from,
    item:
      href || shortcut
        ? { label, ...(href && { href }), ...(shortcut && { shortcut }) }
        : label,
    label,
    left: states + Number(saysMore) + Number(!href && Boolean(hrefOf(from))),
  };
};
/** The heading of the items after it. */
const headed = (heading: Entry): Entry => ({
  ...heading,
  item: `${heading.label}:`,
});
const separator = (from: Element): Entry => ({
  from,
  item: SEPARATOR,
  label: "",
  left: 0,
});

/** Entries with one separator between those it parts, and none at either end. */
const parted = (entries: readonly Entry[]): Entry[] =>
  entries.filter(
    ({ item }, at) =>
      item !== SEPARATOR ||
      (at > 0 &&
        entries[at - 1]?.item !== SEPARATOR &&
        entries.slice(at).some((later) => later.item !== SEPARATOR))
  );

/** A component of a list of entries, with what they leave out. */
const listed = (
  component: string,
  entries: readonly Entry[],
  props: Readonly<Record<string, string | undefined>> = {}
): Named | null =>
  entries.length > 0
    ? {
        ...control(component, {
          ...props,
          items: entries.map((entry) => entry.item),
        }),
        left: { itemDetail: entries.reduce((sum, { left }) => sum + left, 0) },
      }
    : null;

/** Something a list of pages shows: a link or a button, words of its own, or an icon, which has none. */
interface Cell {
  readonly from: Element;
  readonly pressed: boolean;
  readonly words: string;
}
const cellsIn = (element: Element, drawn: Drawn): Cell[] =>
  [...element.childNodes].flatMap((node): Cell[] => {
    if (!isElement(node)) {
      const words = collapsed(node.textContent);
      return words && node.nodeName === "#text"
        ? [{ from: element, pressed: false, words }]
        : [];
    }
    if (!drawn.shown(node)) {
      return [];
    }
    return node.matches(`${PRESSED}, svg`)
      ? [
          {
            from: node,
            pressed: node.matches(PRESSED),
            words: shownWords(node, drawn),
          },
        ]
      : cellsIn(node, drawn);
  });
const pageIn = ({ words }: Cell) =>
  NUMBER_RE.test(words) ? Number(words.replace(NOT_DIGITS_RE, "")) : null;

/** The page a list is on: the one it marks, else the one that is no link or is filled alone. */
const currentIn = (
  nav: Element,
  pages: readonly Cell[],
  drawn: Drawn
): Cell | undefined => {
  const marks: ((cell: Cell) => boolean)[] = [
    ({ from }) => {
      const mark = from.closest(CURRENT_PAGE);
      return mark !== null && mark !== nav && nav.contains(mark);
    },
    ({ pressed }) => !pressed,
    ({ from }) => drawn.painted(from),
  ];
  return marks
    .map((mark) => pages.filter(mark))
    .find((found) => found.length === 1)?.[0];
};

/** What a step beside the pages says: undefined for its component's own words, empty for an arrow. */
const stepWords = (step: Cell | undefined, fallback: string) => {
  const words = step?.words.replace(ARROWS_RE, "");
  return words === fallback ? undefined : words;
};

/** A list of pages: as many as the last it numbers, with one step at most on either side. */
const paginationOf = (nav: Element, drawn: Drawn): Named | null => {
  const cells = cellsIn(nav, drawn);
  const first = cells.findIndex((cell) => pageIn(cell) !== null);
  const last = cells.findLastIndex((cell) => pageIn(cell) !== null);
  const within = cells.slice(Math.max(0, first), last + 1);
  const pages = within.filter((cell) => pageIn(cell) !== null);
  const numbers = pages.map((cell) => pageIn(cell) ?? 0);
  const before = cells
    .slice(0, Math.max(0, first))
    .filter(({ words }) => !DOTS_RE.test(words));
  const after = cells.slice(last + 1);
  const isStep = ({ pressed, words }: Cell) =>
    !DOTS_RE.test(words) &&
    (pressed || !WORD_RE.test(words) || STEP_RE.test(words));
  if (
    pages.length === 0 ||
    nav.querySelector(HELD) ||
    before.length > 1 ||
    after.length > 1 ||
    ![...before, ...after].every(isStep) ||
    !within.every(
      (cell) => pages.includes(cell) || !WORD_RE.test(cell.words)
    ) ||
    numbers.some((n, at) => n <= (numbers[at - 1] ?? 0))
  ) {
    return null;
  }
  const current = currentIn(nav, pages, drawn);
  return {
    ...control("Pagination", {
      next: stepWords(after[0], "Next"),
      page: current && (pageIn(current) ?? undefined),
      pageCount: numbers.at(-1),
      previous: stepWords(before[0], "Previous"),
    }),
    left: { currentPage: current ? 0 : 1 },
  };
};

/** A menu's item: its words, and the keys after them. */
const menuItemOf = (item: Element, drawn: Drawn): Entry | null => {
  if (item.querySelector(LISTS)) {
    return null;
  }
  const last = item.lastElementChild;
  const keys =
    item.querySelector("kbd") ??
    (last && KEYS_RE.test(collapsed(last.textContent)) ? last : null);
  const shortcut = keys ? collapsed(keys.textContent) : "";
  const name = nameOf(item);
  const label =
    keys && keys === last && name.endsWith(shortcut)
      ? name.slice(0, -shortcut.length).trim()
      : name;
  return entryOf(item, label, drawn, { shortcut });
};

/** The menu a bar's item opens: the one it names, one inside it, or the one beside it. */
const menuOf = (item: Element): Element | undefined =>
  [
    namedBy(item, "aria-controls"),
    namedBy(item, "aria-owns"),
    item.querySelector(`[role=menu], ${LISTS}`),
    item.nextElementSibling,
  ].find((menu) => menu?.matches(`[role=menu], ${LISTS}`)) ?? undefined;

/** The items of a menu, closed or not; null for one with a menu in it, or anything but items. */
const menuItemsOf = (menu: Element, drawn: Drawn): Entry[] | null => {
  const items = [
    ...menu.querySelectorAll(`[role^=menuitem], ${SEPARATORS}`),
  ].filter(drawn.shown);
  const isFlat =
    !menu.querySelector(`[role=menu], ${POPS}, ${HELD}`) &&
    [...menu.querySelectorAll(LISTS)].every(drawn.shown) &&
    holdsOnly(menu, new Set(items), drawn);
  const entries =
    isFlat &&
    every(
      items.map((item) =>
        item.matches(SEPARATORS) ? separator(item) : menuItemOf(item, drawn)
      )
    );
  return entries ? parted(entries) : null;
};

/** A bar of menus: each of its items a heading, those of the menu it opens after it. */
const menubarOf = (bar: Element, drawn: Drawn): Named | null => {
  const items = [...bar.querySelectorAll("[role=menuitem]")].filter(
    (item) =>
      drawn.shown(item) && item.closest("[role=menu], [role=menubar]") === bar
  );
  const menus = items.map(menuOf).filter((menu) => menu !== undefined);
  const headings = items.filter(
    (item) => !menus.some((menu) => menu.contains(item))
  );
  if (
    bar.querySelector(HELD) ||
    !holdsOnly(bar, new Set([...headings, ...menus]), drawn)
  ) {
    return null;
  }
  const entries = every(
    headings.map((from) => {
      const menu = menuOf(from);
      // The words of a menu inside its heading are the menu's.
      const heading = entryOf(from, nameOf(from), {
        ...drawn,
        shown: (element) => element !== menu && drawn.shown(element),
      });
      const inside = menu ? menuItemsOf(menu, drawn) : [];
      return heading && inside && [headed(heading), ...inside];
    })
  );
  return entries && listed("Menubar", entries.flat());
};

/** Boxes that only gather the tools inside them. */
const GATHERS = new Set([null, "group", "none", "presentation"]);

/** What an element of a bar is among its tools: a tool, a separator or more of them; null for anything else. */
const toolsOf = (part: Element, drawn: Drawn): readonly Entry[] | null => {
  if (!drawn.shown(part)) {
    return [];
  }
  if (part.matches(SEPARATORS)) {
    return [separator(part)];
  }
  if (part.matches(PRESSED)) {
    const tool = entryOf(part, nameOf(part), drawn, { href: hrefOf(part) });
    return tool && [tool];
  }
  if (!GATHERS.has(part.getAttribute("role")) || part.matches("svg")) {
    return null;
  }
  // A thin box between the tools is one drawn as a line.
  return part.childNodes.length === 0 && drawn.painted(part)
    ? [separator(part)]
    : toolsIn(part, drawn);
};

/** The tools of a bar, in order; null when it holds anything else. */
function toolsIn(element: Element, drawn: Drawn): Entry[] | null {
  return (
    every(
      [...element.childNodes].map((node) => {
        if (isElement(node)) {
          return toolsOf(node, drawn);
        }
        return node.nodeName === "#text" && collapsed(node.textContent) !== ""
          ? null
          : [];
      })
    )?.flat() ?? null
  );
}

const toolbarOf = (bar: Element, drawn: Drawn): Named | null => {
  const tools = bar.querySelector(HELD) ? null : toolsIn(bar, drawn);
  return (
    tools &&
    listed("Toolbar", parted(tools), {
      orientation:
        attribute(bar, "aria-orientation") === "vertical"
          ? "vertical"
          : undefined,
    })
  );
};

/** An item of a site's menu, by what it is pressed with and what its words are. */
interface Opener {
  /** The one of them that says its name; none when its own words do. */
  readonly named: Element | undefined;
  /** Its links and buttons, the panel's left out. */
  readonly pressed: readonly Element[];
  /** Its words outside all of these. */
  readonly words: string;
}
const openerOf = (item: Element, panel: Element, drawn: Drawn): Opener => {
  const pressed = [...item.querySelectorAll(PRESSED)].filter(
    (one) => drawn.shown(one) && !panel.contains(one)
  );
  const words = shownWords(item, drawn, new Set([panel, ...pressed]));
  const named =
    pressed.find((one) => LETTER_RE.test(shownWords(one, drawn))) ??
    (words ? undefined : pressed[0]);
  return { named, pressed, words };
};

/** The box a site's menu opens under one of its items; null for a list that is always there. */
const panelOf = (item: Element, bar: Element, drawn: Drawn): Element | null => {
  const list = item.querySelector(LISTS);
  if (!list) {
    return null;
  }
  const boxes = [list];
  for (
    let box = list.parentElement;
    box && box !== item;
    box = box.parentElement
  ) {
    boxes.push(box);
  }
  const panel = boxes.at(-1) ?? list;
  const { named, words } = openerOf(item, panel, drawn);
  const opener = named && !words ? named : item;
  const pops =
    drawn.direction(bar) !== "column" &&
    [item, opener].some((one) => one.matches(POPS)) &&
    opener.getAttribute("aria-expanded") !== "true";
  return pops ||
    boxes.some(drawn.placed) ||
    (drawn.direction(bar) === "row" && boxes.some(drawn.folded))
    ? panel
    : null;
};

/** A link of a site's menu. */
const siteLinkOf = (link: Element, drawn: Drawn) =>
  entryOf(link, wordsIn(link) || nameOf(link), drawn, { href: hrefOf(link) });

/** An item of a site's menu that opens nothing: its one link, or its words. */
const plainEntryOf = (item: Element, drawn: Drawn): Entry[] | null => {
  const [link, ...more] = [...item.querySelectorAll(PRESSED)].filter(
    drawn.shown
  );
  if (!link && holdsOnly(item, new Set(), drawn)) {
    return item.querySelector("svg") ? null : [];
  }
  const entry = siteLinkOf(link ?? item, drawn);
  return entry &&
    more.length === 0 &&
    !item.querySelector(`${LISTS}, ${POPS}`) &&
    (!link || holdsOnly(item, new Set([link]), drawn))
    ? [entry]
    : null;
};

/** An item of a site's menu and the links of the panel it opens. */
const panelEntriesOf = (
  item: Element,
  panel: Element,
  drawn: Drawn
): Entry[] | null => {
  const { named, pressed, words } = openerOf(item, panel, drawn);
  const others = pressed.filter((one) => one !== named);
  if (
    (named && words) ||
    others.some((one) => LETTER_RE.test(shownWords(one, drawn)))
  ) {
    return null;
  }
  const heading = named
    ? entryOf(named, wordsIn(named) || nameOf(named), drawn)
    : entryOf(item, words, {
        ...drawn,
        shown: (element) =>
          element !== panel &&
          !others.includes(element) &&
          drawn.shown(element),
      });
  const links = [...panel.querySelectorAll("a")].filter(drawn.shown);
  const inside =
    [...panel.querySelectorAll(`${LISTS} :is(${LISTS})`)].every(drawn.shown) &&
    holdsOnly(panel, new Set(links), drawn) &&
    every(links.map((link) => siteLinkOf(link, drawn)));
  return heading && inside && inside.length > 0
    ? [headed(heading), ...inside]
    : null;
};

/**
 * A site's menu: a list some of whose items open a list of links. One whose lists are all there
 * at once, a sidebar's or a footer's, is none.
 */
const siteMenuOf = (bar: Element, drawn: Drawn): Named | null => {
  const items = [...bar.children].filter(drawn.shown);
  const panels = items.map((item) => panelOf(item, bar, drawn));
  if (panels.every((panel) => panel === null) || bar.querySelector(HELD)) {
    return null;
  }
  const groups = every(
    items.map((item, at) => {
      const panel = panels[at];
      if (panel) {
        return panelEntriesOf(item, panel, drawn);
      }
      const plain = plainEntryOf(item, drawn);
      // A separator ends the panel before it.
      return plain && plain.length > 0 && panels[at - 1]
        ? [separator(item), ...plain]
        : plain;
    })
  );
  const entries = groups?.flat() ?? [];
  return listed("NavigationMenu", parted(entries), {
    current: entries.find(({ from }) => from.matches(CURRENT))?.label,
  });
};

/** A `nav` holding its menu alone, or the menu of one that holds more. */
const navigationMenuOf = (element: Element, drawn: Drawn): Named | null => {
  if (!element.matches("nav, [role=navigation]")) {
    return element.closest("nav") && !element.parentElement?.closest("li")
      ? siteMenuOf(element, drawn)
      : null;
  }
  const [only, ...more] = [...element.children].filter(drawn.shown);
  return only && more.length === 0 && only.matches(PLAIN_LISTS)
    ? siteMenuOf(only, drawn)
    : null;
};

/** The component a menu, a bar or a list of pages comes in as; null for one no component can say. */
export const navigationOf = (element: Element, drawn: Drawn): Named | null => {
  const role = element.getAttribute("role");
  if (role === "menubar") {
    return menubarOf(element, drawn);
  }
  if (role === "toolbar") {
    return toolbarOf(element, drawn);
  }
  if (element.matches("nav, [role=navigation]")) {
    return PAGES_RE.test(element.getAttribute("aria-label") ?? "")
      ? paginationOf(element, drawn)
      : navigationMenuOf(element, drawn);
  }
  return element.matches(PLAIN_LISTS) ? navigationMenuOf(element, drawn) : null;
};
