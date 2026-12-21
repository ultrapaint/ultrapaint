/**
 * The design skill's terms in the editor (ADR 0022): what the briefing says of each capability the
 * skill names, and of the review loop. The briefing tells them, and the skill's compatibility is
 * checked against them, so they live apart from both.
 */
import { FIGMA_REFERENCE } from "../../skills/index.ts";
import { type AgentWays, SKILL_TOOL_TERMS } from "./agent-ways.ts";

/**
 * What a design thread is told of the editor's review loop (ADR 0020), when its turns are
 * reviewed: the design skill's "a reviewer that sends you findings" (ADR 0022), told only then. A
 * decline that leaves what a review model's finding says is wrong is put to the user first, on
 * the question tool as this agent knows it (ADR 0020).
 */
export const reviewAnswered = (
  ways: AgentWays
) => `- When your turn ends, the editor has the user's review models look at what you made and sends
  you their findings: they are the design skill's "a reviewer that sends you findings". Fix each,
  or decline it with its reason. A review model's finding you would decline while it leaves on the
  page what the finding says is wrong goes to ${ways.questionTool} first, one question per finding,
  your call as the first option. End that reply with one line per declined finding, by its
  number: "Declined: <number> — <reason>", or "Declined by the user: <number> — <reason>" for one
  the user kept. The editor runs the review: don't start one of your own.
`;

/**
 * The design skill's terms in this tool. The skill is written for any web interface, so a text
 * style, a token, a breakpoint or a size is said there in the web's words and here in the page
 * model's fields. What an agent may have beyond files and a reply, the skill names once as a
 * capability ("Where you work": a question tool, a view at a width…) and here, in its words, is
 * what the editor gives for each; "another agent" is the agent's own, and the reviewer is the
 * review loop, told where it runs (`reviewAnswered`).
 */
export const skillTerms = (
  ways: AgentWays,
  designsDir: string,
  /** Where the design skill's files are written (`SkillsTold.dir`). */
  skillDir: string
) => {
  const t = ways.tools;
  const lines = [
    `- A text style is a text's textStyle, a token "$name", a container width maxWidth: "$container-3xl", a shared baseline crossAlign: "baseline"; what sizes to its content is "hug", what takes the room left "fill".`,
    `- A breakpoint is "at": the smallest width in the node's own fields, then {op: "update", id, at: "md", set: {…}} for what changes from md up; what only a wide screen has is hidden: true with at: {lg: {hidden: false}}. It changes any style field, a text, an instance's props, hidden and order; the tree is one for every width.`,
    `- A transition the page plays as it shows (an entrance, a reward, steps chained by delay) is the moving node's animation: its from end, its delay, the duration and the curve, or a spring's bounce; a loop (a spinner, a pulse) is one with a repeat, keyframes are its stops (via), and parts on their own curves (a fade on an ease while it springs up) a list of animations on the one node. One played as the page is left, or when an element of the page is pressed (a toast, a menu opening, a pressed state), is an animation too, its on "leave" or {"press": "<that element's id>"}, its delay counted from it; one on hover or another gesture is a text node beside the page on the canvas, one line each: trigger, what moves, duration, curve. The page shows the end state.`,
    ...(t
      ? [
          ...SKILL_TOOL_TERMS,
          "- A component written into the code is placed once the user runs Sync. Do not ask them to run it, and do not wait: draw now with the components the system has and, where one is missing, its parts, and say in your last message what Sync will bring in.",
          `- From Figma, /sync figma and /import-figma run the steps; the skill's \`${skillDir}/${FIGMA_REFERENCE}\` decides each match.`,
        ]
      : [
          `- The design system's store is the files: DESIGN.md at the root of the repository, its tokens in its front matter; every token's value in every theme is in ${designsDir}/design.tokens.json.`,
          "- A component's documentation is its line among the components listed below: its props and variants.",
        ]),
  ];
  return `The design skill in this tool:\n${lines.join("\n")}\n`;
};

/**
 * What an agent is told of the repository's other copies of the design skill, which its host may
 * load beside the one told (`SkillsTold.otherCopies`): that the one told holds.
 */
export const otherCopiesTold = (folders: readonly string[]) => {
  if (folders.length === 0) {
    return "";
  }
  const named = folders.map((folder) => `\`${folder}/\``);
  const where =
    named.length === 1
      ? `a copy of it in ${named[0]}`
      : `copies of it in ${named.slice(0, -1).join(", ")} and ${named.at(-1)}`;
  return `- The design skill told here is the one this project uses. The repository keeps ${where} that says otherwise, which your host may load as well: where they differ, follow the one told here.\n`;
};
