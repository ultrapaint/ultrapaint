// @vitest-environment happy-dom
import type { Page } from "@ultrapaint/contracts/pages";
import type { RoundFinding } from "@ultrapaint/contracts/threads";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ReviewItem } from "../lib/design-run.ts";
import { useProject } from "../state/project.ts";
import { Rounds } from "./thread-review.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const finding = (
  title: string,
  more: Partial<RoundFinding> = {}
): RoundFinding => ({
  category: "layout",
  fix: "Set them apart",
  problem: "They touch",
  reviewer: "m0",
  severity: "minor",
  title,
  where: "Files list",
  ...more,
});

/** A round the designer answered, declining the findings given. */
const round = (findings: readonly RoundFinding[]): ReviewItem => ({
  at: 1,
  findings,
  fixed: 0,
  id: "r1",
  kind: "review",
  maxRounds: 6,
  reviewers: [],
  round: 1,
});

describe("a review round's declined findings", () => {
  let host: HTMLElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const lines = () =>
    [...host.querySelectorAll("li li")].map((li) => li.textContent);

  it("mark a check's finding as a check's", () => {
    act(() =>
      root.render(
        <Rounds
          rounds={[
            round([
              finding("Rows touching", {
                check: "touching-rows",
                declined: "The list is one card on purpose",
                reviewer: "check",
              }),
            ]),
          ]}
        />
      )
    );
    expect(lines()).toEqual([
      "Rows touchingDeclined check: The list is one card on purpose",
    ]);
  });

  it("say who decided a reviewer's finding: the agent, or the person it asked (ADR 0157)", () => {
    act(() =>
      root.render(
        <Rounds
          rounds={[
            round([
              finding("Header too loud", { declined: "The brief asks" }),
              finding("Sidebar too wide", {
                decidedBy: "person",
                declined: "The tables need it",
              }),
            ]),
          ]}
        />
      )
    );
    expect(lines()).toEqual([
      "Header too loudDeclined by the agent: The brief asks",
      "Sidebar too wideDeclined by you: The tables need it",
    ]);
  });

  it("say a check's finding declined in an earlier round, carried into this one, is held back since", () => {
    act(() =>
      root.render(
        <Rounds
          rounds={[
            round([
              finding("Hand-set spacing 13px on Card", {
                carried: true,
                check: "off-system",
                declined: "The card's own inset",
                reviewer: "check",
              }),
            ]),
          ]}
        />
      )
    );
    expect(lines()).toEqual([
      "Hand-set spacing 13px on CardDeclined check in an earlier round: The card's own inset",
    ]);
    // Not this round's answer: the round counts no decline of its own.
    expect(host.textContent).toContain("Nothing to fix");
  });
});

describe("a review round's pages (ADR 0171)", () => {
  let host: HTMLElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    useProject.setState({
      pages: [
        { file: "designs/home.page.json", name: "Home" } as Page,
        { file: "designs/about.page.json", name: "About" } as Page,
      ],
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    useProject.setState({ pages: [] });
  });

  it("names the pages a round looked at, one gone since by its file", () => {
    act(() =>
      root.render(
        <Rounds
          rounds={[
            {
              ...round([]),
              pages: [
                "designs/home.page.json",
                "designs/old/pricing-table.page.json",
              ],
            },
          ]}
        />
      )
    );
    expect(host.textContent).toContain("Looked at Home, Pricing table");
  });

  it("names none for a round stored before it kept its pages", () => {
    act(() => root.render(<Rounds rounds={[round([])]} />));
    expect(host.textContent).not.toContain("Looked at");
  });
});

describe("a round that reviewed pages without their pictures (UP-221)", () => {
  let host: HTMLElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    useProject.setState({
      pages: [{ file: "designs/home.page.json", name: "Home" } as Page],
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    useProject.setState({ pages: [] });
  });

  it("says how many under the reviewers, opening to each page and why", () => {
    act(() =>
      root.render(
        <Rounds
          rounds={[
            {
              ...round([]),
              withoutPictures: [
                {
                  file: "designs/home.page.json",
                  why: "no editor was open to draw it.",
                },
                {
                  file: "designs/pricing-table.page.json",
                  why: "the editor couldn't draw it.",
                },
              ],
            },
          ]}
        />
      )
    );
    const note = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Reviewed without pictures: 2 pages")
    );
    expect(note).toBeDefined();
    expect(host.textContent).not.toContain("no editor was open");
    act(() => note?.click());
    expect(
      [...host.querySelectorAll("li li")].map((li) => li.textContent)
    ).toEqual([
      "Home: no editor was open to draw it.",
      "Pricing table: the editor couldn't draw it.",
    ]);
  });

  it("says nothing of pictures when every page had its own", () => {
    act(() => root.render(<Rounds rounds={[round([])]} />));
    expect(host.textContent).not.toContain("without");
  });
});

describe("a review model's line", () => {
  let host: HTMLElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("names the pages a part of its review left unreviewed, under its score (UP-249)", () => {
    const why =
      "Didn't review /pricing, /about: It didn't answer in 5 minutes.";
    act(() =>
      root.render(
        <Rounds
          rounds={[
            {
              ...round([]),
              reviewers: [
                {
                  findings: 2,
                  key: "opus",
                  name: "Opus",
                  score: 82,
                  status: "done",
                  unreviewed: why,
                },
              ],
            },
          ]}
        />
      )
    );
    expect(host.textContent).toContain("2 findings");
    expect(host.textContent).toContain("82");
    expect(host.textContent).toContain(why);
  });
});
