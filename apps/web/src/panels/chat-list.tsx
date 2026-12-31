import {
  ChevronDown,
  ChevronRight,
  ListFilter,
  Plus,
  Search,
  SquareDashedMousePointer,
  SquarePen,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuContent,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@/components/ui/menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { IconButton } from "../components/icon-button.tsx";
import { PanelEmpty } from "../components/panel.tsx";
import { type ChatGroup, groupChats } from "../lib/chat-groups.ts";
import { useMinuteClock } from "../lib/minute-clock.ts";
import { createThread, startTask } from "../lib/start-thread.ts";
import { threadView } from "../lib/thread-view.ts";
import { isUnread, lineOf, useAgents } from "../state/agents.ts";
import { useChatListFolds } from "../state/chat-list-folds.ts";
import { useEditor } from "../state/editor.ts";
import { usePreferences } from "../state/preferences.ts";
import { useProject } from "../state/project.ts";
import { ThreadRow } from "./chat-row.tsx";

type Filter = "all" | "running" | "page";

const FILTERS: readonly { label: string; value: Filter }[] = [
  { label: "All chats", value: "all" },
  { label: "Working", value: "running" },
  { label: "On this page", value: "page" },
];

/**
 * The filter, at the end of the search field: which chats the list shows, each choice with how
 * many it would. Pressed while it narrows the list.
 */
const FilterMenu = ({
  counts,
  filter,
  onChange,
}: {
  counts: Partial<Record<Filter, number>>;
  filter: Filter;
  onChange: (filter: Filter) => void;
}) => (
  <Menu>
    <Tooltip>
      <TooltipTrigger
        render={
          <MenuTrigger
            aria-label="Filter chats"
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none transition-colors duration-100 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-open:bg-accent data-open:text-foreground",
              filter !== "all" && "bg-accent text-foreground"
            )}
          />
        }
      >
        <ListFilter className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent>Filter</TooltipContent>
    </Tooltip>
    <MenuContent align="end" className="w-48">
      <MenuRadioGroup
        onValueChange={(v) => onChange(v as Filter)}
        value={filter}
      >
        {FILTERS.map((f) => (
          <MenuRadioItem closeOnSelect key={f.value} value={f.value}>
            <span className="flex-1">{f.label}</span>
            {counts[f.value] === undefined ? null : (
              <span className="font-body-small text-faint-foreground tabular-nums">
                {counts[f.value]}
              </span>
            )}
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
    </MenuContent>
  </Menu>
);

/** A group's heading: none for the chats on top, a button with its count for one that folds. */
const SectionHeading = ({
  group,
  onToggle,
  open,
}: {
  group: ChatGroup;
  onToggle: () => void;
  open: boolean;
}) => {
  if (group.label === null) {
    return null;
  }
  if (!group.folds) {
    return (
      <h3 className="mt-8 px-2 pb-1.5 font-body-small text-muted-foreground">
        {group.label}
      </h3>
    );
  }
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <h3 className="mt-7">
      <button
        aria-expanded={open}
        className="flex w-full items-center gap-1 rounded-sm px-2 py-1.5 font-body-small text-muted-foreground outline-none transition-colors duration-100 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onToggle}
        type="button"
      >
        <span className="flex-1 text-left">{group.label}</span>
        <span className="tabular-nums">{group.threads.length}</span>
        <Chevron className="size-3.5 shrink-0" />
      </button>
    </h3>
  );
};

/**
 * One group of the list: its heading over its rows. Working and Settled fold, as the person left
 * them; a search shows every chat it found, the settled too.
 */
const Section = ({
  group,
  now,
  searching,
  seen,
}: {
  group: ChatGroup;
  now: number;
  searching: boolean;
  seen: Record<string, number>;
}) => {
  const closed = useChatListFolds((s) => s.closed[group.key] ?? false);
  const toggle = useChatListFolds((s) => s.toggle);
  const open = !(group.folds && closed) || searching;
  return (
    <section className="flex flex-col gap-0.5">
      <SectionHeading
        group={group}
        onToggle={() => toggle(group.key)}
        open={open}
      />
      {open
        ? group.threads.map((t) => (
            <ThreadRow
              key={t.id}
              now={now}
              thread={t}
              unread={isUnread(t, seen)}
            />
          ))
        : null}
    </section>
  );
};

/**
 * The list with no chats. A folder whose settings were detected and not saved yet is ready to
 * design in (ADR 0007); an agent can check what was found against the code, `/setup` in a new
 * chat's composer for the person to send, and nothing starts it on its own (ADR 0002).
 */
const NoChats = ({ unsetFolder }: { unsetFolder: string | null }) =>
  unsetFolder === null ? (
    <PanelEmpty
      action={
        <Button onClick={() => createThread()} variant="secondary">
          <Plus data-icon="inline-start" />
          New chat
        </Button>
      }
      icon={<SquareDashedMousePointer />}
      title="No chats yet"
    >
      Select something on the canvas and add it to a chat, or start one and say
      what to make.
    </PanelEmpty>
  ) : (
    <PanelEmpty
      action={
        <Button
          onClick={() => startTask({ _tag: "Setup" })}
          variant="secondary"
        >
          Check settings…
        </Button>
      }
      icon={<SquareDashedMousePointer />}
      title="No chats yet"
    >
      {unsetFolder} is ready to design in. An agent can check what Ultrapaint
      found in it.
    </PanelEmpty>
  );

const NO_LINES: Readonly<Record<string, string>> = {};

export const ThreadList = () => {
  const threads = useAgents((s) => s.threads);
  const seen = useAgents((s) => s.seen);
  const activePage = useEditor((s) => s.activePage);
  const pageFile = useProject(
    (s) => s.pages.find((p) => p.id === activePage)?.file
  );
  const unsetFolder = useProject((s) =>
    s.info.configured && s.info.setup === "detected"
      ? (s.info.name ?? "This folder")
      : null
  );
  const [query, setQuery] = useState("");
  // Each chat's last line is read here only for a search that finds a chat by it: a row reads its
  // own, and the list is not drawn again for every word an agent streams.
  const lines = useAgents(
    useShallow((s) =>
      query.trim()
        ? Object.fromEntries(
            threads.map((t) => [t.id, lineOf(t, s.items[t.id])])
          )
        : NO_LINES
    )
  );
  const [filter, setFilter] = useState<Filter>("all");
  const now = useMinuteClock();

  const running = threads.filter((t) => threadView(t).busy).length;
  const onPage = threads.filter((t) => t.scope?.file === pageFile).length;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return threads.filter((t) => {
      if (filter === "running" && !threadView(t).busy) {
        return false;
      }
      if (filter === "page" && t.scope?.file !== pageFile) {
        return false;
      }
      return (
        !q ||
        t.title.toLowerCase().includes(q) ||
        (lines[t.id]?.toLowerCase().includes(q) ?? false) ||
        (t.scope?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [threads, lines, query, filter, pageFile]);
  const grouping = usePreferences((s) => s.chatGrouping);
  const pages = useProject((s) => s.pages);
  const groups = groupChats(shown, {
    grouping,
    now,
    pageOf: (t) => {
      const page = pages.find((p) => p.file === t.scope?.file);
      return page ? (page.route ?? page.name) : null;
    },
    unread: (t) => isUnread(t, seen),
  });

  const clear = () => {
    setQuery("");
    setFilter("all");
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-1 pr-2 pl-4">
        <h2 className="flex-1 font-heading-xsmall">Agents</h2>
        <IconButton onClick={() => createThread()} tooltip="New chat">
          <SquarePen />
        </IconButton>
      </div>
      {threads.length === 0 ? (
        <NoChats unsetFolder={unsetFolder} />
      ) : (
        <>
          <div className="px-2 pb-1">
            <div className="flex h-control items-center gap-1.5 rounded-md border border-transparent bg-muted pr-0.5 pl-2 text-muted-foreground transition-colors duration-100 hover:border-input-hover has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-1 has-[input:focus-visible]:ring-ring">
              <label className="flex min-w-0 flex-1 items-center gap-1.5">
                <Search className="size-3.5 shrink-0" />
                <input
                  aria-label="Search chats"
                  className="min-w-0 flex-1 bg-transparent font-field text-foreground outline-none placeholder:text-faint-foreground"
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && query) {
                      e.stopPropagation();
                      setQuery("");
                    }
                  }}
                  placeholder="Search chats"
                  value={query}
                />
              </label>
              <FilterMenu
                counts={{ all: threads.length, page: onPage, running }}
                filter={filter}
                onChange={setFilter}
              />
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-2 pt-0.5 pb-2">
            {shown.length === 0 ? (
              <PanelEmpty
                action={
                  <Button onClick={clear} variant="secondary">
                    {query ? "Clear search" : "Show all chats"}
                  </Button>
                }
                icon={<Search />}
                title="No chats found"
              >
                {emptyNote(filter, query.trim())}
              </PanelEmpty>
            ) : null}
            {groups.map((g) => (
              <Section
                group={g}
                key={g.key}
                now={now}
                searching={!!query.trim()}
                seen={seen}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
};

/** Why the list is empty, in the words of the search and the filter. */
const emptyNote = (filter: Filter, query: string) => {
  const which = {
    all: "chat",
    page: "chat on this page",
    running: "working chat",
  }[filter];
  if (query) {
    return `No ${which} mentions “${query}”.`;
  }
  return filter === "page" ? "No chat is on this page." : "No chat is working.";
};
