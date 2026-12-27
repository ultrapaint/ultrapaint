// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { readAppLink } from "@ultrapaint/contracts/app-link";
import type { ProjectInfo } from "@ultrapaint/contracts/project";
import type { PointView } from "@ultrapaint/contracts/snapshots";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OverlayHost } from "@/components/ui/overlays";
import { toast } from "@/components/ui/toast";
import { type Platform, setPlatform } from "../platform.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { useSnapshotView } from "../state/snapshot-view.ts";
import { setLinkProject } from "../state/url.ts";
import { AppOffer } from "./app-offer.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const CONFIG = "/work/shop/ultrapaint.config.json";
const SAVED: ProjectInfo = {
  configured: true,
  machine: "devbox",
  name: "Shop",
  repoPath: "/work/shop",
  storage: { configPath: CONFIG, mode: "file" },
};

const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";

const initialEditor = useEditor.getState();
const initialProject = useProject.getState();
let mounted: Root | null = null;
/** The app links the browser was asked to open, in order. */
let opened: string[] = [];

/** The page is in the browser that names itself `userAgent`, on a screen of `touches` fingers. */
const inBrowser = (userAgent: string, touches = 0) => {
  vi.stubGlobal("navigator", {
    ...navigator,
    maxTouchPoints: touches,
    userAgent,
  });
};

/** Draws the offer as a load of the editor does. */
const load = async () => {
  act(() => mounted?.unmount());
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById("root") as HTMLElement);
  mounted = root;
  await act(async () => {
    root.render(
      <>
        <AppOffer />
        <OverlayHost />
      </>
    );
    await Promise.resolve();
  });
};

const offer = () => document.body.querySelector('[aria-label="Desktop app"]');
const button = (name: string) =>
  [...document.body.querySelectorAll("button")].find(
    (b) => b.textContent === name || b.getAttribute("aria-label") === name
  );
const press = (name: string) =>
  act(() => {
    const found = button(name);
    if (!found) {
      throw new Error(`no button ${name}`);
    }
    found.click();
  });

beforeEach(() => {
  // fake clock: how long the app has to take the focus, and the timer a toast is drawn on.
  vi.useFakeTimers();
  opened = [];
  localStorage.clear();
  setPlatform(null);
  inBrowser(MAC);
  useEditor.setState(initialEditor, true);
  useProject.setState({ ...initialProject, info: SAVED }, true);
  setLinkProject(CONFIG);
  window.history.replaceState(null, "", "/?canvas=main&route=/pricing");
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    opened.push(this.href);
  });
});

afterEach(() => {
  // Its toasts outlive an `OverlayHost`: the next one drawn would show them.
  toast.dismiss();
  act(() => mounted?.unmount());
  mounted = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setLinkProject(undefined);
  setPlatform(null);
  localStorage.clear();
  useEditor.setState(initialEditor, true);
  useProject.setState(initialProject, true);
  useSnapshotView.setState({ view: null });
  document.body.innerHTML = "";
});

describe("the offer to open the project in the desktop app (ADR 0005)", () => {
  it("opens the app where the editor is, and goes", async () => {
    await load();
    press("Open app");
    expect(opened.map(readAppLink)).toEqual([
      {
        machine: "devbox",
        place: "/?canvas=main&route=%2Fpricing",
        project: "/work/shop",
      },
    ]);
    expect(offer()).toBeNull();
  });

  it("is made again at the next link, the app opened from the last", async () => {
    await load();
    press("Open app");
    await load();
    expect(offer()).not.toBeNull();
  });

  it("closed, is not made again in this browser", async () => {
    await load();
    press("Don’t ask again");
    expect(offer()).toBeNull();
    await load();
    expect(offer()).toBeNull();
    expect(opened).toEqual([]);
  });

  it("asks whether nothing opened, with where to get the app, when nothing took the focus", async () => {
    await load();
    press("Open app");
    await act(() => vi.advanceTimersByTimeAsync(3500));
    expect(document.body.textContent).toContain("Nothing opened?");
    expect(button("Download")).toBeDefined();
  });

  it("says nothing once the app, or the browser's question, took the focus", async () => {
    await load();
    press("Open app");
    window.dispatchEvent(new Event("blur"));
    await act(() => vi.advanceTimersByTimeAsync(3500));
    expect(document.body.textContent).not.toContain("Nothing opened?");
  });

  it("is not made of a project saved nowhere, which the app would not find", async () => {
    useProject.setState({
      info: { ...SAVED, storage: { mode: "ephemeral" } },
    });
    await load();
    expect(offer()).toBeNull();
  });

  it("is not made over a presentation", async () => {
    useEditor.setState({ workspace: "presentation" });
    await load();
    expect(offer()).toBeNull();
  });

  it("is not made over a point of the history, which says so in its place", async () => {
    await load();
    act(() => useSnapshotView.setState({ view: {} as PointView }));
    expect(offer()).toBeNull();
  });

  it("is not made in the app itself", async () => {
    setPlatform({
      projectId: { current: () => "shop", subscribe: () => () => undefined },
      serverUrl: "",
    } as unknown as Platform);
    await load();
    expect(offer()).toBeNull();
  });

  it.each([
    ["Windows", WINDOWS, 0],
    ["a phone", ANDROID, 5],
    ["an iPad, which names itself a Mac", MAC, 5],
  ])(
    "is not made on %s, where the app does not run",
    async (_, agent, touches) => {
      inBrowser(agent, touches);
      await load();
      expect(offer()).toBeNull();
    }
  );
});
