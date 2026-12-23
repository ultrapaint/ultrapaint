/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
/**
 * What the families' views are drawn with (`components.tsx`, ADR 0015): what the renderer gives a
 * view, the marks its parts carry, a popup's place in the frame, and the glyphs.
 */

import { useFieldControl } from "@ui-sdk/react/field";
import type { ItemDetail } from "@ultrapaint/contracts/catalogue";
import {
  type ComponentProps,
  type CSSProperties,
  cloneElement,
  createElement,
  type FocusEvent,
  type ReactElement,
  type ReactNode,
  useId,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useComponentFrame } from "../frame.ts";
import { SEPARATOR, titleOf } from "../list-items.ts";

/**
 * An item of a list, as a Select or a Menu has one: its label, the picture a template may show
 * (ADR 0015), where a NavigationMenu's or a Toolbar's link goes, the keys a command or a menu says it has,
 * what a step is about, when an event was, and when a span of time starts and how long it lasts, in
 * milliseconds.
 */
export interface ListItem {
  readonly description?: string | undefined;
  readonly duration?: number | undefined;
  readonly href?: string | undefined;
  readonly image?: string | undefined;
  readonly label: string;
  readonly shortcut?: string | undefined;
  readonly start?: number | undefined;
  readonly time?: string | undefined;
}

/** What the renderer gives a system component besides its instance's props. */
export interface SystemComponentProps {
  readonly children?: ReactNode;
  /** Draws an item of its list from the look's template; its label alone without one. */
  readonly drawItem?: ((item: ListItem) => ReactNode) | undefined;
  readonly onClickCapture?: (event: {
    preventDefault: () => void;
    stopPropagation: () => void;
  }) => void;
  /** The nodes of each named slot. */
  readonly slots?: Readonly<Record<string, ReactNode>>;
  readonly style?: CSSProperties;
  readonly [prop: string]: unknown;
}

/** Views by the name their instances give. */
export type SystemComponentViews = Readonly<
  Record<string, (props: SystemComponentProps) => ReactNode>
>;

/** The marks of the node (`data-*`), its box and a link's handler: what the instance's element carries. */
export const marksOf = (props: SystemComponentProps) => {
  const marks: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("data-") && value !== undefined) {
      marks[key] = value;
    }
  }
  return marks;
};

/** What the instance's own element carries: its marks and box, and the layout it takes (`data-system`). */
export const rootOf = (props: SystemComponentProps, system: string) => ({
  ...marksOf(props),
  "data-slot": "root",
  "data-system": system,
  onClickCapture: props.onClickCapture,
  style: props.style,
});

/**
 * The marks a portalled part carries: the node's (so it is pointed at and measured as the
 * instance), and the component's for the looks as a portal (`data-ed-p`), not as its root.
 */
export const portalMarksOf = (props: SystemComponentProps) => {
  const { "data-ed-c": component, ...marks } = marksOf(props);
  return component === undefined ? marks : { ...marks, "data-ed-p": component };
};

export const str = (value: unknown, fallback = ""): string => {
  if (typeof value === "string") {
    return value;
  }
  return typeof value === "number" ? String(value) : fallback;
};
/** The language of a date or a time whose design names none: the canvas has no page to take one from. */
export const DEFAULT_LOCALE = "en-US";
/** The way a component that lies in a row unless it is told otherwise is laid out. */
export const orientationOf = (props: SystemComponentProps) =>
  str(props.orientation) === "vertical" ? "vertical" : "horizontal";
export const bool = (value: unknown) => value === true;
export const num = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
/**
 * A language `Intl` has the words of. One half typed in the inspector would throw, and one it does
 * not have, as "english", would be drawn in the machine's own.
 */
export const localeOf = (props: SystemComponentProps) => {
  try {
    const [known] = Intl.DateTimeFormat.supportedLocalesOf(str(props.locale));
    return known ?? DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
};
/** What an item may say besides its label: in words, and as numbers; the catalogue says which a component's do. */
const DETAILS = [
  "description",
  "href",
  "image",
  "shortcut",
  "time",
] as const satisfies readonly (ItemDetail | "image")[];
const NUMBERS = ["duration", "start"] as const satisfies readonly ItemDetail[];
/**
 * A list prop: an array of labels or of items (`ListItem`), or a string of comma-separated labels
 * as a person might type it.
 */
export const items = (value: unknown): ListItem[] => {
  if (Array.isArray(value)) {
    return value
      .map((item): ListItem => {
        if (typeof item === "object" && item !== null && "label" in item) {
          const given = item as Record<string, unknown>;
          return {
            ...Object.fromEntries(
              DETAILS.flatMap((key) =>
                str(given[key]) ? [[key, str(given[key])]] : []
              )
            ),
            ...Object.fromEntries(
              NUMBERS.flatMap((key) =>
                Number.isFinite(given[key]) ? [[key, given[key]]] : []
              )
            ),
            label: str(given.label),
          };
        }
        return { label: str(item) };
      })
      .filter((item) => item.label !== "");
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => ({ label: item.trim() }))
      .filter((item) => item.label !== "");
  }
  return [];
};
/** A part of a list under a heading: a menu of a Menubar, a group of a Command. */
export interface ListSection {
  readonly items: readonly ListItem[];
  /** Its heading; empty for what comes before the first. */
  readonly label: string;
}
/** A list prop by its sections: an item that ends in a colon (`File:`) is the heading of those after it. */
export const sectionsOf = (value: unknown): ListSection[] => {
  const sections: { items: ListItem[]; label: string }[] = [];
  for (const item of items(value)) {
    const heading = titleOf(item.label);
    if (heading) {
      sections.push({ items: [], label: heading });
      continue;
    }
    const last = sections.at(-1);
    if (last) {
      last.items.push(item);
    } else {
      sections.push({ items: [item], label: "" });
    }
  }
  return sections;
};
/** The item that parts its neighbours: a line drawn between them, or the end of a NavigationMenu's panel. */
export const isSeparator = (item: ListItem) => item.label === SEPARATOR;
/** The labels of a list prop, each once. */
export const labelsOf = (value: unknown): string[] => [
  ...new Set(items(value).map((item) => item.label)),
];
/** The items of a list prop, the first of each label. */
export const optionsOf = (value: unknown): ListItem[] =>
  items(value).filter(
    (item, at, all) => all.findIndex((o) => o.label === item.label) === at
  );
/**
 * The element a ui-sdk part renders, under the catalogue's name for it. The part marks its element
 * with ui-sdk's own name (`select-content`) over any it is given, but not over its `render`'s.
 */
export const named = (
  slot: string,
  tag: "a" | "button" | "div" | "h2" | "p" | "span" = "div"
) => createElement(tag, { "data-slot": slot });
/** The marks ui-sdk gives the page it is on, the current step or event and those done. */
export interface Marks {
  readonly "data-complete"?: string;
  readonly "data-current"?: string;
}
/** A part so marked, in the states a look draws a selected one and a checked one in. */
export const Marked = ({
  slot,
  tag: Tag = "span",
  ...part
}: ComponentProps<"button"> &
  Marks & {
    readonly slot: string;
    readonly tag?: "button" | "div" | "li" | "span";
  }) => {
  const Element = Tag as "button";
  return (
    <Element
      {...part}
      data-active={part["data-current"]}
      data-checked={part["data-complete"]}
      data-slot={slot}
    />
  );
};
/**
 * What a control or a trigger drawn as a `<span>` says of itself. ui-sdk adds it once it runs, and
 * the markup at rest never does (ADR 0010).
 */
export const pressable = { role: "button", tabIndex: 0 } as const;
/** An address that is no page of the design: one with a scheme (another site, `mailto:`, `tel:`), or a host after two slashes. */
const ELSEWHERE_RE = /^(?:[a-z][a-z\d+.-]*:|[/\\]{2})/i;
/**
 * The same of one that is a link, to where it goes: a page of the design the editor follows, as it
 * does any link to one (`interceptLinks`), and another site in a tab of its own, not over the editor.
 */
export const linkTo = (href: string) => ({
  href: href || undefined,
  role: "link",
  tabIndex: 0,
  ...(ELSEWHERE_RE.test(href) && { rel: "noreferrer", target: "_blank" }),
});
export const tabStop = (disabled: boolean) => ({ tabIndex: disabled ? -1 : 0 });
/** Whether a slot was given anything to draw. */
export const has = (node: ReactNode) =>
  node !== undefined && node !== null && node !== false;

/** The marks the looks find a portal by: the component as a portal, its variant props, a pinned state. */
export const specMarksOf = (props: SystemComponentProps) => ({
  "data-ed-p": props["data-ed-c"],
  "data-ed-state": props["data-ed-state"],
  "data-ed-v": props["data-ed-v"],
});

/** Whether the view is markup at rest (ADR 0010), which nothing opens or moves: there is no frame around it. */
export const useAtRest = () => useComponentFrame().container === null;

/** Its children in the frame's body, where popups go; nothing without a frame (markup at rest). */
export const InFrame = ({ children }: { readonly children: ReactNode }) => {
  const { container } = useComponentFrame();
  return container ? createPortal(children, container) : null;
};

/** Under what opens it, from its start. */
export const BESIDE = { align: "start", offset: 6, side: "bottom" } as const;

/** What an item of a list says: the look's template drawn for it, or its label. */
export const itemBody = (
  { drawItem }: SystemComponentProps,
  item: ListItem
): ReactNode => (drawItem ? drawItem(item) : item.label);

/** A command's or a menu item's body: what it says, and the keys it is said to have. */
export const bodyWithKeys = (
  item: ListItem,
  props: SystemComponentProps,
  shortcutSlot: string
) => (
  <>
    <div>{itemBody(props, item)}</div>
    {item.shortcut ? <kbd data-slot={shortcutSlot}>{item.shortcut}</kbd> : null}
  </>
);

/** What a popup beside its trigger carries: the marks of a portal, painted in the frame itself. */
export const anchoredProps = (props: SystemComponentProps) => ({
  ...portalMarksOf(props),
  // The boundary is already kept in from the frame's edges.
  collisionPadding: 0,
  "data-system-portal": "",
  inline: true,
});

/** The trigger of what lies over the page. */
export const overPageTrigger = (props: SystemComponentProps, open: boolean) => (
  <span
    // Closed, the trigger is the instance on the page; open, what it opens is.
    {...(open ? {} : marksOf(props))}
    {...pressable}
    data-slot="trigger"
    data-system="trigger"
    onClickCapture={props.onClickCapture}
  />
);

/** What the content of one takes, `at` its part's name. */
export const overPageProps = (
  props: SystemComponentProps,
  at: string,
  { interactive, open }: { interactive: boolean; open: boolean }
) =>
  ({
    ...specMarksOf(props),
    ...(open ? portalMarksOf(props) : {}),
    "data-system-portal": "",
    finalFocus: interactive ? undefined : "none",
    initialFocus: interactive ? undefined : "none",
    inline: true,
    render: named(at),
    style: props.style,
  }) as const;

/**
 * A glyph's stroke follows the look's icons (ADR 0007): `--icon-stroke` is Lucide's on its 24px
 * grid, these are drawn on 16, a little lighter.
 */
const GLYPH_STROKE = { strokeWidth: "calc(var(--icon-stroke, 2) * 0.75)" };

export const Chevron = () => (
  <svg aria-hidden viewBox="0 0 16 16">
    <path
      d="m4 6 4 4 4-4"
      fill="none"
      stroke="currentColor"
      style={GLYPH_STROKE}
    />
  </svg>
);
export const Check = () => (
  <svg aria-hidden viewBox="0 0 16 16">
    <path
      d="m3.5 8.5 3 3 6-7"
      fill="none"
      stroke="currentColor"
      style={{ strokeWidth: "calc(var(--icon-stroke, 2) * 0.875)" }}
    />
  </svg>
);
export const Search = () => (
  <svg aria-hidden viewBox="0 0 16 16">
    <path
      d="M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM10.25 10.25l3.25 3.25"
      fill="none"
      stroke="currentColor"
      style={GLYPH_STROKE}
    />
  </svg>
);
export const Cross = () => (
  <svg aria-hidden viewBox="0 0 16 16">
    <path
      d="m4 4 8 8M12 4l-8 8"
      fill="none"
      stroke="currentColor"
      style={GLYPH_STROKE}
    />
  </svg>
);

/** An icon drawn on Lucide's 24px grid, by the paths of its lines. */
const Lined = ({ lines }: { readonly lines: string }) => (
  <svg aria-hidden viewBox="0 0 24 24">
    <path
      d={lines}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ strokeWidth: "var(--icon-stroke, 2)" }}
    />
  </svg>
);
export const Minus = () => <Lined lines="M5 12h14" />;
export const Plus = () => <Lined lines="M5 12h14M12 5v14" />;
export const Eye = () => (
  <Lined lines="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />
);
export const EyeOff = () => (
  <Lined lines="M10 5.2A9.6 9.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3 3.8M6.5 6.7C3.7 8.5 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 5.3-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
);

export const CalendarIcon = () => (
  <Lined lines="M8 2v4M16 2v4M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 10h18" />
);

export const Rotate = () => (
  <Lined lines="M21 12a9 9 0 1 1-9-9c2.5 0 4.9 1 6.7 2.7L21 8M21 3v5h-5" />
);
/** Mirrored over an upright line; turned, over a level one. */
export const Mirror = () => (
  <Lined lines="m3 7 5 5-5 5zM21 7l-5 5 5 5zM12 20v2M12 14v2M12 8v2M12 2v2" />
);

export const Pipette = () => (
  <Lined lines="m2 22 1-1h3l9-9M3 21v-3l9-9M15 6l3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3z" />
);

/** A field's label, when it has one: a `<label>` where a control can be pointed at. */
export const FieldLabel = ({
  htmlFor,
  id,
  text,
}: {
  readonly htmlFor?: string | undefined;
  readonly id?: string | undefined;
  readonly text: string;
}) => {
  if (!text) {
    return null;
  }
  return htmlFor ? (
    <label data-slot="field-label" htmlFor={htmlFor} id={id}>
      {text}
    </label>
  ) : (
    <span data-slot="field-label" id={id}>
      {text}
    </span>
  );
};

/**
 * The label of a control that is not inside it: what draws it (`label`; `pointing`, a `<label>` for
 * a control that one can point at, not a group or a slider), what names the control (its own label,
 * else that of the Field it is in, else `fallback`), and the control's id, the one its Field gives
 * where it is in one. For a control inside the part its Field describes, `describedBy` is that
 * description.
 */
export const useFieldLabel = (
  props: SystemComponentProps,
  fallback: string
) => {
  const ownId = useId();
  const labelId = useId();
  // A Field that has no label points at none.
  const inField: Record<string, string | undefined> | undefined =
    useFieldControl()?.props({});
  const text = str(props.label);
  const labelledBy = text ? labelId : inField?.["aria-labelledby"];
  const id = inField?.id ?? ownId;
  return {
    describedBy: inField?.["aria-describedby"],
    id,
    label: <FieldLabel id={labelId} text={text} />,
    labelledBy,
    nameProps: labelledBy
      ? { "aria-labelledby": labelledBy }
      : { "aria-label": fallback },
    pointing: <FieldLabel htmlFor={id} id={labelId} text={text} />,
  };
};

/** Whether a control is disabled: by its own prop, or by the Field it is in. */
export const useDisabled = (props: SystemComponentProps) => {
  const field = useFieldControl();
  return bool(props.disabled) || field?.disabled === true;
};

/**
 * Whether a control is marked invalid: by its own prop, or by the Field it is in. For one drawn as
 * parts beside its input, which cannot see the input's `aria-invalid`.
 */
export const useInvalid = (props: SystemComponentProps) => {
  const joined: ComponentProps<"input"> | undefined = useFieldControl()?.props(
    {}
  );
  return bool(props.invalid) || joined?.["aria-invalid"] === "true";
};

/**
 * Draws a control as wrong by its own prop alone, for `render`: ui-sdk marks one in a Field that is
 * wrong too, and a design made before these controls had the look would change with it.
 */
export const wrongByItself =
  (props: SystemComponentProps, element: ReactElement) =>
  (given: ComponentProps<"input">) => {
    const invalid = bool(props.invalid);
    return cloneElement(element, {
      ...given,
      ...(element.props as object),
      "aria-invalid": invalid || undefined,
      "data-invalid": invalid ? "" : undefined,
    } as object);
  };

/**
 * A control's value: designed, it is the design's; running, it is where the person starts. A
 * control given it takes `startKey` as its key, so that it starts again when either changes.
 */
export const startsAt = <T,>(interactive: boolean, value: T) =>
  interactive ? { defaultValue: value } : { value };
export const startKey = (interactive: boolean, designed: string) =>
  interactive ? `run:${designed}` : "designed";

/**
 * What a part says when the keys have the focus inside it, on a control of ui-sdk's that is not
 * drawn: a look's `focus` is found on the part.
 */
export const useFocusMark = () => {
  const [marked, setMarked] = useState(false);
  return {
    "data-focus-visible": marked ? "" : undefined,
    onBlur: () => setMarked(false),
    onFocus: (event: FocusEvent<HTMLElement>) =>
      setMarked(event.target.matches(":focus-visible")),
  };
};
