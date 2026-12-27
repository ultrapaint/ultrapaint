// @vitest-environment happy-dom

import {
  APP_FROM,
  type AppComponentFile,
  type ComponentFile,
  SYSTEM_FROM,
} from "@ultrapaint/contracts/components";
import {
  type DesignSystem,
  emptyDesignSystem,
} from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { emptySystemComponent } from "@ultrapaint/contracts/testing/components";
import { chainAt, pageChainAt } from "@ultrapaint/preview-core/dom";
import type { Mounted } from "@ultrapaint/preview-core/preview";
import { renderSetup } from "@ultrapaint/preview-core/render-setup";
import { catalogueOf } from "@ultrapaint/system-components/catalogue";
import { FRAME_HOST_ATTRIBUTE } from "@ultrapaint/system-components/frame";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToCanvas } from "./render.ts";

// The catalogue as it is, with its makings counted.
vi.mock(import("@ultrapaint/system-components/catalogue"), async (original) => {
  const actual = await original();
  return { ...actual, catalogueOf: vi.fn(actual.catalogueOf) };
});

const instance = (
  id: string,
  component: string,
  fields: Partial<Extract<DesignNode, { type: "instance" }>> = {}
): DesignNode => ({
  component,
  from: SYSTEM_FROM,
  id,
  type: "instance",
  ...fields,
});

const text = (id: string, fields: Partial<DesignNode> = {}): DesignNode =>
  ({ id, role: "paragraph", text: id, type: "text", ...fields }) as DesignNode;

const column = (children: DesignNode[]): DesignNode => ({
  children,
  height: 600,
  id: "root",
  type: "column",
});

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

let mounted: Mounted | null = null;

afterEach(() => {
  mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
});

/**
 * Draws a node with the setup a frame of the editor's page gives its renderer, and waits until
 * it is on the screen and the instances are reported.
 */
const draw = async (
  root: DesignNode,
  extra: {
    readonly at?: string;
    readonly components?: readonly ComponentFile[];
    readonly designSystem?: DesignSystem;
    readonly frames?: readonly string[];
    /** The frame runs, as in the interact mode. */
    readonly interactive?: boolean;
    readonly isolate?: {
      readonly around?: Readonly<
        Record<string, Readonly<Record<string, string>>>
      >;
      readonly enclosing?: readonly string[];
      readonly instance: string;
    };
    readonly mode?: "fit" | "page";
  } = {}
) => {
  const canvas = document.createElement("div");
  canvas.setAttribute(FRAME_HOST_ATTRIBUTE, "test");
  document.body.append(canvas);
  const navigated: string[] = [];
  const waiting = new Map<number, () => void>();
  const rendered = new Promise<void>((resolve) => {
    const setup = renderSetup(
      { assets: "/api/asset" },
      {
        canvas: "",
        events: {
          navigateTo: (route) => navigated.push(route),
        },
      },
      {
        frame: {
          container: canvas,
          host: canvas,
          interactive: () => extra.interactive ?? false,
          onInteractive: () => () => undefined,
        },
        rendered: (id) => {
          waiting.get(id)?.();
          resolve();
        },
      }
    );
    mounted = renderToCanvas(setup, canvas);
    mounted.render({
      ...(extra.at !== undefined && { at: extra.at }),
      ...(extra.frames && { frames: extra.frames }),
      ...(extra.isolate && { isolate: extra.isolate }),
      components: extra.components ?? [],
      designSystem: extra.designSystem ?? null,
      mode: extra.mode ?? "page",
      renderId: 1,
      root,
    });
  });
  await rendered;
  await frame();
  await frame();
  const at = (id: string) =>
    canvas.querySelector(`[data-ed-node="${id}"]`) as HTMLElement | null;
  /** Draws the next document over this one, and waits for it the same way. */
  const redraw = async (next: DesignNode) => {
    // The render is a transition: wait until it is the one on the screen.
    const done = new Promise<void>((resolve) => waiting.set(2, resolve));
    mounted?.render({
      components: extra.components ?? [],
      designSystem: null,
      mode: "page",
      renderId: 2,
      root: next,
    });
    await done;
  };
  return { at, canvas, navigated, redraw };
};

describe("a system component", () => {
  it("is drawn with the node's id, marks and box on the element that is the instance", async () => {
    const { at } = await draw(
      column([
        instance("go", "Button", {
          props: { variant: "outline" },
          text: "Go",
          width: 200,
        }),
      ])
    );
    const button = at("go");
    expect(button?.tagName).toBe("BUTTON");
    expect(button?.getAttribute("data-variant")).toBe("outline");
    expect(button?.textContent).toBe("Go");
    expect(button?.style.width).toBe("200px");
  });

  it("puts each child in the slot it names, the rest in its default slot", async () => {
    const { canvas } = await draw(
      column([
        instance("card", "Card", {
          children: [
            text("body"),
            instance("ok", "Button", { slot: "card-footer", text: "OK" }),
          ],
          props: { title: "Plan" },
        }),
      ])
    );
    expect(
      canvas.querySelector('[data-slot="card-content"] [data-ed-node="body"]')
    ).not.toBeNull();
    expect(
      canvas.querySelector('[data-slot="card-footer"] [data-ed-node="ok"]')
    ).not.toBeNull();
    expect(canvas.querySelector('[data-slot="card-title"]')?.textContent).toBe(
      "Plan"
    );
  });

  it("lays a child out as the slot it fills does, in the look's direction", async () => {
    const card = instance("card", "Card", {
      children: [text("body", { height: "fill" })],
    });
    const plain = await draw(column([card]));
    // The card's body is a column: a child that fills its height grows along it.
    expect(plain.at("body")?.style.flexGrow).toBe("1");
    plain.canvas.remove();
    const look = {
      ...emptySystemComponent("Card"),
      base: { "card-content": { direction: "row" as const } },
    };
    const turned = await draw(column([card]), { components: [look] });
    // A look that lays it out as a row stretches the child across instead.
    expect(turned.at("body")?.style.flexGrow).toBe("");
    expect(turned.at("body")?.style.alignSelf).toBe("stretch");
  });

  it("places a child across its parent as the parent says", async () => {
    const { at } = await draw({
      ...column([
        text("bounded", { maxWidth: 300, width: "fill" }),
        text("hugging", { width: "hug" }),
        text("filling", { width: "fill" }),
      ]),
      crossAlign: "center",
    } as DesignNode);
    expect(at("bounded")?.style.width).toBe("100%");
    expect(at("bounded")?.style.alignSelf).toBe("");
    expect(at("hugging")?.style.alignSelf).toBe("");
    expect(at("filling")?.style.alignSelf).toBe("stretch");
  });

  it("places a child across the slot it fills as the component's look says, whatever holds the component", async () => {
    const root = {
      ...column([
        instance("card", "Card", {
          children: [text("body", { maxWidth: 200, width: "fill" })],
        }),
      ]),
      crossAlign: "center",
    } as DesignNode;
    // The card says nothing of what it holds: its child stays at its start.
    const plain = await draw(root);
    expect(plain.at("body")?.style.alignSelf).toBe("stretch");
    plain.canvas.remove();
    const look = {
      ...emptySystemComponent("Card"),
      base: { "card-content": { crossAlign: "center" as const } },
    };
    const placed = await draw(root, { components: [look] });
    expect(placed.at("body")?.style.width).toBe("100%");
  });

  const lane: AppComponentFile = {
    name: "Lane",
    origin: "app",
    properties: [],
    slots: [{ default: true, name: "lane", node: "lane" }],
    tree: {
      children: [text("own", { height: "fill", maxHeight: 200 })],
      crossAlign: "center",
      id: "lane",
      type: "row",
    },
    version: 1,
  };

  it("places what an app component's row holds by the height its instance gives it (ADR 0015)", async () => {
    const drawn = async (fields: { height?: number }) => {
      const { at, canvas } = await draw(
        column([instance("one", "Lane", { from: APP_FROM, ...fields })]),
        { components: [lane] }
      );
      const { alignSelf, height } = at("one/own")?.style ?? {};
      canvas.remove();
      return { alignSelf, height };
    };
    expect(await drawn({ height: 400 })).toEqual({
      alignSelf: "",
      height: "100%",
    });
    // Its height follows what it holds: there is no room to be the whole of.
    expect((await drawn({})).alignSelf).toBe("stretch");
  });

  it("places it by that height too where the component is the root of another", async () => {
    const around: AppComponentFile = {
      ...lane,
      name: "Around",
      tree: instance("in", "Lane", { from: APP_FROM }),
    };
    const { at } = await draw(
      column([instance("one", "Around", { from: APP_FROM, height: 400 })]),
      { components: [around, lane] }
    );
    expect(at("one/in/own")?.style.height).toBe("100%");
  });

  it("loads the picture its props name from the canvas's files", async () => {
    const src = "assets/hills.jpg";
    const { at } = await draw(
      column([
        { id: "plain", src, type: "image" } as DesignNode,
        instance("crop", "ImageCropper", { props: { src } }),
      ])
    );
    const drawnAt = (el: Element | null | undefined) =>
      (el?.matches("img") ? el : el?.querySelector("img"))?.getAttribute("src");
    expect(drawnAt(at("crop"))).toBe(drawnAt(at("plain")));
    expect(drawnAt(at("crop"))).toContain("/api/asset");
  });

  it("stands in for a name no system component has", async () => {
    const { at } = await draw(column([instance("typo", "Buton")]));
    expect(at("typo")?.textContent).toContain(
      "not one of the system components"
    );
  });

  it("follows its link", async () => {
    const { at, navigated } = await draw(
      column([instance("go", "Button", { link: "/next", text: "Go" })])
    );
    at("go")?.click();
    expect(navigated).toEqual(["/next"]);
  });
});

describe("a text's runs (ADR 0009)", () => {
  const legal = text("legal", {
    runs: [
      { text: "By signing up you accept the " },
      { link: "terms.page.json", text: "terms" },
      { text: " and the " },
      { text: "rules", underline: true },
    ],
    text: "By signing up you accept the terms and the rules",
  } as Partial<DesignNode>);

  it("draws a run's link inside the text's words, followed when pressed as a node's link is", async () => {
    const { at, navigated } = await draw(column([legal]));
    const words = at("legal");
    expect(words?.textContent).toBe(
      "By signing up you accept the terms and the rules"
    );
    const link = [...(words?.querySelectorAll("a") ?? [])];
    expect(link.map((a) => a.textContent)).toEqual(["terms"]);
    link[0]?.click();
    expect(navigated).toEqual(["terms.page.json"]);
    // The rest of the words lead nowhere.
    words?.click();
    expect(navigated).toEqual(["terms.page.json"]);
  });

  it("draws a run's underline under its words alone", async () => {
    const { at } = await draw(column([legal]));
    const underlined = [...(at("legal")?.querySelectorAll("*") ?? [])].filter(
      (el) => (el as HTMLElement).style.textDecorationLine === "underline"
    );
    expect(underlined.map((el) => el.textContent)).toEqual(["rules"]);
    expect(at("legal")?.style.textDecorationLine).toBe("");
  });
});

describe("a border side by side (ADR 0009)", () => {
  it("draws a border on the side it names alone", async () => {
    const { at } = await draw(
      column([
        {
          border: { bottom: { color: "#ff0000", width: 2 }, style: "dashed" },
          children: [text("row-label")],
          id: "row",
          type: "row",
        },
      ])
    );
    const row = at("row")?.style;
    expect([
      row?.borderBottomWidth,
      row?.borderBottomStyle,
      row?.borderBottomColor,
    ]).toEqual(["2px", "dashed", "#ff0000"]);
    // The other sides have no line: a border is drawn only where its style is.
    expect([
      row?.borderTopStyle,
      row?.borderLeftStyle,
      row?.borderRightStyle,
    ]).toEqual(["", "", ""]);
  });
});

describe("the design's stylesheet and the system components' looks (ADRs 0013 and 0015)", () => {
  it("marks every instance with its component and its variant props", async () => {
    const { at } = await draw(
      column([
        instance("card", "Card", { props: { size: "lg", variant: "outline" } }),
      ])
    );
    const card = at("card");
    expect(card?.getAttribute("data-ed-c")).toBe("Card");
    expect(card?.getAttribute("data-ed-v")).toBe("size:lg variant:outline");
  });

  it("marks an instance that sets no member with the one its look starts in, where the look moved it (ADR 0015)", async () => {
    const plain = instance("plain", "Badge", { text: "New" });
    const before = await draw(column([plain]));
    // As it was: the axis is left out, and the default member's rule matches its absence.
    expect(before.at("plain")?.getAttribute("data-ed-v")).toBe("");
    const look = {
      ...emptySystemComponent("Badge"),
      members: {
        shape: { add: ["default", "pill"] },
        variant: { remove: ["default"] },
      },
    };
    const { at } = await draw(column([plain]), { components: [look] });
    // Not the editor's default, whose look would match under the product's: its own.
    expect(at("plain")?.getAttribute("data-ed-v")).toBe("variant:secondary");
  });
});

describe("a system component's look beyond its style (ADR 0015)", () => {
  it("fills a slot the instance gives nothing with the look's content, not the page's", async () => {
    const look = {
      ...emptySystemComponent("Card"),
      content: {
        "card-footer": [text("c-note", { text: "Billed yearly" })],
      },
    };
    const { canvas } = await draw(
      column([
        instance("plain", "Card", { props: { title: "Plan" } }),
        instance("own", "Card", {
          children: [instance("ok", "Button", { slot: "card-footer" })],
        }),
      ]),
      { components: [look] }
    );
    const footers = canvas.querySelectorAll('[data-slot="card-footer"]');
    expect(footers).toHaveLength(2);
    expect(footers[0]?.textContent).toBe("Billed yearly");
    expect(
      footers[0]?.querySelector('[data-ed-app-node="c-note"]')
    ).not.toBeNull();
    expect(footers[1]?.querySelector('[data-ed-node="ok"]')).not.toBeNull();
  });

  it("puts each node of a Carousel in a slide of its own, the look's as the page's, and none for a hidden one", async () => {
    const look = {
      ...emptySystemComponent("Carousel"),
      content: {
        "carousel-item": [
          text("c-one", { text: "First" }),
          text("c-two", { text: "Second" }),
        ],
      },
    };
    const { canvas } = await draw(
      column([
        instance("plain", "Carousel"),
        instance("own", "Carousel", {
          children: [
            text("a", { text: "Mine" }),
            text("b", { hidden: true, text: "Later" }),
          ],
        }),
      ]),
      { components: [look] }
    );
    const slides = [
      ...canvas.querySelectorAll('[data-slot="carousel-item"]'),
    ].map((el) => el.textContent);
    expect(slides).toEqual(["First", "Second", "Mine"]);
  });

  it("draws a menu's items from the look's template, each with its label and picture", async () => {
    const look = {
      ...emptySystemComponent("Menu"),
      item: {
        image: "i-pic",
        label: "i-label",
        tree: {
          children: [
            { id: "i-pic", src: "assets/x.svg", type: "image" as const },
            text("i-label"),
          ],
          id: "i-row",
          type: "row" as const,
        },
      },
    };
    const { canvas } = await draw(
      column([
        instance("menu", "Menu", {
          props: {
            items: [{ image: "assets/me.png", label: "Profile" }, "Sign out"],
            open: true,
          },
          text: "Open",
        }),
      ]),
      { components: [look] }
    );
    const items = [...canvas.querySelectorAll('[data-slot="menu-item"]')];
    expect(items.map((i) => i.textContent)).toEqual(["Profile", "Sign out"]);
    const pictures = items.map((i) =>
      i.querySelector('[data-ed-app-node="i-pic"]')
    );
    expect(pictures[0]?.getAttribute("src")).toContain("assets%2Fme.png");
    expect((pictures[1] as HTMLElement | null)?.style.display).toBe("none");
  });
});

describe("an app component (ADR 0015)", () => {
  const promo: AppComponentFile = {
    name: "Promo",
    origin: "app",
    properties: [
      {
        default: "Title",
        kind: "text",
        name: "title",
        targets: [{ node: "d-title" }],
      },
      {
        default: true,
        kind: "boolean",
        name: "with body",
        targets: [{ node: "d-body" }],
      },
      {
        default: "plain",
        kind: "choice",
        members: ["plain", "loud"],
        name: "tone",
      },
      {
        default: "Buy",
        kind: "text",
        name: "action",
        targets: [{ node: "d-go" }],
      },
    ],
    slots: [{ default: true, name: "extra", node: "d-extra" }],
    tree: {
      children: [
        {
          at: { lg: { size: 40 }, md: { size: 24 }, "tone=loud": { size: 32 } },
          id: "d-title",
          role: "heading",
          text: "Title",
          type: "text",
        },
        { id: "d-body", role: "paragraph", text: "Body", type: "text" },
        {
          component: "Button",
          from: SYSTEM_FROM,
          id: "d-go",
          text: "Go",
          type: "instance",
        },
        {
          children: [
            { id: "d-none", role: "paragraph", text: "Nothing", type: "text" },
          ],
          id: "d-extra",
          type: "column",
        },
      ],
      id: "d-root",
      type: "column",
    },
    version: 1,
  };
  const placed = (fields: Partial<Extract<DesignNode, { type: "instance" }>>) =>
    instance("promo", "Promo", { from: APP_FROM, ...fields });

  it("draws its tree with the instance's properties, its layers selectable by the way to them (ADR 0015)", async () => {
    const { at, canvas } = await draw(
      column([
        placed({
          props: { action: "Order", title: "Spring sale", "with body": false },
        }),
      ]),
      { components: [promo] }
    );
    const drawn = at("promo");
    expect(drawn).not.toBeNull();
    expect(at("d-title")).toBeNull();
    expect(canvas.querySelector("[data-ed-app-node]")).toBeNull();
    const node = (id: string) => at(`promo/${id}`) as HTMLElement | null;
    expect(node("d-title")?.textContent).toBe("Spring sale");
    expect(node("d-body")?.style.display).toBe("none");
    expect(node("d-go")?.textContent).toBe("Order");
    expect(node("d-none")?.textContent).toBe("Nothing");
  });

  it.each([
    ["placed", undefined],
    ["edited in place", { instance: "mine" }],
  ])(
    "%s, has no look of the system component whose name it has",
    async (_, isolate) => {
      const { canvas } = await draw(
        column([instance("mine", "Card", { from: APP_FROM })]),
        {
          components: [{ ...promo, name: "Card" }],
          ...(isolate && { isolate }),
        }
      );
      expect(canvas.textContent).toContain("Title");
      expect(canvas.querySelector('[data-ed-c="Card"]')).toBeNull();
    }
  );

  it("lays a choice's overrides over its nodes, and puts the instance's children in its slots", async () => {
    const { at, canvas } = await draw(
      column([
        placed({
          children: [text("mine")],
          props: { tone: "loud" },
        }),
      ]),
      { components: [promo] }
    );
    const title = at("promo/d-title") as HTMLElement | null;
    expect(title?.style.fontSize).toBe("32px");
    // The page's own node is the page's: selectable, in the slot in place of what it held.
    expect(
      canvas.querySelector(
        '[data-ed-node="promo/d-extra"] [data-ed-node="mine"]'
      )
    ).not.toBeNull();
    expect(at("mine")).not.toBeNull();
    expect(at("promo/d-none")).toBeNull();
  });

  it("edited in place, keeps the page's own nodes in its slots the page's, past the component's (ADR 0015)", async () => {
    const { at, canvas } = await draw(
      column([placed({ children: [text("mine")] })]),
      { components: [promo], isolate: { instance: "promo" } }
    );
    // Not selectable while the component is edited, but still the page's node, inside its slot.
    expect(at("mine")).toBeNull();
    const mine = canvas.querySelector(
      '[data-ed-node="d-extra"] [data-ed-outside="mine"]'
    );
    expect(mine).not.toBeNull();
    expect(pageChainAt(mine)).toEqual(["mine"]);
    // The component's own nodes hold none of the page's.
    expect(pageChainAt(at("d-title"))).toEqual([]);
  });

  it("draws its tree at the page's breakpoint, over the choice's overrides", async () => {
    const title = async (at: string | undefined, tone: string) => {
      const { canvas } = await draw(column([placed({ props: { tone } })]), {
        components: [promo],
        ...(at !== undefined && { at }),
      });
      const size = (
        canvas.querySelector(
          '[data-ed-node="promo/d-title"]'
        ) as HTMLElement | null
      )?.style.fontSize;
      mounted?.unmount();
      mounted = null;
      document.body.innerHTML = "";
      return size;
    };
    expect(await title(undefined, "plain")).toBe("");
    expect(await title("md", "plain")).toBe("24px");
    expect(await title("lg", "plain")).toBe("40px");
    expect(await title("md", "loud")).toBe("24px");
  });

  it("draws one nested in another, and refuses one drawn inside itself", async () => {
    const outer: AppComponentFile = {
      name: "Outer",
      origin: "app",
      properties: [],
      slots: [],
      tree: {
        children: [
          {
            component: "Promo",
            from: APP_FROM,
            id: "o-promo",
            props: { title: "Inside" },
            type: "instance",
          },
          { component: "Outer", from: APP_FROM, id: "o-me", type: "instance" },
        ],
        id: "o-root",
        type: "row",
      },
      version: 1,
    };
    const { at } = await draw(
      column([
        instance("outer", "Outer", {
          from: APP_FROM,
          overrides: { "o-promo/d-body": { text: "Mine" } },
        }),
      ]),
      { components: [promo, outer] }
    );
    // A nested instance's layers are named by the way to them, its overrides handed down.
    expect(at("outer/o-promo/d-title")?.textContent).toBe("Inside");
    expect(at("outer/o-promo/d-body")?.textContent).toBe("Mine");
    expect(at("outer/o-me")?.textContent).toContain("drawn inside itself");
  });

  it("draws a level around one edited inside it at the variant it is edited at", async () => {
    const outer: AppComponentFile = {
      name: "Outer",
      origin: "app",
      properties: [
        { default: "sm", kind: "choice", members: ["sm", "lg"], name: "size" },
      ],
      slots: [],
      tree: {
        children: [
          {
            at: { "size=lg": { hidden: false } },
            component: "Promo",
            from: APP_FROM,
            hidden: true,
            id: "o-promo",
            type: "instance",
          },
        ],
        id: "o-root",
        type: "row",
      },
      version: 1,
    };
    const { at } = await draw(
      column([instance("outer", "Outer", { from: APP_FROM })]),
      {
        components: [promo, outer],
        isolate: {
          around: { outer: { size: "lg" } },
          enclosing: ["outer"],
          instance: "outer/o-promo",
        },
      }
    );
    // Only the large member has it: drawn at that member, it is there to edit.
    expect(at("d-root")).not.toBeNull();
    expect(at("d-root")?.style.display).not.toBe("none");
  });

  it("draws the main component's own values around one edited inside it (ADR 0015)", async () => {
    const outer: AppComponentFile = {
      name: "Outer",
      origin: "app",
      properties: [],
      slots: [],
      tree: {
        children: [
          {
            component: "Promo",
            from: APP_FROM,
            id: "o-promo",
            type: "instance",
          },
        ],
        id: "o-root",
        type: "row",
      },
      version: 1,
    };
    const { at } = await draw(
      column([
        instance("outer", "Outer", {
          from: APP_FROM,
          overrides: { "o-promo": { hidden: true } },
        }),
      ]),
      {
        components: [promo, outer],
        isolate: { enclosing: ["outer"], instance: "outer/o-promo" },
      }
    );
    // The page hides it; the main component, edited, does not.
    expect(at("d-root")).not.toBeNull();
    expect(at("d-root")?.style.display).not.toBe("none");
  });
});

describe("the look's components", () => {
  it("are made a catalogue of once, however many frames draw with them", async () => {
    const components = [emptySystemComponent("Button")];
    const first = await draw(column([instance("a", "Button")]), { components });
    const frameA = mounted;
    const second = await draw(column([instance("b", "Button")]), {
      components,
    });
    expect(first.at("a")?.tagName).toBe("BUTTON");
    expect(second.at("b")?.tagName).toBe("BUTTON");
    frameA?.unmount();
    expect(
      vi
        .mocked(catalogueOf)
        .mock.calls.filter(([files]) => files === components)
    ).toHaveLength(1);
  });
});

describe("a page in its frame", () => {
  const page = (fields: Partial<DesignNode> = {}): DesignNode =>
    ({ children: [], id: "root", type: "page", ...fields }) as DesignNode;

  it("is at least as tall as the frame, and taller where its own minimum is (ADR 0011)", async () => {
    const { at, redraw } = await draw(page());
    expect(at("root")?.style.minHeight).toBe("100cqh");
    // A minimum shorter than the frame leaves no strip under the page.
    await redraw(page({ minHeight: 1024 }));
    expect(at("root")?.style.minHeight).toBe("max(1024px, 100cqh)");
  });

  it("draws a viewport length against the frame, the page's window (ADR 0008)", async () => {
    const { at } = await draw(
      page({
        children: [
          { children: [], id: "sidebar", minHeight: "100vh", type: "column" },
        ],
        direction: "row",
        minHeight: "100dvh",
      })
    );
    expect(at("sidebar")?.style.minHeight).toBe("100cqh");
    // In a phone frame under a taller window, the page ends at its frame.
    expect(at("root")?.style.minHeight).toBe("max(100cqh, 100cqh)");
  });

  it("keeps a viewport length as written where a node is drawn at its content's size", async () => {
    const { at } = await draw(
      { children: [], id: "card", minHeight: "50vh", type: "column" },
      { mode: "fit" }
    );
    expect(at("card")?.style.minHeight).toBe("50vh");
  });
});

describe("a box's image fill (ADR 0009)", () => {
  it("is drawn from the file the canvas finds, under the box's children", async () => {
    const { at } = await draw({
      children: [text("headline")],
      // happy-dom keeps a background of one layer only.
      fill: "url(assets/hero.png) center / cover no-repeat",
      id: "hero",
      type: "column",
    });
    const style = at("hero")?.getAttribute("style") ?? "";
    expect(style).toContain('url("/api/asset?canvas=&src=assets%2Fhero.png")');
    expect(
      at("hero")?.querySelector('[data-ed-node="headline"]')
    ).not.toBeNull();
  });
});

describe("a text in a text style (ADR 0013)", () => {
  it("is drawn at its style's step for the frame's breakpoint", async () => {
    const ds: DesignSystem = {
      ...emptyDesignSystem(),
      typography: {
        ...emptyDesignSystem().typography,
        styles: [
          {
            at: { lg: { lineHeight: 1.1, size: 28 } },
            lineHeight: 1.25,
            name: "Heading",
            role: "heading",
            size: 24,
          },
        ],
      },
    };
    const heading = text("title", { role: "heading", textStyle: "Heading" });
    const sizeAt = async (at: string | undefined) => {
      const drawn = await draw(heading, {
        designSystem: ds,
        ...(at !== undefined && { at }),
      });
      const { fontSize, lineHeight } = drawn.at("title")?.style ?? {};
      mounted?.unmount();
      mounted = null;
      document.body.innerHTML = "";
      return { fontSize, lineHeight };
    };
    expect(await sizeAt(undefined)).toEqual({
      fontSize: "24px",
      lineHeight: "1.25",
    });
    expect(await sizeAt("lg")).toEqual({ fontSize: "28px", lineHeight: "1.1" });
  });
});

describe("nodes that are each a frame of their own (ADR 0016)", () => {
  const dialogIn = (id: string): DesignNode => ({
    children: [
      instance(`${id}-dialog`, "Dialog", {
        props: { open: true, title: id },
      }),
    ],
    id,
    type: "column",
  });
  const dialogs = (canvas: HTMLElement) =>
    [...canvas.querySelectorAll('[data-slot="dialog"]')].map((d) => [
      d.querySelector('[data-slot="dialog-title"]')?.textContent,
      d
        .closest("[data-ed-node]:not([data-slot])")
        ?.getAttribute("data-ed-node"),
    ]);

  it("holds what opens in it, where any other node leaves it to the page", async () => {
    const { at, canvas } = await draw(
      column([dialogIn("one"), dialogIn("two"), dialogIn("page")]),
      { frames: ["one", "two"] }
    );
    expect(dialogs(canvas).sort()).toEqual([
      ["one", "one"],
      ["page", undefined],
      ["two", "two"],
    ]);
    // A press on the dialog is on its instance, in its frame.
    expect(
      chainAt(at("one")?.querySelector('[data-slot="dialog-title"]') ?? null)
    ).toEqual(["root", "one", "one-dialog"]);
  });

  it("is at rest in a frame that runs: it takes no focus and hears no key", async () => {
    /** Presses Escape in the frame, where a press on what is open just was. */
    const pressEscape = async (on: HTMLElement) => {
      on.querySelector('[data-slot="dialog"]')?.dispatchEvent(
        new Event("pointerdown", { bubbles: true, composed: true })
      );
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
      );
      await frame();
      await frame();
    };
    const running = { interactive: true } as const;
    // One of the page's own does both there.
    const page = await draw(column([dialogIn("page")]), running);
    expect(page.canvas.contains(document.activeElement)).toBe(true);
    await pressEscape(page.canvas);
    expect(dialogs(page.canvas)).toEqual([]);
    mounted?.unmount();
    document.body.innerHTML = "";

    const { canvas } = await draw(column([dialogIn("one")]), {
      ...running,
      frames: ["one"],
    });
    expect(canvas.contains(document.activeElement)).toBe(false);
    await pressEscape(canvas);
    expect(dialogs(canvas)).toEqual([["one", "one"]]);
    // Its neighbours stay reachable: nothing of the page is made inert or its scroll locked.
    expect(canvas.closest("[inert], [aria-hidden]")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });
});
