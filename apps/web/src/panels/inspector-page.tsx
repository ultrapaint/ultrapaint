/**
 * What the inspector shows of a page beyond its viewport (its route is the Presentation tab's), and of anything selected, its
 * behaviour notes (ADR 0024).
 */

import type { DesignNode } from "@ultrapaint/contracts/document";
import { presetSize } from "@ultrapaint/contracts/pages";
import {
  ChevronDown,
  Cog,
  type LucideIcon,
  Monitor,
  Smartphone,
  Tablet,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { OptionSelect } from "../components/option-select.tsx";
import { viewportPresets } from "../lib/presets.ts";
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
  themeViewsOf,
} from "../state/page-layout.ts";
import { useProject } from "../state/project.ts";
import { selectPage } from "../state/selection.ts";
import { Row, Section } from "./inspector-fields.tsx";

const DEVICE_ICON: Record<string, LucideIcon> = {
  desktop: Monitor,
  mobile: Smartphone,
  tablet: Tablet,
};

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
export const ThemeRow = ({ pageId }: { pageId: string }) => {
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
  // none draws its pages in the stylesheet's own, so a theme picked is the page's own.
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
export const ViewsRow = ({ pageId }: { pageId: string }) => {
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
  return (
    <Row label="Views">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              className="flex h-control min-w-0 flex-1 items-center gap-2 rounded-md border border-transparent bg-muted px-2 text-left font-field outline-none transition-colors hover:border-input-hover focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring data-popup-open:border-input-hover"
              type="button"
            />
          }
        >
          <span className="min-w-0 flex-1 truncate">
            {count === 0 ? "None" : `${count} view${count === 1 ? "" : "s"}`}
          </span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Add a view</DropdownMenuLabel>
            {DEVICES.map((d) => {
              const Icon = DEVICE_ICON[d.value] ?? Monitor;
              return (
                <DropdownMenuItem
                  key={d.value}
                  onClick={() => add(d.size.width, { height: d.size.height })}
                >
                  <Icon />
                  <span className="flex-1">{d.label}</span>
                  <span className="font-body-small text-muted-foreground tabular-nums">
                    {d.size.width}
                  </span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
          {breakpoints.length > 0 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>At a breakpoint</DropdownMenuLabel>
                {breakpoints.map((b) => (
                  <DropdownMenuItem key={b.name} onClick={() => add(b.min)}>
                    <span className="flex-1">{b.name}</span>
                    <span className="font-body-small text-muted-foreground tabular-nums">
                      {b.min}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </>
          ) : null}
          {themeViews.length > 0 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>In another theme</DropdownMenuLabel>
                {themeViews.map((v) => (
                  <DropdownMenuItem
                    key={`${v.theme}:${v.width}`}
                    onClick={() =>
                      add(v.width, { height: v.height, theme: v.theme })
                    }
                  >
                    <span className="flex-1">{v.theme}</span>
                    <span className="font-body-small text-muted-foreground tabular-nums">
                      {v.width}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </Row>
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
            className="flex w-full min-w-0 items-start gap-2 rounded-md px-1 py-1 text-left outline-none transition-colors duration-100 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/25"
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
