// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { RequestError } from "@ultrapaint/client-runtime/connection";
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
  fakeApi.respond("project.info", () => ({
    ...info,
    settings: useProject.getState().settings ?? settings,
  }));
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

  it("adds the code in a folder, as the server proposes it, through Add code", async () => {
    const api = {
      ...REPOSITORY_CODE,
      folder: "/home/ada/code/api",
      name: "api",
      remote: "git@github.com:acme/api.git",
    };
    fakeApi.respond("settings.codeSource", () => api);
    await open(null);
    act(() => button("Add code")?.click());
    const folder = document.querySelector<HTMLInputElement>("#add-code-folder");
    if (!folder) {
      throw new Error("no folder field");
    }
    type(folder, "/home/ada/code/api/");
    await act(async () => {
      [...document.querySelectorAll("[role=dialog] button")]
        .find((b) => b.textContent === "Add code")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await fakeApi.requested("settings.set");
    });
    expect(
      fakeApi.calls.find((c) => c.method === "settings.codeSource")?.input
    ).toEqual({ folder: "/home/ada/code/api" });
    expect(sets().at(-1)?.code).toEqual([...settings.code, api]);
    expect(text()).toContain("GitHub · acme/api");
    expect(text()).toContain("Clone · /home/ada/code/api");
  });

  it("says a shared code source is not on this computer, and clones it", async () => {
    const remote = "git@github.com:acme/marketing-site.git";
    const site = {
      ...REPOSITORY_CODE,
      apps: ["."],
      components: ["src/components"],
      name: "marketing-site",
      remote,
    };
    useProject.setState({
      settings: { ...settings, code: [...settings.code, site] },
    });
    fakeApi.respond(
      "settings.cloneCode",
      () => "/home/ada/code/marketing-site"
    );
    await open(null);
    expect(text()).toContain("1 application · 1 component folder");
    expect(text()).toContain("GitHub · acme/marketing-site");
    expect(text()).toContain("Not on this computer");
    act(() => button("Clone")?.click());
    const into = document.querySelector<HTMLInputElement>("#clone-code-folder");
    if (!into) {
      throw new Error("no folder field");
    }
    type(into, "/home/ada/code");
    await act(async () => {
      [...document.querySelectorAll("[role=dialog] button")]
        .find((b) => b.textContent === "Clone")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await fakeApi.requested("settings.set");
    });
    expect(
      fakeApi.calls.find((c) => c.method === "settings.cloneCode")?.input
    ).toEqual({ into: "/home/ada/code", remote });
    expect(sets().at(-1)?.code.at(-1)).toEqual({
      ...site,
      folder: "/home/ada/code/marketing-site",
    });
    expect(text()).not.toContain("Not on this computer");
    expect(text()).toContain("Clone · /home/ada/code/marketing-site");
  });

  it("takes a clone Locate… finds as the code source's folder", async () => {
    const remote = "git@github.com:acme/marketing-site.git";
    const site = { ...REPOSITORY_CODE, name: "marketing-site", remote };
    useProject.setState({
      settings: { ...settings, code: [...settings.code, site] },
    });
    fakeApi.respond(
      "settings.locateCode",
      () => "/home/ada/src/marketing-site"
    );
    await open(null);
    act(() => button("Locate…")?.click());
    const folder = document.querySelector<HTMLInputElement>(
      "#locate-code-folder"
    );
    if (!folder) {
      throw new Error("no folder field");
    }
    type(folder, "/home/ada/src/marketing-site/app");
    await act(async () => {
      button("Use this clone")?.click();
      await fakeApi.requested("settings.set");
    });
    expect(
      fakeApi.calls.find((c) => c.method === "settings.locateCode")?.input
    ).toEqual({ folder: "/home/ada/src/marketing-site/app", remote });
    expect(sets().at(-1)?.code.at(-1)).toEqual({
      ...site,
      folder: "/home/ada/src/marketing-site",
    });
    expect(text()).not.toContain("Not on this computer");
    expect(text()).toContain("Clone · /home/ada/src/marketing-site");
  });

  it("keeps Locate… open on why a folder is not the code source's clone", async () => {
    const remote = "git@github.com:acme/marketing-site.git";
    useProject.setState({
      settings: {
        ...settings,
        code: [
          ...settings.code,
          { ...REPOSITORY_CODE, name: "marketing-site", remote },
        ],
      },
    });
    const refusal = `That repository comes from git@github.com:acme/web.git, not ${remote}.`;
    fakeApi.respond("settings.locateCode", () =>
      Promise.reject(new RequestError("bad_request", refusal))
    );
    await open(null);
    act(() => button("Locate…")?.click());
    const folder = document.querySelector<HTMLInputElement>(
      "#locate-code-folder"
    );
    if (!folder) {
      throw new Error("no folder field");
    }
    type(folder, "/home/ada/code/web");
    await act(async () => {
      button("Use this clone")?.click();
      await fakeApi.requested("settings.locateCode");
    });
    expect(document.body.textContent).toContain(refusal);
    expect(document.querySelector("#locate-code-folder")).not.toBeNull();
    expect(sets()).toEqual([]);
  });

  it("marks a folder of the person's own as theirs alone", async () => {
    useProject.setState({
      settings: {
        ...settings,
        code: [
          ...settings.code,
          { ...REPOSITORY_CODE, folder: "/home/ada/notes", name: "notes" },
        ],
      },
    });
    await open(null);
    expect(text()).toContain("notesOnly you");
    expect(text()).toContain("Folder · /home/ada/notes");
  });
});

describe("Settings › Sources: MCP servers (ADR 0028)", () => {
  const choose = (value: string) =>
    act(() =>
      document.querySelector<HTMLElement>(`[data-choice='${value}']`)?.click()
    );

  it("adds a server at an address with the person's key, sent as a bearer token", async () => {
    fakeApi.respond("settings.keyKeeping", () => "keychain");
    await open(null);
    act(() => button("Add source")?.click());
    choose("mcp");
    const name = document.querySelector<HTMLInputElement>("#add-source-name");
    const address = document.querySelector<HTMLInputElement>(
      "[aria-label='Address']"
    );
    const key = document.querySelector<HTMLInputElement>("#add-source-key");
    const purpose = document.querySelector<HTMLTextAreaElement>(
      "#add-source-purpose"
    );
    if (!(name && address && key && purpose)) {
      throw new Error("no server fields");
    }
    await act(async () => {
      await fakeApi.requested("settings.keyKeeping");
    });
    expect(document.body.textContent).toContain(
      "Kept in this computer’s keychain."
    );
    type(name, "tickets");
    type(address, "https://mcp.tickets.example/v1");
    type(key, "tk-0123456789");
    type(purpose, "Read the ticket a screen comes from.");
    await act(async () => {
      button("Add reference")?.click();
      await fakeApi.requested("settings.set");
    });
    expect(sets().at(-1)?.references).toEqual([
      ...settings.references,
      {
        enabled: true,
        name: "tickets",
        purpose: "Read the ticket a screen comes from.",
        secrets: [{ name: "Authorization", value: "Bearer tk-0123456789" }],
        shared: false,
        storage: "mcp",
        url: "https://mcp.tickets.example/v1",
      },
    ]);
  });

  it("refuses a server whose name has a space, before saving", async () => {
    fakeApi.respond("settings.keyKeeping", () => "file");
    await open(null);
    act(() => button("Add source")?.click());
    choose("mcp");
    choose("command");
    const name = document.querySelector<HTMLInputElement>("#add-source-name");
    const command = document.querySelector<HTMLInputElement>(
      "[aria-label='Command']"
    );
    if (!(name && command)) {
      throw new Error("no server fields");
    }
    type(name, "my tickets");
    type(command, "npx -y tickets-mcp");
    act(() => button("Add reference")?.click());
    expect(document.body.textContent).toContain(
      "A server’s name is letters, digits"
    );
    expect(sets()).toEqual([]);
  });

  it("asks for a shared server's key, and sends only the person's own", async () => {
    fakeApi.respond("settings.keyKeeping", () => "file");
    const shared = {
      enabled: true,
      name: "tickets",
      purpose: "",
      secrets: [{ name: "Authorization", set: false }],
      shared: true,
      storage: "mcp",
      url: "https://mcp.tickets.example/v1",
    } as const;
    useProject.setState({
      settings: { ...settings, references: [...settings.references, shared] },
    });
    await open(null);
    expect(text()).toContain("MCP server · mcp.tickets.example");
    expect(text()).toContain("shared with the project");
    expect(text()).toContain("Needs your Authorization.");
    act(() => button("Add your key")?.click());
    const key = document.querySelector<HTMLInputElement>("#mcp-key");
    if (!key) {
      throw new Error("no key field");
    }
    expect(document.body.textContent).toContain(
      "Everyone in this project adds their own."
    );
    type(key, "tk-0123456789");
    await act(async () => {
      button("Keep it")?.click();
      await fakeApi.requested("settings.set");
    });
    expect(sets().at(-1)?.references.at(-1)).toEqual({
      ...shared,
      secrets: [{ name: "Authorization", value: "Bearer tk-0123456789" }],
    });
  });

  it("says what a kept key ends in", async () => {
    fakeApi.respond("settings.keyKeeping", () => "keychain");
    useProject.setState({
      settings: {
        ...settings,
        references: [
          {
            command: ["npx", "-y", "files-mcp"],
            enabled: true,
            name: "files",
            purpose: "",
            secrets: [{ hint: "6789", name: "FILES_TOKEN", set: true }],
            storage: "mcp",
          },
        ],
      },
    });
    await open(null);
    expect(text()).toContain("MCP server · npx -y files-mcp");
    expect(text()).toContain("FILES_TOKEN ends in 6789");
    expect(text()).not.toContain("Needs your");
  });

  it("says why a key is not used, and still takes the person's own", async () => {
    fakeApi.respond("settings.keyKeeping", () => "file");
    const problem =
      "The settings file holds this key in git: take it out, change the key, and add yours here";
    useProject.setState({
      settings: {
        ...settings,
        references: [
          {
            enabled: true,
            name: "tickets",
            purpose: "",
            secrets: [{ name: "Authorization", problem, set: false }],
            shared: true,
            storage: "mcp",
            url: "https://mcp.tickets.example/v1",
          },
        ],
      },
    });
    await open(null);
    expect(text()).toContain(`${problem}.`);
    expect(text()).not.toContain("Needs your");
    expect(button("Add your key")).toBeTruthy();
  });
});

describe("Settings › Sources: repositories and buckets (ADR 0028)", () => {
  const choose = (value: string) =>
    act(() =>
      document.querySelector<HTMLElement>(`[data-choice='${value}']`)?.click()
    );
  const field = (selector: string) => {
    const found = document.querySelector<HTMLInputElement>(selector);
    if (!found) {
      throw new Error(`no field ${selector}`);
    }
    return found;
  };
  const refreshes = () =>
    fakeApi.calls
      .filter((c) => c.method === "settings.refreshReference")
      .map((c) => (c.input as { name: string }).name);
  /** The time the tests run at: a copy made now was made at it. */
  const NOW = Date.parse("2026-12-22T10:00:00Z");
  const madeNow = () => ({ at: new Date(NOW).toISOString() });
  /** As the server does, the saved settings are the project's from then on. */
  const keepSaved = (
    told: (saved: Settings) => Settings = (saved) => saved
  ) => {
    let current = settings;
    fakeApi.respond("settings.set", (saved) => {
      current = told(saved as Settings);
      useProject.setState({ settings: current });
      return { ok: true, problems: [] };
    });
    fakeApi.respond("project.info", () => ({
      configured: true,
      settings: current,
      storage: {
        configPath: "/work/shop/ultrapaint.config.json",
        mode: "file",
      },
    }));
  };
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("adds a folder of a GitHub repository for everyone, and copies it at once", async () => {
    fakeApi.respond("settings.keyKeeping", () => "keychain");
    fakeApi.respond("settings.refreshReference", madeNow);
    keepSaved();
    await open(null);
    act(() => button("Add source")?.click());
    choose("github");
    type(field("#add-source-repository"), "acme/brand-kit");
    type(field("#add-source-path"), "/logos/");
    type(field("#add-source-ref"), "v2");
    type(field("#add-source-name"), "brand");
    choose("everyone");
    await act(async () => {
      button("Add reference")?.click();
      await fakeApi.requested("settings.set");
      await fakeApi.requested("settings.refreshReference");
    });
    expect(sets().at(-1)?.references.at(-1)).toEqual({
      enabled: true,
      name: "brand",
      path: "logos",
      purpose: "",
      ref: "v2",
      remote: "acme/brand-kit",
      shared: true,
      storage: "git",
    });
    expect(refreshes()).toEqual(["brand"]);
    expect(text()).toContain("GitHub · acme/brand-kit/logos · v2");
    expect(text()).toContain("Copied just now");
  });

  it("adds a bucket read with the person's AWS profile", async () => {
    fakeApi.respond("settings.keyKeeping", () => "keychain");
    fakeApi.respond("settings.refreshReference", () => ({}));
    await open(null);
    act(() => button("Add source")?.click());
    choose("s3");
    type(field("#add-source-endpoint"), "https://storage.example.com/");
    type(field("#add-source-bucket"), "brand-assets");
    type(field("#add-source-prefix"), "screens");
    type(field("[aria-label='AWS profile']"), "design");
    type(field("#add-source-name"), "assets");
    await act(async () => {
      button("Add reference")?.click();
      await fakeApi.requested("settings.set");
    });
    expect(sets().at(-1)?.references.at(-1)).toEqual({
      bucket: "brand-assets",
      enabled: true,
      endpoint: "https://storage.example.com",
      name: "assets",
      prefix: "screens/",
      profile: "design",
      purpose: "",
      shared: false,
      storage: "s3",
    });
  });

  it("asks a shared bucket's keys of each person, and keeps no profile", async () => {
    fakeApi.respond("settings.keyKeeping", () => "keychain");
    fakeApi.respond("settings.refreshReference", () => ({}));
    await open(null);
    act(() => button("Add source")?.click());
    choose("s3");
    type(field("#add-source-bucket"), "brand-assets");
    type(field("#add-source-name"), "assets");
    choose("everyone");
    expect(button("AWS profile")).toBeUndefined();
    expect(document.body.textContent).toContain(
      "Everyone else in the project adds their own."
    );
    type(field("[aria-label='Access key']"), "AKIAEXAMPLE");
    type(field("[aria-label='Secret']"), "shh-0123");
    await act(async () => {
      button("Add reference")?.click();
      await fakeApi.requested("settings.set");
    });
    expect(sets().at(-1)?.references.at(-1)).toEqual({
      bucket: "brand-assets",
      enabled: true,
      name: "assets",
      purpose: "",
      secrets: [
        { name: "AWS_ACCESS_KEY_ID", value: "AKIAEXAMPLE" },
        { name: "AWS_SECRET_ACCESS_KEY", value: "shh-0123" },
      ],
      shared: true,
      storage: "s3",
    });
  });

  it("reads a bucket with the default AWS profile when none is named", async () => {
    fakeApi.respond("settings.keyKeeping", () => "keychain");
    fakeApi.respond("settings.refreshReference", () => ({}));
    await open(null);
    act(() => button("Add source")?.click());
    choose("s3");
    type(field("#add-source-bucket"), "brand-assets");
    type(field("#add-source-name"), "assets");
    await act(async () => {
      button("Add reference")?.click();
      await fakeApi.requested("settings.set");
    });
    expect(sets().at(-1)?.references.at(-1)).toMatchObject({
      profile: "default",
    });
  });

  it("refuses a bucket's access key without its secret", async () => {
    fakeApi.respond("settings.keyKeeping", () => "keychain");
    await open(null);
    act(() => button("Add source")?.click());
    choose("s3");
    type(field("#add-source-bucket"), "brand-assets");
    type(field("#add-source-name"), "assets");
    choose("everyone");
    type(field("[aria-label='Access key']"), "AKIAEXAMPLE");
    act(() => button("Add reference")?.click());
    expect(document.body.textContent).toContain(
      "Give the access key and its secret, or neither for a public bucket."
    );
    expect(sets()).toEqual([]);
  });

  it("copies a shared bucket once a teammate has given both its keys", async () => {
    fakeApi.respond("settings.keyKeeping", () => "keychain");
    fakeApi.respond("settings.refreshReference", madeNow);
    // The server keeps the key given and tells only that it is there.
    keepSaved((saved) => ({
      ...saved,
      references: saved.references.map((reference) =>
        reference.storage === "s3"
          ? {
              ...reference,
              secrets: (reference.secrets ?? []).map(({ name }) => ({
                name,
                set: true,
              })),
            }
          : reference
      ),
    }));
    useProject.setState({
      settings: {
        ...settings,
        references: [
          {
            bucket: "brand-assets",
            copy: { problem: "Needs your AWS_SECRET_ACCESS_KEY" },
            enabled: true,
            name: "assets",
            purpose: "",
            secrets: [
              { name: "AWS_ACCESS_KEY_ID", set: true },
              { name: "AWS_SECRET_ACCESS_KEY", set: false },
            ],
            shared: true,
            storage: "s3",
          },
        ],
      },
    });
    await open(null);
    expect(text()).toContain("Needs your AWS_SECRET_ACCESS_KEY.");
    act(() => button("Add your key")?.click());
    type(field("#mcp-key"), "shh-0123");
    await act(async () => {
      button("Keep it")?.click();
      await fakeApi.requested("settings.set");
      await fakeApi.requested("settings.refreshReference");
    });
    expect(refreshes()).toEqual(["assets"]);
    expect(text()).toContain("Copied just now");
  });

  it("says why a copy could not refresh, keeps the last one, and refreshes on Refresh", async () => {
    fakeApi.respond("settings.keyKeeping", () => "keychain");
    const at = new Date(NOW - 3 * 3600 * 1000).toISOString();
    fakeApi.respond("settings.refreshReference", madeNow);
    useProject.setState({
      settings: {
        ...settings,
        references: [
          {
            bucket: "brand-assets",
            copy: {
              at,
              problem: "Bucket brand-assets answered 403 AccessDenied",
            },
            enabled: true,
            name: "assets",
            purpose: "",
            storage: "s3",
          },
        ],
      },
    });
    await open(null);
    expect(text()).toContain("S3 · brand-assets");
    expect(text()).toContain(
      "Bucket brand-assets answered 403 AccessDenied. Chats read the copy from 3 hours ago."
    );
    await act(async () => {
      button("Refresh assets")?.click();
      await fakeApi.requested("settings.refreshReference");
    });
    expect(refreshes()).toEqual(["assets"]);
    expect(text()).not.toContain("AccessDenied");
    expect(text()).toContain("Copied just now");
    expect(sets()).toEqual([]);
  });
});

describe("Settings › Sources: the labels of the Add source dialog (ADR 0023)", () => {
  /** Presses a choice of the dialog, a card or a segment, by its first words. */
  const choose = (words: string) => {
    const choice = [
      ...document.querySelectorAll<HTMLElement>("[role=radio]"),
    ].find((radio) => radio.textContent?.startsWith(words));
    if (!choice) {
      throw new Error(`no choice ${words}`);
    }
    act(() => choice.click());
  };
  /** The name of the control the label `words` points at. */
  const target = (words: string) => {
    const label = [...document.querySelectorAll("label")].find(
      (l) => l.textContent === words
    );
    return document
      .getElementById(label?.htmlFor ?? "")
      ?.getAttribute("aria-label");
  };

  it.each([
    ["Server", "Server", ["MCP server"]],
    ["Server", "Server", ["MCP server", "Command"]],
    ["Credentials", "Credentials", ["S3-compatible"]],
    ["Credentials", "Credentials", ["S3-compatible", "Access key"]],
    [
      "Credentials",
      "Credentials",
      ["S3-compatible", "Access key", "Environment"],
    ],
    ["Credentials", "Access key", ["S3-compatible", "Everyone"]],
  ])(
    "points %s at %s once %j are chosen, and gives no two elements one id",
    async (label, control, choices) => {
      await open(null);
      act(() => button("Add source")?.click());
      for (const choice of choices) {
        choose(choice);
      }
      expect(target(label)).toBe(control);
      const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
      expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    }
  );
});
