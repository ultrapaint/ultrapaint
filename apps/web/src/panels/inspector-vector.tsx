/**
 * The inspector's vector sections (ADR 0027): the paint of a vector's paths, their stroke, the way
 * vectors combine into one and flatten, a shape's sides, and the points selected while its points
 * are edited.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type {
  CombineOperation,
  DesignNode,
  FillRule,
  StrokeAlign,
  StrokeCap,
  StrokeJoin,
  VectorNode,
} from "@ultrapaint/contracts/document";
import { COMBINE_LABELS } from "@ultrapaint/design-document/tree";
import { flattens } from "@ultrapaint/design-document/vector-draw";
import {
  HANDLE_MODE_LABELS,
  type HandleMode,
  handleModeOf,
} from "@ultrapaint/design-document/vector-path";
import { Layers2, Minus, Plus } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  commitLayers,
  setPointsMode,
  turnCurvesIntoCorners,
  useVectorEdit,
} from "../canvas/vector-edit.ts";
import {
  type EditLayer,
  isRadiusOff,
  placePoints,
  pointAt,
  refOf,
  setRadius,
  toFrame,
  turnIntoCorners,
} from "../canvas/vector-edit-model.ts";
import { IconButton } from "../components/icon-button.tsx";
import { COMBINE_ICONS } from "../components/node-icon.tsx";
import { NumberField } from "../components/number-field.tsx";
import { Segmented } from "../components/segmented.tsx";
import { CommandKeys } from "../components/shortcut-sheet.tsx";
import { OptionSelect } from "../components/ui/select.tsx";
import { combineSelection, flattenSelection } from "../lib/node-actions.ts";
import { TOKEN_FIELDS } from "../lib/node-fields.ts";
import {
  MIXED,
  type Shared,
  sharedValue,
  shownAs,
} from "../lib/shared-value.ts";
import { Swatch, useColorOf } from "../lib/token-options.tsx";
import { useEditor } from "../state/editor.ts";
import { useSelectedAreSiblings } from "../state/selection.ts";
import {
  NodeValueField,
  nullIfMixed,
  Row,
  Section,
  SectionAction,
  set,
  setEach,
  sharedOf,
  TextInput,
} from "./inspector-fields.tsx";

/** A paint of a vector: a colour, a token or `none`. */
const acceptsPaint = (q: string) =>
  q.trim().toLowerCase() === "none" || CSS.supports("color", q);

/** A colour field of a vector's paint, its swatch leading. */
const PaintField = ({
  field,
  nodes,
  placeholder,
}: {
  field: (typeof TOKEN_FIELDS)["fill" | "stroke"];
  nodes: readonly DesignNode[];
  placeholder: string;
}) => {
  const shared = sharedValue(nodes.map(field.read));
  const color = useColorOf(shared === MIXED ? undefined : shared);
  return (
    <NodeValueField
      accept={acceptsPaint}
      field={field}
      leading={<Swatch color={color} />}
      nodes={nodes}
      placeholder={placeholder}
    />
  );
};

const FILL_RULES: { label: string; value: FillRule }[] = [
  { label: "Non-zero", value: "nonzero" },
  { label: "Even-odd", value: "evenodd" },
];

/** A vector's paths each filled by `rule`, which unset is `nonzero`. */
const withFillRule = (
  node: DesignNode,
  rule: FillRule
): Record<string, JsonValue> =>
  node.type === "vector"
    ? {
        paths: (node.paths ?? []).map((p) => {
          const { fillRule: _old, ...rest } = p;
          return rule === "nonzero" ? rest : { ...rest, fillRule: rule };
        }) as unknown as JsonValue,
      }
    : {};

/**
 * The paint of the vectors' paths, and which parts of a path that crosses itself it fills: set
 * on every path, a combined vector's shapes keeping theirs.
 */
const VectorFillSection = ({ nodes }: { nodes: readonly VectorNode[] }) => {
  const pathed = nodes.every((n) => (n.paths?.length ?? 0) > 0);
  const rule = sharedValue(
    nodes.flatMap((n) => (n.paths ?? []).map((p) => p.fillRule ?? "nonzero"))
  );
  return (
    <Section title="Fill">
      <Row fields={["fill"]} label="Fill">
        <PaintField
          field={TOKEN_FIELDS.fill}
          nodes={nodes}
          placeholder="Text colour"
        />
      </Row>
      {pathed ? (
        <Row label="Rule">
          <Segmented
            aria-label="Fill rule"
            onChange={(v) =>
              setEach("Change the fill rule", (n) => withFillRule(n, v))
            }
            options={FILL_RULES}
            value={nullIfMixed(rule)}
          />
        </Row>
      ) : null}
    </Section>
  );
};

const ALIGNS: { label: string; value: StrokeAlign }[] = [
  { label: "Center", value: "center" },
  { label: "Inside", value: "inside" },
  { label: "Outside", value: "outside" },
];

const CAPS: { label: string; value: StrokeCap }[] = [
  { label: "Butt", value: "butt" },
  { label: "Round", value: "round" },
  { label: "Square", value: "square" },
];

const JOINS: { label: string; value: StrokeJoin }[] = [
  { label: "Miter", value: "miter" },
  { label: "Round", value: "round" },
  { label: "Bevel", value: "bevel" },
];

const DASH_SEPARATOR_RE = /[\s,]+/;

/** A dash typed as its lengths, `4 2`; empty or unreadable, a solid stroke. */
const dashOf = (text: string): number[] | null => {
  const lengths = text
    .split(DASH_SEPARATOR_RE)
    .filter((t) => t !== "")
    .map(Number);
  return lengths.length > 0 &&
    lengths.every((n) => Number.isFinite(n) && n >= 0)
    ? lengths
    : null;
};

/** The vectors' stroke: its colour, weight, where it sits on the outline, its ends and corners. */
const StrokeSection = ({ nodes }: { nodes: readonly VectorNode[] }) => {
  const stroked = nodes.some((n) => n.stroke !== undefined);
  const width = sharedOf(nodes, (n) => n.strokeWidth ?? 1);
  const dash = sharedOf(nodes, (n) => n.strokeDash?.join(" ") ?? "");
  return (
    <Section
      action={
        stroked ? (
          <SectionAction
            onClick={() =>
              setEach("Remove the stroke", () => ({
                stroke: null,
                strokeAlign: null,
                strokeCap: null,
                strokeDash: null,
                strokeJoin: null,
                strokeWidth: null,
              }))
            }
            tooltip="Remove stroke"
          >
            <Minus />
          </SectionAction>
        ) : (
          <SectionAction
            onClick={() =>
              setEach("Add a stroke", () => ({
                stroke: "currentColor",
                strokeWidth: 1,
              }))
            }
            tooltip="Add stroke"
          >
            <Plus />
          </SectionAction>
        )
      }
      title="Stroke"
    >
      {stroked ? (
        <>
          <Row fields={["stroke"]} label="Colour">
            <PaintField
              field={TOKEN_FIELDS.stroke}
              nodes={nodes}
              placeholder="None"
            />
          </Row>
          <Row fields={["strokeWidth"]} label="Weight">
            <NumberField
              label="W"
              min={0}
              onCommit={(v) => set("strokeWidth", v ?? null)}
              placeholder={width === MIXED ? "Mixed" : "1"}
              title="Stroke weight, in pixels"
              value={width === MIXED ? undefined : width}
            />
          </Row>
          <Row fields={["strokeAlign"]} label="Position">
            <Segmented
              aria-label="Stroke position"
              onChange={(v) => set("strokeAlign", v === "center" ? null : v)}
              options={ALIGNS}
              value={nullIfMixed(
                sharedOf(nodes, (n) => n.strokeAlign ?? "center")
              )}
            />
          </Row>
          <Row fields={["strokeCap"]} label="Ends">
            <OptionSelect
              aria-label="Stroke ends"
              onChange={(v) => set("strokeCap", v === "butt" ? null : v)}
              options={CAPS}
              value={nullIfMixed(sharedOf(nodes, (n) => n.strokeCap ?? "butt"))}
            />
          </Row>
          <Row fields={["strokeJoin"]} label="Corners">
            <OptionSelect
              aria-label="Stroke corners"
              onChange={(v) => set("strokeJoin", v === "miter" ? null : v)}
              options={JOINS}
              value={nullIfMixed(
                sharedOf(nodes, (n) => n.strokeJoin ?? "miter")
              )}
            />
          </Row>
          <Row fields={["strokeDash"]} label="Dash">
            <TextInput
              onChange={(v) => set("strokeDash", dashOf(v))}
              {...shownAs(dash === "" ? undefined : dash, "Solid")}
            />
          </Row>
        </>
      ) : null}
    </Section>
  );
};

const OperationIcon = ({ operation }: { operation: CombineOperation }) => {
  const Icon = COMBINE_ICONS[operation];
  return <Icon />;
};

const OPERATIONS: readonly CombineOperation[] = [
  "union",
  "subtract",
  "intersect",
  "exclude",
];

/**
 * Vectors side by side combined into one, or a combined vector's way of combining changed; and
 * what draws more than its own paths flattened into them.
 */
const CombineSection = ({ nodes }: { nodes: readonly VectorNode[] }) => {
  const siblings = useSelectedAreSiblings();
  const [only] = nodes;
  const combined = nodes.length === 1 ? only?.combine : undefined;
  const combinable = nodes.length > 1 && siblings;
  const flat = nodes.some(flattens);
  if (!(combinable || combined || flat)) {
    return null;
  }
  return (
    <Section
      action={
        flat ? (
          <SectionAction onClick={() => flattenSelection()} tooltip="Flatten">
            <Layers2 />
          </SectionAction>
        ) : null
      }
      title={combined || combinable ? "Combine" : "Vector"}
    >
      {combined || combinable ? (
        <div className="flex items-center gap-0.5">
          {OPERATIONS.map((operation) => (
            <IconButton
              aria-pressed={combined === operation}
              className={
                combined === operation
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground"
              }
              key={operation}
              label={COMBINE_LABELS[operation]}
              onClick={() =>
                combined
                  ? set("combine", operation)
                  : combineSelection(operation)
              }
              tooltip={
                <>
                  {COMBINE_LABELS[operation]}
                  <CommandKeys id={`combine:${operation}`} />
                </>
              }
            >
              <OperationIcon operation={operation} />
            </IconButton>
          ))}
        </div>
      ) : null}
    </Section>
  );
};

/** A polygon's sides, or a star's points and how deep it is cut. */
const ShapeSection = ({ node }: { node: VectorNode }) => {
  const { shape } = node;
  if (!(shape && (shape.kind === "polygon" || shape.kind === "star"))) {
    return null;
  }
  const star = shape.kind === "star";
  const setShape = (
    field: "points" | "ratio" | "sides",
    v: number | undefined
  ) => set("shape", { ...shape, [field]: v ?? null } as unknown as JsonValue);
  return (
    <Section title={star ? "Star" : "Polygon"}>
      {star ? (
        <>
          <Row label="Points">
            <NumberField
              label="N"
              max={60}
              min={3}
              onCommit={(v) => setShape("points", v)}
              placeholder="5"
              title="Points of the star"
              value={shape.points}
            />
          </Row>
          <Row label="Depth">
            <NumberField
              fine={0.01}
              label="R"
              max={1}
              min={0}
              onCommit={(v) => setShape("ratio", v)}
              placeholder="0.38"
              step={0.05}
              title="The inner radius over the outer one"
              value={shape.ratio}
            />
          </Row>
        </>
      ) : (
        <Row label="Sides">
          <NumberField
            label="N"
            max={60}
            min={3}
            onCommit={(v) => setShape("sides", v)}
            placeholder="3"
            title="Sides of the polygon"
            value={shape.sides}
          />
        </Row>
      )}
    </Section>
  );
};

/** What the selected points share in one of their values, or `MIXED`. */
const shareOver = (
  layers: readonly EditLayer[],
  keys: ReadonlySet<string>,
  read: (layer: EditLayer, key: string) => number | string | undefined
): Shared<number | string> =>
  sharedValue(
    [...keys].map((key) => read(layers[refOf(key).layer] as EditLayer, key))
  );

const MODES: { label: string; value: HandleMode }[] = (
  ["none", "mirror", "angle", "free"] as const
).map((value) => ({ label: HANDLE_MODE_LABELS[value], value }));

/**
 * The points selected in a vector opened for them: where they are in the vector, how their
 * handles move together, and how round each corner is over the vector's radius.
 */
const PointsSection = ({
  frame,
  node,
}: {
  frame: string;
  node: VectorNode;
}) => {
  const editing = useVectorEdit(
    (s) => s.target?.frame === frame && s.target.nodeId === node.id
  );
  const layers = useVectorEdit((s) => s.layers);
  const selected = useVectorEdit((s) => s.selected);
  const free = useVectorEdit((s) => s.free);
  const rect = useEditor((s) => s.rects[frame]?.[node.id]);
  const turnable = useMemo(
    () => editing && turnIntoCorners(layers, selected).turned > 0,
    [editing, layers, selected]
  );
  if (!(editing && rect) || selected.size === 0) {
    return null;
  }
  const at = (axis: "x" | "y") =>
    shareOver(layers, selected, (layer, key) => {
      const a = pointAt(layers, refOf(key));
      return a
        ? Math.round((toFrame(layer, a)[axis] - rect[axis]) * 100) / 100
        : undefined;
    });
  const x = at("x");
  const y = at("y");
  const mode = shareOver(layers, selected, (_, key) => {
    const a = pointAt(layers, refOf(key));
    if (!a) {
      return;
    }
    const m = handleModeOf(a);
    return free.has(key) && m !== "none" ? "free" : m;
  });
  const radius = shareOver(
    layers,
    selected,
    (_, key) => pointAt(layers, refOf(key))?.radius
  );
  const place = (axis: "x" | "y", v: number | undefined) => {
    if (v !== undefined) {
      commitLayers(
        placePoints(layers, selected, { [axis]: rect[axis] + v }),
        "Move points"
      );
    }
  };
  const many = selected.size > 1;
  const off = isRadiusOff(layers, selected);
  const radiusPlaceholder =
    radius === MIXED ? "Mixed" : String(node.radius ?? 0);
  return (
    <Section title={many ? `${selected.size} points` : "Point"}>
      <Row label="Position">
        <NumberField
          label="X"
          onCommit={(v) => place("x", v)}
          placeholder={x === MIXED ? "Mixed" : undefined}
          title="Pixels from the vector's left"
          value={typeof x === "number" ? x : undefined}
        />
        <NumberField
          label="Y"
          onCommit={(v) => place("y", v)}
          placeholder={y === MIXED ? "Mixed" : undefined}
          title="Pixels from the vector's top"
          value={typeof y === "number" ? y : undefined}
        />
      </Row>
      <Row label="Handles">
        <Segmented
          aria-label="Handle mode"
          onChange={setPointsMode}
          options={MODES}
          value={
            mode === MIXED || mode === undefined ? null : (mode as HandleMode)
          }
        />
      </Row>
      <Row label="Radius">
        <NumberField
          disabled={off}
          label="R"
          min={0}
          name="Radius"
          onCommit={(v) =>
            commitLayers(
              setRadius(layers, selected, v ?? null),
              "Round the corners"
            )
          }
          optional
          placeholder={off ? "–" : radiusPlaceholder}
          title={
            off
              ? "Only a corner between two straight segments is rounded"
              : "Corner radius, over the vector's"
          }
          value={off || typeof radius !== "number" ? undefined : radius}
        />
      </Row>
      {turnable ? (
        <Row>
          <Button
            onClick={() => turnCurvesIntoCorners()}
            size="sm"
            variant="outline"
          >
            Turn into rounded corners
          </Button>
        </Row>
      ) : null}
    </Section>
  );
};

/** The sections of vectors inspected: their points while edited, shape, combining, paint. */
export const VectorSections = ({
  frame,
  nodes,
}: {
  frame: string;
  nodes: readonly VectorNode[];
}) => {
  const [only] = nodes;
  return (
    <>
      {nodes.length === 1 && only ? (
        <>
          <PointsSection frame={frame} node={only} />
          <ShapeSection node={only} />
        </>
      ) : null}
      <CombineSection nodes={nodes} />
    </>
  );
};

/** The paint of vectors, in place of a box's fill and border. */
export const VectorPaintSections = ({
  nodes,
}: {
  nodes: readonly VectorNode[];
}) => (
  <>
    <VectorFillSection nodes={nodes} />
    <StrokeSection nodes={nodes} />
  </>
);
