/**
 * What the Actions bar lists (ADR 0016), by its tab and what is typed. All: the commands, the
 * prompts suggested for the selection, and, searched, the components found too. Assets: the
 * Library's components, as Components lists them. Whatever is typed can be asked of an agent,
 * the last row of a search.
 */
import type { ComponentMeta } from "@ultrapaint/contracts/catalogue";
import { type Command, searchCommands } from "./commands.ts";
import { librarySections } from "./library-sections.ts";

export type ActionTab = "all" | "assets";

/** How many components a search of All lists after its commands; Assets lists them all. */
export const COMPONENTS_IN_ALL = 5;

interface Headed {
  /** Under its section's heading; searched, what it is is said on the row. */
  grouped: boolean;
  /** The section it starts, when it starts one. */
  heading?: string;
  key: string;
}

/** A row of the Actions bar's list. */
export type ActionRow =
  | (Headed & { command: Command; kind: "command" })
  | (Headed & { component: ComponentMeta; kind: "component" })
  /** A prompt for the selection, which fills the field when picked: nothing is sent. */
  | (Headed & { kind: "suggestion"; text: string })
  /** Sending what is typed to an agent. */
  | { key: "ask"; kind: "ask" };

type Unheaded =
  | { command: Command; kind: "command"; key: string; section: string }
  | {
      component: ComponentMeta;
      kind: "component";
      key: string;
      section: string;
    }
  | { kind: "suggestion"; key: string; section: string; text: string };

const withHeadings = (
  rows: readonly Unheaded[],
  grouped: boolean
): ActionRow[] =>
  rows.map(({ section, ...row }, i) => ({
    ...row,
    grouped,
    ...(grouped && rows[i - 1]?.section !== section
      ? { heading: section }
      : {}),
  }));

const ASK: ActionRow = { key: "ask", kind: "ask" };

const commandRow = (
  command: Command,
  section: string = command.group
): Unheaded => ({
  command,
  key: command.id,
  kind: "command",
  section,
});

const componentRow = (component: ComponentMeta, section: string): Unheaded => ({
  component,
  key: `component:${component.name}`,
  kind: "component",
  section,
});

export interface ActionSources {
  readonly commands: readonly Command[];
  /** What a design can place, the Library's. */
  readonly components: readonly ComponentMeta[];
  /** Command ids, the last one run first. */
  readonly recent: readonly string[];
  /** Component names, the last one placed first. */
  readonly recentComponents: readonly string[];
  readonly recentLimit: number;
  /** Prompts for the selection, none when nothing is selected. */
  readonly suggestions: readonly string[];
}

/**
 * All with nothing typed: the commands run last that are offered now, the prompts suggested for
 * the selection, then every command in its group.
 */
const allRows = (sources: ActionSources): ActionRow[] => {
  const byId = new Map(sources.commands.map((c) => [c.id, c]));
  const recents = sources.recent
    .flatMap((id) => byId.get(id) ?? [])
    .slice(0, sources.recentLimit)
    .map((command) => ({
      ...commandRow(command, "Recents"),
      key: `recent:${command.id}`,
    }));
  const suggested = sources.suggestions.map(
    (text, i): Unheaded => ({
      key: `suggestion:${i}`,
      kind: "suggestion",
      section: "Agent suggestions",
      text,
    })
  );
  return withHeadings(
    [...recents, ...suggested, ...sources.commands.map((c) => commandRow(c))],
    true
  );
};

/** The Library's components for `query`, in its sections; Recent leads them when unsearched. */
const assetRows = (query: string, sources: ActionSources): ActionRow[] => {
  const searched = query.trim() !== "";
  const rows = librarySections(
    sources.components,
    query,
    sources.recentComponents
  ).flatMap((section) =>
    section.items.map((c) => ({
      ...componentRow(c, section.title),
      ...(section.title === "Recent" && { key: `recent:${c.name}` }),
    }))
  );
  return withHeadings(rows, !searched);
};

/**
 * What the Actions bar lists on `tab` for `query`. Typed, the rows found come without headings,
 * then asking an agent what was typed, which is all there is when nothing is found.
 */
export const actionRows = (
  tab: ActionTab,
  query: string,
  sources: ActionSources
): ActionRow[] => {
  const searched = query.trim() !== "";
  if (tab === "assets") {
    const rows = assetRows(query, sources);
    return searched ? [...rows, ASK] : rows;
  }
  if (!searched) {
    return allRows(sources);
  }
  const components = librarySections(sources.components, query)
    .flatMap((s) => s.items)
    .slice(0, COMPONENTS_IN_ALL)
    .map((c) => componentRow(c, "Components"));
  return [
    ...withHeadings(
      [
        ...searchCommands(sources.commands, query).map((c) => commandRow(c)),
        ...components,
      ],
      false
    ),
    ASK,
  ];
};
