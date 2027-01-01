// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type {
  OtherPng,
  PagePngsRedrawn,
  PagePngsState,
} from "@ultrapaint/contracts/pages";
import { defaultSettings, type Settings } from "@ultrapaint/contracts/settings";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DialogHost } from "../components/dialogs.tsx";
import { OverlayHost } from "../components/ui/overlays.tsx";
import { usePagePngs } from "../state/page-pngs.ts";
import { useProject } from "../state/project.ts";
import { followServer } from "../state/server-data.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { SettingsPage } from "./settings.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const initialProject = useProject.getState();
const initialPngs = usePagePngs.getState();

const NONE: PagePngsState = {
  earlier: 0,
  others: [],
  redrawing: null,
  upToDate: 0,
  waiting: 0,
  written: 0,
};
const OTHERS: readonly OtherPng[] = [
  { file: "docs/designs/orders.page.png", seen: "1" },
  { file: "docs/designs/shop/basket.page.png", seen: "2" },
];

describe("where the PNG of every design is kept (ADR 0009)", () => {
  let mounted: Root;
  let container: HTMLElement;
  let unfollow: () => void;
  let png: PagePngsState;

  const row = () =>
    container.querySelector<HTMLElement>("[data-setting=page-pngs]");
  const place = () => row()?.querySelector<HTMLElement>("[role=combobox]");
  const button = (name: string) =>
    [...(row()?.querySelectorAll("button") ?? [])].find(
      (b) => b.textContent === name
    );
  const inDialog = (name: string) =>
    [
      ...document.querySelectorAll<HTMLElement>("[role=alertdialog] button"),
    ].find((b) => b.textContent === name);
  const inputs = (method: string) =>
    fakeApi.calls.filter((c) => c.method === method).map((c) => c.input);
  const press = (element: HTMLElement | undefined) =>
    act(() => {
      if (!element) {
        throw new Error("nothing to press");
      }
      element.click();
      return Promise.resolve();
    });

  const choose = async (label: string) => {
    act(() => {
      place()?.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0 })
      );
      place()?.click();
    });
    await press(
      [...document.querySelectorAll<HTMLElement>("[role=option]")].find((o) =>
        o.textContent?.startsWith(label)
      )
    );
  };

  /** The settings page, on a project whose file says `config` and whose PNGs are `state`. */
  const shown = async (
    config: { readonly localPagePngs?: true; readonly pagePngs?: true },
    state: Partial<PagePngsState> = {}
  ) => {
    png = { ...NONE, ...state };
    const settings = { ...defaultSettings("/repo"), ...config };
    const info = {
      configured: true,
      settings,
      storage: {
        configPath: "/repo/ultrapaint.config.json",
        mode: "file" as const,
      },
    };
    fakeApi.respond("project.info", () => ({
      ...info,
      settings: useProject.getState().settings ?? settings,
    }));
    fakeApi.respond("pages.list", () => ({ canvases: [], pages: [] }));
    fakeApi.respond("edit.state", () => ({ canRedo: false, canUndo: false }));
    fakeApi.respond("pages.companions", () => ({ brief: 0, png }));
    fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
    useProject.setState({
      info,
      loaded: true,
      settings,
      settingsOpen: true,
      settingsSection: "sources",
    });
    act(() =>
      mounted.render(
        <>
          <SettingsPage />
          <DialogHost />
          <OverlayHost />
        </>
      )
    );
    await act(() => fakeApi.requested("pages.companions"));
  };

  beforeEach(() => {
    fakeApi.reset();
    unfollow = followServer({ report: () => undefined });
    container = document.createElement("div");
    document.body.append(container);
    mounted = createRoot(container);
  });

  afterEach(() => {
    act(() => mounted.unmount());
    unfollow();
    container.remove();
    useProject.setState(initialProject, true);
    usePagePngs.setState(initialPngs, true);
  });

  it("is off in a new project, with nothing to redraw", async () => {
    await shown({}, { others: OTHERS });
    expect(place()?.textContent).toBe("Off");
    expect(button("Redraw all")).toBeUndefined();
  });

  it("is in the repository where the PNGs were on before", async () => {
    await shown({ pagePngs: true });
    expect(place()?.textContent).toBe("In the repository");
    expect(inputs("settings.set")).toEqual([]);
  });

  it("is chosen among three, each saved as its own setting", async () => {
    await shown({});
    await choose("On this computer");
    await choose("In the repository");
    await choose("Off");
    const saved = inputs("settings.set") as Settings[];
    expect(
      saved.map(({ localPagePngs, pagePngs }) => ({ localPagePngs, pagePngs }))
    ).toEqual([
      { localPagePngs: true, pagePngs: undefined },
      { localPagePngs: undefined, pagePngs: true },
      { localPagePngs: undefined, pagePngs: undefined },
    ]);
  });

  /** The settings changed by something else than this dialog, told by the server. */
  const changedOutside = (changes: Partial<Settings>) => {
    const { info, settings } = useProject.getState();
    act(() =>
      fakeApi.emit("project", {
        ...info,
        settings: { ...defaultSettings("/repo"), ...settings, ...changes },
      })
    );
  };
  const typeDesigns = (value: string) => {
    const designs =
      container.querySelector<HTMLInputElement>("#settings-designs");
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )?.set?.call(designs, value);
      designs?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return designs;
  };

  it("follows a place chosen outside the editor while the settings are open", async () => {
    await shown({});
    changedOutside({ pagePngs: true });
    expect(place()?.textContent).toBe("In the repository");
  });

  it("keeps a path half typed when the place changes outside the editor", async () => {
    await shown({});
    const designs = typeDesigns("docs/pages");
    changedOutside({ pagePngs: true });
    expect(designs?.value).toBe("docs/pages");
  });

  it("saves a path with the place chosen outside the editor meanwhile", async () => {
    await shown({});
    const designs = typeDesigns("docs/pages");
    changedOutside({ pagePngs: true });
    await act(async () => {
      designs?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
      await fakeApi.requested("settings.set");
    });
    expect(inputs("settings.set")).toMatchObject([
      { designsDir: "docs/pages", pagePngs: true },
    ]);
  });

  it("leaves the place chosen outside the editor when what was detected is undone", async () => {
    await shown({});
    fakeApi.respond("setup.detect", () => ({
      anchors: [],
      cssEntries: [],
      designsDirs: ["screens"],
      libraries: [],
      repoName: "repo",
    }));
    const pressed = (name: string) =>
      press(
        [...document.querySelectorAll("button")].find(
          (b) => b.textContent === name
        )
      );
    await pressed("Detect again");
    await act(() => fakeApi.requested("settings.set"));
    changedOutside({ pagePngs: true });
    await pressed("Undo");
    await act(() => fakeApi.requested("settings.set", 2));
    expect(inputs("settings.set")).toMatchObject([
      { designsDir: "screens" },
      { designsDir: defaultSettings("/repo").designsDir, pagePngs: true },
    ]);
  });

  it("offers to remove the PNGs left wherever they were kept once it is off", async () => {
    await shown({ localPagePngs: true }, { upToDate: 3, written: 3 });
    expect(button("Remove 3 PNGs")).toBeUndefined();
    await choose("Off");
    fakeApi.respond("pages.removeCompanions", () => {
      png = NONE;
      return { left: 0, removed: 3 };
    });
    await press(button("Remove 3 PNGs"));
    expect(inputs("pages.removeCompanions")).toEqual([{ kind: "png" }]);
    expect(row()?.querySelector("[role=status]")?.textContent).toBe(
      "Removed 3 PNGs"
    );
    expect(document.activeElement).toBe(place());
  });

  it("counts them by what they are", async () => {
    await shown(
      { pagePngs: true },
      { earlier: 3, others: OTHERS, upToDate: 12, written: 15 }
    );
    expect(row()?.textContent).toContain(
      "12 up to date · 3 from an earlier version · 2 not saved by Ultrapaint"
    );
  });

  it("offers no Redraw all while every one is up to date", async () => {
    await shown({ pagePngs: true }, { upToDate: 12, written: 12 });
    expect(row()?.textContent).toContain("12 up to date");
    expect(button("Redraw all")).toBeUndefined();
  });

  it("redraws them all, saying how far it is", async () => {
    await shown({ pagePngs: true }, { earlier: 3, written: 3 });
    let finish: (redrawn: PagePngsRedrawn) => void = () => undefined;
    fakeApi.respond(
      "pages.redrawPngs",
      () =>
        new Promise<PagePngsRedrawn>((resolve) => {
          finish = resolve;
        })
    );
    await press(button("Redraw all"));
    expect(inputs("pages.redrawPngs")).toEqual([{ replace: [] }]);
    expect(row()?.textContent).toContain("Redrawing 1 of 3…");
    expect(button("Redraw all")?.disabled).toBe(true);
    act(() => fakeApi.emit("pagePngs", { redrawing: { done: 1, total: 3 } }));
    expect(row()?.textContent).toContain("Redrawing 2 of 3…");
    png = { ...NONE, upToDate: 3, written: 3 };
    await act(() => {
      fakeApi.emit("pagePngs", { redrawing: null });
      finish({ drawn: 3, left: 0 });
      return Promise.resolve();
    });
    expect(row()?.textContent).toContain("3 up to date");
    expect(button("Redraw all")).toBeUndefined();
    expect(row()?.textContent).toContain("Redrew 3 PNGs");
  });

  it("asks before it replaces those not saved by Ultrapaint, and replaces the files it named", async () => {
    await shown({ pagePngs: true }, { earlier: 1, others: OTHERS, written: 1 });
    fakeApi.respond("pages.redrawPngs", () => ({ drawn: 3, left: 0 }));
    await press(button("Redraw all"));
    const dialog = document.querySelector("[role=alertdialog]");
    expect(dialog?.querySelector("h2")?.textContent).toBe(
      "Replace 2 PNGs not saved by Ultrapaint?"
    );
    for (const { file } of OTHERS) {
      expect(dialog?.textContent).toContain(file);
    }
    expect(inputs("pages.redrawPngs")).toEqual([]);
    await press(inDialog("Replace"));
    expect(inputs("pages.redrawPngs")).toEqual([{ replace: OTHERS }]);
  });

  it("says it is redrawing only once it is answered", async () => {
    await shown({ pagePngs: true }, { earlier: 1, others: OTHERS, written: 1 });
    await press(button("Redraw all"));
    expect(row()?.textContent).not.toContain("Redrawing");
    expect(button("Redraw all")?.getAttribute("aria-busy")).toBeNull();
    fakeApi.respond("pages.redrawPngs", () => new Promise(() => undefined));
    await press(inDialog("Replace"));
    expect(row()?.textContent).toContain("Redrawing 1 of 3…");
  });

  it("answered no, keeps those and redraws the others", async () => {
    await shown({ pagePngs: true }, { earlier: 1, others: OTHERS, written: 1 });
    fakeApi.respond("pages.redrawPngs", () => ({ drawn: 1, left: 0 }));
    await press(button("Redraw all"));
    await press(inDialog("Keep them"));
    expect(inputs("pages.redrawPngs")).toEqual([{ replace: [] }]);
  });

  it("answered no with no others to redraw, does nothing", async () => {
    await shown({ pagePngs: true }, { others: OTHERS });
    await press(button("Redraw all"));
    await press(inDialog("Cancel"));
    expect(inputs("pages.redrawPngs")).toEqual([]);
  });

  it("says how many it could not draw and why, until another place is chosen", async () => {
    await shown({ pagePngs: true }, { earlier: 3, written: 3 });
    fakeApi.respond("pages.redrawPngs", () => ({
      drawn: 1,
      left: 2,
      reason: "no editor is open to draw it",
    }));
    await press(button("Redraw all"));
    const alert = () => row()?.querySelector("[role=alert]");
    expect(alert()?.textContent).toBe(
      "Couldn’t redraw 2 of 3 PNGs. No editor is open to draw it."
    );
    expect(button("Redraw all")).toBeDefined();
    await choose("On this computer");
    expect(alert()).toBeNull();
  });

  it("says why when the redraw itself fails", async () => {
    await shown({ pagePngs: true }, { earlier: 3, written: 3 });
    fakeApi.respond("pages.redrawPngs", () =>
      Promise.reject(new Error("the pages could not be read"))
    );
    await press(button("Redraw all"));
    expect(row()?.querySelector("[role=alert]")?.textContent).toBe(
      "Couldn’t redraw the PNGs. The pages could not be read."
    );
  });
});
