import { describe, expect, it } from "vitest";
import {
  commandNameOf,
  commandOf,
  parseCommand,
  slashCommands,
  type TaskRequest,
  taskPurpose,
  toldTheDesignSkill,
} from "./tasks.ts";

const requestOf = (text: string) => {
  const parsed = parseCommand(text);
  return parsed?._tag === "Request" ? parsed.request : parsed;
};

describe("parseCommand", () => {
  it("reads each command as its request, what the user adds kept", () => {
    expect(requestOf("/init")).toEqual({ _tag: "Init" });
    expect(requestOf("/init  keep the brand blue ")).toEqual({
      _tag: "Init",
      extra: "keep the brand blue",
    });
    expect(requestOf("/implement /home make it fast")).toEqual({
      _tag: "Implement",
      extra: "make it fast",
      target: "/home",
    });
    expect(requestOf("/implement")).toEqual({ _tag: "Implement", target: "" });
    expect(requestOf("/implement component:Button")).toEqual({
      _tag: "Implement",
      target: "component:Button",
    });
    expect(requestOf("/import-figma f1 the icons too")).toEqual({
      _tag: "ImportFigma",
      extra: "the icons too",
      file: "f1",
    });
    expect(requestOf('/redraw "" to wireframes, greyscale')).toEqual({
      _tag: "Redraw",
      canvas: "",
      change: "to wireframes, greyscale",
    });
    expect(requestOf("/sync code now")).toEqual({
      _tag: "Sync",
      extra: "now",
      source: "code",
    });
  });

  it("reads a page of a canvas as node references write it", () => {
    expect(requestOf("/implement marketing:/pricing")).toEqual({
      _tag: "Implement",
      canvas: "marketing",
      target: "/pricing",
    });
    expect(requestOf("/implement v2/app:orders.page.json")).toEqual({
      _tag: "Implement",
      canvas: "v2/app",
      target: "orders.page.json",
    });
  });

  it("reads as a canvas what a canvas id can be, and a URL with a colon in it as a URL", () => {
    for (const canvas of ["v2/app", "Café", "v2.1", "flows/sign-in"]) {
      expect(requestOf(`/implement ${canvas}:/pricing`)).toEqual({
        _tag: "Implement",
        canvas,
        target: "/pricing",
      });
    }
    for (const first of ["/app:/pricing", "a//b:/pricing", ".git:/pricing"]) {
      expect(requestOf(`/implement ${first}`)).toEqual({
        _tag: "Implement",
        target: first,
      });
    }
  });

  it('reads --adopt as linking pages, the designs directory\'s canvas as ""', () => {
    expect(requestOf('/implement --adopt "" orders.page.json')).toEqual({
      _tag: "Adopt",
      targets: ["", "orders.page.json"],
    });
    expect(requestOf("/implement --adopt")).toEqual({
      _tag: "Adopt",
      targets: [],
    });
  });

  it('reads /update-from-code as a page, several pages or a canvas, the designs directory\'s as "" (ADR 0017)', () => {
    expect(requestOf("/update-from-code orders.page.json")).toEqual({
      _tag: "UpdateFromCode",
      targets: ["orders.page.json"],
    });
    expect(
      requestOf("/update-from-code orders.page.json redesign/home.page.json")
    ).toEqual({
      _tag: "UpdateFromCode",
      targets: ["orders.page.json", "redesign/home.page.json"],
    });
    expect(requestOf('/update-from-code ""')).toEqual({
      _tag: "UpdateFromCode",
      targets: [""],
    });
    expect(requestOf("/update-from-code redesign")).toEqual({
      _tag: "UpdateFromCode",
      targets: ["redesign"],
    });
  });

  it("reads /update-from-code's component:<Name> among its pages, and offers it (ADR 0017)", () => {
    expect(
      requestOf("/update-from-code component:AppShell settings.page.json")
    ).toEqual({
      _tag: "UpdateFromCode",
      targets: ["component:AppShell", "settings.page.json"],
    });
    expect(
      commandOf({ _tag: "UpdateFromCode", targets: ["component:AppShell"] })
    ).toBe("/update-from-code component:AppShell");
    expect(
      slashCommands.find((c) => c.name === "update-from-code")?.argument
    ).toBe("[canvas | page | component:<Name>…]");
  });

  it("takes Define's mode, and only Define's", () => {
    expect(requestOf("/design-system define propose a calm one")).toEqual({
      _tag: "SetupStep",
      extra: "a calm one",
      mode: "propose",
      step: "define",
    });
    expect(requestOf("/design-system map propose")).toEqual({
      _tag: "SetupStep",
      extra: "propose",
      step: "map",
    });
  });

  it("says why a step that is not one cannot be run", () => {
    expect(parseCommand("/design-system tidy")).toEqual({
      _tag: "Invalid",
      command: "design-system",
      message: "tidy is not a step of the setup",
    });
    expect(parseCommand("/design-system")).toMatchObject({ _tag: "Invalid" });
  });

  it("reads /sync with no source it knows as where the sync stands", () => {
    expect(requestOf("/sync")).toEqual({ _tag: "Sync" });
    expect(requestOf("/sync everything please")).toEqual({ _tag: "Sync" });
  });

  it("reads /variations as a thing, how many takes, and what should vary (ADR 0021)", () => {
    expect(
      requestOf("/variations marketing/notes.page.json#c_1 3 the tone")
    ).toEqual({
      _tag: "Variations",
      count: 3,
      target: "marketing/notes.page.json#c_1",
      vary: "the tone",
    });
    // No count: three, the rest what should vary.
    expect(requestOf("/variations notes.page.json#c_1 bolder")).toEqual({
      _tag: "Variations",
      count: 3,
      target: "notes.page.json#c_1",
      vary: "bolder",
    });
    expect(requestOf("/variations notes.page.json#c_1 9")).toMatchObject({
      count: 4,
    });
    expect(parseCommand("/variations")).toMatchObject({ _tag: "Invalid" });
    expect(parseCommand("/variations notes.page.json 2")).toMatchObject({
      _tag: "Invalid",
    });
  });

  it("reads /variations's start= and keep= after the count, in either order (ADR 0021)", () => {
    const fresh = {
      _tag: "Variations",
      count: 2,
      distance: "fresh",
      keep: "brand",
      target: "notes.page.json#c_1",
      vary: "the tone",
    };
    expect(
      requestOf(
        "/variations notes.page.json#c_1 2 start=fresh keep=brand the tone"
      )
    ).toEqual(fresh);
    expect(
      requestOf(
        "/variations notes.page.json#c_1 2 keep=brand start=fresh the tone"
      )
    ).toEqual(fresh);
    expect(
      requestOf("/variations notes.page.json#c_1 start=different")
    ).toEqual({
      _tag: "Variations",
      count: 3,
      distance: "different",
      target: "notes.page.json#c_1",
    });
  });

  it("reads what should vary as it is, whatever word it begins with", () => {
    expect(
      requestOf("/variations notes.page.json#c_1 2 different colours")
    ).toEqual({
      _tag: "Variations",
      count: 2,
      target: "notes.page.json#c_1",
      vary: "different colours",
    });
    // A word of the option's form after what should vary is part of it.
    expect(
      requestOf("/variations notes.page.json#c_1 bolder start=fresh")
    ).toMatchObject({ vary: "bolder start=fresh" });
  });

  it("refuses a distance it does not know", () => {
    expect(
      parseCommand("/variations notes.page.json#c_1 start=far")
    ).toMatchObject({
      _tag: "Invalid",
      message:
        "start=far is no distance (write start=this, start=different or start=fresh)",
    });
  });

  it("refuses a keep it does not know", () => {
    expect(
      parseCommand("/variations notes.page.json#c_1 start=fresh keep=all")
    ).toMatchObject({
      _tag: "Invalid",
      message:
        "keep=all is nothing a round keeps (write keep=system or keep=brand)",
    });
  });

  it("refuses keep= without start=fresh", () => {
    expect(
      parseCommand("/variations notes.page.json#c_1 keep=brand start=different")
    ).toMatchObject({
      _tag: "Invalid",
      message: "keep= goes only with start=fresh",
    });
    expect(
      parseCommand("/variations notes.page.json#c_1 keep=system")
    ).toMatchObject({ _tag: "Invalid" });
  });

  it("refuses an option written twice", () => {
    expect(
      parseCommand(
        "/variations notes.page.json#c_1 start=fresh start=different"
      )
    ).toMatchObject({ _tag: "Invalid", message: "start= is written twice" });
  });

  it("leaves a prompt that is no command of the editor's as it is", () => {
    expect(parseCommand("make the header blue")).toBeNull();
    expect(parseCommand("/review the diff")).toBeNull();
    expect(parseCommand("see /implement")).toBeNull();
  });
});

describe("the slash commands", () => {
  /** Requests of every kind: one left out does not compile. */
  const examples: {
    readonly [T in TaskRequest["_tag"]]: readonly Extract<
      TaskRequest,
      { _tag: T }
    >[];
  } = {
    Adopt: [
      { _tag: "Adopt", targets: [] },
      { _tag: "Adopt", targets: ["", "marketing", "orders.page.json"] },
    ],
    Flow: [{ _tag: "Flow", extra: "the onboarding pages" }],
    Implement: [
      { _tag: "Implement", target: "/settings/billing" },
      { _tag: "Implement", canvas: "marketing", target: "/pricing" },
      { _tag: "Implement", extra: "with tests", target: "component:Button" },
    ],
    ImportFigma: [
      { _tag: "ImportFigma" },
      { _tag: "ImportFigma", file: "f1" },
      { _tag: "ImportFigma", extra: "the icons too", file: "f1" },
    ],
    Init: [{ _tag: "Init" }, { _tag: "Init", extra: "keep the brand blue" }],
    Patterns: [
      { _tag: "Patterns" },
      { _tag: "Patterns", extra: "removing something" },
    ],
    Redraw: [
      { _tag: "Redraw", canvas: "", change: "to wireframes" },
      { _tag: "Redraw", canvas: "copy" },
    ],
    Setup: [{ _tag: "Setup" }, { _tag: "Setup", extra: "the admin app" }],
    SetupStep: [
      { _tag: "SetupStep", step: "define" },
      { _tag: "SetupStep", mode: "adopt", step: "define" },
      { _tag: "SetupStep", extra: "the forms first", step: "migrate" },
    ],
    Sync: [
      { _tag: "Sync" },
      { _tag: "Sync", source: "design" },
      { _tag: "Sync", extra: "only colours", source: "figma" },
    ],
    UpdateFromCode: [
      { _tag: "UpdateFromCode", targets: [] },
      { _tag: "UpdateFromCode", targets: ["", "redesign", "orders.page.json"] },
    ],
    Usage: [{ _tag: "Usage" }, { _tag: "Usage", extra: "Dialog" }],
    Variations: [
      { _tag: "Variations", count: 3, target: "notes.page.json#c_1" },
      {
        _tag: "Variations",
        count: 2,
        target: "component:Card#root",
        vary: "the layout",
      },
      {
        _tag: "Variations",
        count: 3,
        distance: "different",
        target: "notes.page.json#c_1",
        vary: "different colours",
      },
      {
        _tag: "Variations",
        count: 4,
        distance: "fresh",
        keep: "brand",
        target: "notes.page.json#c_1",
      },
    ],
  };
  const requests = Object.values(examples).flat();

  it.each(requests.map((request) => [commandOf(request), request] as const))(
    "reads %s back as the request it was written for",
    (text, request) => {
      expect(parseCommand(text)).toEqual({ _tag: "Request", request });
    }
  );

  it("offers exactly the commands that write a request, each once", () => {
    const offered = slashCommands.map((c) => c.name);
    expect(new Set(offered).size).toBe(offered.length);
    expect([...new Set(requests.map(commandNameOf))].sort()).toEqual(
      [...offered].sort()
    );
    expect(offered).toEqual([
      "setup",
      "init",
      "patterns",
      "usage",
      "flow",
      "implement",
      "update-from-code",
      "import-figma",
      "redraw",
      "design-system",
      "sync",
      "variations",
    ]);
  });

  it("writes the commands the composer shows", () => {
    expect(commandOf({ _tag: "SetupStep", step: "define" })).toBe(
      "/design-system define"
    );
    expect(commandOf({ _tag: "Adopt", targets: [""] })).toBe(
      '/implement --adopt ""'
    );
    expect(commandOf({ _tag: "Implement", canvas: "", target: "/home" })).toBe(
      "/implement /home"
    );
  });
});

describe("taskPurpose", () => {
  it("implements only what writes the application's code (ADR 0017)", () => {
    expect(taskPurpose({ _tag: "Implement", target: "/home" })).toBe(
      "implement"
    );
    expect(taskPurpose({ _tag: "Adopt", targets: [] })).toBe("design");
    // Bringing a design up to date from its code writes the designs only (ADR 0017).
    expect(taskPurpose({ _tag: "UpdateFromCode", targets: [] })).toBe("design");
    expect(taskPurpose({ _tag: "Sync", source: "code" })).toBe("design");
  });
});

describe("toldTheDesignSkill", () => {
  it("is the tasks that draw designs or make the design system (ADRs 0015 and 0022)", () => {
    expect(toldTheDesignSkill({ _tag: "Init", extra: "" })).toBe(true);
    expect(toldTheDesignSkill({ _tag: "ImportFigma", extra: "" })).toBe(true);
    expect(toldTheDesignSkill({ _tag: "Redraw", canvas: '""' })).toBe(true);
    expect(
      toldTheDesignSkill({ _tag: "SetupStep", extra: "", step: "define" })
    ).toBe(true);
    expect(
      toldTheDesignSkill({ _tag: "SetupStep", extra: "", step: "map" })
    ).toBe(false);
    expect(toldTheDesignSkill({ _tag: "Sync", source: "figma" })).toBe(true);
    expect(
      toldTheDesignSkill({ _tag: "Variations", count: 3, target: "a#b" })
    ).toBe(true);
    expect(toldTheDesignSkill({ _tag: "Sync", source: "code" })).toBe(false);
    expect(toldTheDesignSkill({ _tag: "Implement", target: "/home" })).toBe(
      false
    );
  });
});
