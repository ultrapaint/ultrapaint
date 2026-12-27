/**
 * The inspector's text section: the style a text is set in, its type, colour and alignment, and
 * its less frequent settings (its role, case, text wrap and lines) in a Formatting popover.
 */

import type { JsonValue } from "@ultrapaint/contracts/base";
import {
  TEXT_STYLE_GROUPS,
  type TextStyle,
  type TextStyleSetting,
} from "@ultrapaint/contracts/design-system";
import type {
  DesignNode,
  DocOp,
  TextNode,
} from "@ultrapaint/contracts/document";
import { upTo } from "@ultrapaint/design-document/breakpoints";
import { asSet, reworded } from "@ultrapaint/design-document/text-runs";
import {
  attachTextStyleOps,
  detachTextStyleOps,
  groupTextStyles,
  matchTextStyle,
  textStyleAt,
} from "@ultrapaint/design-document/text-styles";
import {
  ALargeSmall,
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Link2,
  SlidersHorizontal,
  UnfoldHorizontal,
  UnfoldVertical,
  Unlink2,
  X,
} from "lucide-react";
import { type ComponentProps, type ReactNode, useContext } from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { IconButton } from "../components/icon-button.tsx";
import { Segmented } from "../components/segmented.tsx";
import { OptionSelect } from "../components/ui/select.tsx";
import { useEditingBreakpoint } from "../lib/breakpoint-edits.ts";
import {
  setField,
  updateSelection,
  updateSelectionWithOps,
} from "../lib/node-actions.ts";
import {
  ALIGN,
  CASE,
  LINES,
  sharedField,
  TEXT_STYLE,
  TEXT_WRAP,
  TOKEN_FIELDS,
} from "../lib/node-fields.ts";
import {
  MIXED,
  type Shared,
  sharedValue,
  shownAs,
} from "../lib/shared-value.ts";
import type { FieldTokenKind } from "../lib/token-options.tsx";
import { useBreakpoints, useDesignSystem } from "../state/design-system.ts";
import { useFrameBreakpoint } from "../state/selection.ts";
import { useDrawnType } from "./drawn-type.ts";
import {
  ColorField,
  nullIfMixed,
  OverrideMark,
  ReadOnlyFieldsContext,
  Row,
  Section,
  set,
  setEach,
  sharedOf,
  TextInput,
  TokenField,
} from "./inspector-fields.tsx";

const ROLE_OPTIONS = [
  { label: "Paragraph", value: "p" },
  ...[1, 2, 3, 4, 5, 6].map((level) => ({
    label: `Heading ${level}`,
    value: `h${level}`,
  })),
];

/** The style a text is set in, when the design system still has it. */
const styleOf = (styles: readonly TextStyle[], node: TextNode) =>
  node.textStyle ? styles.find((s) => s.name === node.textStyle) : undefined;

/**
 * The breakpoints a text is taken off its style at: those that hold where the edit lands, whose
 * style settings go on the text there, and every one, smallest first, for its steps.
 */
interface Detaching {
  readonly holding: readonly string[];
  readonly order: readonly string[];
}

/**
 * Operations for every text inspected, worked out from it as its frame draws it and as it is
 * stored: a text style's steps are the stored text's, at every breakpoint (ADR 0013).
 */
const opsOnTexts = (
  label: string,
  opsOf: (drawn: TextNode, stored: TextNode) => DocOp[]
) =>
  updateSelectionWithOps(
    (drawn: DesignNode, stored: DesignNode) =>
      drawn.type === "text" && stored.type === "text"
        ? opsOf(drawn, stored)
        : [],
    label
  );

/**
 * A text style is size, weight and line height (and family and tracking) as one thing. Set in
 * one, the fields below show what the style gives; changing any of them, or the broken chain,
 * detaches the style and leaves the same settings on the text to change one by one. The chain
 * sets it back in the style the settings match, or the one for its role.
 */
const TextStyleRow = ({
  detaching,
  named,
  nodes,
  style,
  styles,
}: {
  /** The breakpoints a detach is worked out at: those holding where the edit lands, and all. */
  detaching: Detaching;
  /** The style the texts share by name, or `MIXED`. */
  named: Shared<string>;
  nodes: readonly TextNode[];
  style: TextStyle | undefined;
  styles: readonly TextStyle[];
}) => {
  const options = [
    { label: "None", unset: true, value: "" },
    ...[...groupTextStyles(styles)].flatMap(([group, list]) =>
      list.map((s) => ({
        group: TEXT_STYLE_GROUPS.find((g) => g.group === group)?.label,
        label: s.name,
        value: s.name,
      }))
    ),
  ];
  const attach = (next: TextStyle) =>
    opsOnTexts(TEXT_STYLE.label(next), (_, stored) =>
      attachTextStyleOps(stored, next)
    );
  const detach = () =>
    opsOnTexts("Detach the text style", (drawn, stored) =>
      detachTextStyleOps(drawn, stored, styleOf(styles, drawn), detaching)
    );
  const onStyle = (v: string) => {
    const next = styles.find((s) => s.name === v);
    return next ? attach(next) : detach();
  };
  // Each text goes back into the style its settings match, or the one for its role.
  const relink = () => {
    const [only] = nodes;
    if (nodes.length === 1 && only) {
      const next = matchTextStyle(only, styles);
      return next ? attach(next) : undefined;
    }
    return opsOnTexts("Set the texts in their styles", (drawn, stored) => {
      const next = matchTextStyle(drawn, styles);
      return next ? attachTextStyleOps(stored, next) : [];
    });
  };
  const stale = typeof named === "string" && style === undefined;
  const none = styles.length === 0 ? "No text styles" : "None";
  const placeholder = stale ? `${named} (missing)` : none;
  return (
    <Row fields={["textStyle"]} label="Style">
      <OptionSelect
        aria-label="Text style"
        onChange={onStyle}
        options={options}
        placeholder={named === MIXED ? "Mixed" : placeholder}
        value={named === MIXED ? null : (style?.name ?? "")}
      />
      {nodes.some((n) => n.textStyle !== undefined) ? (
        <IconButton
          className="text-muted-foreground"
          onClick={detach}
          tooltip="Detach style"
        >
          <Unlink2 />
        </IconButton>
      ) : (
        <IconButton
          className="text-muted-foreground"
          disabled={styles.length === 0}
          onClick={relink}
          tooltip="Attach to a style"
        >
          <Link2 />
        </IconButton>
      )}
    </Row>
  );
};

/** The fields the Role row sets. */
const ROLE_FIELDS = ["role", "level"];

/** Every field the Formatting popover's rows set: an override of one marks its button. */
const FORMATTING_FIELDS = [...ROLE_FIELDS, CASE.key, TEXT_WRAP.key, LINES.key];

/** The lines the Lines row offers; a text an agent set to another has none picked. */
const LINE_OPTIONS = ["all", "1", "2", "3"] as const;
type LineOption = (typeof LINE_OPTIONS)[number];

/** A text's lines as the Lines row picks them: one of its options, or none. */
const lineOption = (lines: Shared<JsonValue>): LineOption | null => {
  const option = String(lines);
  return (LINE_OPTIONS as readonly string[]).includes(option)
    ? (option as LineOption)
    : null;
};

/** How a text is cased, how its lines break and how many it takes, a segmented row each. */
const CaseTextWrapLines = ({ nodes }: { nodes: readonly TextNode[] }) => (
  <>
    <Row fields={[CASE.key]} label="Case">
      <Segmented
        aria-label="Case"
        onChange={(v) => setField(CASE, v)}
        options={[
          { label: "As typed", value: "none" },
          { label: "AA", title: "Uppercase", value: "upper" },
          { label: "aa", title: "Lowercase", value: "lower" },
        ]}
        value={nullIfMixed(sharedField(CASE, nodes))}
      />
    </Row>
    <Row fields={[TEXT_WRAP.key]} label="Wrap">
      <Segmented
        aria-label="Wrap"
        onChange={(v) => setField(TEXT_WRAP, v)}
        options={[
          { label: "Wrap", value: "wrap" },
          { label: "Balance", value: "balance" },
          { label: "None", value: "none" },
        ]}
        value={nullIfMixed(sharedField(TEXT_WRAP, nodes))}
      />
    </Row>
    <Row fields={[LINES.key]} label="Lines">
      <Segmented
        aria-label="Lines"
        onChange={(v) => setField(LINES, v === "all" ? v : Number(v))}
        options={LINE_OPTIONS.map((value) => ({
          label: value === "all" ? "All" : value,
          value,
        }))}
        value={lineOption(sharedField(LINES, nodes))}
      />
    </Row>
  </>
);

/**
 * An icon button that opens something to read in a read-only inspector, whose fieldset disables
 * every button in it and holds back every press: a `span`, drawn as the button it stands for.
 */
const ReadingButton = ({
  label,
  ...props
}: ComponentProps<"span"> & { label: string }) => (
  <Tooltip>
    <TooltipTrigger
      render={
        // biome-ignore lint/a11y/useSemanticElements: a fieldset disables a button element.
        <span
          aria-label={label}
          className={cn(
            buttonVariants({ size: "icon-sm", variant: "ghost" }),
            "text-muted-foreground"
          )}
          data-read-only-passes=""
          role="button"
          tabIndex={0}
          {...props}
        />
      }
    />
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
);

/**
 * A text's less frequent settings, in a popover the Text section's header opens, drawn as the
 * inspector's own rows: the section holds only what is changed often. Read-only where the inspector is (a variation's part),
 * though it still opens to be read.
 */
const Formatting = ({ children }: { children: ReactNode }) => {
  const readOnly = useContext(ReadOnlyFieldsContext);
  return (
    <Popover>
      <span className="relative flex">
        <PopoverTrigger
          render={
            readOnly ? (
              <ReadingButton label="Formatting" />
            ) : (
              <IconButton
                className="text-muted-foreground"
                size="icon-sm"
                tooltip="Formatting"
              />
            )
          }
        >
          <SlidersHorizontal />
        </PopoverTrigger>
        <span className="absolute -top-1 -right-1 flex">
          <OverrideMark fields={FORMATTING_FIELDS} label="Formatting" />
        </span>
      </span>
      <PopoverContent
        align="start"
        className="gap-2"
        data-read-only-passes=""
        side="left"
        sideOffset={12}
      >
        <PopoverHeader className="flex-row items-center justify-between gap-2">
          <PopoverTitle className="font-heading-xxsmall">
            Formatting
          </PopoverTitle>
          <PopoverClose
            render={
              <IconButton
                className="-my-1 -mr-1 text-muted-foreground"
                size="icon-sm"
                tooltip="Close"
              />
            }
          >
            <X />
          </PopoverClose>
        </PopoverHeader>
        <fieldset className="flex min-w-0 flex-col gap-2" disabled={readOnly}>
          {children}
        </fieldset>
      </PopoverContent>
    </Popover>
  );
};

export const TextSection = ({
  frame,
  nodes,
}: {
  /** The frame the texts are drawn in, whose breakpoint a style's steps are shown at. */
  frame: string;
  nodes: readonly TextNode[];
}) => {
  const ds = useDesignSystem((s) => s.designSystem);
  const styles = ds?.typography.styles ?? [];
  const breakpoints = useBreakpoints();
  const holding = upTo(breakpoints, useFrameBreakpoint(frame));
  const detaching: Detaching = {
    holding: upTo(breakpoints, useEditingBreakpoint(frame)),
    order: breakpoints.map((b) => b.name),
  };
  /** The text's style as the frame draws it, with its steps there (ADR 0013). */
  const drawnStyleOf = (n: TextNode) => {
    const own = styleOf(styles, n);
    return own && textStyleAt(own, holding);
  };
  const inEffect = useDrawnType(
    frame,
    nodes.map((n) => n.id)
  );
  const named = sharedField(TEXT_STYLE, nodes);
  const style =
    typeof named === "string"
      ? styles.find((s) => s.name === named)
      : undefined;
  const role = sharedValue(
    nodes.map((n) => (n.role === "heading" ? `h${n.level ?? 1}` : "p"))
  );
  const onRole = (v: string) =>
    updateSelection(
      v === "p"
        ? { level: null, role: "paragraph" }
        : { level: Number(v.slice(1)), role: "heading" },
      "Change the text's role"
    );
  // What a text is set in: its own field where it has one, its style's at the frame otherwise.
  const settingOf = (key: TextStyleSetting) =>
    sharedValue(
      nodes.map((n): JsonValue | undefined => n[key] ?? drawnStyleOf(n)?.[key])
    );
  /** Editing a setting a style gives detaches the style, so the other settings stay. */
  const onSetting = (key: TextStyleSetting) => (value: JsonValue) =>
    nodes.some((n) => styleOf(styles, n))
      ? opsOnTexts("Detach the text style", (drawn, stored) => {
          const own = styleOf(styles, drawn);
          return own
            ? detachTextStyleOps(drawn, stored, own, detaching, {
                [key]: value,
              })
            : [{ id: drawn.id, op: "update", set: { [key]: value } }];
        })
      : set(key, value);
  /** A setting of a styled text the text sets itself, where the frame draws it: it overrides the style. */
  const overrides = (key: TextStyleSetting) =>
    nodes.some((n) => styleOf(styles, n) && n[key] !== undefined);
  /** A setting's name, and where a styled text's value comes from. */
  const titleOf = (key: TextStyleSetting, name: string) => {
    if (!style) {
      return name;
    }
    return overrides(key)
      ? `${name}: its own, over ${style.name}`
      : `${name}: from ${style.name}; a change detaches it`;
  };
  /** A field of the text's type, named by `name` and, without a label, by its `icon`. */
  const setting = (
    key: TextStyleSetting,
    kind: FieldTokenKind,
    name: string,
    icon?: ReactNode
  ) => (
    <TokenField
      byName={key === "font" || key === "weight"}
      className={style && !overrides(key) ? "text-base-foreground" : undefined}
      kind={kind}
      leading={icon}
      name={name}
      numeric={key !== "font"}
      onChange={onSetting(key)}
      title={titleOf(key, name)}
      {...shownAs(settingOf(key), inEffect[key])}
    />
  );
  return (
    <Section
      action={
        <>
          <OverrideMark fields={["text"]} label="Text" />
          <Formatting>
            <Row fields={ROLE_FIELDS} label="Role">
              <OptionSelect
                aria-label="Role"
                onChange={onRole}
                options={ROLE_OPTIONS}
                placeholder="Mixed"
                value={role === MIXED ? null : (role ?? "p")}
              />
            </Row>
            <CaseTextWrapLines nodes={nodes} />
          </Formatting>
        </>
      }
      title="Text"
    >
      <TextInput
        label="Text"
        multiline
        // A text whose words link or are underlined keeps them on its words (ADR 0009).
        onChange={(v) =>
          setEach("Change text", (node) =>
            node.type === "text" ? asSet(reworded(node, v)) : { text: v }
          )
        }
        {...shownAs(sharedOf(nodes, (n) => n.text))}
      />
      <TextStyleRow
        detaching={detaching}
        named={named}
        nodes={nodes}
        style={style}
        styles={styles}
      />
      <Row fields={["font"]} label="Font">
        {setting("font", "font", "Font")}
      </Row>
      <Row fields={["size", "weight"]} label="">
        {setting("size", "fontSize", "Size", <ALargeSmall />)}
        {setting("weight", "fontWeight", "Weight", <Bold />)}
      </Row>
      <Row fields={["lineHeight", "tracking"]} label="">
        {setting("lineHeight", "leading", "Line height", <UnfoldVertical />)}
        {setting("tracking", "tracking", "Tracking", <UnfoldHorizontal />)}
      </Row>
      <Row fields={["color"]} label="Colour">
        <ColorField
          drawn={inEffect.color}
          field={TOKEN_FIELDS.color}
          nodes={nodes}
          placeholder="Inherited"
        />
      </Row>
      <Row fields={["align"]} label="Align">
        <Segmented
          onChange={(v) => setField(ALIGN, v)}
          options={[
            { label: <AlignLeft />, title: "Start", value: "start" },
            { label: <AlignCenter />, title: "Center", value: "center" },
            { label: <AlignRight />, title: "End", value: "end" },
          ]}
          value={nullIfMixed(sharedField(ALIGN, nodes))}
        />
      </Row>
    </Section>
  );
};
