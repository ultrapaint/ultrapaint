/**
 * The inspector's appearance (opacity, radius, a designed turn and scale about an origin, a clip), fill, border and effects sections. The border
 * is the section's + while a node has none, and its − once it has; the fill is its layers
 * (`inspector-fill`), and the effects its shadows, a row each, and its blur behind, each added
 * from the section's + menu.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import {
  BORDER_SIDES,
  type BorderSideName,
  type DesignNode,
} from "@ultrapaint/contracts/document";
import {
  borderOfSides,
  borderSidesOf,
  isBorderSides,
  withBorderSides,
} from "@ultrapaint/design-document/border";
import { shadowListCss, shadowsOf } from "@ultrapaint/design-document/shadow";
import { isToken } from "@ultrapaint/design-document/tokens";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Segmented } from "../components/segmented.tsx";
import { SidesIcon } from "../components/sides-icon.tsx";
import type { StyleOption } from "../components/style-combobox.tsx";
import { OptionSelect, type SelectOption } from "../components/ui/select.tsx";
import { ValueField } from "../components/value-field.tsx";
import { setField, updateSelection } from "../lib/node-actions.ts";
import { sharedField, TOKEN_FIELDS } from "../lib/node-fields.ts";
import { MIXED, sharedValue, shownAs } from "../lib/shared-value.ts";
import { Swatch, useColorOf, useTokenOptions } from "../lib/token-options.tsx";
import {
  AddOrRemove,
  allOf,
  EachSide,
  NodeValueField,
  nullIfMixed,
  numbered,
  Row,
  type RowPosition,
  Section,
  SectionAction,
  set,
  setEach,
  sharedOf,
  useEachSide,
  useReveal,
} from "./inspector-fields.tsx";
import { FillSection } from "./inspector-fill.tsx";
import { VectorPaintSections } from "./inspector-vector.tsx";

/** The opacities an opacity field offers, a node's and a component's look's alike. */
export const OPACITY_OPTIONS: readonly StyleOption[] = [
  1, 0.9, 0.75, 0.5, 0.25, 0.1, 0,
].map((o) => ({
  label: `${Math.round(o * 100)}%`,
  value: String(o),
}));

/**
 * An opacity as its field gives it, picked or typed, from 0 to 1: a number above 1 is a
 * percentage, `50` half. Null for a field cleared, or for what is no number.
 */
export const opacityOf = (value: JsonValue): number | null => {
  const n =
    typeof value === "number" ? value : Number.parseFloat(String(value));
  return value === null || !Number.isFinite(n)
    ? null
    : Math.min(1, Math.max(0, n > 1 ? n / 100 : n));
};

/**
 * A border with one of its fields set on every side, or taken off with `null`: a border on every
 * side keeps its own form, a border side by side has each side set and is joined again where they
 * then agree (ADR 0009). None when nothing is left.
 */
const withBorder = (
  border: DesignNode["border"],
  field: "width" | "color" | "style",
  value: JsonValue
): JsonValue => {
  if (field !== "style" && isBorderSides(border)) {
    return withBorderSides(border, BORDER_SIDES, field, value);
  }
  const next: Record<string, JsonValue> = { ...border };
  if (value === null) {
    delete next[field];
  } else {
    next[field] = value;
  }
  return Object.keys(next).length === 0 ? null : next;
};

/** The turns a rotate field offers, in degrees clockwise. */
const ROTATE_OPTIONS: readonly StyleOption[] = [0, 45, 90, 180, -45, -90].map(
  (d) => ({ label: `${d}°`, value: String(d) })
);

/** The scales a scale field offers. */
const SCALE_OPTIONS: readonly StyleOption[] = [1, 0.5, 0.9, 1.1, 1.5, 2].map(
  (s) => ({ label: `${s}×`, value: String(s) })
);

/** The points a node turns and scales about, as its select names them. */
const ORIGIN_OPTIONS: readonly SelectOption[] = [
  "center",
  "top",
  "bottom",
  "left",
  "right",
  "top left",
  "top right",
  "bottom left",
  "bottom right",
].map((o) => ({ label: o[0]?.toUpperCase() + o.slice(1), value: o }));

/** A number as a field gives it, typed or picked (`45°`, `1.1×`); null for none or no number. */
const numberOf = (value: JsonValue): number | null => {
  const n =
    typeof value === "number" ? value : Number.parseFloat(String(value));
  return value === null || !Number.isFinite(n) ? null : n;
};

/** A number the nodes share, as its field shows it: with its unit. */
const withUnit = (
  shared: number | undefined | typeof MIXED,
  unit: string
): string | undefined | typeof MIXED => {
  if (shared === MIXED || shared === undefined) {
    return shared;
  }
  return `${shared}${unit}`;
};

/** What has children, which a clip draws within its box. */
const holdsChildren = (node: DesignNode) => "children" in node;

/**
 * Opacity and corner radius, what every node has, set or not; its designed turn and scale, the
 * point it turns about while either is set (or it moves), and a clip for what holds children.
 */
const LookSection = ({ nodes }: { nodes: readonly DesignNode[] }) => {
  const rotate = sharedOf(nodes, (n) => n.rotate);
  const scale = sharedOf(nodes, (n) => n.scale);
  const origin = sharedOf(nodes, (n) => n.origin);
  const clip = sharedOf(nodes, (n) => n.clip === true);
  const turns = nodes.some(
    (n) =>
      n.rotate !== undefined ||
      n.scale !== undefined ||
      n.origin !== undefined ||
      n.animation !== undefined
  );
  return (
    <Section title="Appearance">
      <Row fields={["opacity"]} label="Opacity">
        <ValueField
          onChange={(v) => set("opacity", opacityOf(v))}
          options={OPACITY_OPTIONS}
          {...shownAs(
            sharedOf(nodes, (n) => n.opacity),
            "100%"
          )}
        />
      </Row>
      <Row fields={["radius"]} label="Radius">
        <NodeValueField
          field={TOKEN_FIELDS.radius}
          nodes={nodes}
          placeholder="0"
        />
      </Row>
      <Row fields={["rotate", "scale"]} label="Turn">
        <ValueField
          onChange={(v) => set("rotate", numberOf(v))}
          options={ROTATE_OPTIONS}
          title="Rotate, degrees clockwise"
          {...shownAs(withUnit(rotate, "°"), "0°")}
        />
        <ValueField
          onChange={(v) => set("scale", numberOf(v))}
          options={SCALE_OPTIONS}
          title="Scale"
          {...shownAs(withUnit(scale, "×"), "1×")}
        />
      </Row>
      {turns && (
        <Row fields={["origin"]} label="Origin">
          <OptionSelect
            aria-label="Origin"
            onChange={(v) => set("origin", v === "center" ? null : v)}
            options={ORIGIN_OPTIONS}
            placeholder="Mixed"
            size="sm"
            value={origin === MIXED ? null : (origin ?? "center")}
          />
        </Row>
      )}
      {nodes.every(holdsChildren) && (
        <Row fields={["clip"]} label="">
          {/* biome-ignore lint/a11y/noLabelWithoutControl: the checkbox inside is a control */}
          <label className="flex items-center gap-2 font-body-small">
            <Checkbox
              checked={clip === MIXED ? "indeterminate" : clip === true}
              onCheckedChange={(checked) => set("clip", checked ? true : null)}
            />
            Clip content
          </label>
        </Row>
      )}
    </Section>
  );
};

/** The width a border field offers: none, a hairline and the usual few, then the tokens. */
const useWidthOptions = (): StyleOption[] => [
  ...[0, 1, 2, 4].map((w) => ({ label: String(w), value: String(w) })),
  ...useTokenOptions("borderWidth"),
];

const SIDE_LABELS: Readonly<Record<BorderSideName, string>> = {
  bottom: "Bottom",
  left: "Left",
  right: "Right",
  top: "Top",
};

/**
 * One side of the border: its width, which takes the side off when cleared, and its colour. A
 * side no node draws reads empty.
 */
const BorderSideRow = ({
  nodes,
  side,
}: {
  nodes: readonly DesignNode[];
  side: BorderSideName;
}) => {
  const widths = useWidthOptions();
  const colors = useTokenOptions("color");
  const read = (field: "width" | "color") =>
    sharedOf(nodes, (n) => borderSidesOf(n.border)[side]?.[field]);
  const color = read("color");
  const swatch = useColorOf(color === MIXED ? undefined : color);
  const drawn = nodes.every((n) => borderSidesOf(n.border)[side] !== undefined);
  return (
    <Row
      fields={side === "top" ? ["border"] : undefined}
      label={SIDE_LABELS[side]}
    >
      <div className="flex min-w-0 flex-1">
        <ValueField
          kind="borderWidth"
          leading={<SidesIcon className="text-foreground" lit={[side]} />}
          onChange={(value) =>
            setEach("Change the border", (n) => ({
              border:
                value === null
                  ? borderOfSides({
                      ...borderSidesOf(n.border),
                      [side]: undefined,
                    })
                  : withBorderSides(n.border, [side], "width", value),
            }))
          }
          options={widths}
          title={`Border width, ${side}`}
          {...shownAs(read("width"), drawn ? "1" : "0")}
        />
      </div>
      <div className="flex min-w-0 flex-1">
        <ValueField
          accept={(q) => CSS.supports("color", q)}
          colors="border"
          kind="color"
          leading={<Swatch color={swatch} />}
          onChange={(value) =>
            setEach("Change the border", (n) => ({
              border: withBorderSides(n.border, [side], "color", value),
            }))
          }
          options={colors}
          title={`Border colour, ${side}`}
          {...shownAs(color, drawn ? "Text colour" : "")}
        />
      </div>
    </Row>
  );
};

/**
 * The border: a + that draws one pixel of it, then its width, style and colour, the same on every
 * side or, once the sides control splits it or its sides differ, a width and a colour per side
 * with the style the box's (ADR 0009).
 */
const BorderSection = ({ nodes }: { nodes: readonly DesignNode[] }) => {
  const widths = useWidthOptions();
  const borderColors = useTokenOptions("color");
  const [four, toggle] = useEachSide(
    nodes.some((n) => isBorderSides(n.border))
  );
  /** What every side of every node holds in a field, as one border shows it. */
  const border = (field: "width" | "color") =>
    sharedValue(
      nodes.flatMap((n) =>
        isBorderSides(n.border)
          ? BORDER_SIDES.map((side) => borderSidesOf(n.border)[side]?.[field])
          : [n.border?.[field]]
      ) as (string | number | undefined)[]
    );
  // Each node keeps the rest of its own border.
  const setBorder =
    (field: "width" | "color" | "style") => (value: JsonValue) =>
      setEach("Change the border", (n) => ({
        border: withBorder(n.border, field, value),
      }));
  const borderColor = border("color");
  const swatch = useColorOf(borderColor === MIXED ? undefined : borderColor);
  const bordered = nodes.some((n) => n.border !== undefined);
  const style = (
    <Row label="Style">
      <Segmented
        onChange={(v) => setBorder("style")(v)}
        options={[
          { label: "Solid", value: "solid" },
          { label: "Dashed", value: "dashed" },
          { label: "Dotted", value: "dotted" },
        ]}
        value={nullIfMixed(sharedOf(nodes, (n) => n.border?.style ?? "solid"))}
      />
    </Row>
  );
  return (
    <Section
      action={
        <>
          {bordered ? (
            <EachSide of="border" on={four} onToggle={toggle} />
          ) : null}
          <AddOrRemove
            name="border"
            onAdd={() =>
              updateSelection({ border: { width: 1 } }, "Add a border")
            }
            onRemove={() =>
              updateSelection({ border: null }, "Remove the border")
            }
            present={bordered}
          />
        </>
      }
      title="Border"
    >
      {bordered && four ? (
        <>
          {BORDER_SIDES.map((side) => (
            <BorderSideRow key={side} nodes={nodes} side={side} />
          ))}
          {style}
        </>
      ) : null}
      {bordered && !four ? (
        <>
          <Row fields={["border"]} label="Width">
            <ValueField
              kind="borderWidth"
              onChange={setBorder("width")}
              options={widths}
              title="Border width"
              {...shownAs(border("width"), "1")}
            />
          </Row>
          {style}
          <Row label="Colour">
            <ValueField
              accept={(q) => CSS.supports("color", q)}
              colors="border"
              kind="color"
              leading={<Swatch color={swatch} />}
              onChange={setBorder("color")}
              options={borderColors}
              title="Border colour"
              {...shownAs(borderColor, "Text colour")}
            />
          </Row>
        </>
      ) : null}
    </Section>
  );
};

const SHADOW = TOKEN_FIELDS.shadow;

/** The words a box-shadow can be whole, never as one shadow of a list. */
const WHOLE_VALUE_KEYWORDS = new Set([
  "none",
  "initial",
  "inherit",
  "unset",
  "revert",
  "revert-layer",
]);

const isWholeValue = (shadow: string) =>
  WHOLE_VALUE_KEYWORDS.has(shadow.trim().toLowerCase());

/**
 * Writes shadows as the shadow of every node inspected, or takes it off when none is left. A
 * whole-value keyword beside other shadows (`none` picked in a row added) is left out of the list.
 */
const writeShadows = (shadows: readonly string[]) =>
  setField(
    SHADOW,
    shadowListCss(
      shadows.length > 1 ? shadows.filter((s) => !isWholeValue(s)) : shadows
    )
  );

/**
 * Whether CSS takes a shadow typed, or each of a list typed, its tokens taken as they are; a
 * whole-value keyword only alone.
 */
const acceptsShadow = (q: string) => {
  const shadows = shadowsOf(q);
  return (
    shadows.length > 0 &&
    shadows.every(
      (s) =>
        isToken(s) ||
        (CSS.supports("box-shadow", s) &&
          (shadows.length === 1 || !isWholeValue(s)))
    )
  );
};

/** One shadow's field, a token or CSS, picked from the shadows of the design system. */
const ShadowValue = ({
  autoOpen,
  name,
  onChange,
  value,
}: {
  autoOpen?: boolean;
  name: string;
  onChange: (value: JsonValue) => void;
  value: string | undefined;
}) => {
  const options = useTokenOptions(SHADOW.options);
  return (
    <ValueField
      accept={acceptsShadow}
      autoOpen={autoOpen}
      kind={SHADOW.options}
      name={name}
      onChange={onChange}
      options={options}
      placeholder="None"
      title="Shadow"
      value={value}
    />
  );
};

/** A row of the Effects section: one shadow's field and the − that takes it off. */
const ShadowRow = ({
  autoOpen,
  onChange,
  onRemove,
  position,
  value,
}: {
  autoOpen?: boolean;
  onChange: (value: JsonValue) => void;
  onRemove: () => void;
  /** The section's first row has the instance's override mark. */
  position: RowPosition;
  value: string | undefined;
}) => (
  <Row fields={position.index === 0 ? ["shadow"] : undefined} label="Shadow">
    <div
      className="flex min-w-0 flex-1 items-center gap-1"
      data-shadow={value === undefined ? "new" : "shadow"}
    >
      <ShadowValue
        autoOpen={autoOpen}
        name={numbered("Shadow", position)}
        onChange={onChange}
        value={value}
      />
      <SectionAction
        label={numbered("Remove shadow", position)}
        onClick={onRemove}
        tooltip="Remove shadow"
      >
        <Minus />
      </SectionAction>
    </div>
  </Row>
);

const BLUR = TOKEN_FIELDS.backdropBlur;

/** An effect the Effects section's + adds. */
interface AddableEffect {
  readonly add: () => void;
  readonly label: string;
}

/** The Effects section's +: a menu of the effects the nodes can still be given. */
const AddEffect = ({ effects }: { effects: readonly AddableEffect[] }) => (
  <Menu>
    <Tooltip>
      <TooltipTrigger
        render={
          <MenuTrigger
            render={
              <Button
                aria-label="Add effect"
                className="text-muted-foreground data-open:bg-accent data-open:text-foreground"
                size="icon-sm"
                variant="ghost"
              />
            }
          />
        }
      >
        <Plus />
      </TooltipTrigger>
      <TooltipContent>Add effect</TooltipContent>
    </Tooltip>
    {/* The field an effect adds takes the focus, its list open: the menu gives none back. */}
    <MenuContent align="end" finalFocus="none">
      {effects.map((effect) => (
        <MenuItem key={effect.label} onSelect={effect.add}>
          {effect.label}
        </MenuItem>
      ))}
    </MenuContent>
  </Menu>
);

/**
 * The blur behind: a token of the blurs the design system offers, or a length, and the − that
 * takes it off; shown while the nodes have one, or its + was pressed, its list open.
 */
const BlurRow = ({
  adding,
  nodes,
  onClose,
}: {
  adding: boolean;
  nodes: readonly DesignNode[];
  onClose: () => void;
}) => (
  <Row fields={["backdropBlur"]} label="Blur behind">
    <div className="flex min-w-0 flex-1 items-center gap-1" data-blur>
      <NodeValueField
        autoOpen={adding}
        field={BLUR}
        nodes={nodes}
        placeholder="None"
      />
      <SectionAction
        onClick={() => {
          onClose();
          if (nodes.some((n) => BLUR.read(n) !== undefined)) {
            setField(BLUR, null);
          }
        }}
        tooltip="Remove blur behind"
      >
        <Minus />
      </SectionAction>
    </div>
  </Row>
);

/**
 * The effects: a row per shadow, the one drawn on top first, each a token or CSS with its own −,
 * then the blur behind; the + offers a shadow, added after the others with its shadows open, and
 * the blur behind while it is not shown. Nodes whose shadows differ show one field reading Mixed,
 * which gives them all one list; their blurs, likewise.
 */
const EffectsSection = ({ nodes }: { nodes: readonly DesignNode[] }) => {
  const [adding, add] = useReveal();
  const [addingBlur, addBlur] = useReveal();
  const blurred = addingBlur || sharedField(BLUR, nodes) !== undefined;
  const shared = sharedField(SHADOW, nodes);
  const shadows = typeof shared === "string" ? shadowsOf(shared) : [];
  // `none` is no shadow of a list but the whole of one: a shadow added takes its place.
  const listed =
    shadows.length === 1 && shadows[0]?.toLowerCase() === "none" ? [] : shadows;
  const rows = shadows.length + (adding ? 1 : 0);
  /** The shadows with the one at `index` as `value`, or without it for null. */
  const replace = (index: number, value: JsonValue) =>
    writeShadows([
      ...shadows.slice(0, index),
      ...(value === null ? [] : shadowsOf(String(value))),
      ...shadows.slice(index + 1),
    ]);
  // A shadow is added after the others, which shadows that differ have none of.
  const effects: AddableEffect[] = [
    ...(shared === MIXED ? [] : [{ add: () => add(true), label: "Shadow" }]),
    ...(blurred ? [] : [{ add: () => addBlur(true), label: "Blur behind" }]),
  ];
  return (
    <Section
      action={effects.length > 0 ? <AddEffect effects={effects} /> : null}
      title="Effects"
    >
      {shared === MIXED ? (
        <Row fields={["shadow"]} label="Shadow">
          <div
            className="flex min-w-0 flex-1 items-center gap-1"
            data-shadow="mixed"
          >
            <NodeValueField
              accept={acceptsShadow}
              field={SHADOW}
              nodes={nodes}
              placeholder="None"
            />
            <SectionAction
              onClick={() => setField(SHADOW, null)}
              tooltip="Remove shadow"
            >
              <Minus />
            </SectionAction>
          </div>
        </Row>
      ) : (
        <>
          {shadows.map((shadow, i) => (
            <ShadowRow
              // A row is its place in this list: every row starts afresh once the list changes, so
              // that a new token's naming open on one never names the shadow taking its place,
              // even one the same as it.
              // biome-ignore lint/suspicious/noArrayIndexKey: the place is half of what a row is
              key={`${i}\0${shared}`}
              onChange={(value) => replace(i, value)}
              onRemove={() => replace(i, null)}
              position={{ index: i, of: rows }}
              value={shadow}
            />
          ))}
          {adding ? (
            <ShadowRow
              autoOpen
              onChange={(value) => {
                add(false);
                if (value !== null) {
                  writeShadows([...listed, ...shadowsOf(String(value))]);
                }
              }}
              onRemove={() => add(false)}
              position={{ index: shadows.length, of: rows }}
              value={undefined}
            />
          ) : null}
        </>
      )}
      {blurred ? (
        <BlurRow
          adding={addingBlur}
          nodes={nodes}
          onClose={() => addBlur(false)}
        />
      ) : null}
    </Section>
  );
};

export const AppearanceSection = ({
  nodes,
}: {
  nodes: readonly DesignNode[];
}) => (
  <>
    <LookSection nodes={nodes} />
    {/* A vector's paint is its paths', not a box's fill and border (ADR 0027). */}
    {allOf(nodes, "vector") ? (
      <VectorPaintSections nodes={nodes} />
    ) : (
      <>
        <FillSection nodes={nodes} />
        <BorderSection nodes={nodes} />
      </>
    )}
    <EffectsSection nodes={nodes} />
  </>
);
