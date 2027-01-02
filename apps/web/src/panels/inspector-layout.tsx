/** The inspector's layout, position, size and spacing sections. */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { DesignNode, Padding } from "@ultrapaint/contracts/document";
import { layoutOf } from "@ultrapaint/design-document/css";
import { fillWarnings } from "@ultrapaint/design-document/sizing";
import { isPlaced } from "@ultrapaint/design-document/tree";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignHorizontalSpaceBetween,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalSpaceBetween,
  Minus,
  Plus,
  StretchHorizontal,
  StretchVertical,
} from "lucide-react";
import type { SyntheticEvent } from "react";
import { cn } from "@/lib/cn";
import { frameOf } from "../canvas/editor-frame.ts";
import { Segmented } from "../components/segmented.tsx";
import { SidesIcon } from "../components/sides-icon.tsx";
import type { StyleOption } from "../components/style-combobox.tsx";
import { ValueField } from "../components/value-field.tsx";
import {
  type DrawnInGroup,
  groupInset,
  placeSelection,
  updateSelection,
} from "../lib/node-actions.ts";
import { TOKEN_FIELDS } from "../lib/node-fields.ts";
import {
  MIXED,
  type Shared,
  sharedValue,
  shownAs,
} from "../lib/shared-value.ts";
import { axesSplit, type Side, sharedSide } from "../lib/sides.ts";
import { type FieldTokenKind, useTokenOptions } from "../lib/token-options.tsx";
import { useComponents } from "../state/components.ts";
import { pathIn, rootOfFrame, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import {
  EachSide,
  NodeValueField,
  nullIfMixed,
  Row,
  Section,
  SectionAction,
  type Stack,
  set,
  sharedOf,
  useDraft,
  useEachSide,
  useReveal,
  Warning,
} from "./inspector-fields.tsx";

/** A field of a page, a row or a column, which a group does not have. */
const flexField = <K extends "align" | "crossAlign" | "wrap">(
  node: Stack,
  field: K
) => (node.type === "group" ? undefined : node[field]);

/** The icons of the two alignments, drawn the way the stack runs. */
const alignIcons = (row: boolean) =>
  row
    ? {
        across: [
          AlignStartHorizontal,
          AlignCenterHorizontal,
          AlignEndHorizontal,
          StretchVertical,
        ],
        along: [
          AlignHorizontalJustifyStart,
          AlignHorizontalJustifyCenter,
          AlignHorizontalJustifyEnd,
          AlignHorizontalSpaceBetween,
        ],
      }
    : {
        across: [
          AlignStartVertical,
          AlignCenterVertical,
          AlignEndVertical,
          StretchHorizontal,
        ],
        along: [
          AlignVerticalJustifyStart,
          AlignVerticalJustifyCenter,
          AlignVerticalJustifyEnd,
          AlignVerticalSpaceBetween,
        ],
      };

export const LayoutSection = ({ nodes }: { nodes: readonly Stack[] }) => {
  const [node] = nodes;
  if (!node) {
    return null;
  }
  // The icons are drawn the way the first one runs: a page runs as its direction says.
  const runsAsRow = (n: Stack) => layoutOf(n) === "row";
  const row = runsAsRow(node);
  const flex = nodes.every((n) => n.type !== "group");
  const icons = alignIcons(row);
  const [Start, Center, End, Between] = icons.along;
  const [Top, Middle, Bottom, Stretch] = icons.across;
  const icon = (Icon: (typeof icons.along)[number] | undefined) =>
    Icon ? <Icon /> : null;
  return (
    <Section title="Layout">
      {nodes.every((n) => n.type === "page") && (
        // The page is the screen's container, a row or a column (ADR 0011).
        <Row fields={["direction"]} label="Direction">
          <Segmented
            onChange={(v) => set("direction", v === "row" ? "row" : null)}
            options={[
              { label: "Row", value: "row" },
              { label: "Column", value: "column" },
            ]}
            value={nullIfMixed(
              sharedOf(nodes, (n) => (runsAsRow(n) ? "row" : "column"))
            )}
          />
        </Row>
      )}
      {nodes.every((n) => n.type !== "page") && (
        <Row fields={["type"]} label="Type">
          <Segmented
            onChange={(v) => set("type", v)}
            options={[
              { label: "Group", value: "group" },
              { label: "Row", value: "row" },
              { label: "Column", value: "column" },
            ]}
            value={nullIfMixed(sharedOf(nodes, (n) => n.type))}
          />
        </Row>
      )}
      {flex ? (
        <>
          <Row fields={["gap"]} label="Gap">
            <NodeValueField
              field={TOKEN_FIELDS.gap}
              nodes={nodes}
              placeholder="0"
            />
          </Row>
          <Row fields={["align"]} label="Align">
            <Segmented
              onChange={(v) => set("align", v)}
              options={[
                { label: icon(Start), title: "Start", value: "start" },
                { label: icon(Center), title: "Center", value: "center" },
                { label: icon(End), title: "End", value: "end" },
                {
                  label: icon(Between),
                  title: "Space between",
                  value: "between",
                },
              ]}
              value={nullIfMixed(
                sharedOf(nodes, (n) => flexField(n, "align") ?? "start")
              )}
            />
          </Row>
          <Row fields={["crossAlign"]} label="Across">
            <Segmented
              onChange={(v) => set("crossAlign", v)}
              options={[
                { label: icon(Top), title: "Start", value: "start" },
                { label: icon(Middle), title: "Center", value: "center" },
                { label: icon(Bottom), title: "End", value: "end" },
                { label: icon(Stretch), title: "Stretch", value: "stretch" },
              ]}
              value={nullIfMixed(
                sharedOf(nodes, (n) => flexField(n, "crossAlign") ?? "stretch")
              )}
            />
          </Row>
          {nodes.every(runsAsRow) && (
            <Row fields={["wrap"]} label="Wrap">
              <Segmented
                onChange={(v) => set("wrap", v === "wrap" ? true : null)}
                options={[
                  { label: "No wrap", value: "nowrap" },
                  { label: "Wrap", value: "wrap" },
                ]}
                value={nullIfMixed(
                  sharedOf(nodes, (n) =>
                    flexField(n, "wrap") ? "wrap" : "nowrap"
                  )
                )}
              />
            </Row>
          )}
        </>
      ) : null}
    </Section>
  );
};

// ---- Size ----

const SIZE_OPTIONS: StyleOption[] = [
  { label: "Fill", value: "fill" },
  { label: "Hug", value: "hug" },
];

/** The letter a size field leads with: which of the two it is. */
const Axis = ({ children }: { children: string }) => (
  <span className="text-muted-foreground">{children}</span>
);

/** What a size is called where its number is what it comes to: Fill, Hug, or left to the layout. */
const sizeWord = (value: Shared<JsonValue>) =>
  value === undefined
    ? "Auto"
    : SIZE_OPTIONS.find((option) => option.value === value)?.label;

/** A size as set, or as measured on the canvas with the word for where it comes from beside it. */
const SizeField = ({
  field,
  frame,
  nodes,
}: {
  field: "width" | "height";
  frame: string;
  nodes: readonly DesignNode[];
}) => {
  const value = sharedOf(nodes, (n) => n[field]);
  const measured = useEditor((s) =>
    sharedValue(
      nodes.map((n) => {
        const size = s.rects[frame]?.[n.id]?.[field];
        return size === undefined ? undefined : Math.round(size);
      })
    )
  );
  const word = sizeWord(value);
  return (
    <ValueField
      leading={<Axis>{field === "width" ? "W" : "H"}</Axis>}
      onChange={(v) => set(field, v)}
      options={SIZE_OPTIONS}
      rest={
        word && typeof measured === "number"
          ? { hint: word, shown: String(measured) }
          : undefined
      }
      title={field === "width" ? "Width" : "Height"}
      {...shownAs(value, "Auto")}
    />
  );
};

const LengthField = ({
  field,
  kind,
  options = [],
  short,
  title,
  value,
}: {
  field: string;
  /** The kind of token it takes: a container for a width. */
  kind?: FieldTokenKind;
  /** The design system's tokens for it: container widths for a width. */
  options?: StyleOption[];
  short: string;
  title: string;
  value: Shared<JsonValue>;
}) => (
  <ValueField
    accept={(q) => CSS.supports("width", q)}
    kind={kind}
    leading={<Axis>{short}</Axis>}
    onChange={(v) => set(field, v)}
    options={options}
    title={title}
    {...shownAs(value, "–")}
  />
);

/** Why a `fill` of the node has no room to take, from its parent's size. */
const useFillWarnings = (frame: string, node: DesignNode) => {
  const canvas = useEditor((s) => s.canvas);
  const root = useDocuments((s) => rootOfFrame(s.docs, canvas, frame));
  const catalogue = useComponents((s) => s.catalogue);
  return root
    ? fillWarnings(root, catalogue).filter((w) => w.nodeId === node.id)
    : [];
};

const BOUNDS = ["minWidth", "minHeight", "maxWidth", "maxHeight"] as const;

/**
 * Width and height, and the bounds a size keeps to: shown once one is set, or once the + asks
 * for them; the − takes all four off.
 */
export const SizeSection = ({
  frame,
  nodes,
}: {
  frame: string;
  nodes: readonly DesignNode[];
}) => {
  const [only] = nodes;
  const containers = useTokenOptions("container");
  const [revealed, reveal] = useReveal();
  const of = (field: (typeof BOUNDS)[number]) =>
    sharedOf(nodes, (n) => n[field]);
  const bounded = BOUNDS.some((field) => of(field) !== undefined);
  const removeBounds = () => {
    reveal(false);
    if (bounded) {
      updateSelection(
        Object.fromEntries(BOUNDS.map((field) => [field, null])),
        "Remove min and max"
      );
    }
  };
  return (
    <Section
      action={
        bounded || revealed ? (
          <SectionAction onClick={removeBounds} tooltip="Remove min and max">
            <Minus />
          </SectionAction>
        ) : (
          <SectionAction onClick={() => reveal(true)} tooltip="Min and max">
            <Plus />
          </SectionAction>
        )
      }
      title="Size"
    >
      <Row fields={["width", "height"]} label="">
        <SizeField field="width" frame={frame} nodes={nodes} />
        <SizeField field="height" frame={frame} nodes={nodes} />
      </Row>
      {nodes.length === 1 && only && <FillWarnings frame={frame} node={only} />}
      {bounded || revealed ? (
        <>
          <Row fields={["minWidth", "minHeight"]} label="Min">
            <LengthField
              field="minWidth"
              kind="container"
              options={containers}
              short="W"
              title="Min width"
              value={of("minWidth")}
            />
            <LengthField
              field="minHeight"
              short="H"
              title="Min height"
              value={of("minHeight")}
            />
          </Row>
          <Row fields={["maxWidth", "maxHeight"]} label="Max">
            <LengthField
              field="maxWidth"
              kind="container"
              options={containers}
              short="W"
              title="Max width"
              value={of("maxWidth")}
            />
            <LengthField
              field="maxHeight"
              short="H"
              title="Max height"
              value={of("maxHeight")}
            />
          </Row>
        </>
      ) : null}
    </Section>
  );
};

// ---- Position ----

/** Where a layer is drawn in its group, and how tall the group is drawn, read off its frame. */
const drawnInGroup: DrawnInGroup = (frame, node, group) => {
  const rects = frameOf(frame).measure([node.id, group.id]);
  const own = rects[node.id];
  const box = rects[group.id];
  const inset = groupInset(group);
  return own && box
    ? {
        at: { x: own.x - box.x - inset.x, y: own.y - box.y - inset.y },
        groupHeight: box.height,
      }
    : null;
};

/** Whether every node is a group's child, which the group places where it says (ADR 0009). */
const useInGroups = (frame: string, nodes: readonly DesignNode[]) =>
  useDocuments((s) => {
    const { canvas } = useEditor.getState();
    return nodes.every(
      (n) => pathIn(s.docs, canvas, frame, n.id)?.at(-2)?.type === "group"
    );
  });

const PositionField = ({
  axis,
  value,
}: {
  axis: "x" | "y";
  value: Shared<JsonValue>;
}) => (
  <ValueField
    accept={(q) => q.trim() !== "" && Number.isFinite(Number(q))}
    leading={<Axis>{axis.toUpperCase()}</Axis>}
    onChange={(v) => {
      if (typeof v === "number" || v === null) {
        placeSelection(axis, v, drawnInGroup);
      }
    }}
    options={[]}
    plainPixels
    title={`${axis.toUpperCase()}, from the group's ${axis === "x" ? "left" : "top"}`}
    {...shownAs(value, "Auto")}
  />
);

/**
 * Where a group's layers are drawn in it (ADR 0009): X and Y from its top left, Auto while they
 * stack; the − stacks them again. Shown when every node inspected is a group's.
 */
export const PositionSection = ({
  frame,
  nodes,
}: {
  frame: string;
  nodes: readonly DesignNode[];
}) => {
  const inGroups = useInGroups(frame, nodes);
  if (!inGroups) {
    return null;
  }
  const of = (axis: "x" | "y") => sharedOf(nodes, (n) => n[axis]);
  const placed = nodes.some(isPlaced);
  return (
    <Section
      action={
        placed ? (
          <SectionAction
            onClick={() => placeSelection("x", null, drawnInGroup)}
            tooltip="Stack in the group"
          >
            <Minus />
          </SectionAction>
        ) : undefined
      }
      title="Position"
    >
      <Row fields={["x", "y"]} label="">
        <PositionField axis="x" value={of("x")} />
        <PositionField axis="y" value={of("y")} />
      </Row>
    </Section>
  );
};

const FillWarnings = ({ frame, node }: { frame: string; node: DesignNode }) =>
  useFillWarnings(frame, node).map((w) => (
    <Row key={w.axis}>
      <Warning>{w.message}</Warning>
    </Row>
  ));

// ---- Padding and margin ----

export type SpacingField = "padding" | "margin";

/** One field of a row: the sides it sets and what its tooltip calls them. */
interface Part {
  readonly key: string;
  readonly name: string;
  readonly sides: readonly Side[];
}

const AXES: readonly Part[] = [
  { key: "x", name: "left and right", sides: ["left", "right"] },
  { key: "y", name: "top and bottom", sides: ["top", "bottom"] },
];
/** Top and right, then bottom and left: CSS's order, two to a row. */
const FOUR: readonly Part[] = [
  { key: "top", name: "top", sides: ["top"] },
  { key: "right", name: "right", sides: ["right"] },
  { key: "bottom", name: "bottom", sides: ["bottom"] },
  { key: "left", name: "left", sides: ["left"] },
];

/** No field picked. */
const NO_PARTS: readonly string[] = [];

const TITLES: Record<SpacingField, string> = {
  margin: "Margin",
  padding: "Padding",
};

const fieldOf = (node: DesignNode, field: SpacingField) =>
  node[field] as Padding | undefined;

/** ⌘ on a Mac, Ctrl elsewhere: the key that adds a field to a pick. */
const adds = (e: SyntheticEvent) => {
  const native = e.nativeEvent as MouseEvent;
  return native.metaKey || native.ctrlKey;
};

/** Sets these sides of a padding or a margin to a value on every node changed. */
export type WriteSides = (
  field: SpacingField,
  sides: readonly Side[],
  value: JsonValue
) => void;

/**
 * A padding or a margin: a horizontal and a vertical field, or one per side. ⌘-click picks
 * several fields, and the value chosen in one goes to all of them.
 */
const SidesRows = ({
  field,
  four,
  nodes,
  write,
}: {
  field: SpacingField;
  four: boolean;
  nodes: readonly DesignNode[];
  write: WriteSides;
}) => {
  const spacing = useTokenOptions("spacing");
  const values = nodes.map((n) => fieldOf(n, field));
  // The fields picked are the selection's: other nodes selected start with none.
  const [pick, setPick] = useDraft<readonly string[]>();
  const picked = pick ?? NO_PARTS;
  const parts = four ? FOUR : AXES;
  const title = TITLES[field];
  const onPick = (part: Part) => (value: JsonValue) => {
    const chosen = picked.includes(part.key)
      ? parts.filter((p) => picked.includes(p.key))
      : [part];
    setPick(null);
    write(
      field,
      chosen.flatMap((p) => p.sides),
      value
    );
  };
  // Runs before the field's own handlers, so a ⌘-click picks it instead of opening it.
  const onAdd = (part: Part) => (e: SyntheticEvent) => {
    if (!adds(e)) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "pointerdown") {
      setPick(
        picked.includes(part.key)
          ? picked.filter((k) => k !== part.key)
          : [...picked, part.key]
      );
    }
  };
  const fieldFor = (part: Part) => {
    const shared = sharedSide(values, part.sides);
    const on = picked.includes(part.key);
    return (
      <div
        className={cn(
          "flex min-w-0 flex-1 rounded-md",
          on && "ring-2 ring-ring ring-offset-1 ring-offset-popover"
        )}
        data-picked={on || undefined}
        key={part.key}
        onClickCapture={onAdd(part)}
        onMouseDownCapture={onAdd(part)}
        onPointerDownCapture={onAdd(part)}
      >
        <ValueField
          kind="spacing"
          leading={<SidesIcon className="text-foreground" lit={part.sides} />}
          onChange={onPick(part)}
          options={spacing}
          title={`${title}, ${part.name}`}
          {...shownAs(shared.mixed ? MIXED : shared.value, "0")}
        />
      </div>
    );
  };
  const rows = four ? [FOUR.slice(0, 2), FOUR.slice(2)] : [AXES];
  return rows.map((row, i) => (
    <Row
      fields={i === 0 ? [field] : undefined}
      key={row.map((p) => p.key).join()}
      label={i === 0 ? title : undefined}
    >
      {row.map(fieldFor)}
    </Row>
  ));
};

/**
 * Padding and margin: a field for each axis, or for
 * each side once the section's toggle asks for it, as it does on its own when an axis's two sides
 * differ.
 */
export const SpacingSection = ({
  nodes,
  write,
}: {
  nodes: readonly DesignNode[];
  write: WriteSides;
}) => {
  const split = nodes.some(
    (n) => axesSplit(fieldOf(n, "padding")) || axesSplit(fieldOf(n, "margin"))
  );
  const [four, toggle] = useEachSide(split);
  return (
    <Section
      action={<EachSide of="padding and margin" on={four} onToggle={toggle} />}
      title="Spacing"
    >
      <SidesRows field="padding" four={four} nodes={nodes} write={write} />
      <SidesRows field="margin" four={four} nodes={nodes} write={write} />
    </Section>
  );
};
