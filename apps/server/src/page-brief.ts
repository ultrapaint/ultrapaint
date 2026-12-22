/**
 * A page's brief (ADR 0017): what an agent with a shell and the repository, and no editor, needs
 * to build the page and check the build. It says only what the designs' own files do, in one
 * place, and nothing of when it was written, so the same design gives the same text.
 */
import {
  type ComponentFile,
  componentFileOf,
} from "@ultrapaint/contracts/components";
import { DESIGN_SYSTEM_FILE } from "@ultrapaint/contracts/design-system";
import type { Page } from "@ultrapaint/contracts/pages";
import { inWords } from "@ultrapaint/design-md/themes";
import { pinnedOn } from "./services/design-facts.ts";
import type { Note } from "./services/implementation.ts";
import {
  BRIEF_SUFFIX,
  companionOf,
  PNG_SUFFIX,
} from "./services/page-companions.ts";

/** What a brief starts with, which tells it from a file someone else put there. */
const MARK = "<!-- Written by Ultrapaint from ";

export const isBrief = (text: string) => text.startsWith(MARK);

export interface BriefFacts {
  /** The base page, for a page that is a state of it. */
  readonly base: Page | undefined;
  readonly comments: readonly Note[];
  /** The components it places, by name, each with its file when it has one. */
  readonly components: readonly {
    readonly file: ComponentFile | undefined;
    readonly name: string;
  }[];
  /** The designs directory, from the repository's root. */
  readonly designsDir: string;
  /** Where its elements lead: `Sign up (cta) → /signup`. */
  readonly links: readonly string[];
  readonly notes: readonly Note[];
  /** Its tree's outline, one node per line. */
  readonly outline: string;
  readonly page: Page;
  /** Whether its PNG is kept beside it. */
  readonly picture: boolean;
  /** Its states, drawn as pages of their own; none for a state. */
  readonly states: readonly Page[];
  readonly themes: readonly string[];
  /** Whether the project has a design system of its own, whose tokens the page's values name. */
  readonly tokens: boolean;
  readonly widths: readonly number[];
}

const baseName = (file: string) => file.slice(file.lastIndexOf("/") + 1);

/** A list's item, the lines after its first set under it. */
const item = (text: string) => `- ${text.trim().replaceAll("\n", "\n  ")}`;

const ALT_RE = /[\\[\]]/g;
const TARGET_RE = /[\\<>]/g;

/** A picture in Markdown, whatever characters its words and its file's name have. */
const picture = (alt: string, file: string) =>
  `![${alt.replace(ALT_RE, "\\$&")}](<${file.replace(TARGET_RE, "\\$&")}>)`;

const PLAIN_WORD_RE = /^[\w@%+=:,./-]+$/;

/** A path as one word of a shell's command. */
const shellWord = (file: string) =>
  PLAIN_WORD_RE.test(file) ? file : `'${file.replaceAll("'", "'\\''")}'`;

const section = (title: string, intro: string, items: readonly string[]) =>
  items.length > 0
    ? [`## ${title}`, ...(intro ? [intro] : []), items.map(item).join("\n")]
    : [];

/** What the page is of the application: a URL's screen, a state of one, or neither yet. */
const placeOf = ({ base, page }: BriefFacts) => {
  if (page.state !== undefined) {
    return `It is the ${page.state} state of ${base ? `\`${base.file}\`` : page.name}: build it as that state of the same screen, not as a page of its own.`;
  }
  return page.route === undefined
    ? "It has no URL in the design: ask where it belongs before building it."
    : `It serves \`${page.route}\`.`;
};

const drawnAt = ({ themes, widths }: BriefFacts) =>
  `It is drawn ${inWords([...new Set(widths)].map(String))} px wide${themes.length > 1 ? `, in the ${inWords(themes)} themes: build it once, every colour from the tokens` : ""}.`;

/** What the application has for a component the page places, and the file that says how it looks. */
const componentLine =
  (designsDir: string) =>
  ({ file, name }: BriefFacts["components"][number]) => {
    const own = `the application's own ${name}`;
    if (file === undefined) {
      return `${name}: ${own}, whose look the design leaves as it is`;
    }
    return `${name}: ${file.origin === "app" ? `a component of the application's, built from` : `${own}, given the look in`} \`${designsDir}/${componentFileOf(name)}\``;
  };

const noteLine = (note: Note) => `${pinnedOn(note)}${note.text}`;

/** The brief of a page, as its file `<page>.page.md` has it. */
export const briefOf = (facts: BriefFacts) => {
  const { designsDir, page } = facts;
  const png = companionOf(page.file, PNG_SUFFIX);
  const parts = [
    `${MARK}${baseName(page.file)}: change the design, not this file. -->`,
    `# ${page.name}`,
    ...(facts.picture ? [picture(page.name, baseName(png))] : []),
    `The design of this page is \`${page.file}\`. ${placeOf(facts)} ${drawnAt(facts)}

The design is what the page looks like and which states it has. What it does is the
application's${facts.notes.length > 0 ? ", and the behaviour notes below say what is wanted" : ""}. Build it in the application's own conventions, with its own components.`,
    ...section(
      "Behaviour notes",
      "What the code must do that the design cannot show:",
      facts.notes.map(noteLine)
    ),
    ...section(
      "Open comments",
      "What the designer asked or said, or where a build departed from the design:",
      facts.comments.map(noteLine)
    ),
    ...section(
      "States",
      "Drawn as pages of their own. Build each as a state of this screen:",
      facts.states.map(
        (state) =>
          `${state.state}: \`${state.file}\`, its brief \`${companionOf(state.file, BRIEF_SUFFIX)}\``
      )
    ),
    ...section(
      "Components",
      "",
      facts.components.map(componentLine(designsDir))
    ),
    ...section("Links", "", facts.links),
    `## Outline

The first levels of the page's tree, a node to a line; \`childCount\` counts the children left out,
which \`${page.file}\` has. A size is in pixels, and a value written \`$name\` is a token${facts.tokens ? ` of\n\`${designsDir}/${DESIGN_SYSTEM_FILE}\` and the \`design.tokens.json\` beside it` : ""}.`,
    `\`\`\`json\n${facts.outline.trimEnd()}\n\`\`\``,
    `## Check the build

${
  page.state === undefined
    ? "With the build running, at the address that shows this page:"
    : `With the build running, at an address that shows the screen in its ${page.state} state (a query of\nthe application's own, when it has no other way there):`
}

\`\`\`sh
npx ultrapaint check ${shellWord(page.file)} --url <address>
\`\`\`

It compares the build with the design at each width and theme, and lists each difference by the
node of the design it is on. It exits 0 when the build holds, 1 while anything differs, and 2 when
it could not check. Fix what differs and check again until it holds; a difference you leave on
purpose, say which and why.${
      facts.picture
        ? ` \`npx ultrapaint inspect ${shellWord(png)} <x,y>\`
says which nodes of the design are at a point of its picture.`
        : ""
    }`,
  ];
  return `${parts.join("\n\n")}\n`;
};
