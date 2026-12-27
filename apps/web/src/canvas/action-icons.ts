/**
 * The icons of the Actions bar's rows: what a menu's action does, and the editor's commands by
 * their id. The menus themselves are words alone (ADR 0016).
 */
import type { ViewportPreset } from "@ultrapaint/contracts/pages";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowRight,
  ArrowUp,
  ArrowUpToLine,
  Bot,
  BotMessageSquare,
  Brush,
  CheckCheck,
  Circle,
  CircleCheck,
  CircleDashed,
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
import type { MenuAction } from "../lib/menu-actions.ts";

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

/** The commands' own, by their id in `commands.ts`. */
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
