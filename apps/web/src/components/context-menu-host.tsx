/**
 * Draws the context menu `state/context-menu.ts` asks for: the entries of its target, at the
 * pointer or against the element it was opened from. Mounted once, beside the dialogs.
 */

import type { ViewportPreset } from "@ultrapaint/contracts/pages";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpToLine,
  Bot,
  BotMessageSquare,
  Brush,
  Check,
  CheckCheck,
  Circle,
  CircleCheck,
  CircleDashed,
  ClipboardCopy,
  ClipboardPaste,
  Code,
  Columns3,
  Command as CommandMark,
  Component,
  Copy,
  CopyPlus,
  CornerLeftUp,
  Download,
  Eye,
  EyeOff,
  FileCheck,
  FileCode,
  FilePlus2,
  FileUp,
  Focus,
  FolderInput,
  Frame,
  Grid3x3,
  Group,
  Hand,
  ImageIcon,
  Import,
  Keyboard,
  Layers,
  Link,
  Link2Off,
  Lock,
  LockOpen,
  type LucideIcon,
  Maximize,
  MessageCircle,
  MessageSquare,
  MessageSquarePlus,
  MessagesSquare,
  Monitor,
  MonitorSmartphone,
  MousePointer2,
  PanelLeft,
  PanelRight,
  Pencil,
  PencilRuler,
  PenTool,
  Play,
  Plus,
  Pointer,
  Redo2,
  RefreshCw,
  RotateCcw,
  Rows3,
  Scan,
  Scissors,
  Send,
  Settings,
  Slash,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  SquareDashed,
  SquareDashedMousePointer,
  SquarePlus,
  StickyNote,
  Tablet,
  TextCursorInput,
  Trash2,
  Type,
  Undo2,
  Ungroup,
  Unlink,
  Unplug,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useRef } from "react";
import { flushSync } from "react-dom";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from "@/components/ui/menu";
import { keysOf } from "../lib/commands.ts";
import {
  type MenuAction,
  type MenuEntry,
  menuFor,
  runMenuAction,
} from "../lib/menu-actions.ts";
import type { SubmenuId } from "../lib/menu-model.ts";
import { useAgents } from "../state/agents.ts";
import { useComments } from "../state/comments.ts";
import {
  closeMenu,
  type MenuAnchor,
  type MenuTarget,
  useContextMenu,
} from "../state/context-menu.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";

type ActKind = MenuAction["act"]["kind"];

/** The icon of an item, by what it does; those that differ by their argument are told below. */
const ICONS: Partial<Record<ActKind, LucideIcon>> = {
  adopt: Import,
  copy: Copy,
  copyLink: Link,
  copyName: Copy,
  copyPng: ImageIcon,
  copyRef: Copy,
  copySvg: PenTool,
  copyText: Copy,
  cut: Scissors,
  delete: Trash2,
  detach: Unplug,
  duplicate: CopyPlus,
  duplicateWithAgent: Bot,
  editComponent: PencilRuler,
  editText: Pencil,
  goTo: ArrowRight,
  implement: Code,
  insert: Plus,
  insertCanvas: SquarePlus,
  link: Link,
  linkUrl: Link,
  makeApp: Component,
  markImplemented: FileCheck,
  note: StickyNote,
  open: MessageSquare,
  openBoard: ArrowRight,
  openCanvas: ArrowRight,
  paste: ClipboardPaste,
  ready: CheckCheck,
  readyAll: CheckCheck,
  removeUrl: Link2Off,
  rename: TextCursorInput,
  resetLook: RotateCcw,
  saveSvg: Download,
  selectElement: SquareDashedMousePointer,
  selectParent: CornerLeftUp,
  setUrl: Link,
  state: CircleDashed,
  stop: Square,
  takeOver: Brush,
  unlink: Unlink,
  unwrap: Ungroup,
  updateFromCode: RefreshCw,
  viewCode: FileCode,
  zoomTo: Focus,
};

const SUBMENU_ICONS: Partial<Record<SubmenuId, LucideIcon>> = {
  arrange: ArrowUpDown,
  code: Code,
  copyAs: ClipboardCopy,
  copyTo: Copy,
  layers: Layers,
  link: Link,
  moveTo: FolderInput,
  preset: MonitorSmartphone,
  send: Send,
  state: CircleDashed,
  wrap: Group,
};

/** The commands' own, by their id in `commands.ts`: the menus' and the Actions bar's. */
export const COMMAND_ICONS: Record<string, LucideIcon> = {
  closeProject: X,
  copy: Copy,
  cut: Scissors,
  grid: Grid3x3,
  importFigma: FileUp,
  newCanvas: SquarePlus,
  newChat: Sparkles,
  newPage: FilePlus2,
  palette: CommandMark,
  paste: ClipboardPaste,
  redo: Redo2,
  "right:code": Code,
  "right:comments": MessageSquare,
  "right:design": SlidersHorizontal,
  settings: Settings,
  shortcuts: Keyboard,
  toggleAll: Maximize,
  toggleComments: MessagesSquare,
  toggleLeft: PanelLeft,
  toggleRight: PanelRight,
  "tool:comment": MessageCircle,
  "tool:ellipse": Circle,
  "tool:group": SquareDashed,
  "tool:interact": Pointer,
  "tool:line": Slash,
  "tool:pan": Hand,
  "tool:pen": PenTool,
  "tool:rectangle": Square,
  "tool:select": MousePointer2,
  "tool:text": Type,
  undo: Undo2,
  "workspace:design": Frame,
  "workspace:presentation": Play,
  zoom100: Scan,
  zoomFit: Maximize,
  zoomIn: ZoomIn,
  zoomOut: ZoomOut,
  zoomSelection: Focus,
};

const WRAP_ICONS = { column: Rows3, group: Group, row: Columns3 } as const;

const ARRANGE_ICONS = {
  bottom: ArrowDownToLine,
  down: ArrowDown,
  top: ArrowUpToLine,
  up: ArrowUp,
} as const;

const PRESET_ICONS: Partial<Record<ViewportPreset, LucideIcon>> = {
  desktop: Monitor,
  mobile: Smartphone,
  tablet: Tablet,
};

export const iconOf = ({ act }: MenuAction): LucideIcon | undefined => {
  switch (act.kind) {
    case "ask":
      return act.newChat ? BotMessageSquare : Bot;
    case "variations":
      return Sparkles;
    case "comment":
      return MessageSquarePlus;
    case "wrap":
      return WRAP_ICONS[act.in];
    case "arrange":
      return ARRANGE_ICONS[act.to];
    case "preset":
      return PRESET_ICONS[act.preset];
    case "move":
      return act.by < 0 ? ArrowUp : ArrowDown;
    case "copyTo":
      return act.move ? FolderInput : Copy;
    // Items that say one thing or its opposite have an icon for each.
    case "hide":
      return act.hidden ? EyeOff : Eye;
    case "follow":
      return act.follow ? Eye : EyeOff;
    case "lock":
      return act.locked ? Lock : LockOpen;
    case "resolve":
      return act.resolved ? CircleCheck : Undo2;
    case "send":
      return act.threadId === null ? Bot : MessageSquarePlus;
    case "command":
      return COMMAND_ICONS[act.id];
    default:
      return ICONS[act.kind];
  }
};

/**
 * An element keeps the menu against it while it moves, and where it last was once it is gone: a
 * ⋮ shown only on hover is hidden as soon as the pointer leaves for the menu, and an element out
 * of the layout measures nothing, at the window's corner.
 */
const elementAnchor = (element: Element) => {
  let last = element.getBoundingClientRect();
  return {
    contextElement: element,
    getBoundingClientRect: () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        last = rect;
      }
      return last;
    },
  };
};

const pointAnchor = (anchor: MenuAnchor) =>
  anchor instanceof Element
    ? elementAnchor(anchor)
    : {
        getBoundingClientRect: () =>
          DOMRect.fromRect({ height: 0, width: 0, x: anchor.x, y: anchor.y }),
      };

const choose = (action: MenuAction) => {
  // Drawn before the menu closes, which reads where the focus goes from what is drawn.
  flushSync(() => useContextMenu.setState({ chosen: true }));
  runMenuAction(action);
};

/** An entry's icon: an item's by what it does, a submenu's by what it gathers. */
const entryIcon = (entry: MenuEntry): LucideIcon | undefined => {
  if (entry.kind === "submenu") {
    return SUBMENU_ICONS[entry.id];
  }
  return entry.kind === "item" ? iconOf(entry.action) : undefined;
};

/** An icon picked by what it stands for, drawn as its menu row sizes it. */
export const Glyph = ({ icon: Icon }: { icon: LucideIcon }) => <Icon />;

const isDestructive = (entry: MenuEntry) =>
  entry.kind === "item" && entry.destructive === true;

/**
 * The entries as groups, split where the menu has a separator. What deletes or removes comes
 * last, in a group of its own, whatever order the menu gave it in.
 */
const groupsOf = (entries: readonly MenuEntry[]) => {
  const groups: MenuEntry[][] = [[]];
  for (const entry of entries) {
    if (entry.kind === "separator") {
      groups.push([]);
    } else {
      groups.at(-1)?.push(entry);
    }
  }
  const last = entries.filter(isDestructive);
  const rest = groups
    .map((g) => g.filter((e) => !isDestructive(e)))
    .filter((g) => g.some((e) => e.kind !== "label"));
  return last.length > 0 ? [...rest, last] : rest;
};

/**
 * A group shows its icons when every entry of it has one, icons being all or none, and they
 * differ: a submenu's choices (the canvases to copy to, the pages to link to) would all carry
 * the submenu's, which says nothing.
 */
const iconsShown = (group: readonly MenuEntry[]) => {
  const icons = group
    .filter((e) => e.kind !== "label")
    .map((e) => entryIcon(e));
  return (
    icons.length > 0 &&
    icons.every((icon) => icon !== undefined) &&
    (icons.length === 1 || new Set(icons).size > 1)
  );
};

const Entry = ({
  entry,
  icons,
  inset,
}: {
  entry: MenuEntry;
  /** Whether its group shows icons. */
  icons: boolean;
  /** Whether its words line up with those of a group that shows icons. */
  inset: boolean;
}) => {
  const icon = icons ? entryIcon(entry) : undefined;
  switch (entry.kind) {
    case "separator":
      return null;
    case "label":
      return (
        <MenuGroup>
          <MenuGroupLabel className="max-w-64 truncate">
            {entry.label}
          </MenuGroupLabel>
        </MenuGroup>
      );
    case "submenu":
      return (
        <MenuSub>
          <MenuSubTrigger
            disabled={entry.disabled}
            // The primitive styles the attribute whatever its value: absent unless inset.
            inset={inset || undefined}
          >
            {icon ? <Glyph icon={icon} /> : null}
            {entry.label}
          </MenuSubTrigger>
          <MenuSubContent alignOffset={4} className="min-w-40">
            <Entries entries={entry.entries} />
          </MenuSubContent>
        </MenuSub>
      );
    default: {
      const keys = entry.command ? keysOf(entry.command) : undefined;
      return (
        <MenuItem
          disabled={entry.disabled}
          inset={inset || undefined}
          onSelect={() => choose(entry.action)}
          variant={entry.destructive ? "destructive" : "default"}
        >
          {icon ? <Glyph icon={icon} /> : null}
          <span className="truncate">{entry.label}</span>
          {entry.checked ? (
            // On the left, as a menu's check is, clear of the shortcut on the right.
            <span className="pointer-events-none absolute left-2 flex size-4 items-center justify-center">
              <Check />
            </span>
          ) : null}
          {keys ? <MenuShortcut>{keys}</MenuShortcut> : null}
          {entry.detail ? (
            <MenuShortcut className="pl-4 tabular-nums">
              {entry.detail}
            </MenuShortcut>
          ) : null}
        </MenuItem>
      );
    }
  }
};

const Entries = ({ entries }: { entries: readonly MenuEntry[] }) => {
  const groups = groupsOf(entries);
  const shown = groups.map(iconsShown);
  const anyIcons = shown.some(Boolean);
  // A menu with a ticked row leaves room on the left of every row for the tick.
  const anyChecks = entries.some(
    (e) => e.kind === "item" && e.checked !== undefined
  );
  return groups.map((group, g) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: a menu is drawn as it was read, group by group.
    <Fragment key={`group-${g}`}>
      {g > 0 ? <MenuSeparator /> : null}
      {group.map((entry, i) => (
        <Entry
          entry={entry}
          icons={shown[g] === true}
          inset={
            ((anyIcons && !shown[g]) || anyChecks) && entry.kind !== "label"
          }
          // biome-ignore lint/suspicious/noArrayIndexKey: two items may share a label (two canvases of one name).
          key={`${entry.kind}-${i}`}
        />
      ))}
    </Fragment>
  ));
};

const onOpenChange = (open: boolean) => {
  if (!open) {
    closeMenu();
  }
};

/**
 * The menu is about what was under the pointer: it goes when the canvas moves from under it, the
 * workspace changes, or what it was for is gone (an undo, an agent's edit, another tab).
 */
const useCloseWhenStale = (target: MenuTarget | null, open: boolean) => {
  useEffect(() => {
    if (!(open && target)) {
      return;
    }
    const stale = () => {
      if (menuFor(target) === null) {
        closeMenu();
      }
    };
    const { view, workspace } = useEditor.getState();
    const offs = [
      useDocuments.subscribe(stale),
      useProject.subscribe(stale),
      useComments.subscribe(stale),
      useAgents.subscribe(stale),
      useEditor.subscribe((s) => {
        if (s.view !== view || s.workspace !== workspace) {
          closeMenu();
        }
      }),
    ];
    return () => {
      for (const off of offs) {
        off();
      }
    };
  }, [target, open]);
};

export const ContextMenuHost = () => {
  const chosen = useContextMenu((s) => s.chosen);
  const open = useContextMenu((s) => s.open);
  const request = useContextMenu((s) => s.request);
  const target = request?.target ?? null;
  useCloseWhenStale(target, open);
  // What the menu holds is read when it opens; it is not a view that follows the editor.
  const entries = target ? menuFor(target) : null;
  const onElement = request?.anchor instanceof Element;
  // Made once a request, so an element's last place outlives the renders after it is hidden.
  const anchor = useMemo(
    () => (request ? pointAnchor(request.anchor) : null),
    [request]
  );
  // No trigger of ui-sdk's opens it, so it takes the focus here: its keys are heard at once, and
  // no item is lit before an arrow asks for one.
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open && request) {
      content.current?.focus({ preventScroll: true });
    }
  }, [open, request]);
  return (
    <Menu onOpenChange={onOpenChange} open={open && !!entries}>
      {request && anchor && entries ? (
        <MenuContent
          align={onElement ? "end" : "start"}
          alignOffset={onElement ? 0 : 4}
          anchor={anchor}
          className="w-auto min-w-52 max-w-80"
          // A dismissed menu gives the focus back where it was. A picked item decides where it
          // goes: a dialog's field, a comment being written, the text being edited.
          finalFocus={chosen ? "none" : "trigger"}
          key={request.id}
          ref={content}
          side={onElement ? "bottom" : "right"}
          sideOffset={onElement ? 4 : 0}
        >
          <Entries entries={entries} />
        </MenuContent>
      ) : null}
    </Menu>
  );
};
