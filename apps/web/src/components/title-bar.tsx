/**
 * The top of the editor's two cards: the project's row at the top of the left card, with search
 * and the left panel's toggle, and the right panel's toggle. Put away, each card is its top row
 * alone (ADR 0016). In the desktop app on a Mac the
 * project's row is the window's title bar: the window's buttons sit at its start, and dragging it
 * moves the window.
 */

import {
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Search,
  X,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { Badge } from "@/components/ui/badge";
import { Kbd } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { chooseFolder } from "../lib/project-setup.ts";
import { openActions } from "../state/actions.ts";
import { type RightTab, useEditor } from "../state/editor.ts";
import { showPageCanvas, showRightPanel, usePanels } from "../state/panels.ts";
import { useProject } from "../state/project.ts";
import { useWindowChrome } from "../state/window-controls.ts";
import { CutText } from "./cut-text.tsx";
import { Logo } from "./logo.tsx";
import { ProjectMenu } from "./project-menu.tsx";
import { CommandKeys } from "./shortcut-sheet.tsx";

/** Where the cards sit: this far from the window's edges, and this tall. */
export const EDGE = 8;
const TITLE_HEIGHT = 48;

/**
 * The open project's button, which opens its menu (ADR 0005), or the way to set one up when
 * none is.
 */
const ProjectName = () => {
  const configured = useProject((s) => s.info.configured);
  if (!configured) {
    return (
      <button
        className="window-no-drag min-w-0 truncate rounded-md px-2 text-left font-body-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={chooseFolder}
        type="button"
      >
        Choose a folder
      </button>
    );
  }
  return (
    <div className="window-no-drag min-w-0">
      <ProjectMenu />
    </div>
  );
};

/**
 * A run that never saves (`--ephemeral`): a status, not an error, so the system's neutral badge
 * with the warning's dot beside its words, quieter than the name, and why in its tooltip. An
 * unsaved session that saves on the first change shows nothing (ADR 0007).
 */
export const Unsaved = () => {
  const storage = useProject((s) => s.info.storage);
  if (storage.mode !== "ephemeral" || storage.saveOnChange) {
    return null;
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Badge
            className="window-no-drag h-6 shrink-0 gap-1.5 bg-foreground/6 px-2 text-muted-foreground"
            render={<span />}
          />
        }
      >
        <span aria-hidden className="size-1.5 rounded-full bg-warning" />
        Not saved
      </TooltipTrigger>
      <TooltipContent className="max-w-64" side="bottom">
        Started with --ephemeral, so nothing is saved: settings and chats go
        when Ultrapaint stops.
      </TooltipContent>
    </Tooltip>
  );
};

/** A button of the top cards, with its tooltip and key under it. */
const TopButton = ({
  children,
  command,
  label,
  name,
  onClick,
  pressed,
}: {
  children: ReactNode;
  /** The command it is, whose keys the tooltip shows. */
  command?: string;
  label: string;
  /** What finds it again once it is drawn somewhere else (`keepFocus`). */
  name?: string;
  onClick: () => void;
  pressed?: boolean;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <button
          aria-label={label}
          aria-pressed={pressed}
          className="window-no-drag flex size-control shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent aria-pressed:text-foreground [&_svg]:size-4"
          data-top-button={name}
          onClick={onClick}
          type="button"
        />
      }
    >
      {children}
    </TooltipTrigger>
    <TooltipContent side="bottom">
      {label}
      {command ? <CommandKeys id={command} /> : null}
    </TooltipContent>
  </Tooltip>
);

/**
 * A labelled button floating over the canvas, alone in its card: a way out of a place (Back to
 * canvas, Close presentation), its keys in its tooltip.
 */
export const WayOut = ({
  children,
  command,
  keys,
  onClick,
}: {
  children: ReactNode;
  /** The command it is, whose keys the tooltip shows. */
  command?: string;
  /** Its keys, when it is no command. */
  keys?: string;
  onClick: () => void;
}) => (
  <div className="floating glass pointer-events-auto flex h-11 shrink-0 items-center px-1.5">
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            className="window-no-drag flex h-control shrink-0 items-center gap-1.5 rounded-md pr-2.5 pl-2 font-control outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:text-muted-foreground"
            onClick={onClick}
            type="button"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {command ? <CommandKeys id={command} /> : <Kbd>{keys}</Kbd>}
      </TooltipContent>
    </Tooltip>
  </div>
);

const play = () => useEditor.getState().setWorkspace("presentation");

/**
 * Play (ADR 0016): the presentation, from beside the right panel's toggle, where it is drawn whether
 * the panel is out, put away, or not drawn with nothing selected.
 */
export const PlayButton = () => (
  <TopButton
    command="workspace:presentation"
    label="Play presentation"
    onClick={play}
  >
    <Play />
  </TopButton>
);

/**
 * The top right corner with no right panel drawn: Play alone, or in the presentation, × Close
 * presentation, back to the page canvas as it was left (ADR 0016).
 */
export const PlayCorner = () => {
  const presentation = useEditor((s) => s.workspace === "presentation");
  if (presentation) {
    return (
      <WayOut command="workspace:design" onClick={showPageCanvas}>
        <X />
        Close presentation
      </WayOut>
    );
  }
  return (
    <div className="floating glass pointer-events-auto flex h-11 shrink-0 items-center px-1.5">
      <PlayButton />
    </div>
  );
};

const toggleLeft = () => usePanels.getState().toggleLeft();
const toggleRight = () => usePanels.getState().toggleRight();

/**
 * The project, the top row of the left card, the same in the desktop app and in a browser (ADR
 * 0107, 0126): the mark, which opens nothing, at the rail's icons' size and centred over their
 * column, a thin vertical rule, then the project's icon and name opening its menu; then search
 * (every command, ⌘K) and the left panel's toggle. On a Mac desktop window the window's buttons
 * sit at its start.
 */
export const TitleRow = () => {
  const chrome = useWindowChrome();
  const hidden = usePanels((s) => s.left);
  const PanelIcon = hidden ? PanelLeftOpen : PanelLeftClose;
  const style: CSSProperties = {
    height: TITLE_HEIGHT,
    // The buttons reach this far from the window's edge; the card begins EDGE from it.
    paddingLeft: chrome.inset > 0 ? chrome.inset - EDGE : undefined,
  };
  return (
    <header
      className={cn(
        "flex shrink-0 items-center gap-2.5 px-1.5",
        chrome.drag && "window-drag"
      )}
      style={style}
    >
      {/* As wide as a rail item, so the mark stands over the rail's icons, at their size. */}
      <span className="flex size-8 shrink-0 items-center justify-center">
        <Logo className="size-[18px]" />
      </span>
      <Separator
        className="data-vertical:h-4 data-vertical:self-center"
        orientation="vertical"
      />
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <ProjectName />
        <Unsaved />
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <TopButton command="palette" label="Search" onClick={openActions}>
          <Search />
        </TopButton>
        <TopButton
          command="toggleLeft"
          label={hidden ? "Show the left panel" : "Hide the left panel"}
          onClick={toggleLeft}
        >
          <PanelIcon />
        </TopButton>
      </div>
    </header>
  );
};

/**
 * Makes `change` and moves the focus to `target` in what it drew: the right panel shown or put
 * away is drawn in place of the row the focused control was on, which goes with the focus.
 */
const keepFocus = (change: () => void, target: string) => {
  flushSync(change);
  document.querySelector<HTMLElement>(target)?.focus();
};

const RIGHT_TOGGLE = "[data-top-button=right-panel]";

/**
 * The right panel's toggle, at the end of its tabs' row or of the board inspector's header, Play
 * before it: in the same place whether the panel is out or put away, where the row is all that is
 * left of it.
 */
export const RightPanelToggle = () => {
  const hidden = usePanels((s) => s.right);
  const PanelIcon = hidden ? PanelRightOpen : PanelRightClose;
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      <PlayButton />
      <TopButton
        command="toggleRight"
        label={hidden ? "Show the right panel" : "Hide the right panel"}
        name="right-panel"
        onClick={() => keepFocus(toggleRight, RIGHT_TOGGLE)}
      >
        <PanelIcon />
      </TopButton>
    </div>
  );
};

/** A tab's sides in the right panel: they give first in a panel narrower than it starts. */
const RIGHT_TAB = "px-2 @max-[300px]:px-1";

/**
 * The right panel's tabs, Design, Code and Presentation (ADR 0016), in a `Tabs` that says which one
 * is open. At the panel's narrowest the longest name is cut, so Play and the toggle keep their place.
 */
export const RightTabsList = () => {
  // The keyboard's focus is on Presentation, the one tab a narrow panel cuts.
  const [focused, setFocused] = useState(false);
  return (
    <TabsList className="min-w-0" data-right-tabs variant="default">
      <TabsTab className={cn("shrink-0", RIGHT_TAB)} value="design">
        Design
      </TabsTab>
      <TabsTab className={cn("shrink-0", RIGHT_TAB)} value="code">
        Code
      </TabsTab>
      <TabsTab
        className={cn("min-w-0 flex-auto", RIGHT_TAB)}
        onBlur={() => setFocused(false)}
        onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))}
        value="presentation"
      >
        <CutText className="block truncate" reveal={focused}>
          Presentation
        </CutText>
      </TabsTab>
    </TabsList>
  );
};

const showTab = (value: unknown) =>
  keepFocus(
    () => showRightPanel(value as RightTab),
    "[data-right-tabs] [role=tab][aria-selected=true]"
  );

/**
 * The right panel put away: its top row alone, as the left card put away is its project's row
 * (ADR 0016). Its tabs, none of them open, each bring the panel back on itself, and its toggle
 * stays where it is with the panel out. The focus follows into the panel brought back. On a board view, whose inspector has no tabs, the toggle
 * alone.
 */
export const RightPanelPutAway = ({ tabs }: { tabs: boolean }) => (
  <div className="floating glass pointer-events-auto flex h-11 shrink-0 items-center gap-2 px-1.5">
    {tabs ? (
      <Tabs onValueChange={showTab} value={null}>
        <RightTabsList />
      </Tabs>
    ) : null}
    <RightPanelToggle />
  </div>
);
