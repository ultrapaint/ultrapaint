/**
 * What the inspector shows of a page as a whole, in the Design tab as in the Presentation tab (ADR
 * 0016), and of anything selected, its behaviour notes (ADR 0024).
 */

import type { DesignNode } from "@ultrapaint/contracts/document";
import {
  type Page,
  presetSize,
  type ViewportPreset,
} from "@ultrapaint/contracts/pages";
import { ChevronDown, Cog } from "lucide-react";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { OptionSelect } from "../components/ui/select.tsx";
import { DRAFT_HINT, editPageUrl } from "../lib/page-actions.ts";
import { presetOf, viewportPresets } from "../lib/presets.ts";
import {
  behaviourNotesOf,
  openComment,
  useComments,
} from "../state/comments.ts";
import { useBreakpoints, useThemes } from "../state/design-system.ts";
import { useEditor } from "../state/editor.ts";
import { ownFrameOf } from "../state/frame-ref.ts";
import {
  addView,
  frameThemeIn,
  setPageTheme,
  setPreset,
  themeViewsOf,
} from "../state/page-layout.ts";
import { useProject } from "../state/project.ts";
import { selectPage } from "../state/selection.ts";
import { Row, Section } from "./inspector-fields.tsx";

/** The devices a view can be drawn at. */
const DEVICES = viewportPresets.flatMap((p) =>
  p.value === "custom" ? [] : [{ ...p, size: presetSize[p.value] }]
);

/**
 * The theme the page is drawn in (ADR 0011): its own, else its canvas's, else the design system's
 * default. Picking the canvas's draws the page in it again, following the canvas. Shown when the
 * design system has two themes or more, and for a page set to a theme it no longer has, which is
 * drawn in the default and said to be gone.
 */
const ThemeRow = ({ pageId }: { pageId: string }) => {
  const themes = useThemes();
  const own = useEditor((s) => s.frames[pageId]?.theme);
  const canvas = useEditor((s) => s.layout.defaults?.theme);
  if (!themes) {
    return null;
  }
  const gone = own !== undefined && !themes.includes(own);
  if (themes.length < 2 && !gone) {
    return null;
  }
  // The canvas's theme, when it names one: picking it takes the page's own off. A canvas naming
  // none draws its pages in the design system's default, so a theme picked is the page's own.
  const canvasTheme =
    canvas !== undefined && themes.includes(canvas) ? canvas : undefined;
  const options = [
    ...themes.map((t) => ({ label: t, value: t })),
    ...(gone
      ? [{ label: `${own} (not in the design system)`, value: own }]
      : []),
  ];
  return (
    <Row label="Theme">
      <OptionSelect
        aria-label="Theme"
        onChange={(t) => setPageTheme(pageId, t === canvasTheme ? null : t)}
        options={options}
        value={own ?? canvasTheme ?? themes[0] ?? ""}
      />
    </Row>
  );
};

const useThemeViews = (pageId: string) => {
  const themes = useThemes();
  const page = useEditor((s) => s.frames[pageId]);
  const theme = useEditor((s) => frameThemeIn(s, pageId, themes));
  return themes && page
    ? themeViewsOf(page, themes, theme ?? themes[0] ?? "")
    : [];
};

/**
 * How many views the page is drawn in beside its frame (ADR 0011), and a menu that adds one: at a
 * device's width, where a breakpoint of the design system starts, or in another of its themes at
 * the page's width or a view's (ADR 0011). The view added is selected, so what is edited next
 * lands at its breakpoint.
 */
const ViewsRow = ({ pageId }: { pageId: string }) => {
  const count = useEditor((s) => s.frames[pageId]?.views?.length ?? 0);
  const breakpoints = useBreakpoints();
  const themeViews = useThemeViews(pageId);
  const add = (
    width: number,
    options?: { height?: number; theme?: string }
  ) => {
    const view = addView(pageId, width, options);
    if (view) {
      selectPage(view);
    }
  };
  const views = count === 0 ? "None" : `${count} view${count === 1 ? "" : "s"}`;
  return (
    <Row label="Views">
      <Menu>
        <MenuTrigger
          render={
            <button
              aria-label={`Views: ${views}`}
              className="flex h-control min-w-0 flex-1 items-center gap-2 rounded-md border border-transparent bg-muted px-2 text-left font-field outline-none transition-colors hover:border-input-hover focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring data-open:border-input-hover"
              type="button"
            />
          }
        >
          <span
            className={cn(
              "min-w-0 flex-1 truncate",
              count === 0 && "text-muted-foreground"
            )}
          >
            {views}
          </span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </MenuTrigger>
        <MenuContent align="end" className="w-56">
          <MenuGroup>
            {DEVICES.map((d) => (
              <MenuItem
                key={d.value}
                onSelect={() => add(d.size.width, { height: d.size.height })}
              >
                <span className="flex-1">{d.label}</span>
                <span className="font-body-small text-muted-foreground tabular-nums">
                  {d.size.width}
                </span>
              </MenuItem>
            ))}
          </MenuGroup>
          {breakpoints.length > 0 ? (
            <>
              <MenuSeparator />
              <MenuGroup>
                {breakpoints.map((b) => (
                  <MenuItem key={b.name} onSelect={() => add(b.min)}>
                    <span className="flex-1">{b.name}</span>
                    <span className="font-body-small text-muted-foreground tabular-nums">
                      {b.min}
                    </span>
                  </MenuItem>
                ))}
              </MenuGroup>
            </>
          ) : null}
          {themeViews.length > 0 ? (
            <>
              <MenuSeparator />
              <MenuGroup>
                {themeViews.map((v) => (
                  <MenuItem
                    key={`${v.theme}:${v.width}`}
                    onSelect={() =>
                      add(v.width, { height: v.height, theme: v.theme })
                    }
                  >
                    <span className="flex-1">{v.theme}</span>
                    <span className="font-body-small text-muted-foreground tabular-nums">
                      {v.width}
                    </span>
                  </MenuItem>
                ))}
              </MenuGroup>
            </>
          ) : null}
        </MenuContent>
      </Menu>
    </Row>
  );
};

/** What the Route reads for a page served nowhere. */
const NO_ROUTE = "None: a draft";

/** A page's route: the URL the presentation serves it at, changed in a dialog. */
const RouteRow = ({ page }: { page: Page }) => (
  <Row label="Route">
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-label={`Route: ${page.route ?? NO_ROUTE}`}
            className={cn(
              "h-control min-w-0 flex-1 truncate rounded-md border border-transparent bg-muted px-2 text-left font-field outline-none transition-colors hover:border-input-hover focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring",
              page.route === undefined && "text-muted-foreground"
            )}
            onClick={() => editPageUrl(page)}
            type="button"
          />
        }
      >
        {page.route ?? NO_ROUTE}
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        {page.route === undefined ? DRAFT_HINT : "Change the route"}
      </TooltipContent>
    </Tooltip>
  </Row>
);

/**
 * A page as a whole, selected in its frame or in one of its views: its route, the width it is drawn
 * at, its theme and its views. The same rows in every tab that shows a page.
 */
export const PageSection = ({ frame }: { frame: string }) => {
  const pageId = ownFrameOf(frame);
  const layout = useEditor((s) => s.frames[pageId]);
  const page = useProject((s) => s.pages.find((p) => p.id === pageId));
  if (!page) {
    return null;
  }
  return (
    <Section title="Page">
      <RouteRow page={page} />
      {layout ? (
        <>
          <Row label="Viewport">
            <OptionSelect
              aria-label="Viewport"
              onChange={(v) => setPreset(pageId, v as ViewportPreset)}
              options={viewportPresets}
              value={presetOf(layout)}
            />
          </Row>
          <ThemeRow pageId={pageId} />
          <ViewsRow pageId={pageId} />
        </>
      ) : null}
    </Section>
  );
};

/**
 * The open behaviour notes on what is selected (ADR 0017): on the page as a whole when it is the
 * page, on the element otherwise. Pressed, a note opens its card on the canvas. None, no section.
 */
export const BehaviourSection = ({
  frame,
  node,
}: {
  frame: string;
  node: DesignNode;
}) => {
  const pageId = ownFrameOf(frame);
  const path = useProject((s) => s.pages.find((p) => p.id === pageId)?.path);
  const comments = useComments((s) => s.comments);
  if (path === undefined) {
    return null;
  }
  const notes = behaviourNotesOf(
    comments,
    path,
    node.type === "page" ? { rootId: node.id } : { nodeId: node.id }
  );
  if (notes.length === 0) {
    return null;
  }
  return (
    <Section title="Behaviour">
      <div className="-mx-1 flex flex-col gap-0.5">
        {notes.map((note) => (
          <button
            className="flex w-full min-w-0 items-start gap-2 rounded-md px-1 py-1 text-left outline-none transition-colors duration-100 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            key={note.id}
            onClick={() => openComment(note.id)}
            type="button"
          >
            <Cog className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span className="line-clamp-2 min-w-0 font-body">{note.text}</span>
          </button>
        ))}
      </div>
    </Section>
  );
};
