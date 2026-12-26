/**
 * What an agent is told about the project before its first prompt.
 *
 * Without it an agent opens a repository it has never seen and works out by reading where the
 * designs live, what a page is, how pages navigate, and which components it may use — a dozen
 * tool calls before the first edit, every session. None of that is a secret: the server already
 * knows all of it, so it says so once, at the start.
 *
 * It is plain text sent with the first prompt of a session, so it works with any ACP agent
 * rather than only those with a system prompt to append to.
 */
import {
  COMPONENT_LIMIT,
  componentLine,
} from "@ultrapaint/contracts/catalogue";
import {
  APP_FROM,
  type ComponentFile,
  SYSTEM_FROM,
} from "@ultrapaint/contracts/components";
import {
  type DesignDocument,
  type DesignSystem,
  TEXT_STYLE_GROUPS,
  type TextStyle,
} from "@ultrapaint/contracts/design-system";
import type { PageList } from "@ultrapaint/contracts/pages";
import { type Pattern, patternText } from "@ultrapaint/contracts/patterns";
import { toldProductChoices } from "@ultrapaint/contracts/review";
import {
  type CodeSource,
  codeSourceName,
  type FolderReference,
  inCode,
  inRepository,
} from "@ultrapaint/contracts/sources";
import type { ThreadPurpose } from "@ultrapaint/contracts/threads";
import { listedTokens } from "@ultrapaint/contracts/token-table";
import { breakpointsOf } from "@ultrapaint/design-document/breakpoints";
import { groupTextStyles } from "@ultrapaint/design-document/text-styles";
import { parse, proseOf } from "@ultrapaint/design-md/parse";
import { catalogueOf } from "@ultrapaint/system-components/catalogue";
import { DEFAULT_LOOK } from "@ultrapaint/system-components/default-look";
import { Context, Effect, Layer } from "effect";
import { ServerConfig } from "../../config.ts";
import { OpenProject, type ProjectServices } from "../../project.ts";
import { ComponentService } from "../components.ts";
import { DesignSystemService } from "../design-system.ts";
import { GitService } from "../git.ts";
import { PagesService } from "../pages.ts";
import { PatternService } from "../patterns.ts";
import { type CodeRoot, ProjectPaths } from "../project-paths.ts";
import { SettingsService } from "../settings.ts";
import { SkillsService, type SkillsTold } from "../skills.ts";
import { canvasesIn, componentFiles, PAGES } from "./agent-docs.ts";
import { AgentSandbox } from "./agent-sandbox.ts";
import { type AgentWays, agentWays, ownFiles } from "./agent-ways.ts";
import { otherCopiesTold, reviewAnswered, skillTerms } from "./skill-terms.ts";

/**
 * A style by name, with its steps at the breakpoints, smallest first (ADR 0013): `Heading xl (sm:
 * 28, lg: $text-4xl)`, a step's size and line height as `28 / 1.2`.
 */
const styleWithSteps = (style: TextStyle, order: readonly string[]) => {
  const at = style.at ?? {};
  const steps = order.flatMap((name) => {
    const step = at[name];
    const said = [step?.size, step?.lineHeight].filter((v) => v !== undefined);
    return said.length > 0 ? [`${name}: ${said.join(" / ")}`] : [];
  });
  return steps.length > 0 ? `${style.name} (${steps.join(", ")})` : style.name;
};

/** The styles under their groups: `headings: Heading xl, Heading lg; body: Body`. */
const textStylesByGroup = (
  styles: readonly TextStyle[],
  order: readonly string[]
) =>
  [...groupTextStyles(styles)]
    .filter(([, list]) => list.length > 0)
    .map(
      ([group, list]) =>
        `${TEXT_STYLE_GROUPS.find((g) => g.group === group)?.label.toLowerCase() ?? group}: ${list.map((s) => styleWithSteps(s, order)).join(", ")}`
    )
    .join("; ");

/** What a style's steps are, said when one has them. */
const STEPS_NOTE =
  "A style's steps (sm: …) are its size and line height from that breakpoint up: a text in the style needs no size of its own at any width.";

/** The briefing's line of text styles, and what their steps are when one has them; none without styles. */
const textStylesOf = (ds: DesignSystem): string => {
  const { styles } = ds.typography;
  if (styles.length === 0) {
    return "";
  }
  const order = breakpointsOf(ds).map((b) => b.name);
  const stepped = styles.some((s) => Object.keys(s.at ?? {}).length > 0);
  return `Text styles: ${textStylesByGroup(styles, order)}
${stepped ? `${STEPS_NOTE}\n` : ""}`;
};

/** What a code source holds, as the briefing lists it: its applications and component folders. */
const holds = (apps: readonly string[], components: readonly string[]) =>
  [
    apps.length > 0 &&
      `${apps.length === 1 ? "the application" : "applications"} ${apps.join(", ")}`,
    components.length > 0 && `components in ${components.join(", ")}`,
  ]
    .filter(Boolean)
    .join("; ");

/** A path of a code source outside the repository, absolute: its folder for `.`. */
const inFolder = (folder: string, relative: string) =>
  relative === "." || relative === "" ? folder : `${folder}/${relative}`;

/**
 * What an agent is told of the project's code (ADR 0028): each code source in the repository
 * with its applications and component folders; each one outside it at its folder, to work in
 * like the repository, or as not on this computer; or that the project has none, so the
 * designs are its whole work.
 */
const codeNote = (
  code: readonly CodeSource[],
  codeRoots: readonly CodeRoot[]
): string => {
  if (code.length === 0) {
    return `
This project has no code: its designs are all there is, drawn with the system components.
There is no application to look in or to change.`;
  }
  const own = code
    .filter(
      (source) =>
        inRepository(source) &&
        (source.apps.length > 0 || source.components.length > 0)
    )
    .map((source) => {
      const where = source.path === "." ? "the repository" : source.path;
      return `- ${where}: ${holds(
        source.apps.map((app) => inCode(source, app)),
        source.components.map((dir) => inCode(source, dir))
      )}`;
    });
  const others = code
    .filter((source) => !inRepository(source))
    .map((source) => {
      const name = codeSourceName(source) ?? "";
      const codeRoot = codeRoots.find((found) => found.name === name);
      if (codeRoot === undefined) {
        return `- ${name}: not on this computer, so out of reach`;
      }
      const held = holds(
        source.apps.map((app) => inFolder(codeRoot.path, app)),
        source.components.map((dir) => inFolder(codeRoot.path, dir))
      );
      return `- ${name}, in ${codeRoot.path}${held ? `: ${held}` : ""}`;
    });
  return [
    own.length > 0 &&
      `
The project's code, from the repository's root:
${own.join("\n")}`,
    others.length > 0 &&
      `
The project's code in folders of its own, to read and change like the repository:
${others.join("\n")}`,
  ]
    .filter(Boolean)
    .join("");
};

/** What the agent may reach outside the repository, after "stay inside it". */
const outsideIt = (code: boolean, references: boolean) => {
  if (code && references) {
    return ", the code in folders of its own and the references aside";
  }
  if (code) {
    return ", the code in folders of its own aside";
  }
  return references ? ", the references aside" : "";
};

/**
 * The references the user gave the project's chats (ADR 0028): folders to read for what the
 * designs should look like or say, each with what it is for. They read them; they never change
 * them.
 */
const referencesNote = (references: readonly FolderReference[]): string =>
  references.length === 0
    ? ""
    : `
References the user gave for this project, to read when they help, never to change:
${references.map((reference) => `- ${reference.path}${reference.purpose.trim() ? `: ${reference.purpose.trim()}` : ""}`).join("\n")}`;

/**
 * The project's MCP servers this session was given (ADR 0028), each with what it is for: their
 * tools are the agent's to call when the work needs what they hold.
 */
export const serversNote = (
  servers: readonly { readonly name: string; readonly purpose: string }[]
): string =>
  servers.length === 0
    ? ""
    : `MCP servers the user added for this project, whose tools you may call when the work needs them:
${servers.map(({ name, purpose }) => `- ${name}${purpose.trim() ? `: ${purpose.trim()}` : ""}`).join("\n")}`;

/**
 * What the agent is told of `.git`: only where there is one, and the sandbox keeps it read-only.
 * Commits are the user's, made from the editor when writing to git is on.
 */
const dotGitNote = (sandboxed: boolean, repository: boolean) =>
  sandboxed && repository
    ? `
The repository's .git is read-only to you: git status, diff and log work, but commits, branches
and stashes are the user's, made when they choose.`
    : "";

/**
 * What an agent is told of a project with no design system of its own (ADR 0007, amending 0050):
 * it draws in the default look and says so once; it writes a design system only when asked, or
 * in a new project, whose theme declares nothing.
 */
export const DEFAULT_LOOK_NOTE = `This project has no design system of its own: its designs are drawn in Ultrapaint's default
look, whose tokens are below. Draw with them, and say once in your reply that the design uses the
default look until the user makes the project's own in the Design system tab (from the code, a
new look or Figma). Do not write a design system unless the user asks for one, or the project is
new and its theme declares nothing.`;

/**
 * What an agent is told of a design system whose colours are named by property and meaning (ADR
 * 0062): which namespace serves which property, and that each serves only its own.
 */
const DETAILED_NOTE = `Its colours are named by property and meaning: text-color-* for text, background-color-* for
fills, border-color-* for borders (in the code, text-subtle, bg-danger-subtle, border-focus). Use
each only for its own property, the one whose meaning fits: never a background colour on text.`;

/** Enough of the tokens to design with; the agent reads the rest from the design system. */
const TOKEN_LIMIT = 80;

const tokensOf = (ds: DesignSystem) => {
  const names = listedTokens(ds).map((t) => t.name);
  const shown = names.slice(0, TOKEN_LIMIT).map((n) => `$${n}`);
  return `${shown.join(" ")}${names.length > shown.length ? ` (and ${names.length - shown.length} more)` : ""}`;
};

/**
 * The shipped and project skills that are on, ahead of the project's own conventions: whole, or
 * by their titles and summaries, each read whole where its line says (`SkillsTold`).
 */
const craftOf = ({ listed, whole }: SkillsTold) => {
  if (listed.length === 0 && whole === "") {
    return "";
  }
  const lead = `How to design well, whatever the product. The design system's tokens and its conventions,
below, come first for what they choose (a value, a variant, one of two allowed ways): a number
given here is for what the design system does not name. Where they only restate a rule given
here, the rule holds as it is given here, its condition with it.`;
  if (listed.length === 0) {
    return `
${lead} Before ending a turn, run the checks each skill gives against what you changed and fix
what you find. Tell the user only what you could not fix, or what needs their decision.

${whole}
`;
  }
  return `
${lead} Each skill is listed by its title, where to read it whole and what it is
about: read a skill whole before the work it is about. Before ending a turn, run the checks of
each skill you read against what you changed and fix what you find. Tell the user only what you
could not fix, or what needs their decision.

${listed.join("\n")}
`;
};

/**
 * The product's patterns as a designing agent is told them (ADR 0014): each by name and
 * situation, read whole when its situation comes; and that a situation the product will meet
 * again, which none covers, becomes one once designed. Nothing for a project in the default look.
 */
export const patternsBrief = (
  patterns: readonly Pattern[],
  ways: AgentWays,
  designsDir: string
) => {
  const save = `A situation this product will meet on other screens, which no pattern covers: once you have
designed it, save it as a pattern ${ways.savePattern(designsDir)}, the page you drew among its
examples, and say in your reply that you did.`;
  if (patterns.length === 0) {
    return `
This product has no patterns yet: how it handles a situation it meets on more than one screen
(removing something, a long job, a form that saves). ${save}
`;
  }
  return `
Patterns of this product: how it handles a situation it meets on more than one screen. Before
designing a situation one of them names, read it ${ways.readPattern(designsDir)}, and do what its
decision says, with its components and words: it comes first, as the conventions do. ${save}
${patterns.map((p) => `- ${p.name}: ${p.when}`).join("\n")}
`;
};

/** DESIGN.md's beliefs heading (ADR 0014): the trade-offs the product makes. */
const BELIEFS = /^### Beliefs\s*$/m;

const conventionsOf = (document: DesignDocument | null) =>
  document?.body.trim()
    ? `
Conventions of this design system (${document.path}):
${document.body.trim()}
${
  BELIEFS.test(document.body)
    ? `
Its Beliefs decide wherever the rules leave two good choices: take the one they put first.
`
    : ""
}`
    : "";

/**
 * What the product chose, as a review model is told it (ADR 0020): DESIGN.md's sections and the
 * components, as the designer is told them, and the patterns (`toldProductChoices`); without
 * DESIGN.md, the patterns only.
 */
export const forReviewOf = Effect.gen(function* () {
  const { document } = yield* Effect.flatMap(
    DesignSystemService,
    (service) => service.get
  );
  const patterns = yield* Effect.orElseSucceed(
    Effect.flatMap(PatternService, (service) => service.patterns),
    (): readonly Pattern[] => []
  );
  if (document === null) {
    return toldProductChoices(null, [], patterns.map(patternText));
  }
  const files = yield* Effect.flatMap(
    ComponentService,
    (service) => service.components
  );
  return toldProductChoices(
    { path: document.path, sections: proseOf(parse(document.text)) },
    catalogueOf(files).map((component) => componentLine(component)),
    patterns.map(patternText)
  );
}).pipe(Effect.withSpan("ProjectBriefing.forReview"));

const pageLine = (page: PageList["pages"][number]) =>
  `- ${page.name}, ${page.route ?? "no URL"} → ${page.file}`;

/** The pages and their URLs, under their canvas when there are several. */
const pagesListOf = (pages: PageList) => {
  if (pages.pages.length === 0) {
    return "There are no pages yet.";
  }
  if (pages.canvases.length <= 1) {
    return pages.pages.map(pageLine).join("\n");
  }
  return pages.canvases
    .map((canvas) => {
      const own = pages.pages.filter((p) => p.canvas === canvas.id);
      return `${canvas.name} (canvas ${JSON.stringify(canvas.id)}):\n${
        own.length === 0 ? "- no pages yet" : own.map(pageLine).join("\n")
      }`;
    })
    .join("\n");
};

/**
 * What the thread is for (ADR 0017): the design leads and the code follows it. A design thread's
 * work is the designs, and it writes the rest of the repository when the user asks (ADR 0002);
 * behaviour the design cannot show is written down unless the user asks for its code. An
 * implement thread writes the application from a design.
 */
const roleOf = (purpose: ThreadPurpose, designsDir: string, ways: AgentWays) =>
  purpose === "implement"
    ? `This thread implements: it turns designs into the application's code, and may write the
whole repository. The design is what the UI looks like and which states it has; what it does is
the code's. Token values are the design's: to bring one the code does not have yet over, ${ways.exportTokens("named")}; never the other way without asking. When a design is implemented, ${ways.markImplemented("the page, or component:<Name>")}
${ownFiles(designsDir)}`
    : `This thread designs: its work is the design, in ${designsDir}. It may write the rest of the
repository too (the application's code, its docs, its configuration) when the user asks for it.
The design is what the UI looks like and which states it has; what it does — data, permissions,
validation, what a button calls — is the code's. An empty, loading or error state is a page of its own
beside the loaded one, named for its state (Orders, empty): ${ways.drawState}. When the user asks for behaviour and not for its code,
${ways.noteBehaviour}, and tell them it goes to the code when the design is implemented (the
Implement button). Token values are the design's: change them in the design system, never in a
stylesheet.`;

/**
 * Asked in a chat for takes, an agent with the tools starts a round in a new chat (ADR 0021, ADR
 * 0002): the person's words say how many, how far from this design, and what a fresh start keeps.
 */
const takesAsRounds = (
  chats: string
) => `Asked for takes of a page, a container or an instance (variations, options, versions, other
  layouts, a fresh start), make none on copies: start a round, which asking for takes asks you to.
  Start one new chat with ${chats}, titled "Variations of <its name>", and send it
  /variations <document>#<node> <count> start=<distance> <what should vary>: the document is the
  page's file inside designs/ (home.page.json), the node its id, the page's root for a whole page;
  each further thing asked for is sent to that chat as its own round. The count is the one asked
  for, at most 4, else 3. The distance is start=this for takes of this design, start=different for another
  layout or a new structure, start=fresh for a start from scratch or without the current design,
  then with keep=brand after it when only the brand should stay. Your reply names that chat. Asked
  for no takes, work on the design as asked, with the design system.`;

/**
 * A chat another chat started starts none (ADR 0002), so asked for takes outside its round it
 * points the person to the round's own menus (ADR 0021).
 */
const TAKES_ELSEWHERE = `Asked for takes of something outside the round this chat runs, make none: another chat
  started this one, so it starts no chat of its own. Point the user to Make more… in the ⋯ of its
  Variations section in the inspector, or Make variations… in its right-click menu. Asked for no
  takes, work on the design as asked, with the design system.`;

/**
 * How a design thread speaks and works in the chat (ADR 0020): an assistant at work on the
 * method, its plan the run card's steps, the editor's review loop answered where the thread is
 * `reviewed`, each decision left for the user asked on a question card before the turn ends,
 * never in its last message (ADR 0020): the editor's `ask_user`, or the agent's own question tool,
 * and, with the tools, takes asked for made as a round in a new chat (ADR 0021), unless another chat
 * `started` this one; and a change that sets a rule of the product carried to every page and
 * state that has it, or those left named (UP-247).
 */
const designChat = (
  reviewed: boolean,
  ways: AgentWays,
  started: boolean
) => `How you work in this chat:
- Before the first node, say your plan once, in at most three sentences: the page, its sections
  and the states each will have. Then work; don't narrate each step.
- Keep your plan with your plan or todo tool, as "Outline", then one "Build <section>" per
  section, ticked off as you go: the chat shows it as the run's progress, so never write the
  list into your messages.
- A change that sets a rule of the product rather than of one screen (a content width, what a
  colour is for, a control every page's header carries) goes on every page and state of the
  canvas that has the same thing. To find them, ${ways.findShared}.
  A change asked for one page stays on it; where you can't tell which the user means, ask with
  ${ways.questionTool} before you change it, the option you suggest first. Leave a variation not
  in use as it is, unless the user asked for it.
${reviewed ? reviewAnswered(ways) : ""}- At the end, say where the result is, each change by its link, at most three things the user
  might not expect, what you didn't check, and the pages and states with the same thing you left
  as they were (a variation not in use among them), and why. No recap of the request, no list of
  all you did.
- A decision you leave for the user goes to ${ways.questionTool} before your turn ends,
  one question each, its options with the one you suggest first. Your last message asks nothing.
${
  ways.tools
    ? `- ${started ? TAKES_ELSEWHERE : takesAsRounds(ways.tools.chats)}
`
    : ""
}`;

/** The design skill's terms, when it is told. */
const termsOf = (skills: SkillsTold, ways: AgentWays, designsDir: string) =>
  skills.dir === undefined
    ? ""
    : `\n${skillTerms(ways, designsDir, skills.dir)}${otherCopiesTold(skills.otherCopies)}`;

/** What a chat briefed with design skills is told once the person chose none (ADR 0019). */
export const SKILLS_OFF = `<ultrapaint-skills>
The user chose no design skill for this chat. From now on, stop following the design skills and
the way of working in this chat you were told at the start: work as the user asks.
</ultrapaint-skills>`;

/**
 * What a chat is told once the person chose other design skills (ADR 0019): the skills as the
 * briefing tells them, after how to work in the chat when its briefing told it none.
 */
const skillsOn = (
  skills: SkillsTold,
  ways: AgentWays,
  designsDir: string,
  method: string
) => `<ultrapaint-skills>
The user changed this chat's design skills: from now on follow these, in place of any you were
told before.
${method ? `\n${method}` : ""}${craftOf(skills)}${termsOf(skills, ways, designsDir)}</ultrapaint-skills>`;

/**
 * The components (ADR 0015): their files, which system components' look the design owns, the
 * format a component's file keeps, how an agent changes an app component's tree (UP-230) and a
 * look (UP-227): with the tools, never by writing the file (UP-232).
 */
const componentsOf = (
  designsDir: string,
  components: readonly ComponentFile[],
  ways: AgentWays
) => {
  const looks = components.filter((c) => c.origin === "system");
  return `${componentFiles(designsDir)}
${ways.changeAppComponent}${looks.length > 0 ? `The design owns the look of ${looks.map((c) => c.name).join(", ")}.\n` : ""}${ways.changeLook}

`;
};

export class ProjectBriefing extends Context.Service<
  ProjectBriefing,
  {
    /**
     * The briefing for the open project, for a thread of this purpose (ADR 0017), or nothing when
     * no project is open. `tools`: its agent has the editor's tools (ADR 0001), the server's MCP
     * setting when it is not said. `designs`: the thread is told the design skills; a design
     * thread is unless said otherwise (`toldTheDesignSkill`), an implement thread never.
     * `reviewed`: the editor reviews what the thread's turns make (ADR 0020), which a thread told
     * the design skills is told too, unless no review will run for it (`ReviewLoop.enabled`).
     * `skills`: the chat's own choice (`Thread.skills`), told exactly, the project's defaults when
     * absent; a choice that names no skill there briefs the thread as one not told the design
     * skills. `confined`: the thread's agent was launched in the sandbox (`Thread.sandboxed`,
     * ADR 0002); not said, whether an agent started now would be. `started`: another chat started
     * it (`Thread.startedBy`), so it starts no chat of its own.
     */
    readonly text: (
      purpose: ThreadPurpose,
      options?: {
        readonly confined?: boolean;
        readonly designs?: boolean;
        readonly reviewed?: boolean;
        readonly skills?: readonly string[];
        readonly started?: boolean;
        readonly tools?: boolean;
      }
    ) => Effect.Effect<string | undefined>;
    /**
     * The design skills a design thread is told for a chat's choice (the project's defaults when
     * absent), by their names in a choice; nothing when no project is open.
     */
    readonly told: (
      skills: readonly string[] | undefined
    ) => Effect.Effect<readonly string[] | undefined>;
    /**
     * What a design thread briefed with other design skills is told on its next prompt, for
     * the skills `skills` names (`told`'s): them as the briefing tells them, after how to work in
     * the chat when `method` (its briefing told none), or to stop following any when it names
     * none. Nothing when no project is open.
     */
    readonly changed: (
      skills: readonly string[],
      options: {
        readonly method: boolean;
        readonly reviewed: boolean;
        readonly started: boolean;
        readonly tools: boolean;
      }
    ) => Effect.Effect<string | undefined>;
    /**
     * What the product chose, as a review model is told it, read once a review (ADR 0020):
     * DESIGN.md's sections and the components as the designer is told them; nothing without
     * DESIGN.md or an open project.
     */
    readonly forReview: Effect.Effect<string>;
  }
>()("ultrapaint/server/ProjectBriefing") {
  static readonly layer = Layer.effect(
    ProjectBriefing,
    Effect.gen(function* () {
      const project = yield* OpenProject;
      const { mcp } = yield* ServerConfig;
      const sandbox = yield* AgentSandbox;
      const settingsService = yield* SettingsService;

      const none: SkillsTold = {
        dir: undefined,
        listed: [],
        names: [],
        otherCopies: [],
        whole: "",
      };

      /** The skills told for a choice, the project's defaults when absent. */
      const skillsFor = (
        tools: boolean,
        chosen: readonly string[] | undefined
      ) =>
        Effect.orElseSucceed(
          Effect.flatMap(SkillsService, (service) =>
            service.briefing(tools, chosen)
          ),
          () => none
        );

      /**
       * The design skills a thread is told, and whether it is told any: a chat that chose none,
       * or none there is, is a design thread told none (ADR 0019).
       */
      const designSkills = Effect.fnUntraced(function* (
        tools: boolean,
        wanted: boolean,
        chosen: readonly string[] | undefined
      ) {
        if (!wanted) {
          return { designs: false, skills: none };
        }
        const skills = yield* skillsFor(tools, chosen);
        return {
          designs: chosen === undefined || skills.names.length > 0,
          skills,
        };
      });

      const build = Effect.fnUntraced(function* (
        purpose: ThreadPurpose,
        tools: boolean,
        wanted: boolean,
        reviewed: boolean,
        chosen: readonly string[] | undefined,
        launched: boolean | undefined,
        started: boolean
      ) {
        const ways = agentWays(tools);
        const paths = yield* ProjectPaths;
        const pages = yield* (yield* PagesService).list;
        const { settings } = paths;
        // Read as they are now: turning one on or off leaves the project running (ADR 0028).
        const references = yield* settingsService.readableReferences;
        // A folder without git has no .git to tell the agent about.
        const gitRepository = yield* (yield* GitService).repository;
        const confined = launched ?? (yield* sandbox.confines);

        const system = yield* Effect.orElseSucceed(
          Effect.flatMap(DesignSystemService, (service) => service.get),
          () => ({ designSystem: null, document: null })
        );
        const ds = system.designSystem;
        const { designs, skills } = yield* designSkills(tools, wanted, chosen);
        const craft = craftOf(skills);
        const conventions = conventionsOf(system.document);
        const files = yield* Effect.orElseSucceed(
          Effect.flatMap(ComponentService, (service) => service.components),
          (): readonly ComponentFile[] => []
        );
        const saved = yield* Effect.orElseSucceed(
          Effect.flatMap(PatternService, (service) => service.patterns),
          (): readonly Pattern[] => []
        );
        // Saved patterns are told even while the design system does not read; the invitation
        // to write the first waits for one.
        const patterns =
          ds || saved.length > 0
            ? patternsBrief(saved, ways, settings.designsDir)
            : "";
        const catalogue = catalogueOf(files);
        const components = catalogue.slice(0, COMPONENT_LIMIT);
        const more = catalogue.length - components.length;

        return `<ultrapaint>
You are working in Ultrapaint, a design tool. The user sees the designs you change, live, on
its canvas, drawn with Ultrapaint's system components in this design system's tokens and looks.
${roleOf(purpose, settings.designsDir, ways)}
${designs ? `\n${designChat(reviewed, ways, started)}` : ""}
${canvasesIn(settings.designsDir)}
${PAGES}
It holds a tree of nodes, each with an id:
- page: the root and the screen's container, at least the screen's height: a column, or a row
  with direction "row"; it takes padding, gap, align and fill itself, so the content needs no
  row or column around it.
- row, column: flex containers with gap, align (start|center|end|between|around), crossAlign
  (start|center|end|stretch|baseline), wrap, padding.
- group: a plain container; its children stack.
- text: role "heading" (with level 1-6) or "paragraph", its text, and either a textStyle of the
  design system (its size, weight and line height as one thing: prefer this) or its own size,
  weight, lineHeight, font, tracking; and color, align. A link or an underline on some of its
  words is its runs, never a text node of their own: runs [{ text: "Accept the " }, { text:
  "terms", link: "terms.page.json", underline: true }].
- image: src (assets/<file>: the canvas's own assets/ when it has that file, the shared assets/ at the root of the designs directory otherwise; or a URL), alt, fit.
- instance: a component (listed below) — component (its name), from "${SYSTEM_FROM}" for
  Ultrapaint's system components or "${APP_FROM}" for the project's app components, props, and
  text or children. A child names the slot of its component it fills ("slot": "dialog-footer"); the rest fill the default slot. An overlay (Select, Menu,
  Menubar, NavigationMenu, Popover, HoverCard, Tooltip, Dialog, AlertDialog, Drawer, Toast, a Command
  with "dialog": true, a TriggerMenu) is drawn open where its props say "open": true; what opens it is its trigger slot or its children, where it has one.
Every node may have width/height ("fill", "hug" or pixels), min/max sizes, padding, margin, fill
(background), border, radius, shadow, opacity, rotate and scale about an origin, clip (what is
inside is drawn only within its box), hidden, locked (only the editor reads it: the
user locked it against stray clicks; leave it), and link: where the presentation goes when
it is pressed, a page file of the canvas ("pricing.page.json", preferred: it survives a change of
URL), a URL with its parameters ("/invoices/42"), "back", or
another site ("https://…").
Padding and margin are one value for every side or { top, right, bottom, left }; space between
siblings is the parent's gap, and margin is for the one child that stands apart.
Numbers are pixels; "$name" is a design token, the Tailwind v4 variable --name.
An instance's width, height, padding and fill are the component's own, on the canvas as in the
code: size a component with them, not with a className prop. "fill" takes the room the parent
leaves, so a parent whose size follows its content has none to give${ways.tools ? `; ${ways.tools.apply_operations} warns` : ""}.

Pages that exist now, with the URL each serves:
${pagesListOf(pages)}

${
  ds
    ? `Design tokens: ${tokensOf(ds)}
${ds.tokenPreset === "detailed" ? `${DETAILED_NOTE}\n` : ""}${textStylesOf(ds)}`
    : `${DEFAULT_LOOK_NOTE}
Design tokens of the default look: ${tokensOf(DEFAULT_LOOK)}
`
}${craft}${termsOf(skills, ways, settings.designsDir)}${conventions}${patterns}
${
  components.length > 0
    ? `Components you can place, the project's own marked (app), a default slot *${more > 0 ? ` (${more} more: list them with the tools)` : ""}:
${components.map((c) => `- ${componentLine(c)}`).join("\n")}`
    : ""
}

${ways.changingDesigns}

${componentsOf(settings.designsDir, files, ways)}${codeNote(settings.code, paths.codeRoots)}${referencesNote(references)}
Your shell already starts in ${paths.root}, the repository: use paths relative to it, and
stay inside it${outsideIt(paths.codeRoots.length > 0, references.length > 0)}. Changes land on the canvas as you make them, and the user
watches the page grow to stop a wrong turn early: build it one small piece per call (a section's
frame, then its header, then each row or group of controls), never a whole section or page in
one, and look at it once a section is whole rather than after every call.
ultrapaint.config.json is the user's: never write it; when styles are missing, send the user to
Sync in the Design system panel.${dotGitNote(confined, gitRepository)}
</ultrapaint>`;
      });

      const changed = Effect.fnUntraced(function* (
        chosen: readonly string[],
        options: {
          method: boolean;
          reviewed: boolean;
          started: boolean;
          tools: boolean;
        }
      ) {
        const skills = yield* skillsFor(options.tools, chosen);
        if (skills.names.length === 0) {
          return SKILLS_OFF;
        }
        const { settings } = yield* ProjectPaths;
        const ways = agentWays(options.tools);
        return skillsOn(
          skills,
          ways,
          settings.designsDir,
          options.method
            ? designChat(options.reviewed, ways, options.started)
            : ""
        );
      });

      // No project open, or a repository the server cannot read: the agent manages without.
      const orNothing = <A, E>(effect: Effect.Effect<A, E, ProjectServices>) =>
        project.use(effect).pipe(Effect.orElseSucceed(() => undefined));

      return ProjectBriefing.of({
        changed: (skills, options) => orNothing(changed(skills, options)),
        forReview: Effect.map(orNothing(forReviewOf), (told) => told ?? ""),
        text: (purpose, options = {}) =>
          orNothing(
            build(
              purpose,
              options.tools ?? mcp,
              purpose === "design" && options.designs !== false,
              options.reviewed !== false,
              options.skills,
              options.confined,
              options.started === true
            )
          ),
        told: (skills) =>
          orNothing(Effect.map(skillsFor(mcp, skills), (s) => s.names)),
      });
    })
  );
}
