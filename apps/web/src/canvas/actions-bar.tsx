/**
 * The Actions bar: the tools' row turned into one field, where every command the editor has is
 * searched by name and anything else typed is asked of an agent. ⌘K and the Actions button open
 * it; Escape, a run, an ask or a click elsewhere turn it back into the tools. The list floats over
 * it: before anything is typed, the commands run last, then every command in its group (ADR 0016).
 * An ask starts a chat of its own, the selection attached while its chip is kept; the person typed
 * and sent the prompt, so it runs (ADR 0002).
 */
import {
  ArrowUp,
  FileText,
  LayoutGrid,
  type LucideIcon,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  SquareDashedMousePointer,
} from "lucide-react";
import {
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Kbd } from "@/components/ui/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { ChipTag } from "../components/chip.tsx";
import {
  COMMAND_ICONS,
  Glyph,
  iconOf,
} from "../components/context-menu-host.tsx";
import { CutText } from "../components/cut-text.tsx";
import { railItems } from "../components/rail.tsx";
import { useSelectedChip } from "../lib/add-to-chat.ts";
import {
  type ActionRow,
  actionCommands,
  actionRows,
  type Command,
} from "../lib/commands.ts";
import { chordLabel, isMac } from "../lib/keys.ts";
import {
  closeActions,
  RECENT_LIMIT,
  rememberAction,
  useActions,
} from "../state/actions.ts";
import { type Chip, chipOfSelection } from "../state/attachments.ts";
import { type LeftTab, useEditor } from "../state/editor.ts";
import { askWithChips } from "./ask-agent.tsx";

/** A key on a row or in the legend: a cap with a hairline, which holds on a filled row too. */
const KEY_CAP = "bg-transparent ring-1 ring-border ring-inset";

/** Sends what is typed to an agent, whatever row is active. */
const ASK_KEYS = chordLabel("mod+enter");

/** What a row of the go-to group is, by its id's prefix. */
const KINDS: Record<string, LucideIcon> = {
  canvas: LayoutGrid,
  insert: Plus,
  page: FileText,
  thread: MessageSquare,
};

/** A command's icon: the editor's own, the panel's as the rail draws it, the menu's item's. */
const commandIcon = (command: Command): LucideIcon | undefined => {
  if (command.action) {
    return iconOf(command.action);
  }
  const own = COMMAND_ICONS[command.id];
  if (own) {
    return own;
  }
  const [kind = "", rest = ""] = command.id.split(":");
  if (kind === "panel") {
    return railItems[rest as LeftTab]?.icon;
  }
  return KINDS[kind];
};

const rowId = (row: ActionRow) => `action-${row.key}`;

const rowClass = (active: boolean, destructive = false) =>
  cn(
    "flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-2 font-body-medium",
    active && "bg-accent",
    destructive && "text-destructive"
  );

const iconClass = (active: boolean, destructive = false) =>
  cn(
    "flex size-4 shrink-0 items-center justify-center [&_svg]:size-4",
    destructive ? "text-destructive" : "text-muted-foreground",
    active && !destructive && "text-foreground"
  );

interface RowProps {
  active: boolean;
  onPick: () => void;
  onPointerMove: () => void;
}

const CommandRow = ({
  active,
  command,
  grouped,
  id,
  onPick,
  onPointerMove,
}: RowProps & { command: Command; grouped: boolean; id: string }) => {
  const icon = commandIcon(command);
  return (
    // biome-ignore lint/a11y/useFocusableInteractive: the field keeps the focus; the active row is its aria-activedescendant.
    // biome-ignore lint/a11y/useKeyWithClickEvents: the field's arrows and Enter are the keys.
    <div
      aria-selected={active}
      className={rowClass(active, command.destructive)}
      data-command={command.id}
      id={id}
      onClick={onPick}
      onPointerMove={onPointerMove}
      role="option"
    >
      <span className={iconClass(active, command.destructive)}>
        {icon ? <Glyph icon={icon} /> : null}
      </span>
      <CutText className="min-w-0 flex-1 truncate">{command.title}</CutText>
      {command.detail ? (
        <span className="max-w-40 shrink-0 truncate font-body-small text-muted-foreground">
          {command.detail}
        </span>
      ) : null}
      {grouped ? null : (
        <span className="shrink-0 font-body-small text-muted-foreground">
          {command.group}
        </span>
      )}
      {command.keys ? <Kbd className={KEY_CAP}>{command.keys}</Kbd> : null}
    </div>
  );
};

/** Asking an agent what is typed: the last row of a search, the only one when nothing is found. */
const AskRow = ({
  active,
  id,
  onPick,
  onPointerMove,
  query,
}: RowProps & { id: string; query: string }) => (
  // biome-ignore lint/a11y/useFocusableInteractive: the field keeps the focus; the active row is its aria-activedescendant.
  // biome-ignore lint/a11y/useKeyWithClickEvents: the field's arrows and Enter are the keys.
  <div
    aria-selected={active}
    className={rowClass(active)}
    data-command="ask"
    id={id}
    onClick={onPick}
    onPointerMove={onPointerMove}
    role="option"
  >
    <span className={cn(iconClass(active), "text-brand")}>
      <Sparkles />
    </span>
    <span className="shrink-0">Ask an agent</span>
    <span className="min-w-0 flex-1 truncate text-muted-foreground">
      “{query.trim()}”
    </span>
    <Kbd className={KEY_CAP}>{ASK_KEYS}</Kbd>
  </div>
);

/** What the keys do, at the list's foot. */
const Legend = ({ asking }: { asking: boolean }) => (
  <div className="flex h-9 shrink-0 items-center gap-4 border-t px-3 font-body-small text-muted-foreground">
    <span className="flex items-center gap-1.5">
      <Kbd className={KEY_CAP}>↑↓</Kbd>
      Move
    </span>
    <span className="flex items-center gap-1.5">
      <Kbd className={KEY_CAP}>↵</Kbd>
      {asking ? "Ask" : "Run"}
    </span>
    <span className="flex items-center gap-1.5">
      <Kbd className={KEY_CAP}>Esc</Kbd>
      Close
    </span>
  </div>
);

/**
 * What an ask carries: the elements selected on the canvas, or what is picked on a board. Read
 * while the bar is open, which nothing else can change.
 */
const useSelectedChips = (): readonly Chip[] => {
  const selection = useEditor((s) => s.selection);
  const also = useEditor((s) => s.also);
  const picked = useSelectedChip();
  return useMemo(() => {
    const nodes = selection
      ? [selection, ...also].flatMap((t) => chipOfSelection(t) ?? [])
      : [];
    if (nodes.length > 0) {
      return nodes;
    }
    return picked ? [picked] : [];
  }, [selection, also, picked]);
};

/** The selection an ask carries, as one chip: its name, or how many are selected. */
const SelectionChip = ({
  chips,
  onRemove,
}: {
  chips: readonly Chip[];
  onRemove: () => void;
}) => {
  const [first] = chips;
  if (!first) {
    return null;
  }
  const name = chips.length === 1 ? first.name : `${chips.length} selected`;
  return (
    <div className="flex min-w-0 px-1 pt-0.5">
      <ChipTag
        icon={<SquareDashedMousePointer />}
        name={name}
        onRemove={onRemove}
        tip={
          chips.length === 1
            ? `${first.name} goes with what you ask`
            : chips.map((c) => c.name).join(", ")
        }
      />
    </div>
  );
};

/** The send button: what is typed, to an agent. */
const AskButton = ({
  disabled,
  onClick,
}: {
  disabled: boolean;
  onClick: () => void;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <button
          aria-label="Ask an agent"
          className={cn(
            "flex size-7 shrink-0 items-center justify-center rounded-full outline-none transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-ring/25",
            disabled
              ? "bg-foreground/10 text-muted-foreground"
              : "bg-primary text-primary-foreground hover:bg-primary/90"
          )}
          disabled={disabled}
          onClick={onClick}
          type="button"
        />
      }
    >
      <ArrowUp className="size-4" />
    </TooltipTrigger>
    <TooltipContent side="top">
      Ask an agent <Kbd>{ASK_KEYS}</Kbd>
    </TooltipContent>
  </Tooltip>
);

/** Closes the bar when the pointer goes down anywhere else. */
const useCloseOutside = (root: React.RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) {
        closeActions();
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [root]);
};

/** Keeps the active row in view as the arrows move it. */
const useActiveInView = (
  list: React.RefObject<HTMLElement | null>,
  current: ActionRow | undefined
) => {
  useEffect(() => {
    if (current) {
      list.current
        ?.querySelector(`#${CSS.escape(rowId(current))}`)
        ?.scrollIntoView({ block: "nearest" });
    }
  }, [list, current]);
};

/**
 * The bar, in the tools' place. The commands are read as it opens: what is selected then is what
 * they act on.
 */
export const ActionsBar = () => {
  const all = useMemo(() => actionCommands(), []);
  const [recent] = useState(() => useActions.getState().recent);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const selected = useSelectedChips();
  const [attached, setAttached] = useState(true);
  const chips = attached ? selected : [];
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const rows = useMemo(
    () => actionRows(all, query, recent, RECENT_LIMIT),
    [all, query, recent]
  );
  const current = rows[Math.min(active, rows.length - 1)];
  const typed = query.trim() !== "";

  useCloseOutside(root);
  useActiveInView(list, current);

  /** Runs a command once the bar is gone: what it opens takes the focus, the keys the editor's. */
  const run = (command: Command) => {
    rememberAction(command.id);
    closeActions();
    requestAnimationFrame(() => command.run());
  };
  const ask = () => {
    if (!typed) {
      return;
    }
    closeActions();
    askWithChips(chips, query);
  };
  const pick = (row: ActionRow) => {
    if (row.kind === "ask") {
      ask();
    } else {
      run(row.command);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const by = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + by + rows.length) % Math.max(rows.length, 1));
    } else if (e.key === "Enter" && (isMac ? e.metaKey : e.ctrlKey)) {
      e.preventDefault();
      ask();
    } else if (e.key === "Enter" && current) {
      e.preventDefault();
      pick(current);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeActions();
    } else if (e.key === "Backspace" && query === "" && chips.length > 0) {
      // As in a chat's composer: the chip before the caret goes.
      setAttached(false);
    }
  };

  return (
    <div
      className="pointer-events-auto relative w-[min(34rem,calc(100vw-2rem))]"
      ref={root}
    >
      <div className="floating absolute inset-x-0 bottom-full mb-2 flex flex-col overflow-hidden">
        <div
          aria-label="Actions"
          className="max-h-[min(50vh,26rem)] overflow-y-auto p-2"
          id="action-list"
          ref={list}
          role="listbox"
        >
          {rows.map((row, i) => (
            <div key={row.key}>
              {row.kind === "command" && row.heading ? (
                <div
                  className={cn(
                    "px-2 pb-1 font-body-small text-muted-foreground",
                    i === 0 ? "pt-1" : "pt-3"
                  )}
                >
                  {row.heading}
                </div>
              ) : null}
              {row.kind === "ask" ? (
                <AskRow
                  active={row === current}
                  id={rowId(row)}
                  onPick={ask}
                  onPointerMove={() => setActive(i)}
                  query={query}
                />
              ) : (
                <CommandRow
                  active={row === current}
                  command={row.command}
                  grouped={row.grouped}
                  id={rowId(row)}
                  onPick={() => run(row.command)}
                  onPointerMove={() => setActive(i)}
                />
              )}
            </div>
          ))}
        </div>
        <Legend asking={current?.kind === "ask"} />
      </div>
      <div className="floating flex flex-col gap-1 p-1.5">
        <SelectionChip chips={chips} onRemove={() => setAttached(false)} />
        <div className="flex h-9 items-center gap-2 pr-0.5 pl-2.5">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            aria-activedescendant={current ? rowId(current) : undefined}
            aria-controls="action-list"
            aria-expanded
            aria-label="Search or ask an agent"
            autoComplete="off"
            autoFocus
            className="h-full min-w-0 flex-1 bg-transparent font-body outline-none placeholder:text-muted-foreground"
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search or ask an agent"
            role="combobox"
            spellCheck={false}
            value={query}
          />
          <AskButton disabled={!typed} onClick={ask} />
        </div>
      </div>
    </div>
  );
};

/** In the presentation, which has no tools, the bar alone in their place while it is open. */
export const ActionsOverPresentation = () => {
  const open = useActions((s) => s.open);
  return open ? (
    <div className="pointer-events-none absolute inset-x-0 bottom-2 z-10 flex justify-center px-4">
      <ActionsBar />
    </div>
  ) : null;
};
