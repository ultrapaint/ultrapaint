import { APP_FROM } from "@ultrapaint/contracts/component-names";
import type { ShapeKind } from "@ultrapaint/contracts/document";
import {
  type ElementId,
  newInstance,
} from "@ultrapaint/design-document/factories";
import { makeIdGenerator } from "@ultrapaint/design-document/ids";
import { SHAPE_LABELS } from "@ultrapaint/design-document/tree";
import {
  ArrowDown,
  ArrowRight,
  ChevronDown,
  Circle,
  Command as CommandIcon,
  Component,
  Grid3x3,
  Hand,
  Image,
  Maximize,
  MessageCircle,
  Moon,
  MousePointer2,
  PaintBucket,
  PenTool,
  Pentagon,
  Plus,
  Pointer,
  Scan,
  Scissors,
  Slash,
  Spline,
  Square,
  SquareDashed,
  Star,
  Sun,
  Type,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type * as React from "react";
import { type MouseEvent as ReactMouseEvent, useEffect } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { IconButton } from "../components/icon-button.tsx";
import { CommandKeys } from "../components/shortcut-sheet.tsx";
import { keysOf } from "../lib/commands.ts";
import {
  INSERTED_ELEMENTS,
  insertElement,
  insertNode,
  insertTarget,
} from "../lib/node-actions.ts";
import { zoomBy } from "../lib/shortcuts.ts";
import { openActions, useActions } from "../state/actions.ts";
import { setBoardTheme, useBoard } from "../state/board.ts";
import { nextView, zoomToFit, zoomToSelection } from "../state/camera.ts";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { useComments } from "../state/comments.ts";
import { useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { type Mode, useEditor } from "../state/editor.ts";
import { frameRefOf } from "../state/frame-ref.ts";
import { useIsolation } from "../state/isolation.ts";
import { useKeybindings } from "../state/keybindings.ts";
import { useSurface } from "../state/surface.ts";
import { ActionsBar } from "./actions-bar.tsx";
import { useShapeKind } from "./create-tool.ts";
import { TOOL } from "./tool-style.ts";
import { UndoRedo } from "./undo-redo.tsx";
import {
  type EditTool,
  leaveVectorEdit,
  setEditTool,
  useVectorEdit,
} from "./vector-edit.ts";

/** The shapes the Shape tool draws, as its menu lists them; those with a key name its command. */
const SHAPES: readonly {
  command?: string;
  icon: React.ReactNode;
  kind: ShapeKind;
}[] = [
  { command: "tool:rectangle", icon: <Square />, kind: "rectangle" },
  { command: "tool:ellipse", icon: <Circle />, kind: "ellipse" },
  { command: "tool:line", icon: <Slash />, kind: "line" },
  { icon: <Pentagon />, kind: "polygon" },
  { icon: <Star />, kind: "star" },
];

const shapeOf = (kind: ShapeKind) =>
  SHAPES.find((s) => s.kind === kind) ?? SHAPES[0];

/** The Shape tool's icon: the shape it draws now. */
const ShapeIcon = () => {
  const kind = useShapeKind((s) => s.kind);
  return <>{shapeOf(kind)?.icon}</>;
};

const ShapeTooltip = () => {
  const kind = useShapeKind((s) => s.kind);
  const shape = shapeOf(kind);
  return (
    <>
      {shape ? SHAPE_LABELS[shape.kind] : null}{" "}
      {shape?.command ? <CommandKeys id={shape.command} /> : null}
    </>
  );
};

/** One choice of a tool's menu: its icon, its name, and the command whose keys it shows. */
interface ToolChoice<V extends string> {
  command?: string | undefined;
  icon: React.ReactNode;
  label: string;
  value: V;
}

/**
 * The chevron right after a tool, opening the menu of what the tool does: as narrow as the
 * chevron, against its tool, so it reads as that tool's and not the next one's.
 */
const TOOL_CARET =
  "h-9 w-3.5 rounded-md px-0 text-muted-foreground data-popup-open:bg-accent";

/**
 * A tool's menu: its choices, the one in use checked at the start of its row, where the keys at
 * the end stay in one column. Picking one picks the tool.
 */
const ToolMenu = <V extends string>({
  choices,
  label,
  onPick,
  value,
}: {
  choices: readonly ToolChoice<V>[];
  label: string;
  onPick: (value: V) => void;
  value: V;
}) => {
  // The items show the keys now: the person's, when they change them.
  useKeybindings((s) => s.overrides);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={label}
            className={TOOL_CARET}
            size="icon"
            variant="ghost"
          />
        }
      >
        <ChevronDown className="size-3!" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="w-48"
        // Closed, it gives the focus to nothing, as a press on the tools takes none
        // (`keepFocusOff`): Space and the tools' keys stay the canvas's.
        finalFocus={false}
        side="top"
      >
        <DropdownMenuRadioGroup
          // The group's values are the choices' own.
          onValueChange={(next) => onPick(next as V)}
          value={value}
        >
          {choices.map((c) => (
            <DropdownMenuRadioItem closeOnClick key={c.value} value={c.value}>
              {c.icon}
              {c.label}
              {c.command ? (
                <DropdownMenuShortcut>{keysOf(c.command)}</DropdownMenuShortcut>
              ) : null}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const SHAPE_CHOICES: readonly ToolChoice<ShapeKind>[] = SHAPES.map((s) => ({
  command: s.command,
  icon: s.icon,
  label: SHAPE_LABELS[s.kind],
  value: s.kind,
}));

/** Which shape the Shape tool draws, in a plain menu beside it; picking one picks the tool. */
const ShapeMenu = () => {
  const kind = useShapeKind((s) => s.kind);
  const pick = (next: ShapeKind) => {
    useShapeKind.setState({ kind: next });
    useEditor.getState().setMode("shape");
  };
  return (
    <ToolMenu
      choices={SHAPE_CHOICES}
      label="Shapes"
      onPick={pick}
      value={kind}
    />
  );
};

/** `label` names the tool for a screen reader, as the tooltip names it on screen. */
const modes: {
  /** The command that picks it, whose keys its menu row shows. */
  command?: string;
  value: Mode;
  icon: React.ReactNode;
  label: string;
  tooltip: React.ReactNode;
}[] = [
  {
    command: "tool:select",
    icon: <MousePointer2 />,
    label: "Select",
    tooltip: (
      <>
        Select <CommandKeys id="tool:select" />
      </>
    ),
    value: "select",
  },
  {
    command: "tool:group",
    icon: <SquareDashed />,
    label: "Group",
    tooltip: (
      <>
        Group <CommandKeys id="tool:group" />
      </>
    ),
    value: "group",
  },
  {
    command: "tool:text",
    icon: <Type />,
    label: "Text",
    tooltip: (
      <>
        Text <CommandKeys id="tool:text" />
      </>
    ),
    value: "text",
  },
  {
    icon: <ShapeIcon />,
    label: "Shape",
    tooltip: <ShapeTooltip />,
    value: "shape",
  },
  {
    command: "tool:pen",
    icon: <PenTool />,
    label: "Pen",
    tooltip: (
      <>
        Pen <CommandKeys id="tool:pen" />
      </>
    ),
    value: "pen",
  },
  {
    command: "tool:interact",
    icon: <Pointer />,
    label: "Interact",
    tooltip: (
      <>
        Interact <CommandKeys id="tool:interact" />
      </>
    ),
    value: "interact",
  },
  {
    command: "tool:pan",
    icon: <Hand />,
    label: "Pan",
    tooltip: (
      <>
        Pan <CommandKeys id="tool:pan" /> or hold <Kbd>Space</Kbd>
      </>
    ),
    value: "pan",
  },
  {
    command: "tool:comment",
    icon: <MessageCircle />,
    label: "Comment",
    tooltip: (
      <>
        Comment <CommandKeys id="tool:comment" />
      </>
    ),
    value: "comment",
  },
];

const onModeChange = (next: readonly unknown[]) => {
  const v = next[0] as Mode | undefined;
  if (v) {
    useEditor.getState().setMode(v);
  }
  // Picking the comment tool is asking to see the comments.
  if (v === "comment" && !useComments.getState().visible) {
    useComments.getState().toggleVisible();
  }
};

const zoomOut = () => zoomBy(0.8);
const zoomIn = () => zoomBy(1.25);
const toggleGrid = () => useCanvasGrid.getState().toggle();

const ZoomPresetItem = ({ pct }: { pct: number }) => {
  const onClick = () => zoomBy(pct / 100 / nextView().zoom);
  return (
    <DropdownMenuItem className="pl-8" onClick={onClick}>
      {pct}%
    </DropdownMenuItem>
  );
};

/**
 * The zoom level as a whole percentage: drawn on its own, so a zoom redraws this text alone and not
 * the menu around it, once a frame.
 */
const ZoomLevel = () => {
  const pct = useEditor((s) => Math.round(s.view.zoom * 100));
  return <>{pct}%</>;
};

/** The zoom level and its menu, at the end of the tools. */
const ZoomMenu = () => {
  const grid = useCanvasGrid((s) => s.visible);
  // The items show the keys now: the person's, when they change them.
  useKeybindings((s) => s.overrides);
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  aria-label="Zoom"
                  className="h-9 w-[4.5rem] justify-between gap-0.5 rounded-lg px-2 tabular-nums data-popup-open:bg-accent"
                  variant="ghost"
                />
              }
            />
          }
        >
          <ZoomLevel />
          <ChevronDown className="size-3.5! text-muted-foreground" />
        </TooltipTrigger>
        <TooltipContent side="top">Zoom</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-52" side="top">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={zoomIn}>
            <ZoomIn />
            Zoom in
            <DropdownMenuShortcut>{keysOf("zoomIn")}</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={zoomOut}>
            <ZoomOut />
            Zoom out
            <DropdownMenuShortcut>{keysOf("zoomOut")}</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={zoomToFit}>
            <Maximize />
            Zoom to fit
            <DropdownMenuShortcut>{keysOf("zoomFit")}</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={zoomToSelection}>
            <Scan />
            Zoom to selection
            <DropdownMenuShortcut>
              {keysOf("zoomSelection")}
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {[50, 100, 200].map((pct) => (
            <ZoomPresetItem key={pct} pct={pct} />
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={toggleGrid}>
            <Grid3x3 />
            {grid ? "Hide grid" : "Show grid"}
            <DropdownMenuShortcut>{keysOf("grid")}</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const ELEMENT_ICONS: Partial<Record<ElementId, React.ReactNode>> = {
  column: <ArrowDown />,
  image: <Image />,
  paragraph: <Type />,
  row: <ArrowRight />,
};

/** The elements, inserted into the selection as the Library inserts a component. */
const InsertItems = () => {
  // Read as the menu opens: where they go is the selection's at that moment.
  const target = insertTarget();
  return (
    <DropdownMenuGroup>
      {INSERTED_ELEMENTS.map((element) => (
        <DropdownMenuItem
          disabled={target === null}
          key={element.id}
          onClick={() => insertElement(element.id)}
        >
          {ELEMENT_ICONS[element.id]}
          {element.name}
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  );
};

/**
 * The components, inserted into the selection: on an app component's board, where the Library is
 * the navigation, what its tree edited in place is built with besides the elements. The one
 * edited is not among them.
 */
const InsertComponents = () => {
  const catalogue = useComponents((s) => s.catalogue);
  const editing = useIsolation((s) => s.isolated?.component);
  const target = insertTarget();
  const listed = catalogue
    .filter((c) => c.name !== editing)
    .toSorted(
      (a, b) =>
        Number(b.importFrom === APP_FROM) - Number(a.importFrom === APP_FROM) ||
        a.name.localeCompare(b.name)
    );
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={target === null}>
        <Component />
        Component
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-80 w-44 overflow-y-auto">
        {listed.map((c) => (
          <DropdownMenuItem
            key={`${c.importFrom}:${c.name}`}
            onClick={() => insertNode(newInstance(c, makeIdGenerator()))}
          >
            {c.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
};

/** The first of the tools (ADR 0016): the elements a design is built of, in a plain menu. */
const InsertMenu = ({ components = false }: { components?: boolean }) => (
  <DropdownMenu>
    <Tooltip>
      <TooltipTrigger
        render={
          <DropdownMenuTrigger
            render={
              <Button
                aria-label="Insert"
                className={cn(TOOL, "data-popup-open:bg-accent")}
                size="icon"
                variant="ghost"
              />
            }
          />
        }
      >
        <Plus />
      </TooltipTrigger>
      <TooltipContent side="top">Insert</TooltipContent>
    </Tooltip>
    <DropdownMenuContent align="start" className="w-48" side="top">
      <InsertItems />
      {components ? <InsertComponents /> : null}
    </DropdownMenuContent>
  </DropdownMenu>
);

/**
 * The theme a board view's boards are drawn in, its first two (light and dark): not on Color,
 * which draws them side by side, nor for a design with one theme.
 */
const ThemeSwitch = () => {
  const themes = useDesignSystem(
    useShallow((s) => s.designSystem?.themes ?? ["light", "dark"])
  );
  const color = useBoard(
    (s) => s.open?.view === "system" && s.open.item === "color"
  );
  const theme = useBoard((s) => s.theme);
  const [light, dark] = themes;
  if (color || light === undefined || dark === undefined) {
    return null;
  }
  // The first theme is the design's own: drawn in it, a board names none.
  const onChange = (next: readonly unknown[]) => {
    const picked = next[0] as string | undefined;
    if (picked !== undefined) {
      setBoardTheme(picked === light ? null : picked);
    }
  };
  return (
    <>
      <ToolbarDivider />
      <ToggleGroup
        onValueChange={onChange}
        spacing={0.5}
        value={[theme ?? light]}
      >
        {[
          { icon: <Sun />, label: `Draw in ${light}`, value: light },
          { icon: <Moon />, label: `Draw in ${dark}`, value: dark },
        ].map((t) => (
          <Tooltip key={t.value}>
            <TooltipTrigger
              render={
                <ToggleGroupItem
                  aria-label={t.label}
                  className={cn(
                    TOOL,
                    "aria-pressed:bg-accent data-pressed:bg-accent"
                  )}
                  value={t.value}
                >
                  {t.icon}
                </ToggleGroupItem>
              }
            />
            <TooltipContent side="top">{t.label}</TooltipContent>
          </Tooltip>
        ))}
      </ToggleGroup>
    </>
  );
};

/** A short rule between the tools' groups, centred on their line. */
const ToolbarDivider = () => (
  <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-foreground/15" />
);

/**
 * The canvas's tools, floating in one row at the bottom of the canvas, as Figma's are: Insert,
 * the tools, Actions, undo and redo, then the zoom. On a board view, its few tools and the theme it
 * draws in. While the Actions bar is open, it is in their place.
 */
export const Toolbar = () => {
  const actions = useActions((s) => s.open);
  return actions ? <ActionsBar /> : <Tools />;
};

/**
 * Search and ask, after the tools: what opens the Actions bar in their place, as ⌘K does.
 */
const ActionsButton = () => (
  <IconButton
    className={TOOL}
    label="Actions"
    onClick={openActions}
    side="top"
    tooltip={
      <>
        Actions <CommandKeys id="palette" />
      </>
    }
  >
    <CommandIcon />
  </IconButton>
);

const PRESSED =
  "aria-pressed:bg-brand aria-pressed:text-brand-foreground data-pressed:bg-brand data-pressed:text-brand-foreground";

type ModeTool = (typeof modes)[number];

/** A tool's button in the row, its name and keys in its tooltip. */
const ModeButton = ({ mode }: { mode: ModeTool }) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <ToggleGroupItem
          aria-label={mode.label}
          className={cn(TOOL, PRESSED)}
          value={mode.value}
        >
          {mode.icon}
        </ToggleGroupItem>
      }
    />
    <TooltipContent side="top">{mode.tooltip}</TooltipContent>
  </Tooltip>
);

/** A tool and the chevron of its menu, held together, a little apart from the next tool. */
const WithMenu = ({ children }: { children: React.ReactNode }) => (
  <span className="mr-1 flex items-center">{children}</span>
);

/** The pointer tools, in their menu's order. */
const POINTER_MODES: readonly Mode[] = ["select", "pan", "interact"];

/** The pointer tool last picked: what the pointer group's button picks again. */
const usePointerTool = create<{ mode: Mode }>(() => ({ mode: "select" }));

/** Picking a pointer tool, by its button, its menu or its keys, makes it the group's. */
const useFollowPointerTool = () =>
  useEffect(() => {
    const keep = (mode: Mode) => {
      if (POINTER_MODES.includes(mode)) {
        usePointerTool.setState({ mode });
      }
    };
    keep(useEditor.getState().mode);
    return useEditor.subscribe((s, prev) => {
      if (s.mode !== prev.mode) {
        keep(s.mode);
      }
    });
  }, []);

/**
 * What the pointer does, as one tool with a menu (as Figma's Move and Hand are): select, pan, use
 * the page. The button is the one in use, or the last one picked while another tool is; one alone
 * has no menu.
 */
const PointerTools = ({
  effective,
  shown,
}: {
  effective: Mode;
  shown: readonly ModeTool[];
}) => {
  useFollowPointerTool();
  const last = usePointerTool((s) => s.mode);
  // Holding Space shows the hand here, pressed, for as long as it pans.
  const current =
    shown.find((m) => m.value === effective) ??
    shown.find((m) => m.value === last) ??
    shown[0];
  if (!current) {
    return null;
  }
  if (shown.length === 1) {
    return <ModeButton mode={current} />;
  }
  const choices = POINTER_MODES.flatMap((mode) =>
    shown.filter((m) => m.value === mode)
  );
  return (
    <WithMenu>
      <ModeButton mode={current} />
      <ToolMenu
        choices={choices}
        label="Pointer tools"
        onPick={(next) => onModeChange([next])}
        value={current.value}
      />
    </WithMenu>
  );
};

const ModeItem = ({ mode }: { mode: ModeTool }) =>
  mode.value === "shape" ? (
    <WithMenu>
      <ModeButton mode={mode} />
      <ShapeMenu />
    </WithMenu>
  ) : (
    <ModeButton mode={mode} />
  );

/** The tools of a vector opened for its points (ADR 0027), in the place of the canvas's. */
const EDIT_TOOLS: readonly {
  icon: React.ReactNode;
  label: string;
  tool: EditTool;
}[] = [
  { icon: <MousePointer2 />, label: "Move points", tool: "move" },
  { icon: <PenTool />, label: "Pen: add points", tool: "pen" },
  { icon: <Spline />, label: "Bend", tool: "bend" },
  {
    icon: <PaintBucket />,
    label: "Paint bucket: fill or empty an area",
    tool: "paint",
  },
  { icon: <Scissors />, label: "Cut a segment", tool: "cut" },
];

const onEditToolChange = (next: readonly unknown[]) => {
  const tool = next[0] as EditTool | undefined;
  if (tool) {
    setEditTool(tool);
  }
};

const EditTools = () => {
  const tool = useVectorEdit((s) => s.tool);
  return (
    <>
      <ToggleGroup
        onValueChange={onEditToolChange}
        spacing={0.5}
        value={[tool]}
      >
        {EDIT_TOOLS.map((t) => (
          <Tooltip key={t.tool}>
            <TooltipTrigger
              render={
                <ToggleGroupItem
                  aria-label={t.label}
                  className={cn(TOOL, PRESSED)}
                  value={t.tool}
                >
                  {t.icon}
                </ToggleGroupItem>
              }
            />
            <TooltipContent side="top">{t.label}</TooltipContent>
          </Tooltip>
        ))}
      </ToggleGroup>
      <Button
        className="ml-0.5 h-9 rounded-lg px-3"
        onClick={() => leaveVectorEdit()}
        variant="ghost"
      >
        Done
      </Button>
    </>
  );
};

/**
 * Whether an event happened on the tools themselves. A menu the tools open is portaled out of
 * them, but its events still pass through their React handlers, and a menu keeps its own focus
 * and its Space.
 */
const onTheTools = (e: { currentTarget: Element; target: EventTarget }) =>
  e.target instanceof Node && e.currentTarget.contains(e.target);

/**
 * A press on the tools moves no focus to them, as Figma's tools take none: the focus left on a
 * tool would take the keys meant for the canvas. What had it (a panel's field) lets go of it, as
 * a press on the canvas makes it.
 */
const keepFocusOff = (e: ReactMouseEvent<HTMLElement>) => {
  if (!onTheTools(e)) {
    return;
  }
  e.preventDefault();
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused !== document.body) {
    focused.blur();
  }
};

/**
 * Space never presses a tool: it is the hand's, held (`useSpacePan`), and where the window leaves
 * it alone (a dialog open) it does not pick the tool that has the focus either. It is stopped
 * before the tool hears it, since a toggle group's item clicks on a prevented Space too.
 */
const keepSpaceOff = (e: React.KeyboardEvent<HTMLElement>) => {
  if (e.key === " " && onTheTools(e)) {
    e.preventDefault();
    e.stopPropagation();
  }
};

const Tools = () => {
  // Holding Space pans for as long as it is held; the strip shows the tool in effect.
  const effective = useEditor((s) => (s.spacePan ? "pan" : s.mode));
  // A board view has no elements to insert and a few tools (ADR 0016), and draws in a theme;
  // but an app component's tree edited in place on its board is built as on a page.
  const surface = useSurface();
  const onBoard = surface.kind === "board";
  const building = useIsolation(
    (s) => s.isolated !== null && frameRefOf(s.isolated.frame).kind === "board"
  );
  const shown = modes.filter((m) => surface.modes.includes(m.value));
  const editingPoints = useVectorEdit((s) => s.target !== null);

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the presses and keys are kept off the tools' buttons, which stay reachable by Tab and Enter.
    <div
      aria-label="Tools"
      className="floating pointer-events-auto flex items-center gap-0.5 p-1"
      onKeyDownCapture={keepSpaceOff}
      onKeyUpCapture={keepSpaceOff}
      onMouseDown={keepFocusOff}
      role="toolbar"
    >
      {onBoard && !building ? null : (
        <>
          <InsertMenu components={building} />
          <ToolbarDivider />
        </>
      )}
      {editingPoints ? (
        <EditTools />
      ) : (
        <ToggleGroup
          onValueChange={onModeChange}
          spacing={0.5}
          value={[effective]}
        >
          <PointerTools
            effective={effective}
            shown={shown.filter((m) => POINTER_MODES.includes(m.value))}
          />
          {shown
            .filter((m) => !POINTER_MODES.includes(m.value))
            .map((m) => (
              <ModeItem key={m.value} mode={m} />
            ))}
        </ToggleGroup>
      )}
      <ToolbarDivider />
      <ActionsButton />
      {onBoard ? <ThemeSwitch /> : null}
      <ToolbarDivider />
      <UndoRedo />
      <ToolbarDivider />
      <ZoomMenu />
    </div>
  );
};
