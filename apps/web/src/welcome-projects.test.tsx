// @vitest-environment happy-dom
import "./testing/fake-browser.ts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { closeRemoteProject } from "./components/remote-project-dialog.tsx";
import { type Platform, setPlatform } from "./platform.ts";
import { WelcomePage } from "./welcome.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The page on a shell with two projects, `shop` open in a tab, which records removals: a page
 * of its own for each test, drawn into a root it unmounts after.
 */
let mounted: Root | null = null;

const draw = async (
  shell: {
    /** Whether the shell keeps a session for `blog` that holds what its folder does not. */
    readonly unsaved?: boolean;
    /** Why the shell removes nothing. */
    readonly refuses?: string;
  } = {}
) => {
  const removed: string[] = [];
  let lists = 0;
  setPlatform({
    projects: {
      edit: (id: string, place: unknown) => {
        removed.push(`edit ${id} ${JSON.stringify(place)}`);
        return Promise.resolve({ saved: true });
      },
      list: () => {
        lists += 1;
        return Promise.resolve([
          {
            detail: "/work/blog",
            id: "blog",
            name: "Blog",
            place: { folder: "/work/blog" },
            unsaved: shell.unsaved ?? false,
          },
          {
            detail: "devbox:~/shop",
            id: "shop",
            name: "Shop",
            place: { host: "devbox", path: "~/shop" },
            unsaved: false,
          },
        ]);
      },
      remove: (id: string) => {
        if (shell.refuses !== undefined) {
          return Promise.reject(new Error(shell.refuses));
        }
        removed.push(id);
        return Promise.resolve();
      },
      sshHosts: () => Promise.resolve([]),
    },
    serverUrl: "",
    tabs: {
      current: () => [
        { id: "shop", name: "Shop", shown: false, state: "idle" },
      ],
      subscribe: () => () => undefined,
    },
  } as unknown as Platform);
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById("root") as HTMLElement);
  mounted = root;
  await act(async () => {
    root.render(<WelcomePage />);
    await Promise.resolve();
  });
  return {
    /** How many times the page read the list. */
    lists: () => lists,
    press: (element: Element | null | undefined) =>
      act(() => (element as HTMLElement | null | undefined)?.click()),
    removed,
    /** Lets what a click set off (the shell's answer, the page's news of it) land. */
    settled: () => act(() => Promise.resolve()),
  };
};

const rows = () =>
  [...document.body.querySelectorAll("li")].map(
    (row) => row.querySelector("button")?.textContent
  );

const actionsFor = (name: string) =>
  document.body.querySelector(`[aria-label="Actions for ${name}"]`);

/** "Remove from list" in the menus open, and whether each can be chosen. */
const removeItems = () =>
  [...document.body.querySelectorAll("[role=menuitem]")].filter((item) =>
    item.textContent?.includes("Remove from list")
  );
const offered = (item: Element) => !item.hasAttribute("data-disabled");

/** The question on screen: its title, and its button of that name. */
const question = () => document.body.querySelector("[role=alertdialog]");
const answer = (name: string) =>
  [...(question()?.querySelectorAll("button") ?? [])].find(
    (button) => button.textContent === name
  );

afterEach(() => {
  act(() => closeRemoteProject());
  act(() => mounted?.unmount());
  mounted = null;
  setPlatform(null);
  document.body.innerHTML = "";
});

describe("the start screen's projects", () => {
  it("takes a project off the list from its row's menu, but not one open in a tab", async () => {
    const { press, removed, settled } = await draw();
    await settled();
    expect(rows()).toEqual(["Blog/work/blog", "Shopdevbox:~/shop"]);

    press(actionsFor("Shop"));
    expect(removeItems().map(offered)).toEqual([false]);
    press(removeItems()[0]);
    await settled();
    expect(removed).toEqual([]);

    press(actionsFor("Blog"));
    press(removeItems().find(offered));
    await settled();
    expect(removed).toEqual(["blog"]);
    expect(rows()).toEqual(["Shopdevbox:~/shop"]);
  });

  it("asks before it removes a project whose designs are not saved to its folder", async () => {
    const { press, removed, settled } = await draw({ unsaved: true });
    await settled();

    press(actionsFor("Blog"));
    press(removeItems().find(offered));
    await settled();
    expect(question()?.textContent).toContain("Remove Blog from the list?");
    expect(question()?.textContent).toContain(
      "The designs not saved to its folder are deleted"
    );
    press(answer("Cancel"));
    await settled();
    expect(removed).toEqual([]);
    expect(rows()).toEqual(["Blog/work/blog", "Shopdevbox:~/shop"]);

    press(actionsFor("Blog"));
    press(removeItems().find(offered));
    await settled();
    press(answer("Remove"));
    await settled();
    expect(removed).toEqual(["blog"]);
    expect(rows()).toEqual(["Shopdevbox:~/shop"]);
  });

  it("edits a project's connection from its row's menu, saving and opening again one open in a tab (ADR 0182)", async () => {
    const { lists, press, removed, settled } = await draw();
    await settled();
    press(actionsFor("Shop"));
    const items = [...document.body.querySelectorAll("[role=menuitem]")];
    expect(items.map((i) => i.textContent)).toEqual([
      "Edit connection…",
      "Remove from list",
    ]);
    press(items[0]);
    await settled();
    const dialog = () => document.body.querySelector("[role=dialog]");
    expect(
      (dialog()?.querySelector("#remote-path") as HTMLInputElement | null)
        ?.value
    ).toBe("~/shop");
    const save = [...(dialog()?.querySelectorAll("button") ?? [])].find(
      (b) => b.textContent === "Save and open"
    );
    const before = lists();
    press(save);
    await settled();
    expect(removed).toEqual([
      'edit shop {"command":"","host":"devbox","path":"~/shop"}',
    ]);
    expect(dialog()).toBeNull();
    // Read again, for its row to say where it is now.
    expect(lists()).toBeGreaterThan(before);
    // A folder here is changed with the folder picker.
    press(actionsFor("Blog"));
    expect(
      [...document.body.querySelectorAll("[role=menuitem]")].map(
        (i) => i.textContent
      )
    ).toEqual(["Change folder…", "Remove from list"]);
  });

  it("says a project could not be removed, and why", async () => {
    const { press, settled } = await draw({
      refuses: "The project list could not be written.",
    });
    await settled();

    press(actionsFor("Blog"));
    press(removeItems().find(offered));
    await settled();
    expect(document.body.querySelector("[role=alert]")?.textContent).toBe(
      "Couldn’t remove the projectThe project list could not be written."
    );
    expect(rows()).toEqual(["Blog/work/blog", "Shopdevbox:~/shop"]);
  });
});
