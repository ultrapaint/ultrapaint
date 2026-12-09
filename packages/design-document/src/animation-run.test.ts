import type { DesignNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { resolveAnimation } from "./animation-pose.ts";
import {
  animationKey,
  animationOfKey,
  entranceOf,
  inRun,
  pagesOfAnimation,
  runOf,
  segmentPoseAt,
  stillIn,
} from "./animation-run.ts";

const fading = (id: string, delay = 0, children: DesignNode[] = []) =>
  ({
    animation: {
      delay,
      from: { opacity: 0 },
      transition: { duration: 300, type: "ease" },
    },
    children,
    id,
    type: "group",
  }) as DesignNode;

const still = (id: string, children: DesignNode[] = []) =>
  ({ children, id, type: "group" }) as DesignNode;

const pageWith = (children: DesignNode[]) =>
  ({ children, id: "root", type: "page" }) as DesignNode;

const HOME = "main/home.page.json";

const home = pageWith([
  still("header", [still("logo"), fading("title", 200)]),
  fading("card"),
  still("footer"),
]);

const docs: Record<string, DesignNode> = { [HOME]: home };
const rootOf = (page: string) => docs[page];

describe("an animation's key", () => {
  it("names a page's entrance, and reads back as it", () => {
    const entrance = entranceOf(HOME);
    expect(animationKey(entrance)).toBe("entrance:main/home.page.json");
    expect(animationOfKey(animationKey(entrance))).toEqual(entrance);
  });

  it("reads nothing from a key of no animation", () => {
    expect(animationOfKey("entrance:")).toBeNull();
    expect(animationOfKey("hover:main/home.page.json")).toBeNull();
    expect(animationOfKey("")).toBeNull();
  });
});

describe("pagesOfAnimation", () => {
  it("is the entrance's one page", () => {
    expect(pagesOfAnimation(entranceOf(HOME))).toEqual([HOME]);
  });
});

describe("runOf an entrance", () => {
  it("plays its page's tracks as one segment from the start, as long as its timeline", () => {
    const run = runOf(entranceOf(HOME), rootOf);
    expect(run?.segments).toHaveLength(1);
    const [segment] = run?.segments ?? [];
    expect(segment).toMatchObject({ kind: "page", page: HOME, start: 0 });
    expect(segment?.tracks.map((t) => t.id)).toEqual(["card", "title"]);
    expect(segment?.length).toBe(500);
    expect(run?.length).toBe(500);
  });

  it("is no run for a page where nothing moves, or a page not read", () => {
    const quiet = pageWith([still("a")]);
    expect(runOf(entranceOf("main/still.page.json"), () => quiet)).toBeNull();
    expect(runOf(entranceOf("main/gone.page.json"), rootOf)).toBeNull();
  });
});

describe("inRun", () => {
  it("places a track in its run from its segment's start", () => {
    const [segment] = runOf(entranceOf(HOME), rootOf)?.segments ?? [];
    const title = segment?.tracks.find((t) => t.id === "title");
    expect(
      segment && title && inRun({ ...segment, start: 1000 }, title)
    ).toEqual({ end: 1500, start: 1200 });
  });
});

describe("segmentPoseAt", () => {
  const run = runOf(entranceOf(HOME), rootOf);
  const [segment] = run?.segments ?? [];
  const resolved = [
    resolveAnimation(
      {
        delay: 200,
        from: { opacity: 0 },
        transition: { curve: [0, 0, 1, 1], duration: 300, type: "ease" },
      },
      0,
      { color: () => undefined, designed: () => undefined }
    ),
  ];

  it("poses an element at the run's time", () => {
    expect(
      segment && segmentPoseAt(segment, resolved, 350).opacity
    ).toBeCloseTo(0.5);
  });

  it("holds it where it starts before the run starts, and at rest once the segment is over", () => {
    expect(segment && segmentPoseAt(segment, resolved, -100).opacity).toBe(0);
    expect(segment && segmentPoseAt(segment, resolved, 10_000).opacity).toBe(1);
  });
});

describe("stillIn", () => {
  it("names the outermost nodes the segment moves nothing of, around what moves", () => {
    const [segment] = runOf(entranceOf(HOME), rootOf)?.segments ?? [];
    expect(segment && stillIn(segment, home)).toEqual(["logo", "footer"]);
  });

  it("leaves alone what is inside a moving node", () => {
    const page = pageWith([fading("card", 0, [still("label")])]);
    const [segment] = runOf(entranceOf("p"), () => page)?.segments ?? [];
    expect(segment && stillIn(segment, page)).toEqual([]);
  });
});
