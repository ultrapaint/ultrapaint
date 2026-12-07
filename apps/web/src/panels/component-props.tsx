import type { JsonValue } from "@ultrapaint/contracts/base";
import {
  type ComponentMeta,
  metaOf,
  type PropMeta,
  typeText,
} from "@ultrapaint/contracts/catalogue";
import type { InstanceNode } from "@ultrapaint/contracts/document";
import type * as React from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { OptionSelect } from "../components/option-select.tsx";
import { useComponents } from "../state/components.ts";
import { Row, Section, useDraft } from "./inspector-fields.tsx";

const NONE: ReadonlySet<string> = new Set();

/** The catalogue's entry for an instance. */
const useComponentMeta = (node: InstanceNode) =>
  useComponents((s) => metaOf(s.catalogue, node));

/**
 * Editable props of an instance. The catalogue says what the component takes and of which
 * types; what the node sets that the catalogue does not know is listed too, as it is.
 * For several instances of one component, `node` holds the props they share and `mixed` names
 * the ones they set differently, which read as mixed until one value is set on all of them.
 */
export const ComponentProps = ({
  children,
  node,
  mixed = NONE,
  onSet,
  title,
}: {
  /** Rows before the props: the instance's text. */
  children?: React.ReactNode;
  node: InstanceNode;
  mixed?: ReadonlySet<string>;
  onSet: (name: string, value: JsonValue) => void;
  title: React.ReactNode;
}) => {
  const meta: ComponentMeta | undefined = useComponentMeta(node);
  const props = node.props ?? {};
  const names = new Set<string>();
  for (const p of meta?.props ?? []) {
    names.add(p.name);
  }
  for (const k of [...Object.keys(props), ...mixed]) {
    names.add(k);
  }
  if (names.size === 0 && !children) {
    return null;
  }
  return (
    <Section title={title}>
      {children}
      {[...names].map((name) => {
        const propMeta = meta?.props.find((p) => p.name === name);
        const value: JsonValue = props[name] ?? null;
        return (
          <Row fields={[`props.${name}`]} key={name} label={name}>
            <PropControl
              meta={propMeta}
              mixed={mixed.has(name)}
              name={name}
              onSet={onSet}
              value={value}
            />
          </Row>
        );
      })}
    </Section>
  );
};

type SetProp = (name: string, value: JsonValue) => void;

/** What a control shows for a prop the instances set differently. */
const MIXED = "Mixed";

/** What a control shows while nothing is set: mixed, or the default the component falls to. */
const placeholderOf = (
  mixed: boolean,
  meta: PropMeta | undefined,
  show: (value: unknown) => string
) => {
  if (mixed) {
    return MIXED;
  }
  return meta?.defaultValue === undefined
    ? "Default"
    : `Default (${show(meta.defaultValue)})`;
};

/** Commits a field on Enter, as leaving it does. */
export const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "Enter") {
    (e.target as HTMLInputElement).blur();
  }
};

const BooleanControl = ({
  name,
  value,
  mixed,
  onSet,
}: {
  name: string;
  value: JsonValue;
  mixed: boolean;
  onSet: SetProp;
}) => {
  const onCheckedChange = (checked: boolean) =>
    onSet(name, checked ? true : null);
  return (
    <>
      <Switch
        aria-label={name}
        checked={value === true}
        onCheckedChange={onCheckedChange}
      />
      {mixed ? (
        <span className="font-body-small text-muted-foreground">{MIXED}</span>
      ) : null}
    </>
  );
};

const EnumControl = ({
  name,
  meta,
  value,
  mixed,
  members,
  onSet,
}: {
  name: string;
  meta?: PropMeta;
  value: JsonValue;
  mixed: boolean;
  members: readonly string[];
  onSet: SetProp;
}) => {
  const onChange = (v: string) => onSet(name, v === "__unset" ? null : v);
  return (
    <OptionSelect
      onChange={onChange}
      options={[
        ...members.map((m) => ({ label: m, value: m })),
        { label: "Default", value: "__unset" },
      ]}
      placeholder={placeholderOf(mixed, meta, String)}
      value={typeof value === "string" ? value : null}
    />
  );
};

const NumberControl = ({
  name,
  value,
  mixed,
  onSet,
}: {
  name: string;
  value: JsonValue;
  mixed: boolean;
  onSet: SetProp;
}) => {
  const [draft, setDraft] = useDraft<string>();
  const onBlur = () => {
    if (draft === null) {
      return;
    }
    const n = Number(draft);
    setDraft(null);
    if (draft === "") {
      onSet(name, null);
    } else if (Number.isFinite(n)) {
      onSet(name, n);
    }
  };
  const onChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft(e.target.value);
  return (
    <Input
      aria-label={name}
      className="font-body tabular-nums"
      onBlur={onBlur}
      onChange={onChange}
      onKeyDown={blurOnEnter}
      placeholder={mixed ? MIXED : undefined}
      type="number"
      value={draft ?? (typeof value === "number" ? String(value) : "")}
    />
  );
};

const TextControl = ({
  name,
  meta,
  value,
  mixed,
  onSet,
}: {
  name: string;
  meta?: PropMeta;
  value: JsonValue;
  mixed: boolean;
  onSet: SetProp;
}) => {
  const [draft, setDraft] = useDraft<string>();
  const onBlur = () => {
    if (draft === null) {
      return;
    }
    setDraft(null);
    onSet(name, draft === "" ? null : draft);
  };
  const onChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft(e.target.value);
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      (e.target as HTMLInputElement).blur();
    }
    if (e.key === "Escape") {
      setDraft(null);
    }
  };
  return (
    <Input
      aria-label={name}
      className="font-body"
      onBlur={onBlur}
      onChange={onChange}
      onKeyDown={onKeyDown}
      placeholder={mixed ? MIXED : String(meta?.defaultValue ?? "")}
      value={draft ?? (typeof value === "string" ? value : "")}
    />
  );
};

/** Labels typed between commas, as a list prop's string is read: each trimmed, none empty. */
const splitLabels = (typed: string): string[] =>
  typed
    .split(",")
    .map((label) => label.trim())
    .filter((label) => label !== "");

/**
 * The labels of a list prop a field can show and write back as they are: its items' labels, or
 * null for a list it cannot say as labels between commas (an item with a picture, a label with a
 * comma in it, a value that is no list), which is shown as it is.
 */
const labelsOf = (value: JsonValue): string[] | null => {
  if (value === null) {
    return [];
  }
  if (typeof value === "string") {
    return splitLabels(value);
  }
  if (!Array.isArray(value)) {
    return null;
  }
  const labels = value.map((item) => {
    if (typeof item === "string") {
      return item;
    }
    const labelOnly =
      typeof item === "object" &&
      item !== null &&
      !Array.isArray(item) &&
      typeof item.label === "string" &&
      Object.keys(item).every((key) => key === "label");
    return labelOnly ? (item.label as string) : null;
  });
  return labels.every((label) => label !== null && !label.includes(","))
    ? (labels as string[])
    : null;
};

/** A list of labels, a Select's or a RadioGroup's items, typed between commas. */
const ListControl = ({
  name,
  labels,
  mixed,
  onSet,
}: {
  name: string;
  labels: readonly string[];
  mixed: boolean;
  onSet: SetProp;
}) => {
  const [draft, setDraft] = useDraft<string>();
  const onBlur = () => {
    if (draft === null) {
      return;
    }
    setDraft(null);
    const typed = splitLabels(draft);
    onSet(name, typed.length === 0 ? null : typed);
  };
  const onChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft(e.target.value);
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    blurOnEnter(e);
    if (e.key === "Escape") {
      setDraft(null);
    }
  };
  return (
    <Input
      aria-label={name}
      className="font-body"
      onBlur={onBlur}
      onChange={onChange}
      onKeyDown={onKeyDown}
      placeholder={mixed ? MIXED : "Separated by commas"}
      value={draft ?? labels.join(", ")}
    />
  );
};

/** A prop's control, by its type; one the catalogue does not declare shown as it is. */
const PropControl = ({
  name,
  meta,
  value,
  mixed,
  onSet,
}: {
  name: string;
  meta?: PropMeta;
  value: JsonValue;
  mixed: boolean;
  onSet: SetProp;
}) => {
  const kind = meta?.type.kind;
  const members = meta?.type.members;

  if (kind === "boolean") {
    return (
      <BooleanControl mixed={mixed} name={name} onSet={onSet} value={value} />
    );
  }
  if (kind === "enum" && members && members.length > 0) {
    return (
      <EnumControl
        members={members}
        meta={meta}
        mixed={mixed}
        name={name}
        onSet={onSet}
        value={value}
      />
    );
  }
  if (kind === "number") {
    return (
      <NumberControl mixed={mixed} name={name} onSet={onSet} value={value} />
    );
  }
  const labels = kind === "list" ? labelsOf(value) : null;
  if (labels) {
    return (
      <ListControl
        labels={mixed ? [] : labels}
        mixed={mixed}
        name={name}
        onSet={onSet}
      />
    );
  }
  if (kind !== "string") {
    let shown = value === null ? (kind ?? "") : JSON.stringify(value);
    if (mixed) {
      shown = MIXED;
    }
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span className="truncate font-body-small text-muted-foreground" />
          }
        >
          {shown}
        </TooltipTrigger>
        {meta ? <TooltipContent>{typeText(meta.type)}</TooltipContent> : null}
      </Tooltip>
    );
  }
  return (
    <TextControl
      meta={meta}
      mixed={mixed}
      name={name}
      onSet={onSet}
      value={value}
    />
  );
};
