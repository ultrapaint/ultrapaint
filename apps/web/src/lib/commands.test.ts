import "../testing/fake-browser.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Platform, setPlatform } from "../platform.ts";
import { leaveBoard, openBoard } from "../state/board.ts";
import { useEditor } from "../state/editor.ts";
import {
  actionCommands,
  actionRows,
  type Command,
  commandList,
  commands,
  searchCommands,
} from "./commands.ts";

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

const list = [
  command("Show the grid", { keywords: "snap" }),
  command("Zoom to fit"),
  command("Zoom in"),
  command("New chat with an agent", { group: "Agents" }),
  command("Pricing", { detail: "/pricing", group: "Go to" }),
  command("Grid lines"),
];

const titles = (found: readonly Command[]) => found.map((c) => c.title);

/** The rows as they read: a heading where a section starts, then the row. */
const read = (rows: ReturnType<typeof actionRows>) =>
  rows.flatMap((row) =>
    row.kind === "ask"
      ? ["ask"]
      : [...(row.heading ? [`# ${row.heading}`] : []), row.command.title]
  );

describe("the Actions bar's rows", () => {
  it("list the commands run last first, those offered now, then every command in its group", () => {
    expect(
      read(
        actionRows(list, "", ["Zoom in", "gone", "Pricing", "Grid lines"], 2)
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

  it("list the commands found without headings, then asking an agent", () => {
    expect(read(actionRows(list, "zoom", ["Zoom in"], 4))).toEqual([
      "Zoom to fit",
      "Zoom in",
      "ask",
    ]);
  });

  it("are asking an agent alone when nothing is found", () => {
    expect(read(actionRows(list, "make the header calmer", [], 4))).toEqual([
      "ask",
    ]);
  });
});

describe("searchCommands", () => {
  it("finds them all, in order, for nothing typed", () => {
    expect(titles(searchCommands(list, "  "))).toEqual(titles(list));
  });

  it("finds every word anywhere in a command's words", () => {
    expect(titles(searchCommands(list, "snap"))).toEqual(["Show the grid"]);
    expect(titles(searchCommands(list, "agent chat"))).toEqual([
      "New chat with an agent",
    ]);
    expect(titles(searchCommands(list, "/pricing"))).toEqual(["Pricing"]);
  });

  it("puts the titles that start with what was typed first", () => {
    expect(titles(searchCommands(list, "grid"))).toEqual([
      "Grid lines",
      "Show the grid",
    ]);
    expect(titles(searchCommands(list, "zoom"))).toEqual([
      "Zoom to fit",
      "Zoom in",
    ]);
  });

  it("finds a command by its group", () => {
    expect(titles(searchCommands(list, "go to"))).toEqual(["Pricing"]);
  });
});

describe("the rail's places", () => {
  const ids = () => commandList().map((c) => c.id);

  it("are the Actions bar's panels: Design system and the Library, no Assets", () => {
    expect(ids()).toEqual(
      expect.arrayContaining([
        "panel:chat",
        "panel:layers",
        "panel:designSystem",
        "panel:library",
        "panel:animations",
        "panel:changes",
      ])
    );
    expect(ids()).not.toContain("panel:assets");
    expect(ids()).not.toContain("panel:prototype");
  });

  it("offer the Insert menu's elements as commands", () => {
    expect(ids()).toEqual(
      expect.arrayContaining([
        "insert:row",
        "insert:column",
        "insert:paragraph",
        "insert:image",
      ])
    );
  });

  afterEach(() => {
    leaveBoard("none");
  });

  it("leave a board view its own tools", () => {
    const tool = (id: string) => commandList().find((c) => c.id === id);
    openBoard({ item: "color", view: "system" }, "none");
    tool("tool:group")?.run?.();
    expect(useEditor.getState().mode).toBe("select");
    tool("tool:pan")?.run?.();
    expect(useEditor.getState().mode).toBe("pan");
  });
});

describe("on a board view (ADR 0016)", () => {
  const offered = () => commands().map((c) => c.id);

  afterEach(() => {
    leaveBoard("none");
  });

  it("offers nothing that is about pages: their code, comments and grid; Layers leads back to them", () => {
    // The code is offered with something to show it of.
    useEditor.setState({
      selection: { frame: "home", nodeId: "root" },
      workspace: "design",
    });
    expect(offered()).toEqual(
      expect.arrayContaining(["right:code", "grid", "panel:layers"])
    );
    openBoard({ item: "color", view: "system" }, "none");
    for (const id of [
      "right:code",
      "toggleComments",
      "grid",
      "tool:text",
      "zoomSelection",
    ]) {
      expect(offered(), id).not.toContain(id);
    }
    // ADR 0016: Layers is offered on every board, and takes the page canvas back.
    expect(offered()).toEqual(
      expect.arrayContaining([
        "zoomFit",
        "panel:library",
        "panel:layers",
        "tool:pan",
      ])
    );
  });
});

describe("Close project (ADR 0005)", () => {
  afterEach(() => {
    setPlatform(null);
  });

  const closeProject = () =>
    actionCommands().find((c) => c.title === "Close project");

  it("is the desktop app's, closing the page's own project", () => {
    expect(closeProject()).toBeUndefined();
    const closed: unknown[] = [];
    setPlatform({
      projects: {
        close: (id?: string) => {
          closed.push(id);
          return Promise.resolve();
        },
      },
      serverUrl: "",
    } as unknown as Platform);
    closeProject()?.run();
    // No id: the shell closes the project of the page that asked.
    expect(closed).toEqual([undefined]);
  });
});
