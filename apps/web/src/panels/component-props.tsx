import type { JsonValue } from "@ultrapaint/contracts/base";
import {
  type ComponentMeta,
  metaOf,
  type PropMeta,
  typeText,
} from "@ultrapaint/contracts/catalogue";
import type { InstanceNode } from "@ultrapaint/contracts/document";
import { ChevronDown } from "lucide-react";
import type * as React from "react";
import { useContext, useRef } from "react";
import { Input } from "@/components/ui/input";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuTrigger,
} from "@/components/ui/menu";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { CutText } from "../components/cut-text.tsx";
import { NumberField } from "../components/number-field.tsx";
import { OptionSelect, selectTriggerClass } from "../components/ui/select.tsx";
import {
  chosenChange,
  chosenOf,
  listChange,
  listOf,
  type Props,
  type PropsChange,
} from "../lib/list-edits.ts";
import { useComponents } from "../state/components.ts";
import { InspectedKey, Row, Section, useDraft } from "./inspector-fields.tsx";
import { ListRows } from "./list-items.tsx";

const NONE: ReadonlySet<string> = new Set();

/** The catalogue's entry for an instance. */
const useComponentMeta = (node: InstanceNode) =>
  useComponents((s) => metaOf(s.catalogue, node));

/** Props set that the documents do not have yet, for the nodes inspected under `key`. */
interface Unsaved {
  readonly key: string;
  props: Props;
  waiting: number;
}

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
  /** Sets props of each instance, worked out from its own; resolves once they are set. */
  onSet: (change: PropsChange) => Promise<unknown>;
  title: React.ReactNode;
}) => {
  const meta: ComponentMeta | undefined = useComponentMeta(node);
  const key = useContext(InspectedKey);
  const [ahead, setAhead] = useDraft<Props>();
  const unsaved = useRef<Unsaved | null>(null);
  // An edit shows at once: the next one is made on what it left, before the documents have it.
  const props: Props = { ...node.props, ...ahead };
  const change = (made: PropsChange) => {
    const mine =
      unsaved.current?.key === key
        ? unsaved.current
        : { key, props: {}, waiting: 0 };
    const now = made({ ...node.props, ...mine.props });
    if (Object.keys(now).length === 0) {
      return;
    }
    const setting = onSet(made);
    unsaved.current = mine;
    mine.waiting += 1;
    mine.props = { ...mine.props, ...now };
    setAhead(mine.props);
    const landed = () => {
      mine.waiting -= 1;
      if (mine.waiting === 0 && unsaved.current === mine) {
        unsaved.current = null;
        setAhead(null);
      }
    };
    setting.then(landed, landed);
  };
  const set: SetProp = (name, value) => change(() => ({ [name]: value }));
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
        const list = propMeta?.type.kind === "list" ? listOf(value) : null;
        const metas = meta?.props ?? [];
        // Lists several instances have differently are not to be edited over.
        if (list && mixed.has(name)) {
          return (
            <Row fields={[`props.${name}`]} key={name} label={name}>
              <span className="font-body-small text-muted-foreground">
                {MIXED}
              </span>
            </Row>
          );
        }
        if (list && propMeta?.names) {
          return (
            <Row fields={[`props.${name}`]} key={name} label={name}>
              <ChosenControl
                {...chosenOf(metas, name, props)}
                name={name}
                onPick={(choice) => change(chosenChange(metas, name, choice))}
              />
            </Row>
          );
        }
        if (list) {
          return (
            <ListRows
              fields={[`props.${name}`]}
              form={propMeta?.form}
              items={list}
              key={name}
              label={name}
              onEdit={(edit) => change(listChange(metas, name, edit))}
            />
          );
        }
        return (
          <Row fields={[`props.${name}`]} key={name} label={name}>
            <PropControl
              meta={propMeta}
              mixed={mixed.has(name)}
              name={name}
              onSet={set}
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
      aria-label={name}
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

/** A prop's number, kept with the decimals it is typed with; emptied, the prop is unset. */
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
}) => (
  <NumberField
    onCommit={(next) => onSet(name, next ?? null)}
    optional
    placeholder={mixed ? MIXED : undefined}
    precision={0.000_001}
    title={name}
    value={typeof value === "number" ? value : undefined}
  />
);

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
      onBlur={onBlur}
      onChange={onChange}
      onKeyDown={onKeyDown}
      placeholder={mixed ? MIXED : String(meta?.defaultValue ?? "")}
      value={draft ?? (typeof value === "string" ? value : "")}
    />
  );
};

/** The items a list prop names, picked from those the component has. */
const ChosenControl = ({
  alone,
  choices,
  chosen,
  isChosen,
  name,
  onPick,
}: ReturnType<typeof chosenOf> & {
  name: string;
  onPick: (choice: string) => void;
}) => {
  const shown = chosen.join(", ") || "None";
  return (
    <Menu>
      <MenuTrigger
        aria-label={`${name}: ${shown}`}
        className={cn(selectTriggerClass, "w-full min-w-0")}
        data-placeholder={chosen.length === 0 ? "" : undefined}
        data-size="default"
        disabled={choices.length === 0}
      >
        <CutText className="truncate">{shown}</CutText>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </MenuTrigger>
      <MenuContent align="start">
        {choices.map((choice) => (
          <MenuCheckboxItem
            checked={isChosen(choice)}
            closeOnSelect={alone}
            key={choice}
            onCheckedChange={() => onPick(choice)}
          >
            <CutText className="truncate">{choice}</CutText>
          </MenuCheckboxItem>
        ))}
      </MenuContent>
    </Menu>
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
