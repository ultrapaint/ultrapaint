/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
/**
 * What the families' views are drawn with (`components.tsx`, ADR 0015): what the renderer gives a
 * view, the marks its parts carry, a popup's place in the frame, and the glyphs.
 */
import { useFieldControl } from "@ui-sdk/react/field";
import {
  type CSSProperties,
  createElement,
  type FocusEvent,
  type ReactNode,
  useId,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useComponentFrame } from "../frame.ts";

/** An item of a Select or a Menu: its label, and the picture a template may show (ADR 0015). */
export interface ListItem {
  readonly image?: string | undefined;
  readonly label: string;
}

/** What the renderer gives a system component besides its instance's props. */
export interface SystemComponentProps {
  readonly children?: ReactNode;
  /** Draws an item of a Select or a Menu from the look's template; its label alone without one. */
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
export const bool = (value: unknown) => value === true;
export const num = (value: unknown, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
/**
 * A list prop: an array of labels or of `{ label, image }`, or a string of comma-separated items
 * as a person might type it.
 */
export const items = (value: unknown): ListItem[] => {
  if (Array.isArray(value)) {
    return value
      .map((item): ListItem => {
        if (typeof item === "object" && item !== null && "label" in item) {
          const { image, label } = item as Record<string, unknown>;
          return {
            label: str(label),
            ...(typeof image === "string" && image !== "" && { image }),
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
/**
 * The element a ui-sdk part renders, under the catalogue's name for it. The part marks its element
 * with ui-sdk's own name (`select-content`) over any it is given, but not over its `render`'s.
 */
export const named = (slot: string, tag: "button" | "div" | "span" = "div") =>
  createElement(tag, { "data-slot": slot });
/**
 * What a control or a trigger drawn as a `<span>` says of itself. ui-sdk adds it once it runs, and
 * the markup at rest never does (ADR 0010).
 */
export const pressable = { role: "button", tabIndex: 0 } as const;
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

/** Its children in the frame's body, where popups go; nothing without a frame (markup at rest). */
export const InFrame = ({ children }: { readonly children: ReactNode }) => {
  const { container } = useComponentFrame();
  return container ? createPortal(children, container) : null;
};

/** What a popup beside its trigger carries: the marks of a portal, painted in the frame itself. */
export const anchoredProps = (props: SystemComponentProps) => ({
  ...portalMarksOf(props),
  // The boundary is already kept in from the frame's edges.
  collisionPadding: 0,
  "data-system-portal": "",
  inline: true,
});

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

/** A field's label, when it has one. */
export const FieldLabel = ({
  id,
  text,
}: {
  readonly id?: string | undefined;
  readonly text: string;
}) =>
  text ? (
    <span data-slot="field-label" id={id}>
      {text}
    </span>
  ) : null;

/**
 * The label of a control that no `<label>` can point at (a group, a slider): what draws it, what
 * names the control (its own label, else that of the Field it is in, else `fallback`), and the
 * control's id, the one its Field gives where it is in one.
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
  return {
    id: inField?.id ?? ownId,
    label: <FieldLabel id={labelId} text={text} />,
    labelledBy,
    nameProps: labelledBy
      ? { "aria-labelledby": labelledBy }
      : { "aria-label": fallback },
  };
};

/** Whether a control is disabled: by its own prop, or by the Field it is in. */
export const useDisabled = (props: SystemComponentProps) => {
  const field = useFieldControl();
  return bool(props.disabled) || field?.disabled === true;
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
