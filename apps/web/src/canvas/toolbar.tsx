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
  Check,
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
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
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

/** Which shape the Shape tool draws, in a plain menu beside it; picking one picks the tool. */
const ShapeMenu = () => {
  const kind = useShapeKind((s) => s.kind);
  const pick = (next: ShapeKind) => {
    useShapeKind.setState({ kind: next });
    useEditor.getState().setMode("shape");
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label="Shapes"
            className="h-9 w-4 rounded-md px-0 text-muted-foreground data-popup-open:bg-accent"
            size="icon"
            variant="ghost"
          />
        }
      >
        <ChevronDown className="size-3!" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44" side="top">
        <DropdownMenuGroup>
          {SHAPES.map((s) => (
            <DropdownMenuItem key={s.kind} onClick={() => pick(s.kind)}>
              {s.icon}
              {SHAPE_LABELS[s.kind]}
              {s.command ? (
                <DropdownMenuShortcut>{keysOf(s.command)}</DropdownMenuShortcut>
              ) : null}
              {s.kind === kind ? <Check className="ml-auto" /> : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** `label` names the tool for a screen reader, as the tooltip names it on screen. */
const modes: {
  value: Mode;
  icon: React.ReactNode;
  label: string;
  tooltip: React.ReactNode;
}[] = [
  {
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

const ModeItem = ({ mode }: { mode: (typeof modes)[number] }) => (
  <>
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
    {mode.value === "shape" ? <ShapeMenu /> : null}
  </>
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
    <div
      aria-label="Tools"
      className="floating pointer-events-auto flex items-center gap-0.5 p-1"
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
          {shown.map((m) => (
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
