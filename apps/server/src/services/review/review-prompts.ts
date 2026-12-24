/**
 * What the review loop says (ADR 0020): to a review model, its role, the skill's rules (ADR 0020),
 * what the product chose (its DESIGN.md and components, ADR 0020), the person's request (what they
 * said since the brief, ADR 0020) and the pages as it is shown them; to the designer, a round's
 * findings to fix or decline. How a review judges is the skill's (its review job and
 * `references/review.md`, ADR 0020), told to a review model as its rules (`toldRules`).
 */
import type { ContentBlock } from "@ultrapaint/acp/acp-agent";
import {
  CATEGORIES,
  REVIEW_TABLE_FILE,
  toldRules,
  VISUAL_CATEGORIES,
} from "@ultrapaint/contracts/review";
import type { RoundFinding } from "@ultrapaint/contracts/threads";
import type { TouchedNode } from "@ultrapaint/design-document/diff";
import type { DesignSkillContent } from "../../skills/index.ts";
import type { PageChecks } from "./check-findings.ts";
import {
  isWithoutPicture,
  newestPromptOf,
  type RequestPrompt,
  type ReviewedPage,
  shownRequest,
} from "./review-rounds.ts";

/** A view of a page in a theme of its own, as the editor draws it (PNG, base64). */
export interface ThemeView {
  readonly data: string;
  readonly theme: string;
  readonly width: number;
}

/** A page as a review model is shown it. */
export interface PageView {
  /**
   * What the checks measured on it, for the designer: never shown to a review model (ADR 0020).
   * None when it wasn't read.
   */
  readonly checks?: PageChecks | undefined;
  /** Its design document, compact JSON. */
  readonly document: string;
  readonly file: string;
  /** What the canvas calls it (`Page.name`), as the checks' findings name it: the editor lists it. */
  readonly name?: string | undefined;
  /** Its picture as the editor draws it (PNG, base64), or why there is none. */
  readonly picture:
    | { readonly data: string; readonly kind: "png" }
    | { readonly kind: "none"; readonly why: string };
  readonly route?: string | undefined;
  /** Its views in a theme of their own, each drawn in it at its width (ADR 0011). */
  readonly themeViews?: readonly ThemeView[] | undefined;
  /**
   * The nodes the turns the round covers touched on it (ADR 0020), what the review judges; none
   * when it judges the whole page: one the turns made, or with no before.
   */
  readonly touched?: readonly TouchedNode[] | undefined;
}

/**
 * The review role: a fresh designer that only looks, and the answer it gives. How it judges (what
 * first, the request's scope, one finding per problem, the severities and the sign-off) is the
 * skill's review job and `references/review.md`, told after it (ADR 0020): the role keeps what is
 * the editor's, its sandbox, its pages and its answer, which holds every blocker and major and at
 * most three minors a page, no nits (ADR 0020).
 */
export const REVIEWER_ROLE = `You review a design with Ultrapaint's design skill: you are a fresh designer seeing it for the first time. You only look. The repository is read-only to you and every file, terminal and permission you ask for is refused: read what you are given here, and change nothing. The designer makes the fixes.

Review it as the skill's review job below says, by its rules and its review: what to judge first, within the person's request and its scope, one finding per problem, each with its severity, and whether each page is done. Give every blocker and major you find, and at most three minors a page, the worst: leave out nits and the other minors. The pages are often one screen in its states (empty, loading, an error): a problem they share is one finding, given on the first page that has it, its \`where\` naming the others. When they are steps of one journey, judge the journey too, as the person would go through them (ADR 0022): a step that does not follow from the last, one thing named or placed two ways, a missing state or way back between two pages. Such a finding goes on the page where the journey breaks.

What the product's DESIGN.md decides, given below when it has one, is the product's choice and not a finding, unless it fails accessibility (a text's contrast, a target's size). A finding against DESIGN.md, or that holds DESIGN.md itself wrong, quotes the line it goes against, so the designer can tell a product choice from a mistake. Its beliefs (Overview's Beliefs, each "X over Y") decide wherever the rules leave two good choices: a page that takes the Y where nothing forces it is a finding, quoting the belief.

Answer with one fenced \`\`\`json block, and nothing after it:

\`\`\`json
{ "pages": [ { "page": "<the page's file, as named below>", "findings": [ … ], "reached": [ … ], "signOff": { "done": false, "left": "…" } } ] }
\`\`\`

- \`findings\`, each with:
  - \`title\` (a few words), \`where\` (the element), \`problem\` (what is wrong, in one or two sentences) and \`fix\`;
  - \`category\`: the concern it falls under, one of ${CATEGORIES.map((c) => `\`${c}\``).join(", ")} (\`picture\` for how it keeps to a picture it was given);
  - \`severity\`: \`blocker\`, \`major\` or \`minor\`, as the skill's review defines them;
  - \`rule\`: the skill's rule it breaks, as its file and the rule's words (\`references/states.md › every load has its error\`), or empty when the skill has no rule for it.
- \`reached\`: the categories the page has besides hierarchy, restraint, layout, spacing, typography and color (icons → \`iconography\`, words → \`content\`, a loading or empty state → \`states\`, …): what it is scored on.
- \`signOff\`: \`done\` true when the page is done for what the person asked, as the skill's review says, and then \`left\` is empty; else \`done\` false and \`left\` saying in a sentence what has to change first.`;

/**
 * The skill's rules, told to a review model after its role (ADR 0020): it opens no file, so what
 * it knows of the skill is what it is told.
 */
export const reviewerRulesOf = (skill: DesignSkillContent) =>
  toldRules(skill.core, skill.files[REVIEW_TABLE_FILE]);

/** The categories of how a page looks, as a review model is told them: `a`, `b` or `c`. */
const VISUAL_LIST = `${VISUAL_CATEGORIES.slice(0, -1)
  .map((c) => `\`${c}\``)
  .join(", ")} or \`${VISUAL_CATEGORIES.at(-1)}\``;

/**
 * What a review model is told of a page the editor drew no picture of (UP-221): judge what the
 * document shows for certain, and how the page looks at most as minor, which is how its answer is
 * read (`withoutPictureFinding`).
 */
const withoutPictureText = (why: string) =>
  `There is no picture of it: ${why} Review it from its document, on what the document shows for certain: its words, its states, which components it uses and how, its controls' labels and the colour values a contrast is computed from. How it looks can't be seen without its picture: give a finding in ${VISUAL_LIST} as \`minor\` at most.`;

/** A page's name as the review says it. */
export const pageName = (page: {
  readonly file: string;
  readonly route?: string | undefined;
}) => (page.route === undefined ? page.file : `${page.route} (${page.file})`);

/**
 * What a second look checks (ADR 0020): the reviewers' findings of the last round the designer
 * answered by fixing them, and those it declined, each with its reason. Both empty after a first
 * look that sent nothing, as the closing round is.
 */
export interface SecondLook {
  /**
   * The designer answered a first look's findings, which may be none of those told here: on
   * another part's pages (UP-249), or a check's, never shown to a review model (ADR 0020).
   */
  readonly answered?: boolean | undefined;
  readonly declined: readonly RoundFinding[];
  readonly open: readonly RoundFinding[];
}

/** A finding as a second look lists it, numbered from `from`. */
const listedFrom = (
  findings: readonly RoundFinding[],
  from: number,
  after: (f: RoundFinding) => string = () => ""
) =>
  findings
    .map(
      (f, i) =>
        `${from + i + 1}. **${f.title}** (${f.where}): ${f.problem}${after(f)}`
    )
    .join("\n");

/** The new majors a second look gives back: those what the designer changed caused (ADR 0020). */
const CAUSED =
  "any new major that what the designer just changed caused, on it or elsewhere: give that one also `causedBy`, the id of the changed element, as listed with its page. A major that was there before is let go.";

/**
 * The second look (ADR 0020), told what is true of the first (UP-224): the findings the designer
 * fixed, to say which are not; those it declined with its reasons, to give one back only as a
 * blocker; and nothing new but a blocker, or a major a fix caused. With neither, a first look found nothing to send, which
 * holds for every model in the round, the first look's own included.
 */
const secondLook = ({ answered, declined, open }: SecondLook): string => {
  const fixed =
    open.length > 0
      ? [
          `The designer was sent these findings and has answered them:\n\n${listedFrom(open, 0)}\n\nFor each, decide whether the design fixes it now. Give back as findings only those not fixed, with their title as written above, any new blocker, and ${CAUSED}`,
        ]
      : [];
  const declines =
    declined.length > 0
      ? [
          `${open.length > 0 ? "It declined these, each with its reason:" : "The designer was sent these findings and declined each, with its reason:"}\n\n${listedFrom(
            declined,
            open.length,
            (f) =>
              ` Declined${f.decidedBy === "person" ? " by the user" : ""}: ${f.declined ?? ""}`
          )}\n\nGive back a declined one only as a blocker, with its title as written above and, in its \`problem\`, why the reason doesn't hold${open.length > 0 ? "." : `. Give back any new blocker too, and ${CAUSED}`}`,
        ]
      : [];
  const told = [...fixed, ...declines];
  const untold =
    answered === true
      ? `The designer has answered a first look's findings, none of them for you to check on these pages. Give back any new blocker, and ${CAUSED}`
      : "A first look found nothing the designer had to fix. Give back only blockers.";
  return `## This is a second look

${
  told.length > 0 ? told.join("\n\n") : untold
} Judge it as the skill's review says of a second look. \`signOff.done\` is true when you give back nothing.`;
};

const nodeOf = (node: Pick<TouchedNode, "id" | "label" | "type">) =>
  `${node.type} ${JSON.stringify(node.label)} (${node.id})`;

/** A touched node as the review is told it: how, what, and where a removed one was. */
const touchedLine = (node: TouchedNode) => {
  if (node.how !== "removed") {
    return `- ${node.how} ${nodeOf(node)}`;
  }
  return node.from === null || node.from === undefined
    ? `- removed ${nodeOf(node)}`
    : `- removed ${nodeOf(node)} from ${nodeOf(node.from)}`;
};

/**
 * What the designer just changed on a page (ADR 0020): its touched nodes; on a first look, judge
 * them, and the rest only for a blocker. A second look keeps its own rules (ADR 0020).
 */
const touchedOn = (
  touched: readonly TouchedNode[] | undefined,
  firstLook: boolean
) =>
  touched === undefined
    ? ""
    : `What the designer just changed on it:\n${touched.map(touchedLine).join("\n")}\n\n${
        firstLook
          ? "Judge these. The rest of the page is there as their context: give a finding on it only if it is a blocker.\n\n"
          : ""
      }`;

/**
 * The fixes asked for before on the round's pages (ADR 0020, `fixedBeforeOf`), which the skill's
 * review says a finding never undoes (ADR 0020).
 */
const fixedBeforeText = (fixed: readonly RoundFinding[]) =>
  `## Fixed before

Earlier in this thread the designer was asked for these fixes on these pages, and made them. Don't ask to undo any of them.

${fixed.map((f) => `- **${f.title}** (${f.where}): ${f.fix}`).join("\n")}`;

/**
 * What the person asked, as a review model is told it (ADR 0020): a thread of one prompt as it
 * always was; else what they said in order, each prompt in a `<prompt>` and their answers to the
 * designer's questions in an `<answers>`, the newest prompt marked as this turn's, and the oldest
 * left out past the cap counted.
 */
const askedOf = (request: readonly RequestPrompt[]): string => {
  const { leftOut, prompts } = shownRequest(request);
  const [only] = prompts;
  if (prompts.length <= 1 && leftOut === 0) {
    return `## What the person asked\n\n<request>\n${only?.text || "(nothing said)"}\n</request>`;
  }
  const newest = newestPromptOf(prompts);
  const tagged = prompts.map((p, i) => {
    const tag = p.answers ? "answers" : "prompt";
    const mark = i === newest ? ' turn="this"' : "";
    return `<${tag}${mark}>\n${p.text}\n</${tag}>`;
  });
  const left =
    leftOut === 0
      ? []
      : [
          leftOut === 1
            ? "(The oldest of what they said is left out.)"
            : `(The ${leftOut} oldest of what they said are left out.)`,
        ];
  return `## What the person asked

What they said in this thread, oldest first: each \`<prompt>\` a prompt of theirs, each \`<answers>\` their answers to the designer's questions, which are theirs to choose. A later prompt changes an earlier one where the two differ, and the rest of the earlier ones still hold. The prompt marked \`turn="this"\` is what this turn was asked to do.

<request>
${[...left, ...tagged].join("\n")}
</request>`;
};

/**
 * What a review model is given: its role, the skill's rules, what the product chose, the request,
 * each page's picture, document and what the designer just changed on it, and the fixes asked
 * for before on them.
 */
export const reviewerPrompt = (
  /** The skill's rules, as a review model is told them (`reviewerRulesOf`). */
  rules: string,
  /** What the person said since the thread's brief, oldest first (`requestOf`). */
  request: readonly RequestPrompt[],
  pages: readonly PageView[],
  /** What the product chose, as it is told it (`toldProductChoices`); empty without a DESIGN.md. */
  productChoices: string,
  /** On a second look, what it checks; absent on a first. */
  look?: SecondLook,
  /** The fixes asked for before on the pages, newest first (`fixedBeforeOf`). */
  fixedBefore: readonly RoundFinding[] = []
): ContentBlock[] => [
  { text: REVIEWER_ROLE, type: "text" },
  { text: rules, type: "text" },
  ...(productChoices === ""
    ? []
    : [{ text: productChoices, type: "text" as const }]),
  { text: askedOf(request), type: "text" },
  ...pages.flatMap((page): ContentBlock[] => [
    {
      text: `## The page ${pageName(page)}\n\n${touchedOn(page.touched, look === undefined)}${
        page.picture.kind === "png"
          ? "Its picture, as the editor draws it:"
          : withoutPictureText(page.picture.why)
      }`,
      type: "text",
    },
    ...(page.picture.kind === "png"
      ? [
          {
            data: page.picture.data,
            mimeType: "image/png",
            type: "image" as const,
          },
        ]
      : []),
    ...(page.themeViews ?? []).flatMap((view): ContentBlock[] => [
      {
        text: `The same page in the ${view.theme} theme, ${view.width}px wide:`,
        type: "text",
      },
      { data: view.data, mimeType: "image/png", type: "image" },
    ]),
    {
      text: `Its design document (\`${page.file}\`):\n\n\`\`\`json\n${page.document}\n\`\`\``,
      type: "text",
    },
  ]),
  ...(fixedBefore.length === 0
    ? []
    : [{ text: fixedBeforeText(fixedBefore), type: "text" as const }]),
  ...(look === undefined
    ? []
    : [{ text: secondLook(look), type: "text" as const }]),
];

/**
 * The pages the review models had no picture of, as the designer is told them (UP-221): none when
 * every page had its picture.
 */
const withoutPicturesLine = (pages: readonly ReviewedPage[]): string[] => {
  const without = pages.filter(isWithoutPicture);
  if (without.length === 0) {
    return [];
  }
  const one = without.length === 1;
  return [
    `The review models had no picture of ${without.map(pageName).join(", ")} and judged ${one ? "it from its document" : "them from their documents"} alone: weigh their findings on ${one ? "it" : "them"} knowing they never saw ${one ? "it" : "them"}.`,
  ];
};

/**
 * A round's findings, as the designer is asked to fix or decline each, with what the review
 * models still want of the pages where it isn't in a finding. The checks' findings come after the
 * reviewers', each marked as a check's (ADR 0020); with none of the reviewers', the review is over
 * and the checks' are all there is. A review model's finding it would decline while it leaves what
 * the finding says is wrong is put to the user first, on `questionTool`, and one the user kept is
 * written as theirs; a check's is never asked (ADR 0020).
 */
export const findingsPrompt = (
  /** Those the editor drew no picture of are named (UP-221). */
  pages: readonly ReviewedPage[],
  findings: readonly RoundFinding[],
  left: readonly string[],
  /** The question tool as the designer knows it (`AgentWays.questionTool`). */
  questionTool: string
) => {
  const listed = findings.map((f, i) =>
    f.check === undefined
      ? `${i + 1}. **${f.title}** (${f.where}; ${f.category}, ${f.severity}): ${f.problem} Fix: ${f.fix}`
      : `${i + 1}. **${f.title}** (${f.where}; a check's, ${f.category}): ${f.problem} Fix: ${f.fix}`
  );
  const named = pages.map(pageName).join(", ");
  const reviewed = findings.some((f) => f.check === undefined);
  const checked = findings.some((f) => f.check !== undefined);
  const one = pages.length === 1;
  // The review models' say is in it: their findings, or what they still want.
  const looked = reviewed || left.length > 0;
  return [
    looked
      ? `The review models looked at ${named}.`
      : `The review of ${named} is over.`,
    ...(looked ? withoutPicturesLine(pages) : []),
    ...(checked
      ? [
          `The checks measured ${one ? "it" : "them"}${reviewed ? " too" : ""}, ${one ? "on the page the editor drew and in its document" : "on the pages the editor drew and in their documents"}: their findings are marked as a check's, with what each measured. A check's finding is minor, and doesn't hold back approval.`,
        ]
      : []),
    ...(listed.length > 0
      ? [
          `Fix each finding below, or decline it when fixing it would go against what was asked${checked ? " or, for a check's, when the design means it" : ""}, with your reason.`,
          listed.join("\n"),
        ]
      : []),
    ...(reviewed
      ? [
          `A review model's finding you would decline is the user's to decide when declining it leaves on the page what the finding says is wrong. Before you end your reply, ask them with ${questionTool}, one question per finding, the worst first and at most four a call: your call first, as "Keep it as it is: <your reason>", then the fix. Fix what they choose to fix, or do what they wrote instead. Decline without asking only what changes nothing they see: a finding the design already meets, or one about something the request ruled out in its own words.${checked ? " A check's finding is never asked: decline it yourself." : ""}`,
        ]
      : []),
    ...(left.length > 0
      ? [
          `They haven't approved it yet:\n${left.map((l) => `- ${l}`).join("\n")}`,
        ]
      : []),
    ...(listed.length > 0
      ? [
          `End your reply with one line for each finding you declined, by its number, and none for those you fixed:\nDeclined: <the finding's number> — <your reason>${
            reviewed
              ? `\nDeclined by the user: <the finding's number> — <the reason>\nThe second for a decline the user kept when you asked. One they didn't answer, or that you couldn't wait on, is the first, and your reply says they haven't answered.`
              : ""
          }`,
        ]
      : []),
  ].join("\n\n");
};
