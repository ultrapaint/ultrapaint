/** The inspector's own fields, and how a change reaches every node it inspects. */
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { Minus, Plus, TriangleAlert } from "lucide-react";
import {
  Children,
  createContext,
  type ReactNode,
  useContext,
  useState,
} from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/cn";
import { CutText } from "../components/cut-text.tsx";
import { RowLabel, useFieldName } from "../components/field-name.tsx";
import { IconButton } from "../components/icon-button.tsx";
import { SidesIcon } from "../components/sides-icon.tsx";
import { ValueField } from "../components/value-field.tsx";
import {
  setField,
  updateSelection,
  updateSelectionWith,
} from "../lib/node-actions.ts";
import { sharedField, type TokenValueField } from "../lib/node-fields.ts";
import {
  MIXED,
  type Shared,
  sharedValue,
  shownAs,
} from "../lib/shared-value.ts";
import {
  type FieldTokenKind,
  Swatch,
  useColorOf,
  useTokenOptions,
} from "../lib/token-options.tsx";

type SetField = (field: string, value: JsonValue) => void;

/**
 * What the inspector shows, as a key: its frame and its nodes. The inspector stays mounted from
 * one selection to the next, its fields updated in place; a draft is the key's it was typed for.
 */
export const InspectedKey = createContext("");

/**
 * A field's draft while it is typed, dropped once the inspector shows other nodes: a change
 * typed and left is committed on blur, which comes before the selection changes.
 */
export const useDraft = <T,>(): readonly [
  T | null,
  (draft: T | null) => void,
] => {
  const key = useContext(InspectedKey);
  const [draft, setDraft] = useState<{
    readonly key: string;
    readonly value: T;
  } | null>(null);
  return [
    draft?.key === key ? draft.value : null,
    (value) => setDraft(value === null ? null : { key, value }),
  ] as const;
};

/**
 * A section of the inspector: its title, an action at the right (add or remove what it holds)
 * and its rows. A section with nothing set is its title and the action that adds it.
 */
export const Section = ({
  action,
  children,
  className,
  title,
}: {
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  title: ReactNode;
}) => (
  <section
    className={cn(
      "flex flex-col gap-2 border-b px-3 pt-2 pb-3 last:border-b-0 has-[>:only-child]:pb-2",
      className
    )}
  >
    {/* A section that holds nothing yet is a step quieter than one with something set. */}
    <div className="flex h-control items-center justify-between gap-2 only:text-muted-foreground">
      <h3 className="min-w-0 truncate font-heading-xxsmall">{title}</h3>
      {action ? (
        <div className="-mr-1 flex shrink-0 items-center gap-0.5">{action}</div>
      ) : null}
    </div>
    {children}
  </section>
);

/**
 * Whether a section shows a field per side: as its toggle was last set for what is inspected, or
 * on its own while the sides differ (`split`).
 */
export const useEachSide = (split: boolean): readonly [boolean, () => void] => {
  const [chosen, choose] = useDraft<boolean>();
  const four = chosen ?? split;
  return [four, () => choose(!four)];
};

/** The toggle that opens a section's fields to one per side, and joins them again. */
export const EachSide = ({
  of,
  on,
  onToggle,
}: {
  /** What the sides are of, which tells a screen reader this toggle from another section's. */
  of: string;
  on: boolean;
  onToggle: () => void;
}) => (
  <IconButton
    aria-pressed={on}
    className="text-muted-foreground aria-pressed:bg-accent aria-pressed:text-foreground"
    label={`Each side of the ${of}`}
    onClick={onToggle}
    size="icon-sm"
    tooltip="Each side"
  >
    <SidesIcon lit="all" />
  </IconButton>
);

/**
 * The fields of the layer inspected that its instance overrides (ADR 0015), with a breakpoint's,
 * and how some of them are given back to the main component; null while what is inspected is no
 * layer of an instance, or one with none.
 */
export interface InstanceOverrideMarks {
  readonly fields: ReadonlySet<string>;
  readonly reset: (fields: readonly string[]) => void;
}

export const InstanceOverrideMarksContext =
  createContext<InstanceOverrideMarks | null>(null);

/**
 * Whether the fields drawn are read-only: a variation's part (ADR 0021), whose fieldset holds back
 * every press. What a field opens elsewhere, a popover, reads it to stay read-only too.
 */
export const ReadOnlyFieldsContext = createContext(false);

/**
 * A mark in the component colour on what this instance overrides of `fields`, which gives them
 * back to the main component when pressed; nothing where it overrides none of them.
 */
export const OverrideMark = ({
  fields,
  label,
}: {
  fields: readonly string[];
  label: string;
}) => {
  const marks = useContext(InstanceOverrideMarksContext);
  const changed = fields.filter((f) => marks?.fields.has(f));
  if (!marks || changed.length === 0) {
    return null;
  }
  return (
    <IconButton
      className="size-4 shrink-0"
      data-overridden={changed.join(" ")}
      onClick={() => marks.reset(changed)}
      size="icon-sm"
      tooltip={`${label}: changed on this instance. Reset to the main component`}
    >
      <span className="size-1.5 rounded-full bg-component" />
    </IconButton>
  );
};

/** A row's two columns: its label's, which gives some of its room in a narrow panel, and its controls'. */
export const ROW_COLUMNS = "grid-cols-[min(72px,31.5%)_minmax(0,1fr)] gap-x-2";

/**
 * A row of a section: its label in a column of its own, muted, and its controls; two fields share
 * the row half and half. A row without a label lines its controls up under the ones above.
 *
 * In a narrow panel the label's column gives some of its room to the controls, and they read how
 * wide theirs is (`@container/fields`) to draw their sides in.
 *
 * For a screen reader the label names the row's field, when it has no name of its own (`RowLabel`);
 * over several, it names their group, and each says which one it is by its own title.
 */
export const Row = ({
  children,
  fields,
  label,
  top = false,
}: {
  children: ReactNode;
  /** The node's fields the row sets, marked where the instance overrides them (ADR 0015). */
  fields?: readonly string[];
  label?: string;
  /** The label on the field's first line, for a field of several lines. */
  top?: boolean;
}) => {
  const several = label && Children.toArray(children).length > 1;
  return (
    <div
      className={cn(
        "grid min-h-control",
        ROW_COLUMNS,
        top ? "items-start" : "items-center"
      )}
    >
      <div
        className={cn("flex min-w-0 items-center gap-0.5", top && "h-control")}
      >
        <CutText className="truncate font-body-small text-muted-foreground">
          {label}
        </CutText>
        {fields ? (
          <OverrideMark fields={fields} label={label || fields.join(", ")} />
        ) : null}
      </div>
      <div
        className="@container/fields flex min-w-0 items-center gap-2"
        {...(several && { "aria-label": label, role: "group" })}
      >
        <RowLabel value={label || undefined}>{children}</RowLabel>
      </div>
    </div>
  );
};

/** Which of a list's rows one is, from 0, and how many are drawn, the one being added included. */
export interface RowPosition {
  readonly index: number;
  readonly of: number;
}

/** What a row of a list calls its field or its button: with its number among several, "Shadow 2". */
export const numbered = (name: string, { index, of }: RowPosition) =>
  of > 1 ? `${name} ${index + 1}` : name;

/** A section's action: a quiet icon, named by its tooltip, or by `label` where several share it. */
export const SectionAction = ({
  children,
  label,
  onClick,
  tooltip,
}: {
  children: ReactNode;
  label?: string;
  onClick: () => void;
  tooltip: string;
}) => (
  <IconButton
    className="text-muted-foreground"
    label={label}
    onClick={onClick}
    size="icon-sm"
    tooltip={tooltip}
  >
    {children}
  </IconButton>
);

/** The + of a section with nothing set, or the − that takes what it holds off. */
export const AddOrRemove = ({
  name,
  onAdd,
  onRemove,
  present,
}: {
  /** What the section holds, in the tooltips: "fill", "border". */
  name: string;
  onAdd: () => void;
  onRemove: () => void;
  /** Whether the nodes have it, or its + was pressed. */
  present: boolean;
}) =>
  present ? (
    <SectionAction onClick={onRemove} tooltip={`Remove ${name}`}>
      <Minus />
    </SectionAction>
  ) : (
    <SectionAction onClick={onAdd} tooltip={`Add ${name}`}>
      <Plus />
    </SectionAction>
  );

/**
 * Whether a section shows the rows of something not set yet, its + pressed: until the inspector
 * shows other nodes.
 */
export const useReveal = (): readonly [boolean, (shown: boolean) => void] => {
  const [shown, setShown] = useDraft<boolean>();
  return [shown === true, (next) => setShown(next ? true : null)] as const;
};

/**
 * What a panel shows while it has nothing to show: a muted icon, what is missing, one sentence on
 * what will be here and how to fill it, and the one action that does.
 */
export const EmptyState = ({
  action,
  children,
  icon,
  title,
}: {
  action?: ReactNode;
  children: ReactNode;
  icon: ReactNode;
  title: string;
}) => (
  <div className="flex h-full min-h-48 flex-col items-center justify-center gap-3 px-6 py-8 text-center">
    <div className="flex flex-col items-center gap-1">
      <span className="mb-1 text-muted-foreground [&_svg]:size-5">{icon}</span>
      <p className="font-body-medium">{title}</p>
      <p className="max-w-60 text-balance font-body-small text-muted-foreground">
        {children}
      </p>
    </div>
    {action}
  </div>
);

/** Sets a field of every node inspected. */
export const set: SetField = (field, value) =>
  updateSelection({ [field]: value }, `Change ${field}`);

/** Sets fields of every node inspected, worked out from each: the rest of its border, its sides. */
export const setEach = (
  label: string,
  setOf: (node: DesignNode) => Record<string, JsonValue>
) => updateSelectionWith(setOf, label);

/** What the nodes have in a field: the value they share, or `MIXED`. */
export const sharedOf = <N extends DesignNode, T extends JsonValue>(
  nodes: readonly N[],
  read: (node: N) => T | undefined
): Shared<T> => sharedValue(nodes.map(read));

/** A choice's value for a segmented control or a select: none pressed when the nodes differ. */
export const nullIfMixed = <T extends JsonValue>(
  shared: Shared<T>
): T | null => (shared === MIXED || shared === undefined ? null : shared);

/** Whether every node is of one type, so that the fields of the type fit them all. */
export const allOf = <T extends DesignNode["type"]>(
  nodes: readonly DesignNode[],
  type: T
): nodes is readonly Extract<DesignNode, { type: T }>[] =>
  nodes.every((n) => n.type === type);

export type Stack = Extract<
  DesignNode,
  { type: "page" | "row" | "column" | "group" }
>;

const isStack = (node: DesignNode): node is Stack =>
  node.type === "page" ||
  node.type === "row" ||
  node.type === "column" ||
  node.type === "group";

export const allStacks = (
  nodes: readonly DesignNode[]
): nodes is readonly Stack[] => nodes.every(isStack);

/** Instances of one component, whose props are the same props. */
export const oneComponent = (
  nodes: readonly DesignNode[]
): nodes is readonly InstanceNode[] => {
  const [first] = nodes;
  return (
    first?.type === "instance" &&
    nodes.every(
      (n) =>
        n.type === "instance" &&
        n.component === first.component &&
        n.from === first.from
    )
  );
};

export const TextInput = ({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
}: {
  /** What a screen reader calls it; the label of its row when left out. */
  label?: string;
  value: string | undefined;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) => {
  const [draft, setDraft] = useDraft<string>();
  const name = useFieldName(label);
  const commit = () => {
    if (draft !== null && draft !== (value ?? "")) {
      onChange(draft);
    }
    setDraft(null);
  };
  const common = {
    "aria-label": name,
    onBlur: commit,
    placeholder,
    value: draft ?? value ?? "",
  };
  return multiline ? (
    <Textarea
      {...common}
      className="min-h-16 resize-none"
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          (e.target as HTMLTextAreaElement).blur();
        }
      }}
    />
  ) : (
    <Input
      {...common}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
};

/** A line under a section's fields about why what they say is not what is drawn. */
export const Warning = ({ children }: { children: ReactNode }) => (
  <p className="flex gap-1.5 font-body-small text-muted-foreground [&_svg]:mt-0.5 [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-warning">
    <TriangleAlert />
    <span>{children}</span>
  </p>
);

export const TokenField = ({
  kind,
  value,
  placeholder,
  numeric = true,
  onChange,
  className,
  leading,
  name,
  byName,
  title,
}: {
  kind: FieldTokenKind;
  value: JsonValue | undefined;
  placeholder?: string;
  numeric?: boolean;
  onChange: (value: JsonValue) => void;
  className?: string;
  /** What leads the field inside it: the icon that names a field drawn without a label. */
  leading?: ReactNode;
  /** What a screen reader calls it, where the title says more than its name. */
  name?: string;
  /** Its value is picked by name, not typed: its chevron shows at rest. */
  byName?: boolean;
  /** Its tooltip, and what a screen reader calls it unless `name` says it. */
  title?: string;
}) => {
  const options = useTokenOptions(kind);
  return (
    <ValueField
      accept={(q) => !numeric || CSS.supports("width", q)}
      byName={byName}
      className={className}
      kind={kind}
      leading={leading}
      name={name}
      onChange={onChange}
      options={options}
      placeholder={placeholder ?? "Default"}
      title={title}
      value={value}
    />
  );
};

/** A field of the table both the inspector and the toolbar edit, as the inspector draws it. */
export const NodeValueField = ({
  accept,
  autoOpen,
  field,
  leading,
  nodes,
  placeholder,
}: {
  accept?: (query: string) => boolean;
  autoOpen?: boolean;
  field: TokenValueField;
  leading?: ReactNode;
  nodes: readonly DesignNode[];
  placeholder?: string;
}) => {
  const options = useTokenOptions(field.options);
  return (
    <ValueField
      accept={accept}
      autoOpen={autoOpen}
      colors={field.colors}
      kind={field.options}
      leading={leading}
      live
      onChange={(v) => setField(field, v)}
      options={options}
      {...shownAs(sharedField(field, nodes), placeholder)}
    />
  );
};

export const ColorField = ({
  autoOpen,
  drawn,
  field,
  nodes,
  placeholder,
}: {
  autoOpen?: boolean;
  /** The colour in effect while none is set, which the swatch shows. */
  drawn?: string | undefined;
  field: TokenValueField;
  nodes: readonly DesignNode[];
  placeholder?: string;
}) => {
  const shared = sharedField(field, nodes);
  const color = useColorOf(shared === MIXED ? undefined : shared);
  const shown = shared === undefined ? drawn : color;
  return (
    <NodeValueField
      accept={(q) => CSS.supports("color", q)}
      autoOpen={autoOpen}
      field={field}
      leading={<Swatch color={shown} />}
      nodes={nodes}
      placeholder={placeholder ?? "None"}
    />
  );
};
