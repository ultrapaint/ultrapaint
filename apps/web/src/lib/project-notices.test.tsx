// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type {
  ProjectNotice,
  ShellTab,
} from "@ultrapaint/contracts/shell-bridge";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OverlayHost } from "@/components/ui/overlays";
import { toast } from "@/components/ui/toast";
import { type Platform, setPlatform } from "../platform.ts";
import { usePreferences } from "../state/preferences.ts";
import { WelcomePage } from "../welcome.tsx";
import {
  anotherTabShown,
  followNotificationsPreference,
  followProjectNotices,
} from "./project-notices.ts";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const tab = (id: string, shown: boolean): ShellTab => ({
  id,
  name: id,
  shown,
  state: "idle",
});

const ASKS: ProjectNotice = {
  id: "1",
  news: "asks",
  project: "docs",
  title: "docs-site: an agent asks you something",
};

let mounted: Root | null = null;
let stop: (() => void) | null = null;

/**
 * The editor of project `own` in the desktop app, its toasts drawn, or Home's start page with
 * `null`: what it asks of the shell is recorded, and `tell` gives it the app's notice as the app
 * would.
 */
const page = async (own: string | null) => {
  // fake clock: `OverlayHost` draws a toast on the timer after it is asked for one.
  vi.useFakeTimers();
  const asked: string[] = [];
  let current: ProjectNotice | null = null;
  const listeners = new Set<(value: ProjectNotice | null) => void>();
  setPlatform({
    notifications: {
      prefer: (preference: string) => {
        asked.push(`prefer ${preference}`);
        return Promise.resolve();
      },
    },
    projectId: { current: () => own, subscribe: () => () => undefined },
    projectNotice: {
      current: () => current,
      subscribe: (listener: (value: ProjectNotice | null) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    projects: {
      current: () => Promise.resolve(null),
      dismissNotice: (id: string) => {
        asked.push(`dismiss ${id}`);
        return Promise.resolve();
      },
      list: () => Promise.resolve([]),
      show: (id: string) => {
        asked.push(`show ${id}`);
        return Promise.resolve();
      },
    },
    serverUrl: "",
  } as unknown as Platform);
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById("root") as HTMLElement);
  mounted = root;
  await act(async () => {
    root.render(
      <>
        {own === null ? <WelcomePage /> : null}
        <OverlayHost />
      </>
    );
    await Promise.resolve();
  });
  // The editor follows them from its app (`app.tsx`); Home's page on its own.
  stop = own === null ? null : followProjectNotices();
  return {
    asked,
    tell: (next: ProjectNotice | null) =>
      act(async () => {
        current = next;
        for (const listener of listeners) {
          listener(next);
        }
        await vi.advanceTimersByTimeAsync(0);
      }),
  };
};

const goToIt = () =>
  [...document.body.querySelectorAll("button")].find(
    (b) => b.textContent === "Go to it"
  );

afterEach(() => {
  stop?.();
  stop = null;
  // Its toasts outlive an `OverlayHost`: the next one drawn would show them.
  toast.dismiss();
  vi.useRealTimers();
  act(() => mounted?.unmount());
  mounted = null;
  setPlatform(null);
  document.body.innerHTML = "";
});

describe("the notice of another project's agent (ADR 0005)", () => {
  it("says which project's agent asks, and Go to it shows that project's tab", async () => {
    const { asked, tell } = await page("shop");
    await tell(ASKS);
    expect(document.body.textContent).toContain(
      "docs-site: an agent asks you something"
    );
    await act(async () => goToIt()?.click());
    expect(asked).toEqual(["show docs"]);
  });

  it("shows on Home's start page too", async () => {
    const { asked, tell } = await page(null);
    await tell(ASKS);
    expect(document.body.textContent).toContain(
      "docs-site: an agent asks you something"
    );
    await act(async () => goToIt()?.click());
    expect(asked).toContain("show docs");
  });

  it("is over in every view once its toast times out", async () => {
    const { asked, tell } = await page("shop");
    await tell(ASKS);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(11_000);
    });
    expect(asked).toContain("dismiss 1");
  });

  it("is not shown in the project view of the project it is about", async () => {
    const { tell } = await page("docs");
    await tell({ ...ASKS, id: "2", title: "docs: an agent finished" });
    expect(document.body.textContent).not.toContain("docs: an agent finished");
    expect(goToIt()).toBeUndefined();
  });
});

describe("the person's Notifications preference (ADR 0005)", () => {
  it("is told the desktop app as the editor loads, and at each change", async () => {
    const { asked } = await page("shop");
    const stopTelling = followNotificationsPreference();
    usePreferences.getState().set("notifications", "both");
    stopTelling();
    usePreferences.getState().reset("notifications");
    expect(asked.filter((a) => a.startsWith("prefer"))).toEqual([
      "prefer off",
      "prefer both",
    ]);
  });
});

describe("who tells a project view's own agents' news (ADR 0005)", () => {
  const shell = (own: string | null, tabs?: readonly ShellTab[]) =>
    ({
      ...(own === null
        ? {}
        : {
            projectId: { current: () => own, subscribe: () => () => undefined },
          }),
      ...(tabs
        ? { tabs: { current: () => tabs, subscribe: () => () => undefined } }
        : {}),
    }) as unknown as Platform;

  it("the page, while its project's tab is on screen, or in a browser", () => {
    expect(anotherTabShown(shell("a", [tab("a", true), tab("b", false)]))).toBe(
      false
    );
    expect(anotherTabShown(shell(null))).toBe(false);
  });

  it("the app, while another project's tab or Home is on screen", () => {
    expect(anotherTabShown(shell("a", [tab("a", false), tab("b", true)]))).toBe(
      true
    );
    expect(anotherTabShown(shell("a", [tab("a", false)]))).toBe(true);
  });
});
