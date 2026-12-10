/**
 * A system component's look, edited on its board (ADRs 0015 and 0016): the right panel while
 * its board is open. The cell picked on the board is the place edited, a member of a variant axis
 * in a state, which the Variant and State selects change too; the part's fields there, each one
 * left empty showing what it takes and from where (`look-places`); the optional parts, what a slot
 * holds when empty and an item's template; where the component is used; its behaviour notes.
 *
 * Edits are live (B9): an option gone through or a value typed is drawn by every frame through the
 * look's draft (`state/look.ts`), and a field committed is one `setStyle`, one undo step. A
 * component still in its default look is taken over first, which starts its file from that
 * default; resetting it removes the file.
 */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { ComponentMeta } from "@ultrapaint/contracts/catalogue";
import {
  COMPONENT_STATES,
  type ComponentState,
  type LookPlace,
  type PartStyle,
  ROOT_SLOT,
  SYSTEM_FROM,
  type SystemComponentFile,
} from "@ultrapaint/contracts/components";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { DETAILED_ROLES } from "@ultrapaint/contracts/token-presets";
import { tokensOfKind } from "@ultrapaint/contracts/token-table";
import type { ComponentLook } from "@ultrapaint/design-document/component-look";
import {
  BASE,
  type Inherited,
  inheritedAt,
  styleAt,
} from "@ultrapaint/design-document/look-places";
import { systemComponentOf } from "@ultrapaint/system-components/catalogue";
import { defaultLookOf, lookOf } from "@ultrapaint/system-components/defaults";
import { X } from "lucide-react";
import type * as React from "react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { boardAxesOf, rowAxisOf } from "../boards/library-boards.ts";
import { cellId, placeOfCell } from "../boards/pick.ts";
import { IconButton } from "../components/icon-button.tsx";
import { Segmented } from "../components/segmented.tsx";
import type { StyleOption } from "../components/style-combobox.tsx";
import { displayOf, ValueField } from "../components/value-field.tsx";
import { takeOverLook } from "../lib/component-actions.ts";
import type { ColorRole } from "../lib/new-token.ts";
import { nodesOf } from "../lib/node-actions.ts";
import {
  type FieldTokenKind,
  Swatch,
  useColorOf,
  useTokenOptions,
} from "../lib/token-options.tsx";
import {
  pageSelectionLeft,
  pickOf,
  pickOnBoard,
  useBoard,
} from "../state/board.ts";
import { changeFile, useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { boardFrameOf } from "../state/frame-ref.ts";
import { commitStyle, draftStyle } from "../state/look.ts";
import { Notes } from "./component-notes.tsx";
import { UsageSection } from "./component-usage.tsx";
import { ComponentUsedIn } from "./component-used-in.tsx";
import { OPACITY_OPTIONS, opacityOf } from "./inspector-appearance.tsx";
import { Row, Section } from "./inspector-fields.tsx";
import { LookMembers } from "./look-members.tsx";

/** A system component's parts, the root first, as the catalogue names them. */
const partsOf = (name: string) =>
  systemComponentOf(name)?.slots.map((s) => ({
    label: s.label,
    name: s.name,
  })) ?? [{ label: "The component", name: ROOT_SLOT }];

/** What a field left empty shows: the value it takes, and where from. */
const inheritedText = (inherited: Inherited | undefined) =>
  inherited ? `${String(inherited.value)} (${inherited.from})` : "Not set";

/**
 * A system component's colour variables as a colour field offers them (ADR 0013): each named as
 * its row in Colours, and the role it points at, by the variable's name.
 */
interface Variables {
  readonly options: readonly StyleOption[];
  readonly roles: Readonly<Record<string, string>>;
}

/** What a field offers: a kind's tokens, an opacity's steps, an order nothing. */
const optionsOf = (
  kind: FieldTokenKind | "opacity" | "order",
  tokens: readonly StyleOption[],
  variables: Variables | undefined
): readonly StyleOption[] => {
  if (kind === "opacity") {
    return OPACITY_OPTIONS;
  }
  if (kind === "order") {
    return [];
  }
  return kind === "color" && variables
    ? [...variables.options, ...tokens]
    : tokens;
};

/** A value as its swatch draws it: a colour variable as the role it points at. */
const throughVariables = (
  value: JsonValue | undefined,
  variables: Variables | undefined
) => {
  const role =
    typeof value === "string" && value.startsWith("$")
      ? variables?.roles[value.slice(1)]
      : undefined;
  return role === undefined ? value : `$${role}`;
};

/**
 * One style field of a part, over the design system's tokens: a row's control, unlabelled. A
 * colour field offers the component's colour variables first, a variable drawn as its role.
 */
const Field = ({
  colors,
  half = false,
  inherited,
  kind,
  label,
  mark,
  onChange,
  onPreview,
  value,
  variables,
}: {
  /** What a colour field colours: the namespace of a new token in a detailed system. */
  colors?: ColorRole;
  /** One of two sharing a row: where a value comes from is left to its tooltip. */
  half?: boolean;
  inherited?: Inherited | undefined;
  /** The tokens it offers; an opacity offers its own steps, an order none. */
  kind: FieldTokenKind | "opacity" | "order";
  /** What it sets, for its tooltip and a screen reader: "Border width". */
  label: string;
  /** A letter in the field before the value, for a side of the padding: "T". */
  mark?: string;
  onChange: (value: JsonValue) => void;
  /** The value gone through or typed, drawn before it is committed; undefined once none is. */
  onPreview?: ((value: JsonValue | undefined) => void) | undefined;
  value: JsonValue | undefined;
  /** A system component's colour variables, which a colour field offers first. */
  variables?: Variables | undefined;
}) => {
  const tokens = useTokenOptions(
    kind === "opacity" || kind === "order" ? "spacing" : kind
  );
  const options = optionsOf(kind, tokens, variables);
  const color = useColorOf(
    throughVariables(value ?? inherited?.value, variables)
  );
  const inheritedLabel =
    inherited &&
    (options.find((o) => o.value === inherited.value)?.label ??
      displayOf(inherited.value));
  let leading: React.ReactNode;
  if (kind === "color") {
    leading = <Swatch color={color} />;
  } else if (mark) {
    leading = (
      <span className="w-3 text-center font-body-small-medium text-muted-foreground">
        {mark}
      </span>
    );
  }
  return (
    <ValueField
      {...(kind === "color" && {
        accept: (q: string) => CSS.supports("color", q),
      })}
      {...(kind !== "opacity" && kind !== "order" && { kind })}
      {...(colors && { colors })}
      {...(leading !== undefined && { leading })}
      {...(inherited && !half && { hint: `from ${inherited.from}` })}
      className="min-w-0 flex-1"
      onChange={onChange}
      {...(onPreview && { onPreview })}
      options={options}
      placeholder={inheritedLabel ?? "Not set"}
      title={
        inherited && value === undefined
          ? `${label}: ${inheritedText(inherited)}`
          : label
      }
      value={value}
    />
  );
};

const SIDES = ["top", "right", "bottom", "left"] as const;
type Side = (typeof SIDES)[number];

/** One side's padding: its own, or what every side has. */
const sideOf = (padding: PartStyle["padding"], side: Side) =>
  typeof padding === "object" ? padding[side] : padding;

/** The style with one side's padding set (`null` takes it off), the others kept as they are. */
const withSide = (
  style: PartStyle,
  side: Side,
  value: JsonValue
): PartStyle => {
  const { padding, ...rest } = style;
  const kept = Object.fromEntries(
    SIDES.flatMap((s) => {
      const v = s === side ? undefined : sideOf(padding, s);
      return v === undefined ? [] : [[s, v]];
    })
  );
  const given =
    (typeof value === "string" && value !== "") || typeof value === "number";
  const sides = given ? { ...kept, [side]: value } : kept;
  return Object.keys(sides).length === 0
    ? rest
    : ({ ...rest, padding: sides } as PartStyle);
};

/** One field of a part that takes one of a few words: a row's control, unlabelled. */
const Choice = ({
  inherited,
  label,
  onChange,
  options,
  value,
}: {
  inherited?: Inherited | undefined;
  label: string;
  onChange: (value: JsonValue) => void;
  options: readonly string[];
  value: string | undefined;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <NativeSelect
          aria-label={label}
          className="min-w-0 flex-1"
          onChange={(e) =>
            onChange(e.target.value === "" ? null : e.target.value)
          }
          size="sm"
          value={value ?? ""}
        >
          <NativeSelectOption value="">
            {inheritedText(inherited)}
          </NativeSelectOption>
          {options.map((o) => (
            <NativeSelectOption key={o} value={o}>
              {o}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      }
    />
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
);

/** A style with one field set, or taken off when the value is empty. */
const withField = (
  style: PartStyle,
  key: keyof PartStyle,
  value: JsonValue
): PartStyle => {
  const { [key]: _old, ...rest } = style;
  return value === null || value === ""
    ? rest
    : ({ ...rest, [key]: value } as PartStyle);
};

/** A style with its border's colour or width set, or taken off. */
const withBorder = (
  style: PartStyle,
  key: "color" | "width",
  value: JsonValue
): PartStyle => {
  const { [key]: _old, ...rest } = style.border ?? {};
  const next =
    value === null || value === "" ? rest : { ...rest, [key]: value };
  const { border: _border, ...others } = style;
  return (
    Object.keys(next).length === 0 ? others : { ...others, border: next }
  ) as PartStyle;
};

/**
 * The fields of one part at one place, each left empty showing what it takes from where: its
 * look, its text, its layout. A value is committed with `onChange`; `onPreview`, when given, is
 * told the style a field would set while it is gone through (null once none is).
 */
const SlotFields = ({
  inherited,
  onChange,
  onPreview,
  style,
  variables,
}: {
  inherited: Readonly<Record<string, Inherited>>;
  onChange: (style: PartStyle) => void;
  onPreview?: (style: PartStyle | null) => void;
  style: PartStyle;
  variables?: Variables;
}) => {
  /** A field's handlers, from what its value makes of the style. */
  const field = (make: (value: JsonValue) => PartStyle) => ({
    onChange: (value: JsonValue) => onChange(make(value)),
    onPreview:
      onPreview &&
      ((value: JsonValue | undefined) =>
        onPreview(value === undefined ? null : make(value))),
  });
  const set = (key: keyof PartStyle) =>
    field((value) => withField(style, key, value));
  const border = (key: "color" | "width") =>
    field((value) => withBorder(style, key, value));
  const opacity = field((value) =>
    withField(style, "opacity", opacityOf(value))
  );
  const order = field((value) =>
    withField(
      style,
      "order",
      typeof value === "string" && value !== "" ? Number(value) : value
    )
  );
  const side = (which: Side) => field((value) => withSide(style, which, value));
  return (
    <>
      <Section title="Appearance">
        <Row label="Fill">
          <Field
            colors="background"
            inherited={inherited.fill}
            kind="color"
            label="Fill"
            value={style.fill}
            variables={variables}
            {...set("fill")}
          />
        </Row>
        <Row label="Border">
          <Field
            colors="border"
            half
            inherited={inherited["border.color"]}
            kind="color"
            label="Border colour"
            value={style.border?.color}
            variables={variables}
            {...border("color")}
          />
          <Field
            half
            inherited={inherited["border.width"]}
            kind="borderWidth"
            label="Border width"
            value={style.border?.width}
            {...border("width")}
          />
        </Row>
        <Row label="Radius">
          <Field
            inherited={inherited.radius}
            kind="radius"
            label="Radius"
            value={style.radius}
            {...set("radius")}
          />
        </Row>
        <Row label="Shadow">
          <Field
            inherited={inherited.shadow}
            kind="shadow"
            label="Shadow"
            value={style.shadow}
            {...set("shadow")}
          />
        </Row>
        <Row label="Opacity">
          <Field
            inherited={inherited.opacity}
            kind="opacity"
            label="Opacity"
            value={style.opacity}
            {...opacity}
          />
        </Row>
      </Section>
      <Section title="Text">
        <Row label="Colour">
          <Field
            colors="text"
            inherited={inherited.color}
            kind="color"
            label="Text colour"
            value={style.color}
            variables={variables}
            {...set("color")}
          />
        </Row>
        <Row label="Font">
          <Field
            half
            inherited={inherited.fontSize}
            kind="fontSize"
            label="Text size"
            value={style.fontSize}
            {...set("fontSize")}
          />
          <Field
            half
            inherited={inherited.fontWeight}
            kind="fontWeight"
            label="Weight"
            value={style.fontWeight}
            {...set("fontWeight")}
          />
        </Row>
      </Section>
      <Section title="Layout">
        <Row label="Direction">
          <Choice
            inherited={inherited.direction}
            label="Direction"
            onChange={set("direction").onChange}
            options={["row", "column"]}
            value={style.direction}
          />
        </Row>
        <Row label="Align">
          <Choice
            inherited={inherited.align}
            label="Align"
            onChange={set("align").onChange}
            options={["start", "center", "end", "between", "around"]}
            value={style.align}
          />
          <Choice
            inherited={inherited.crossAlign}
            label="Cross align"
            onChange={set("crossAlign").onChange}
            options={["start", "center", "end", "stretch", "baseline"]}
            value={style.crossAlign}
          />
        </Row>
        <Row label="Gap">
          <Field
            inherited={inherited.gap}
            kind="spacing"
            label="Gap"
            value={style.gap}
            {...set("gap")}
          />
        </Row>
        <Row label="Padding">
          <Field
            inherited={inherited.padding}
            kind="spacing"
            label="Padding"
            value={
              typeof style.padding === "object" ? undefined : style.padding
            }
            {...set("padding")}
          />
        </Row>
        {/* Each side of the padding, under Padding's own field, marked by its letter. */}
        <Row>
          <Field
            half
            inherited={inherited["padding.top"]}
            kind="spacing"
            label="Padding top"
            mark="T"
            value={sideOf(style.padding, "top")}
            {...side("top")}
          />
          <Field
            half
            inherited={inherited["padding.bottom"]}
            kind="spacing"
            label="Padding bottom"
            mark="B"
            value={sideOf(style.padding, "bottom")}
            {...side("bottom")}
          />
        </Row>
        <Row>
          <Field
            half
            inherited={inherited["padding.left"]}
            kind="spacing"
            label="Padding left"
            mark="L"
            value={sideOf(style.padding, "left")}
            {...side("left")}
          />
          <Field
            half
            inherited={inherited["padding.right"]}
            kind="spacing"
            label="Padding right"
            mark="R"
            value={sideOf(style.padding, "right")}
            {...side("right")}
          />
        </Row>
        <Row label="Height">
          <Field
            inherited={inherited.height}
            kind="spacing"
            label="Height"
            value={style.height}
            {...set("height")}
          />
        </Row>
        <Row label="Order">
          <Field
            inherited={inherited.order}
            kind="order"
            label="Order"
            value={style.order}
            {...order}
          />
        </Row>
      </Section>
    </>
  );
};

/**
 * The nodes selected on the page the board view was opened from (or on the canvas, outside one),
 * copied without the slot each fills: what a look can take.
 */
const selectedNodes = (): DesignNode[] =>
  nodesOf(pageSelectionLeft()).map(
    ({ node: { slot: _slot, ...node } }) => node as DesignNode
  );

/** The first node of a tree of a type, by id. */
const firstOf = (
  node: DesignNode,
  type: DesignNode["type"]
): string | undefined => {
  if (node.type === type) {
    return node.id;
  }
  for (const child of "children" in node ? (node.children ?? []) : []) {
    const found = firstOf(child, type);
    if (found) {
      return found;
    }
  }
  return undefined;
};

/**
 * What a look says beyond its parts' style (ADR 0015): the optional parts it shows, what each slot
 * holds when an instance gives it nothing, and what a Select's or a Menu's item draws. Content and
 * templates are taken from the nodes selected on the page. Each is a change of its own, made on
 * the file as the server has it, so nothing else of the look goes back to what was read here.
 */
const LookExtras = ({ file }: { file: SystemComponentFile }) => {
  const meta = systemComponentOf(file.name);
  if (!meta) {
    return null;
  }
  const optional = meta.slots.filter((s) => s.optional);
  const holding = meta.slots.filter((s) => s.holds !== undefined);
  const hidden = new Set(file.hidden ?? []);
  const show = (part: string, shown: boolean) =>
    changeFile(file, { hidden: !shown, op: "setHidden", part });
  const setContent = (slot: string, nodes: readonly DesignNode[]) =>
    changeFile(file, { nodes, op: "setContent", slot });
  const setItem = (tree: DesignNode | null) => {
    if (!tree) {
      return changeFile(file, { item: null, op: "setItem" });
    }
    const label = firstOf(tree, "text");
    const image = firstOf(tree, "image");
    return changeFile(file, {
      item: {
        tree,
        ...(label !== undefined && { label }),
        ...(image !== undefined && { image }),
      },
      op: "setItem",
    });
  };
  const fromSelection = (use: (nodes: DesignNode[]) => void) => {
    const nodes = selectedNodes();
    if (nodes.length === 0) {
      toast.message("Select the nodes on a page first.");
      return;
    }
    use(nodes);
  };
  return (
    <div className="flex flex-col gap-3 font-body">
      {optional.length > 0 ? (
        <div className="flex flex-col">
          <span className="font-body-small text-muted-foreground">Shown</span>
          {optional.map((part) => (
            // biome-ignore lint/a11y/noLabelWithoutControl: the checkbox inside is Base UI's button
            <label className="flex h-7 items-center gap-2" key={part.name}>
              <Checkbox
                checked={!hidden.has(part.name)}
                onCheckedChange={(shown) => show(part.name, shown)}
              />
              {part.label}
            </label>
          ))}
        </div>
      ) : null}
      {holding.length > 0 ? (
        <div className="flex flex-col">
          <span className="font-body-small text-muted-foreground">
            Content when empty
          </span>
          {holding.map((slot) => {
            const held = file.content?.[slot.name] ?? [];
            return (
              <div className="flex h-7 items-center gap-1.5" key={slot.name}>
                <span className="min-w-0 flex-1 truncate">
                  {slot.label}{" "}
                  <span className="font-body-small text-muted-foreground">
                    {held.length === 0
                      ? "nothing"
                      : `${held.length} node${held.length === 1 ? "" : "s"}`}
                  </span>
                </span>
                <Button
                  onClick={() =>
                    fromSelection((nodes) => setContent(slot.name, nodes))
                  }
                  size="sm"
                  variant="secondary"
                >
                  Use selection
                </Button>
                {held.length > 0 ? (
                  <IconButton
                    className="text-muted-foreground"
                    onClick={() => setContent(slot.name, [])}
                    size="icon-sm"
                    tooltip={`Clear ${slot.label}`}
                  >
                    <X />
                  </IconButton>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
      {meta.templatedItems ? (
        <div className="flex flex-col gap-1">
          <span className="font-body-small text-muted-foreground">Item</span>
          <div className="flex items-start gap-1.5">
            <span className="min-w-0 flex-1 py-0.5 font-body-small">
              {file.item
                ? "Drawn from your nodes: the first text is the label, the first image its picture."
                : "Its label alone."}
            </span>
            <Button
              onClick={() =>
                fromSelection(([first, ...more]) =>
                  setItem(
                    more.length === 0 && first
                      ? first
                      : ({
                          children: [first, ...more],
                          crossAlign: "center",
                          gap: 8,
                          id: "item",
                          type: "row",
                        } as DesignNode)
                  )
                )
              }
              size="sm"
              variant="secondary"
            >
              Use selection
            </Button>
            {file.item ? (
              <IconButton
                className="text-muted-foreground"
                onClick={() => setItem(null)}
                size="icon-sm"
                tooltip="Draw items by their label alone"
              >
                <X />
              </IconButton>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
};

const TOKEN_READ = /\$([a-z][a-z0-9-]*)/g;
const COLOR_PREFIX = /^color-/;
const CAPITAL = /(?<!^)([A-Z])/g;

/** The token names the styles read, each once. */
const readIn = (...styles: unknown[]) =>
  [...JSON.stringify(styles).matchAll(TOKEN_READ)].map((m) => m[1] ?? "");

/**
 * The colour variables a look reads at a place, each once: every variant (and its default
 * member) reads the base's, its states' and the default members' own; another member its own,
 * or the base's when it colours nothing of its own (a size).
 */
export const variablesAt = (look: ComponentLook, place: LookPlace) => {
  const own = (axis: string, member: string) =>
    readIn(look.variants[axis]?.[member], look.variantStates?.[axis]?.[member]);
  const base = [
    ...readIn(look.base, look.states),
    ...Object.entries(look.defaults).flatMap(([axis, member]) =>
      own(axis, member)
    ),
  ];
  const mine = place.variant
    ? own(place.variant.axis, place.variant.member)
    : [];
  const read =
    !place.variant ||
    look.defaults[place.variant.axis] === place.variant.member ||
    mine.length === 0
      ? base
      : mine;
  return [...new Set(read)];
};

/** A colour variable's name as its row's label: `button-outline-fill-hover` is "Fill hover". */
export const variableLabel = (
  variable: string,
  component: string,
  member: string | undefined
) => {
  const prefix = component.replace(CAPITAL, "-$1").toLowerCase();
  let rest = variable.startsWith(`${prefix}-`)
    ? variable.slice(prefix.length + 1)
    : variable;
  if (member && rest.startsWith(`${member}-`)) {
    rest = rest.slice(member.length + 1);
  }
  const words = rest.replaceAll("-", " ");
  return `${words[0]?.toUpperCase() ?? ""}${words.slice(1)}`;
};

/**
 * The component's colour variables at the picked place (ADR 0013), each a field over the colour
 * tokens showing the role it reads: picking a token points the variable at it, for every part
 * that reads it, and clearing it puts the default's role back. A detailed system shows a role as
 * the detailed token it is. A member that reads no colour of its own (a size) shows the base's.
 */
const LookColors = ({
  file,
  place,
}: {
  file: SystemComponentFile;
  place: LookPlace;
}) => {
  const ds = useDesignSystem((s) => s.designSystem);
  const defaults = defaultLookOf(file.name)?.colors ?? {};
  const colors: Record<string, string> = { ...defaults, ...file.colors };
  const member = place.variant?.member;
  const look = lookOf(file);
  const variables = look
    ? variablesAt(look, place).filter((v) => v in colors)
    : [];
  if (variables.length === 0) {
    return null;
  }
  const detailed = ds?.tokenPreset === "detailed";
  const shown = (role: string) => {
    const token = DETAILED_ROLES[role];
    return detailed &&
      token !== undefined &&
      tokensOfKind(ds, "color").some((t) => t.name === token)
      ? token
      : role;
  };
  const point = (variable: string, value: JsonValue) => {
    if (value === null || value === "") {
      return changeFile(file, { op: "setColor", role: null, variable });
    }
    if (typeof value !== "string" || !value.startsWith("$")) {
      toast.message("A colour variable reads a colour token: pick one.");
      return;
    }
    return changeFile(file, {
      op: "setColor",
      role: value.slice(1),
      variable,
    });
  };
  return (
    <Section title="Colours">
      {variables.map((variable) => {
        const role = colors[variable] ?? "";
        const label = variableLabel(variable, file.name, member);
        const pointed =
          file.colors?.[variable] !== undefined &&
          file.colors[variable] !== defaults[variable];
        return (
          <Row key={variable} label={label}>
            <Field
              kind="color"
              label={`${label}: ${variable}`}
              onChange={(value) => point(variable, value)}
              value={`$${shown(role)}`}
            />
            {pointed ? (
              <IconButton
                className="text-muted-foreground"
                onClick={() => point(variable, null)}
                size="icon-sm"
                tooltip={`Back to ${shown(defaults[variable] ?? "")}`}
              >
                <X />
              </IconButton>
            ) : null}
          </Row>
        );
      })}
    </Section>
  );
};

/** The component's file when the project has one: its look, else none (its default look). */
const useSystemFile = (name: string) =>
  useComponents((s) => {
    const file = s.components.find((c) => c.name === name);
    return file?.origin === "system" ? file : undefined;
  });

/** A select's value for a member, and back: `variant=outline`, empty for every variant. */
const memberKey = (place: LookPlace) =>
  place.variant ? `${place.variant.axis}=${place.variant.member}` : "";

/** A state's name in the State select: the base is what an instance shows by default. */
const stateLabel = (state: ComponentState | null) =>
  state === null ? "Default" : `${state[0]?.toUpperCase()}${state.slice(1)}`;

/**
 * The board a place's cell is on: the matrix for the row axis's members and the base, a further
 * axis's own board for its members in their default state. A place no board draws (a further
 * axis's member in a state) is picked on the matrix, outlined nowhere.
 */
const boardOfPlace = (place: LookPlace, rowAxis: string | undefined) =>
  place.variant && place.variant.axis !== rowAxis && place.state === null
    ? `axis-${place.variant.axis}`
    : "matrix";

/** The part edited, kept per component while its board is open. */
const usePart = (name: string) => {
  const [parts, setParts] = useState<Record<string, string>>({});
  return [
    parts[name] ?? ROOT_SLOT,
    (part: string) => setParts((p) => ({ ...p, [name]: part })),
  ] as const;
};

/** The place of the look picked on the board: the cell's, else the base. */
const usePlace = (): LookPlace => {
  const pick = useBoard(pickOf);
  return useMemo(
    () => (pick ? (placeOfCell(pick.nodeId) ?? BASE) : BASE),
    [pick]
  );
};

/** A system component's inspector on its board: the place picked, its fields, its notes. */
export const LookInspector = ({
  meta,
  name,
}: {
  meta: ComponentMeta | undefined;
  name: string;
}) => {
  const file = useSystemFile(name);
  const fallback = useMemo(() => defaultLookOf(name), [name]);
  const drawn = file ?? fallback;
  const place = usePlace();
  const [slot, setSlot] = usePart(name);
  const parts = partsOf(name);
  const axes = drawn ? boardAxesOf(drawn, meta) : {};
  const rowAxis = drawn ? rowAxisOf(drawn, axes, undefined) : undefined;
  const members = Object.entries(axes).flatMap(([axis, names]) =>
    names.map((member) => ({ axis, member }))
  );
  // Only the states its look can be given for: the server refuses any other (UP-227).
  const states = COMPONENT_STATES.filter((s) =>
    systemComponentOf(name)?.states.includes(s)
  );
  const pickPlace = (next: LookPlace) =>
    pickOnBoard({
      frame: boardFrameOf({
        item: name,
        name: boardOfPlace(next, rowAxis),
        view: "library",
      }),
      nodeId: cellId(next),
    });

  const partPicker =
    parts.length > 1 ? (
      <Row label="Part">
        {parts.length <= 3 ? (
          <Segmented
            onChange={setSlot}
            options={parts.map((p) => ({
              label: p.name === ROOT_SLOT ? name : p.label,
              value: p.name,
            }))}
            value={slot}
          />
        ) : (
          <NativeSelect
            aria-label="Part"
            className="min-w-0 flex-1"
            onChange={(e) => setSlot(e.target.value)}
            size="sm"
            value={slot}
          >
            {parts.map((p) => (
              <NativeSelectOption key={p.name} value={p.name}>
                {p.name === ROOT_SLOT ? name : p.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </Row>
    ) : null;

  const placeFields = (editing: boolean) => (
    <Section title="Place">
      <Row label="Variant">
        <NativeSelect
          aria-label="Variant"
          className="min-w-0 flex-1"
          onChange={(e) => {
            const [axis = "", member = ""] = e.target.value.split("=");
            pickPlace({
              ...place,
              variant: e.target.value === "" ? null : { axis, member },
            });
          }}
          size="sm"
          value={memberKey(place)}
        >
          <NativeSelectOption value="">Every variant</NativeSelectOption>
          {members.map((m) => (
            <NativeSelectOption
              key={`${m.axis}=${m.member}`}
              value={`${m.axis}=${m.member}`}
            >
              {Object.keys(axes).length > 1 ? `${m.axis}: ` : ""}
              {m.member}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Row>
      {states.length > 0 ? (
        <Row label="State">
          <NativeSelect
            aria-label="State"
            className="min-w-0 flex-1"
            onChange={(e) =>
              pickPlace({
                ...place,
                state: states.find((s) => s === e.target.value) ?? null,
              })
            }
            size="sm"
            value={place.state ?? ""}
          >
            {[null, ...states].map((s) => (
              <NativeSelectOption key={s ?? ""} value={s ?? ""}>
                {stateLabel(s)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Row>
      ) : null}
      {editing ? partPicker : null}
    </Section>
  );

  if (!file) {
    return (
      <>
        {placeFields(false)}
        <div className="flex flex-col items-start gap-3 border-b px-3 py-3">
          <p className="font-body-small text-muted-foreground">
            {name} is drawn in its default look, over your tokens. Take the look
            over to change any part of it.
          </p>
          <Button
            disabled={!fallback}
            onClick={() => takeOverLook(name)}
            size="sm"
          >
            Take the look over
          </Button>
        </div>
        <UsageSection name={name} usage={undefined} />
        <ComponentUsedIn from={SYSTEM_FROM} name={name} />
      </>
    );
  }

  // The saved style: a field's own value is what it commits against, the draft being drawn only.
  const style = styleAt(file, place, slot);
  const builtIn = systemComponentOf(name);
  const commit = (next: PartStyle) => {
    if (JSON.stringify(next) === JSON.stringify(styleAt(file, place, slot))) {
      draftStyle(null);
      return;
    }
    commitStyle({ component: name, place, slot, style: next });
  };
  const preview = (next: PartStyle | null) =>
    draftStyle(next && { component: name, place, slot, style: next });

  const roles: Record<string, string> = {
    ...fallback?.colors,
    ...file.colors,
  };
  const variables: Variables = {
    options: Object.entries(roles).map(([variable, role]) => ({
      description: role.replace(COLOR_PREFIX, ""),
      label: variableLabel(variable, name, undefined),
      value: `$${variable}`,
    })),
    roles,
  };

  return (
    <>
      {placeFields(true)}
      <SlotFields
        inherited={inheritedAt(file, fallback, place, slot)}
        onChange={commit}
        onPreview={preview}
        style={style}
        variables={variables}
      />
      <LookColors file={file} place={place} />
      {systemComponentOf(name)?.slots.some(
        (s) => s.optional || s.holds !== undefined
      ) || systemComponentOf(name)?.templatedItems ? (
        <Section title="Parts">
          <LookExtras file={file} />
        </Section>
      ) : null}
      {builtIn ? (
        <Section title="Variants">
          <LookMembers file={file} meta={builtIn} />
        </Section>
      ) : null}
      <UsageSection name={name} usage={file.usage} />
      <ComponentUsedIn from={SYSTEM_FROM} name={name} />
      <Section title="Behaviour notes">
        <Notes component={file} key={file.name} parts={parts} />
      </Section>
    </>
  );
};
