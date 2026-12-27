// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { ProjectInfo } from "@ultrapaint/contracts/project";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Platform,
  type PlatformProject,
  setPlatform,
} from "../platform.ts";
import { useProject } from "../state/project.ts";
import { pressEnter } from "../testing/press-enter.ts";
import {
  closeRemoteProject,
  RemoteProjectDialog,
} from "./remote-project-dialog.tsx";
import { TitleRow } from "./title-bar.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);
const initialProject = useProject.getState();

const INFO: ProjectInfo = {
  configured: true,
  icon: { color: "teal", kind: "icon", name: "boxes" },
  name: "Shop admin",
  repoPath: "/work/shop-admin",
  storage: {
    configPath: "/work/shop-admin/ultrapaint.config.json",
    mode: "file",
  },
};

/** What the shell lists this page's project as, here or over SSH. */
const listed = (local: boolean): PlatformProject => ({
  id: "shop",
  name: "Shop admin",
  place: local
    ? { folder: "/work/shop-admin" }
    : { host: "devbox", path: "~/shop-admin" },
  unsaved: false,
});

/**
 * The desktop app's shell, as the project's page sees it: with its folders where they are local.
 * What it opens and is asked to change is recorded.
 */
const desktop = ({ local }: { local: boolean }) => {
  const opened: string[] = [];
  setPlatform({
    ...(local
      ? {
          folders: {
            open: (folder: string) => {
              opened.push(folder);
              return Promise.resolve();
            },
          },
        }
      : {}),
    pickFolder: () => Promise.resolve("/work/moved/shop-admin"),
    projectId: {
      current: () => "shop",
      subscribe: () => () => undefined,
    },
    projects: {
      current: () => Promise.resolve("shop"),
      edit: (id: string, place: unknown) => {
        opened.push(`edit ${id} ${JSON.stringify(place)}`);
        return Promise.resolve({ saved: true });
      },
      list: () => Promise.resolve([listed(local)]),
      sshHosts: () => Promise.resolve([]),
    },
    serverUrl: "ws://127.0.0.1:1/ws",
  } as unknown as Platform);
  return opened;
};

const press = (element: Element | null | undefined) =>
  act(() => (element as HTMLElement | null | undefined)?.click());

const draw = () => act(() => root.render(<TitleRow />));

/** The project's button in the title row. */
const projectButton = () =>
  [...host.querySelectorAll("button")].find((b) =>
    b.textContent?.includes("Shop admin")
  );

/** The project menu's items, opened from the project's button. */
const menuItems = () => {
  press(projectButton());
  return [...document.body.querySelectorAll("[role=menuitem]")].map(
    (i) => i.textContent
  );
};

beforeEach(() => {
  useProject.setState({ info: INFO, loaded: true });
});

afterEach(() => {
  act(() => closeRemoteProject());
  act(() => root.render(null));
  setPlatform(null);
  useProject.setState(initialProject, true);
  vi.unstubAllGlobals();
});

describe("the title row (ADR 0005)", () => {
  it.each([
    ["a browser", () => setPlatform(null)],
    ["the desktop app", () => desktop({ local: true })],
  ])(
    "is the mark, a vertical rule and the project's button in %s alike",
    (_where, given) => {
      given();
      draw();
      const header = host.querySelector("header");
      const mark = header?.querySelector("svg[aria-label=Ultrapaint]");
      const rule = header?.querySelector("[role=separator]");
      const button = projectButton();
      expect(rule?.getAttribute("aria-orientation")).toBe("vertical");
      // In this order along the row, with no slash written between them (ADR 0005).
      const order = [...(header?.querySelectorAll("*") ?? [])];
      const at = (node?: Element | null) => (node ? order.indexOf(node) : -1);
      expect(at(mark)).toBeGreaterThanOrEqual(0);
      expect(at(rule)).toBeGreaterThan(at(mark));
      expect(at(button)).toBeGreaterThan(at(rule));
      expect(header?.textContent).not.toContain("/");
      expect(button?.textContent).toBe("Shop admin");
    }
  );

  it("draws the project's image as its icon, from its server", () => {
    useProject.setState({
      info: { ...INFO, icon: { kind: "file", path: "public/favicon.svg" } },
    });
    draw();
    const src = new URL(projectButton()?.querySelector("img")?.src ?? "");
    expect(`${src.pathname}${src.search}`).toBe(
      "/api/project-image?path=public%2Ffavicon.svg"
    );
  });

  it("draws the name's initial when the project has no image", () => {
    useProject.setState({
      info: { ...INFO, icon: { color: "pink", initial: "S", kind: "initial" } },
    });
    draw();
    expect(projectButton()?.textContent).toBe("SShop admin");
  });

  it("opens nothing from the mark", () => {
    draw();
    act(() => {
      host
        .querySelector("svg[aria-label=Ultrapaint]")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.body.querySelector("[role=menu]")).toBeNull();
    expect(
      host.querySelector("svg[aria-label=Ultrapaint]")?.closest("button")
    ).toBeNull();
  });
});

describe("the project menu (ADR 0005)", () => {
  it("in the desktop app, with the folder on this machine, shows it in the file manager", () => {
    const opened = desktop({ local: true });
    draw();
    const items = menuItems();
    expect(items).toHaveLength(4);
    expect(items[0]).toBe("Project settings");
    expect(items[1]).toBe("Change folder…");
    expect(items[2]?.startsWith("Show in ")).toBe(true);
    expect(items[3]).toBe("Copy path");
    press(
      [...document.body.querySelectorAll("[role=menuitem]")].find((i) =>
        i.textContent?.startsWith("Show in")
      )
    );
    expect(opened).toEqual(["/work/shop-admin"]);
  });

  it("over SSH has no Show in, the folder being on another machine", () => {
    desktop({ local: false });
    draw();
    expect(menuItems()).toEqual([
      "Project settings",
      "Edit connection…",
      "Copy path",
    ]);
  });

  it("over SSH edits the project's connection in the dialog, filled with it, to open it again (ADR 0005)", async () => {
    desktop({ local: false });
    act(() =>
      root.render(
        <>
          <TitleRow />
          <RemoteProjectDialog />
        </>
      )
    );
    menuItems();
    press(
      [...document.body.querySelectorAll("[role=menuitem]")].find(
        (i) => i.textContent === "Edit connection…"
      )
    );
    await act(() => Promise.resolve());
    const dialog = document.body.querySelector("[role=dialog]");
    expect(dialog?.querySelector("h2")?.textContent).toBe("Edit connection");
    expect(
      (dialog?.querySelector("#remote-host") as HTMLInputElement | null)?.value
    ).toBe("devbox");
    expect(
      [...(dialog?.querySelectorAll("button") ?? [])].some(
        (b) => b.textContent === "Save and open"
      )
    ).toBe(true);
  });

  it("here changes the project's folder with the folder picker (ADR 0005)", async () => {
    const asked = desktop({ local: true });
    draw();
    menuItems();
    press(
      [...document.body.querySelectorAll("[role=menuitem]")].find(
        (i) => i.textContent === "Change folder…"
      )
    );
    await act(() => Promise.resolve());
    await act(() => Promise.resolve());
    expect(asked).toEqual(['edit shop {"folder":"/work/moved/shop-admin"}']);
  });

  it("in a browser opens the project in the desktop app, once it is saved in its folder (ADR 0005)", () => {
    setPlatform(null);
    draw();
    expect(menuItems()).toEqual([
      "Project settings",
      "Copy path",
      "Open in the desktop app",
    ]);
    act(() =>
      useProject.setState({ info: { ...INFO, storage: { mode: "ephemeral" } } })
    );
    expect(
      [...document.body.querySelectorAll("[role=menuitem]")].map(
        (i) => i.textContent
      )
    ).toEqual(["Project settings", "Copy path"]);
  });

  it("heads its items with the project's name and path", () => {
    draw();
    press(projectButton());
    const menu = document.body.querySelector("[role=menu]");
    expect(menu?.textContent).toContain("Shop admin/work/shop-admin");
  });

  it("opens Settings › Name and icon from Project settings", () => {
    draw();
    menuItems();
    press(
      [...document.body.querySelectorAll("[role=menuitem]")].find(
        (i) => i.textContent === "Project settings"
      )
    );
    const { settingsOpen, settingsSection } = useProject.getState();
    expect({ settingsOpen, settingsSection }).toEqual({
      settingsOpen: true,
      settingsSection: "nameAndIcon",
    });
  });

  it("copies the project's path", async () => {
    const written: string[] = [];
    vi.stubGlobal("navigator", {
      ...navigator,
      clipboard: {
        writeText: (text: string) => {
          written.push(text);
          return Promise.resolve();
        },
      },
    });
    draw();
    menuItems();
    press(
      [...document.body.querySelectorAll("[role=menuitem]")].find(
        (i) => i.textContent === "Copy path"
      )
    );
    await act(() => Promise.resolve());
    expect(written).toEqual(["/work/shop-admin"]);
  });
});

describe("the project menu from the keyboard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens on Enter, goes to the item typed, and gives its button the focus back on Escape", async () => {
    setPlatform(null);
    draw();
    act(() => projectButton()?.focus());
    await pressEnter();
    expect(document.activeElement?.textContent).toBe("Project settings");
    await pressKey("c");
    expect(document.activeElement?.textContent).toBe("Copy path");
    await pressKey("Escape");
    expect(document.body.querySelector("[role=menu]")).toBeNull();
    expect(document.activeElement).toBe(projectButton());
    await settled();
    expect(useProject.getState().settingsOpen).toBe(false);
  });
});
