// @vitest-environment happy-dom
import type { DesignNode } from "@ultrapaint/contracts/document";
import { ENTERING, tracksOf } from "@ultrapaint/design-document/animation";
import {
  entranceOf,
  pressOf,
  type Run,
  runOf,
  savedOf,
} from "@ultrapaint/design-document/animation-run";
import { frameSheet, frameSheets } from "@ultrapaint/preview-core/styles";
import { afterEach, describe, expect, it } from "vitest";
import { measuredOf, playRun } from "./player.ts";

const FRAME = "main/home.page.json";

const page: DesignNode = {
  children: [
    {
      animation: {
        from: { opacity: 0, y: 40 },
        transition: { duration: 400, type: "ease" },
      },
      children: [],
      id: "card",
      type: "group",
    },
  ],
  id: "root",
  type: "page",
};

/** A page whose text counts up to its number. */
const scorePage: DesignNode = {
  children: [
    {
      animation: {
        from: { count: 0 },
        transition: { curve: [0, 0, 1, 1], duration: 1000, type: "ease" },
      },
      id: "score",
      role: "paragraph",
      text: "1,280 pts",
      type: "text",
    },
  ],
  id: "root",
  type: "page",
};

/** A frame's host on the editor's page, its page not drawn yet. */
const frameHost = () => {
  const host = document.createElement("div");
  host.setAttribute("data-ed-frame-host", FRAME);
  document.body.append(host);
  return host.attachShadow({ mode: "open" });
};

/** The page's card, as the renderer draws it in the frame. */
const drawCard = (root: ShadowRoot) => {
  const el = document.createElement("div");
  el.setAttribute("data-ed-node", "card");
  root.append(el);
  return el;
};

/** The entrance of a page drawn in frame `FRAME`, played on it. */
const playEntrance = (root: DesignNode) => {
  const run = runOf(entranceOf(FRAME), () => root);
  return run
    ? playRun(
        run,
        (p) => [p],
        () => root
      )
    : null;
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("a page's entrance played on its frame", () => {
  it("is stale once the frame draws the moving elements after it started", () => {
    const root = frameHost();
    const playing = playEntrance(page);
    expect(playing?.stale()).toBe(false);

    drawCard(root);

    expect(playing?.stale()).toBe(true);
    playing?.stop();
  });

  it("is not stale while the frame draws the elements it holds", () => {
    const root = frameHost();
    drawCard(root);
    const playing = playEntrance(page);

    expect(playing?.stale()).toBe(false);
    playing?.stop();
  });

  it("is stale once the frame draws its elements anew", () => {
    const root = frameHost();
    const first = drawCard(root);
    const playing = playEntrance(page);
    first.remove();
    drawCard(root);

    expect(playing?.stale()).toBe(true);
    playing?.stop();
  });

  it("draws its elements at the clock's time as inline styles", () => {
    const root = frameHost();
    const card = drawCard(root);
    const playing = playEntrance(page);

    playing?.draw(0);
    expect(card.style.translate).toBe("0px 40px");
    expect(card.style.opacity).toBe("0");
    playing?.draw(400);
    expect(card.style.translate).toBe("0px 0px");
    playing?.stop();
  });

  it("puts its elements' styles back when it stops", () => {
    const root = frameHost();
    const card = drawCard(root);
    card.style.opacity = "0.9";
    const playing = playEntrance(page);
    playing?.draw(0);

    playing?.stop();
    expect(card.style.translate).toBe("");
    expect(card.style.opacity).toBe("0.9");
  });

  it("leaves a style the canvas wrote while it played", () => {
    const root = frameHost();
    const card = drawCard(root);
    const playing = playEntrance(page);
    playing?.draw(200);
    card.style.opacity = "0.5";

    playing?.stop();
    expect(card.style.opacity).toBe("0.5");
  });

  it("counts a text's number in the format it is written in", () => {
    const root = frameHost();
    const el = document.createElement("p");
    el.setAttribute("data-ed-node", "score");
    el.textContent = "1,280 pts";
    root.append(el);
    const playing = playEntrance(scorePage);

    playing?.draw(500);
    expect(el.textContent).toBe("640 pts");
    playing?.draw(1000);
    expect(el.textContent).toBe("1,280 pts");
    playing?.draw(0);
    playing?.stop();
    expect(el.textContent).toBe("1,280 pts");
  });

  it("writes a count's code in the document's words while its frame is not drawn", () => {
    const [score] = (scorePage.children ?? []) as DesignNode[];
    const { count, resolved } = measuredOf(
      "main/away.page.json",
      "score",
      score as DesignNode
    );
    expect(count).toMatchObject({ group: ",", suffix: " pts", value: 1280 });
    expect(resolved[0]?.fields.count?.values).toEqual([0, 1280]);
  });
});

describe("a run played on its frames", () => {
  /** The page's entrance as a run that starts `start` ms in, on page `FRAME`. */
  const runFrom = (start: number): Run => ({
    animation: { kind: "entrance", page: FRAME },
    length: start + 400,
    pages: [FRAME],
    presses: [],
    segments: [
      {
        kind: "page",
        length: 400,
        on: ENTERING,
        page: FRAME,
        start,
        tracks: tracksOf(page),
      },
    ],
  });

  it("draws each segment on its page's frame at the run's time less the segment's start", () => {
    const card = drawCard(frameHost());
    const playing = playRun(
      runFrom(200),
      (p) => [p],
      () => page
    );

    playing?.draw(100);
    expect(card.style.opacity).toBe("0");
    playing?.draw(600);
    expect(card.style.translate).toBe("0px 0px");
    expect(card.style.opacity).toBe("1");
    playing?.stop();
    expect(card.style.opacity).toBe("");
  });

  it("is nothing while none of its frames is drawn", () => {
    expect(
      playRun(
        runFrom(0),
        (p) => [p],
        () => page
      )
    ).toBeNull();
  });
});

describe("a press played on its frame", () => {
  /** A card that fades in as its page enters, and slides right when "buy" is pressed. */
  const pressed: DesignNode = {
    children: [
      {
        animation: [
          {
            from: { opacity: 0 },
            transition: { duration: 400, type: "ease" },
          },
          {
            delay: 100,
            on: { press: "buy" },
            to: { x: 40 },
            transition: { curve: [0, 0, 1, 1], duration: 200, type: "ease" },
          },
        ],
        children: [],
        id: "card",
        type: "group",
      },
      { children: [], id: "buy", type: "group" },
    ],
    id: "root",
    type: "page",
  };

  const playPress = () => {
    const run = runOf(pressOf(FRAME, "buy"), () => pressed);
    return run
      ? playRun(
          run,
          (p) => [p],
          () => pressed
        )
      : null;
  };

  it("moves only what the press sets off, timed from the press", () => {
    const card = drawCard(frameHost());
    const playing = playPress();

    playing?.draw(200);
    expect(card.style.translate).toBe("20px 0px");
    expect(card.style.opacity).toBe("");
    playing?.stop();
    expect(card.style.translate).toBe("");
  });

  it("keeps every track of a moved element measured for its code", () => {
    drawCard(frameHost());
    const playing = playPress();

    playing?.draw(200);
    const [node] = (pressed.children ?? []) as DesignNode[];
    expect(
      measuredOf(FRAME, "card", node as DesignNode).resolved.map((r) => r.index)
    ).toEqual([0, 1]);
    playing?.stop();
  });

  /** The page entered, then "buy" pressed 100 ms after the entrance ends. */
  const playSaved = (framesOf: (page: string) => readonly string[]) => {
    const run = runOf(savedOf("buying"), () => pressed, {
      pageOfLink: () => null,
      saved: () => ({ presses: [{ after: 100, node: "buy" }], start: FRAME }),
    });
    return run ? playRun(run, framesOf, () => pressed) : null;
  };

  it("draws an element its entrance and a press move as each leaves it, back as it was when scrubbed back", () => {
    const card = drawCard(frameHost());
    const playing = playSaved((p) => [p]);

    // The entrance plays alone: the press, not started, holds nothing back.
    playing?.draw(100);
    expect(Number(card.style.opacity)).toBeLessThan(1);
    expect(card.style.translate).toBe("");
    // Entrance 0–400, the press at 500, its slide 600–800.
    playing?.draw(700);
    expect(card.style.opacity).toBe("1");
    expect(card.style.translate).toBe("20px 0px");
    playing?.draw(300);
    expect(card.style.translate).toBe("");
    playing?.stop();
    expect(card.style.opacity).toBe("");
  });

  it("draws a page on every frame it is drawn in", () => {
    const card = drawCard(frameHost());
    const host = document.createElement("div");
    host.setAttribute("data-ed-frame-host", "player");
    document.body.append(host);
    const copy = drawCard(host.attachShadow({ mode: "open" }));
    const playing = playSaved((p) => [p, "player"]);

    playing?.draw(700);
    expect([card.style.translate, copy.style.translate]).toEqual([
      "20px 0px",
      "20px 0px",
    ]);
    playing?.stop();
  });
});

describe("an element several parts of a run move", () => {
  /** A frame drawing `ids`, each an element of its own. */
  const drawAll = (ids: readonly string[]) => {
    const root = frameHost();
    return ids.map((id) => {
      const el = document.createElement("div");
      el.setAttribute("data-ed-node", id);
      root.append(el);
      return el;
    });
  };

  const linear = (duration: number) =>
    ({ curve: [0, 0, 1, 1], duration, type: "ease" }) as const;

  it("stays at rest before a press that moves it alone, while the entrance plays", () => {
    // The heading enters; the card moves only when "buy" is pressed, 100 ms after the entrance.
    const root: DesignNode = {
      children: [
        {
          animation: { from: { opacity: 0 }, transition: linear(400) },
          children: [],
          id: "head",
          type: "group",
        },
        {
          animation: {
            from: { opacity: 0 },
            on: { press: "buy" },
            transition: linear(200),
          },
          children: [],
          id: "card",
          type: "group",
        },
        { children: [], id: "buy", type: "group" },
      ],
      id: "root",
      type: "page",
    };
    const [, card] = drawAll(["head", "card"]);
    const run = runOf(savedOf("s"), () => root, {
      pageOfLink: () => null,
      saved: () => ({ presses: [{ after: 100, node: "buy" }], start: FRAME }),
    });
    const playing = run
      ? playRun(
          run,
          (p) => [p],
          () => root
        )
      : null;

    playing?.draw(200);
    expect(card?.style.opacity).toBe("");
    // The press at 500: its fade from 0 plays.
    playing?.draw(500);
    expect(card?.style.opacity).toBe("0");
    playing?.stop();
  });

  it("keeps a field with the entrance until a press's track on it starts, after its delay", () => {
    const root: DesignNode = {
      children: [
        {
          animation: [
            { from: { opacity: 0 }, transition: linear(1000) },
            {
              delay: 500,
              on: { press: "buy" },
              to: { opacity: 0.2 },
              transition: linear(100),
            },
          ],
          children: [],
          id: "card",
          type: "group",
        },
      ],
      id: "root",
      type: "page",
    };
    const [card] = drawAll(["card"]);
    // As the presentation plays it: the entrance from 0, a press at 100 over it.
    const tracks = tracksOf(root);
    const run: Run = {
      animation: { kind: "entrance", page: FRAME },
      length: 1000,
      pages: [FRAME],
      presses: [],
      segments: [
        {
          kind: "page",
          length: 1000,
          on: ENTERING,
          page: FRAME,
          start: 0,
          tracks: tracks.filter((t) => t.trigger.kind === "enter"),
        },
        {
          kind: "page",
          length: 600,
          on: { kind: "press", node: "buy" },
          page: FRAME,
          start: 100,
          tracks: tracks.filter((t) => t.trigger.kind === "press"),
        },
      ],
    };
    const playing = playRun(
      run,
      (p) => [p],
      () => root
    );

    playing?.draw(300);
    expect(Number(card?.style.opacity)).toBeCloseTo(0.3);
    playing?.draw(700);
    expect(Number(card?.style.opacity)).toBeCloseTo(0.2);
    playing?.stop();
  });

  it("counts from its words at rest when scrubbed back past a press that changed them", () => {
    const root: DesignNode = {
      children: [
        {
          animation: [
            { from: { count: 0 }, transition: linear(1000) },
            {
              on: { press: "buy" },
              to: { text: "Done" },
              transition: linear(100),
            },
          ],
          id: "score",
          role: "paragraph",
          text: "1,280 pts",
          type: "text",
        },
        { children: [], id: "buy", type: "group" },
      ],
      id: "root",
      type: "page",
    };
    const [score] = drawAll(["score"]);
    if (score) {
      score.textContent = "1,280 pts";
    }
    const run = runOf(savedOf("s"), () => root, {
      pageOfLink: () => null,
      saved: () => ({ presses: [{ node: "buy" }], start: FRAME }),
    });
    const playing = run
      ? playRun(
          run,
          (p) => [p],
          () => root
        )
      : null;

    playing?.draw(1200);
    expect(score?.textContent).toBe("Done");
    playing?.draw(500);
    expect(score?.textContent).toBe("640 pts");
    playing?.stop();
    expect(score?.textContent).toBe("1,280 pts");
  });

  it("is at rest again once its page is entered again, though only a press moved it", () => {
    const AWAY = "main/away.page.json";
    const home: DesignNode = {
      children: [
        {
          animation: { from: { opacity: 0 }, transition: linear(200) },
          children: [],
          id: "head",
          type: "group",
        },
        {
          animation: {
            on: { press: "nudge" },
            to: { x: 40 },
            transition: linear(100),
          },
          children: [],
          id: "card",
          type: "group",
        },
        { children: [], id: "nudge", type: "group" },
        { children: [], id: "go", link: AWAY, type: "group" },
      ],
      id: "root",
      type: "page",
    };
    const away: DesignNode = {
      children: [{ children: [], id: "back", link: FRAME, type: "group" }],
      id: "away",
      type: "page",
    };
    const [, card] = drawAll(["head", "card"]);
    const rootOf = (p: string) => (p === FRAME ? home : away);
    const run = runOf(savedOf("s"), rootOf, {
      pageOfLink: (_from, link) => link,
      saved: () => ({
        presses: [
          { node: "nudge" },
          { after: 500, node: "go" },
          { node: "back" },
        ],
        start: FRAME,
      }),
    });
    const playing = run ? playRun(run, (p) => [p], rootOf) : null;

    // Entrance 0–200, the nudge 200–300, away at 800: the card at 40 meanwhile.
    playing?.draw(500);
    expect(card?.style.translate).toBe("40px 0px");
    // Away and back: home entered again, its entrance played anew.
    playing?.draw(run?.length ?? 0);
    expect(card?.style.translate).toBe("");
    playing?.stop();
  });
});

describe("an element a Stage dims", () => {
  it("is measured for its code at its own opacity, not the Stage's dimming", () => {
    const root = frameHost();
    root.adoptedStyleSheets = frameSheets(
      frameSheet('[data-ed-node="card"]{opacity:0.3!important}')
    );
    const card = drawCard(root);
    expect(getComputedStyle(card).opacity).toBe("0.3");
    const [node] = (page.children ?? []) as DesignNode[];

    const { resolved } = measuredOf(FRAME, "card", node as DesignNode);

    expect(resolved[0]?.fields.opacity?.values).toEqual([0, 1]);
    expect(getComputedStyle(card).opacity).toBe("0.3");
  });
});
