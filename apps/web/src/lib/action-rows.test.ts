import "../testing/fake-browser.ts";
import type { ComponentMeta } from "@ultrapaint/contracts/catalogue";
import { APP_FROM } from "@ultrapaint/contracts/component-names";
import { describe, expect, it, vi } from "vitest";
import type { Chip } from "../state/attachments.ts";
import {
  type ActionRow,
  type ActionSources,
  actionRows,
} from "./action-rows.ts";
import { agentSuggestions } from "./agent-suggestions.ts";
import type { Command } from "./commands.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const command = (title: string, more: Partial<Command> = {}): Command => ({
  group: "View",
  id: title,
  run: () => undefined,
  title,
  ...more,
});

const component = (
  name: string,
  more: Partial<ComponentMeta> = {}
): ComponentMeta => ({
  category: "Inputs",
  importFrom: "@ultrapaint/system",
  name,
  props: [],
  slots: [],
  variants: {},
  ...more,
});

const element = (name: string): Chip => ({
  component: false,
  file: "docs/designs/main/pricing.page.json",
  frame: "f_1",
  kind: "node",
  name,
  nodeId: `n_${name}`,
});

const sources: ActionSources = {
  commands: [
    command("Show the grid", { keywords: "snap" }),
    command("Zoom to fit"),
    command("Zoom in"),
    command("New chat with an agent", { group: "Agents" }),
    command("Pricing", { detail: "/pricing", group: "Go to" }),
    command("Grid lines"),
  ],
  components: [
    component("Button"),
    component("PlanCard", { category: "Cards", importFrom: APP_FROM }),
    component("GridTile", { category: "Layout" }),
  ],
  recent: [],
  recentComponents: [],
  recentLimit: 4,
  suggestions: [],
};

/** The rows as they read: a heading where a section starts, then the row. */
const read = (rows: readonly ActionRow[]) =>
  rows.flatMap((row) => {
    if (row.kind === "ask") {
      return ["ask"];
    }
    const heading = row.heading ? [`# ${row.heading}`] : [];
    switch (row.kind) {
      case "command":
        return [...heading, row.command.title];
      case "component":
        return [...heading, `<${row.component.name}>`];
      default:
        return [...heading, `“${row.text}”`];
    }
  });

describe("the Actions bar's All", () => {
  it("lists the commands run last first, those offered now, then every command in its group", () => {
    expect(
      read(
        actionRows("all", "", {
          ...sources,
          recent: ["Zoom in", "gone", "Pricing", "Grid lines"],
          recentLimit: 2,
        })
      )
    ).toEqual([
      "# Recents",
      "Zoom in",
      "Pricing",
      "# View",
      "Show the grid",
      "Zoom to fit",
      "Zoom in",
      "# Agents",
      "New chat with an agent",
      "# Go to",
      "Pricing",
      "# View",
      "Grid lines",
    ]);
  });

  it("suggests prompts for the selection after the recent commands", () => {
    const rows = read(
      actionRows("all", "", {
        ...sources,
        recent: ["Zoom in"],
        suggestions: agentSuggestions([element("Header")]).slice(0, 1),
      })
    );
    expect(rows.slice(0, 5)).toEqual([
      "# Recents",
      "Zoom in",
      "# Agent suggestions",
      "“Tighten the spacing in Header”",
      "# View",
    ]);
  });

  it("lists the commands and components found without headings, then asking an agent", () => {
    expect(read(actionRows("all", "grid", sources))).toEqual([
      "Grid lines",
      "Show the grid",
      "<GridTile>",
      "ask",
    ]);
  });

  it("is asking an agent alone when nothing is found", () => {
    expect(read(actionRows("all", "make the header calmer", sources))).toEqual([
      "ask",
    ]);
  });
});

describe("the Actions bar's Assets", () => {
  it("lists the components as the Library does, those placed last first", () => {
    expect(
      read(
        actionRows("assets", "", { ...sources, recentComponents: ["Button"] })
      )
    ).toEqual([
      "# Recent",
      "<Button>",
      "# App components",
      "<PlanCard>",
      "# System components",
      "<Button>",
      "<GridTile>",
    ]);
  });

  it("lists the components found, then asking an agent", () => {
    expect(read(actionRows("assets", "card", sources))).toEqual([
      "<PlanCard>",
      "ask",
    ]);
  });
});

describe("agentSuggestions", () => {
  it("names the one element selected, or the selection for several", () => {
    expect(agentSuggestions([element("Header")])[0]).toBe(
      "Tighten the spacing in Header"
    );
    expect(agentSuggestions([element("Header"), element("Footer")])[0]).toBe(
      "Tighten the spacing in the selection"
    );
  });

  it("suggests nothing with nothing attached", () => {
    expect(agentSuggestions([])).toEqual([]);
  });

  it("suggests nothing for a board's pick, such as a token", () => {
    const token: Chip = {
      file: "docs/designs/design-system.json",
      kind: "board",
      name: "color-primary-600",
      pick: "token",
    };
    expect(agentSuggestions([token])).toEqual([]);
    expect(agentSuggestions([element("Header"), token])).toEqual([]);
  });
});
