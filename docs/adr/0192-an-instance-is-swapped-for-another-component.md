# ADR 0192: An instance is swapped for another component

Status: accepted, 2026-12-02. Amends 0114 (a nested instance's component can be an instance
override). Follows 0042 (the `replace` operation) and 0189 (the Library drag). Story: UP-340.

## Context

A designer who placed a component and then wanted a different one in its spot had to delete the
instance, insert the new one, then put back its place, its size, its name, its props and its
content by hand. Nothing swapped an instance's component. The document already had `replace`,
which puts a node in place of others and lets it keep the id of the one it replaces (0042). An
instance's menu had Detach but no swap. A drag from Components only inserted, and Alt meant
nothing during one: the canvas passed it as no copy.

Design tools swap an instance by dropping a component on it with Alt held. The person asked for
the same here, with any instance swappable, nested ones included, and the keys as design tools
have them.

## Decision

Two ways start a swap, and one action carries it out (`swapInstance`, `lib/swap.ts`).

- **By drag.** A component dragged from Components and let go with Alt held over an instance
  swaps that instance for it.
  - With Alt alone, the instance swapped is the page's own: the innermost instance under the
    pointer that is a node of the document, not a layer.
  - With Alt and ⌘ (Ctrl elsewhere), it is the innermost instance under the pointer, a layer of
    another instance included (a Button inside a placed Card).
  - The drag controller has a drop of its own for it (`kind: "swap"`, the frame, the instance's
    id and its rectangle). The canvas outlines the instance and labels it "Swap for <name>", in
    place of the insertion line and the component's picture.
  - Over what is no instance, over an instance of the component dragged (by its name and where
    it is imported from), on a board, or for a drag from outside this editor, Alt changes nothing: the drop is the one it would have been. Letting Alt go mid-drag goes back to
    inserting. Alt still copies a node dragged on the canvas (0180).
- **From the menu.** An instance's menu, and an instance layer's, has **Swap component…** after
  Edit main component. It opens a popover where the menu was (`component-picker.tsx`): a search,
  then the App components and the System components as Components lists them
  (`library-sections.ts`), picked by a click or the arrows and Enter. The instance's own component is left out. The entry
  is absent on a board and greyed out for several selected: one instance is swapped at a time.
- **What carries over.** The new instance keeps:
  - the old one's id, so links and comment pins on it still point at it;
  - where it sits, its size and sizing, its name, its order, and those fields at each breakpoint
    (`placementOf`);
  - the props the new component has by the same name and accepts the value of (its kind, and an
    enum's members), over the new component's example props;
  - its children and its text, when the new component takes a default slot. A child naming a slot
    the new component lacks is dropped, rather than moved to the default slot as `slots.ts`
    would draw it: what filled an icon slot does not belong among a label's words.

  Everything else is the new component's. The old instance's overrides were of its component's
  layers, and go. A page's instance is replaced with one `replace` operation.
- **A nested swap is an instance override.** An instance layer (0114) is swapped for its page's
  instance alone. The layer's instance override sets its `component` and `from` and its props as
  above, a prop the main component sets that the new one refuses set back to the new one's
  default, or taken out where it has none: an override's prop set to `null` takes the main's out
  as the override is laid over it (`layOverride`). Its content stays the main component's, which
  cannot be overridden, drawn only in the slots the new component has (`slots.ts`); its text,
  when it takes no children, is the new component's. The override's Reset gives the main
  component's instance back, as any field's does. 0114 kept the structure out of an instance
  override; a nested instance's component is a field of it, not its structure.
- Either way the swap is one undo step, labelled "Swap for <name>", and the new component joins
  Recent in Components once it lands.

Each surface keeps its job. Components is where a component is found and placed: the drag with
Alt is one more way to place it, in another's spot. An instance's menu holds what is done to that
instance (Edit main component, Detach), and the swap is one of them. The picker is only the
choice the menu needs, the same list as Components, in a popover where the menu was.

## Consequences

- Swapping several instances at once, a swap field in the Design tab, and matching layers by name
  beyond the default slot are left for later stories.
- A swapped nested instance whose new component is an app component draws that component's
  layers, under the ids of the new component's tree: overrides of the old component's layers kept
  under the outer instance no longer match any layer and draw nothing.
- System components have no instance layers (0040), so nothing inside one is swapped.
