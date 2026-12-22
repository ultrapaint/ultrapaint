// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { AppUpdate } from "@ultrapaint/contracts/shell-bridge";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { type Platform, setPlatform } from "../platform.ts";
import { UpdateButton } from "./app-update.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);

const RELEASES: AppUpdate["releases"] = [
  {
    date: "2026-11-12T10:00:00Z",
    notes: "Pictures on the start screen.",
    version: "0.1.3",
  },
  { date: "2026-11-11T10:00:00Z", notes: "", version: "0.1.2" },
];

/** A shell that holds `update`, tells its listeners when it changes, and records installs. */
const shell = (initial: AppUpdate | null) => {
  let update = initial;
  const listeners = new Set<(value: AppUpdate | null) => void>();
  const installs: string[] = [];
  setPlatform({
    installUpdate: () => {
      installs.push("install");
      return Promise.resolve();
    },
    serverUrl: "",
    update: {
      current: () => update,
      subscribe: (listener: (value: AppUpdate | null) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  } as unknown as Platform);
  const tell = (next: AppUpdate | null) =>
    act(() => {
      update = next;
      for (const listener of listeners) {
        listener(next);
      }
    });
  return { installs, tell };
};

const render = () => act(() => root.render(<UpdateButton />));

const button = (name: string) =>
  [...document.body.querySelectorAll("button, a")].find((b) =>
    b.textContent?.includes(name)
  ) as HTMLElement | undefined;

const press = (element: HTMLElement | undefined) => act(() => element?.click());

// Drawn from a module loaded apart: there before a test waits for what it draws, however long a
// busy machine takes to load it.
beforeAll(async () => {
  await import("./markdown-render.tsx");
});

afterEach(() => {
  act(() => root.render(null));
  setPlatform(null);
});

describe("the app's update", () => {
  it("shows nothing while there is no update, in a browser too", async () => {
    shell(null);
    await render();
    expect(host.textContent).toBe("");
    setPlatform(null);
    await render();
    expect(host.textContent).toBe("");
  });

  it("appears once it is downloaded, with what each release since brings, and restarts into it", async () => {
    const { installs, tell } = shell(null);
    await render();
    await tell({
      current: "0.1.1",
      install: "restart",
      releases: RELEASES,
      url: "https://github.com/ultrapaint/ultrapaint/releases/tag/v0.1.3",
    });
    await press(button("Restart to update"));
    const popup = document.body.textContent ?? "";
    expect(popup).toContain("Ultrapaint 0.1.3");
    expect(popup).toContain("You have 0.1.1");
    expect(popup).toContain("Pictures on the start screen.");
    // Only the release with notes has a section.
    expect(popup).not.toContain("0.1.2 ·");
    const restart = [...document.body.querySelectorAll("button")].filter(
      (b) => b.textContent === "Restart to update"
    );
    await press(restart.at(-1));
    expect(installs).toEqual(["install"]);
  });

  it("links to the release where this copy cannot replace itself, saying why", async () => {
    shell({
      current: "0.1.1",
      install: "download",
      reason: "Ultrapaint can’t replace itself in /Applications.",
      releases: RELEASES,
      url: "https://github.com/ultrapaint/ultrapaint/releases/tag/v0.1.3",
    });
    await render();
    await press(button("0.1.3 is out"));
    expect(document.body.textContent).toContain(
      "Ultrapaint can’t replace itself in /Applications."
    );
    expect(document.body.querySelector("a[href$='/v0.1.3']")?.textContent).toBe(
      "Download"
    );
  });
  it("links a release's changes, opened outside the app", async () => {
    const compare =
      "https://github.com/ultrapaint/ultrapaint/compare/v0.1.2...v0.1.3";
    shell({
      current: "0.1.2",
      install: "restart",
      releases: [
        {
          date: "2026-11-12T10:00:00Z",
          notes: `- **Pictures on the start screen.** Paste, drop or pick pictures.\n\n[12 changes since v0.1.2](${compare})`,
          version: "0.1.3",
        },
      ],
      url: "https://github.com/ultrapaint/ultrapaint/releases/tag/v0.1.3",
    });
    await render();
    await press(button("Restart to update"));
    await vi.waitFor(() => {
      expect(
        document.body.querySelector("[data-streamdown='strong']")?.textContent
      ).toBe("Pictures on the start screen.");
    });
    const link = document.body.querySelector(`a[href='${compare}']`);
    expect(link?.textContent).toBe("12 changes since v0.1.2");
    // A new window, which the desktop app opens in the person's browser.
    expect(link?.getAttribute("target")).toBe("_blank");
  });

  it("offers Ultrapaint Dev main's commits since the one it runs, and pulls them on a restart", async () => {
    const { installs } = shell({
      current: "9b1e2d0",
      install: "pull",
      releases: [
        {
          date: "2026-11-23T10:00:00Z",
          notes: "fix: the tab strip keeps its tabs",
          version: "3f2a1c9",
        },
        {
          date: "2026-11-23T09:00:00Z",
          notes: "feat: a blueprint for Ultrapaint Dev",
          version: "7c0d4e1",
        },
      ],
      url: "https://github.com/ultrapaint/ultrapaint/compare/9b1e2d0...main",
    });
    await render();
    await press(button("Update from main"));
    const popup = document.body.textContent ?? "";
    expect(popup).toContain("main · 3f2a1c9");
    expect(popup).toContain("You have 9b1e2d0");
    expect(popup).toContain("2 new commits");
    expect(popup).toContain("fix: the tab strip keeps its tabs");
    expect(popup).toContain("feat: a blueprint for Ultrapaint Dev");
    await press(button("Pull and restart"));
    expect(installs).toEqual(["install"]);
  });

  it("says why Ultrapaint Dev cannot pull main, with nothing to click", async () => {
    shell({
      current: "9b1e2d0",
      install: "manual",
      reason:
        "Your checkout has changes that aren’t committed. Commit or stash them to update from main.",
      releases: [
        {
          date: "2026-11-23T10:00:00Z",
          notes: "fix: one",
          version: "3f2a1c9",
        },
      ],
      url: "https://github.com/ultrapaint/ultrapaint/compare/9b1e2d0...main",
    });
    await render();
    await press(button("Update from main"));
    expect(document.body.textContent).toContain("aren’t committed");
    expect(document.body.textContent).toContain("1 new commit");
    expect(button("Pull and restart")).toBeUndefined();
    expect(button("Download")).toBeUndefined();
  });
});
