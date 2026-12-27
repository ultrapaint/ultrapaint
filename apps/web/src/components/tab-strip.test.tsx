// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type {
  LinkedRemote,
  ShellTab,
} from "@ultrapaint/contracts/shell-bridge";
import { pressKey } from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Platform,
  type PlatformProject,
  setPlatform,
} from "../platform.ts";
import { pressEnter } from "../testing/press-enter.ts";
import { closeRemoteProject } from "./remote-project-dialog.tsx";
import { TabStripPage } from "./tab-strip.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: Root | null = null;

const SHOP: ShellTab = {
  icon: { color: "blue", kind: "icon", name: "boxes" },
  id: "shop",
  name: "shop-admin",
  shown: true,
  state: "idle",
};
const DOCS: ShellTab = {
  id: "docs",
  name: "docs-site",
  shown: false,
  state: "working",
};

const LISTED: PlatformProject[] = [
  {
    detail: "/work/stuck",
    id: "stuck",
    name: "stuck",
    place: { folder: "/work/stuck" },
    unsaved: false,
  },
  {
    detail: "~/Code/bike-shop",
    id: "bike",
    name: "bike-shop",
    place: {
      command: "node ~/up/cli.ts",
      host: "devbox:2222",
      path: "~/Code/bike-shop",
    },
    unsaved: false,
  },
  {
    detail: "/work/docs",
    id: "docs",
    name: "docs-site",
    place: { folder: "/work/docs" },
    unsaved: false,
  },
  {
    detail: "/work/shop",
    id: "shop",
    name: "shop-admin",
    place: { folder: "/work/shop" },
    unsaved: false,
  },
];

const ADDS_OR_OPENS = /^(add|connect|open)/;
/** What an app link asks for: a folder on a machine no project is on. */
const ACME: LinkedRemote = {
  host: "devbox.lan",
  path: "/home/u/Code/acme",
  place: "/?route=%2Fvibe",
};
const PICK_OR_EDIT = /^(pick|edit)/;

/** What the next edits answer, in order; saved when none is left. */
let editAnswers: { problem?: string; saved: boolean }[] = [];
/** What the next folder pickers return, in order; cancelled when none is left. */
let picks: string[] = [];

/**
 * The strip on a shell with `tabs` open, which records what is asked of it: a page of its own for
 * each test, drawn into a root it unmounts after. `tell` changes the tabs as the shell would.
 */
const draw = async (
  open: readonly ShellTab[] = [SHOP, DOCS],
  {
    dev = false,
    remote = null,
  }: { readonly dev?: boolean; readonly remote?: LinkedRemote | null } = {}
) => {
  const asked: string[] = [];
  let current = open;
  const listeners = new Set<(value: readonly ShellTab[]) => void>();
  let asks = remote;
  const asking = new Set<() => void>();
  const call =
    (name: string) =>
    (...args: unknown[]) => {
      asked.push([name, ...args.map(String)].join(" "));
      return Promise.resolve();
    };
  setPlatform({
    projects: {
      add: call("add"),
      addRemote: (to: { host: string; path: string }, place?: string) => {
        asked.push(`connect ${to.host}:${to.path} at ${place}`);
        return Promise.resolve({});
      },
      close: call("close"),
      coverWindow: call("cover"),
      edit: (id: string, place: unknown) => {
        asked.push(`edit ${id} ${JSON.stringify(place)}`);
        return Promise.resolve(editAnswers.shift() ?? { saved: true });
      },
      list: () => Promise.resolve(LISTED),
      open: call("open"),
      remove: (id: string) =>
        id === "stuck"
          ? Promise.reject(
              new Error(
                "stuck is open. Close its tab, then remove it from the list."
              )
            )
          : call("remove")(id),
      show: call("show"),
      sshHosts: () => Promise.resolve([]),
    },
    ...(dev
      ? {
          dev: {
            current: () => ({ branch: "main", commit: "3f2a1c9" }),
            subscribe: () => () => undefined,
          },
        }
      : {}),
    link: {
      place: { current: () => null, subscribe: () => () => undefined },
      // A fresh copy at each read, as across the bridge.
      remote: {
        current: () => (asks ? { ...asks } : null),
        subscribe: (listener: () => void) => {
          asking.add(listener);
          return () => asking.delete(listener);
        },
      },
      taken: call("taken"),
    },
    pickFolder: (picker?: { defaultPath?: string; title?: string }) => {
      asked.push(`pick ${picker?.defaultPath} ${picker?.title}`);
      return Promise.resolve(picks.shift() ?? null);
    },
    serverUrl: "",
    tabs: {
      current: () => current,
      subscribe: (listener: (value: readonly ShellTab[]) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  } as unknown as Platform);
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById("root") as HTMLElement);
  mounted = root;
  await act(async () => {
    root.render(<TabStripPage />);
    await Promise.resolve();
  });
  return {
    asked,
    /** An app link asks for a folder on another machine, as the shell tells the strip. */
    link: (next: LinkedRemote) =>
      act(() => {
        asks = next;
        for (const listener of asking) {
          listener();
        }
      }),
    press: (element: Element | null | undefined) =>
      act(() => (element as HTMLElement | null | undefined)?.click()),
    /** Lets what a click set off (the shell's answer) land. */
    settled: () => act(() => Promise.resolve()),
    tell: (next: readonly ShellTab[]) =>
      act(() => {
        current = next;
        for (const listener of listeners) {
          listener(next);
        }
      }),
  };
};

const tabs = () => [...document.body.querySelectorAll("[role=tab]")];
const tabNamed = (name: string) =>
  tabs().find(
    (t) =>
      t.getAttribute("title") === name || t.getAttribute("aria-label") === name
  );
const byLabel = (label: string) =>
  document.body.querySelector(`[aria-label="${label}"]`);
const items = () =>
  [...document.body.querySelectorAll("[role=menuitem]")].map((row) =>
    row.textContent?.trim()
  );
const item = (text: string) =>
  [...document.body.querySelectorAll("[role=menuitem]")].find((i) =>
    i.textContent?.includes(text)
  );

/** Types `value` into the field labelled `label`, as the person does. */
const typeInto = (label: string, value: string) =>
  act(() => {
    const input = [...document.body.querySelectorAll("label")].find(
      (l) => l.textContent === label
    )?.control as HTMLInputElement | null | undefined;
    if (!input) {
      throw new Error(`no field ${label}`);
    }
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

/** The dialog's fields, by their label, as they are filled now. */
const fields = () =>
  Object.fromEntries(
    [...document.body.querySelectorAll("[role=dialog] label")].map((l) => [
      l.textContent,
      ((l as HTMLLabelElement).control as HTMLInputElement | null)?.value,
    ])
  );

const dialogButton = (text: string) =>
  [...document.body.querySelectorAll("[role=dialog] button")].find(
    (b) => b.textContent?.trim() === text
  );

afterEach(() => {
  editAnswers = [];
  picks = [];
  act(() => mounted?.unmount());
  mounted = null;
  // A dialog left open would cover the window from the next test's first draw.
  closeRemoteProject();
  setPlatform(null);
  document.body.innerHTML = "";
});

describe("the tab strip", () => {
  it("shows Home, then a tab per open project in order, the spinner where an agent works", async () => {
    await draw();
    expect(
      tabs().map((t) => t.getAttribute("title") ?? t.getAttribute("aria-label"))
    ).toEqual(["Home", "shop-admin", "docs-site"]);
    expect(tabNamed("shop-admin")?.getAttribute("aria-selected")).toBe("true");
    expect(tabNamed("Home")?.getAttribute("aria-selected")).toBe("false");
    expect(
      tabNamed("docs-site")?.querySelector('[aria-label="An agent is working"]')
    ).not.toBeNull();
    expect(
      tabNamed("shop-admin")?.querySelector(
        '[aria-label="An agent is working"]'
      )
    ).toBeNull();
  });

  it("shows the dot where an agent waits on the person, in the spinner's place", async () => {
    const { tell } = await draw();
    await tell([SHOP, { ...DOCS, state: "waiting" }]);
    const docs = tabNamed("docs-site");
    expect(
      docs?.querySelector('[aria-label="An agent waits on you"]')
    ).not.toBeNull();
    expect(
      docs?.querySelector('[aria-label="An agent is working"]')
    ).toBeNull();
  });

  it("follows the tabs as the shell tells them: Home shown, a tab gone", async () => {
    const { tell } = await draw();
    await tell([{ ...DOCS, state: "idle" }]);
    expect(tabs().length).toBe(2);
    expect(tabNamed("Home")?.getAttribute("aria-selected")).toBe("true");
    expect(
      document.body.querySelector('[aria-label="An agent is working"]')
    ).toBeNull();
  });

  it("shows a tab when clicked, Home too, and closes one with its ×, never showing it", async () => {
    const { asked, press } = await draw();
    press(tabNamed("docs-site"));
    press(tabNamed("Home"));
    press(byLabel("Close docs-site"));
    press(byLabel("Close shop-admin"));
    expect(asked.filter((a) => !a.startsWith("cover"))).toEqual([
      "show docs",
      "show null",
      "close docs",
      "close shop",
    ]);
  });

  it("opens a menu from the +, covering the window while it is open, and opens nothing by itself", async () => {
    const { asked, press, settled } = await draw();
    expect(asked).toEqual(["cover false"]);
    press(byLabel("Open a project"));
    await settled();
    expect(asked).toEqual(["cover false", "cover true"]);
    // Recent lists only the projects not open.
    expect(items()).toEqual([
      // Its initials, its name and where it is.
      "Sstuck/work/stuck",
      "BSbike-shop~/Code/bike-shop",
      "Open folder…",
      "Open over SSH…",
      "New project…",
    ]);
    press(item("bike-shop"));
    await settled();
    expect(asked).toEqual([
      "cover false",
      "cover true",
      "open bike",
      "cover false",
    ]);
  });

  it("opens a folder, Home's start page for a new project, or the SSH dialog from the +", async () => {
    const { asked, press, settled } = await draw();
    press(byLabel("Open a project"));
    await settled();
    press(item("Open folder…"));
    press(byLabel("Open a project"));
    await settled();
    press(item("New project…"));
    expect(asked.filter((a) => !a.startsWith("cover"))).toEqual([
      "add",
      "show null",
    ]);
    press(byLabel("Open a project"));
    await settled();
    press(item("Open over SSH…"));
    await settled();
    expect(document.body.querySelector("[role=dialog]")?.textContent).toContain(
      "Open over SSH"
    );
    // The dialog draws over the page: the strip still covers the window.
    expect(asked.at(-1)).toBe("cover true");
  });

  it("says why a recent project stayed on the list", async () => {
    const { press, settled } = await draw();
    press(byLabel("Open a project"));
    await settled();
    press(byLabel("Remove stuck from the list"));
    await settled();
    expect(document.body.querySelector("[role=alert]")?.textContent).toBe(
      "stuck is open. Close its tab, then remove it from the list."
    );
    expect(items()[0]).toContain("stuck");
  });

  it("edits a recent project's connection in the SSH dialog, filled with it, and only keeps it (ADR 0005)", async () => {
    const { asked, press, settled } = await draw();
    press(byLabel("Open a project"));
    await settled();
    press(byLabel("Edit connection of bike-shop"));
    await settled();
    const dialog = () => document.body.querySelector("[role=dialog]");
    expect(dialog()?.querySelector("h2")?.textContent).toBe("Edit connection");
    expect(fields()).toEqual({
      Command: "node ~/up/cli.ts",
      Folder: "~/Code/bike-shop",
      Host: "devbox:2222",
    });
    // An empty field says so, and nothing is asked of the shell.
    await typeInto("Host", " ");
    press(dialogButton("Save"));
    await settled();
    expect(
      dialog()?.querySelector("#remote-host")?.getAttribute("aria-invalid")
    ).toBe("true");
    expect(asked.some((a) => a.startsWith("edit"))).toBe(false);
    // What the shell refuses stays in the dialog, which stays open.
    editAnswers = [
      {
        problem: "docs-site is already at devbox:~/docs. Choose another place.",
        saved: false,
      },
    ];
    await typeInto("Host", "me@devbox");
    press(dialogButton("Save"));
    await settled();
    expect(dialog()?.querySelector("[role=alert]")?.textContent).toContain(
      "docs-site is already at devbox:~/docs."
    );
    press(dialogButton("Save"));
    await settled();
    expect(asked.filter((a) => a.startsWith("edit"))).toEqual([
      'edit bike {"command":"node ~/up/cli.ts","host":"me@devbox","path":"~/Code/bike-shop"}',
      'edit bike {"command":"node ~/up/cli.ts","host":"me@devbox","path":"~/Code/bike-shop"}',
    ]);
    expect(dialog()).toBeNull();
    // Nothing opened: a project in Recent is only kept.
    expect(asked.some((a) => a.startsWith("open"))).toBe(false);
  });

  it("opens the SSH dialog filled with the folder an app link asked for, and opens nothing itself (ADR 0005)", async () => {
    const { asked, settled } = await draw([SHOP], { remote: ACME });
    await settled();
    expect(fields()).toEqual({
      Command: "",
      Folder: "/home/u/Code/acme",
      Host: "devbox.lan",
    });
    expect(asked).toContain("taken");
    expect(asked.filter((a) => ADDS_OR_OPENS.test(a))).toEqual([]);
  });

  it("opens the folder where the app link leads, the host corrected (ADR 0005)", async () => {
    const { asked, press, settled } = await draw([SHOP], { remote: ACME });
    await settled();
    await typeInto("Host", "devbox");
    press(dialogButton("Open"));
    await settled();
    expect(asked).toContain(
      "connect devbox:/home/u/Code/acme at /?route=%2Fvibe"
    );
    expect(document.body.querySelector("[role=dialog]")).toBeNull();
  });

  it("opens a folder added after a link's was cancelled where any project opens (ADR 0005)", async () => {
    const { asked, press, settled } = await draw([SHOP], { remote: ACME });
    await settled();
    press(dialogButton("Cancel"));
    press(byLabel("Open a project"));
    await settled();
    press(item("Open over SSH…"));
    await settled();
    await typeInto("Host", "devbox.lan");
    await typeInto("Folder", "/home/u/Code/acme");
    press(dialogButton("Open"));
    await settled();
    expect(asked).toContain(
      "connect devbox.lan:/home/u/Code/acme at undefined"
    );
  });

  it("leaves the SSH dialog the person opened as they filled it when an app link asks for a folder (ADR 0005)", async () => {
    const { link, press, settled } = await draw([SHOP]);
    press(byLabel("Open a project"));
    await settled();
    press(item("Open over SSH…"));
    await settled();
    await typeInto("Host", "mine");
    await link(ACME);
    expect(fields()).toEqual({ Command: "", Folder: "", Host: "mine" });
  });

  it("fills the SSH dialog a link opened with the next link's folder (ADR 0005)", async () => {
    const { link } = await draw([SHOP], { remote: ACME });
    await link({ host: "studio", path: "/srv/site", place: "/" });
    expect(fields()).toEqual({
      Command: "",
      Folder: "/srv/site",
      Host: "studio",
    });
  });

  it("changes nothing when the edit is cancelled", async () => {
    const { asked, press, settled } = await draw();
    press(byLabel("Open a project"));
    await settled();
    press(byLabel("Edit connection of bike-shop"));
    await settled();
    await typeInto("Folder", "~/elsewhere");
    press(dialogButton("Cancel"));
    await settled();
    expect(document.body.querySelector("[role=dialog]")).toBeNull();
    expect(asked.some((a) => a.startsWith("edit"))).toBe(false);
  });

  it("changes a recent project's folder with the folder picker, saying why one is refused (ADR 0005)", async () => {
    const { asked, press, settled } = await draw();
    press(byLabel("Open a project"));
    await settled();
    // Cancelled: nothing changes.
    press(byLabel("Change folder of stuck"));
    await settled();
    picks = ["/work/docs"];
    editAnswers = [
      {
        problem: "docs-site is already at /work/docs. Choose another place.",
        saved: false,
      },
    ];
    press(byLabel("Change folder of stuck"));
    await settled();
    expect(asked.filter((a) => PICK_OR_EDIT.test(a))).toEqual([
      "pick /work/stuck Where is stuck now?",
      "pick /work/stuck Where is stuck now?",
      'edit stuck {"folder":"/work/docs"}',
    ]);
    expect(document.body.querySelector("[role=alert]")?.textContent).toBe(
      "docs-site is already at /work/docs. Choose another place."
    );
  });

  it("takes a recent project off the list with its ×", async () => {
    const { asked, press, settled } = await draw();
    press(byLabel("Open a project"));
    await settled();
    press(byLabel("Remove bike-shop from the list"));
    await settled();
    expect(asked).toContain("remove bike");
    expect(items()).toEqual([
      "Sstuck/work/stuck",
      "Open folder…",
      "Open over SSH…",
      "New project…",
    ]);
  });
});

describe("Ultrapaint Dev's tab strip", () => {
  /** Ultrapaint Dev's blueprint (ADR 0005): its paper, and its drawing, for the eye only. */
  const paper = () => document.body.querySelector("[data-look=blueprint]");
  const drawing = () =>
    document.body.querySelector("[data-look=blueprint-drawing]");

  it("lays its blueprint under the whole strip from the window's left edge, hidden from a screen reader", async () => {
    await draw([SHOP, DOCS], { dev: true });
    const strip = byLabel("Open projects");
    // The strip's first layer, under Home and the tabs.
    expect(strip?.firstElementChild).toBe(paper());
    expect(paper()?.getAttribute("aria-hidden")).toBe("true");
  });

  it("draws its lines in the room past the +, never behind a tab", async () => {
    await draw([SHOP, DOCS], { dev: true });
    expect(drawing()?.getAttribute("aria-hidden")).toBe("true");
    expect(
      drawing()?.previousElementSibling?.contains(byLabel("Open a project"))
    ).toBe(true);
  });

  it("draws none in the release", async () => {
    await draw([SHOP, DOCS]);
    expect(paper()).toBeNull();
    expect(drawing()).toBeNull();
  });
});

describe("the + menu from the keyboard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens on Enter, goes to the project typed by its name, and gives the + the focus back on Escape", async () => {
    const { asked } = await draw();
    act(() => (byLabel("Open a project") as HTMLElement).focus());
    await pressEnter();
    expect(document.activeElement?.getAttribute("role")).toBe("menuitem");
    await pressKey("b");
    await pressKey("i");
    expect(document.activeElement).toBe(item("bike-shop"));
    await pressKey("Escape");
    expect(document.body.querySelector("[role=menu]")).toBeNull();
    expect(document.activeElement).toBe(byLabel("Open a project"));
    expect(asked).toEqual(["cover false", "cover true", "cover false"]);
  });
});
