/**
 * A page's brief (ADR 0017): what an agent with a shell and the repository, and no editor, needs
 * to build the page and check the build. It says only what the committed files do, in one place, and
 * nothing of when it was written, so the same design gives the same text.
 */
import {
  type ComponentFile,
  componentFileOf,
} from "@ultrapaint/contracts/components";
import { DESIGN_SYSTEM_FILE } from "@ultrapaint/contracts/design-system";
import type { Page } from "@ultrapaint/contracts/pages";
import { SPACING_BASE } from "@ultrapaint/contracts/token-table";
import { inWords } from "@ultrapaint/design-md/themes";
import { pinnedOn, type TokenFact } from "./services/design-facts.ts";
import { DESIGN_TOKENS_FILE } from "./services/dtcg.ts";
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
  /** The project's `DESIGN.md`, from the repository's root; undefined with none. */
  readonly designMd: string | undefined;
  /** The designs directory, from the repository's root. */
  readonly designsDir: string;
  /** Where its elements lead: `Sign up (cta) → /signup`. */
  readonly links: readonly string[];
  readonly notes: readonly Note[];
  /** Its tree's outline, one node per line. */
  readonly outline: string;
  readonly page: Page;
  /**
   * What its PNG shows, when one is kept beside it: the width it is drawn at, the theme where the
   * design system has more than one, and whether it lies on the editor's dark paper (ADR 0011).
   */
  readonly picture:
    | {
        readonly onDarkPaper: boolean;
        readonly theme: string | undefined;
        readonly width: number;
      }
    | undefined;
  /** Its states, drawn as pages of their own; none for a state. */
  readonly states: readonly Page[];
  readonly themes: readonly string[];
  /** The tokens it relies on; null for a project with no design system of its own. */
  readonly tokens: readonly TokenFact[] | null;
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
    ? "It has no URL in the design. When its name or a note below says it is a state of another page, build it as that state; otherwise ask where it belongs before building it."
    : `It serves \`${page.route}\`.`;
};

const drawnAt = ({ picture: shown, themes, widths }: BriefFacts) => {
  const each = [...new Set(widths)];
  const drawn = `It is drawn ${inWords(each.map(String))} px wide${themes.length > 1 ? `, in the ${inWords(themes)} themes: build it once, every colour from the tokens` : ""}.`;
  if (shown === undefined) {
    return drawn;
  }
  const others =
    each.length > 1 || themes.length > 1
      ? "; `ultrapaint check`, below, writes pictures of the others beside the build's"
      : "";
  return `${drawn} The picture above shows it ${shown.width} px wide${shown.theme === undefined ? "" : ` in the ${shown.theme} theme`}${others}.${shown.onDarkPaper ? " The page has no fill: the dark ground behind it is the editor's, in place of the application's own background, so give the page none." : ""}`;
};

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

/** The page's tokens, a line each: `color-surface`: light `#ffffff`, dark `#1c1917`. */
const tokensSection = (tokens: readonly TokenFact[]) => {
  const example = tokens
    .flatMap(({ values }) => values)
    .find(({ alias }) => alias !== undefined)?.alias;
  const lines = tokens.map(({ lineHeight, name, roles, values }) => {
    const said = values.map(
      ({ alias, theme, value }) =>
        `${theme === undefined ? "" : `${theme} `}${value ? `\`${alias?.alias ?? value}\`` : "none"}`
    );
    const rest = [
      ...(lineHeight ? [`line height \`${lineHeight}\``] : []),
      ...(name === SPACING_BASE
        ? ["the unit of the scale: `$spacing-4` is 4 times it"]
        : []),
    ];
    const named =
      roles.length > 0
        ? `, which the design names ${inWords(roles.map((role) => `\`$${role}\``))}`
        : "";
    return `\`${name}\`${named}: ${[...(said.length > 0 ? said : ["no value in the design system: the application's own, where it has one"]), ...rest].join(", ")}`;
  });
  return section(
    "Tokens",
    `The design system holds these values, and the stylesheet follows it: before building the page,
bring over every token the stylesheet lacks or has another value for.${example ? ` A value in braces is another\ntoken of the list: \`${example.alias}\` is \`${example.name}\`.` : ""}`,
    lines
  );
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
application's${facts.notes.length > 0 ? ", and the behaviour notes below say what is wanted" : ""}. Build it in the application's own conventions, with its own components.${facts.designMd ? `\n\`${facts.designMd}\` says what the product chose that this page does not show: read it first.` : ""}`,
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
    ...tokensSection(facts.tokens ?? []),
    ...section(
      "Components",
      "",
      facts.components.map(componentLine(designsDir))
    ),
    ...section("Links", "", facts.links),
    `## Outline

The first levels of the page's tree, a node to a line; \`childCount\` counts the children left out,
which \`${page.file}\` has. A size is in pixels, and a value written \`$name\` is a token${facts.tokens ? ` of\n\`${designsDir}/${DESIGN_SYSTEM_FILE}\` and the \`${DESIGN_TOKENS_FILE}\` beside it` : ""}.`,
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
