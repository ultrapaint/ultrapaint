// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { Settings } from "@ultrapaint/contracts/settings";
import { defaultSettings } from "@ultrapaint/contracts/settings";
import {
  type ProjectFile,
  REPOSITORY_CODE,
} from "@ultrapaint/contracts/sources";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Platform, setPlatform } from "../platform.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { SettingsPage } from "./settings.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const settings: Settings = {
  ...defaultSettings("/work/shop"),
  code: [
    {
      ...REPOSITORY_CODE,
      apps: ["apps/web", "apps/site"],
      components: ["packages/ui/src"],
    },
  ],
  references: [
    {
      enabled: true,
      path: "/home/ada/moodboards",
      purpose: "Screens we like.",
      storage: "folder",
    },
  ],
};

const initialProject = useProject.getState();

let mounted: Root;
let container: HTMLElement;

const sets = () =>
  fakeApi.calls
    .filter((c) => c.method === "settings.set")
    .map((c) => c.input as Settings);

const text = () => container.textContent ?? "";

/** A button by its words or its accessible name, in the page or a dialog over it. */
const button = (name: string) =>
  [...document.querySelectorAll("button")].find(
    (b) => b.textContent === name || b.getAttribute("aria-label") === name
  );

const type = (input: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(() => {
    const proto =
      input instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

const open = async (file: ProjectFile | null) => {
  fakeApi.respond("settings.projectFile", () => file);
  act(() => {
    mounted.render(<SettingsPage />);
  });
  await act(async () => {
    await fakeApi.requested("settings.projectFile");
  });
};

beforeEach(() => {
  fakeApi.reset();
  const info = {
    configured: true,
    settings,
    storage: { configPath: "/work/shop/ultrapaint.config.json", mode: "file" },
  } as const;
  fakeApi.respond("project.info", () => info);
  fakeApi.respond("pages.list", () => ({ canvases: [], pages: [] }));
  fakeApi.respond("edit.state", () => ({ canRedo: false, canUndo: false }));
  fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
  useProject.setState({
    info,
    loaded: true,
    settings,
    settingsOpen: true,
    settingsSection: "sources",
  });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  setPlatform(null);
  useProject.setState(initialProject, true);
});

describe("Settings › Sources: the project file", () => {
  it("says a file never committed reaches nobody who clones", async () => {
    await open({
      path: "/work/shop/ultrapaint.config.json",
      repository: "shop",
      state: "untracked",
    });
    expect(text()).toContain("ultrapaint.config.json");
    expect(text()).toContain(
      "Commit it so everyone who clones shop gets this project."
    );
    expect(text()).toContain("Not committed");
  });

  it("says a file changed since its commit reaches clones as it was", async () => {
    await open({
      path: "/work/shop/ultrapaint.config.json",
      repository: "shop",
      state: "changed",
    });
    expect(text()).toContain(
      "People who clone shop get the version before your changes."
    );
    expect(text()).toContain("Changes not committed");
  });

  it("says a file git ignores stays on this computer", async () => {
    await open({
      path: "/work/shop/ultrapaint.config.json",
      repository: "shop",
      state: "local",
    });
    expect(text()).toContain(
      "Git ignores it in shop, so only this computer has it."
    );
    expect(text()).toContain("This computer only");
  });

  it("says where the first change writes a file not saved yet", async () => {
    await open({ path: "/work/shop/ultrapaint.config.json", state: "unsaved" });
    expect(text()).toContain("Ultrapaint writes it here on your first change.");
    expect(text()).toContain("Not saved yet");
  });

  it("copies the file's path in a browser", async () => {
    await open({
      path: "/work/shop/ultrapaint.config.json",
      repository: "shop",
      state: "committed",
    });
    expect(text()).toContain("Everyone who clones shop gets this project.");
    expect(button("Copy the path")).toBeDefined();
  });

  it("shows the file selected in its folder in the desktop app", async () => {
    const revealed: string[] = [];
    setPlatform({
      folders: {
        reveal: (path: string) => {
          revealed.push(path);
          return Promise.resolve();
        },
      },
      serverUrl: "ws://127.0.0.1:1/ws",
    } as unknown as Platform);
    await open({ path: "/home/ada/.ultrapaint/projects/p/x", state: "local" });
    expect(text()).toContain("This computer only");
    const show = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.startsWith("Show in")
    );
    act(() => show?.click());
    expect(revealed).toEqual(["/home/ada/.ultrapaint/projects/p/x"]);
  });
});

describe("Settings › Sources: code and references (ADR 0028)", () => {
  it("lists every application of a code source", async () => {
    await open(null);
    const apps = [
      ...container.querySelectorAll<HTMLInputElement>(
        "[id^=settings-code-0-apps], [aria-label^=application]"
      ),
    ].map((i) => i.value);
    expect(apps).toEqual(["apps/web", "apps/site"]);
  });

  it("removes the code source, leaving a project of designs only", async () => {
    await open(null);
    act(() => button("Remove shop")?.click());
    await act(async () => {
      await fakeApi.requested("settings.set");
    });
    expect(sets().at(-1)?.code).toEqual([]);
    expect(text()).toContain("No code");
  });

  it("asks for the repository before a designs-only project names a stylesheet", async () => {
    useProject.setState({
      settings: { ...settings, code: [] },
      settingsSection: "designSystem",
    });
    await act(async () => {
      mounted.render(<SettingsPage />);
      await Promise.resolve();
    });
    expect(text()).toContain(
      "The project has no code, so there is no stylesheet to read."
    );
    expect(container.querySelector("#settings-css")).toBeNull();
  });

  it("turns a reference off, kept for later", async () => {
    await open(null);
    act(() =>
      container
        .querySelector<HTMLElement>(
          "[aria-label='Tell chats about moodboards']"
        )
        ?.click()
    );
    await act(async () => {
      await fakeApi.requested("settings.set");
    });
    expect(sets().at(-1)?.references).toEqual([
      { ...settings.references[0], enabled: false },
    ]);
  });

  it("adds a folder with what it is for, through Add source", async () => {
    await open(null);
    act(() => button("Add source")?.click());
    const folder =
      document.querySelector<HTMLInputElement>("#add-source-folder");
    const purpose = document.querySelector<HTMLTextAreaElement>(
      "#add-source-purpose"
    );
    expect(folder).not.toBeNull();
    if (!(folder && purpose)) {
      return;
    }
    type(folder, "/home/ada/brand/");
    type(purpose, "Logos and the type specimen.");
    await act(async () => {
      button("Add reference")?.click();
      await fakeApi.requested("settings.set");
    });
    expect(sets().at(-1)?.references).toEqual([
      ...settings.references,
      {
        enabled: true,
        path: "/home/ada/brand",
        purpose: "Logos and the type specimen.",
        storage: "folder",
      },
    ]);
  });

  it("keeps Add source open on why a folder was refused", async () => {
    fakeApi.respond("settings.set", () => ({
      ok: false,
      problems: ["Reference folder would open your whole home folder: /home"],
    }));
    await open(null);
    act(() => button("Add source")?.click());
    const folder =
      document.querySelector<HTMLInputElement>("#add-source-folder");
    if (!folder) {
      throw new Error("no folder field");
    }
    type(folder, "/home");
    await act(async () => {
      button("Add reference")?.click();
      await fakeApi.requested("settings.set");
    });
    expect(document.body.textContent).toContain(
      "Reference folder would open your whole home folder: /home"
    );
    expect(document.querySelector("#add-source-folder")).not.toBeNull();
  });
});
