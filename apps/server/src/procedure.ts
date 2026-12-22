/**
 * The procedure (ADR 0017): the paragraph setup adds to a project's own instruction file, so an
 * agent working outside the editor builds a screen from its design and checks the result.
 */

/** The files agents read a project's instructions from; a project with neither gets the first. */
export const INSTRUCTION_FILES = ["AGENTS.md", "CLAUDE.md"] as const;

/**
 * A file that names the check has the procedure, in these words or in the person's own: a version
 * after the name (`ultrapaint@0.9.0 check`) or a line's end between the two are the same command.
 */
const WRITTEN_RE = /\bultrapaint(@[\w.-]+)?\s+check\b/;

const FENCED_RE = /^(```|~~~)[\s\S]*?^\1/gm;
const CODE_SPAN_RE = /`[^`\n]*`/g;
const SPACES_RE = /\s+/;

export const hasProcedure = (text: string) => WRITTEN_RE.test(text);

/** Whether an instruction file imports another beside it (`@AGENTS.md`), outside its code. */
export const importsFile = (text: string, file: string) =>
  text
    .replace(FENCED_RE, "")
    .replace(CODE_SPAN_RE, "")
    .split(SPACES_RE)
    .some((word) => word === `@${file}` || word === `@./${file}`);

/** Where a project's designs are, as the procedure says it. */
export interface DesignsPlace {
  /** The configuration that says so, from the repository's root; absent when it is not in it. */
  readonly configFile?: string;
  readonly designsDir: string;
}

const procedureText = ({ configFile, designsDir }: DesignsPlace) => `## Designs

The designs of this project's interface are in \`${designsDir}\`${configFile === undefined ? "" : ` (\`designsDir\` in\n\`${configFile}\`)`}, made with Ultrapaint. Build a
screen that has a design from it:

- With Ultrapaint: \`/implement <page>\` in its chat, or its MCP server's \`handoff\`, action \`read\`
  first and \`check\` once the build runs. \`get_screenshot\` with \`at: "x,y"\` says what is at a point
  of the last picture you were given; if the answer names another picture number, take it again.
- Without it: read the page's brief, \`<page>.page.md\`, or its \`<page>.page.json\` if it has none,
  and its picture, \`<page>.page.png\`, if there is one (\`npx ultrapaint inspect <png> <x,y>\` says
  what is at a point of it). Then run \`npx ultrapaint check <page>.page.json --url <address>\`
  against the running build: it exits 1 while the build differs from the design.
`;

/** What to add at the end of a file that reads `text`: a blank line first, its line endings kept. */
export const procedureAfter = (text: string, designs: DesignsPlace) => {
  const lineEnd = text.endsWith("\n") ? "\n" : "\n\n";
  const added = (text.trim() === "" ? "" : lineEnd) + procedureText(designs);
  return text.includes("\r\n") ? added.replaceAll("\n", "\r\n") : added;
};
