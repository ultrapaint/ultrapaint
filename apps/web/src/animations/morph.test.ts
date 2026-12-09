// @vitest-environment happy-dom
import type { DesignNode } from "@ultrapaint/contracts/document";
import type {
  ChangeSegment,
  Run,
} from "@ultrapaint/design-document/animation-run";
import { changeOf } from "@ultrapaint/design-document/page-change";
import { afterEach, describe, expect, it } from "vitest";
import { playRun } from "./player.ts";

const LIST = "main/list.page.json";
const DETAIL = "main/detail.page.json";

const page = (children: DesignNode[]): DesignNode =>
  ({ children, id: "root", type: "page" }) as DesignNode;
const box = (id: string, name: string): DesignNode =>
  ({ children: [], id, name, type: "column" }) as DesignNode;

const list = page([box("card", "Card"), box("note", "Note")]);
const detail = page([box("hero", "Card"), box("body", "Body")]);
const roots: Record<string, DesignNode> = { [DETAIL]: detail, [LIST]: list };

/** An element drawn at a box of the page, its host at the top left of the screen. */
const drawn = (
  root: ShadowRoot,
  id: string,
  rect: { height: number; width: number; x: number; y: number }
) => {
  const el = document.createElement("div");
  el.setAttribute("data-ed-node", id);
  el.getBoundingClientRect = () =>
    DOMRect.fromRect({
      height: rect.height,
      width: rect.width,
      x: rect.x,
      y: rect.y,
    });
  root.append(el);
  return el;
};

/** A frame's host in a screen of `parent`, as a player or the presentation draws it. */
const screenWith = (parent: HTMLElement, frame: string) => {
  const screen = document.createElement("div");
  screen.setAttribute("data-change-screen", "");
  const host = document.createElement("div");
  host.setAttribute("data-ed-frame-host", frame);
  screen.append(host);
  parent.append(screen);
  return host.attachShadow({ mode: "open" });
};

/** List and Detail drawn one over the other: the card at (20, 20), the hero at (0, 100). */
const drawBoth = () => {
  const parent = document.createElement("div");
  document.body.append(parent);
  const old = screenWith(parent, "old");
  const next = screenWith(parent, "next");
  return {
    body: drawn(next, "body", { height: 40, width: 400, x: 0, y: 320 }),
    card: drawn(old, "card", { height: 100, width: 100, x: 20, y: 20 }),
    hero: drawn(next, "hero", { height: 200, width: 400, x: 0, y: 100 }),
    next,
    note: drawn(old, "note", { height: 20, width: 100, x: 20, y: 140 }),
  };
};

/** A morph from List to Detail, along a straight curve of 400 ms, from 100 ms of its run. */
const morphRun = (reverse = false): Pick<Run, "segments"> => {
  const segment: ChangeSegment = {
    change: changeOf({
      style: "morph",
      transition: { curve: [0, 0, 1, 1], duration: 400, type: "ease" },
    }),
    from: reverse ? DETAIL : LIST,
    kind: "change",
    length: 400,
    node: null,
    start: 100,
    to: reverse ? LIST : DETAIL,
    ...(reverse && { reverse: true }),
  };
  return { segments: [segment] };
};

const play = (reverse = false) =>
  playRun(
    morphRun(reverse),
    (p) => (p === LIST ? ["old"] : ["next"]),
    (p) => roots[p] ?? null
  );

afterEach(() => {
  document.body.replaceChildren();
});

describe("a morph played on two frames drawn one over the other", () => {
  it("draws the new element from where the old one was, the old one hidden, the rest of the new page faded out", () => {
    const { body, card, hero, note } = drawBoth();
    const playing = play();
    expect(playing).not.toBeNull();

    playing?.draw(100);
    expect(card.style.visibility).toBe("hidden");
    expect(note.style.visibility).toBe("");
    expect(hero.style.transformOrigin).toBe("0 0");
    expect(hero.style.transform).toBe(
      "translate(20px, -80px) scale(0.25, 0.5)"
    );
    expect(body.style.filter).toBe("opacity(0)");

    playing?.draw(300);
    expect(hero.style.transform).toBe(
      "translate(10px, -40px) scale(0.625, 0.75)"
    );
    expect(body.style.filter).toBe("opacity(0.5)");
    playing?.stop();
  });

  it("draws both pages at rest before and after the change", () => {
    const { card, hero } = drawBoth();
    const playing = play();

    playing?.draw(50);
    expect(card.style.visibility).toBe("");
    expect(hero.style.transform).toBe("");
    playing?.draw(300);
    playing?.draw(500);
    expect(card.style.visibility).toBe("");
    expect(hero.style.transform).toBe("");
    playing?.stop();
  });

  it("plays back from its end going back, the page left the one whose elements fly", () => {
    const { card, hero } = drawBoth();
    const playing = play(true);

    // A quarter of the way back: three quarters of the way there.
    playing?.draw(200);
    expect(card.style.visibility).toBe("hidden");
    expect(hero.style.transform).toBe(
      "translate(5px, -20px) scale(0.8125, 0.875)"
    );
    playing?.stop();
  });

  it("puts every element back as it was once it stops", () => {
    const { body, card, hero } = drawBoth();
    hero.style.opacity = "0.9";
    const playing = play();
    playing?.draw(300);

    playing?.stop();
    expect(card.style.visibility).toBe("");
    expect(hero.style.transform).toBe("");
    expect(hero.style.opacity).toBe("0.9");
    expect(body.style.filter).toBe("");
  });

  it("is stale once a frame draws an element it holds anew", () => {
    const { hero, next } = drawBoth();
    const playing = play();
    expect(playing?.stale()).toBe(false);

    hero.remove();
    drawn(next, "hero", { height: 200, width: 400, x: 0, y: 100 });

    expect(playing?.stale()).toBe(true);
    playing?.stop();
  });

  it("is nothing while its pages are not drawn one over the other", () => {
    for (const frame of ["old", "next"]) {
      const host = document.createElement("div");
      host.setAttribute("data-ed-frame-host", frame);
      host.attachShadow({ mode: "open" });
      document.body.append(host);
    }
    expect(play()).toBeNull();
  });
});
