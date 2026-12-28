/**
 * Problems (ADR 0016), worked out from what the editor reads: what the design system's files and
 * the sync say needs fixing, the faces it names that the editor cannot load (ADR 0013), the instances of a variant member a look takes out (ADR 0015),
 * the status roles a placed member draws with that the design system lacks (ADR 0015), and the
 * pages' PNGs that Redraw all is for (ADR 0009), in one list the rail opens wherever the main area is. DESIGN.md's linter (`@google/design.md`) speaks for its own
 * tools, so its findings are said again here in Ultrapaint's words, each with what it costs and
 * the raw message kept for the agent asked to fix it. Information is not a problem; a waiting sync
 * step is, and the Sync is where it is answered.
 */

import { componentFileOf } from "@ultrapaint/contracts/components";
import type {
  DesignDocument,
  DesignFinding,
  FaceProblem,
} from "@ultrapaint/contracts/design-system";
import type { PagePngsState } from "@ultrapaint/contracts/pages";
import type { PagePngsPlace } from "@ultrapaint/contracts/settings";
import type { SyncPlan, SyncStep } from "@ultrapaint/contracts/sync";
import { plural } from "@ultrapaint/shared/text";
import type { MemberLackingRoles } from "./missing-roles.ts";
import type { RemovedMember } from "./removed-members.ts";

/** Where a problem is read from: the group it is listed in. */
export type ProblemSource =
  | "Sync"
  | "Components"
  | "DESIGN.md"
  | "design-system.json"
  | "design.tokens.json"
  | "PNGs";

export interface Problem {
  /** What the agent asked to fix it is told: the file's own words, where it says. */
  readonly brief: string;
  /** What it costs, or how to fix it; none when the title says it all. */
  readonly detail: string | null;
  /**
   * Where it is written, for Show in file: the file (repository-relative) and the path of keys
   * to its line, when it has one. None for a sync step, which lives in no file.
   */
  readonly file: { readonly at: string | null; readonly path: string } | null;
  /**
   * `sync`: answered in the Sync. `agent`: a chat drafted to fix it. `member`: its instances moved
   * to another member, as `move` says. `redraw`: the pages' PNGs, by Redraw all.
   */
  readonly fix: "agent" | "sync" | "member" | "redraw";
  /**
   * A stable name for it, whose words are the file's: a problem whose words change (a contrast
   * that moved) is a new one, and an ignored one comes back.
   */
  readonly id: string;
  /** A member a look takes out, whose instances the fix moves (ADR 0015). */
  readonly move?: RemovedMember;
  readonly severity: "error" | "warning";
  readonly source: ProblemSource;
  /** What is wrong, in a few words; a token's name between backticks, set in code. */
  readonly title: string;
}

/** The order the groups are listed in: the sync first, as it is answered there and not here. */
const SOURCES: readonly ProblemSource[] = [
  "Sync",
  "Components",
  "design-system.json",
  "design.tokens.json",
  "DESIGN.md",
  "PNGs",
];

/** The steps that wait for the person: Problems lists them under Sync (ADR 0016). */
export const waitingSteps = (plan: SyncPlan | null): readonly SyncStep[] =>
  plan?.steps.filter(
    (s) =>
      s.state === "attention" &&
      (s.kind === "settings" ||
        s.kind === "describe" ||
        s.kind === "design-md" ||
        s.kind === "design-tokens" ||
        s.kind === "figma-tokens")
  ) ?? [];

/** A component's name from a path into DESIGN.md's front matter (`components.card.textColor`). */
const subjectOf = (path: string | undefined) => {
  if (!path) {
    return null;
  }
  const [head, name] = path.split(".");
  return head === "components" && name ? name : path;
};

const code = (text: string) => `\`${text}\``;

const ORPHANED = /^'([^']+)' is defined but never referenced by any component/;

interface Words {
  readonly detail: string | null;
  readonly title: string;
}

/**
 * The linter's messages it knows (`@google/design.md` 0.4's rules), each said again: what is
 * wrong, and what it costs or how to fix it. `subject` is the component or the place it names.
 */
const RULES: readonly {
  readonly pattern: RegExp;
  readonly words: (match: RegExpExecArray, subject: string | null) => Words;
}[] = [
  {
    pattern: /^No 'primary' color defined/,
    words: () => ({
      detail: `Agents can’t tell which colour marks an action. Name the one your buttons use ${code("primary")}.`,
      title: "No primary colour",
    }),
  },
  {
    pattern: /^No typography tokens defined/,
    words: () => ({
      detail:
        "Agents choose their own type until DESIGN.md has the product’s text styles.",
      title: "No text styles",
    }),
  },
  {
    pattern:
      /^textColor \((\S+)\) on backgroundColor \((\S+)\) has contrast ratio ([\d.]+):1, below WCAG AA minimum of ([\d.]+):1/,
    words: ([, , , ratio = "", needed = ""], subject) => ({
      detail: `Its text is ${Number(ratio).toFixed(1)}:1 on its fill; text needs ${needed}:1.`,
      title: `${code(subject ?? "A component")} is hard to read`,
    }),
  },
  {
    pattern: /^Reference (\{[^}]+\}) does not resolve/,
    words: ([, reference = ""], subject) => ({
      detail: `${code(reference)} isn’t defined.`,
      title: `${code(subject ?? "A token")} points to a missing token`,
    }),
  },
  {
    pattern:
      /^'([^']+)' is not a recognized component sub-token\. Valid sub-tokens: (.+)\.$/,
    words: ([, property = "", valid = ""], subject) => ({
      detail: `A component takes ${valid}.`,
      title: `${code(subject ?? "A component")} has an unknown property, ${code(property)}`,
    }),
  },
  {
    pattern:
      /^Section '([^']+)' appears before '([^']+)', which is out of order/,
    words: ([, first = "", second = ""]) => ({
      detail: `${first} comes before ${second}. Agents read the sections in the format’s order.`,
      title: "Sections out of order",
    }),
  },
  {
    pattern: /^Unknown key "([^"]+)" — did you mean "([^"]+)"\?/,
    words: ([, key = "", meant = ""]) => ({
      detail: `Did you mean ${code(meant)}?`,
      title: `${code(key)} isn’t a key DESIGN.md knows`,
    }),
  },
  {
    pattern: /^"([^"]+)" looks like a design-token map/,
    words: ([, key = ""]) => ({
      detail:
        "It looks like tokens, but agents read only colors, typography, spacing, rounded and components.",
      title: `${code(key)} is ignored`,
    }),
  },
  {
    pattern: /^'([^']+)' is not a valid color/,
    words: ([, value = ""], subject) => ({
      detail: `${code(value)} isn’t a CSS colour, such as #ffffff or oklch(0.5 0.2 240).`,
      title: `${code(subject ?? "A colour")} isn’t a colour`,
    }),
  },
];

/** A finding of DESIGN.md's linter, in Ultrapaint's words: its title and what it costs. */
export const findingWords = (finding: DesignFinding): Words => {
  const { message, path } = finding;
  for (const rule of RULES) {
    const match: RegExpExecArray | null = rule.pattern.exec(message);
    if (match !== null) {
      return rule.words(match, subjectOf(path));
    }
  }
  // One it does not know: the linter's words, under the place it names.
  return path
    ? { detail: message, title: code(path) }
    : { detail: null, title: message };
};

/** The linter's finding as the agent is told it: where, and its own words. */
const briefOf = (file: string, finding: DesignFinding) =>
  `${file}${finding.path ? `, ${code(finding.path)}` : ""}: ${finding.message}`;

/**
 * Colours no component uses are one problem, not one each: a design system with many reads as a
 * wall of the same warning otherwise.
 */
const unusedColours = (
  file: string,
  findings: readonly DesignFinding[]
): Problem | null => {
  const names = findings.flatMap((f) => {
    const match: RegExpExecArray | null = ORPHANED.exec(f.message);
    return match?.[1] ? [match[1]] : [];
  });
  if (names.length === 0) {
    return null;
  }
  const one = names.length === 1;
  return {
    brief: `${file}: ${names.map(code).join(", ")} ${one ? "is" : "are"} defined but never referenced by any component.`,
    detail: `${names.map(code).join(", ")}. Use ${one ? "it" : "them"} in a component, or remove ${one ? "it" : "them"}.`,
    file: { at: `colors.${names[0]}`, path: file },
    fix: "agent",
    // The colours named: one more or one fewer is another problem, listed again if left.
    id: `DESIGN.md:unused-colours:${[...names].sort().join(",")}`,
    severity: "warning",
    source: "DESIGN.md",
    title: one
      ? "A colour no component uses"
      : `${names.length} colours no component uses`,
  };
};

const documentProblems = (document: DesignDocument | null): Problem[] => {
  if (!document) {
    return [];
  }
  const file = document.path;
  const shown = document.findings.filter((f) => f.severity !== "info");
  const listed: Problem[] = shown
    .filter((f) => !ORPHANED.test(f.message))
    .map((f) => ({
      ...findingWords(f),
      brief: briefOf(file, f),
      file: { at: f.path ?? null, path: file },
      fix: "agent",
      id: `DESIGN.md:${f.path ?? ""}:${f.message}`,
      severity: f.severity === "error" ? "error" : "warning",
      source: "DESIGN.md",
    }));
  const unused = unusedColours(file, shown);
  return unused ? [...listed, unused] : listed;
};

const NAMED = /^design(?:-system|\.tokens)\.json is (?:not valid: )?/;
const MEANWHILE =
  /: the values are design-system\.json's and the code's until it reads$/;

/** The server's reason a file does not read, without the file's name it starts with. */
export const reasonOf = (problem: string) =>
  problem
    .replace(NAMED, "")
    .replace(MEANWHILE, "")
    .replace("SyntaxError: ", "");

const ENDS_A_SENTENCE = /[.!?]$/;

/** A reason as a sentence: capitalised, ending in a full stop. */
export const sentence = (text: string) => {
  const trimmed = text.trim();
  const capital = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return ENDS_A_SENTENCE.test(capital) ? capital : `${capital}.`;
};

const TOKENS_PREFIX = "design.tokens.json: ";
/** The token a note names first, between backticks: where its line is. */
const QUOTED_TOKEN = /`([^`]+)`/;

/**
 * What is said of a face the editor cannot load, after its name (ADR 0013): where its font says
 * it comes from, and what to do; a source and a token between backticks, set in code.
 */
export const faceWords = (problem: FaceProblem): string =>
  FACE_WORDS[problem.reason](
    code(problem.source ?? ""),
    code(problem.font),
    problem.file === undefined ? null : code(problem.file)
  );

/**
 * Each reason a face can't be loaded, said with its source, its font and the file the source
 * names that is missing, if it is that, in code.
 */
const FACE_WORDS: Readonly<
  Record<
    FaceProblem["reason"],
    (source: string, font: string, file: string | null) => string
  >
> = {
  "missing-file": (source, _, file) =>
    file === null
      ? `comes from ${source}, which isn’t in the repository: add the file, or change the font’s source.`
      : `comes from ${source}, whose file ${file} isn’t in the repository: add the file, or change the font’s source.`,
  "no-source": (_, font) =>
    `has no source: give ${font} its package, its file in the repository or its Google Fonts stylesheet.`,
  "not-in-source": (source, font) =>
    `isn’t one of the faces ${source} has: give ${font} the source that has it, or the face it has.`,
  "not-installed": (source, _, file) =>
    file === null
      ? `comes from ${source}, which isn’t installed in the project: install it there.`
      : `comes from ${source}, which is installed without its file ${file}: install it again.`,
  "unknown-source": (source, font) =>
    `comes from ${source}, which the editor can’t load: give ${font} a package, a file in the repository or a Google Fonts stylesheet instead.`,
};

/**
 * A face the editor cannot load (ADR 0013): frames draw it in a fallback face meanwhile, and an
 * agent gives its font the source the project has it from.
 */
const faceProblem = (face: FaceProblem, designsDir: string): Problem => ({
  brief: `${face.face}, the face of ${face.font}, can't be loaded: it ${faceWords(face).replaceAll("`", "")}`,
  detail: `It ${faceWords(face)} Frames draw it in a fallback face until then.`,
  file: { at: null, path: `${designsDir}/design-system.json` },
  fix: "agent",
  // The source named: another one that still can't be loaded is a new problem.
  id: `design-system.json:face:${face.font}:${face.reason}:${face.source ?? ""}${face.file === undefined ? "" : `:${face.file}`}`,
  severity: "warning",
  source: "design-system.json",
  title: `${face.face} can’t be loaded`,
});

export interface ProblemsInput {
  /** Whether `design-system.json` read: a `problem` is then the tokens file's. */
  readonly designSystemRead: boolean;
  /** The designs directory, repository-relative: where the design system's two files are. */
  readonly designsDir: string;
  readonly document: DesignDocument | null;
  /** The faces the design system names that the editor cannot load (`FontFaces`, on the server). */
  readonly faces?: readonly FaceProblem[];
  /** The status roles each placed member needs that the design system lacks (`missingRolesOf`). */
  readonly missingRoles?: readonly MemberLackingRoles[];
  readonly notes: readonly string[];
  readonly plan: SyncPlan | null;
  /** The pages' PNGs, and where the settings keep them (ADR 0009). */
  readonly pngs?: {
    readonly place: PagePngsPlace;
    readonly state: PagePngsState;
  };
  readonly problem: string | undefined;
  /** The instances of each member a look takes out (`removedMembersOf`). */
  readonly removedMembers?: readonly RemovedMember[];
}

/** Names in code, joined as a sentence says them: `a`, `b` and `c`. */
const namesInCode = (names: readonly string[], and = "and") => {
  const quoted = names.map(code);
  return quoted.length < 2
    ? (quoted[0] ?? "")
    : `${quoted.slice(0, -1).join(", ")} ${and} ${quoted.at(-1)}`;
};

/**
 * A placed member whose status roles the design system lacks (ADR 0015): it draws in
 * Ultrapaint's default for them meanwhile, and an agent adds them with the product's colours, each
 * with what it is for (ADR 0013).
 */
const missingRolesProblem = (
  missing: MemberLackingRoles,
  designsDir: string
): Problem => {
  const { component, instances, member, places, roles } = missing;
  const one = instances === 1;
  const oneRole = roles.length === 1;
  // How many draw in the default, and where: said alike to the person and to the agent.
  const drawn = `${plural(instances, `${component} instance`)} on ${places.join(", ")} ${one ? "draws" : "draw"}`;
  return {
    brief: `${component}'s ${member} draws with ${roles.join(" and ")}, which the design system lacks: ${drawn} in Ultrapaint's default for ${oneRole ? "it" : "them"}. Add ${oneRole ? "it" : "each"} as a colour of the product, saying what it is for.`,
    detail: `The design system has no ${namesInCode(roles, "or")}, so ${drawn} in Ultrapaint’s default. Add ${oneRole ? "it" : "them"} with your product’s colours.`,
    file: { at: null, path: `${designsDir}/design-system.json` },
    fix: "agent",
    // The roles named: one added or another needed is a new problem.
    id: `design-system.json:roles:${component}.${missing.axis}.${member}:${roles.join(",")}`,
    severity: "warning",
    source: "design-system.json",
    title: `${code(member)} ${component}${one ? "" : "s"} ${one ? "uses" : "use"} Ultrapaint’s colours`,
  };
};

/**
 * A member a look takes out that instances still have (ADR 0015): they keep drawing, and are
 * moved to a member it offers.
 */
const removedMemberProblem = (
  removed: RemovedMember,
  designsDir: string
): Problem => {
  const { axis, component, instances, member, places } = removed;
  const one = instances.length === 1;
  const count = plural(instances.length, `${component} instance`);
  return {
    brief: `${count} keep ${axis} ${member}, which ${component}'s look takes out (on ${places.join(", ")})`,
    detail: one
      ? `It draws as before, on ${places.join(", ")}. Move it to a member its look offers.`
      : `They draw as before, on ${places.join(", ")}. Move them to a member its look offers.`,
    file: {
      at: "members",
      path: `${designsDir}/${componentFileOf(component)}`,
    },
    fix: "member",
    id: `Components:${component}.${axis}.${member}`,
    move: removed,
    severity: "warning",
    source: "Components",
    title: `${count} still ${one ? "uses" : "use"} \`${member}\`, taken out of its ${axis}`,
  };
};

/**
 * The pages' PNGs that wait for the person's Redraw all (ADR 0009): those in the repository an
 * earlier version drew, and those Ultrapaint did not save. Two problems, so a team that keeps
 * pictures of its own ignores those and still hears of the first; neither's id has its count,
 * which changes with every page edited. On this computer older ones are drawn again by themselves.
 */
const pngProblems = ({ pngs }: ProblemsInput): readonly Problem[] => {
  if (pngs === undefined || pngs.place === "off") {
    return [];
  }
  const { earlier, others } = pngs.state;
  const problem = (id: string, title: string, detail: string): Problem => ({
    brief: title,
    detail,
    file: null,
    fix: "redraw",
    id: `PNGs:${id}`,
    severity: "warning",
    source: "PNGs",
    title,
  });
  return [
    ...(earlier > 0 && pngs.place === "repository"
      ? [
          problem(
            "earlier",
            `${plural(earlier, "PNG")} from an earlier version`,
            "Redraw all brings every one up to date, as one change to commit."
          ),
        ]
      : []),
    ...(others.length > 0
      ? [
          problem(
            "others",
            `${plural(others.length, "PNG")} not saved by Ultrapaint`,
            others.length === 1
              ? "It stays as it is when its page changes. Redraw all asks before it replaces it."
              : "They stay as they are when their pages change. Redraw all asks before it replaces them."
          ),
        ]
      : []),
  ];
};

/** Everything that needs fixing, grouped by where it is read from, in the order they are listed. */
export const problemsOf = (input: ProblemsInput): readonly Problem[] => {
  const all: Problem[] = [
    ...waitingSteps(input.plan).map(
      (step): Problem => ({
        brief: `${step.title}: ${step.detail}`,
        detail: step.detail,
        file: null,
        fix: "sync",
        id: `Sync:${step.kind}`,
        severity: "warning",
        source: "Sync",
        title: step.title,
      })
    ),
  ];
  if (input.problem !== undefined) {
    const file = input.designSystemRead
      ? "design.tokens.json"
      : "design-system.json";
    all.push({
      brief: `${file} doesn’t read: ${reasonOf(input.problem)}`,
      // Why it doesn't read, then what holds meanwhile: the person sees the cause without a chat.
      detail: `${sentence(reasonOf(input.problem))} ${
        input.designSystemRead
          ? "Its values are design-system.json’s and the code’s until it reads."
          : "Designs use Ultrapaint’s default look until it reads."
      }`,
      file: { at: null, path: `${input.designsDir}/${file}` },
      fix: "agent",
      id: `${file}:problem`,
      severity: "error",
      source: file,
      title: `${file} doesn’t read`,
    });
  }
  for (const note of input.notes) {
    const said = note.startsWith(TOKENS_PREFIX)
      ? note.slice(TOKENS_PREFIX.length)
      : note;
    const token: RegExpExecArray | null = QUOTED_TOKEN.exec(said);
    all.push({
      brief: note,
      detail: null,
      file: {
        at: token === null ? null : (token[1] ?? null),
        path: `${input.designsDir}/design.tokens.json`,
      },
      fix: "agent",
      id: `design.tokens.json:${note}`,
      severity: "warning",
      source: "design.tokens.json",
      title: said,
    });
  }
  all.push(...(input.faces ?? []).map((f) => faceProblem(f, input.designsDir)));
  all.push(
    ...(input.missingRoles ?? []).map((m) =>
      missingRolesProblem(m, input.designsDir)
    )
  );
  all.push(...documentProblems(input.document));
  all.push(
    ...(input.removedMembers ?? []).map((r) =>
      removedMemberProblem(r, input.designsDir)
    )
  );
  all.push(...pngProblems(input));
  return all.sort(
    (a, b) => SOURCES.indexOf(a.source) - SOURCES.indexOf(b.source)
  );
};

/**
 * Whether a problem can be left as it is: a warning an agent or Redraw all would fix. An error
 * breaks what agents read, and a sync step is answered in the Sync.
 */
export const ignorable = (problem: Problem) =>
  problem.severity === "warning" &&
  (problem.fix === "agent" || problem.fix === "redraw");

/** Whether any of them is an error: the rail's sign is red then, amber otherwise. */
export const worstOf = (problems: readonly Problem[]) =>
  problems.some((p) => p.severity === "error") ? "error" : "warning";

/**
 * What a chat is drafted with to fix `problems`: each as its file says it, for the agent; the
 * person reads it in the composer before sending, and a choice that is theirs is asked.
 */
export const fixPrompt = (problems: readonly Problem[]) => {
  const fixable = problems.filter((p) => p.fix === "agent");
  if (fixable.length === 1) {
    return `Fix this in the design system: ${fixable[0]?.brief} Ask me where the choice is mine.`;
  }
  return [
    "Fix these in the design system:",
    ...fixable.map((p) => `- ${p.brief}`),
    "Ask me where a choice is mine.",
  ].join("\n");
};
