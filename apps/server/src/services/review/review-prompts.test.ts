import { describe, expect, it } from "@effect/vitest";
import type { RoundFinding } from "@ultrapaint/contracts/threads";
import {
  findingsPrompt,
  type PageView,
  REVIEWER_ROLE,
  reviewerPrompt,
  type SecondLook,
} from "./review-prompts.ts";
import type { RequestPrompt } from "./review-rounds.ts";

/** The skill's rules, which these prompts carry as they are. */
const RULES = "The design skill's rules.";

/** What the reviewer's prompt says the person asked. */
const askedBlock = (request: readonly RequestPrompt[]) => {
  const block = reviewerPrompt(RULES, request, [], "").find(
    (b) => b.type === "text" && b.text.startsWith("## What the person asked")
  );
  return block?.type === "text" ? block.text : "";
};

const LEFT_OUT = /\(The \d+ oldest of what they said are left out\.\)/;
const THIS_TURN = / turn="this">/g;
const ANSWERS = "Answers to your questions:\n1. Which plan? — Pro [pro]";

const prompt = (text: string): RequestPrompt => ({ answers: false, text });

describe("what a review model is asked for (UP-223)", () => {
  it("is every blocker and major, at most three minors a page and no nits", () => {
    expect(REVIEWER_ROLE).toContain(
      "Give every blocker and major you find, and at most three minors a page, the worst: leave out nits and the other minors."
    );
    expect(REVIEWER_ROLE).toContain(
      "`severity`: `blocker`, `major` or `minor`"
    );
    expect(REVIEWER_ROLE).not.toContain("`nit`");
  });
});

describe("what a review model is told the person asked", () => {
  it("is the one prompt, as it always was, in a thread of one", () => {
    expect(askedBlock([prompt("A calm settings page ")])).toBe(
      "## What the person asked\n\n<request>\nA calm settings page\n</request>"
    );
  });

  it("is every prompt oldest first, the earlier still holding unless a later one changes them", () => {
    const said = askedBlock([
      prompt("A settings page for a team"),
      prompt("Focus only on the layout, leave the content empty"),
    ]);
    expect(said.indexOf("A settings page for a team")).toBeGreaterThan(-1);
    expect(said.indexOf("A settings page for a team")).toBeLessThan(
      said.indexOf("Focus only on the layout")
    );
    expect(said).toContain(
      "A later prompt changes an earlier one where the two differ, and the rest of the earlier ones still hold."
    );
  });

  it("marks their answers, and the newest prompt as this turn's", () => {
    const said = askedBlock([
      prompt("A settings page for a team"),
      { answers: true, text: ANSWERS },
      prompt("ask me again the declined questions"),
      { answers: true, inTurn: true, text: ANSWERS },
    ]);
    expect(said).toContain(`<answers>\n${ANSWERS}\n</answers>`);
    expect(said).toContain(
      '<prompt turn="this">\nask me again the declined questions\n</prompt>'
    );
    expect(said.match(THIS_TURN)).toHaveLength(1);
  });

  it("says how many of the oldest were left out", () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      prompt(`${i} ${"word ".repeat(80)}`)
    );
    expect(askedBlock([...many, prompt("the newest")])).toMatch(LEFT_OUT);
  });
});

/** What a second look is told of the first (UP-224). */
const secondLookBlock = (look: SecondLook) => {
  const block = reviewerPrompt(RULES, [], [], "", look).find(
    (b) => b.type === "text" && b.text.startsWith("## This is a second look")
  );
  return block?.type === "text" ? block.text : "";
};

const roundFinding = (title: string, declined?: string): RoundFinding => ({
  category: "spacing",
  fix: "Use the 16px step.",
  problem: "The gap is uneven.",
  reviewer: "scripted:fast",
  severity: "major",
  title,
  where: "the groups",
  ...(declined !== undefined && { declined }),
});

describe("what a second look is told of the first (UP-224)", () => {
  it("says a first look found nothing to send, naming no other model", () => {
    const said = secondLookBlock({ declined: [], open: [] });
    expect(said).toContain(
      "A first look found nothing the designer had to fix. Give back only blockers."
    );
    expect(said).not.toContain("Another review model");
  });

  it("lists each decline with its reason, after the fixed ones and numbered on from them", () => {
    const said = secondLookBlock({
      declined: [roundFinding("Uneven gap", "the grid sets that gap")],
      open: [roundFinding("Loud title")],
    });
    expect(said).toContain(
      "1. **Loud title** (the groups): The gap is uneven."
    );
    expect(said).toContain(
      "It declined these, each with its reason:\n\n2. **Uneven gap** (the groups): The gap is uneven. Declined: the grid sets that gap"
    );
    expect(said).toContain(
      "Give back a declined one only as a blocker, with its title as written above and, in its `problem`, why the reason doesn't hold."
    );
    expect(said).not.toContain("found nothing");
  });

  it("asks for a major what the designer changed caused, naming the element, and never when a first look sent nothing", () => {
    const caused = "any new major that what the designer just changed caused";
    for (const look of [
      { declined: [], open: [roundFinding("Loud title")] },
      { declined: [roundFinding("Uneven gap", "the grid")], open: [] },
    ]) {
      const said = secondLookBlock(look);
      expect(said).toContain(caused);
      expect(said).toContain("`causedBy`, the id of the changed element");
    }
    expect(secondLookBlock({ declined: [], open: [] })).not.toContain(caused);
    // A part whose pages have none of the findings answered (UP-249) isn't a closing round.
    const part = secondLookBlock({ answered: true, declined: [], open: [] });
    expect(part).toContain(caused);
    expect(part).not.toContain("found nothing");
  });

  it("says when the user kept a decline, as the designer wrote it", () => {
    const said = secondLookBlock({
      declined: [
        {
          ...roundFinding("Loud title", "they want it loud"),
          decidedBy: "person",
        },
      ],
      open: [],
    });
    expect(said).toContain(
      "The designer was sent these findings and declined each, with its reason:\n\n1. **Loud title** (the groups): The gap is uneven. Declined by the user: they want it loud"
    );
    expect(said).toContain(
      "why the reason doesn't hold. Give back any new blocker too, and"
    );
  });
});

describe("what a review model is told the designer just changed (ADR 0020)", () => {
  const page: PageView = {
    document: "{}",
    file: "designs/home.page.json",
    picture: { kind: "none", why: "no editor was open to draw it." },
    touched: [
      { how: "changed", id: "t_1", label: "Title", type: "text" },
      {
        from: { id: "c_2", label: "List", type: "column" },
        how: "removed",
        id: "c_4",
        label: "Old row",
        type: "row",
      },
    ],
  };
  const pageText = (look?: SecondLook) =>
    reviewerPrompt(RULES, [], [page], "", look)
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .find((t) => t.startsWith("## The page")) ?? "";

  it("names the nodes on a first look, and asks a finding outside them only for a blocker", () => {
    expect(pageText()).toContain(
      'What the designer just changed on it:\n- changed text "Title" (t_1)\n- removed row "Old row" (c_4) from column "List" (c_2)\n\nJudge these. The rest of the page is there as their context: give a finding on it only if it is a blocker.'
    );
  });

  it("names them on a second look, which keeps its own rules", () => {
    const said = pageText({ declined: [], open: [] });
    expect(said).toContain('- changed text "Title" (t_1)');
    expect(said).not.toContain("Judge these.");
  });

  it("says nothing of it on a page looked at whole", () => {
    const { touched: _, ...whole } = page;
    const said = reviewerPrompt(RULES, [], [whole], "")
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("\n");
    expect(said).not.toContain("just changed");
  });
});

describe("what a review model is told was fixed before (ADR 0020)", () => {
  const fixed: RoundFinding = {
    category: "spacing",
    fix: "Use the 16px step.",
    problem: "",
    reviewer: "m0",
    severity: "major",
    title: "Uneven gap",
    where: "the header",
  };
  const fixedBlock = (before: readonly RoundFinding[]) =>
    reviewerPrompt(RULES, [], [], "", undefined, before)
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .find((t) => t.startsWith("## Fixed before"));

  it("lists each fix asked for before and asks that none is undone", () => {
    expect(fixedBlock([fixed])).toBe(
      "## Fixed before\n\nEarlier in this thread the designer was asked for these fixes on these pages, and made them. Don't ask to undo any of them.\n\n- **Uneven gap** (the header): Use the 16px step."
    );
  });

  it("is left out when there is none", () => {
    expect(fixedBlock([])).toBeUndefined();
  });
});

describe("a page with no picture (UP-221)", () => {
  const home: PageView = {
    document: "{}",
    file: "designs/home.page.json",
    picture: { kind: "none", why: "no editor was open to draw it." },
    route: "/",
  };
  const drawn: PageView = {
    document: "{}",
    file: "designs/files.page.json",
    picture: { data: "iVBOR", kind: "png" },
    route: "/files",
  };
  const pageText = (page: PageView) =>
    reviewerPrompt(RULES, [], [page], "")
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .find((t) => t.startsWith("## The page")) ?? "";

  it("is judged on what its document shows for certain, and how it looks at most as minor", () => {
    const said = pageText(home);
    expect(said).toContain(
      "There is no picture of it: no editor was open to draw it. Review it from its document, on what the document shows for certain"
    );
    expect(said).toContain("`spacing`");
    expect(said).toContain("`picture` as `minor` at most.");
    expect(said).not.toContain("`states`");
    expect(pageText(drawn)).not.toContain("minor");
  });

  const finding: RoundFinding = {
    category: "states",
    fix: "Add its error.",
    problem: "The load has no error.",
    reviewer: "m0",
    severity: "major",
    title: "No error",
    where: "the list",
  };

  it("is named to the designer as reviewed from its document alone", () => {
    expect(findingsPrompt([home, drawn], [finding], [], "ask_user")).toContain(
      "The review models had no picture of / (designs/home.page.json) and judged it from its document alone: weigh their findings on it knowing they never saw it."
    );
  });

  it("is not named when every page had its picture", () => {
    expect(findingsPrompt([drawn], [finding], [], "ask_user")).not.toContain(
      "no picture"
    );
  });
});
