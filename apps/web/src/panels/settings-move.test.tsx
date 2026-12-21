// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { defaultSettings, type Settings } from "@ultrapaint/contracts/settings";
import type { ProjectPlace } from "@ultrapaint/contracts/shell-bridge";
import type { DesignsMove } from "@ultrapaint/contracts/sources";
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
  ...defaultSettings("/home/ada/.ultrapaint/projects/p_storefront"),
  code: [],
};

const INTO_REPOSITORY: DesignsMove = {
  configPath: "/work/storefront/ultrapaint.config.json",
  designs: 12,
  designsPath: "/work/storefront/docs/designs",
  dropsCode: false,
  from: "/home/ada/.ultrapaint/projects/p_storefront/designs",
  repository: "storefront",
};

const initialProject = useProject.getState();

let mounted: Root;
let container: HTMLElement;

const text = () => document.body.textContent ?? "";

/** Past the folder field's rest, after which the move is planned. */
const PAST_THE_REST_MS = 300;

/** The move planned again once the field has rested: the `nth` plan asked for. */
const replanned = async (nth = 1) => {
  await act(() => vi.advanceTimersByTimeAsync(PAST_THE_REST_MS));
  await act(async () => {
    await fakeApi.requested("settings.planMove", nth);
  });
};

const button = (name: string) =>
  [...document.querySelectorAll("button")].find(
    (b) => b.textContent === name || b.getAttribute("aria-label") === name
  );

const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

/** Settings › Sources, Move… on the designs, Folder, and a folder typed: the move planned. */
const planned = async (
  plan: DesignsMove,
  folder = "/work/storefront/docs/designs"
) => {
  fakeApi.respond("settings.planMove", () => plan);
  act(() => {
    mounted.render(<SettingsPage />);
  });
  await act(async () => {
    await fakeApi.requested("settings.projectFile");
  });
  act(() => button("Move…")?.click());
  if (
    !text().includes(
      "Where should this project’s designs be saved? The project file moves with them."
    )
  ) {
    throw new Error("Move… opened no dialog");
  }
  act(() =>
    document.querySelector<HTMLButtonElement>('[data-choice="folder"]')?.click()
  );
  const field = document.querySelector<HTMLInputElement>(
    "#move-designs-folder"
  );
  if (!field) {
    throw new Error("no folder field");
  }
  type(field, folder);
  await replanned();
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  fakeApi.reset();
  const info = {
    configured: true,
    settings,
    storage: {
      configPath:
        "/home/ada/.ultrapaint/projects/p_storefront/ultrapaint.config.json",
      mode: "file",
    },
  } as const;
  fakeApi.respond("project.info", () => info);
  fakeApi.respond("pages.list", () => ({ canvases: [], pages: [] }));
  fakeApi.respond("edit.state", () => ({ canRedo: false, canUndo: false }));
  fakeApi.respond("settings.projectFile", () => ({
    path: "/home/ada/.ultrapaint/projects/p_storefront/ultrapaint.config.json",
    state: "local",
  }));
  fakeApi.respond("settings.moveDesigns", () => ({
    configPath: "/work/storefront/ultrapaint.config.json",
    designsPath: "/work/storefront/docs/designs",
    folder: "/work/storefront",
    previousFolder: "/home/ada/.ultrapaint/projects/p_storefront",
  }));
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
  vi.useRealTimers();
  container.remove();
  setPlatform(null);
  useProject.setState(initialProject, true);
});

describe("Settings › Sources: Move… for the designs (ADR 0028)", () => {
  it("says a project on this computer alone is shared by moving its designs", async () => {
    act(() => {
      mounted.render(<SettingsPage />);
    });
    await act(async () => {
      await fakeApi.requested("settings.projectFile");
    });
    expect(text()).toContain("Move its designs to a repository to share it.");
    expect(text()).toContain("This computer only");
  });

  it("says who gets the project in the repository chosen", async () => {
    await planned(INTO_REPOSITORY);
    expect(text()).toContain(
      "In the storefront repositoryEveryone who clones storefront gets this project once you commit it."
    );
  });

  it("says how many designs move, and that the old folder is kept", async () => {
    await planned(INTO_REPOSITORY);
    expect(text()).toContain(
      "Move the 12 designsFrom /home/ada/.ultrapaint/projects/p_storefront/designs. The old folder is kept until you remove it."
    );
  });

  it("moves them to the folder chosen, and closes Settings", async () => {
    await planned(INTO_REPOSITORY);
    await act(async () => {
      button("Move designs")?.click();
      await fakeApi.requested("settings.moveDesigns");
    });
    const asked = fakeApi.calls.find(
      (c) => c.method === "settings.moveDesigns"
    );
    expect(asked?.input).toEqual({
      place: { kind: "folder", path: "/work/storefront/docs/designs" },
    });
    expect(useProject.getState().settingsOpen).toBe(false);
  });

  it("opens the desktop app's tab again where the project is now", async () => {
    let followed: (edit: [string, ProjectPlace]) => void = () => undefined;
    const edited = new Promise<[string, ProjectPlace]>((resolve) => {
      followed = resolve;
    });
    setPlatform({
      projectId: { current: () => "p1", subscribe: () => () => undefined },
      projects: {
        edit: (id: string, place: ProjectPlace) => {
          followed([id, place]);
          return Promise.resolve({ saved: true });
        },
        list: () =>
          Promise.resolve([
            {
              id: "p1",
              name: "storefront",
              place: { folder: "/home/ada/.ultrapaint/projects/p_storefront" },
            },
          ]),
      },
      serverUrl: "ws://127.0.0.1:1/ws",
    } as unknown as Platform);
    await planned(INTO_REPOSITORY);
    await act(async () => {
      button("Move designs")?.click();
      await fakeApi.requested("settings.moveDesigns");
    });
    expect(await edited).toEqual(["p1", { folder: "/work/storefront" }]);
  });

  it("says why a folder is refused, and moves nothing", async () => {
    await planned({
      ...INTO_REPOSITORY,
      problem: "/work/storefront/docs/designs holds files already.",
    });
    expect(text()).toContain("holds files already");
    expect(button("Move designs")?.disabled).toBe(true);
  });

  it("warns that the code sources leave a project whose folder changes", async () => {
    await planned({ ...INTO_REPOSITORY, dropsCode: true });
    expect(text()).toContain(
      "The project’s folder changes, so its code sources leave it."
    );
  });

  it("keeps them in the person's own Ultrapaint folder", async () => {
    await planned({ ...INTO_REPOSITORY, repository: undefined });
    act(() =>
      document
        .querySelector<HTMLButtonElement>('[data-choice="yours"]')
        ?.click()
    );
    await replanned(2);
    expect(text()).toContain("In your Ultrapaint folder");
    expect(fakeApi.calls.at(-1)?.input).toEqual({ place: { kind: "yours" } });
  });
});
