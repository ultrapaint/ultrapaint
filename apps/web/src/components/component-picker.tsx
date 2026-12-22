/**
 * A component picked from the catalogue, as Swap component… asks for one (ADR 0015): a popover
 * where the menu was, a search over the App components then the System components, as Components
 * lists them, the arrows and Enter picking from the keyboard. One at a time; dismissed, it answers
 * null.
 */
import type { ComponentMeta } from "@ultrapaint/contracts/catalogue";
import { useMemo, useState } from "react";
import { create } from "zustand";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTitle } from "@/components/ui/popover";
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

const PickerBody = ({ request }: { request: PickRequest }) => {
  const catalogue = useComponents((s) => s.catalogue);
  const [query, setQuery] = useState("");
  const { except } = request;
  const sections = useMemo(
    () =>
      librarySections(
        catalogue.filter((c) => !(except && placesComponent(except, c))),
        query
      ).filter((s) => s.items.length > 0),
    [catalogue, except, query]
  );
  return (
    <>
      <PopoverTitle className="sr-only">{request.title}</PopoverTitle>
      {/* The sections are searched as Components searches them, so the list filters nothing more. */}
      <Command filter={false} onQueryChange={setQuery} query={query}>
        <CommandInput
          aria-label="Search components"
          autoFocus
          onKeyDown={(e) => {
            // Escape puts the list away, whatever has been typed.
            if (e.key === "Escape") {
              e.preventDefault();
              settle(null);
            }
          }}
          placeholder="Search components…"
          spellCheck={false}
        />
        <CommandEmpty className="not-empty:py-8">
          No components match “{query.trim()}”
        </CommandEmpty>
        <CommandList className="max-h-[min(50vh,22rem)]">
          {sections.map((section) => (
            <CommandGroup key={section.title}>
              <CommandGroupLabel>{section.title}</CommandGroupLabel>
              {section.items.map((c) => (
                <CommandItem
                  key={`${c.importFrom}/${c.name}`}
                  onSelect={() => settle(c)}
                  value={`${c.importFrom}/${c.name}`}
                >
                  <CutText className="min-w-0 flex-1 truncate">
                    {c.name}
                  </CutText>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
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
