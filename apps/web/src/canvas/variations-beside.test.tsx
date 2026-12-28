// @vitest-environment happy-dom

import {
  type AppComponentFile,
  componentDocOf,
} from "@ultrapaint/contracts/components";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode, DocumentState } from "@ultrapaint/contracts/document";
import type {
  VariationRound,
  VariationSets,
} from "@ultrapaint/contracts/variations";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import type {
  FrameRuntime,
  Preview,
  RenderRequest,
} from "@ultrapaint/preview-core/preview";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appInPlace } from "../boards/library-boards.ts";
import { pressWindowKey } from "../lib/keymap.ts";
import { isMac } from "../lib/keys.ts";
import { Inspector } from "../panels/inspector.tsx";
import { openBoard, setBoardTheme, useBoard } from "../state/board.ts";
import { useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { nodeFrameOf, viewFrameOf } from "../state/frame-ref.ts";
import { isolate, useIsolation } from "../state/isolation.ts";
import { rightHasSubject } from "../state/panels.ts";
import {
  DEFAULT_PREFERENCES,
  type Preferences,
  usePreferences,
} from "../state/preferences.ts";
import { select } from "../state/selection.ts";
import { followServer } from "../state/server-data.ts";
import { useTheme } from "../state/theme.ts";
import {
  closeVariations,
  drawnIn,
  lastRoundOf,
  loadVariations,
  openVariations,
  showPageVariation,
  showVariation,
  useVariations,
} from "../state/variations.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { keyEventOf } from "../testing/key-events.ts";
import { BoardCanvas } from "./board-canvas.tsx";
import { VariationPreviewChrome } from "./variation-preview.tsx";
import { VariationsBeside } from "./variations-beside.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

/** A preview whose frames keep what they are told to draw, by frame. */
const renders = vi.hoisted(
  () => [] as { frame: string; request: RenderRequest }[]
);
/** What each frame tells the editor, by frame: a size it drew at, as a frame reports one. */
const told = vi.hoisted(
  () =>
    new Map<
      string,
      { size?: (size: { height: number; width: number }) => void }
    >()
);
/** What a frame's hit test and measure answer, as a test sets them. */
const drawnAt = vi.hoisted(() => ({
  hits: [] as string[],
  rects: {} as Record<
    string,
    { height: number; width: number; x: number; y: number }
  >,
}));
/** How often the camera was fitted to the variations. */
const fits = vi.hoisted(() => ({ count: 0 }));
vi.mock("../state/camera.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../state/camera.ts")>()),
  zoomToBoxes: () => {
    fits.count += 1;
  },
}));
vi.mock("./preview-module.ts", () => {
  const preview = {
    fromFrame: () => false,
    mountFrame: (
      _host: unknown,
      options: {
        events: {
          size?: (size: { height: number; width: number }) => void;
        };
        frame: string;
      }
    ) =>
      ({
        editText: () => undefined,
        endTextEdit: () => undefined,
        hitTest: () => drawnAt.hits,
        measure: (ids: readonly string[]) =>
          Object.fromEntries(
            ids.flatMap((id) =>
              drawnAt.rects[id] ? [[id, drawnAt.rects[id]]] : []
            )
          ),
        pageAt: () => [],
        render: (request: RenderRequest) => {
          renders.push({ frame: options.frame, request });
          told.set(options.frame, options.events);
        },
        screenshot: () => Promise.resolve(null),
        scrollIntoView: () => undefined,
        show: () => undefined,
        skeleton: () => undefined,
        unmount: () => undefined,
        watchRects: () => undefined,
      }) satisfies FrameRuntime,
    setLook: () => undefined,
  } satisfies Preview;
  return { usePreview: () => preview };
});

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";
const PAGE = {
  height: 900,
  preset: "desktop" as const,
  width: 1440,
  x: 0,
  y: 0,
};

const heading = (text: string): DesignNode =>
  ({
    id: "title",
    level: 1,
    role: "heading",
    text,
    type: "text",
  }) as DesignNode;

const stateOf = (doc: string, root: DesignNode): DocumentState => ({
  doc,
  hash: `${doc}@0`,
  root,
});

const SETS: VariationSets = {
  title: {
    inUse: "original",
    variations: [
      { id: "original", name: "Original" },
      {
        id: "v2",
        name: "Editorial",
        tree: heading("Notes, now and then"),
        varied: "Tone of the copy",
      },
      { id: "v3", name: "Loud", tree: heading("GET THE NOTES") },
    ],
  },
};

let mounted: Root | null = null;
let stop: () => void = () => undefined;

const show = () => {
  const container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  const r = mounted;
  act(() =>
    r.render(
      <>
        <VariationsBeside />
        <VariationPreviewChrome frame={PAGE} frameId={HOME} />
      </>
    )
  );
};

/** A key pressed in the window, as the editor's keymap hears it. */
const press = (text: string) => {
  const e = new KeyboardEvent("keydown", {
    ...keyEventOf(text, isMac),
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    pressWindowKey(e);
  });
};

const click = (el: Element | null | undefined) => {
  act(() => (el as HTMLElement | null)?.click());
};

/** How the preview is outlined: dashed while it is not the one in use. */
const outline = () =>
  (document.querySelector("[data-variation-preview]") as HTMLElement).style
    .outlineStyle;

/** What the preview's controls say past the switch in place: its actions, and what it is made of. */
const controls = () => {
  const el = document
    .querySelector("[data-variation-controls]")
    ?.cloneNode(true) as HTMLElement | undefined;
  el?.querySelector("[data-variation-switch]")?.remove();
  return el?.textContent ?? "";
};

/** The switch in place: where the preview is among the variations. */
const switchSays = () =>
  document.querySelector("[data-variation-switch]")?.textContent ?? null;

const initialEditor = useEditor.getState();
const initialDesignSystem = useDesignSystem.getState();
const initialDocuments = useDocuments.getState();
const initialVariations = useVariations.getState();

beforeEach(async () => {
  fakeApi.reset();
  renders.length = 0;
  told.clear();
  fits.count = 0;
  useEditor.setState(initialEditor, true);
  useDocuments.setState(initialDocuments, true);
  useVariations.setState(initialVariations, true);
  useEditor.setState({
    canvas: "",
    frames: { [HOME]: PAGE },
    rects: { [HOME]: { title: { height: 40, width: 600, x: 32, y: 120 } } },
    workspace: "design",
  });
  useDocuments.setState({
    canvas: "",
    docs: {
      [HOME]: stateOf(HOME, {
        children: [heading("Drawing with constraints")],
        id: "page",
        type: "page",
      } as DesignNode),
    },
  });
  fakeApi.respond("variations.list", () => ({
    documents: [{ doc: HOME, sets: SETS }],
    rounds: [],
  }));
  stop = followServer({ report: () => undefined });
  await loadVariations("");
  act(() => openVariations({ frame: HOME, nodeId: "title" }));
});

afterEach(() => {
  const r = mounted;
  mounted = null;
  act(() => r?.unmount());
  document.body.innerHTML = "";
  stop();
  usePreferences.getState().setAll(DEFAULT_PREFERENCES);
  useDesignSystem.setState(initialDesignSystem, true);
});

describe("a thing's variations laid out beside its page", () => {
  it("names each over it, Original first and in use, with what it varied", () => {
    show();
    expect(
      [...document.querySelectorAll("[data-variation]")].map(
        (el) => el.textContent
      )
    ).toEqual(["OriginalIn use", "EditorialTone of the copy", "Loud"]);
  });

  it("says what each varied once, where several varied the same", () => {
    fakeApi.emit("variations", {
      doc: HOME,
      sets: {
        title: {
          inUse: "original",
          variations: [
            { id: "original", name: "Original" },
            { id: "v2", name: "Editorial", tree: heading("A"), varied: "Tone" },
            { id: "v3", name: "Loud", tree: heading("B"), varied: "Tone" },
            { id: "v4", name: "Wide", tree: heading("C"), varied: "Width" },
          ],
        },
      } as VariationSets,
    });
    show();
    expect(
      [...document.querySelectorAll("[data-variation]")].map(
        (el) => el.textContent
      )
    ).toEqual(["OriginalIn use", "EditorialTone", "Loud", "WideWidth"]);
  });

  it("lays them out past the page's right edge, two to a row, the first level with the thing", () => {
    show();
    const at = [...document.querySelectorAll("[data-variation]")].map((el) => {
      const { left, top } = (el as HTMLElement).style;
      return [Number.parseFloat(left), Number.parseFloat(top)];
    });
    expect(at).toEqual([
      [1520, 120],
      [2200, 120],
      [1520, 240],
    ]);
  });

  it("draws each as its own tree, the one in use as the page has it, at the page's breakpoint", () => {
    show();
    const drawnFor = (variation: string) =>
      renders.findLast(
        (r) => r.frame === `variation:${HOME}/title/${variation}`
      )?.request;
    const textOf = (request: RenderRequest | undefined) =>
      request?.root?.type === "text" ? request.root.text : undefined;
    expect(textOf(drawnFor("original"))).toBe("Drawing with constraints");
    expect(textOf(drawnFor("v2"))).toBe("Notes, now and then");
    // A 600 px heading of a 1440 px page is drawn as the page draws it: at `xl`.
    expect(drawnFor("v2")?.at).toBe("xl");
  });

  it("draws a node's of the canvas at the breakpoint its own width says, whatever a breakpoint makes it as wide as", async () => {
    const note = {
      at: { md: { width: 1100 } },
      children: [heading("A note")],
      height: 200,
      id: "note",
      type: "column",
      width: 900,
      x: 0,
      y: 0,
    } as unknown as DesignNode;
    const canvasDoc = canvasDocOf("");
    const frame = nodeFrameOf("note");
    useEditor.setState({
      frames: {},
      rects: { [frame]: { title: { height: 40, width: 600, x: 32, y: 20 } } },
    });
    useDocuments.setState({
      docs: {
        [canvasDoc]: stateOf(canvasDoc, {
          children: [note],
          id: "canvas-root",
          type: "group",
        } as unknown as DesignNode),
      },
    });
    fakeApi.respond("variations.list", () => ({
      documents: [{ doc: canvasDoc, sets: SETS }],
      rounds: [],
    }));
    await loadVariations("");
    act(() => openVariations({ frame, nodeId: "title" }));
    show();
    const drawn = renders.findLast((r) => r.frame.endsWith("/title/v2"));
    // At `md` as the note is, not at the `lg` its 1100 px would say.
    expect(drawn?.request.at).toBe("md");
  });

  it("shows one in the preview on a click or ← →, outlined beside the page, the controls under it Reset and Use this", () => {
    show();
    expect(controls()).toBe("Done");
    expect(outline()).toBe("none");

    const shown = () =>
      document
        .querySelector('[aria-pressed="true"]')
        ?.getAttribute("aria-label");
    click(document.querySelector('[aria-label="Show Editorial"]'));
    // Its name is over it beside the page: the controls do not say it again.
    expect(controls()).toBe("ResetUse this");
    expect(shown()).toBe("Show Editorial");
    expect(outline()).toBe("dashed");

    press("arrowright");
    expect(shown()).toBe("Show Loud");
    press("arrowleft");
    press("arrowleft");
    expect(controls()).toBe("Done");
  });

  it("puts the preview back to the one in use on Reset", () => {
    show();
    click(document.querySelector('[aria-label="Show Loud"]'));
    click(
      [...document.querySelectorAll("button")].find(
        (b) => b.textContent === "Reset"
      )
    );
    expect(controls()).toBe("Done");
  });

  it("closes on Escape with nothing written", () => {
    show();
    click(document.querySelector('[aria-label="Show Loud"]'));
    press("escape");
    expect(document.querySelector("[data-variation]")).toBeNull();
    expect(fakeApi.calls.filter((c) => c.method === "variations.use")).toEqual(
      []
    );
  });

  it("close when something is selected on the canvas, the one in use kept", () => {
    show();
    click(document.querySelector('[aria-label="Show Loud"]'));
    act(() => select({ frame: HOME, nodeId: "page" }));
    expect(document.querySelector("[data-variation]")).toBeNull();
    expect(useVariations.getState().open).toBeNull();
    // Enter is the selection's again: into the page, to its heading.
    press("enter");
    expect(useEditor.getState().selection?.nodeId).toBe("title");
  });

  it("fits the camera again once each thing opened has its variations measured", () => {
    show();
    const measure = (node: string, height: number) =>
      act(() => {
        for (const id of ["original", "v2", "v3"]) {
          told
            .get(`variation:${HOME}/${node}/${id}`)
            ?.size?.({ height, width: 600 });
        }
      });
    measure("title", 50);
    expect(fits.count).toBe(2);

    // Another thing, whose variations have the same ids, is measured on its own.
    fakeApi.emit("variations", {
      doc: HOME,
      sets: { ...SETS, lede: SETS.title } as VariationSets,
    });
    act(() => closeVariations());
    act(() => openVariations({ frame: HOME, nodeId: "lede" }));
    expect(fits.count).toBe(3);
    measure("lede", 200);
    expect(fits.count).toBe(4);
  });
});

describe("never over anything else on the canvas (ADR 0021)", () => {
  /** Each variation's box on the canvas, as it is drawn. */
  const laidOut = () =>
    [...document.querySelectorAll("[data-variation]")].map((el) => {
      const { height, left, top, width } = (el as HTMLElement).style;
      return {
        height: Number.parseFloat(height),
        width: Number.parseFloat(width),
        x: Number.parseFloat(left),
        y: Number.parseFloat(top),
      };
    });
  const overlaps = (
    a: { height: number; width: number; x: number; y: number },
    b: { height: number; width: number; x: number; y: number }
  ) =>
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height;
  // The person's canvas of 25 Nov: a page beside the page, and one under it.
  const MENU = "menu.page.json";
  const SIGN_IN = "sign-in.page.json";
  const NEIGHBOURS = {
    [MENU]: { ...PAGE, x: 1520 },
    [SIGN_IN]: { ...PAGE, y: 980 },
  };

  beforeEach(() => {
    useEditor.setState((s) => ({ frames: { ...s.frames, ...NEIGHBOURS } }));
  });

  it("draws what is in their way aside, past them, and leaves the rest where it is", () => {
    show();
    const { room } = useVariations.getState();
    expect(Object.keys(room)).toEqual([MENU]);
    const menu = { ...NEIGHBOURS[MENU], x: 1520 + (room[MENU] ?? 0) };
    for (const box of laidOut()) {
      expect(overlaps(box, menu)).toBe(false);
      expect(overlaps(box, NEIGHBOURS[SIGN_IN])).toBe(false);
    }
  });

  it("puts every frame back once they close, nothing written", () => {
    show();
    press("escape");
    expect(useVariations.getState().room).toEqual({});
    expect(useEditor.getState().frames[MENU]).toEqual(NEIGHBOURS[MENU]);
    expect(fakeApi.calls.filter((c) => c.method.startsWith("canvas."))).toEqual(
      []
    );
  });

  it("says what each varied on a line of its own under its name, whole in its tooltip", () => {
    show();
    const header = document.querySelector(
      '[data-variation="v2"] [data-variation-header]'
    );
    expect(
      [...(header?.children ?? [])].map((line) => line.textContent)
    ).toEqual(["Editorial", "Tone of the copy"]);
    expect(header?.querySelector('[title="Tone of the copy"]')).not.toBeNull();
  });
});

describe("the switch in place under the preview (ADR 0021)", () => {
  const button = (label: string) =>
    document.querySelector(`[aria-label="${label}"]`);

  it("says where the preview is, and steps it through the variations in place, round from the last", () => {
    show();
    expect(switchSays()).toBe("1 of 3");
    click(button("Next variation"));
    expect(switchSays()).toBe("2 of 3");
    expect(useVariations.getState().open?.preview).toBe("v2");
    expect(controls()).toBe("ResetUse this");
    expect(outline()).toBe("dashed");

    click(button("Previous variation"));
    click(button("Previous variation"));
    expect(switchSays()).toBe("3 of 3");
    expect(useVariations.getState().open?.preview).toBe("v3");
    expect(fakeApi.calls.filter((c) => c.method === "variations.use")).toEqual(
      []
    );
  });

  it("is not there with one variation alone", () => {
    fakeApi.emit("variations", {
      doc: HOME,
      sets: {
        title: {
          inUse: "original",
          variations: [{ id: "original", name: "Original" }],
        },
      } as VariationSets,
    });
    show();
    expect(switchSays()).toBeNull();
    expect(controls()).toBe("Done");
  });
});

describe("the rest of the canvas while they are open (ADR 0021)", () => {
  const scrim = () =>
    document.querySelector("[data-variations-scrim]") as HTMLElement | null;
  /** A press and its release on the scrim, then the click a browser sends wherever it lands. */
  const pressOn = (el: Element | null) => {
    const options = { bubbles: true, button: 0 };
    act(() => {
      el?.dispatchEvent(new PointerEvent("pointerdown", options));
    });
    const scrimWas = el?.isConnected === true;
    act(() => {
      el?.dispatchEvent(new PointerEvent("pointerup", options));
      el?.dispatchEvent(new MouseEvent("click", options));
    });
    return scrimWas;
  };

  it("fades back under the variations, which lie over it", () => {
    show();
    const lift = (el: Element | null | undefined) =>
      Number((el as HTMLElement | null)?.style.zIndex);
    const variations =
      document.querySelector("[data-variation]")?.parentElement;
    expect(lift(variations)).toBeGreaterThan(lift(scrim()));
  });

  it("closes them on a click, keeping the one in use and selecting nothing under it", () => {
    show();
    click(document.querySelector('[aria-label="Show Loud"]'));
    // Still there at the release, so the click is its own and not what lies under it.
    expect(pressOn(scrim())).toBe(true);
    expect(useVariations.getState().open).toBeNull();
    expect(scrim()).toBeNull();
    expect(useEditor.getState().selection).toBeNull();
    expect(fakeApi.calls.filter((c) => c.method === "variations.use")).toEqual(
      []
    );
  });

  it("pans while Space is held, the variations kept open", () => {
    show();
    act(() => useEditor.setState({ spacePan: true }));
    pressOn(scrim());
    expect(useVariations.getState().open).not.toBeNull();
    expect(scrim()).not.toBeNull();
  });
});

describe("what a part's variations lie on (ADR 0011)", () => {
  /** The design's background: `#ffffff`, and `#101820` in `dark`. */
  const drawnWith = (themes: readonly string[]) =>
    useDesignSystem.setState({
      designSystem: {
        ...emptyDesignSystem(),
        colors: [
          {
            name: "Colours",
            tokens: [
              {
                name: "color-background",
                value: themes[0] === "dark" ? "#101820" : "#ffffff",
                values: { dark: "#101820", light: "#ffffff" },
              },
            ],
          },
        ],
        themes: [...themes],
      },
    });

  /** The paper under a variation, and whether it is drawn as on it: a text of no colour is its theme's. */
  const groundOf = (variation: string) => {
    const box = document.querySelector<HTMLElement>(
      `[data-variation="${variation}"]`
    );
    // As wide as it draws: past its box where a variation is wider than the thing.
    const drawn = box?.querySelector<HTMLElement>(":scope > :nth-child(2)");
    return {
      drawnOn: drawn?.style.background,
      onPaper: renders.findLast((r) => r.frame.endsWith(`/${variation}`))
        ?.request.onPaper,
      paper: box?.style.background,
    };
  };
  /** What a variation is drawn in: the theme, the colour and the fill it is given. */
  const defaultsOf = (variation: string) =>
    renders.findLast((r) => r.frame.endsWith(`/${variation}`))?.request
      .defaults;
  const ON_DARK = { drawnOn: "#101820", onPaper: true, paper: "#101820" };
  /** On the canvas's own ground, its text that names no colour in the theme's. */
  const ON_NO_PAPER = { drawnOn: "", onPaper: true, paper: "" };
  const ON_WHITE = { drawnOn: "#ffffff", onPaper: true, paper: "#ffffff" };
  const AS_THE_CANVAS_IS = { drawnOn: "", onPaper: undefined, paper: "" };
  const all = () => ["original", "v2", "v3"].map(groundOf);
  /** The editor's own appearance, which a design's theme does not follow. */
  const editorIn = (appearance: "dark" | "light") =>
    act(() => useTheme.getState().set(appearance));
  afterEach(() => act(() => useTheme.getState().set("system")));

  it("is the dark paper of its page's theme, the one in use and the others", () => {
    drawnWith(["light", "dark"]);
    useEditor.setState({ frames: { [HOME]: { ...PAGE, theme: "dark" } } });
    show();
    expect(all()).toEqual([ON_DARK, ON_DARK, ON_DARK]);
  });

  it("is so on a page that names no theme, where the design system starts with a dark one", () => {
    drawnWith(["dark", "light"]);
    show();
    expect(groundOf("v2")).toEqual(ON_DARK);
  });

  it("is so where the canvas is in the dark theme, with a fill of its own too", () => {
    drawnWith(["light", "dark"]);
    useEditor.setState((s) => ({
      layout: { ...s.layout, defaults: { fill: "#222222", theme: "dark" } },
    }));
    show();
    expect(groundOf("v2")).toEqual(ON_DARK);
  });

  it("is that of the view they are laid out beside, whose page is light", () => {
    drawnWith(["light", "dark"]);
    const view = viewFrameOf(HOME, "dark");
    const dark = { height: 900, id: "dark", theme: "dark", width: 1440 };
    useEditor.setState({
      frames: {
        [HOME]: { ...PAGE, views: [{ ...dark, x: 1520, y: 0 }] },
        [view]: { ...PAGE, x: 1520 },
      },
      rects: { [view]: { title: { height: 40, width: 600, x: 32, y: 120 } } },
    });
    act(() => closeVariations());
    act(() => openVariations({ frame: view, nodeId: "title" }));
    show();
    expect(groundOf("v2")).toEqual(ON_DARK);
  });

  it.each([
    { editor: "light", on: ON_DARK, theme: "dark" },
    { editor: "dark", on: ON_WHITE, theme: "light" },
  ] as const)(
    "leaves the fill a variation has of its own over it, written nowhere in its tree: a $theme theme, a $editor editor",
    ({ editor, on, theme }) => {
      drawnWith([theme]);
      editorIn(editor);
      const filled = { ...heading("On green"), fill: "#114422" } as DesignNode;
      act(() =>
        fakeApi.emit("variations", {
          doc: HOME,
          sets: {
            title: {
              inUse: "original",
              variations: [
                { id: "original", name: "Original" },
                { id: "v2", name: "Green", tree: filled },
              ],
            },
          } as VariationSets,
        })
      );
      show();
      const fillOf = (variation: string) =>
        (
          renders.findLast((r) => r.frame.endsWith(`/${variation}`))?.request
            .root as { fill?: string } | undefined
        )?.fill;
      expect([fillOf("original"), fillOf("v2")]).toEqual([
        undefined,
        "#114422",
      ]);
      expect(groundOf("v2")).toEqual(on);
    }
  );

  it("is the canvas's own ground beside a page in a light theme while the editor is light, drawn in that theme", () => {
    drawnWith(["dark", "light"]);
    useEditor.setState({ frames: { [HOME]: { ...PAGE, theme: "light" } } });
    show();
    expect(groundOf("v2")).toEqual(ON_NO_PAPER);
    expect(defaultsOf("v2")?.theme).toBe("light");
  });

  it("is white paper beside a page in a light theme while the editor is dark, and goes with it", () => {
    drawnWith(["dark", "light"]);
    useEditor.setState({ frames: { [HOME]: { ...PAGE, theme: "light" } } });
    editorIn("dark");
    show();
    expect(all()).toEqual([ON_WHITE, ON_WHITE, ON_WHITE]);
    editorIn("light");
    expect(all()).toEqual([ON_NO_PAPER, ON_NO_PAPER, ON_NO_PAPER]);
    editorIn("dark");
    expect(groundOf("v2")).toEqual(ON_WHITE);
  });

  it("is a dark theme's own paper in a dark editor too", () => {
    drawnWith(["dark", "light"]);
    editorIn("dark");
    show();
    expect(groundOf("v2")).toEqual(ON_DARK);
  });

  describe("beside a component's board (ADR 0021)", () => {
    const CARD = componentDocOf("Card");
    const card = heading("A card");
    const file: AppComponentFile = {
      name: "Card",
      origin: "app",
      properties: [],
      slots: [],
      tree: card,
      version: 1,
    };
    const place = { item: "Card", view: "library" } as const;

    /** Card's board, one of its variations open on it as its inspector opens them. */
    const showOnBoard = async () => {
      useComponents.setState({ components: [file] });
      act(() => fakeApi.emit("document", stateOf(CARD, card)));
      fakeApi.respond("variations.list", () => ({
        documents: [{ doc: CARD, sets: SETS }],
        rounds: [],
      }));
      act(() => {
        closeVariations();
        openBoard(place);
      });
      await loadVariations("");
      const container = document.createElement("div");
      document.body.append(container);
      mounted = createRoot(container);
      const r = mounted;
      act(() => r.render(<BoardCanvas open={place} />));
      const frame = document.querySelector<HTMLElement>("[data-board-frame]")
        ?.dataset.boardFrame as string;
      act(() => {
        isolate(frame, appInPlace(file, null).instance);
        openVariations({ frame, nodeId: card.id }, "v2");
      });
    };

    const initialBoard = useBoard.getState();
    const initialComponents = useComponents.getState();
    afterEach(() => {
      useBoard.setState(initialBoard, true);
      useComponents.setState(initialComponents, true);
      useIsolation.setState({ isolated: null });
    });

    it("is the dark paper of the board's theme, the design system's first", async () => {
      drawnWith(["dark", "light"]);
      await showOnBoard();
      expect(all()).toEqual([ON_DARK, ON_DARK, ON_DARK]);
    });

    it("follows the board's theme as it is switched", async () => {
      drawnWith(["dark", "light"]);
      await showOnBoard();
      act(() => setBoardTheme("light"));
      expect(groundOf("v2")).toEqual(ON_NO_PAPER);
      expect(defaultsOf("v2")).toEqual({ theme: "light" });
      act(() => setBoardTheme("dark"));
      expect(groundOf("v2")).toEqual(ON_DARK);
      expect(defaultsOf("v2")).toEqual({ theme: "dark" });
    });

    it("is white paper in a light theme while the editor is dark, and goes with it", async () => {
      drawnWith(["light", "dark"]);
      editorIn("dark");
      await showOnBoard();
      expect(all()).toEqual([ON_WHITE, ON_WHITE, ON_WHITE]);
      editorIn("light");
      expect(groundOf("v2")).toEqual(ON_NO_PAPER);
    });

    it("takes nothing of what the canvas draws its pages in, like the board", async () => {
      drawnWith(["light", "dark"]);
      useEditor.setState((s) => ({
        layout: {
          ...s.layout,
          defaults: { color: "#ff0000", fill: "#222222", theme: "dark" },
        },
      }));
      await showOnBoard();
      expect(groundOf("v2")).toEqual(ON_NO_PAPER);
      expect(defaultsOf("v2")).toEqual({});
    });
  });

  it("is the canvas's own ground for an element placed on the canvas by itself, in a dark editor too", async () => {
    drawnWith(["dark"]);
    const canvasDoc = canvasDocOf("");
    const frame = nodeFrameOf("note");
    useEditor.setState({
      frames: {},
      rects: { [frame]: { title: { height: 40, width: 600, x: 32, y: 20 } } },
    });
    useDocuments.setState({
      docs: {
        [canvasDoc]: stateOf(canvasDoc, {
          children: [
            {
              children: [heading("A note")],
              height: 200,
              id: "note",
              type: "column",
              width: 900,
              x: 0,
              y: 0,
            },
          ],
          id: "canvas-root",
          type: "group",
        } as unknown as DesignNode),
      },
    });
    fakeApi.respond("variations.list", () => ({
      documents: [{ doc: canvasDoc, sets: SETS }],
      rounds: [],
    }));
    await loadVariations("");
    act(() => openVariations({ frame, nodeId: "title" }));
    show();
    expect(groundOf("v2")).toEqual(AS_THE_CANVAS_IS);
    editorIn("dark");
    expect(groundOf("v2")).toEqual(AS_THE_CANVAS_IS);
  });
});

describe("a whole page's variations (ADR 0021)", () => {
  beforeEach(async () => {
    fakeApi.respond("variations.list", () => ({
      documents: [
        {
          doc: HOME,
          sets: {
            page: {
              inUse: "original",
              variations: [
                { id: "original", name: "Original" },
                {
                  id: "bold",
                  name: "Bold",
                  tree: { children: [], id: "page", type: "page" },
                },
                {
                  id: "calm",
                  name: "Calm",
                  tree: { children: [], id: "page", type: "page" },
                },
              ],
            },
          } as VariationSets,
        },
      ],
      rounds: [],
    }));
    act(() => closeVariations());
    await loadVariations("");
    act(() => openVariations({ frame: HOME, nodeId: "page" }));
  });

  it("leaves the paper of a page in a dark theme to the page drawn, which may have a fill", () => {
    useDesignSystem.setState({
      designSystem: { ...emptyDesignSystem(), themes: ["dark"] },
    });
    show();
    const bold = document.querySelector<HTMLElement>('[data-variation="bold"]');
    expect(bold?.style.background).toBe("");
    expect(
      renders.findLast((r) => r.frame.endsWith("/bold"))?.request.onPaper
    ).toBeUndefined();
  });

  it("draws each filling its box, as its page fills its frame", () => {
    show();
    const surface = document.querySelector(
      // The page is drawn in the variation's second child, under its name.
      '[data-variation="bold"] > :nth-child(2)'
    ) as HTMLElement | null;
    expect([surface?.style.width, surface?.style.height]).toEqual([
      "1440px",
      "900px",
    ]);
  });

  it("leaves room under a row for the names over the next, at the zoom that fits them", () => {
    show();
    const at = [...document.querySelectorAll("[data-variation]")].map((el) => {
      const { left, top } = (el as HTMLElement).style;
      return [Number.parseFloat(left), Number.parseFloat(top)];
    });
    // An eighth of the page's 1440 px under the first row's 900 px.
    expect(at).toEqual([
      [1520, 0],
      [3040, 0],
      [1520, 1080],
    ]);
  });
});

describe("an agent's takes on the thing (ADR 0021)", () => {
  const round = (
    takes: { state: "working" | "handedIn" | "failed"; variation?: string }[],
    id = "take_1",
    thread = "thread_1"
  ): VariationRound => ({
    doc: HOME,
    id,
    node: "title",
    takes,
    thread,
    vary: "the tone",
  });

  const drawn = (kind: string) =>
    document.querySelectorAll(`[data-take="${kind}"]`).length;

  it("keeps where the thing's last round started, and its chat, once the server forgets it, for Make more", () => {
    show();
    act(() =>
      fakeApi.emit("variationRounds", [
        {
          ...round([{ state: "working" }], "take_2", "thread_2"),
          distance: "fresh",
          keep: "brand",
        },
      ])
    );
    act(() => fakeApi.emit("variationRounds", []));
    expect(lastRoundOf({ doc: HOME, node: "title" })).toEqual({
      distance: "fresh",
      keep: "brand",
      thread: "thread_2",
    });
  });

  it("takes where the thing's last round started from its newest take, no round seen since the editor opened", () => {
    act(() =>
      fakeApi.emit("variations", {
        doc: HOME,
        sets: {
          title: {
            inUse: "original",
            variations: [
              { id: "original", name: "Original" },
              {
                distance: "fresh",
                id: "v2",
                keep: "brand",
                name: "Quiet",
                tree: heading("Notes"),
              },
            ],
          },
        },
      })
    );
    expect(lastRoundOf({ doc: HOME, node: "title" })).toEqual({
      distance: "fresh",
      keep: "brand",
    });
  });

  it("starts Make more from this design on a thing whose newest take says no distance", () => {
    act(() => fakeApi.emit("variations", { doc: HOME, sets: SETS }));
    expect(lastRoundOf({ doc: HOME, node: "title" })).toEqual({});
  });

  it("lays out those still coming after the others, and says how many more are coming", () => {
    show();
    act(() =>
      fakeApi.emit("variationRounds", [
        round([{ state: "handedIn", variation: "v3" }, { state: "working" }]),
      ])
    );
    expect(drawn("coming")).toBe(1);
    expect(controls()).toBe("1 more comingDone");
    act(() =>
      fakeApi.emit("variationRounds", [
        round([
          { state: "handedIn", variation: "v3" },
          { state: "handedIn", variation: "v4" },
        ]),
      ])
    );
    expect(drawn("coming")).toBe(0);
    expect(controls()).toBe("Done");
  });

  const coming = () =>
    document.querySelector<HTMLElement>('[data-take="coming"]');
  const comingDots = () =>
    coming()?.querySelector<HTMLElement>("[data-work-dots]")?.dataset.workDots;
  const drawComing = (preferences: Partial<Preferences>) => {
    act(() =>
      usePreferences
        .getState()
        .setAll({ ...DEFAULT_PREFERENCES, ...preferences })
    );
    show();
    act(() => fakeApi.emit("variationRounds", [round([{ state: "working" }])]));
  };

  it.each([
    ["Calm", { agentsAtWork: "calm" }],
    ["Reduced motion", { motion: "reduced" }],
  ] as const)(
    "draws one still coming as a dashed outline with still dots under %s",
    (_, preferences) => {
      drawComing(preferences);
      expect(coming()?.style.outlineStyle).toBe("dashed");
      expect(coming()?.style.outlineColor).toBe("var(--agent)");
      expect(comingDots()).toBe("still");
    }
  );

  it("passes a wave through the dots of one still coming under Animated with Full motion", () => {
    drawComing({ agentsAtWork: "animated", motion: "full" });
    expect(comingDots()).toBe("work");
  });

  it("draws those that failed as red boxes, whose Try again asks the round's chat for as many again", async () => {
    fakeApi.respond("threads.prompt", () => undefined as never);
    show();
    act(() =>
      fakeApi.emit("variationRounds", [
        round([{ state: "failed" }, { state: "failed" }], "take_2", "thread_9"),
      ])
    );
    expect(drawn("failed")).toBe(2);
    // A second press before the round that replaces it begins asks nothing more.
    click(
      document.querySelector('[data-take="failed"] [aria-label="Try again"]')
    );
    click(
      document.querySelector('[data-take="failed"] [aria-label="Try again"]')
    );
    await act(() => fakeApi.requested("threads.prompt"));
    expect(
      fakeApi.calls.filter((c) => c.method === "threads.prompt")
    ).toHaveLength(1);
    expect(
      fakeApi.calls.find((c) => c.method === "threads.prompt")?.input
    ).toEqual({
      attachments: [],
      text: `/variations ${HOME}#title 2 the tone`,
      threadId: "thread_9",
    });
  });

  it("lays the thing's variations out once a round's first take comes in, or fails", () => {
    act(() => closeVariations());
    act(() =>
      fakeApi.emit("variationRounds", [
        round([{ state: "working" }, { state: "working" }]),
      ])
    );
    expect(useVariations.getState().open).toBeNull();
    act(() =>
      fakeApi.emit("variationRounds", [
        round([{ state: "handedIn", variation: "v3" }, { state: "working" }]),
      ])
    );
    expect(useVariations.getState().open).toMatchObject({
      frame: HOME,
      node: "title",
    });
  });
});

describe("one part of a variation (ADR 0021)", () => {
  const hero = (children: DesignNode[]) =>
    ({ children, id: "hero", type: "column" }) as DesignNode;
  const text = (id: string, words: string) =>
    ({ id, text: words, type: "text" }) as DesignNode;
  const aside = {
    children: [text("note", "PS")],
    id: "aside",
    name: "Aside",
    type: "column",
  } as DesignNode;

  /** The page's hero opened, with Editorial's: a kicker, its own title, and an aside. */
  const openHero = () => {
    act(() => closeVariations());
    act(() =>
      useDocuments.setState({
        docs: {
          [HOME]: stateOf(HOME, {
            children: [hero([text("title", "Notes"), text("lede", "Write")])],
            id: "page",
            type: "page",
          } as DesignNode),
        },
      })
    );
    useEditor.setState({
      rects: { [HOME]: { hero: { height: 200, width: 600, x: 32, y: 120 } } },
    });
    act(() =>
      fakeApi.emit("variations", {
        doc: HOME,
        sets: {
          hero: {
            inUse: "original",
            variations: [
              { id: "original", name: "Original" },
              {
                id: "v2",
                name: "Editorial",
                tree: hero([
                  text("kicker", "Field notes"),
                  text("title", "Notes, now and then"),
                  aside,
                ]),
              },
            ],
          },
        },
      })
    );
    act(() => openVariations({ frame: HOME, nodeId: "hero" }));
    show();
  };

  const doubleClickIn = (variation: string, hits: string[]) => {
    drawnAt.hits = hits;
    // As a browser fires it: two clicks, then the double-click.
    const target = document.querySelector(`[aria-label="Show ${variation}"]`);
    act(() => {
      for (const detail of [1, 2]) {
        target?.dispatchEvent(
          new MouseEvent("click", { bubbles: true, detail })
        );
      }
      target?.dispatchEvent(
        new MouseEvent("dblclick", { bubbles: true, detail: 2 })
      );
    });
  };

  /** The preview's tree, as the page draws it: its ids, nested. */
  const previewShape = () => {
    const tree = drawnIn(useVariations.getState(), HOME);
    const shape = (n: DesignNode): unknown =>
      "children" in n && n.children
        ? [n.id, (n.children as DesignNode[]).map(shape)]
        : n.id;
    return tree ? shape(tree) : null;
  };

  const arrow = () =>
    document.querySelector("[data-part] button") as HTMLButtonElement | null;

  /** The right panel a test draws, taken down after it whatever the test found. */
  let panel: Root | null = null;
  afterEach(() => {
    const r = panel;
    panel = null;
    act(() => r?.unmount());
  });

  beforeEach(() => {
    drawnAt.hits = [];
    drawnAt.rects = {
      aside: { height: 40, width: 600, x: 0, y: 120 },
      hero: { height: 200, width: 600, x: 0, y: 0 },
      kicker: { height: 20, width: 600, x: 0, y: 0 },
      note: { height: 20, width: 600, x: 0, y: 130 },
      title: { height: 40, width: 600, x: 0, y: 30 },
    };
  });

  it("selects the outermost part under the pointer with a double-click inside a variation", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "aside", "note"]);
    expect(useVariations.getState().open?.part).toEqual({
      node: "aside",
      variation: "v2",
    });
  });

  it("selects a part one deeper with each double-click on the part selected", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "aside", "note"]);
    doubleClickIn("Editorial", ["hero", "aside", "note"]);
    expect(useVariations.getState().open?.part?.node).toBe("note");
  });

  it("selects the outermost part elsewhere in the variation with a double-click there", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "aside", "note"]);
    doubleClickIn("Editorial", ["hero", "title"]);
    expect(useVariations.getState().open?.part?.node).toBe("title");
  });

  it("keeps the preview as it was through the double-click's clicks", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "kicker"]);
    expect(useVariations.getState().open?.preview).toBe("original");
  });

  it("shows the part's fields in the right panel, read-only", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "kicker"]);
    expect(rightHasSubject()).toBe(true);
    const container = document.createElement("div");
    document.body.append(container);
    panel = createRoot(container);
    const r = panel;
    act(() => r.render(<Inspector />));
    const inspector = container.querySelector("[data-part-inspector]");
    expect(inspector?.textContent).toContain("In Editorial, read-only");
    // Read as any field is, and held back from presses.
    const fields = inspector?.querySelector("fieldset[data-read-only]");
    expect(fields?.hasAttribute("disabled")).toBe(true);
    expect(fields?.querySelector("[inert]")).toBeNull();
    const pressed = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
    });
    // On the fields' own element: a disabled control sends no press of its own.
    fields?.firstElementChild?.dispatchEvent(pressed);
    expect(pressed.defaultPrevented).toBe(true);
  });

  it("opens a text part's Formatting to read its role, its fields read-only", async () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "kicker"]);
    const container = document.createElement("div");
    document.body.append(container);
    panel = createRoot(container);
    const r = panel;
    act(() => r.render(<Inspector />));
    const formatting = container.querySelector<HTMLElement>(
      '[data-part-inspector] [aria-label="Formatting"]'
    );
    expect(formatting?.getAttribute("role")).toBe("button");
    act(() => formatting?.click());
    await act(async () => {
      await Promise.resolve();
    });
    const popover = document.querySelector('[data-slot="popover-content"]');
    expect(popover?.textContent).toContain("Role");
    // Disabled by the fieldset around it, as every field of the part is (happy-dom reads no
    // fieldset's disabled into `:disabled`).
    expect(
      popover
        ?.querySelector('[data-slot="select-trigger"]')
        ?.closest("fieldset[disabled]")
    ).toBeInstanceOf(HTMLFieldSetElement);
  });

  it("adds a part the preview lacks in its place in its parent, writing nothing", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "kicker"]);
    expect(arrow()?.getAttribute("aria-label")).toBe("Add to preview");
    click(arrow());
    expect(previewShape()).toEqual(["hero", ["kicker", "title", "lede"]]);
    expect(
      fakeApi.calls.filter(
        (c) =>
          c.method.startsWith("variations.") && c.method !== "variations.list"
      )
    ).toEqual([]);
  });

  it("says under the preview what it is made of", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "kicker"]);
    click(arrow());
    expect(controls()).toBe("Original with Editorial's paragraphResetUse this");
  });

  it("names the mix by the parts it holds, though the page changes since", () => {
    openHero();
    // Editorial in the preview, the Original's lede added to it.
    act(() => showVariation("v2"));
    drawnAt.rects.lede = { height: 20, width: 600, x: 0, y: 60 };
    doubleClickIn("Original", ["hero", "lede"]);
    click(arrow());
    expect(controls()).toBe("Editorial with Original's paragraphResetUse this");
    // The page loses its lede meanwhile: the mix is as it was put together.
    act(() =>
      useDocuments.setState({
        docs: {
          [HOME]: stateOf(HOME, {
            children: [hero([text("title", "Notes")])],
            id: "page",
            type: "page",
          } as DesignNode),
        },
      })
    );
    expect(controls()).toBe("Editorial with Original's paragraphResetUse this");
  });

  it("takes the parts back out on Reset", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "kicker"]);
    click(arrow());
    click(
      [...document.querySelectorAll("[data-variation-controls] button")].find(
        (b) => b.textContent === "Reset"
      )
    );
    expect(previewShape()).toBeNull();
  });

  it("names a part put in twice once", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "kicker"]);
    click(arrow());
    click(arrow());
    expect(controls()).toBe("Original with Editorial's paragraphResetUse this");
  });

  it("offers no arrow on a part of the variation the preview shows whole", () => {
    openHero();
    act(() => showVariation("v2"));
    doubleClickIn("Editorial", ["hero", "kicker"]);
    expect(arrow()?.parentElement?.closest("[hidden]")).not.toBeNull();
  });

  it("names only the part drawn once a later part holds an earlier one", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "kicker"]);
    click(arrow());
    // The whole of Editorial's hero, which holds its kicker.
    doubleClickIn("Editorial", ["hero"]);
    click(arrow());
    expect(useVariations.getState().open?.parts).toEqual([
      { node: "hero", variation: "v2" },
    ]);
    expect(controls()).toBe("Original with Editorial's columnResetUse this");
  });

  it("uses a part the preview has in place of its own", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "title"]);
    expect(arrow()?.getAttribute("aria-label")).toBe("Use in preview");
    click(arrow());
    const tree = drawnIn(useVariations.getState(), HOME);
    expect(
      tree && "children" in tree ? tree.children?.[0] : null
    ).toMatchObject({
      text: "Notes, now and then",
    });
  });

  it("cannot add a part whose parent the preview lacks too, and says why", () => {
    openHero();
    doubleClickIn("Editorial", ["hero", "aside", "note"]);
    doubleClickIn("Editorial", ["hero", "aside", "note"]);
    expect(arrow()?.disabled).toBe(true);
    // Said where it can be read, not only in a tooltip a disabled button never opens.
    expect(document.querySelector("[data-part]")?.textContent).toBe(
      "The preview has no Aside to put it in"
    );
  });

  it("puts the mix in use as a variation of its own on Use this", async () => {
    fakeApi.respond("variations.useTree", ({ doc }) => ({ doc, sets: {} }));
    openHero();
    doubleClickIn("Editorial", ["hero", "kicker"]);
    click(arrow());
    press("enter");
    // A second Use this while the first is saved saves nothing more, the part let go meanwhile.
    press("escape");
    press("enter");
    await act(() => fakeApi.requested("variations.useTree"));
    expect(
      fakeApi.calls.filter((c) => c.method === "variations.useTree")
    ).toHaveLength(1);
    expect(
      fakeApi.calls.find((c) => c.method === "variations.useTree")?.input
    ).toMatchObject({
      doc: HOME,
      name: "Original with Editorial's paragraph",
      node: "hero",
    });
    // Saved, the variations close, the part let go before it made no difference.
    await act(async () => {
      await Promise.resolve();
    });
    expect(useVariations.getState().open).toBeNull();
  });
});

describe("a link to a page variant from before ADR 0021", () => {
  const bold: VariationSets = {
    page: {
      inUse: "original",
      variations: [
        { id: "original", name: "Original" },
        {
          id: "bold",
          name: "Bold",
          tree: {
            children: [heading("LOUD")],
            id: "page",
            type: "page",
          } as DesignNode,
        },
      ],
    },
  };

  beforeEach(() => {
    act(() => closeVariations());
    useEditor.setState({ activePage: HOME });
  });

  it("lays its page's variations out, that one in the preview", () => {
    act(() => fakeApi.emit("variations", { doc: HOME, sets: bold }));
    act(() => showPageVariation(HOME, "bold"));
    expect(useVariations.getState().open).toMatchObject({
      doc: HOME,
      node: "page",
      preview: "bold",
    });
  });

  it("waits for the page's variations to be read, as its canvas opens", async () => {
    fakeApi.respond("variations.list", () => ({
      documents: [{ doc: HOME, sets: bold }],
      rounds: [],
    }));
    const reading = loadVariations("");
    act(() => showPageVariation(HOME, "bold"));
    expect(useVariations.getState().open).toBeNull();
    await act(() => reading);
    expect(useVariations.getState().open?.preview).toBe("bold");
  });

  it("is let go once the person is on another page", async () => {
    fakeApi.respond("variations.list", () => ({
      documents: [{ doc: HOME, sets: bold }],
      rounds: [],
    }));
    const reading = loadVariations("");
    act(() => showPageVariation(HOME, "bold"));
    useEditor.setState({ activePage: "other.page.json" });
    await act(() => reading);
    expect(useVariations.getState().open).toBeNull();
  });

  it("is let go though the person came back to its page before it was read", async () => {
    fakeApi.respond("variations.list", () => ({
      documents: [{ doc: HOME, sets: bold }],
      rounds: [],
    }));
    const reading = loadVariations("");
    act(() => showPageVariation(HOME, "bold"));
    useEditor.setState({ activePage: "other.page.json" });
    useEditor.setState({ activePage: HOME });
    await act(() => reading);
    expect(useVariations.getState().open).toBeNull();
  });
});
