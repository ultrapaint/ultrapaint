import type { Page } from "@ultrapaint/contracts/pages";
import { basePathOf } from "@ultrapaint/shared/route";
import { Plus, Route } from "lucide-react";
import type { ReactNode } from "react";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@/components/ui/menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { CutText } from "../components/cut-text.tsx";
import { IconButton } from "../components/icon-button.tsx";
import { NoFolder } from "../components/no-folder.tsx";
import { PanelEmpty } from "../components/panel.tsx";
import {
  ROW_MENU,
  TargetMenuButton,
} from "../components/target-menu-button.tsx";
import { editPageUrl, newRoutedPage } from "../lib/page-actions.ts";
import { openMenuAt } from "../state/context-menu.ts";
import { useEditor } from "../state/editor.ts";
import {
  statusLabel,
  tokensWaiting,
  useImplementation,
} from "../state/implementation.ts";
import { goTo } from "../state/location.ts";
import { useProject } from "../state/project.ts";

interface Entry {
  page: Page;
  /** The page in its states (ADR 0017), in the canvas's order of states. */
  states: Page[];
}

const isBase = (p: Page) => p.state === undefined;

/**
 * The canvas's routes, one row each in the order of their URLs, with the page's states under
 * it. A draft, a page without a route, is not in the presentation (ADR 0011). A route serves one
 * page, drawn as its variations in use draw it (ADR 0021).
 */
const entriesOf = (pages: readonly Page[], states: readonly string[]) => {
  const rank = (p: Page) => states.indexOf(p.state ?? "");
  const entries: Entry[] = pages
    .filter((p) => isBase(p) && p.route !== undefined)
    .map((page) => ({
      page,
      states: pages
        .filter((p) => !isBase(p) && basePathOf(p.path) === page.path)
        .sort((a, b) => rank(a) - rank(b)),
    }));
  return entries.sort((a, b) =>
    (a.page.route ?? "").localeCompare(b.page.route ?? "")
  );
};

/** Gives the canvas a route: a new page that serves one, or one of its drafts given one. */
const NewRoute = ({ drafts }: { drafts: readonly Page[] }) => (
  <Menu>
    <MenuTrigger
      render={
        <IconButton
          className="text-muted-foreground"
          size="icon-sm"
          tooltip="New route"
          variant="ghost"
        />
      }
    >
      <Plus />
    </MenuTrigger>
    <MenuContent align="end" className="w-60">
      <MenuGroup>
        <MenuItem onSelect={() => newRoutedPage()}>
          New page with a route…
        </MenuItem>
        {drafts.length > 0 ? (
          <MenuSub>
            <MenuSubTrigger>Give a draft a route</MenuSubTrigger>
            <MenuSubContent className="max-h-80 w-56 overflow-y-auto">
              {drafts.map((draft) => (
                <MenuItem key={draft.id} onSelect={() => editPageUrl(draft)}>
                  <span className="min-w-0 flex-1 truncate">{draft.name}</span>
                </MenuItem>
              ))}
            </MenuSubContent>
          </MenuSub>
        ) : null}
      </MenuGroup>
    </MenuContent>
  </Menu>
);

/**
 * The routes of the open canvas, which are what the presentation shows (ADR 0011): each with the
 * page that serves it. The presentation is for clicking through: a row opens its route, and the +
 * gives the canvas another.
 */
export const Routes = () => {
  const configured = useProject((s) => s.info.configured);
  const pages = useProject((s) => s.pages);
  const canvases = useProject((s) => s.canvases);
  const canvas = useEditor((s) => s.canvas);
  const info = canvases.find((c) => c.id === canvas);

  if (!configured) {
    return <NoFolder />;
  }

  const inCanvas = pages.filter((p) => p.canvas === canvas);
  const entries = entriesOf(inCanvas, info?.states ?? []);
  const drafts = inCanvas
    .filter((p) => isBase(p) && p.route === undefined)
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-2 pr-2 pl-4">
        <h2 className="flex-1 truncate font-heading-xsmall">Routes</h2>
        <NewRoute drafts={drafts} />
      </div>
      {entries.length === 0 ? (
        <PanelEmpty icon={<Route />} title="No routes yet">
          The presentation clicks through the pages that serve a route. Give one
          a route with +, or from its name on the canvas.
        </PanelEmpty>
      ) : (
        <div className="flex flex-col gap-0.5 px-2 pb-2">
          {entries.map((entry) => (
            <PageRow
              entry={entry}
              home={info?.home ?? "/"}
              key={entry.page.id}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/** A row, filled while the presentation is on its page, with the page's ⋯ under the pointer. */
const RowShell = ({
  active,
  children,
  page,
}: {
  active: boolean;
  children: ReactNode;
  page: Page;
}) => (
  // biome-ignore lint/a11y/noStaticElementInteractions: the right-click repeats the row's ⋯, which the keyboard reaches
  // biome-ignore lint/a11y/noNoninteractiveElementInteractions: as above
  <div
    className={cn(
      "group flex h-row items-center rounded-md pr-1 transition-colors duration-100",
      active ? "bg-accent" : "hover:bg-accent/50"
    )}
    onContextMenu={(e) => openMenuAt(e, { kind: "page", pageId: page.id })}
  >
    {children}
    <TargetMenuButton
      className={ROW_MENU}
      name={page.name}
      target={{ kind: "page", pageId: page.id }}
    />
  </div>
);

const ROW_BUTTON =
  "flex h-full min-w-0 flex-1 items-center gap-2 rounded-md pr-1 text-left font-body text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

const openPage = (page: Page) => goTo({ page: page.id });

const PageRow = ({ entry, home }: { entry: Entry; home: string }) => {
  const { page } = entry;
  const active = useEditor((s) => s.activePage === page.id);
  return (
    <>
      <RowShell active={active} page={page}>
        <button
          aria-current={active && "page"}
          className={ROW_BUTTON}
          onClick={() => openPage(page)}
          style={{ paddingLeft: 8 }}
          type="button"
        >
          {/* The route first, the page that serves it after. */}
          <CutText
            className="min-w-0 shrink-0 truncate"
            tip={`${page.route}${page.route === home ? " (home)" : ""} · ${page.file}`}
          >
            {page.route}
          </CutText>
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            {page.name}
          </span>
          <StatusDot target={page.id} />
        </button>
      </RowShell>
      {entry.states.map((state) => (
        <StateRow key={state.id} page={state} />
      ))}
    </>
  );
};

/**
 * Where a page stands with its code (ADR 0017): nothing while it is a draft or an exploration,
 * which no code draws (ADR 0017), a dot otherwise — ready, implemented, or changed since on one
 * side or both.
 */
const StatusDot = ({ target }: { target: string }) => {
  const item = useImplementation((s) => s.byTarget[target]);
  if (!item || item.status === "draft" || item.status === "exploration") {
    return null;
  }
  const color = tokensWaiting(item)
    ? "bg-warning"
    : {
        changed: "bg-warning",
        implemented: "bg-success",
        ready: "bg-primary",
      }[item.status];
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={statusLabel(item)}
            className={cn("size-1.5 shrink-0 rounded-full", color)}
            role="img"
          />
        }
      />
      <TooltipContent>{statusLabel(item)}</TooltipContent>
    </Tooltip>
  );
};

/** The page in a state (ADR 0017), which a link opens. */
const StateRow = ({ page }: { page: Page }) => {
  const active = useEditor((s) => s.activePage === page.id);
  return (
    <RowShell active={active} page={page}>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              aria-current={active && "page"}
              className={ROW_BUTTON}
              onClick={() => openPage(page)}
              style={{ paddingLeft: 24 }}
              type="button"
            />
          }
        >
          {/* Under its page, named by its state. */}
          <span className="min-w-0 flex-1 truncate">{page.state}</span>
          <StatusDot target={page.id} />
          <span className="shrink-0 font-body-small text-muted-foreground">
            State
          </span>
        </TooltipTrigger>
        <TooltipContent>{`${page.name} when it is ${page.state}`}</TooltipContent>
      </Tooltip>
    </RowShell>
  );
};
