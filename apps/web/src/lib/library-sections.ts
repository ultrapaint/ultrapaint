/**
 * The catalogue's components as Components lists them (ADR 0045, 0185): the App components, then
 * the System components, each by name, searched by name and category; Recent leads them when the
 * list is not searched. The swap's picker lists them the same way (ADR 0192).
 */
import type { ComponentMeta } from "@ultrapaint/contracts/catalogue";
import { APP_FROM } from "@ultrapaint/contracts/component-names";

export interface Section {
  readonly items: readonly ComponentMeta[];
  readonly title: string;
}

/**
 * The catalogue's components matching a search, in the Library's two sections, each by name; with
 * no search, the components placed last (`recent`, newest first) lead them as Recent, when there
 * are any.
 */
export const librarySections = (
  components: readonly ComponentMeta[],
  query: string,
  recent: readonly string[] = []
): readonly Section[] => {
  const q = query.trim().toLowerCase();
  const found = components
    .filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    )
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const placed = q
    ? []
    : recent.flatMap((name) => components.find((c) => c.name === name) ?? []);
  return [
    ...(placed.length > 0 ? [{ items: placed, title: "Recent" }] : []),
    {
      items: found.filter((c) => c.importFrom === APP_FROM),
      title: "App components",
    },
    {
      items: found.filter((c) => c.importFrom !== APP_FROM),
      title: "System components",
    },
  ];
};
