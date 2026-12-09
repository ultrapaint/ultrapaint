// @vitest-environment happy-dom
import {
  type Opening,
  openingSteps,
  reachStep,
} from "@ultrapaint/contracts/opening";
import { afterEach, describe, expect, it } from "vitest";
import {
  browserOpening,
  editorTimes,
  isOwnOpening,
  keepOpeningHere,
  LAST_OPENING_KEY,
  withEditorSteps,
} from "./editor-opening.ts";

afterEach(() => localStorage.clear());

/** A local project the shell opened: its server took 500 ms, the editor's steps begin at 1500. */
const fromShell = (): Opening => {
  let opening: Opening = {
    log: [],
    name: "bike-shop",
    remote: false,
    since: 1000,
    steps: openingSteps("local"),
    where: "~/Code/bike-shop",
  };
  opening = reachStep(opening, "server", 1000);
  return reachStep(opening, "project", 1500);
};

describe("the editor's steps of an open", () => {
  it("finish the shell's, timed from where it left off", () => {
    const opening = withEditorSteps(fromShell(), {
      editor: 1600,
      project: 1800,
    });
    expect(opening.steps.map((s) => [s.id, s.state, s.ms])).toEqual([
      ["server", "done", 500],
      // The editor's code counts in the step after it, which this open does not list.
      ["project", "done", 300],
      ["canvas", "now", undefined],
    ]);
    expect(opening.steps[2]?.since).toBe(1800);
    expect(
      editorTimes(withEditorSteps(fromShell(), { canvas: 2000, project: 1800 }))
    ).toEqual({ canvas: 200, project: 300 });
  });

  it("leave the shell's opening as it says until its own steps are done, on the app's own editor told its server later", () => {
    const serverUp: Opening = reachStep(
      {
        log: [],
        name: "bike-shop",
        remote: false,
        since: 1000,
        steps: openingSteps("local"),
        where: "~/Code/bike-shop",
      },
      "server",
      1000
    );
    // The page's code was in at 1100, long before the server was up.
    expect(withEditorSteps(serverUp, { editor: 1100 })).toBe(serverUp);
    const failed = { ...fromShell(), problem: { reason: "It stopped." } };
    expect(withEditorSteps(failed, { editor: 1100 })).toBe(failed);
    // Up at 1500: what the page reached before takes no time.
    const opening = withEditorSteps(fromShell(), {
      editor: 1100,
      project: 1300,
    });
    expect(opening.steps.map((s) => [s.id, s.state, s.ms])).toEqual([
      ["server", "done", 500],
      ["project", "done", 0],
      ["canvas", "now", undefined],
    ]);
    expect(opening.steps[2]?.since).toBe(1500);
  });

  it("are the whole open in a browser, its estimate the last one here", () => {
    expect(browserOpening({ name: "", since: 0, where: "" }).estimate).toBe(
      undefined
    );
    keepOpeningHere({ canvas: 300, editor: 400, project: 200 });
    const here = browserOpening({ name: "bike-shop", since: 0, where: "" });
    expect(here.estimate).toBe(900);
    expect(withEditorSteps(here, {}).steps.map((s) => s.state)).toEqual([
      "now",
      "next",
      "next",
    ]);
  });

  it("have no estimate when what the browser kept is unreadable", () => {
    localStorage.setItem(LAST_OPENING_KEY, "{not json");
    expect(browserOpening({ name: "", since: 0, where: "" }).estimate).toBe(
      undefined
    );
  });
});

describe("the opening an editor page finishes", () => {
  const page = { began: 1000, starting: true, waited: false };

  it("is the shell's that began before the page did", () => {
    expect(isOwnOpening({ ...fromShell(), since: 990 }, page)).toBe(true);
    // Begun after it: a project opening from this editor.
    expect(isOwnOpening({ ...fromShell(), since: 1010 }, page)).toBe(false);
  });

  it("is any the shell shows while a page that waited for its server starts (ADR 0005)", () => {
    // Loaded as the opening began, a moment before it on the page's clock, or begun again.
    const waited = { ...page, waited: true };
    expect(isOwnOpening({ ...fromShell(), since: 1055 }, waited)).toBe(true);
    expect(
      isOwnOpening(
        { ...fromShell(), since: 9000 },
        { ...waited, starting: false }
      )
    ).toBe(false);
  });
});
