/**
 * A list prop in the inspector (ADR 0015), a Select's or a Menubar's items: a field each, one under
 * another, renamed where it is, dragged or moved by keys, added and taken out. A list where a
 * component has them holds headings and separators among its items too.
 */
import { announce } from "@ui-sdk/core";
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { ItemDetail, ListForm } from "@ultrapaint/contracts/catalogue";
import {
  detailsOf,
  type ItemKind,
  kindOf,
  SEPARATOR,
} from "@ultrapaint/system-components/list-items";
import { GripVertical, Minus, Plus, SlidersHorizontal, X } from "lucide-react";
import {
  type ClipboardEvent,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  type LandingStore,
  landingClass,
  useLandingOn,
  useRowDrag,
} from "@/components/ui/row-drag";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  useVirtualRows,
  type VirtualRow,
  VirtualRows,
} from "@/components/ui/virtual-rows";
import { cn } from "@/lib/cn";
import { CutText } from "../components/cut-text.tsx";
import { IconButton } from "../components/icon-button.tsx";
import { LinkField } from "../components/link-field.tsx";
import { NumberField } from "../components/number-field.tsx";
import {
  added,
  detailed,
  detailOf,
  headingOf,
  type ListEdit,
  labelsIn,
  moved,
  type Placed,
  removed,
  renamed,
  replaced,
  shownLabel,
  stepFrom,
} from "../lib/list-edits.ts";
import { isComposing } from "../state/send-key.ts";
import {
  ReadOnlyFieldsContext,
  Row,
  TextInput,
  useDraft,
} from "./inspector-fields.tsx";

/** A field and the gap under it, the same between any two rows of the inspector. */
const ROW = 34;
/** Room above the first field for its ring. */
const PAD = 2;
/** The key of the field a new item is typed in. */
const NEW = "new";

const KIND: Readonly<Record<ItemKind, string>> = {
  heading: "heading",
  item: "item",
  separator: "separator",
};

/** An item being typed that the list does not have yet, and the gap it goes in. */
interface Adding {
  readonly gap: number;
  readonly kind: ItemKind;
}

/** A key for each item of the list, its own wherever the edits made here put it, and the next to give. */
interface Keys {
  readonly list: readonly string[];
  readonly next: number;
}

/** The keys for a list of this length: one changed elsewhere, by an undo, has them by place. */
const keysFor = (keys: Keys, count: number): Keys => {
  const more = Math.max(0, count - keys.list.length);
  return {
    list: [
      ...keys.list.slice(0, count),
      ...Array.from({ length: more }, (_, i) => String(keys.next + i)),
    ],
    next: keys.next + more,
  };
};

const keysAfter = (keys: Keys, placed: readonly Placed[]): Keys => {
  let { next } = keys;
  const list = placed.map(({ from }) => {
    const own = from === null ? undefined : keys.list[from];
    if (own !== undefined) {
      return own;
    }
    next += 1;
    return String(next - 1);
  });
  return { list, next };
};

const field = "[data-item-field]";

/**
 * The labels a paste makes of a field: one a line, with what it had around the caret, or one
 * between each comma where the paste is all the field will have. Null for text like any other.
 */
const pastedLabels = (e: ClipboardEvent<HTMLInputElement>) => {
  const text = e.clipboardData.getData("text/plain");
  const { selectionEnd, selectionStart, value } = e.currentTarget;
  const before = value.slice(0, selectionStart ?? 0);
  const after = value.slice(selectionEnd ?? value.length);
  if (!(before || after) || text.trim().includes("\n")) {
    const labels = labelsIn(before + text + after);
    return labels.length > 1 ? labels : null;
  }
  return null;
};

export const ListRows = ({
  fields,
  items,
  label,
  onEdit,
  form,
}: {
  /** The node's fields it sets, marked where the instance overrides them (ADR 0015). */
  fields: readonly string[];
  items: readonly JsonValue[];
  label: string;
  onEdit: (edit: ListEdit) => void;
  form?: ListForm;
}) => {
  const readOnly = useContext(ReadOnlyFieldsContext);
  const [adding, setAdding] = useDraft<Adding>();
  const [made, setMade] = useState<Keys>({ list: [], next: 0 });
  const keys =
    made.list.length === items.length ? made : keysFor(made, items.length);
  if (keys !== made) {
    setMade(keys);
  }
  /** The item whose details are open. */
  const [opened, setOpened] = useDraft<string>();
  /** The row Tab reaches; the arrows go from it to the others. */
  const [current, setCurrent] = useState<string | null>(null);
  /** The item, or the new one's field, the focus is to go to. */
  const [asked, ask] = useState<{ readonly at: number | typeof NEW } | null>(
    null
  );
  const answered = useRef(asked);
  const scroller = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const rows: readonly VirtualRow[] = (
    adding ? keys.list.toSpliced(adding.gap, 0, NEW) : keys.list
  ).map((key) => ({ key, size: ROW }));
  const tabStop = rows.some(({ key }) => key === current)
    ? current
    : (rows[0]?.key ?? null);
  const askedKey =
    asked?.at === NEW ? NEW : (keys.list[asked?.at ?? -1] ?? null);
  const list = useVirtualRows({
    keep: () => [tabStop, askedKey, opened],
    padding: PAD,
    rows,
  });

  // The row asked for has the focus once it is drawn; the button that adds one when none is left.
  useEffect(() => {
    if (!asked || asked === answered.current) {
      return;
    }
    answered.current = asked;
    if (askedKey === null) {
      addButton.current?.focus();
      return;
    }
    list.scrollTo(askedKey);
    scroller.current
      ?.querySelector<HTMLElement>(`[data-row="${askedKey}"] ${field}`)
      ?.focus();
  });
  const goTo = (at: number, count = items.length) =>
    ask({ at: Math.min(at, count - 1) });
  const edit = (change: ListEdit) => {
    const placed = change(items, form);
    setMade((was) => keysAfter(keysFor(was, items.length), placed));
    onEdit(change);
    return placed;
  };

  const startAt = (gap: number, kind: ItemKind = "item") => {
    if (kind === "separator") {
      goTo(gap, edit(added(gap, [SEPARATOR])).length);
      return;
    }
    setAdding({ gap, kind });
    ask({ at: NEW });
  };
  /** Of several pasted into a new heading, the first is the heading. */
  const add = (
    gap: number,
    [first = "", ...rest]: readonly string[],
    kind: ItemKind
  ) =>
    edit(added(gap, [kind === "heading" ? headingOf(first) : first, ...rest]));
  const remove = (at: number) => goTo(at, edit(removed(at)).length);
  const move = (at: number, gap: number) => {
    const next = edit(moved(at, gap));
    const to = next.findIndex(({ from }) => from === at);
    if (to !== at) {
      announce(`Moved to ${to + 1} of ${next.length}`);
    }
    goTo(to);
  };

  const { landings, onPointerDown } = useRowDrag({
    canDrag: (key) => key !== NEW && !readOnly,
    onDrop: (dragged, over, position) =>
      move(
        keys.list.indexOf(dragged),
        keys.list.indexOf(over) + (position === "after" ? 1 : 0)
      ),
    positionAt: (dragged, over, y) => {
      if (dragged === over || over === NEW) {
        return null;
      }
      return y < 0.5 ? "before" : "after";
    },
  });

  /** The keys of a row: the arrows walk the list, and with ⌥ take the item along. */
  const onKeyDown = (e: KeyboardEvent<HTMLElement>, key: string) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key] as 1 | -1 | undefined;
    if (!step || isComposing(e) || e.ctrlKey || e.metaKey || e.shiftKey) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (!e.altKey) {
      const next = rows[rows.findIndex((row) => row.key === key) + step]?.key;
      if (next) {
        ask({ at: next === NEW ? NEW : keys.list.indexOf(next) });
      }
      return;
    }
    if (key !== NEW) {
      const at = keys.list.indexOf(key);
      move(at, stepFrom(items, at, step, form));
    }
  };

  const drawn = (index: number) => {
    const key = rows[index]?.key ?? NEW;
    const tab = key === tabStop;
    if (key === NEW) {
      const { gap, kind } = adding ?? { gap: items.length, kind: "item" };
      return (
        <ItemRow
          landings={landings}
          onFocus={() => setCurrent(key)}
          onKeyDown={onKeyDown}
          rowKey={key}
        >
          <NewItem
            kind={kind}
            label={`New ${KIND[kind]}, ${label}`}
            onAdd={(labels, more) => {
              add(gap, labels, kind);
              setAdding(
                more ? { gap: gap + labels.length, kind: "item" } : null
              );
            }}
            onDrop={(byKey) => {
              setAdding(null);
              if (byKey) {
                goTo(Math.max(0, gap - 1));
              }
            }}
          />
        </ItemRow>
      );
    }
    const at = keys.list.indexOf(key);
    const item = items[at] ?? "";
    const kind = kindOf(item, form);
    const name = `${label} ${at + 1}`;
    const details = detailsOf(items, at, form);
    const shown = shownLabel(item, form);
    return (
      <ItemRow
        actions={
          <IconButton
            className="text-muted-foreground"
            onClick={() => remove(at)}
            size="icon-xs"
            tabIndex={tab ? 0 : -1}
            tooltip={`Remove ${KIND[kind]}`}
          >
            <Minus />
          </IconButton>
        }
        details={
          details.length > 0 ? (
            <ItemDetails
              details={details}
              item={item}
              name={name}
              onOpenChange={(open) => setOpened(open ? key : null)}
              onSay={(detail, said) => edit(detailed(at, detail, said, shown))}
              open={opened === key}
              tab={tab}
            />
          ) : null
        }
        holdsDetails={details.some((detail) => detailOf(item, detail) !== null)}
        landings={landings}
        movable={!readOnly}
        onFocus={() => setCurrent(key)}
        onKeyDown={onKeyDown}
        open={opened === key}
        rowKey={key}
      >
        {kind === "separator" ? (
          <SeparatorItem
            label={`Separator, ${name}`}
            onAddAfter={() => startAt(at + 1)}
            onRemove={() => remove(at)}
            tab={tab}
          />
        ) : (
          <ItemField
            kind={kind}
            label={kind === "heading" ? `Heading, ${name}` : name}
            onAddAfter={() => startAt(at + 1)}
            onPaste={(labels) => edit(replaced(at, labels))}
            onRename={(text, was) => edit(renamed(at, text, was))}
            shown={shown}
            tab={tab}
          />
        )}
      </ItemRow>
    );
  };

  return (
    <div className="flex flex-col">
      <Row fields={fields} label={label}>
        <AddItem
          className="ml-auto"
          label={label}
          onAdd={(kind) => startAt(items.length, kind)}
          parts={form?.parts ?? []}
          ref={addButton}
        />
      </Row>
      {rows.length > 0 ? (
        // biome-ignore lint/a11y/useSemanticElements: a fieldset would hold back a drag of its rows
        <div
          aria-label={label}
          className="-mx-3 max-h-64 overflow-y-auto overscroll-contain px-3"
          onPointerDown={onPointerDown}
          ref={(el) => {
            scroller.current = el;
            return list.connect(el);
          }}
          role="group"
        >
          <VirtualRows list={list}>{drawn}</VirtualRows>
        </div>
      ) : null}
    </div>
  );
};

/** What adds an item, which asks for its kind where the list has more than items. */
const AddItem = ({
  className,
  label,
  onAdd,
  parts,
  ref,
}: {
  className: string;
  label: string;
  onAdd: (kind: ItemKind) => void;
  parts: NonNullable<ListForm["parts"]>;
  ref: React.Ref<HTMLButtonElement>;
}) => {
  const button = {
    className: cn("text-muted-foreground", className),
    label: `Add to ${label}`,
    ref,
    size: "icon-sm",
    tooltip: "Add item",
  } as const;
  if (parts.length === 0) {
    return (
      <IconButton {...button} onClick={() => onAdd("item")}>
        <Plus />
      </IconButton>
    );
  }
  return (
    <Menu>
      <MenuTrigger
        render={
          <IconButton {...button}>
            <Plus />
          </IconButton>
        }
      />
      <MenuContent align="end" finalFocus="none">
        {(["item", ...parts] as const).map((kind) => (
          <MenuItem key={kind} onSelect={() => onAdd(kind)}>
            {KIND[kind].charAt(0).toUpperCase() + KIND[kind].slice(1)}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
};

const DETAIL: Readonly<Record<ItemDetail, string>> = {
  description: "Description",
  duration: "Duration",
  href: "Goes to",
  shortcut: "Keys",
  start: "Start",
  time: "Time",
};

/** What one item says besides its label, each thing in the field the inspector has for its kind. */
const DetailField = ({
  detail,
  onSay,
  said,
}: {
  detail: ItemDetail;
  onSay: (said: string | number | null) => void;
  said: JsonValue;
}) => {
  const label = DETAIL[detail];
  if (detail === "href") {
    return (
      <LinkField
        address
        link={typeof said === "string" ? said : undefined}
        onChange={onSay}
      />
    );
  }
  if (detail === "start" || detail === "duration") {
    return (
      <NumberField
        min={detail === "duration" ? 0 : undefined}
        onCommit={(next) => onSay(next ?? null)}
        optional
        precision={0.000_001}
        step={10}
        suffix="ms"
        title={label}
        value={typeof said === "number" ? said : undefined}
      />
    );
  }
  return (
    <TextInput
      label={label}
      multiline={detail === "description"}
      onChange={(text) => onSay(text.trim() || null)}
      value={
        typeof said === "string" || typeof said === "number"
          ? String(said)
          : undefined
      }
    />
  );
};

/** An item's details, in a popover beside the list drawn as the inspector's own rows. */
const ItemDetails = ({
  details,
  item,
  name,
  onOpenChange,
  onSay,
  open,
  tab,
}: {
  details: readonly ItemDetail[];
  item: JsonValue;
  /** What the item's field is named: two items can say the same. */
  name: string;
  onOpenChange: (open: boolean) => void;
  onSay: (detail: ItemDetail, said: string | number | null) => void;
  open: boolean;
  tab: boolean;
}) => {
  const [button, setButton] = useState<HTMLElement | null>(null);
  return (
    <Popover onOpenChange={onOpenChange} open={open}>
      <PopoverTrigger
        render={
          <IconButton
            className="text-muted-foreground"
            label={`Details of ${name}`}
            ref={setButton}
            size="icon-xs"
            tabIndex={tab ? 0 : -1}
            tooltip="Details"
          />
        }
      >
        <SlidersHorizontal />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        anchor={button?.closest<HTMLElement>("[data-row]") ?? undefined}
        className="gap-2"
        initialFocus="input, textarea"
        side="left"
      >
        <PopoverHeader className="flex-row items-center justify-between gap-2">
          <PopoverTitle className="min-w-0 font-heading-xsmall">
            <CutText className="truncate">{shownLabel(item)}</CutText>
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
        <div className="flex min-w-0 flex-col gap-1">
          {details.map((detail) => (
            <Row
              key={detail}
              label={DETAIL[detail]}
              top={detail === "description" || detail === "href"}
            >
              <DetailField
                detail={detail}
                onSay={(said) => onSay(detail, said)}
                said={detailOf(item, detail)}
              />
            </Row>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
};

/**
 * A row of the list: its field, what moves it in the gutter, and its actions, there once it is
 * reached. What opens its details stays where it says any.
 */
const ItemRow = ({
  actions,
  children,
  details,
  holdsDetails = false,
  landings,
  movable = false,
  onFocus,
  onKeyDown,
  open = false,
  rowKey,
}: {
  actions?: ReactNode;
  children: ReactNode;
  details?: ReactNode;
  holdsDetails?: boolean;
  landings: LandingStore;
  movable?: boolean;
  onFocus: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>, key: string) => void;
  /** Its details are open: it is reached while the pointer and the focus are in them. */
  open?: boolean;
  rowKey: string;
}) => {
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const landing = useLandingOn(landings, rowKey);
  const reached = pointed || focused || open;
  const drawsDetails = Boolean(details) && (reached || holdsDetails);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: its field and buttons are the controls, whose keys come up here
    <div
      className="group/item relative -ml-3 flex h-control items-center pl-3"
      data-details={drawsDetails || undefined}
      data-reached={(reached && actions !== undefined) || undefined}
      data-row={rowKey}
      onBlur={(e: FocusEvent) =>
        setFocused(e.currentTarget.contains(e.relatedTarget))
      }
      onFocus={() => {
        setFocused(true);
        onFocus();
      }}
      onKeyDown={(e) => {
        // A key pressed in the item's details, which are drawn elsewhere, comes up here too.
        if (e.currentTarget.contains(e.target as Node)) {
          onKeyDown(e, rowKey);
        }
      }}
      onPointerEnter={() => setPointed(true)}
      onPointerLeave={() => setPointed(false)}
      role="presentation"
    >
      {reached && movable ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <span className="absolute inset-y-0 left-0 flex w-3 cursor-grab items-center justify-center text-muted-foreground" />
            }
          >
            <GripVertical aria-hidden className="size-3" />
          </TooltipTrigger>
          <TooltipContent side="left">Drag to reorder, or ⌥↑ ⌥↓</TooltipContent>
        </Tooltip>
      ) : null}
      {children}
      <div className="absolute inset-y-0 right-1 flex items-center">
        {reached ? actions : null}
        {drawsDetails ? details : null}
      </div>
      {landing ? (
        <span
          className={cn(
            "pointer-events-none absolute inset-y-0 right-0 left-3",
            landingClass[landing]
          )}
        />
      ) : null}
    </div>
  );
};

/** What a field leaves at its end for the buttons drawn over it. */
const actionsRoom =
  "group-data-details/item:pr-7 group-data-reached/item:pr-7 group-data-details/item:group-data-reached/item:pr-13";

const ItemField = ({
  kind,
  label,
  onAddAfter,
  onPaste,
  onRename,
  shown,
  tab,
}: {
  kind: ItemKind;
  label: string;
  onAddAfter: () => void;
  onPaste: (labels: readonly string[]) => void;
  /** `was` is what it said when it was typed over, should the list change meanwhile. */
  onRename: (text: string, was: string) => void;
  shown: string;
  tab: boolean;
}) => {
  const [draft, setDraft] = useDraft<{ text: string; was: string }>();
  const keep = () => {
    const text = draft?.text.trim();
    setDraft(null);
    if (draft && text && text !== draft.was) {
      onRename(text, draft.was);
    }
  };
  return (
    <Input
      aria-label={label}
      className={cn(actionsRoom, kind === "heading" && "font-control")}
      data-item-field
      onBlur={keep}
      onChange={(e) =>
        setDraft({ text: e.target.value, was: draft?.was ?? shown })
      }
      onKeyDown={(e) => {
        if (isComposing(e)) {
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          keep();
          onAddAfter();
        }
        if (e.key === "Escape") {
          setDraft(null);
        }
        if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
          keep();
        }
      }}
      onPaste={(e) => {
        const labels = pastedLabels(e);
        if (labels) {
          e.preventDefault();
          setDraft(null);
          onPaste(labels);
        }
      }}
      tabIndex={tab ? 0 : -1}
      value={draft?.text ?? shown}
    />
  );
};

/** The field of an item the list does not have until something is typed in it. */
const NewItem = ({
  kind,
  label,
  onAdd,
  onDrop,
}: {
  kind: ItemKind;
  label: string;
  /** `more`: another is to be typed after it. */
  onAdd: (labels: readonly string[], more: boolean) => void;
  onDrop: (byKey: boolean) => void;
}) => {
  const [text, setText] = useState("");
  const typed = text.trim();
  const keep = (more: boolean) => {
    setText("");
    if (typed) {
      onAdd([typed], more);
    } else {
      onDrop(more);
    }
  };
  return (
    <Input
      aria-label={label}
      className={cn(kind === "heading" && "font-control")}
      data-item-field
      onBlur={() => keep(false)}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (isComposing(e)) {
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          keep(true);
        }
        if (e.key === "Escape") {
          e.stopPropagation();
          setText("");
          onDrop(true);
        }
      }}
      onPaste={(e) => {
        const labels = pastedLabels(e);
        if (labels) {
          e.preventDefault();
          setText("");
          onAdd(labels, true);
        }
      }}
      placeholder={kind === "heading" ? "Heading" : "Label"}
      value={text}
    />
  );
};

/** A line between items, which has nothing to type: Backspace takes it out. */
const SeparatorItem = ({
  label,
  onAddAfter,
  onRemove,
  tab,
}: {
  label: string;
  onAddAfter: () => void;
  onRemove: () => void;
  tab: boolean;
}) => (
  <button
    aria-label={label}
    className="flex h-full w-full items-center rounded-md px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring group-data-reached/item:pr-7"
    data-item-field
    onKeyDown={(e) => {
      const act = {
        Backspace: onRemove,
        Delete: onRemove,
        Enter: onAddAfter,
      }[e.key];
      if (act) {
        e.preventDefault();
        e.stopPropagation();
        act();
      }
    }}
    tabIndex={tab ? 0 : -1}
    type="button"
  >
    <span className="h-px w-full bg-border" />
  </button>
);
