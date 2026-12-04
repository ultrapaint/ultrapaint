/**
 * The design evals: how well the design skill Ultrapaint ships teaches agents to design, found
 * by asking for screens someone already made well and comparing. Internal: nothing here ships.
 *
 *   pnpm evals capture [refs…]                     pictures and text of the references
 *   pnpm evals brief [refs…]                       their content as a brief, to read and fix
 *   pnpm evals setup-host <host>                   import a host's design system with /init
 *   pnpm evals round <name> [refs…] --host <host>  generate, judge and report, in one go
 *   pnpm evals gallery                             choose the shots to take references from
 *   pnpm evals patterns annotate | book            a well-made product's patterns, counted
 *   pnpm evals study annotate | book               what a library of well-made sites does, counted
 *   pnpm evals study read                          every page and screen read once with the study's questions
 *   pnpm evals extract <round> [families…]         track A: a design system made from pictures
 *   pnpm evals judge-components <round>            track A: its components against the product's
 *   pnpm evals freeze <family> <round> <run>       make a run's design system the family's library
 *   pnpm evals sections <round> [rounds…]          cut screens into sections, for the review
 *   pnpm evals learn <round>                       what your picks say, as rules for the skill
 *   pnpm evals review <round> [rounds…]            judge what rounds made yourself, by swiping
 *   pnpm evals compare <baseline> <candidate>      two rounds' scores
 *   pnpm evals pairwise <a> <b>                    two rounds judged blind, run by run
 *   pnpm evals variety <round>                     how alike a round's runs of one brief are
 *   pnpm evals gaps                                the design gaps, with kind and status
 *   pnpm evals catalog scan | backfill | fresh | stats | aspects | tags | item | check-skill   what the lab holds and what read it
 *   pnpm evals queue add | set | list              the lab's jobs: what runs, what is next
 *   pnpm evals board [--publish]                   the queue, the backlog and the gaps on one page
 *   pnpm evals decide <deck>                       answer the decisions an agent asks of you
 *   pnpm evals measure <url>                       measure a rendered page's group gaps and dividers
 *   pnpm evals catchable <name> [--decks …] [--panels …] sort the findings: code, outline or eye
 *   pnpm evals off-system <rounds…>                values a round's pages set where a token was due
 *   pnpm evals recall <round> [sections…]          whether a reviewer finds what a person found
 *   pnpm evals outline [sections…]                 each gap section's outline, for recall
 *   pnpm evals panel <round> [rounds…]             what a fixed panel still finds in finished designs
 *   pnpm evals triage <name> [--apply]              the findings log's recurring problems, as gaps to keep
 *
 * `generate`, `judge` and `report` run one step of a round each, to resume or redo one.
 * See evals/README.md.
 */
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import {
  APPROVAL,
  type Approval,
  DEFAULT_REVIEW,
  EACH_ROUND,
  type EachRound,
  MAX_ROUNDS,
} from "@ultrapaint/contracts/review";
import { Console, Effect, Layer, Option } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { writeBoard } from "./board.ts";
import { writeBrief } from "./brief.ts";
import { Browser } from "./browser.ts";
import { captureReference } from "./capture.ts";
import {
  backfill,
  Catalog,
  checkSkill,
  ITEM_KINDS,
  listFresh,
  PURPOSES,
  printAspects,
  printItem,
  printStats,
  printTags,
  scan,
} from "./catalog.ts";
import { catchable } from "./catchable.ts";
import { compare } from "./compare.ts";
import { judgeComponents } from "./component-judge.ts";
import { EvalsConfig } from "./config.ts";
import { decide } from "./decide.ts";
import { EvalsError } from "./errors.ts";
import { extract, freeze } from "./extract.ts";
import { fixes } from "./fixes.ts";
import { GALLERY_SETS, gallery } from "./gallery.ts";
import { listGaps } from "./gap.ts";
import { editorReviewOf, generate } from "./generate.ts";
import { setupHost } from "./host.ts";
import { Hq } from "./hq.ts";
import {
  JOB_KINDS,
  JOB_STATUSES,
  JobQueue,
  printQueue,
  refreshJobs,
} from "./job-queue.ts";
import { judge } from "./judge.ts";
import { learn } from "./learn.ts";
import { measure } from "./measure.ts";
import { Models } from "./models.ts";
import { offSystem } from "./off-system.ts";
import { generateOutside, outsideHostOf, reshootOutside } from "./outside.ts";
import { pairwise } from "./pairwise.ts";
import { panel } from "./panel.ts";
import { annotate, book, CORPUS_NAMES } from "./patterns.ts";
import { propose, proposeOnGaps } from "./propose.ts";
import { Quota } from "./quota.ts";
import {
  RECALL_INPUTS,
  type RecallInput,
  recall,
  writeOutlines,
} from "./recall.ts";
import { loadReferences } from "./reference.ts";
import { report } from "./report.ts";
import { review } from "./review.ts";
import { goalFrom, REVIEW_MODES, type ReviewMode } from "./review-loop.ts";
import { sections } from "./sections.ts";
import { DIMENSIONS, studyAnnotate, studyBook } from "./study.ts";
import { studyGround } from "./study-ground.ts";
import { defaultSources, studyRead } from "./study-read.ts";
import { SystemdUnits } from "./systemd-units.ts";
import { tells } from "./tells.ts";
import { findScratch, removeScratch, runningLabJobs } from "./tidy.ts";
import { applyTriage, triage } from "./triage.ts";
import { variety } from "./variety.ts";
import { verify } from "./verify.ts";

const refs = Argument.String("refs").pipe(
  Argument.withDescription(
    "Reference ids (directories of references/); all when none"
  ),
  Argument.variadic()
);
// Positional arguments are read in the order of their keys, which the formatter sorts: `name`
// comes before `refs`, as on the command line.
const name = Argument.String("round").pipe(
  Argument.withDescription("Name of the round: its directory under runs/")
);
const force = Flag.Boolean("force").pipe(
  Flag.withDescription("Do it again where it was done before"),
  Flag.withDefault(false)
);
const model = (fallback: string, what: string) =>
  Flag.String("model").pipe(
    Flag.withDescription(
      `The model ${what}: a gpt- or o<digit> model runs in Codex, a cursor: one in Cursor, any other in Claude`
    ),
    Flag.withDefault(fallback)
  );
const generateFlags = {
  agent: Flag.String("agent").pipe(
    Flag.withDescription(
      "The Ultrapaint agent that designs: claude-code, codex…"
    ),
    Flag.withDefault("claude-code")
  ),
  agentModel: Flag.String("agent-model").pipe(
    Flag.withDescription(
      'Pin the agent\'s model by the name its picker shows ("Opus 5.5"); its default otherwise'
    ),
    Flag.optional
  ),
  host: Flag.String("host").pipe(
    Flag.withDescription(
      "The project under hosts/ the agents design in (blank, starter…), or `family`: each reference in its family's library"
    )
  ),
  minutes: Flag.Int("minutes").pipe(
    Flag.withDescription("How long one run may take, in minutes"),
    Flag.withDefault(30)
  ),
  picture: Flag.Boolean("picture").pipe(
    Flag.withDescription(
      "Give the agent the reference's picture with its brief, as a user attaches a screenshot"
    ),
    Flag.withDefault(false)
  ),
  prompt: Flag.String("prompt").pipe(
    Flag.withDescription(
      "The prompt under prompts/ the agent is given, in place of the brief's or the picture's"
    ),
    Flag.optional
  ),
  runs: Flag.Int("runs").pipe(
    Flag.withDescription(
      "Runs per reference: what varies between them is what is flaky"
    ),
    Flag.withDefault(3)
  ),
  skill: Flag.String("skill").pipe(
    Flag.withDescription(
      "In a host outside the editor, the skill installed in the app: built-in, candidates/<fix>, or none"
    ),
    Flag.withDefault("built-in")
  ),
};
const judgeFlags = {
  concurrency: Flag.Int("concurrency").pipe(
    Flag.withDescription("Runs judged at once"),
    Flag.withDefault(3)
  ),
  judgeModel: Flag.String("judge-model").pipe(
    Flag.withDescription("Claude model that judges and reports"),
    Flag.withDefault("opus")
  ),
};

/** The review loop of a round (ADR 0060): none unless `--review` says when. */
const reviewFlags = {
  budget: Flag.Int("budget").pipe(
    Flag.withDescription(
      "Dollars of review (where the models say what they cost) past which a loop stops"
    ),
    Flag.optional
  ),
  eachRound: Flag.ChoiceWithValue(
    "each-round",
    EACH_ROUND.map((m) => [m, m] as const)
  ).pipe(
    Flag.withDescription(
      "Who of the review models reviews each round: one (the first), rotate (in turn), all"
    ),
    Flag.withDefault(DEFAULT_REVIEW.eachRound)
  ),
  effort: Flag.String("effort").pipe(
    Flag.withDescription("How hard the reviewers think"),
    Flag.withDefault("high")
  ),
  floors: Flag.String("floors").pipe(
    Flag.withDescription(
      "The lowest score a category may have, for every reviewer: accessibility=80,states=70"
    ),
    Flag.optional
  ),
  goal: Flag.Int("goal").pipe(
    Flag.withDescription(
      "The score out of 100 every review model reaches before the loop stops; without it, every one approves"
    ),
    Flag.optional
  ),
  logFindings: Flag.Boolean("log-findings").pipe(
    Flag.withDescription(
      "Append every pass's findings to the findings log (~/.ultrapaint/findings/lab.jsonl, or ULTRAPAINT_FINDINGS); with --review editor, the editor keeps its own log of them, under the host project's name"
    ),
    Flag.withDefault(false)
  ),
  maxRounds: Flag.Int("max-rounds").pipe(
    Flag.withDescription(
      `Reviews of a section, or of the page, at most, whatever the goal: ${MAX_ROUNDS} without it, as the editor's review ships (ADR 0063)`
    ),
    Flag.optional
  ),
  review: Flag.ChoiceWithValue(
    "review",
    [...REVIEW_MODES, "editor" as const].map((m) => [m, m] as const)
  ).pipe(
    Flag.withDescription(
      "Review the design in its loop: `end` reviews the page when the designer's turn ends, `each-section` each section as it is built (the lab's loop), `editor` with the editor's own review loop (ADR 0063); none without it"
    ),
    Flag.optional
  ),
  reviewerGoals: Flag.String("reviewer-goals").pipe(
    Flag.withDescription(
      "A reviewer's own target, or none to only advise: gpt-6.1-sol=none,cursor:grok-4.7-high=80"
    ),
    Flag.optional
  ),
  reviewers: Flag.String("reviewers").pipe(
    Flag.withDescription(
      "The review models, comma-separated, in the order they take turns: opus, gpt-6.1-sol, cursor:<a model of cursor-agent --list-models>"
    ),
    Flag.withDefault("opus")
  ),
  signOff: Flag.ChoiceWithValue(
    "sign-off",
    APPROVAL.map((m) => [m, m] as const)
  ).pipe(
    Flag.withDescription(
      "Who must approve at the end: all (every review model reviews once more) or one (the round's own reviewer)"
    ),
    Flag.withDefault(DEFAULT_REVIEW.approval)
  ),
};

/** `opus, gpt-6.1-sol` → the models, each once. */
const modelList = (list: string) => [
  ...new Set(
    list
      .split(",")
      .map((m) => m.trim())
      .filter((m) => m.length > 0)
  ),
];

const captureCommand = Command.make(
  "capture",
  { force, refs },
  Effect.fn(function* (input) {
    for (const reference of yield* loadReferences(input.refs)) {
      yield* captureReference(reference, input.force);
    }
  })
).pipe(
  Command.withDescription(
    "Take each reference's pictures at every viewport, and its text"
  ),
  Command.provide(Browser.layer)
);

const briefCommand = Command.make(
  "brief",
  { force, model: model("opus", "that writes the brief"), refs },
  Effect.fn(function* (input) {
    for (const reference of yield* loadReferences(input.refs)) {
      yield* writeBrief(reference, { force: input.force, model: input.model });
    }
  })
).pipe(
  Command.withDescription(
    "Write each reference's content as a brief, without its design"
  )
);

interface GenerateInput {
  readonly agent: string;
  readonly agentModel: Option.Option<string>;
  readonly budget: Option.Option<number>;
  readonly concurrency: number;
  readonly eachRound: EachRound;
  readonly effort: string;
  readonly floors: Option.Option<string>;
  readonly goal: Option.Option<number>;
  readonly host: string;
  readonly judgeModel: string;
  readonly logFindings: boolean;
  readonly maxRounds: Option.Option<number>;
  readonly minutes: number;
  readonly name: string;
  readonly picture: boolean;
  readonly prompt: Option.Option<string>;
  readonly refs: readonly string[];
  readonly review: Option.Option<ReviewMode | "editor">;
  readonly reviewerGoals: Option.Option<string>;
  readonly reviewers: string;
  readonly runs: number;
  readonly signOff: Approval;
  readonly skill: string;
}

const runGenerate = Effect.fn("runGenerate")(function* (input: GenerateInput) {
  const outside = yield* outsideHostOf(input.host);
  if (Option.isSome(outside)) {
    return yield* generateOutside(
      yield* loadReferences(input.refs),
      outside.value,
      {
        agent: input.agent,
        host: input.host,
        minutes: input.minutes,
        model: Option.getOrUndefined(input.agentModel),
        round: input.name,
        runs: input.runs,
        skill: input.skill,
      }
    );
  }
  if (input.skill !== "built-in") {
    return yield* new EvalsError({
      message: `--skill is for a host outside the editor (a host.json of kind outside); ${input.host} is told the skill by its server: try a candidate from a worktree (ULTRAPAINT_CHECKOUT)`,
    });
  }
  const goal = yield* goalFrom({
    budgetUsd: Option.getOrUndefined(input.budget),
    floors: Option.getOrUndefined(input.floors),
    maxRounds: Option.getOrUndefined(input.maxRounds),
    reviewerGoals: Option.getOrUndefined(input.reviewerGoals),
    score: Option.getOrUndefined(input.goal),
  });
  yield* generate(yield* loadReferences(input.refs), {
    agent: input.agent,
    editorReview:
      Option.getOrUndefined(input.review) === "editor"
        ? editorReviewOf({
            approval: input.signOff,
            eachRound: input.eachRound,
            effort: input.effort,
            goal,
            logFindings: input.logFindings,
            reviewers: modelList(input.reviewers),
          })
        : undefined,
    host: input.host,
    minutes: input.minutes,
    model: Option.getOrUndefined(input.agentModel),
    picture: input.picture,
    prompt: Option.getOrUndefined(input.prompt),
    review: Option.getOrUndefined(
      Option.map(
        Option.filter(input.review, (m): m is ReviewMode => m !== "editor"),
        (mode) => ({
          concurrency: input.concurrency,
          eachRound: input.eachRound,
          effort: input.effort,
          goal,
          judgeModel: input.judgeModel,
          logFindings: input.logFindings,
          mode,
          reviewers: modelList(input.reviewers),
          signOff: input.signOff,
        })
      )
    ),
    round: input.name,
    runs: input.runs,
  });
});

const generateCommand = Command.make(
  "generate",
  { name, refs, ...generateFlags, ...reviewFlags, ...judgeFlags },
  runGenerate
).pipe(
  Command.withDescription(
    "Have an agent design each reference from its brief, in Ultrapaint"
  ),
  Command.provide(Browser.layer)
);

const reshootCommand = Command.make(
  "reshoot",
  { name, refs },
  Effect.fn(function* (input) {
    yield* reshootOutside(yield* loadReferences(input.refs), input.name);
  })
).pipe(
  Command.withDescription(
    "Picture a finished outside round's runs again from their apps, as `generate` would"
  ),
  Command.provide(Browser.layer)
);

const judgeCommand = Command.make(
  "judge",
  { force, name, ...judgeFlags },
  Effect.fn(function* (input) {
    yield* judge(input.name, {
      concurrency: input.concurrency,
      force: input.force,
      model: input.judgeModel,
    });
  })
).pipe(
  Command.withDescription("Judge every run of a round beside its reference")
);

const reportCommand = Command.make(
  "report",
  { judgeModel: judgeFlags.judgeModel, name },
  Effect.fn(function* (input) {
    yield* report(input.name, { model: input.judgeModel });
  })
).pipe(
  Command.withDescription(
    "Put a round's judgements together: scores, gaps, and the recurring gaps drafted for evals/gaps/"
  )
);

const roundCommand = Command.make(
  "round",
  { name, refs, ...generateFlags, ...reviewFlags, ...judgeFlags },
  Effect.fn(function* (input) {
    yield* runGenerate(input);
    yield* judge(input.name, {
      concurrency: input.concurrency,
      force: false,
      model: input.judgeModel,
    });
    yield* report(input.name, { model: input.judgeModel });
    // So the review can compare them part by part.
    yield* sections([input.name], {
      concurrency: input.concurrency,
      force: false,
      model: input.judgeModel,
    });
  })
).pipe(
  Command.withDescription(
    "Generate, judge and report: one round, resumed where it stopped"
  ),
  Command.provide(Browser.layer)
);

const setupHostCommand = Command.make(
  "setup-host",
  {
    agent: generateFlags.agent,
    agentModel: generateFlags.agentModel,
    host: Argument.String("host").pipe(
      Argument.withDescription(
        "The project under hosts/ to import the design system of"
      )
    ),
    minutes: generateFlags.minutes,
  },
  Effect.fn(function* (input) {
    yield* setupHost(input.host, {
      agent: input.agent,
      minutes: input.minutes,
      model: Option.getOrUndefined(input.agentModel),
    });
  })
).pipe(
  Command.withDescription(
    "Import a host's design system the way a user would, with Ultrapaint's /init"
  ),
  Command.provide(Browser.layer)
);

const judgeComponentsCommand = Command.make(
  "judge-components",
  {
    against: Flag.String("against").pipe(
      Flag.withDescription(
        "An earlier Track A round: each component is set against the version picked there"
      ),
      Flag.optional
    ),
    concurrency: judgeFlags.concurrency,
    judgeModel: judgeFlags.judgeModel,
    name,
  },
  Effect.fn(function* (input) {
    yield* judgeComponents(input.name, {
      against: Option.getOrUndefined(input.against),
      concurrency: input.concurrency,
      model: input.judgeModel,
    });
  })
).pipe(
  Command.withDescription(
    "Judge a Track A round's components against the product's, and an earlier round's picks"
  )
);

const extractCommand = Command.make(
  "extract",
  {
    agent: generateFlags.agent,
    agentModel: generateFlags.agentModel,
    judgeModel: judgeFlags.judgeModel,
    minutes: generateFlags.minutes,
    name,
    // Positional arguments are read in the order of their keys, sorted: `name`, then `of`.
    of: Argument.String("families").pipe(
      Argument.withDescription("Families of references; all when none"),
      Argument.variadic()
    ),
    runs: generateFlags.runs,
  },
  Effect.fn(function* (input) {
    yield* extract(input.of, {
      agent: input.agent,
      judgeModel: input.judgeModel,
      minutes: input.minutes,
      model: Option.getOrUndefined(input.agentModel),
      round: input.name,
      runs: input.runs,
    });
  })
).pipe(
  Command.withDescription(
    "Track A: have agents make each family's design system from its screens, several times"
  ),
  Command.provide(Browser.layer)
);

const freezeCommand = Command.make(
  "freeze",
  {
    family: Argument.String("family").pipe(
      Argument.withDescription("The family whose library it becomes")
    ),
    name,
    run: Argument.Int("run").pipe(
      Argument.withDescription("The run whose design system is kept")
    ),
  },
  Effect.fn(function* (input) {
    yield* freeze(input.name, input.family, input.run);
  })
).pipe(
  Command.withDescription(
    "Make an extraction run's design system a family's library (hosts/<family>), for track B"
  )
);

const sectionsCommand = Command.make(
  "sections",
  {
    concurrency: judgeFlags.concurrency,
    force,
    model: model("opus", "that marks the sections"),
    rounds: Argument.String("rounds").pipe(
      Argument.withDescription("Rounds whose designs to cut into sections"),
      Argument.atLeast(1)
    ),
  },
  Effect.fn(function* (input) {
    yield* sections(input.rounds, {
      concurrency: input.concurrency,
      force: input.force,
      model: input.model,
    });
  })
).pipe(
  Command.withDescription(
    "Mark each reference's sections and find them in each design, so they can be compared one by one"
  ),
  Command.provide(Browser.layer)
);

const reviewCommand = Command.make(
  "review",
  {
    host: Flag.String("host").pipe(
      Flag.withDescription(
        "The address the viewer listens on: 127.0.0.1, or a Tailscale address to open it from another device"
      ),
      Flag.withDefault("127.0.0.1")
    ),
    port: Flag.Int("port").pipe(
      Flag.withDescription("The port the viewer is served on"),
      Flag.withDefault(4477)
    ),
    rounds: Argument.String("rounds").pipe(
      Argument.withDescription(
        "Rounds to review; two or more also compare their designs pair by pair"
      ),
      Argument.atLeast(1)
    ),
  },
  Effect.fn(function* (input) {
    yield* review(input.rounds, { host: input.host, port: input.port });
  })
).pipe(
  Command.withDescription(
    "Swipe through what rounds made: screens, pairs, the judge's findings, the text agents added"
  )
);

const galleryCommand = Command.make(
  "gallery",
  {
    host: Flag.String("host").pipe(
      Flag.withDescription(
        "The address it listens on: 127.0.0.1, or a Tailscale address"
      ),
      Flag.withDefault("127.0.0.1")
    ),
    port: Flag.Int("port").pipe(
      Flag.withDescription("The port the page is served on"),
      Flag.withDefault(4478)
    ),
    set: Flag.ChoiceWithValue(
      "set",
      GALLERY_SETS.map((s) => [s, s] as const)
    ).pipe(
      Flag.withDescription(
        "shots: the shots to take references from; looks: Kit C's looks, to like or skip"
      ),
      Flag.withDefault("shots" as const)
    ),
  },
  Effect.fn(function* (input) {
    return yield* gallery({
      host: input.host,
      port: input.port,
      set: input.set,
    });
  })
).pipe(
  Command.withDescription(
    "A page of every shot of the sources, to choose the ones to take references from"
  )
);

const studyCommand = Command.make("study").pipe(
  Command.withDescription(
    "What the library of well-made sites says about each dimension of design, counted"
  ),
  Command.withSubcommands([
    Command.make(
      "annotate",
      {
        batch: Flag.Int("batch").pipe(
          Flag.withDescription("Sites looked at per call"),
          Flag.withDefault(3)
        ),
        concurrency: judgeFlags.concurrency,
        effort: Flag.String("effort").pipe(
          Flag.withDescription(
            "The reasoning effort, for a model in Codex or Cursor"
          ),
          Flag.withDefault("medium")
        ),
        limit: Flag.Int("limit").pipe(
          Flag.withDescription("At most this many sites this time"),
          Flag.withDefault(300)
        ),
        model: Flag.String("model").pipe(
          Flag.withDescription(
            "The model that looks at the sites: a gpt- or o<digit> model runs in Codex, cursor-opus-5.5 in Cursor, any other in Claude"
          ),
          Flag.withDefault("gpt-6.1-sol")
        ),
        sources: Flag.String("sources").pipe(
          Flag.withDescription(
            "The library's sources, comma-separated folders of screens/ (default: `annotate` in screens/sources.json)"
          ),
          Flag.optional
        ),
      },
      Effect.fn(function* (input) {
        yield* studyAnnotate({
          batch: input.batch,
          concurrency: input.concurrency,
          effort: input.effort,
          limit: input.limit,
          model: input.model,
          sources: Option.isSome(input.sources)
            ? input.sources.value.split(",")
            : yield* defaultSources("annotate"),
        });
      })
    ).pipe(
      Command.withDescription(
        "Look at each site not yet looked at, every dimension at once"
      )
    ),
    Command.make(
      "read",
      {
        concurrency: judgeFlags.concurrency,
        effort: Flag.String("effort").pipe(
          Flag.withDescription(
            "The reasoning effort, for a model in Codex or Cursor"
          ),
          Flag.withDefault("high")
        ),
        limit: Flag.Int("limit").pipe(
          Flag.withDescription("At most this many pages this time"),
          Flag.optional
        ),
        model: model("opus", "that reads the pages"),
        sample: Flag.Int("sample").pipe(
          Flag.withDescription(
            "At most this many public pages, taken in turn from each source; every app screen is read"
          ),
          Flag.optional
        ),
        sources: Flag.String("sources").pipe(
          Flag.withDescription(
            "Sources, comma-separated folders of screens/, each read as captured sites, packs or shots by what it holds (default: `read` in screens/sources.json)"
          ),
          Flag.optional
        ),
      },
      Effect.fn(function* (input) {
        yield* studyRead({
          concurrency: input.concurrency,
          effort: input.effort,
          limit: Option.getOrUndefined(input.limit),
          model: input.model,
          sample: Option.getOrUndefined(input.sample),
          sources: Option.isSome(input.sources)
            ? input.sources.value.split(",")
            : yield* defaultSources("read"),
        });
      })
    ).pipe(
      Command.withDescription(
        "Read each page and screen not yet read with the study's questions (fifth version): sections boxed, the system as values, moves, weak points, tells, craft"
      ),
      Command.provide(Browser.layer)
    ),
    Command.make(
      "ground",
      { model: model("opus", "whose notes are counted") },
      Effect.fn(function* (input) {
        yield* studyGround({ model: input.model });
      })
    ).pipe(
      Command.withDescription(
        "Count what the read pages share, by kind of page and expression, the well-made ones beside every page: ground.md beside the notes"
      )
    ),
    Command.make(
      "book",
      {
        character: Flag.String("character").pipe(
          Flag.withDescription(
            "Only the sites of one character: technical, humanistic, expressive"
          ),
          Flag.optional
        ),
        dimension: Flag.ChoiceWithValue(
          "dimension",
          DIMENSIONS.map((d) => [d, d] as const)
        ),
        model: model("opus", "that writes the reference"),
        notes: Flag.String("notes").pipe(
          Flag.withDescription(
            "The model whose study notes it is written from"
          ),
          Flag.withDefault("gpt-6.1-sol")
        ),
        skillsFrom: Flag.String("skills-from").pipe(
          Flag.withDescription(
            "The round whose recorded skill the reference is set against"
          )
        ),
      },
      Effect.fn(function* (input) {
        yield* studyBook({
          character: Option.getOrUndefined(input.character),
          dimension: input.dimension,
          model: input.model,
          notes: input.notes,
          skillsFrom: input.skillsFrom,
        });
      })
    ).pipe(
      Command.withDescription(
        "Write a dimension's reference from the counts and notes"
      )
    ),
  ])
);

const corpusFlag = Flag.ChoiceWithValue(
  "corpus",
  CORPUS_NAMES.map((c) => [c, c] as const)
).pipe(
  Flag.withDescription(
    "The corpus studied: kit (a UI kit's shots), or landing (SaaS landing pages)"
  ),
  Flag.withDefault("kit")
);

const patternsCommand = Command.make("patterns").pipe(
  Command.withDescription(
    "How a well-made product builds its interface, counted over every picture of it"
  ),
  Command.withSubcommands([
    Command.make(
      "annotate",
      {
        batch: Flag.Int("batch").pipe(
          Flag.withDescription("Pictures looked at per call"),
          Flag.withDefault(6)
        ),
        concurrency: judgeFlags.concurrency,
        corpus: corpusFlag,
        limit: Flag.Int("limit").pipe(
          Flag.withDescription("At most this many pictures this time"),
          Flag.withDefault(10_000)
        ),
        model: model("opus", "that looks at the pictures"),
      },
      Effect.fn(function* (input) {
        yield* annotate({
          batch: input.batch,
          concurrency: input.concurrency,
          corpus: input.corpus,
          limit: input.limit,
          model: input.model,
        });
      })
    ).pipe(
      Command.withDescription(
        "Look at each picture not yet looked at, and note its patterns"
      )
    ),
    Command.make(
      "book",
      {
        corpus: corpusFlag,
        // The book is asked for as text, which only Claude is (`Models.write`).
        model: Flag.String("model").pipe(
          Flag.withDescription(
            "Claude model that writes the book (an alias or a full name)"
          ),
          Flag.withDefault("opus")
        ),
        skillsFrom: Flag.String("skills-from").pipe(
          Flag.withDescription(
            "The round whose recorded skill the book is set against, or a directory of it by its whole path"
          )
        ),
      },
      Effect.fn(function* (input) {
        yield* book({
          corpus: input.corpus,
          model: input.model,
          skillsFrom: input.skillsFrom,
        });
      })
    ).pipe(
      Command.withDescription(
        "Count the notes per kind of piece and write the pattern book"
      )
    ),
  ])
);

const learnCommand = Command.make(
  "learn",
  {
    against: Flag.String("against").pipe(
      Flag.withDescription(
        "The rounds a candidate round was reviewed against, comma-separated, oldest first"
      ),
      Flag.optional
    ),
    judgeModel: judgeFlags.judgeModel,
    name,
  },
  Effect.fn(function* (input) {
    yield* learn(input.name, {
      against: Option.getOrUndefined(input.against),
      model: input.judgeModel,
    });
  })
).pipe(
  Command.withDescription(
    "Read your picks of a round: what the winners do that the others do not, as rules"
  )
);

const compareCommand = Command.make(
  "compare",
  {
    baseline: Argument.String("baseline").pipe(
      Argument.withDescription("The round to compare against")
    ),
    candidate: Argument.String("candidate").pipe(
      Argument.withDescription("The round that tried something")
    ),
  },
  Effect.fn(function* (input) {
    yield* compare(input.baseline, input.candidate);
  })
).pipe(Command.withDescription("Two rounds' scores side by side"));

const pairwiseCommand = Command.make(
  "pairwise",
  {
    a: Argument.String("a").pipe(Argument.withDescription("A round")),
    b: Argument.String("b").pipe(
      Argument.withDescription("The round to set against it, run by run")
    ),
    judgeModel: judgeFlags.judgeModel,
    oneOrder: Flag.Boolean("one-order").pipe(
      Flag.withDescription(
        "Judge each run once, not twice with the designs shown both ways round"
      ),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* (input) {
    yield* pairwise(input.a, input.b, {
      model: input.judgeModel,
      oneOrder: input.oneOrder,
    });
  })
).pipe(
  Command.withDescription(
    "Two rounds judged blind, run by run, each run both ways round: which design is better, level by level"
  )
);

const varietyCommand = Command.make(
  "variety",
  {
    judgeModel: judgeFlags.judgeModel,
    round: Argument.String("round").pipe(
      Argument.withDescription("A round with two runs or more of each brief")
    ),
  },
  Effect.fn(function* (input) {
    yield* variety(input.round, { model: input.judgeModel });
  })
).pipe(
  Command.withDescription(
    "How alike a round's runs of one brief are, 1 to 5: a skill that gives every product the same page scores high"
  )
);

const decideCommand = Command.make(
  "decide",
  {
    deck: Argument.String("deck").pipe(
      Argument.withDescription(
        "A deck of decisions: decisions/<deck>.json in the data directory"
      )
    ),
    host: Flag.String("host").pipe(
      Flag.withDescription(
        "The address the page listens on: 127.0.0.1, or a Tailscale address to answer from another device"
      ),
      Flag.withDefault("127.0.0.1")
    ),
    port: Flag.Int("port").pipe(
      Flag.withDescription("The port the page is served on"),
      Flag.withDefault(4480)
    ),
  },
  Effect.fn(function* (input) {
    return yield* decide(input.deck, {
      host: input.host,
      port: input.port,
    });
  })
).pipe(
  Command.withDescription(
    "The decisions an agent needs from you, one card at a time, answered by a key; answers saved as you go"
  )
);

const measureCommand = Command.make(
  "measure",
  {
    axe: Flag.Boolean("axe").pipe(
      Flag.withDescription(
        "With --checks: axe-core's contrast and target-size rules too, each with the ratio or the size it measured"
      ),
      Flag.withDefault(false)
    ),
    checks: Flag.Boolean("checks").pipe(
      Flag.withDescription(
        "Run the general design checks too: contrast, control edges, surface tones, the spacing scale, touching rows, clipped text, names that can't truncate, targets"
      ),
      Flag.withDefault(false)
    ),
    grid: Flag.Int("grid").pipe(
      Flag.withDescription(
        "With --checks: the spacing scale's step in px to check computed spacing against; 0 (the default) leaves it out, as a page's half steps look like values off the scale"
      ),
      Flag.withDefault(0)
    ),
    hover: Flag.Boolean("hover").pipe(
      Flag.withDescription(
        "With --checks: check again with every control drawn as hovered, for fills that touch and controls shown only on hover"
      ),
      Flag.withDefault(false)
    ),
    out: Flag.String("out").pipe(
      Flag.withDescription("A JSON file the findings are written to"),
      Flag.optional
    ),
    ratio: Flag.Finite("ratio").pipe(
      Flag.withDescription(
        "How many times the gap inside a group the gap between groups must be: the skill's 2"
      ),
      Flag.withDefault(2)
    ),
    root: Flag.String("root").pipe(
      Flag.withDescription("A CSS selector: the part of the page to measure"),
      Flag.withDefault("body")
    ),
    section: Flag.String("section").pipe(
      Flag.withDescription(
        "A gap's section (gaps/sections/<name>) whose checks.json takes this theme's findings, for recall --inputs checks; the page drawn at the section's commit"
      ),
      Flag.optional
    ),
    steps: Flag.String("steps").pipe(
      Flag.withDescription(
        "A module of steps run on the page first: export default [async (page) => {}]"
      ),
      Flag.optional
    ),
    stress: Flag.Boolean("stress").pipe(
      Flag.withDescription(
        "With --checks: lengthen a name in each list to see whether it truncates"
      ),
      Flag.withDefault(false)
    ),
    theme: Flag.ChoiceWithValue("theme", [
      ["dark", "dark"],
      ["light", "light"],
    ] as const).pipe(
      Flag.withDescription("The colour scheme the page is opened in"),
      Flag.withDefault("dark" as const)
    ),
    url: Argument.String("url").pipe(
      Argument.withDescription("The page to measure, rendered in Chrome")
    ),
  },
  Effect.fn(function* (input) {
    yield* measure(input.url, {
      checks: input.checks
        ? {
            axe: input.axe,
            grid: input.grid,
            hover: input.hover,
            nearTone: 0.045,
            stress: input.stress,
          }
        : undefined,
      out: Option.getOrUndefined(input.out),
      ratio: input.ratio,
      root: input.root,
      section: Option.getOrUndefined(input.section),
      steps: Option.getOrUndefined(input.steps),
      theme: input.theme,
    });
  })
).pipe(
  Command.withDescription(
    "Measure a rendered page: groups at least twice as far apart as the lines inside them, dividers on their bar's line"
  ),
  Command.provide(Browser.layer)
);

const outlineCommand = Command.make(
  "outline",
  {
    effort: Flag.String("effort").pipe(
      Flag.withDescription("How hard the model thinks"),
      Flag.withDefault("medium")
    ),
    force,
    model: model("gpt-6.1-sol", "that writes the outlines"),
    sections: Argument.String("sections").pipe(
      Argument.withDescription(
        "Sections of the data directory's gaps/sections/; all when none"
      ),
      Argument.variadic()
    ),
  },
  Effect.fn(function* (input) {
    yield* writeOutlines({
      effort: input.effort,
      force: input.force,
      model: input.model,
      sections: input.sections,
    });
  })
).pipe(
  Command.withDescription(
    "Write each gap section's outline from its code (parts, words, actions, states), for `recall --inputs outline`"
  )
);

const tidyCommand = Command.make(
  "tidy",
  {
    apply: Flag.Boolean("apply").pipe(
      Flag.withDescription("Remove them; without it, only list them"),
      Flag.withDefault(false)
    ),
  },
  Effect.fn(function* (input) {
    const { data } = yield* EvalsConfig;
    if (input.apply) {
      // Asked first, so what is listed is what goes; a check that fails removes nothing.
      const running = yield* runningLabJobs.pipe(
        Effect.catch(() => Effect.succeed(undefined))
      );
      if (running === undefined || running.length > 0) {
        yield* Console.log(
          running === undefined
            ? "Nothing removed: systemd could not say whether a lab job runs."
            : `Nothing removed: ${running.join(", ")} may be reading them. Run it again once they end.`
        );
        return;
      }
    }
    const found = yield* findScratch();
    const show = (file: string) => `  ${data.fromData(file)}`;
    const lines = [
      `Outside runs' own installs (reshoot installs them again): ${found.installs.length}`,
      ...found.installs.map(show),
      `Lab checkouts whose changes are all on main: ${found.checkouts.length}`,
      ...found.checkouts.map(show),
      `Jobs' logs older than 30 days: ${found.logs.length}`,
      ...found.logs.map(show),
      `Lab checkouts kept: ${found.kept.length}`,
      ...found.kept.map((k) => `${show(k.path)}: ${k.why}`),
    ];
    yield* Console.log(lines.join("\n"));
    if (!input.apply) {
      yield* Console.log("Nothing removed: --apply removes them.");
      return;
    }
    const stopped = yield* removeScratch(found);
    yield* Console.log(
      stopped === undefined
        ? "Removed."
        : `Stopped part way: ${stopped}. Run it again once it ends.`
    );
  })
).pipe(
  Command.withDescription(
    "List the data directory's scratch that nothing reads any more, and with --apply remove it (ADR 0112)"
  )
);

const catalogCommand = Command.make("catalog").pipe(
  Command.withDescription(
    "What the lab holds (screens, texts, books) and what read it: catalog.sqlite (ADR 0193)"
  ),
  Command.withSubcommands([
    Command.make("scan", {}, scan).pipe(
      Command.withDescription(
        "Every source and item in screens/, texts/ and books/, into the catalog"
      )
    ),
    Command.make(
      "backfill",
      {
        study: Flag.String("study").pipe(
          Flag.withDescription(
            "Only one study's notes: studies/<name>, from the data directory"
          ),
          Flag.optional
        ),
      },
      (input) => backfill(Option.getOrUndefined(input.study))
    ).pipe(
      Command.withDescription(
        "Every study's notes as uses of the items they are named for, with the aspects each study read and the tags it gave"
      )
    ),
    Command.make(
      "fresh",
      {
        aspect: Flag.String("aspect").pipe(
          Flag.withDescription(
            "Fresh for one aspect (surfaces) or field (color.mutedText): no study read it of them"
          ),
          Flag.optional
        ),
        kind: Flag.Literals("kind", ITEM_KINDS).pipe(
          Flag.withDescription("Only items of one kind"),
          Flag.optional
        ),
        limit: Flag.Int("limit").pipe(
          Flag.withDescription("How many to list"),
          Flag.withDefault(100)
        ),
        purpose: Flag.Literals("purpose", PURPOSES).pipe(
          Flag.withDescription("Fresh for what: no use for it yet"),
          Flag.withDefault("read" as const)
        ),
        source: Flag.String("source").pipe(
          Flag.withDescription("One source, by its folder's name"),
          Flag.optional
        ),
        tag: Flag.String("tag").pipe(
          Flag.withDescription(
            "Only items with this tag (screenKind:settings, theme:dark)"
          ),
          Flag.optional
        ),
      },
      (input) =>
        listFresh({
          aspect: Option.getOrUndefined(input.aspect),
          kind: Option.getOrUndefined(input.kind),
          limit: input.limit,
          purpose: input.purpose,
          source: Option.getOrUndefined(input.source),
          tag: Option.getOrUndefined(input.tag),
        })
    ).pipe(
      Command.withDescription(
        "The items no study has used for the purpose yet: id and path or URL"
      )
    ),
    Command.make("stats", {}, printStats).pipe(
      Command.withDescription("Items, read and fresh, per source and kind")
    ),
    Command.make(
      "aspects",
      {
        aspect: Flag.String("aspect").pipe(
          Flag.withDescription("Only one aspect"),
          Flag.optional
        ),
      },
      (input) => printAspects(Option.getOrUndefined(input.aspect))
    ).pipe(
      Command.withDescription(
        "Per source, how many items some study read each aspect of (color, surfaces, type…)"
      )
    ),
    Command.make(
      "tags",
      {
        limit: Flag.Int("limit").pipe(
          Flag.withDescription("How many to list"),
          Flag.withDefault(50)
        ),
        source: Flag.String("source").pipe(
          Flag.withDescription("One source, by its folder's name"),
          Flag.optional
        ),
      },
      (input) =>
        printTags({
          limit: input.limit,
          source: Option.getOrUndefined(input.source),
        })
    ).pipe(
      Command.withDescription(
        "The tags the studies gave items, and how many items have each"
      )
    ),
    Command.make("item", { id: Argument.String("id") }, (input) =>
      printItem(input.id)
    ).pipe(
      Command.withDescription(
        "One item: each study that read it, what it read, and its tags"
      )
    ),
    Command.make("check-skill", {}, checkSkill).pipe(
      Command.withDescription(
        "Fail when skills/ultrapaint names a source the catalog lists"
      )
    ),
  ]),
  Command.provide(Catalog.layer)
);

const jobFlags = {
  aspects: Flag.String("aspects").pipe(
    Flag.withDescription(
      "What a read job reads of each item, comma-separated: surfaces,type"
    ),
    Flag.optional
  ),
  dir: Flag.String("dir").pipe(
    Flag.withDescription(
      "Its folder, from the data directory, where its progress is counted (runs/<id> for a round, studies/<id> for a read)"
    ),
    Flag.optional
  ),
  estimate: Flag.Finite("estimate").pipe(
    Flag.withDescription("Points of the week's quota it is expected to take"),
    Flag.optional
  ),
  kind: Flag.Literals("kind", JOB_KINDS).pipe(
    Flag.withDescription(
      "read (a study reads items), round, or other; decides what its progress counts"
    ),
    Flag.optional
  ),
  note: Flag.String("note").pipe(
    Flag.withDescription("A line on it: why it stopped, what it found"),
    Flag.optional
  ),
  priority: Flag.Int("priority").pipe(
    Flag.withDescription(
      "1 first; a lower number runs before a higher one (3)"
    ),
    Flag.optional
  ),
  source: Flag.String("source").pipe(
    Flag.withDescription("The source a read job reads, by its folder's name"),
    Flag.optional
  ),
  spent: Flag.Finite("spent").pipe(
    Flag.withDescription("Points of the week's quota it took"),
    Flag.optional
  ),
  status: Flag.Literals("status", JOB_STATUSES).pipe(
    Flag.withDescription(
      "Set by hand: running, done, failed, dropped… (a job with a unit follows it by itself)"
    ),
    Flag.optional
  ),
  title: Flag.String("title").pipe(
    Flag.withDescription("What it does, in words"),
    Flag.optional
  ),
  total: Flag.Int("total").pipe(
    Flag.withDescription(
      "How many it has to do: a round's runs, a study's items"
    ),
    Flag.optional
  ),
  unit: Flag.String("unit").pipe(
    Flag.withDescription("The systemd unit it runs as (lab-<id>)"),
    Flag.optional
  ),
};

type JobInput = {
  readonly [K in keyof typeof jobFlags]: Option.Option<
    (typeof jobFlags)[K] extends Flag.Flag<Option.Option<infer A>> ? A : never
  >;
};

const jobFieldsOf = (input: JobInput) => ({
  aspects: Option.getOrUndefined(input.aspects)
    ?.split(",")
    .map((a) => a.trim())
    .filter((a) => a !== ""),
  dir: Option.getOrUndefined(input.dir),
  estimate: Option.getOrUndefined(input.estimate),
  kind: Option.getOrUndefined(input.kind),
  note: Option.getOrUndefined(input.note),
  priority: Option.getOrUndefined(input.priority),
  source: Option.getOrUndefined(input.source),
  spent: Option.getOrUndefined(input.spent),
  status: Option.getOrUndefined(input.status),
  title: Option.getOrUndefined(input.title),
  total: Option.getOrUndefined(input.total),
  unit: Option.getOrUndefined(input.unit),
});

const jobId = Argument.String("id").pipe(
  Argument.withDescription(
    "The job's name: a round's or a study's, as its unit is lab-<id>"
  )
);

const queueCommand = Command.make("queue").pipe(
  Command.withDescription(
    "The lab's jobs: what runs, what is queued next, what ended (ADR 0199)"
  ),
  Command.withSubcommands([
    Command.make("add", { id: jobId, ...jobFlags }, (input) =>
      Effect.gen(function* () {
        const fields = jobFieldsOf(input);
        if (fields.title === undefined) {
          return yield* new EvalsError({
            message: "queue add: --title says what the job does",
          });
        }
        const queue = yield* JobQueue;
        const job = yield* queue.add(input.id, {
          ...fields,
          title: fields.title,
        });
        yield* Console.log(`${job.status} ${job.id}: ${job.title}`);
      })
    ).pipe(Command.withDescription("Queue a job, or change one queued before")),
    Command.make("set", { id: jobId, ...jobFlags }, (input) =>
      Effect.gen(function* () {
        const queue = yield* JobQueue;
        const job = yield* queue.set(input.id, jobFieldsOf(input));
        yield* Console.log(`${job.status} ${job.id}: ${job.title}`);
      })
    ).pipe(
      Command.withDescription("Change a job: its status, what it spent, a note")
    ),
    Command.make("list", {}, () =>
      Effect.gen(function* () {
        yield* refreshJobs();
        yield* printQueue();
      })
    ).pipe(
      Command.withDescription(
        "The jobs, after following their units: running, queued by priority, then what ended"
      )
    ),
    Command.make(
      "stop",
      {
        percent: Argument.Finite("percent").pipe(
          Argument.withDescription(
            "How much of the week's quota the lab may use, in percent: 60 leaves 40% for the person"
          )
        ),
      },
      ({ percent }) =>
        Effect.gen(function* () {
          if (percent <= 0 || percent > 100) {
            return yield* new EvalsError({
              message:
                "queue stop: a percent of the week, above 0 and at most 100",
            });
          }
          const queue = yield* JobQueue;
          yield* queue.setStop(percent);
          yield* Console.log(
            `The lab stops at ${percent}% of the week's quota; the board measures against it.`
          );
        })
    ).pipe(
      Command.withDescription(
        "Set the person's stop: the share of the week's quota the lab may use, shown on the board"
      )
    ),
  ]),
  Command.provide(JobQueue.layer),
  Command.provide(SystemdUnits.layer),
  Command.provide(Catalog.layer)
);

const boardCommand = Command.make(
  "board",
  {
    publish: Flag.Boolean("publish").pipe(
      Flag.withDescription(
        "Also show it in HQ, through the MCP hub, when anything on it changed or half an hour passed"
      ),
      Flag.withDefault(false)
    ),
  },
  (input) =>
    writeBoard(input.publish).pipe(Effect.flatMap((file) => Console.log(file)))
).pipe(
  Command.withDescription(
    "The quota, the queue, the backlog and what was read of each source on one page: reports/board.html (ADR 0199)"
  ),
  Command.provide(Hq.layer),
  Command.provide(Quota.layer),
  Command.provide(JobQueue.layer),
  Command.provide(SystemdUnits.layer),
  Command.provide(Catalog.layer)
);

const gapsCommand = Command.make("gaps", {}, listGaps).pipe(
  Command.withDescription(
    "The design gaps of evals/gaps/: id, kind, status, title and the sections recall reviews"
  )
);

const recallCommand = Command.make(
  "recall",
  {
    concurrency: judgeFlags.concurrency,
    effort: Flag.String("effort").pipe(
      Flag.withDescription("How hard the reviewers and judges think"),
      Flag.withDefault("high")
    ),
    inputs: Flag.String("inputs").pipe(
      Flag.withDescription(
        "What the reviewers are shown, comma-separated: pictures (and code, with the skill to open), outline (a text outline, from `outline`), told (pictures and code, the rules in the prompt, no skill to open), untold (the same with no rules), checks (pictures and code with the skill, and what the checks measured: the section's checks.json, from `measure --section`)"
      ),
      Flag.withDefault("pictures")
    ),
    judgeModel: judgeFlags.judgeModel,
    models: Flag.String("models").pipe(
      Flag.withDescription(
        "The models that review, comma-separated, each with every version of the skill: opus, gpt-6.1-sol, cursor:<a model of cursor-agent --list-models>"
      ),
      Flag.withDefault("opus")
    ),
    name,
    rate: Flag.Boolean("rate").pipe(
      Flag.withDescription(
        "Write the deck rate-<name>: what no gap matched in the held-out sections, for the person to rate real or noise"
      ),
      Flag.withDefault(false)
    ),
    reviewsOnly: Flag.Boolean("reviews-only").pipe(
      Flag.withDescription(
        "Write the reviews and stop, with no judging, grouping or report: for reviewers whose quota ends before the judges' comes back; the next run of the round without it judges them"
      ),
      Flag.withDefault(false)
    ),
    runs: Flag.Int("runs").pipe(
      Flag.withDescription(
        "Reviews per section, version and model: under three, one gap's count says little"
      ),
      Flag.withDefault(3)
    ),
    // Positional arguments are read in the order of their keys, sorted: `name`, then `sections`.
    sections: Argument.String("sections").pipe(
      Argument.withDescription(
        "Sections of the data directory's gaps/sections/; all when none"
      ),
      Argument.variadic()
    ),
    skills: Flag.String("skills").pipe(
      Flag.withDescription(
        "The versions of the skill, comma-separated: built-in, candidates/<fix>"
      ),
      Flag.withDefault("built-in")
    ),
  },
  Effect.fn(function* (input) {
    const inputs = modelList(input.inputs);
    const unknown = inputs.filter(
      (i) => !(RECALL_INPUTS as readonly string[]).includes(i)
    );
    if (unknown.length > 0) {
      return yield* new EvalsError({
        message: `--inputs: ${unknown.join(", ")} is not one of ${RECALL_INPUTS.join(", ")}`,
      });
    }
    yield* recall({
      concurrency: input.concurrency,
      effort: input.effort,
      inputs: inputs as readonly RecallInput[],
      judgeModel: modelList(input.judgeModel)[0] ?? input.judgeModel,
      judges: modelList(input.judgeModel),
      models: modelList(input.models),
      rate: input.rate,
      reviewsOnly: input.reviewsOnly,
      round: input.name,
      runs: input.runs,
      sections: input.sections,
      skills: input.skills.split(",").map((s) => s.trim()),
    });
  })
).pipe(
  Command.withDescription(
    "Have reviewers with each version of the skill review the gaps' sections, and count what they found of the person's findings"
  )
);

const verifyCommand = Command.make(
  "verify",
  {
    concurrency: judgeFlags.concurrency,
    effort: Flag.String("effort").pipe(
      Flag.withDescription("How hard the skeptics think"),
      Flag.withDefault("high")
    ),
    name,
    skeptics: Flag.String("skeptics").pipe(
      Flag.withDescription(
        "The models that try to knock the findings down, comma-separated: each review gets the first that did not write it"
      ),
      Flag.withDefault("opus,gpt-6.1-sol")
    ),
  },
  Effect.fn(function* (input) {
    yield* verify({
      concurrency: input.concurrency,
      effort: input.effort,
      round: input.name,
      skeptics: modelList(input.skeptics),
    });
  })
).pipe(
  Command.withDescription(
    "Have a skeptic that did not write a recall round's reviews try to knock down each finding, and count what it kept"
  )
);

const proposeCommand = Command.make(
  "propose",
  {
    concurrency: judgeFlags.concurrency,
    effort: Flag.String("effort").pipe(
      Flag.withDescription("How hard the model thinks"),
      Flag.withDefault("high")
    ),
    gaps: Flag.Boolean("gaps").pipe(
      Flag.withDescription(
        "Make the calls on the findings the judges matched with a gap instead, and count how many of the person's problems a call would leave"
      ),
      Flag.withDefault(false)
    ),
    model: Flag.String("model").pipe(
      Flag.withDescription("The model that makes the calls, with the skill"),
      Flag.withDefault("opus")
    ),
    name,
  },
  Effect.fn(function* (input) {
    yield* (input.gaps ? proposeOnGaps : propose)({
      concurrency: input.concurrency,
      effort: input.effort,
      model: input.model,
      round: input.name,
    });
  })
).pipe(
  Command.withDescription(
    "Have a model with the skill make the call on each problem of a round's rating deck, fix or leave, so the person says only whether it is right"
  )
);

const fixesCommand = Command.make(
  "fixes",
  {
    concurrency: judgeFlags.concurrency,
    effort: Flag.String("effort").pipe(
      Flag.withDescription("How hard the model thinks"),
      Flag.withDefault("high")
    ),
    model: Flag.String("model").pipe(
      Flag.withDescription(
        "The model that checks the problems against today's code"
      ),
      Flag.withDefault("opus")
    ),
    name,
    rounds: Flag.String("rounds").pipe(
      Flag.withDescription(
        "The recall rounds whose rating decks say what is real, comma-separated"
      )
    ),
  },
  Effect.fn(function* (input) {
    yield* fixes({
      concurrency: input.concurrency,
      effort: input.effort,
      model: input.model,
      name: input.name,
      rounds: modelList(input.rounds),
    });
  })
).pipe(
  Command.withDescription(
    "Check what recall rounds' rating decks found real in the editor's panels against today's code, and write the fixes that still hold as a deck"
  )
);

const tellsCommand = Command.make(
  "tells",
  {
    concurrency: judgeFlags.concurrency,
    effort: Flag.String("effort").pipe(
      Flag.withDescription("How hard the model thinks"),
      Flag.withDefault("medium")
    ),
    model: Flag.String("model").pipe(
      Flag.withDescription("The model that counts the marks"),
      Flag.withDefault("opus")
    ),
    name,
    rounds: Flag.String("rounds").pipe(
      Flag.withDescription("The rounds whose runs are counted, comma-separated")
    ),
  },
  Effect.fn(function* (input) {
    yield* tells({
      concurrency: input.concurrency,
      effort: input.effort,
      model: input.model,
      name: input.name,
      rounds: modelList(input.rounds),
    });
  })
).pipe(
  Command.withDescription(
    "Count the marks of a generated page (eyebrows, gradient text, icon tiles, …) in rounds' runs, per round"
  )
);

const catchableCommand = Command.make(
  "catchable",
  {
    batch: Flag.Int("batch").pipe(
      Flag.withDescription("Findings sorted per question"),
      Flag.withDefault(20)
    ),
    concurrency: judgeFlags.concurrency,
    decks: Flag.String("decks").pipe(
      Flag.withDescription(
        "Decision decks whose findings answered real are sorted too, comma-separated"
      ),
      Flag.withDefault("")
    ),
    effort: Flag.String("effort").pipe(
      Flag.withDescription("How hard the model thinks"),
      Flag.withDefault("medium")
    ),
    model: model("gpt-6.1-sol", "that sorts the findings"),
    name,
    panels: Flag.String("panels").pipe(
      Flag.withDescription(
        "Rounds whose panel findings (panel.json) are sorted too, comma-separated"
      ),
      Flag.withDefault("")
    ),
  },
  Effect.fn(function* (input) {
    yield* catchable({
      batch: input.batch,
      concurrency: input.concurrency,
      decks: modelList(input.decks),
      effort: input.effort,
      model: input.model,
      name: input.name,
      panels: modelList(input.panels),
    });
  })
).pipe(
  Command.withDescription(
    "Sort every design finding by how it could have been caught: by code, by a text outline, or only by eye"
  )
);

const triageCommand = Command.make(
  "triage",
  {
    all: Flag.Boolean("all").pipe(
      Flag.withDescription(
        "Read every logged finding, not only those after the last applied triage"
      ),
      Flag.withDefault(false)
    ),
    apply: Flag.Boolean("apply").pipe(
      Flag.withDescription(
        "Write what was kept in the deck into evals/gaps/, and start the next triage after these findings"
      ),
      Flag.withDefault(false)
    ),
    concurrency: Flag.Int("concurrency").pipe(
      Flag.withDescription("Problems checked at once"),
      Flag.withDefault(3)
    ),
    effort: Flag.String("effort").pipe(
      Flag.withDescription("How hard the models think"),
      Flag.withDefault("high")
    ),
    grouper: Flag.String("grouper").pipe(
      Flag.withDescription("The model that groups the findings into problems"),
      Flag.withDefault("gpt-6.1-sol")
    ),
    minDesigns: Flag.Int("min-designs").pipe(
      Flag.withDescription("A problem recurs once found in this many designs"),
      Flag.withDefault(2)
    ),
    minModels: Flag.Int("min-models").pipe(
      Flag.withDescription("…or once found by this many review models"),
      Flag.withDefault(2)
    ),
    models: Flag.String("models").pipe(
      Flag.withDescription(
        "The models that check each recurring problem, on different providers, comma-separated"
      ),
      Flag.withDefault("opus,gpt-6.1-sol")
    ),
    name: Argument.String("name").pipe(
      Argument.withDescription("The run, in the data directory's triage/")
    ),
  },
  Effect.fn(function* (input) {
    if (input.apply) {
      return yield* applyTriage(input.name);
    }
    yield* triage({
      all: input.all,
      concurrency: input.concurrency,
      effort: input.effort,
      grouper: input.grouper,
      minDesigns: input.minDesigns,
      minModels: input.minModels,
      models: modelList(input.models),
      name: input.name,
    });
  })
).pipe(
  Command.withDescription(
    "Turn the findings log's recurring problems into draft gaps, checked by review models, for the person to keep in a deck"
  )
);

const offSystemCommand = Command.make(
  "off-system",
  {
    rounds: Argument.String("rounds").pipe(
      Argument.withDescription("Rounds whose runs' pages are checked"),
      Argument.atLeast(1)
    ),
  },
  Effect.fn(function* (input) {
    yield* offSystem(input.rounds);
  })
).pipe(
  Command.withDescription(
    "Count the values each run's pages set for themselves where the design system has a token"
  )
);

const panelCommand = Command.make(
  "panel",
  {
    concurrency: judgeFlags.concurrency,
    effort: reviewFlags.effort,
    judgeModel: judgeFlags.judgeModel,
    models: Flag.String("models").pipe(
      Flag.withDescription(
        "The panel: the models that review every section of every run, comma-separated (opus, gpt-6.1-sol, cursor:grok-4.7-high)"
      ),
      Flag.withDefault("opus")
    ),
    rounds: Argument.String("rounds").pipe(
      Argument.withDescription(
        "Rounds whose finished designs the panel reviews"
      ),
      Argument.atLeast(1)
    ),
  },
  Effect.fn(function* (input) {
    yield* panel(input.rounds, {
      concurrency: input.concurrency,
      effort: input.effort,
      judgeModel: input.judgeModel,
      models: modelList(input.models),
    });
  })
).pipe(
  Command.withDescription(
    "Score finished designs by what a fixed panel of fresh reviewers still finds in each section"
  ),
  Command.provide(Browser.layer)
);

Command.make("design-evals").pipe(
  Command.withDescription(
    "Find what the shipped design skill fails to teach, by remaking good screens and comparing"
  ),
  Command.withSubcommands([
    captureCommand,
    briefCommand,
    setupHostCommand,
    roundCommand,
    generateCommand,
    reshootCommand,
    judgeCommand,
    reportCommand,
    galleryCommand,
    patternsCommand,
    extractCommand,
    judgeComponentsCommand,
    studyCommand,
    freezeCommand,
    sectionsCommand,
    reviewCommand,
    learnCommand,
    compareCommand,
    pairwiseCommand,
    varietyCommand,
    gapsCommand,
    catalogCommand,
    queueCommand,
    boardCommand,
    tidyCommand,
    recallCommand,
    verifyCommand,
    proposeCommand,
    fixesCommand,
    tellsCommand,
    panelCommand,
    decideCommand,
    measureCommand,
    catchableCommand,
    triageCommand,
    offSystemCommand,
    outlineCommand,
  ]),
  Command.run({ version: "0.0.0" }),
  Effect.provide(
    Models.layer.pipe(
      Layer.provideMerge(NodeServices.layer),
      // The only place the evals read their environment.
      Layer.provideMerge(EvalsConfig.layerFrom(process.env))
    )
  ),
  NodeRuntime.runMain
);
