/** The modules the starter's components share, written in the application's `lib/`. */

/** How a compound component finds its parts among its children. */
const PARTS = `import { Children, isValidElement, type ReactNode } from "react";

/**
 * A component's children sorted out: the rest first, then what each of \`parts\` holds, the
 * children of every element of that part (a DialogFooter's buttons).
 */
export function split(children: ReactNode, ...parts: readonly unknown[]): ReactNode[][] {
  const all = Children.toArray(children);
  const partOf = (child: ReactNode) => (isValidElement(child) ? parts.indexOf(child.type) : -1);
  return [
    all.filter((child) => partOf(child) === -1),
    ...parts.map((_, at) =>
      all
        .filter((child) => partOf(child) === at)
        .flatMap((child) =>
          isValidElement<{ children?: ReactNode }>(child) ? Children.toArray(child.props.children) : []
        )
    ),
  ];
}

/** A part of a component: it holds what goes there, and its component puts it in place. */
export function part(name: string) {
  const Part = ({ children }: { children?: ReactNode }) => children;
  Part.displayName = name;
  return Part;
}
`;

/** How a Select, a Menu, Tabs and a Radio group read their items, as the system components do. */
const ITEMS = `/** An item of a list: its label, or its label with a picture for an item drawn with one. */
export type Item = string | { image?: string; label: string };

/**
 * A list's items, each with its label: given as labels, as \`{ label, image }\`, or as one string
 * of labels with commas between them. An item with no label is left out, as is a label's second.
 */
export function itemsOf(items: readonly Item[] | string): { image?: string; label: string }[] {
  const list: readonly Item[] = typeof items === "string" ? items.split(",").map((item) => item.trim()) : items;
  return list
    .map((item) => (typeof item === "string" ? { label: item } : item))
    .filter((item, at, all) => item.label !== "" && all.findIndex((other) => other.label === item.label) === at);
}
`;

/** What a control that its label is not around takes from that label and from the Field it is in. */
const FIELD = `import { useFieldControl } from "@ui-sdk/react/field";
import { useId } from "react";

/**
 * A control that its label is not around: what names it, its own label (drawn with \`labelId\`)
 * or else that of the Field it is in, and what that Field says of it. One that a \`<label>\` can
 * point at, not a group or a slider, takes its \`id\`; one inside the part that the Field
 * describes takes \`describedBy\`.
 */
export function useInField(label?: string) {
  const ownId = useId();
  const labelId = useId();
  const field = useFieldControl();
  // A Field that has no label points at none.
  const given: Record<string, string | undefined> | undefined = field?.props({});
  return {
    describedBy: given?.["aria-describedby"],
    disabled: field?.disabled,
    id: given?.id ?? ownId,
    invalid: given?.["aria-invalid"] === "true",
    labelId,
    labelledBy: label ? labelId : given?.["aria-labelledby"],
  };
}
`;

/** Where a component puts what opens over the page. */
const OVERLAY = `/**
 * Where what opens over the page is rendered: the page's body, not beside its trigger, whose
 * ancestors' text styles and spacing would reach it. The browser draws it above everything there.
 */
export const overlayContainer = () => (typeof document === "undefined" ? undefined : document.body);
`;

/** The modules, by file inside `src/`. */
export const STARTER_LIB: Readonly<Record<string, string>> = {
  "lib/field.ts": FIELD,
  "lib/items.ts": ITEMS,
  "lib/overlay.ts": OVERLAY,
  "lib/parts.ts": PARTS,
};
