/**
 * The editor page's first frame (`index.html`), drawn before its code arrives (ADR 0099): in the
 * desktop app it carries on the splash the app's own page showed, its steps, bar and Cancel
 * included, so nothing goes from the screen while the editor's code loads.
 */
import { readFileSync } from "node:fs";
import {
  type Opening,
  openingSteps,
  reachStep,
} from "@ultrapaint/contracts/opening";
import { Window } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";

const PAGE = readFileSync(new URL("../index.html", import.meta.url), "utf8");

const windows: Window[] = [];
afterEach(() =>
  Promise.all(windows.splice(0).map((window) => window.happyDOM.close()))
);

const SPACES = /\s+/g;
/** The step at work's time, which runs on from when it began. */
const READING_NOW = /^Reading the project 0\.\d s$/;

/** The page as its first frame draws it, with the shell's opening, if any, and what it is told. */
const firstFrame = (opening: Opening | null) => {
  const stops: string[] = [];
  const window = new Window({
    settings: {
      disableCSSFileLoading: true,
      // The page's own scripts, the first frame's, run; its module (the editor's code) is not
      // fetched, as it has not arrived yet.
      disableJavaScriptFileLoading: true,
      enableJavaScriptEvaluation: true,
      suppressInsecureJavaScriptEnvironmentWarning: true,
    },
    url: "http://localhost/",
  });
  windows.push(window);
  Object.assign(window, {
    ultrapaintPlatform: {
      opening: { current: () => opening },
      projects: {
        stopOpening: () => {
          stops.push("stop");
          return Promise.resolve();
        },
      },
    },
  });
  window.document.write(PAGE);
  const { document } = window;
  const text = (selector: string) =>
    [...document.querySelectorAll(selector)].map((e) =>
      e.textContent.replace(SPACES, " ").trim()
    );
  /** Each step as it reads: its label, then its time when it shows one. */
  const steps = () =>
    [...document.querySelectorAll(".splash ol li")].map((li) =>
      [...li.querySelectorAll("span")]
        .map((span) => span.textContent)
        .filter(Boolean)
        .join(" ")
    );
  return { document, steps, stops, text, window };
};

const now = Date.now();
/** A local project's opening as the shell holds it when the editor's page loads. */
const bikeShop: Opening = reachStep(
  reachStep(
    {
      estimate: 5000,
      log: [],
      name: "bike-shop",
      remote: false,
      since: now - 1500,
      steps: openingSteps("local"),
      where: "~/Code/bike-shop",
    },
    "server",
    now - 1500
  ),
  "project",
  now - 300
);

describe("the editor page's first frame", () => {
  it("draws the shell's opening whole: the project, its steps with their times, the bar and Cancel", () => {
    const { steps, text } = firstFrame(bikeShop);
    expect(text(".splash h1")).toEqual(["Opening bike-shop"]);
    expect(text(".splash header p")).toEqual(["~/Code/bike-shop"]);
    expect(steps()).toEqual([
      "Starting the server 1.2 s",
      expect.stringMatching(READING_NOW),
      "Drawing the canvas",
    ]);
    expect(text(".splash .bar-line")).toEqual(["About 3 s left"]);
    expect(text(".splash footer button")).toEqual(["Cancel"]);
  });

  it("marks the step at work as React's splash does", () => {
    const { document } = firstFrame(bikeShop);
    const states = [...document.querySelectorAll(".splash ol li")].map((li) =>
      li.getAttribute("data-state")
    );
    expect(states).toEqual(["done", "now", "next"]);
  });

  it("stops the opening from Cancel and Escape, as React's splash does", () => {
    const { document, stops, window } = firstFrame(bikeShop);
    document
      .querySelector(".splash footer button")
      ?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    document.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        bubbles: true,
        key: "Escape",
      })
    );
    expect(stops).toEqual(["stop", "stop"]);
  });

  it("offers the log's toggle for a project on another machine", () => {
    const { text } = firstFrame({
      ...reachStep(
        {
          log: [],
          name: "shop",
          remote: true,
          since: now,
          steps: openingSteps("ssh", "naf-mini"),
          where: "naf-mini:~/shop",
        },
        "editor",
        now
      ),
    });
    expect(text(".splash footer button")).toEqual(["Show log", "Cancel"]);
    // No estimate on a first open: no bar.
    expect(text(".splash .bar-line")).toEqual([]);
  });

  it("is the header alone in a browser, where the editor's own open has no steps to carry", () => {
    const { steps, text } = firstFrame(null);
    expect(text(".splash h1")).toEqual(["Opening the editor"]);
    expect(steps()).toEqual([]);
    expect(text(".splash footer button")).toEqual([]);
  });
});
