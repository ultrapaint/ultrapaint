/**
 * `ultrapaint pngs` (ADR 0009): the pages' PNGs from a terminal, for a person or an agent. Alone it
 * says where they are kept and how many are up to date; `--keep` changes the place, as Settings ›
 * Sources does, and `--redraw` draws those of an earlier version again, as Redraw all does.
 *
 * The project's server does all of it, the running one or one started for the command (ADR 0003),
 * which draws nothing of its own accord (`ServerConfig.quiet`). The command asks, prints how far
 * it is on stderr and the answer on stdout, and exits with 0 when every PNG is up to date, 1 when
 * some are not, and 2 when it could not do its work.
 */
import { plural } from "@ultrapaint/shared/text";
import {
  Console,
  Effect,
  FileSystem,
  Logger,
  Option,
  Path,
  Predicate,
  Schema,
  Stream,
} from "effect";
import { Command, Flag } from "effect/cli";
import { QUIET_ENV } from "./config.ts";
import { serveFlag } from "./mcp-command.ts";
import {
  end,
  locate,
  relayOptions,
  ServerUnanswered,
  stop,
} from "./project-server.ts";
import { MCP_TOKEN_HEADER } from "./services/mcp/access.ts";
import { PNGS_PATH, PNGS_TYPE } from "./services/pngs-route.ts";
import {
  type ChangedFile,
  type PngsAnswer,
  type PngsAsked,
  PngsLine,
  type PngsProgress,
} from "./services/pngs-run.ts";
import { within } from "./services/project-paths.ts";
import { configProblem } from "./services/settings.ts";
import { projectAt, userDirFlag } from "./storage-resolve.ts";

const list = (items: readonly string[]) => items.map((item) => `- ${item}`);

/** A name a shell reads as one, whatever is in it. */
const PLAIN_RE = /^[\w./@+-]+$/;
const shellName = (name: string) =>
  PLAIN_RE.test(name) ? name : `'${name.replaceAll("'", "'\\''")}'`;

/** A name that is a way up alone: `.`, `../..`. */
const DOTS_RE = /^[./\\]+$/;

const DID = { added: "new", changed: "changed", removed: "removed" } as const;

/** How many PNGs are not as they should be: what a next run still has to do. */
const leftOf = ({ counts, elsewhere, undrawn, unread }: PngsAnswer) =>
  counts.earlier + counts.waiting + elsewhere + undrawn.length + unread.length;

/** 0: nothing is left to draw; 1: some PNGs are old, or were not drawn. */
export const pngsExit = (answer: PngsAnswer): 0 | 1 =>
  answer.place === "off" || leftOf(answer) === 0 ? 0 : 1;

/** How many PNGs are up to date, and how many are not. */
const standingSaid = ({
  counts,
  others,
  place,
  unread,
}: PngsAnswer): readonly string[] => {
  const { earlier, upToDate, waiting } = counts;
  const total = earlier + upToDate + waiting;
  if (place === "off") {
    return [];
  }
  if (total === 0) {
    return unread.length + others.length === 0
      ? ["There are no pages yet."]
      : [];
  }
  return [
    total === upToDate
      ? `${total === 1 ? "The one PNG is" : `All ${total} PNGs are`} up to date.`
      : `${upToDate} up to date, ${earlier} from an earlier version, ${waiting} waiting to be drawn.`,
  ];
};

/** The pages left without an up-to-date PNG, and why. */
const notDrawnSaid = (
  { undrawn, unread }: PngsAnswer,
  nameOf: (file: string) => string
): readonly string[] => {
  const reasons = new Map<string, string[]>();
  for (const { page, reason } of undrawn) {
    reasons.set(reason, [...(reasons.get(reason) ?? []), nameOf(page)]);
  }
  const told = new Set(undrawn.map(({ page }) => page));
  const notRead = unread.filter((page) => !told.has(page));
  return [
    ...[...reasons].flatMap(([reason, pages]) => [
      "",
      `Not drawn, and left with the PNG ${pages.length === 1 ? "it" : "they"} had, if any (${pages.length}): ${reason}`,
      ...list(pages),
    ]),
    ...(notRead.length === 0
      ? []
      : [
          "",
          `Not readable, so with no PNG (${notRead.length}):`,
          ...list(notRead.map(nameOf)),
        ]),
  ];
};

/** A server's answer in words, each file named from `cwd` as `git add` and `--replace` take it. */
export const pngsSaid = (
  path: Path.Path,
  answer: PngsAnswer,
  asked: PngsAsked
): string => {
  const { counts, elsewhere, folder = "", others, place } = answer;
  const isCommitted = (file: string) =>
    within(path, answer.root, file) && !within(path, answer.stateDir, file);
  const nameOf = (file: string) =>
    isCommitted(file) ? path.relative(asked.cwd, file) || "." : file;

  // Out of the repository, they leave removals to commit there, which are told of below. The
  // settings file is to commit too, and is no PNG.
  const none = answer.changed?.some(
    ({ file, from = file }) => from.endsWith(".png") && isCommitted(from)
  )
    ? ""
    : ": there are none to commit";
  // `.` and `..` name a folder badly before a full stop.
  const beside = DOTS_RE.test(nameOf(folder)) ? folder : nameOf(folder);

  const kept = {
    computer: [
      `PNGs are kept on this computer only, in ${nameOf(folder)}${none}.`,
    ],
    off: [
      "PNGs are off.",
      ...(answer.written === 0
        ? []
        : [
            `${plural(answer.written, "PNG")} Ultrapaint saved before ${answer.written === 1 ? "stays where it is, and is" : "stay where they are, and are"} not kept up to date.`,
          ]),
      "`ultrapaint pngs --keep repository --redraw` keeps one of every page in the repository, beside its file; `--keep computer` keeps them on this computer only.",
    ],
    repository: [
      `PNGs are kept in the repository, beside each page's file in ${beside}.`,
    ],
  }[place];

  const other = place === "computer" ? "in the repository" : "on this computer";
  const still =
    elsewhere === 0
      ? []
      : [
          `${plural(elsewhere, "PNG")} of ${elsewhere === 1 ? "a page is" : "pages are"} still ${other}, and not moved here yet.`,
        ];
  const next =
    !asked.redraw &&
    place !== "off" &&
    counts.earlier + counts.waiting + elsewhere > 0
      ? ["`ultrapaint pngs --redraw` brings all of them up to date."]
      : [];

  const notOurs =
    others.length === 0
      ? []
      : [
          "",
          `Not saved by Ultrapaint, and left as ${others.length === 1 ? "it is" : "they are"} (${others.length}):`,
          ...list(others.map(nameOf)),
          `To have Ultrapaint's own instead, name ${others.length === 1 ? "it" : "each"}: \`ultrapaint pngs --redraw --replace ${shellName(nameOf(others[0] ?? ""))}\``,
        ];

  return [
    ...kept,
    ...standingSaid(answer),
    ...still,
    ...next,
    ...notDrawnSaid(answer, nameOf),
    ...notOurs,
    ...(answer.changed === undefined
      ? []
      : ["", ...changesSaid(answer.changed, answer.git, isCommitted, nameOf)]),
  ].join("\n");
};

/** What a run changed: what there is to commit, and what is on this computer only. */
const changesSaid = (
  changed: readonly ChangedFile[],
  git: boolean,
  isCommitted: (file: string) => boolean,
  nameOf: (file: string) => string
): readonly string[] => {
  if (changed.length === 0) {
    return ["No file was changed."];
  }
  const toCommit: string[] = [];
  const here: string[] = [];
  for (const { did, file, from } of changed) {
    if (did === "moved") {
      toCommit.push(
        isCommitted(file)
          ? `${nameOf(file)} (moved from this computer)`
          : `${nameOf(from ?? file)} (moved to this computer)`
      );
    } else {
      (isCommitted(file) ? toCommit : here).push(
        `${nameOf(file)} (${DID[did]})`
      );
    }
  }
  return [
    ...(toCommit.length === 0
      ? []
      : [
          git
            ? `Changed in the repository, for you to commit (${toCommit.length}):`
            : `Changed in the project's folder (${toCommit.length}):`,
          ...list(toCommit),
        ]),
    ...(here.length === 0
      ? []
      : [`Changed on this computer only (${here.length}):`, ...list(here)]),
  ];
};

const NO_PROJECT =
  "No saved Ultrapaint project here: run it in the project's folder, the one with ultrapaint.config.json. A project that is not saved yet is saved in the editor first.";

const decodeLine = Schema.decodeUnknownOption(Schema.fromJsonString(PngsLine));

/** Says how far the drawing is: who draws, once, and then every so many PNGs. */
const progressSaid = () => {
  const EVERY = 10;
  let said = false;
  return ({ done, editor, total }: PngsProgress) => {
    if (!said) {
      said = true;
      return Console.error(
        editor
          ? `[ultrapaint] Drawing ${plural(total, "PNG")} in the editor that is open.`
          : `[ultrapaint] Drawing ${plural(total, "PNG")} in a browser of Ultrapaint's own, as no editor is open. The first time can take a while.`
      );
    }
    return done > 0 && done % EVERY === 0
      ? Console.error(`[ultrapaint] ${done} of ${total} done.`)
      : Effect.void;
  };
};

/** Asks the project's server, and gives its answer; it is stopped once the scope closes. */
const ask = Effect.fnUntraced(function* (
  target: { readonly token: string; readonly url: string },
  asked: PngsAsked
) {
  const lost = (error: unknown) =>
    new ServerUnanswered({
      message: `Ultrapaint did not answer at ${target.url}: ${Predicate.isError(error) ? error.message : String(error)}`,
    });
  const aborted = yield* Effect.acquireRelease(
    Effect.sync(() => new AbortController()),
    (controller) => Effect.sync(() => controller.abort())
  );
  const response = yield* Effect.tryPromise({
    catch: lost,
    try: () =>
      fetch(new URL(PNGS_PATH, target.url), {
        body: JSON.stringify(asked),
        headers: {
          "content-type": "application/json",
          [MCP_TOKEN_HEADER]: target.token,
        },
        method: "POST",
        signal: aborted.signal,
      }),
  });
  const { body } = response;
  const type = response.headers.get("content-type") ?? "";
  if (!(response.ok && type.startsWith(PNGS_TYPE)) || body === null) {
    return yield* new ServerUnanswered({
      message: `The editor that runs for this project does not know this command (it answered ${response.status}): it may be from an earlier version. Close it, then run this again.`,
    });
  }
  const say = progressSaid();
  const last = yield* Stream.fromReadableStream({
    evaluate: () => body,
    onError: lost,
  }).pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.filter((line) => line !== ""),
    Stream.mapEffect((line) =>
      Effect.mapError(
        Effect.fromOption(decodeLine(line)),
        () =>
          new ServerUnanswered({
            message: "Ultrapaint answered something this command cannot read.",
          })
      )
    ),
    Stream.tap((line) =>
      "progress" in line ? say(line.progress) : Effect.void
    ),
    Stream.runLast
  );
  if (Option.isNone(last) || "progress" in last.value) {
    return yield* new ServerUnanswered({
      message:
        "The editor stopped before it was done. Every PNG is whole: run this again for the rest.",
    });
  }
  if ("refused" in last.value) {
    return yield* new ServerUnanswered({ message: last.value.refused });
  }
  return last.value.answer;
});

export const pngsCommand = Command.make(
  "pngs",
  {
    keep: Flag.Literals("keep", ["repository", "computer", "off"]).pipe(
      Flag.withDescription(
        "Keep the PNGs in the repository beside their pages, on this computer only, or nowhere: those saved move along, and pages without one get theirs"
      ),
      Flag.optional
    ),
    redraw: Flag.Boolean("redraw").pipe(
      Flag.withDescription(
        "Draw every PNG that is not up to date, those of an earlier version too"
      ),
      Flag.withDefault(false)
    ),
    replace: Flag.String("replace").pipe(
      Flag.withDescription(
        "With --redraw: a PNG Ultrapaint did not save that its own may take the place of; once for each"
      ),
      Flag.atLeast(0)
    ),
    serve: serveFlag,
    userDir: userDirFlag,
  },
  Effect.fn(
    function* (input) {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const keep = Option.getOrUndefined(input.keep);
      if (input.replace.length > 0 && !input.redraw) {
        return yield* stop("--replace goes with --redraw.");
      }
      if (keep === "off" && input.redraw) {
        return yield* stop(
          "--keep off and --redraw do not go together: once PNGs are off, none is drawn."
        );
      }
      const cwd = yield* fs.realPath(process.cwd());
      const project = yield* projectAt(cwd);
      if (Option.isNone(project)) {
        return yield* stop(NO_PROJECT);
      }
      const { configPath, dir } = project.value;
      const problem = yield* configProblem(
        yield* fs.readFileString(configPath)
      );
      if (problem !== null) {
        return yield* stop(
          `${configPath} does not read, so nothing was changed: ${problem}`
        );
      }
      const target = yield* locate(dir, relayOptions(input), {
        [QUIET_ENV]: "1",
      });
      const asked: PngsAsked = {
        cwd,
        ...(keep !== undefined && { keep }),
        redraw: input.redraw,
        replace: input.replace,
      };
      const answer = yield* ask(target, asked);
      yield* Console.log(pngsSaid(path, answer, asked));
      process.exitCode = pngsExit(answer);
    },
    Effect.catchTags({
      PlatformError: (error) => stop(error.message),
      ServerUnanswered: (error) => stop(error.message),
    }),
    Effect.scoped,
    // Stdout is the answer's: the logs go to stderr.
    Effect.provideService(Logger.LogToStderr, true),
    Effect.andThen(end)
  )
).pipe(
  Command.withDescription(
    "Say where the pages' PNGs are kept and how many are up to date, move them, or bring them up to date (ADR 0009)"
  )
);
