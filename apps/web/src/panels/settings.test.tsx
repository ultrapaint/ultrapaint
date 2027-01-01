// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { PagePngsState } from "@ultrapaint/contracts/pages";
import { defaultSettings, type Settings } from "@ultrapaint/contracts/settings";
import { REPOSITORY_CODE } from "@ultrapaint/contracts/sources";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDesignSystem } from "../state/design-system.ts";
import { usePagePngs } from "../state/page-pngs.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { problemRow, SettingsPage } from "./settings.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const initialPngs = usePagePngs.getState();

/** The pages' PNGs with `written` of Ultrapaint's in all. */
const pngs = (written: number): PagePngsState => ({
  earlier: 0,
  others: [],
  redrawing: null,
  upToDate: 0,
  waiting: 0,
  written,
});

const initialDesignSystem = useDesignSystem.getState();

describe("a refused save's reasons", () => {
  it("go under the row they are about", () => {
    expect(problemRow("Repository path does not exist: /nowhere")).toBe("path");
    expect(problemRow("Designs directory does not exist: docs/x")).toBe(
      "designs"
    );
    expect(problemRow("Application has no package.json: apps/x")).toBe(
      "application"
    );
    expect(problemRow("Component directory does not exist: src/ui")).toBe(
      "components"
    );
  });

  it("go under the code and references rows (ADR 0028)", () => {
    expect(problemRow("Code folder does not exist: site")).toBe("code");
    expect(problemRow("Reference folder does not exist: /x")).toBe(
      "references"
    );
  });

  it("go under the row changed when no row holds them", () => {
    expect(problemRow("Settings were set in the meantime.")).toBeNull();
  });
});

describe("the settings save as they change (ADR 0004)", () => {
  const settings: Settings = {
    ...defaultSettings("/repo"),
    code: [{ ...REPOSITORY_CODE, stylesheets: ["src/index.css"] }],
  };
  let mounted: Root;
  let container: HTMLElement;

  const sets = () =>
    fakeApi.calls
      .filter((c) => c.method === "settings.set")
      .map((c) => c.input as Settings);

  const row = (id: string) =>
    container.querySelector(`#${id}`)?.closest(".px-4") ?? null;

  beforeEach(() => {
    fakeApi.reset();
    const info = {
      configured: true,
      settings,
      storage: { configPath: "/repo/ultrapaint.config.json", mode: "file" },
    } as const;
    fakeApi.respond("project.info", () => ({
      ...info,
      settings: useProject.getState().settings ?? settings,
    }));
    fakeApi.respond("pages.list", () => ({ canvases: [], pages: [] }));
    fakeApi.respond("edit.state", () => ({ canRedo: false, canUndo: false }));
    fakeApi.respond("pages.companions", () => ({ brief: 0, png: pngs(0) }));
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
    act(() => {
      mounted.render(<SettingsPage />);
    });
  });

  afterEach(() => {
    act(() => mounted.unmount());
    container.remove();
    usePagePngs.setState(initialPngs, true);
  });

  it("a switch saves at once, with no Save button", async () => {
    fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
    const toggle = container.querySelector<HTMLElement>(
      "#settings-page-briefs"
    );
    act(() => toggle?.click());
    await act(async () => {
      await fakeApi.requested("settings.set");
    });
    expect(sets()).toEqual([{ ...settings, pageBriefs: true }]);
    const buttons = [...container.querySelectorAll("button")].map(
      (b) => b.textContent
    );
    expect(buttons).not.toContain("Save");
  });

  it("saves the problems the project ignores now, not the list the dialog opened with (ADR 0016)", async () => {
    fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
    // Ignored from Problems while the dialog is open.
    useProject.setState({
      settings: { ...settings, ignoredProblems: ["DESIGN.md:colors:x"] },
    });
    const toggle = container.querySelector<HTMLElement>(
      "#settings-page-briefs"
    );
    act(() => toggle?.click());
    await act(async () => {
      await fakeApi.requested("settings.set");
    });
    expect(sets()).toEqual([
      {
        ...settings,
        ignoredProblems: ["DESIGN.md:colors:x"],
        pageBriefs: true,
      },
    ]);
  });

  it("has no footer: the close button is the way out, and the header names the section alone", () => {
    const buttons = [...container.querySelectorAll("button")].map(
      (b) => b.textContent
    );
    expect(container.querySelector("footer")).toBeNull();
    expect(buttons).not.toContain("Done");
    expect(container.querySelector("button[aria-label=Close]")).not.toBeNull();
    expect(container.querySelector("header h2")?.textContent).toBe(
      "SettingsSources"
    );
  });

  const typeDesigns = (value: string) => {
    const input =
      container.querySelector<HTMLInputElement>("#settings-designs");
    if (!input) {
      throw new Error("no field");
    }
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )?.set?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("a path still being typed is saved when the close button closes the dialog", async () => {
    fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
    typeDesigns("docs/pages");
    expect(sets()).toEqual([]);
    act(() =>
      container.querySelector<HTMLElement>("button[aria-label=Close]")?.click()
    );
    await act(async () => {
      await fakeApi.requested("settings.set");
    });
    expect(useProject.getState().settingsOpen).toBe(false);
    expect(sets()).toEqual([{ ...settings, designsDir: "docs/pages" }]);
  });

  it("a path still being typed is saved when Escape closes the dialog", async () => {
    fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
    typeDesigns("docs/pages");
    // Escape closes the dialog through its onOpenChange, as the close button does.
    act(() => useProject.getState().openSettings(false));
    await act(async () => {
      await fakeApi.requested("settings.set");
    });
    expect(sets()).toEqual([{ ...settings, designsDir: "docs/pages" }]);
  });

  it("a path is saved when its field is left, not as it is typed", async () => {
    fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
    const input =
      container.querySelector<HTMLInputElement>("#settings-designs");
    if (!input) {
      throw new Error("no field");
    }
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )?.set?.call(input, "docs/pages");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(sets()).toEqual([]);
    act(() => {
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    await act(async () => {
      await fakeApi.requested("settings.set");
    });
    expect(sets()).toEqual([{ ...settings, designsDir: "docs/pages" }]);
    expect(input.value).toBe("docs/pages");
  });

  it("a stylesheet is shown and saved as a path from the repository's root (ADR 0013)", async () => {
    fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
    act(() => useProject.setState({ settingsSection: "designSystem" }));
    const input = container.querySelector<HTMLInputElement>("#settings-css");
    if (!input) {
      throw new Error("no field");
    }
    expect(input.value).toBe("src/index.css");
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )?.set?.call(input, "app/src/index.css");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    await act(async () => {
      await fakeApi.requested("settings.set");
    });
    expect(sets()).toEqual([
      {
        ...settings,
        code: [{ ...REPOSITORY_CODE, stylesheets: ["app/src/index.css"] }],
      },
    ]);
  });

  it("the brief of every design is off, and saved as its switch turns on (ADR 0009)", async () => {
    fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
    const toggle = container.querySelector<HTMLElement>(
      "#settings-page-briefs"
    );
    expect(toggle?.getAttribute("aria-checked")).toBe("false");
    act(() => toggle?.click());
    await act(async () => {
      await fakeApi.requested("settings.set");
    });
    expect(sets()).toEqual([{ ...settings, pageBriefs: true }]);
  });

  describe("the files kept beside each design (ADR 0009)", () => {
    const buttonOf = (id: string) =>
      row(id)?.querySelector<HTMLButtonElement>(
        "button:not([role=switch], [role=combobox])"
      ) ?? null;

    /** The window comes back, which reads how many there are again. */
    const comesBack = () =>
      act(async () => {
        const before = fakeApi.calls.filter(
          (c) => c.method === "pages.companions"
        ).length;
        window.dispatchEvent(new Event("focus"));
        await fakeApi.requested("pages.companions", before + 1);
      });

    it("are not offered for removal while their setting is on", async () => {
      fakeApi.respond("pages.companions", () => ({ brief: 2, png: pngs(3) }));
      act(() =>
        useProject.setState({ settings: { ...settings, pageBriefs: true } })
      );
      await comesBack();
      expect(buttonOf("settings-page-pngs")?.textContent).toBe("Remove 3 PNGs");
      expect(buttonOf("settings-page-briefs")).toBeNull();
    });

    it("are removed together once their setting is off, and the focus stays in the row", async () => {
      let briefs = 2;
      fakeApi.respond("pages.companions", () => ({
        brief: briefs,
        png: pngs(0),
      }));
      fakeApi.respond("pages.removeCompanions", () => {
        briefs = 0;
        return { left: 0, removed: 2 };
      });
      await comesBack();
      expect(buttonOf("settings-page-pngs")).toBeNull();
      const button = buttonOf("settings-page-briefs");
      expect(button?.textContent).toBe("Remove 2 briefs");
      await act(async () => {
        button?.focus();
        button?.click();
        await fakeApi.requested("pages.removeCompanions");
      });
      await comesBack();
      expect(
        fakeApi.calls
          .filter((c) => c.method === "pages.removeCompanions")
          .map((c) => c.input)
      ).toEqual([{ kind: "brief" }]);
      expect(buttonOf("settings-page-briefs")).toBeNull();
      expect(
        row("settings-page-briefs")?.querySelector("[role=status]")?.textContent
      ).toBe("Removed 2 briefs");
      expect(document.activeElement?.id).toBe("settings-page-briefs");
    });

    it("that couldn't all be removed are counted, and the focus stays on the button", async () => {
      let png = 2;
      fakeApi.respond("pages.companions", () => ({
        brief: 0,
        png: pngs(png),
      }));
      fakeApi.respond("pages.removeCompanions", () => {
        png = 1;
        return { left: 1, removed: 1 };
      });
      await comesBack();
      const button = buttonOf("settings-page-pngs");
      await act(async () => {
        button?.focus();
        button?.click();
        await fakeApi.requested("pages.removeCompanions");
      });
      await comesBack();
      expect(
        row("settings-page-pngs")?.querySelector("[role=alert]")?.textContent
      ).toBe("Couldn’t remove 1 of 2 PNGs. Try again.");
      expect(buttonOf("settings-page-pngs")?.textContent).toBe("Remove 1 PNG");
      expect(document.activeElement).toBe(buttonOf("settings-page-pngs"));
    });

    it("say under their row why they weren't removed", async () => {
      fakeApi.respond("pages.companions", () => ({ brief: 0, png: pngs(1) }));
      fakeApi.respond("pages.removeCompanions", () =>
        Promise.reject(new Error("The folder can’t be written."))
      );
      await comesBack();
      await act(async () => {
        buttonOf("settings-page-pngs")?.click();
        await fakeApi.requested("pages.removeCompanions");
      });
      expect(
        row("settings-page-pngs")?.querySelector("[role=alert]")?.textContent
      ).toBe(
        "Couldn’t remove the PNGs. Try again.The folder can’t be written."
      );
      expect(buttonOf("settings-page-pngs")?.textContent).toBe("Remove 1 PNG");
    });
  });

  it("a change that wasn't saved says why under its row", async () => {
    fakeApi.respond("settings.set", () => ({
      ok: false,
      problems: ["Settings were set in the meantime."],
    }));
    act(() =>
      container.querySelector<HTMLElement>("#settings-page-briefs")?.click()
    );
    await act(async () => {
      await fakeApi.requested("settings.set");
    });
    expect(
      row("settings-page-briefs")?.querySelector("[role=alert]")?.textContent
    ).toBe("Couldn’t save this change.Settings were set in the meantime.");
  });
});

describe("the settings before they are read", () => {
  let mounted: Root;
  let container: HTMLElement;

  beforeEach(() => {
    fakeApi.reset();
    useProject.setState({
      loadError: null,
      loaded: false,
      settings: null,
      settingsOpen: true,
      settingsSection: "sources",
    });
    container = document.createElement("div");
    mounted = createRoot(container);
    act(() => {
      mounted.render(<SettingsPage />);
    });
  });

  afterEach(() => {
    act(() => mounted.unmount());
  });

  it("show the sections and skeleton rows, not a blank page", () => {
    expect(
      container.querySelector("nav[aria-label='Settings sections']")
    ).not.toBeNull();
    expect(
      container.querySelector("[role=status][aria-busy=true]")
    ).not.toBeNull();
    expect(container.querySelector("[role=status] input")).toBeNull();
  });

  it("list the sections a saved project has, so none appears when the read lands", async () => {
    const listed = () =>
      [
        ...container.querySelectorAll(
          "nav[aria-label='Settings sections'] button"
        ),
      ].map((b) => b.textContent);
    const before = listed();
    expect(before).toContain("Agents");
    fakeApi.respond("project.info", () => ({
      configured: true,
      settings: defaultSettings("/repo"),
      storage: { mode: "managed" },
    }));
    fakeApi.respond("pages.list", () => ({ canvases: [], pages: [] }));
    fakeApi.respond("edit.state", () => ({ canRedo: false, canUndo: false }));
    await act(async () => {
      await useProject.getState().load();
    });
    expect(useProject.getState().loaded).toBe(true);
    expect(listed()).toEqual(before);
  });

  it("say why a failed read failed, and Try again reads them", async () => {
    fakeApi.respond("project.info", () =>
      Promise.reject(new Error("the server is away"))
    );
    await act(async () => {
      await useProject.getState().load();
    });
    expect(container.querySelector("[role=alert]")?.textContent).toBe(
      "Couldn’t load the settings (the server is away).Try again"
    );
    const settings = defaultSettings("/repo");
    fakeApi.respond("project.info", () => ({
      configured: false,
      settings,
      storage: { mode: "ephemeral" },
    }));
    const tryAgain = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "Try again"
    );
    await act(async () => {
      tryAgain?.click();
      await fakeApi.requested("project.info", 2);
    });
    expect(useProject.getState().loaded).toBe(true);
    expect(container.querySelector("#settings-designs")).not.toBeNull();
    expect(container.querySelector("[role=alert]")).toBeNull();
  });
});

describe("Settings › Design system › Ignored problems (ADR 0016)", () => {
  const MISSING_PRIMARY = {
    message: "No 'primary' color defined.",
    path: "colors",
    severity: "warning",
  } as const;
  const ID = `DESIGN.md:colors:${MISSING_PRIMARY.message}`;
  let mounted: Root;
  let container: HTMLElement;

  const open = (ignoredProblems: readonly string[]) => {
    const settings = { ...defaultSettings("/repo"), ignoredProblems };
    const info = {
      configured: true,
      settings,
      storage: { configPath: "/repo/ultrapaint.config.json", mode: "file" },
    } as const;
    fakeApi.respond("project.info", () => info);
    useProject.setState({
      info,
      loaded: true,
      settings,
      settingsOpen: true,
      settingsSection: "designSystem",
    });
    useDesignSystem.setState({
      document: {
        body: "",
        findings: [MISSING_PRIMARY],
        held: [],
        legacy: false,
        path: "DESIGN.md",
        sections: [],
        text: "",
      },
      loaded: true,
    });
    act(() => mounted.render(<SettingsPage />));
  };

  const group = () =>
    [...container.querySelectorAll("section")].find(
      (s) => s.querySelector("h3")?.textContent === "Ignored problems"
    );

  beforeEach(() => {
    fakeApi.reset();
    container = document.createElement("div");
    mounted = createRoot(container);
  });

  afterEach(() => {
    act(() => mounted.unmount());
    useDesignSystem.setState(initialDesignSystem, true);
  });

  it("says nothing is ignored, so the place is found before it is needed", () => {
    open([]);
    expect(group()?.textContent).toContain("Nothing ignored");
  });

  it("lists a problem the project left, and shows it again", async () => {
    fakeApi.respond("settings.set", () => ({ ok: true, problems: [] }));
    open([ID]);
    expect(group()?.textContent).toContain("No primary colour");
    expect(group()?.textContent).toContain(
      "DESIGN.md · ignored for the project"
    );
    const again = [...(group()?.querySelectorAll("button") ?? [])].find(
      (b) => b.textContent === "Show again"
    );
    await act(async () => {
      again?.click();
      await Promise.resolve();
    });
    const saved = fakeApi.calls.find((c) => c.method === "settings.set")
      ?.input as Settings | undefined;
    expect(saved?.ignoredProblems).toEqual([]);
  });
});
