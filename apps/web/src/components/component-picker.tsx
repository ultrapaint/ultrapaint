/**
 * A component picked from the catalogue, as Swap component… asks for one (ADR 0192): a popover
 * where the menu was, a search over the App components then the System components, as Components
 * lists them, the arrows and Enter picking from the keyboard. One at a time; dismissed, it answers
 * null.
 */
import type { ComponentMeta } from "@ultrapaint/contracts/catalogue";
import { Search } from "lucide-react";
import { type KeyboardEvent, useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { Popover, PopoverContent, PopoverTitle } from "@/components/ui/popover";
import { cn } from "@/lib/cn";
import { librarySections } from "../lib/library-sections.ts";
import { type Placed, placesComponent } from "../lib/swap.ts";
import { useComponents } from "../state/components.ts";
import type { MenuAnchor } from "../state/context-menu.ts";
import { CutText } from "./cut-text.tsx";

interface PickRequest {
  /** Where it opens: where the menu that asked was; the top of the window when none was. */
  readonly anchor?: MenuAnchor;
  /** The component the list leaves out: the one the instance already places. */
  readonly except?: Placed;
  readonly id: number;
  readonly resolve: (picked: ComponentMeta | null) => void;
  /** What the list is for, said to a screen reader: `Swap Button for`. */
  readonly title: string;
}

let nextId = 0;

const usePicker = create<{ open: boolean; request: PickRequest | null }>(
  () => ({ open: false, request: null })
);

/** Answers the request open, and closes it. */
const settle = (picked: ComponentMeta | null) => {
  const { open, request } = usePicker.getState();
  if (!(open && request)) {
    return;
  }
  usePicker.setState({ open: false });
  request.resolve(picked);
};

/** Asks for a component; resolves to the one picked, or null when dismissed. */
export const pickComponent = (options: Omit<PickRequest, "id" | "resolve">) =>
  new Promise<ComponentMeta | null>((resolve) => {
    settle(null);
    nextId += 1;
    usePicker.setState({
      open: true,
      request: { ...options, id: nextId, resolve },
    });
  });

const rowId = (c: ComponentMeta) => `pick-${c.importFrom}-${c.name}`;

const PickerBody = ({ request }: { request: PickRequest }) => {
  const catalogue = useComponents((s) => s.catalogue);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const { except } = request;
  const sections = useMemo(
    () =>
      librarySections(
        catalogue.filter((c) => !(except && placesComponent(except, c))),
        query
      ).filter((s) => s.items.length > 0),
    [catalogue, except, query]
  );
  const found = sections.flatMap((s) => s.items);
  const current = found[Math.min(active, found.length - 1)];

  useEffect(() => {
    if (current) {
      document
        .getElementById(rowId(current))
        ?.scrollIntoView({ block: "nearest" });
    }
  }, [current]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const by = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + by + found.length) % Math.max(found.length, 1));
    } else if (e.key === "Enter" && current) {
      e.preventDefault();
      settle(current);
    }
  };

  return (
    <>
      <PopoverTitle className="sr-only">{request.title}</PopoverTitle>
      <div className="flex h-10 shrink-0 items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          aria-activedescendant={current ? rowId(current) : undefined}
          aria-controls="component-picker-list"
          aria-expanded
          aria-label="Search components"
          autoComplete="off"
          autoFocus
          className="h-full min-w-0 flex-1 bg-transparent font-body outline-none placeholder:text-muted-foreground"
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Search components…"
          role="combobox"
          spellCheck={false}
          value={query}
        />
      </div>
      <div
        className="max-h-[min(50vh,22rem)] overflow-y-auto p-1"
        id="component-picker-list"
        role="listbox"
      >
        {found.length === 0 ? (
          <p className="px-2 py-8 text-center font-body-medium text-muted-foreground">
            No components match “{query.trim()}”
          </p>
        ) : null}
        {sections.map((section, i) => (
          // biome-ignore lint/a11y/useSemanticElements: a group of the listbox's options, as the palette's.
          <div aria-label={section.title} key={section.title} role="group">
            <div
              className={cn(
                "px-2 pb-1 font-body-small text-muted-foreground",
                i === 0 ? "pt-1" : "pt-3"
              )}
            >
              {section.title}
            </div>
            {section.items.map((c) => (
              // biome-ignore lint/a11y/useFocusableInteractive: the input keeps the focus; the active row is its aria-activedescendant.
              // biome-ignore lint/a11y/useKeyWithClickEvents: the input's arrows and Enter are the keys.
              <div
                aria-selected={c === current}
                className={cn(
                  "flex h-8 cursor-pointer items-center rounded-md px-2 font-body-medium",
                  c === current && "bg-accent"
                )}
                id={rowId(c)}
                key={rowId(c)}
                onClick={() => settle(c)}
                onPointerMove={() => setActive(found.indexOf(c))}
                role="option"
              >
                <CutText className="min-w-0 flex-1 truncate">{c.name}</CutText>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
};

/** A point of the window as the popover anchors to it; an element as it is. */
const anchorOf = (anchor: MenuAnchor | undefined) => {
  if (anchor instanceof Element) {
    return anchor;
  }
  const at = anchor ?? {
    x: window.innerWidth / 2,
    y: window.innerHeight * 0.14,
  };
  return {
    getBoundingClientRect: () =>
      DOMRect.fromRect({ height: 0, width: 0, x: at.x, y: at.y }),
  };
};

/** Where `pickComponent` asks: a popover where the menu that asked was. */
export const ComponentPicker = () => {
  const open = usePicker((s) => s.open);
  const request = usePicker((s) => s.request);
  const anchor = useMemo(() => anchorOf(request?.anchor), [request]);
  return (
    <Popover
      onOpenChange={(next) => {
        if (!next) {
          settle(null);
        }
      }}
      open={open}
    >
      <PopoverContent
        align="start"
        anchor={anchor}
        className="w-72 gap-0 overflow-hidden p-0"
        side="bottom"
      >
        {open && request ? (
          <PickerBody key={request.id} request={request} />
        ) : null}
      </PopoverContent>
    </Popover>
  );
};
