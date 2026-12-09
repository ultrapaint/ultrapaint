import "./testing/fake-browser.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  platform,
  serverAddress,
  serverUrlWhenTold,
  setPlatform,
  waitsForServer,
} from "./platform.ts";
import { shellStatusText } from "./state/shell-status.ts";

vi.mock(
  "./state/connection.ts",
  async () => (await import("./testing/fake-api.ts")).connectionModule
);

const globals = globalThis as Record<string, unknown>;

afterEach(() => {
  globals.ultrapaintPlatform = undefined;
  globals.location = undefined;
  setPlatform(null);
});

describe("the platform", () => {
  it("is the page's own in a browser: its origin, and nothing more", () => {
    globals.location = { host: "127.0.0.1:4770", protocol: "http:" };
    const browser = platform();
    expect(browser.serverUrl).toBe("ws://127.0.0.1:4770/ws");
    expect(browser.pickFolder).toBeUndefined();
    expect(browser.projects).toBeUndefined();
    expect(browser.notices).toBeUndefined();
  });

  it("is the app's own editor's: the server the shell names, on its own address (ADR 0005)", () => {
    globals.location = { host: "app", protocol: "ultrapaint:" };
    globals.ultrapaintPlatform = {
      editorServer: {
        current: () => "http://127.0.0.1:61234",
        subscribe: () => () => undefined,
      },
    };
    expect(platform().serverUrl).toBe("ws://127.0.0.1:61234/ws");
    expect(serverAddress("/api/figma/import")).toBe(
      "http://127.0.0.1:61234/api/figma/import"
    );
  });

  it("is the app's own editor's waiting under an opening's splash: its server once told (ADR 0005)", async () => {
    globals.location = { host: "app", protocol: "ultrapaint:" };
    let told: string | null = null;
    const listeners = new Set<(value: string | null) => void>();
    globals.ultrapaintPlatform = {
      editorServer: {
        current: () => told,
        subscribe: (listener: (value: string | null) => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    };
    // Once the platform is made too, whose address is never absent.
    platform();
    expect(waitsForServer()).toBe(true);
    const server = serverUrlWhenTold();
    told = "http://127.0.0.1:61234";
    for (const listener of listeners) {
      listener(told);
    }
    expect(await server).toBe("ws://127.0.0.1:61234/ws");
    expect(listeners.size).toBe(0);
    // Read as it stands, not as it was when the page began.
    expect(platform().serverUrl).toBe("ws://127.0.0.1:61234/ws");
    expect(waitsForServer()).toBe(false);
  });

  it("waits for no server on a page its server served", async () => {
    globals.location = { host: "127.0.0.1:4770", protocol: "http:" };
    globals.ultrapaintPlatform = {
      editorServer: { current: () => null, subscribe: () => () => undefined },
    };
    expect(waitsForServer()).toBe(false);
    expect(await serverUrlWhenTold()).toBe("ws://127.0.0.1:4770/ws");
  });

  it("takes what a shell's preload gives", async () => {
    globals.ultrapaintPlatform = {
      notices: () =>
        Promise.resolve([
          {
            id: "node",
            section: "about",
            title: "Node.js is not installed",
          },
        ]),
      pickFolder: () => Promise.resolve("/Users/someone/Ultrapaint/Shop"),
      serverUrl: "ws://127.0.0.1:60000/ws",
    };
    const shell = platform();
    expect(shell.serverUrl).toBe("ws://127.0.0.1:60000/ws");
    expect(await shell.pickFolder?.()).toBe("/Users/someone/Ultrapaint/Shop");
    expect((await shell.notices?.())?.map((n) => n.id)).toEqual(["node"]);
  });

  it("reads the shell's status by value, however often its bridge copies it", () => {
    let status: { message: string; detail?: string } | null = null;
    const source = {
      // A bridge hands out a new copy on every read.
      current: () => (status ? { ...status } : null),
      subscribe: () => () => undefined,
    };
    expect(shellStatusText(source)).toBe("null");
    status = {
      detail: "Connection refused",
      message: "Reconnecting to devbox…",
    };
    expect(shellStatusText(source)).toBe(shellStatusText(source));
    expect(JSON.parse(shellStatusText(source))).toEqual(status);
    expect(shellStatusText()).toBe("null");
  });
});
