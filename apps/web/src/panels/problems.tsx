/**
 * Problems' panel (ADR 0016): what the design system's files and the sync say needs fixing, and
 * the instances of a variant member a look takes out (ADR 0015) and the pages' PNGs that are not
 * up to date (ADR 0009), grouped by where it is read from, each with what it costs and its fix: a
 * chat drafted to fix it, the Sync for a step that waits there, the instances moved to a member
 * the look offers, or Redraw all; its menu shows it in its file, or leaves a warning
 * as it is, for the person or the project. Fix all drafts one chat for every problem an agent
 * can fix. The rail shows its item only while there is something here, so none is said only when
 * the last one was fixed with the panel open.
 */
import {
  CircleAlert,
  CircleCheck,
  Ellipsis,
  EyeOff,
  FileCode,
  RefreshCw,
  Sparkles,
  TriangleAlert,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { IconButton } from "../components/icon-button.tsx";
import { PanelEmpty } from "../components/panel.tsx";
import {
  fixPrompt,
  ignorable,
  type Problem,
  type ProblemSource,
} from "../lib/problems.ts";
import { movedTo, type RemovedMember } from "../lib/removed-members.ts";
import { startPrompt } from "../lib/start-thread.ts";
import { api } from "../state/connection.ts";
import { useDesignSystemSetup } from "../state/design-system-setup.ts";
import { applyEdits } from "../state/documents.ts";
import {
  redrawAll,
  redrawingWords,
  useCompanionsRead,
  usePagePngs,
} from "../state/page-pngs.ts";
import { showLeftPanel } from "../state/panels.ts";
import { setIgnored, useProblemIds, useProblems } from "../state/problems.ts";
import { reportError } from "../state/project.ts";
import { RowMessage } from "./settings-group.tsx";

const QUOTED = /`([^`]+)`/;

/** A problem's words, a token's name between backticks set in code. */
const Words = ({ text }: { text: string }) =>
  text.split(QUOTED).map((part, i) =>
    i % 2 === 1 ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one sentence, in its order.
      <span className="text-foreground" key={i}>
        {part}
      </span>
    ) : (
      part
    )
  );

const fix = (problems: readonly Problem[]) => startPrompt(fixPrompt(problems));

/** The Sync, where a waiting step is answered: the Design system panel, on its Sync view. */
const reviewSync = () => {
  useDesignSystemSetup.getState().show(true);
  showLeftPanel("designSystem");
};

const SeverityIcon = ({ problem }: { problem: Problem }) => {
  if (problem.fix === "sync") {
    return <RefreshCw className="size-3.5 text-muted-foreground" />;
  }
  return problem.severity === "error" ? (
    <CircleAlert className="size-3.5 text-destructive" />
  ) : (
    <TriangleAlert className="size-3.5 text-warning" />
  );
};

/** Opens where the problem is written in the person's code editor, at its line. */
const showInFile = (file: NonNullable<Problem["file"]>) =>
  api()
    .request("files.open", {
      path: file.path,
      ...(file.at ? { at: file.at } : {}),
    })
    .catch(reportError);

/**
 * A problem's other actions: where it is written, and leaving it as it is, for the person or for
 * everyone on the project (ADR 0016). Settings lists what was left, to list it again.
 */
const More = ({ problem }: { problem: Problem }) => {
  const present = useProblemIds();
  const { file } = problem;
  const leave = ignorable(problem);
  if (!(file || leave)) {
    return null;
  }
  return (
    <Menu>
      <MenuTrigger
        render={
          <IconButton
            className="text-muted-foreground"
            size="icon-sm"
            tooltip="More"
          />
        }
      >
        <Ellipsis />
      </MenuTrigger>
      <MenuContent align="start" className="w-52">
        {file ? (
          <MenuItem onSelect={() => showInFile(file)}>
            <FileCode />
            Show in file
          </MenuItem>
        ) : null}
        {file && leave ? <MenuSeparator /> : null}
        {leave ? (
          <>
            <MenuItem
              onSelect={() => setIgnored(problem.id, "me", true, present)}
            >
              <EyeOff />
              Ignore for me
            </MenuItem>
            <MenuItem
              onSelect={() => setIgnored(problem.id, "project", true, present)}
            >
              <Users />
              Ignore for the project
            </MenuItem>
          </>
        ) : null}
      </MenuContent>
    </Menu>
  );
};

/**
 * A member a look takes out (ADR 0015): its instances moved to a member the look offers, every
 * page's in one undo step.
 */
const MoveTo = ({ move }: { move: RemovedMember }) => (
  <Menu>
    <MenuTrigger render={<Button size="sm" variant="secondary" />}>
      Move to…
    </MenuTrigger>
    <MenuContent align="start">
      {move.to.map((member) => (
        <MenuItem
          key={member}
          onSelect={() =>
            applyEdits(
              movedTo(move, member),
              `Move ${move.component}'s ${move.member} to ${member}`
            )
          }
        >
          {member}
        </MenuItem>
      ))}
    </MenuContent>
  </Menu>
);

/** Redraw all (ADR 0009), saying how far it is. */
const Redraw = () => {
  const redrawing = usePagePngs((s) => s.companions?.png.redrawing);
  return (
    <Button
      disabled={Boolean(redrawing)}
      onClick={redrawAll}
      size="sm"
      variant="secondary"
    >
      {redrawing ? redrawingWords(redrawing) : "Redraw all"}
    </Button>
  );
};

/** A problem's fix: the Sync's review, its instances moved, or a chat drafted for an agent. */
const Fix = ({ problem }: { problem: Problem }) => {
  if (problem.fix === "sync") {
    return (
      <Button onClick={reviewSync} size="sm" variant="secondary">
        Review
      </Button>
    );
  }
  if (problem.fix === "member" && problem.move) {
    return <MoveTo move={problem.move} />;
  }
  if (problem.fix === "redraw") {
    return <Redraw />;
  }
  return (
    <Button onClick={() => fix([problem])} size="sm" variant="secondary">
      Fix with agent
    </Button>
  );
};

/** One problem: what is wrong, what it costs, and its fix under them, on the text's edge. */
const Row = ({ problem }: { problem: Problem }) => (
  <li
    aria-label={problem.title.replaceAll("`", "")}
    className="mx-2 grid grid-cols-[0.875rem_1fr] gap-x-2 gap-y-0.5 rounded-md px-2 py-2"
  >
    <span className="flex h-5 items-center">
      <SeverityIcon problem={problem} />
    </span>
    <p className="min-w-0 break-words font-body-medium">
      <Words text={problem.title} />
    </p>
    {problem.detail ? (
      <p
        className={cn(
          "col-start-2 min-w-0 break-words font-body-small text-muted-foreground",
          // A sync step says all of itself in the Sync, a click away.
          problem.fix === "sync" && "line-clamp-3"
        )}
      >
        <Words text={problem.detail} />
      </p>
    ) : null}
    <div className="col-start-2 flex items-center gap-1 pt-1.5">
      <Fix problem={problem} />
      <More problem={problem} />
    </div>
  </li>
);

/** What Redraw all says under the PNGs' problems: why the last one left some as they were. */
const RedrawSaid = () => {
  const { companions, problem } = usePagePngs();
  return (
    <>
      <span className="sr-only" role="status">
        {companions?.png.redrawing ? "Redrawing" : ""}
      </span>
      {problem ? (
        <div className="mx-4 mt-1">
          <RowMessage kind="error">{problem}</RowMessage>
        </div>
      ) : null}
    </>
  );
};

/** A group's name over its rows: the file it is read from, Sync or PNGs. */
const Heading = ({ source }: { source: ProblemSource }) => (
  <h3 className="flex h-9 items-end px-4 pb-1 font-body-small text-muted-foreground">
    {source}
  </h3>
);

/** The problems in their groups, in the order they come. */
const groupsOf = (problems: readonly Problem[]) => {
  const groups: { problems: Problem[]; source: ProblemSource }[] = [];
  for (const problem of problems) {
    const last = groups.at(-1);
    if (last?.source === problem.source) {
      last.problems.push(problem);
    } else {
      groups.push({ problems: [problem], source: problem.source });
    }
  }
  return groups;
};

export const Problems = () => {
  const problems = useProblems();
  const fixable = problems.filter((p) => p.fix === "agent");
  useCompanionsRead();
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-1.5 pr-2 pl-4">
        <h2 className="font-heading-xsmall">Problems</h2>
        {problems.length > 0 ? (
          <span className="font-body-medium text-muted-foreground tabular-nums">
            {problems.length}
          </span>
        ) : null}
      </div>
      {problems.length === 0 ? (
        <PanelEmpty icon={<CircleCheck />} title="No problems">
          The design system’s files read, the sync waits for nothing, no
          instance keeps a variant its look took out, and no PNG needs Redraw
          all.
        </PanelEmpty>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto pb-2">
          {groupsOf(problems).map((group) => (
            <section aria-label={group.source} key={group.source}>
              <Heading source={group.source} />
              <ul>
                {group.problems.map((problem) => (
                  <Row key={problem.id} problem={problem} />
                ))}
              </ul>
              {group.source === "PNGs" ? <RedrawSaid /> : null}
            </section>
          ))}
        </div>
      )}
      {fixable.length > 1 ? (
        <div className="shrink-0 border-border border-t p-3">
          <Button className="w-full" onClick={() => fix(fixable)}>
            <Sparkles data-icon="inline-start" />
            Fix all with agent
          </Button>
        </div>
      ) : null}
    </div>
  );
};
