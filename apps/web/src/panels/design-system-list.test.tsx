// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import {
  type DesignSystem,
  type DesignSystemState,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import { defaultSettings } from "@ultrapaint/contracts/settings";
import type { Preview } from "@ultrapaint/preview-core/preview";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBoard } from "../state/board.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useDesignSystemSetup } from "../state/design-system-setup.ts";
import { useEditor } from "../state/editor.ts";
import { followLook } from "../state/look.ts";
import { useLookPage } from "../state/look-page.ts";
import { useProblems } from "../state/problems.ts";
import { useProject } from "../state/project.ts";
import { followServer } from "../state/server-data.ts";
import { useSync } from "../state/sync.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { until } from "../testing/until.ts";
import { DesignSystemList } from "./design-system-list.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const own: DesignSystem = {
  ...emptyDesignSystem(),
  colors: [{ name: "Semantic", tokens: [{ name: "ink", value: "#111111" }] }],
};

// The server's own words (`design-system-files.ts`, `dtcg.ts`), as it sends them.
const NOT_JSON =
  "design-system.json is not valid: not JSON: SyntaxError: Expected double-quoted property name in JSON at position 18 (line 3 column 1)";
const NOT_A_DESIGN_SYSTEM =
  'design-system.json is not valid: Missing key\n  at ["colors"]';
const TOKENS_NOT_JSON =
  "design.tokens.json is not JSON: SyntaxError: Expected property name or '}' in JSON at position 1 (line 1 column 2): the values are design-system.json's and the code's until it reads";
const NOTE =
  "design.tokens.json: `shadow.card`: its value could not be read as CSS, so it is left out.";

const initialProject = useProject.getState();
const initialDesignSystem = useDesignSystem.getState();
const initialSetup = useDesignSystemSetup.getState();
const initialLook = useLookPage.getState();
const initialSync = useSync.getState();
const initialBoard = useBoard.getState();
const initialEditor = useEditor.getState();

let mounted: Root;
let container: HTMLElement;

/** The panel over what the server reads of the design system's files. */
const listOf = async (state: DesignSystemState) => {
  fakeApi.respond("designSystem.get", () => state);
  act(() => mounted.render(<DesignSystemList />));
  await act(() => until(useDesignSystem, (s) => s.loaded));
};

/** What says a file does not read, as it is read. */
const problem = () => container.querySelector('[role="alert"]')?.textContent;
const defaultLook = () =>
  container.querySelector('[aria-label="Default look"]');
/** The foundations and guidelines listed, by name: a row's name leads it, before its count. */
const rows = () =>
  [...container.querySelectorAll("button")]
    .map((b) => b.firstElementChild?.textContent ?? "")
    .filter((name) => name !== "");

beforeEach(() => {
  fakeApi.reset();
  useProject.setState({
    info: { ...initialProject.info, configured: true, name: "shop" },
    settings: defaultSettings("/repo"),
  });
  container = document.createElement("div");
  mounted = createRoot(container);
});

/** What a test followed, stopped after it. */
const stops: (() => void)[] = [];

afterEach(() => {
  act(() => mounted.unmount());
  for (const stop of stops.splice(0)) {
    stop();
  }
  useProject.setState(initialProject, true);
  useDesignSystem.setState(initialDesignSystem, true);
  useDesignSystemSetup.setState(initialSetup, true);
  useLookPage.setState(initialLook, true);
  useSync.setState(initialSync, true);
  useBoard.setState(initialBoard, true);
  useEditor.setState(initialEditor, true);
});

describe("Design system › a file of the design system that does not read", () => {
  it("says what is wrong in design-system.json and where to fix it, in the foundations' place", async () => {
    await listOf({
      designSystem: null,
      document: null,
      problem: NOT_A_DESIGN_SYSTEM,
    });
    expect(problem()).toBe(
      "Not a valid design system." +
        "colors is missing: add it." +
        "Fix it in docs/designs/design-system.json: designs use Ultrapaint’s default look until then."
    );
    // Not the state of a project with no design system, whose foundations are the default look's.
    expect(defaultLook()).toBeNull();
    expect(rows()).toEqual([]);
  });

  it("says where a file that is not JSON stops being it, without the parser's name", async () => {
    await listOf({ designSystem: null, document: null, problem: NOT_JSON });
    expect(problem()).toContain(
      "The file isn’t JSON: expected double-quoted property name in JSON at position 18 (line 3 column 1)."
    );
    expect(problem()).not.toContain("SyntaxError");
    expect(problem()).not.toContain("is not valid");
  });

  it("lists the foundations again once the file reads", async () => {
    await listOf({ designSystem: null, document: null, problem: NOT_JSON });
    // The server tells the editor of the file saved; a read stands for it here.
    fakeApi.respond("designSystem.get", () => ({
      designSystem: own,
      document: null,
    }));
    await act(() => useDesignSystem.getState().load());
    expect(problem()).toBeUndefined();
    expect(rows()).toContain("Colour");
  });

  it("says design.tokens.json does not read over the foundations, which stay listed", async () => {
    await listOf({
      designSystem: own,
      document: null,
      problem: TOKENS_NOT_JSON,
    });
    expect(problem()).toBe(
      "Not a valid tokens file." +
        "The file isn’t JSON: expected property name or } in JSON at position 1 (line 1 column 2)." +
        "Fix it in docs/designs/design.tokens.json: the values are design-system.json’s and the code’s until then."
    );
    expect(rows()).toContain("Colour");
  });

  it("keeps a reason it does not know as the server wrote it", async () => {
    await listOf({
      designSystem: null,
      document: null,
      problem: "the designs directory cannot be read",
    });
    expect(problem()).toContain("the designs directory cannot be read");
  });
});

describe("Design system › files that read", () => {
  it("shows the default look and the ways to make its own with no design system", async () => {
    await listOf({ designSystem: null, document: null });
    expect(problem()).toBeUndefined();
    expect(defaultLook()?.textContent).toContain("Ultrapaint’s default look");
    expect(rows()).toContain("Colour");
  });

  it("lists the design system's own foundations, and nothing else, when it has one", async () => {
    await listOf({ designSystem: own, document: null });
    expect(problem()).toBeUndefined();
    expect(defaultLook()).toBeNull();
    expect(rows()).toContain("Colour");
    expect(container.querySelector("ul")).toBeNull();
  });

  it("leaves what the tokens file left out to Problems (ADR 0016)", async () => {
    await listOf({ designSystem: own, document: null, notes: [NOTE] });
    expect(problem()).toBeUndefined();
    expect(container.textContent).not.toContain("shadow.card");
  });
});

describe("Design system › a face it names that cannot be loaded (ADR 0013)", () => {
  it("names each face, where it comes from and what to do, over the foundations", async () => {
    await listOf({
      designSystem: own,
      document: null,
      faces: [
        {
          face: "Figtree Variable",
          font: "font-sans",
          reason: "not-installed",
          source: "@fontsource-variable/figtree",
        },
        {
          face: "Brand",
          font: "font-brand",
          reason: "missing-file",
          source: "fonts/Brand.woff2",
        },
        { face: "Lora", font: "font-serif", reason: "no-source" },
        {
          face: "Odd",
          font: "font-odd",
          reason: "unknown-source",
          source: "Adobe Fonts",
        },
        {
          face: "Inter Variable",
          font: "font-ui",
          reason: "not-in-source",
          source: "@fontsource-variable/figtree",
        },
      ],
    });
    expect(problem()).toBe(
      "Typefaces the editor can’t load." +
        "Figtree Variable comes from @fontsource-variable/figtree, which isn’t installed in the project: install it there." +
        "Brand comes from fonts/Brand.woff2, which isn’t in the repository: add the file, or change the font’s source." +
        "Lora has no source: give font-serif its package, its file in the repository or its Google Fonts stylesheet." +
        "Odd comes from Adobe Fonts, which the editor can’t load: give font-odd a package, a file in the repository or a Google Fonts stylesheet instead." +
        "Inter Variable isn’t one of the faces @fontsource-variable/figtree has: give font-ui the source that has it, or the face it has." +
        "Frames draw them in a fallback face until then."
    );
    expect(rows()).toContain("Colour");
  });

  it("says nothing once every face loads", async () => {
    await listOf({ designSystem: own, document: null, faces: [] });
    expect(problem()).toBeUndefined();
  });

  it("leaves the page and Problems once the server says the face's source is had, and is declared", async () => {
    const designSystem: DesignSystem = {
      ...own,
      typography: {
        ...own.typography,
        fonts: [
          {
            name: "font-brand",
            source: "fonts/Brand.woff2",
            value: "Brand, sans-serif",
          },
        ],
      },
    };
    const missing: DesignSystemState = {
      designSystem,
      document: null,
      faces: [
        {
          face: "Brand",
          font: "font-brand",
          reason: "missing-file",
          source: "fonts/Brand.woff2",
        },
      ],
    };
    const declared = () =>
      document.head.querySelectorAll('style[data-face="Brand"]').length;
    const setLook = vi.fn();
    stops.push(
      followServer({ report: () => undefined }),
      followLook({ setLook } as unknown as Preview)
    );
    let listed: readonly string[] = [];
    const Listed = () => {
      listed = useProblems().map(({ title }) => title);
      return <DesignSystemList />;
    };
    fakeApi.respond("designSystem.get", () => missing);
    act(() => mounted.render(<Listed />));
    await act(() => until(useDesignSystem, (s) => s.loaded));
    expect(problem()).toContain("Brand comes from fonts/Brand.woff2");
    expect(listed).toEqual(["Brand can’t be loaded"]);
    expect(declared()).toBe(0);

    const { faces: _, ...had } = missing;
    act(() => fakeApi.emit("designSystem", had));
    expect(problem()).toBeUndefined();
    expect(listed).toEqual([]);
    expect(declared()).toBe(1);

    // Its file removed: the problem is back, and the face with it gone.
    act(() => fakeApi.emit("designSystem", missing));
    expect(problem()).toContain("Brand comes from fonts/Brand.woff2");
    expect(listed).toEqual(["Brand can’t be loaded"]);
    expect(declared()).toBe(0);
  });
});

describe("Design system › on the one rail (ADR 0016)", () => {
  it("shows a foundation's board in the page canvas's place, the panel kept open and the row lit", async () => {
    useEditor.setState({ leftTab: "designSystem", workspace: "design" });
    await listOf({ designSystem: own, document: null });
    const colour = [...container.querySelectorAll("button")].find(
      (b) => b.firstElementChild?.textContent === "Colour"
    );
    act(() => colour?.click());
    expect(useBoard.getState().open).toEqual({ item: "color", view: "system" });
    expect(useEditor.getState().leftTab).toBe("designSystem");
    expect(colour?.getAttribute("aria-current")).toBe("page");
  });
});

describe("Design system › the Sync asked for over the look page (ADR 0016)", () => {
  it("shows the Sync that Problems' Review asked for, not the look page", async () => {
    useLookPage.setState({ open: true });
    useDesignSystemSetup.setState({ shown: true });
    await listOf({ designSystem: own, document: null });
    // The Sync's view, reading the project as it opens; not the look page's panel.
    expect(container.textContent).toContain("Reading the project");
    expect(container.textContent).not.toContain("Pick a look");
  });

  it("goes back from that Sync to the look page, with no design system yet", async () => {
    fakeApi.respond("sync.plan", () => ({
      at: 1,
      case: "scratch",
      drift: { tokensUndescribed: [] },
      facts: { app: false, designSystem: false, stylesheets: 0 },
      steps: [],
      summary: "",
    }));
    useLookPage.setState({ open: true });
    useDesignSystemSetup.setState({ loaded: true, shown: true });
    await listOf({ designSystem: null, document: null });
    await act(() => until(useSync, (s) => s.plan !== null));
    const back = container.querySelector<HTMLButtonElement>(
      "button[aria-label='Design system']"
    );
    expect(back).not.toBeNull();
    act(() => back?.click());
    expect(useDesignSystemSetup.getState().shown).toBe(false);
  });
});
