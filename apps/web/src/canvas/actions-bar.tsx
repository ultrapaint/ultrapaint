/**
 * The Actions bar: the tools' row turned into one field, where every command the editor has is
 * searched by name and anything else typed is asked of an agent. ⌘K and the Actions button open
 * it; Escape, a run, an ask or a click elsewhere turn it back into the tools. The list floats over
 * it, in two tabs (ADR 0016). All: before anything is typed, the commands run last, prompts
 * suggested for the selection, then every command in its group; typed, the commands and
 * components found. Assets: the Library's components, inserted where the Library's click inserts.
 * An ask goes to a new chat, or to the chat open in the left panel when the person says so, the
 * selection attached while its chip is kept; the person typed and sent the prompt, so it runs
 * (ADR 0002). A suggestion only fills the field.
 */
import type { ComponentMeta } from "@ultrapaint/contracts/catalogue";
import type { Thread } from "@ultrapaint/contracts/threads";
import { newInstance } from "@ultrapaint/design-document/factories";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import {
  ArrowUp,
  Component,
  FileText,
  LayoutGrid,
  type LucideIcon,
  MessageSquare,
  MessageSquarePlus,
  Plus,
  Search,
  Sparkles,
  SquareDashedMousePointer,
} from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Kbd } from "@/components/ui/kbd";
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs";
import { Toolbar, ToolbarButton, ToolbarInput } from "@/components/ui/toolbar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { ChipTag } from "../components/chip.tsx";
import { CutText } from "../components/cut-text.tsx";
import { railItems } from "../components/rail.tsx";
import {
  type ActionRow,
  type ActionTab,
  actionRows,
} from "../lib/action-rows.ts";
import { useSelectedChip } from "../lib/add-to-chat.ts";
import { agentSuggestions } from "../lib/agent-suggestions.ts";
import { clickedByPointer } from "../lib/clicked-by-pointer.ts";
import { actionCommands, type Command } from "../lib/commands.ts";
import { chordLabel, isMac } from "../lib/keys.ts";
import { insertComponent } from "../lib/menu-actions.ts";
import { insertTarget } from "../lib/node-actions.ts";
import {
  closeActions,
  RECENT_LIMIT,
  rememberAction,
  useActions,
} from "../state/actions.ts";
import { useAgents } from "../state/agents.ts";
import { type Chip, chipOfSelection } from "../state/attachments.ts";
import { boardOpen, openBoard, useBoard } from "../state/board.ts";
import {
  pickedRoots,
  settledPicks,
  useCanvasPicks,
} from "../state/canvas-picks.ts";
import { useComponents } from "../state/components.ts";
import { useDocuments } from "../state/documents.ts";
import { type LeftTab, type Selection, useEditor } from "../state/editor.ts";
import { usePanels } from "../state/panels.ts";
import { useRecentComponents } from "../state/recent-components.ts";
import { isComposing } from "../state/send-key.ts";
import { COMMAND_ICONS, iconOf } from "./action-icons.ts";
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

const rowId = (row: ActionRow) => `action-${encodeURIComponent(row.key)}`;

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

/** What is said at a row's right, in the muted small face. */
const Aside = ({ children }: { children: ReactNode }) => (
  <span className="max-w-40 shrink-0 truncate font-body-small text-muted-foreground">
    {children}
  </span>
);

interface RowProps {
  active: boolean;
  id: string;
  onPick: () => void;
  onPointerMove: () => void;
}

/** A row of the list: an option the field's arrows reach, its active one lit. */
const Row = ({
  active,
  children,
  destructive,
  id,
  name,
  onPick,
  onPointerMove,
}: RowProps & { children: ReactNode; destructive?: boolean; name: string }) => (
  // biome-ignore lint/a11y/useFocusableInteractive: the field keeps the focus; the active row is its aria-activedescendant.
  // biome-ignore lint/a11y/useKeyWithClickEvents: the field's arrows and Enter are the keys.
  <div
    aria-selected={active}
    className={rowClass(active, destructive)}
    data-command={name}
    id={id}
    onClick={onPick}
    onPointerMove={onPointerMove}
    role="option"
  >
    {children}
  </div>
);

/** An icon picked by what it stands for, drawn as its row sizes it. */
const Glyph = ({ icon: Icon }: { icon: LucideIcon }) => <Icon />;

const CommandRow = ({
  command,
  grouped,
  ...props
}: RowProps & { command: Command; grouped: boolean }) => {
  const icon = commandIcon(command);
  return (
    <Row {...props} destructive={command.destructive} name={command.id}>
      <span className={iconClass(props.active, command.destructive)}>
        {icon ? <Glyph icon={icon} /> : null}
      </span>
      <CutText className="min-w-0 flex-1 truncate">{command.title}</CutText>
      {command.detail ? <Aside>{command.detail}</Aside> : null}
      {grouped ? null : <Aside>{command.group}</Aside>}
      {command.keys ? <Kbd className={KEY_CAP}>{command.keys}</Kbd> : null}
    </Row>
  );
};

/** A component of the Library's: its category in Assets, what it is in a search of All. */
const ComponentRow = ({
  component,
  grouped,
  tab,
  ...props
}: RowProps & {
  component: ComponentMeta;
  grouped: boolean;
  tab: ActionTab;
}) => (
  <Row {...props} name={`component:${component.name}`}>
    <span className={cn(iconClass(props.active), "text-component")}>
      <Component />
    </span>
    <CutText className="min-w-0 flex-1 truncate">{component.name}</CutText>
    {tab === "assets" || grouped ? (
      <Aside>{component.category}</Aside>
    ) : (
      <Aside>Component</Aside>
    )}
  </Row>
);

/** A prompt suggested for the selection: picked, it fills the field. */
const SuggestionRow = ({ text, ...props }: RowProps & { text: string }) => (
  <Row {...props} name="suggestion">
    <span className={cn(iconClass(props.active), "text-brand")}>
      <Sparkles />
    </span>
    <CutText className="min-w-0 flex-1 truncate">{text}</CutText>
  </Row>
);

/** Asking an agent what is typed: the last row of a search, the only one when nothing is found. */
const AskRow = ({
  query,
  where,
  ...props
}: RowProps & { query: string; where: string }) => (
  <Row {...props} name="ask">
    <span className={cn(iconClass(props.active), "text-brand")}>
      <Sparkles />
    </span>
    <span className="shrink-0">Ask an agent</span>
    <span className="min-w-0 flex-1 truncate text-muted-foreground">
      “{query.trim()}”
    </span>
    <Aside>{where}</Aside>
    <Kbd className={KEY_CAP}>{ASK_KEYS}</Kbd>
  </Row>
);

/** What Enter does to each kind of row, at the list's foot. */
const ENTER_DOES: Record<ActionRow["kind"], string> = {
  ask: "Ask",
  command: "Run",
  component: "Insert",
  suggestion: "Use",
};

/** What the keys do, at the list's foot. */
const Legend = ({ current }: { current: ActionRow | undefined }) => (
  <div className="flex h-9 shrink-0 items-center gap-4 border-t px-3 font-body-small text-muted-foreground">
    <span className="flex items-center gap-1.5">
      <Kbd className={KEY_CAP}>↑↓</Kbd>
      Move
    </span>
    {current ? (
      <span className="flex items-center gap-1.5">
        <Kbd className={KEY_CAP}>↵</Kbd>
        {ENTER_DOES[current.kind]}
      </span>
    ) : null}
    <span className="flex items-center gap-1.5">
      <Kbd className={KEY_CAP}>Esc</Kbd>
      Close
    </span>
  </div>
);

const TABS: readonly { id: ActionTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "assets", label: "Assets" },
];

/**
 * All or Assets, over the list: a stop of Tab of its own, the arrows going between them and Enter
 * showing one. A press of the pointer leaves the focus in the field.
 */
const ListTabs = ({
  onChange,
  onPressed,
  tab,
}: {
  onChange: (tab: ActionTab) => void;
  /** A tab was clicked with the pointer: it gave itself the focus, prevented or not. */
  onPressed: () => void;
  tab: ActionTab;
}) => (
  <Tabs
    className="h-10 shrink-0 items-center border-b px-2 data-horizontal:flex-row"
    onValueChange={(next) => onChange(next as ActionTab)}
    value={tab}
  >
    <TabsList
      aria-label="What to search"
      className="gap-1 bg-transparent p-0"
      onClick={(e) => {
        if (clickedByPointer(e)) {
          onPressed();
        }
      }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {TABS.map((t) => (
        <TabsTab
          aria-controls="action-list"
          className="h-control flex-none data-selected:bg-accent dark:data-selected:bg-accent"
          key={t.id}
          value={t.id}
        >
          {t.label}
        </TabsTab>
      ))}
    </TabsList>
  </Tabs>
);

/** The elements selected, or the root of each frame picked together. */
const canvasTargets = (
  selection: Selection | null,
  also: readonly Selection[],
  frames: readonly string[]
): readonly Selection[] => {
  if (selection) {
    return [selection, ...also];
  }
  if (frames.length === 0) {
    return [];
  }
  const { canvas } = useEditor.getState();
  return pickedRoots(frames, useDocuments.getState().docs, canvas);
};

/**
 * What an ask carries: what the editor's actions act on (the elements selected, or the root of
 * each frame picked together), or what is picked on a board. Read while the bar is open, which nothing
 * else can change.
 */
const useSelectedChips = (): readonly Chip[] => {
  const selection = useEditor((s) => s.selection);
  const also = useEditor((s) => s.also);
  const frames = useCanvasPicks(settledPicks);
  const picked = useSelectedChip();
  return useMemo(() => {
    const onCanvas = canvasTargets(selection, also, frames).flatMap(
      (t) => chipOfSelection(t) ?? []
    );
    if (onCanvas.length > 0) {
      return onCanvas;
    }
    return picked ? [picked] : [];
  }, [selection, also, frames, picked]);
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

/**
 * The chat open in the left panel, which an ask can go to instead of a new one: only while the
 * panel shows it, so an ask never goes to a chat out of sight.
 */
const useOpenChat = (): Thread | null => {
  const onScreen = useEditor(
    (s) => s.leftTab === "chat" && s.workspace === "design"
  );
  const hidden = usePanels((s) => s.left);
  const chat = useAgents((s) =>
    s.view === "thread" && s.current
      ? (s.threads.find((t) => t.id === s.current) ?? null)
      : null
  );
  return onScreen && !hidden ? chat : null;
};

/**
 * Where an ask goes, beside the send button while a chat is open: a new chat, as each ask starts
 * out, or the open one, named in the tooltip since a chat not yet named is called "New chat" too.
 * Pressed, it switches.
 */
const AskTarget = ({
  chat,
  inChat,
  onToggle,
}: {
  chat: Thread;
  inChat: boolean;
  onToggle: () => void;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <ToolbarButton
          aria-label={inChat ? "Ask in: the open chat" : "Ask in: a new chat"}
          aria-pressed={inChat}
          className="px-2 font-body-small text-muted-foreground"
          onClick={onToggle}
          onMouseDown={(e) => e.preventDefault()}
          size="sm"
        />
      }
    >
      {inChat ? <MessageSquare /> : <MessageSquarePlus />}
      {inChat ? "Open chat" : "New chat"}
    </TooltipTrigger>
    <TooltipContent className="max-w-64" side="top">
      {inChat
        ? `Asks in “${chat.title}”. Press for a new chat.`
        : `Asks in a new chat. Press to ask in “${chat.title}”.`}
    </TooltipContent>
  </Tooltip>
);

/** The send button: what is typed, to an agent. */
const AskButton = ({
  disabled,
  onClick,
  where,
}: {
  disabled: boolean;
  onClick: () => void;
  where: string;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <ToolbarButton
          aria-label="Ask an agent"
          className="rounded-full data-disabled:bg-foreground/10 data-disabled:text-muted-foreground data-disabled:opacity-100"
          disabled={disabled}
          // With nothing to ask the arrows stay in the field, where typing goes on.
          focusableWhenDisabled={false}
          onClick={onClick}
          size="icon"
          variant="default"
        />
      }
    >
      <ArrowUp className="size-4" />
    </TooltipTrigger>
    <TooltipContent side="top">
      Ask {where} <Kbd>{ASK_KEYS}</Kbd>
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
 * A component picked: inserted where the Library's click inserts it, into the selection or the
 * page; on a board view, or with nowhere to put it, its board opens instead.
 */
const placeComponent = (component: ComponentMeta) => {
  if (boardOpen(useBoard.getState().open) !== null || !insertTarget()) {
    openBoard({ item: component.name, view: "library" });
    return;
  }
  insertComponent(() => newInstance(component, makeIdGenerator()));
};

/** The rows of `tab` for `query`, from what the editor has as the bar opens. */
const useRows = (
  tab: ActionTab,
  query: string,
  chips: readonly Chip[]
): ActionRow[] => {
  const commands = useMemo(() => actionCommands(), []);
  const [recent] = useState(() => useActions.getState().recent);
  const components = useComponents((s) => s.catalogue);
  const recentComponents = useRecentComponents();
  const suggestions = useMemo(() => agentSuggestions(chips), [chips]);
  return useMemo(
    () =>
      actionRows(tab, query, {
        commands,
        components,
        recent,
        recentComponents,
        recentLimit: RECENT_LIMIT,
        suggestions,
      }),
    [tab, query, commands, components, recent, recentComponents, suggestions]
  );
};

/** Past any row: the last, which in a search is asking an agent. */
const LAST = Number.MAX_SAFE_INTEGER;

/**
 * The bar, in the tools' place. The commands are read as it opens: what is selected then is what
 * they act on.
 */
export const ActionsBar = () => {
  const [tab, setTab] = useState<ActionTab>("all");
  const [query, setQuery] = useState(() => useActions.getState().text);
  // An ask given back stands on its row, for Enter to send it again.
  const [active, setActive] = useState(() => (query === "" ? 0 : LAST));
  const selected = useSelectedChips();
  const [attached, setAttached] = useState(true);
  const chips = attached ? selected : [];
  const openChat = useOpenChat();
  const [inChat, setInChat] = useState(false);
  const target = inChat ? openChat : null;
  const where = target ? "in the open chat" : "in a new chat";
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const rows = useRows(tab, query, chips);
  const at = Math.min(active, rows.length - 1);
  const current = rows[at];
  const typed = query.trim() !== "";

  useCloseOutside(root);
  useActiveInView(list, current);

  /** Runs `act` once the bar is gone: what it opens takes the focus, the keys the editor's. */
  const afterClosing = (act: () => unknown) => {
    closeActions();
    requestAnimationFrame(() => {
      act();
    });
  };
  const ask = () => {
    if (!typed) {
      return;
    }
    closeActions();
    askWithChips(chips, query, target?.id);
  };
  const pick = (row: ActionRow) => {
    switch (row.kind) {
      case "ask":
        return ask();
      case "command":
        rememberAction(row.command.id);
        return afterClosing(row.command.run);
      case "component":
        return afterClosing(() => placeComponent(row.component));
      case "suggestion":
        // Filled, not sent: the person says what to change, then sends it.
        setTab("all");
        setQuery(row.text);
        setActive(LAST);
        return;
      default:
        return;
    }
  };
  const showTab = (next: ActionTab) => {
    setTab(next);
    setActive(0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // The Enter that ends an input method's composing is the method's, not a pick.
    if (isComposing(e)) {
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const by = e.key === "ArrowDown" ? 1 : -1;
      const count = Math.max(rows.length, 1);
      setActive((i) => (Math.min(i, count - 1) + by + count) % count);
    } else if (e.key === "Enter" && (isMac ? e.metaKey : e.ctrlKey)) {
      e.preventDefault();
      ask();
    } else if (e.key === "Enter" && current) {
      e.preventDefault();
      pick(current);
    } else if (e.key === "Backspace" && query === "" && chips.length > 0) {
      // As in a chat's composer: the chip before the caret goes.
      setAttached(false);
    }
  };

  const rowProps = (row: ActionRow, i: number): RowProps => ({
    active: row === current,
    id: rowId(row),
    onPick: () => pick(row),
    onPointerMove: () => setActive(i),
  });

  return (
    // Escape closes the bar from wherever in it the focus is: the field, the ask's buttons.
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/noNoninteractiveElementInteractions: a key caught on its way up from the bar's own controls
    <div
      className="pointer-events-auto relative w-[min(34rem,calc(100vw-2rem))]"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closeActions();
        } else if (
          e.key === "ArrowLeft" &&
          e.target !== input.current &&
          document.activeElement === input.current
        ) {
          // The toolbar puts the caret at the start; it goes back where it left the text.
          input.current?.setSelectionRange(query.length, query.length);
        }
      }}
      ref={root}
    >
      <div className="floating absolute inset-x-0 bottom-full mb-2 flex flex-col overflow-hidden">
        <ListTabs
          onChange={showTab}
          onPressed={() => input.current?.focus()}
          tab={tab}
        />
        <div
          aria-label="Actions"
          className="max-h-[min(50vh,26rem)] overflow-y-auto p-2"
          id="action-list"
          // The field keeps the focus, and its caret, whatever is pressed in the list.
          onMouseDown={(e) => e.preventDefault()}
          ref={list}
          role="listbox"
          // Chrome makes a list that scrolls a stop of Tab otherwise; the field walks its rows.
          tabIndex={-1}
        >
          {rows.length === 0 ? (
            <div className="px-2 py-1.5 font-body text-muted-foreground">
              No components yet
            </div>
          ) : null}
          {rows.map((row, i) => (
            <div key={row.key}>
              {row.kind !== "ask" && row.heading ? (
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
                <AskRow {...rowProps(row, i)} query={query} where={where} />
              ) : null}
              {row.kind === "command" ? (
                <CommandRow
                  {...rowProps(row, i)}
                  command={row.command}
                  grouped={row.grouped}
                />
              ) : null}
              {row.kind === "component" ? (
                <ComponentRow
                  {...rowProps(row, i)}
                  component={row.component}
                  grouped={row.grouped}
                  tab={tab}
                />
              ) : null}
              {row.kind === "suggestion" ? (
                <SuggestionRow {...rowProps(row, i)} text={row.text} />
              ) : null}
            </div>
          ))}
        </div>
        <Legend current={current} />
      </div>
      <div className="floating glass flex flex-col gap-1 p-1.5">
        <SelectionChip
          chips={chips}
          onRemove={() => {
            setAttached(false);
            // The chip's button goes with it: the focus back to the field, to go on typing.
            input.current?.focus();
          }}
        />
        {/* The arrows leave the field from the end of its text only, and stop at the last button. */}
        <Toolbar
          aria-label="Search and ask"
          className="h-9 w-full gap-2 pr-0.5 pl-2.5"
          loop={false}
        >
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <ToolbarInput
            aria-activedescendant={current ? rowId(current) : undefined}
            aria-controls="action-list"
            aria-expanded
            aria-label="Search or ask an agent"
            autoComplete="off"
            autoFocus
            // The bar around it is its box: it has no fill, edge or ring of its own.
            className="h-full w-auto flex-1 rounded-none border-0 bg-transparent p-0 font-body focus-visible:ring-0"
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder={
              tab === "assets"
                ? "Search components or ask an agent"
                : "Search or ask an agent"
            }
            ref={input}
            role="combobox"
            spellCheck={false}
            value={query}
          />
          {openChat ? (
            <AskTarget
              chat={openChat}
              inChat={inChat}
              onToggle={() => setInChat((v) => !v)}
            />
          ) : null}
          <AskButton disabled={!typed} onClick={ask} where={where} />
        </Toolbar>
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
