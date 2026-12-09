// @vitest-environment happy-dom
import type { DesignNode, DocumentState } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import { describe, expect, it } from "vitest";
import { runLinksOf } from "../state/saved-animations.ts";
import {
  animationItemsOf,
  pageOfFrame,
  savedItemsOf,
  whatMoves,
} from "./items.ts";

const pageOf = (canvas: string, name: string): Page =>
  ({
    canvas,
    file: `docs/designs/${canvas}/${name}.page.json`,
    id: `${canvas}/${name}.page.json`,
    name,
    path: `${name}.page.json`,
  }) as Page;

const rootWith = (children: DesignNode[]): DesignNode => ({
  children,
  id: "root",
  type: "page",
});

const fading = (id: string, delay = 0): DesignNode => ({
  animation: {
    delay,
    from: { opacity: 0 },
    transition: { duration: 300, type: "ease" },
  },
  children: [],
  id,
  type: "group",
});

const stateOf = (page: Page, root: DesignNode): DocumentState =>
  ({ doc: page.id, root }) as DocumentState;

describe("animationItemsOf", () => {
  const home = pageOf("main", "home");
  const pricing = pageOf("main", "pricing");
  const about = pageOf("main", "about");
  const elsewhere = pageOf("other", "intro");
  const docs = {
    [about.id]: stateOf(
      about,
      rootWith([fading("title", 200), fading("card")])
    ),
    [elsewhere.id]: stateOf(elsewhere, rootWith([fading("logo")])),
    [home.id]: stateOf(home, rootWith([fading("hero")])),
    [pricing.id]: stateOf(pricing, rootWith([])),
  };
  const all = [home, pricing, about, elsewhere];

  it("lists each page that moves as its entrance, in the canvas's order", () => {
    expect(animationItemsOf(all, docs, "main").map((m) => m.key)).toEqual([
      "entrance:main/home.page.json",
      "entrance:main/about.page.json",
    ]);
  });

  it("leaves out the pages of other canvases", () => {
    expect(
      animationItemsOf(all, docs, "other").map((m) => m.page.name)
    ).toEqual(["intro"]);
  });

  it("gives each entrance its tracks in the order they start", () => {
    const [aboutMotion] = animationItemsOf([about], docs, "main");
    expect(aboutMotion?.tracks.map((t) => t.id)).toEqual(["card", "title"]);
  });

  it("lists a page's presses, each said by the element pressed, then its exit, after its entrance", () => {
    const cart = pageOf("main", "cart");
    const on = (id: string, trigger: unknown): DesignNode =>
      ({
        ...fading(id),
        animation: { ...(fading(id).animation as object), on: trigger },
      }) as DesignNode;
    const pressed = {
      [cart.id]: stateOf(
        cart,
        rootWith([
          { children: [], id: "buy", name: "Buy", type: "group" },
          on("toast", { press: "buy" }),
          on("hint", { press: "buy" }),
          on("list", "leave"),
          fading("title"),
        ])
      ),
    };
    const items = animationItemsOf([cart], pressed, "main");
    expect(items.map((m) => [m.key, m.label])).toEqual([
      ["entrance:main/cart.page.json", "Entrance"],
      ["press:main/cart.page.json#buy", "Press Buy"],
      ["exit:main/cart.page.json", "Exit"],
    ]);
    expect(items[1]?.tracks.map((t) => t.id)).toEqual(["toast", "hint"]);
  });

  it("leaves out a page not read yet", () => {
    expect(animationItemsOf([pageOf("main", "unread")], docs, "main")).toEqual(
      []
    );
  });
});

describe("whatMoves", () => {
  it("names what the ends and stops move, in its own order", () => {
    expect(
      whatMoves({
        from: { opacity: 0, y: 24 },
        to: { scale: 1.1 },
        transition: { duration: 300, type: "ease" },
        via: [{ rotate: 4 }],
      })
    ).toBe("Fade, move, scale, rotate");
  });

  it("says nothing moves yet for an animation with no ends", () => {
    expect(whatMoves({ transition: { type: "instant" } })).toBe("Nothing yet");
  });
});

describe("pageOfFrame", () => {
  it("names the page of its own frame", () => {
    expect(pageOfFrame("main/home.page.json")).toBe("main/home.page.json");
  });

  it("names the page of a view", () => {
    expect(pageOfFrame("main/home.page.json#mobile")).toBe(
      "main/home.page.json"
    );
  });

  it("names none for a node's frame, a board or no frame", () => {
    expect(pageOfFrame("node:c_1")).toBeNull();
    expect(pageOfFrame("board:system/button/primary")).toBeNull();
    expect(pageOfFrame(null)).toBeNull();
  });
});

describe("savedItemsOf", () => {
  const cart = pageOf("main", "cart");
  const paid = pageOf("main", "paid");
  const button = (id: string, text: string, link?: string): DesignNode => ({
    id,
    role: "paragraph",
    text,
    type: "text",
    ...(link ? { link } : {}),
  });
  const docs = {
    [cart.id]: stateOf(
      cart,
      rootWith([button("pay", "Pay", "paid.page.json"), button("note", "Note")])
    ),
    [paid.id]: stateOf(paid, rootWith([button("home", "Home", "back")])),
  };
  const items = (presses: { node: string }[]) => {
    const animations = [
      { id: "a_1", name: "Checkout", presses, start: cart.path },
    ];
    return savedItemsOf(
      animations,
      [cart, paid],
      docs,
      runLinksOf([cart, paid], animations)
    );
  };

  it("names each press on the page the presses before it led to, and the page it ends on", () => {
    const [item] = items([{ node: "note" }, { node: "pay" }]);
    expect(item?.key).toBe("saved:a_1");
    expect(item?.start?.id).toBe(cart.id);
    expect(item?.presses.map((p) => [p.label, p.page?.id])).toEqual([
      ["Press Note", cart.id],
      ["Press Pay", cart.id],
    ]);
    expect(item?.last?.id).toBe(paid.id);
  });

  it("ends at a press that leads out of the pages: nothing is pressed after it", () => {
    const [item] = items([{ node: "pay" }, { node: "home" }, { node: "pay" }]);
    expect(item?.presses.map((p) => [p.label, p.page?.id ?? null])).toEqual([
      ["Press Pay", cart.id],
      ["Press Home", paid.id],
      ["Press Pay", null],
    ]);
    expect(item?.last).toBeNull();
  });
});
