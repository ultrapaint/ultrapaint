/**
 * Design system's panel (ADR 0016): the navigation of its board view, from the page canvas
 * or a board view alike. The Foundations the design system has data for, then the Patterns (ADR
 * 0194), how the product behaves, then the Guidelines, DESIGN.md's sections, with a search over
 * the tokens;
 * the item open is lit, a click opens another. The Sync and `/init` are in its title, and the
 * Sync's view takes its place while the set-up is shown. A project with no design system of its
 * own sees the default look's foundations, and the ways to make its own (ADR 0007). A file of the
 * design system that does not read is said over the list, in the foundations' place when it is
 * `design-system.json`, and so is a face it names that cannot be loaded (ADR 0013). What needs
 * fixing (DESIGN.md's linter, what the tokens file left out, a face not loaded, a step the sync
 * waits on) is Problems', on the rail (ADR 0016).
 */
import { DESIGN_SYSTEM_FILE } from "@ultrapaint/contracts/design-system";
import type { PatternEntry } from "@ultrapaint/contracts/patterns";
import {
  ChevronDown,
  Ellipsis,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { patternsOf } from "../boards/pattern-boards.ts";
import {
  foundationsOf,
  guidelinesOf,
  type SystemItem,
} from "../boards/system-boards.ts";
import { CutText } from "../components/cut-text.tsx";
import { FileProblem } from "../components/file-problem.tsx";
import { IconButton } from "../components/icon-button.tsx";
import { NoFolder } from "../components/no-folder.tsx";
import { PanelEmpty } from "../components/panel.tsx";
import { pickFigmaFile } from "../lib/import-figma.ts";
import { openLookPage } from "../lib/look-page.ts";
import {
  changePatternWithAgent,
  deletePattern,
} from "../lib/pattern-actions.ts";
import { faceWords, reasonOf } from "../lib/problems.ts";
import {
  makeSystemFromCode,
  startInit,
  startTask,
} from "../lib/start-thread.ts";
import { openBoard, useBoard } from "../state/board.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useDesignSystemSetup } from "../state/design-system-setup.ts";
import { useLookPage } from "../state/look-page.ts";
import { usePatterns } from "../state/patterns.ts";
import { useProject } from "../state/project.ts";
import { LookPanel } from "./look-panel.tsx";
import { problemParts } from "./page-problem.ts";
import { SyncView } from "./sync.tsx";

const showSetup = () => useDesignSystemSetup.getState().show(true);
const hideSetup = () => useDesignSystemSetup.getState().show(false);

/** A group's name over its rows: small and muted, as the rows say what it holds. */
const Heading = ({ children }: { children: string }) => (
  <h3 className="flex h-9 items-end px-4 pb-1.5 font-body-small text-muted-foreground">
    {children}
  </h3>
);

/** The values' file (ADR 0013), beside `design-system.json` in the designs directory. */
const DESIGN_TOKENS_FILE = "design.tokens.json";

/**
 * One of the design system's two files does not read (ADR 0013), said over the list: with
 * `design-system.json` nothing of it is listed and designs are drawn in the default look; with
 * the tokens file (`tokens`) the foundations are listed with the values the other file and the
 * code have. The server reads the file again when it is saved, so nothing here asks it to.
 */
const FilesProblem = ({
  problem,
  tokens,
}: {
  problem: string;
  tokens: boolean;
}) => {
  const designsDir = useProject((s) => s.settings?.designsDir);
  const name = tokens ? DESIGN_TOKENS_FILE : DESIGN_SYSTEM_FILE;
  const file = designsDir ? `${designsDir}/${name}` : name;
  return (
    <FileProblem
      className="mx-2 mb-2"
      parts={problemParts(reasonOf(problem))}
      role="alert"
      title={tokens ? "Not a valid tokens file." : "Not a valid design system."}
    >
      Fix it in <span className="text-foreground">{file}</span>
      {tokens
        ? ": the values are design-system.json’s and the code’s until then."
        : ": designs use Ultrapaint’s default look until then."}
    </FileProblem>
  );
};

/** Words with code between backticks, as pieces of a sentence: the odd ones set in code. */
const inCode = (text: string) =>
  text
    .split("`")
    .map((piece, i) => ({ code: i % 2 === 1, text: piece }))
    .filter((piece) => piece.text !== "");

/**
 * The faces the design system names that cannot be loaded (ADR 0013), said over the list: each
 * by its name, where its font says it comes from and what to do. The frames still draw, in a
 * fallback face; the server checks again each time the design system is read.
 */
const FacesProblem = () => {
  const faces = useDesignSystem((s) => s.faces);
  if (faces === undefined || faces.length === 0) {
    return null;
  }
  return (
    <FileProblem
      className="mx-2 mb-2"
      parts={faces.map((face) => ({
        at: face.face,
        says: inCode(faceWords(face)),
      }))}
      role="alert"
      title="Typefaces the editor can’t load."
    >
      Frames draw them in a fallback face until then.
    </FileProblem>
  );
};

/** An item of the list: lit while its boards are open, a click opening them, its count at the right. */
const ItemRow = ({ item, open }: { item: SystemItem; open: boolean }) => (
  <button
    aria-current={open ? "page" : undefined}
    className="mx-2 flex h-7 w-[calc(100%-1rem)] items-center gap-2 rounded-md px-2 text-left font-body-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground aria-[current=page]:bg-accent aria-[current=page]:text-foreground"
    onClick={() => openBoard({ item: item.id, view: "system" })}
    type="button"
  >
    <CutText className="truncate">{item.name}</CutText>
    {item.count > 0 ? (
      <span className="ml-auto font-body-small-medium text-muted-foreground tabular-nums">
        {item.count}
      </span>
    ) : null}
  </button>
);

/** Opens a new chat with `/patterns` in its composer, for the person to send. */
const writePatterns = () => startTask({ _tag: "Patterns" });

/** A group's name with an action at its right: the Patterns' heading, with its +. */
const HeadingWithAction = ({
  children,
  action,
}: {
  children: string;
  action: ReactNode;
}) => (
  <div className="flex h-9 items-end pr-2 pl-4">
    <h3 className="flex-1 pb-1.5 font-body-small text-muted-foreground">
      {children}
    </h3>
    {action}
  </div>
);

/**
 * A pattern's row: an item row whose ⋯, shown on hover and while open, holds its actions
 * (changing it with an agent, deleting it), as a row's actions are all in its menu.
 */
const PatternRow = ({ item, open }: { item: SystemItem; open: boolean }) => (
  <div className="group/pattern relative">
    <ItemRow item={item} open={open} />
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={`${item.name}: more`}
            className="absolute top-0.5 right-3 size-6 text-muted-foreground opacity-0 focus-visible:opacity-100 group-hover/pattern:opacity-100 data-[popup-open]:opacity-100"
            size="icon"
            variant="ghost"
          >
            <Ellipsis />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onClick={() => changePatternWithAgent(item.name)}>
          <Sparkles />
          Change with an agent…
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => deletePattern(item.name)}
          variant="destructive"
        >
          <Trash2 />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
);

/** A pattern's file that does not read: listed with why, in its place among the patterns. */
const PatternProblem = ({
  file,
  problem,
}: {
  file: string;
  problem: string;
}) => {
  const designsDir = useProject((s) => s.settings?.designsDir);
  const where = designsDir ? `${designsDir}/${file}` : file;
  return (
    <FileProblem
      className="mx-2 my-1"
      parts={problemParts(reasonOf(problem))}
      role="alert"
      title="Not a valid pattern."
    >
      Fix it in <span className="text-foreground">{where}</span>: agents are not
      told it until then.
    </FileProblem>
  );
};

/** No patterns yet: what they are, and the way to have an agent write them. */
const NoPatterns = () => (
  <div className="mx-2 flex flex-col items-start gap-2 rounded-md px-2 py-1.5">
    <p className="font-body-small text-muted-foreground">
      How the product behaves in a situation it meets on many screens: removing
      something, a form that saves, a long job.
    </p>
    <Button onClick={writePatterns} size="sm" variant="secondary">
      Write them with an agent
    </Button>
  </div>
);

/**
 * The Patterns (ADR 0014), between the Foundations and the Guidelines: those that read, then
 * those that do not with why; with none yet, what they are and the way to have them written. A
 * search keeps those whose words have it, and the group's name only while one does.
 */
const PatternsGroup = ({
  entries,
  failed,
  loaded,
  openItem,
  query,
}: {
  entries: readonly PatternEntry[];
  failed: boolean;
  loaded: boolean;
  openItem: string | null;
  query: string;
}) => {
  const searching = query.trim() !== "";
  const items = patternsOf(entries, query);
  if (failed && !loaded && !searching) {
    return (
      <>
        <Heading>Patterns</Heading>
        <div className="mx-2 flex flex-col items-start gap-2 rounded-md px-2 py-1.5">
          <p className="font-body-small text-muted-foreground">
            The patterns could not be read.
          </p>
          <Button
            onClick={() => usePatterns.getState().load()}
            size="sm"
            variant="secondary"
          >
            Try again
          </Button>
        </div>
      </>
    );
  }
  if (!loaded || (searching && items.length === 0)) {
    return null;
  }
  const unread = searching
    ? []
    : entries.flatMap((e) =>
        e.problem === undefined ? [] : [{ file: e.file, problem: e.problem }]
      );
  return (
    <>
      <HeadingWithAction
        action={
          <IconButton
            className="mb-0.5 size-6 text-muted-foreground"
            onClick={writePatterns}
            tooltip="Write patterns with an agent"
          >
            <Plus />
          </IconButton>
        }
      >
        Patterns
      </HeadingWithAction>
      {entries.length === 0 ? <NoPatterns /> : null}
      {items.map((item) => (
        <PatternRow item={item} key={item.id} open={item.id === openItem} />
      ))}
      {unread.map((e) => (
        <PatternProblem file={e.file} key={e.file} problem={e.problem} />
      ))}
    </>
  );
};

/** While the list is read: rows in its shape. */
const LoadingRows = () => (
  <div
    aria-busy="true"
    aria-label="Reading the design system"
    className="flex flex-col"
    role="status"
  >
    {[56, 80, 64, 52, 72].map((width) => (
      <div className="mx-2 flex h-7 items-center px-2" key={width}>
        <span
          className="h-2.5 animate-pulse rounded-full bg-muted"
          style={{ width }}
        />
      </div>
    ))}
  </div>
);

/**
 * No design system of its own (ADR 0007): the foundations listed are the default look's, and
 * this says so, with the ways to make the project's own. Nothing else asks for one.
 */
const DefaultLook = () => {
  const name = useProject((s) => s.info.name);
  return (
    <section
      aria-label="Default look"
      className="mx-2 mb-2 flex flex-col gap-3 rounded-lg bg-card p-2 ring-1 ring-border"
    >
      <div className="flex flex-col gap-0.5">
        <h3 className="font-heading-xsmall">Ultrapaint’s default look</h3>
        <p className="font-body-small text-muted-foreground">
          Designs use it until {name ?? "the project"} has its own.
        </p>
      </div>
      <div className="flex gap-2">
        <Button onClick={makeSystemFromCode} size="sm">
          Make it from the code
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>
            Other ways
            <ChevronDown data-icon="inline-end" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => openLookPage()}>
              Pick a new look…
            </DropdownMenuItem>
            <DropdownMenuItem onClick={pickFigmaFile}>
              Import from Figma…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </section>
  );
};

export const DesignSystemList = () => {
  const configured = useProject((s) => s.info.configured);
  const designSystem = useDesignSystem((s) => s.designSystem);
  const document = useDesignSystem((s) => s.document);
  const loaded = useDesignSystem((s) => s.loaded);
  const problem = useDesignSystem((s) => s.problem);
  const setupShown = useDesignSystemSetup((s) => s.shown);
  const lookPage = useLookPage((s) => s.open);
  const openItem = useBoard((s) =>
    s.open?.view === "system" ? s.open.item : null
  );
  const patternEntries = usePatterns((s) => s.entries);
  const patternsLoaded = usePatterns((s) => s.loaded);
  const patternsFailed = usePatterns((s) => s.failed);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (configured && !loaded) {
      useDesignSystem.getState().load();
    }
  }, [configured, loaded]);
  useEffect(() => {
    if (configured && !patternsLoaded && !patternsFailed) {
      usePatterns.getState().load();
    }
  }, [configured, patternsLoaded, patternsFailed]);

  if (!configured) {
    return <NoFolder />;
  }
  // The Sync asked for (Problems' Review, ADR 0016) shows over the look page, which is there again
  // once it is left: opening the look page puts the Sync away.
  if (setupShown) {
    // Back to the foundations, or to the look page it covers.
    return (
      <SyncView onBack={designSystem || lookPage ? hideSetup : undefined} />
    );
  }
  if (lookPage) {
    return <LookPanel />;
  }
  // `design-system.json` is there and does not read: not a project with no design system, whose
  // foundations listed are the default look's.
  const unread = !designSystem && problem !== undefined;
  // Nothing is listed until the design system is read: the neutral Colour would show meanwhile.
  const foundations =
    loaded && !unread ? foundationsOf(designSystem, query) : [];
  const guidelines = loaded ? guidelinesOf(document, query) : [];
  const patterns = patternsOf(patternEntries, query);
  const searching = query.trim() !== "";

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-0.5 pr-2 pl-4">
        <h2 className="flex-1 truncate font-heading-xsmall">Design system</h2>
        <IconButton
          className="text-muted-foreground"
          onClick={showSetup}
          tooltip="Sync with the code"
        >
          <RefreshCw />
        </IconButton>
        {designSystem || !loaded ? (
          <IconButton
            className="text-muted-foreground"
            onClick={startInit}
            tooltip="Run /init with an agent"
          >
            <Wand2 />
          </IconButton>
        ) : null}
      </div>
      {loaded && !designSystem && !unread ? <DefaultLook /> : null}
      <div className="shrink-0 px-2 pb-2">
        <InputGroup>
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search tokens, patterns and guidelines"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                setQuery("");
              }
            }}
            placeholder="Search"
            value={query}
          />
        </InputGroup>
      </div>
      <div className="min-h-0 flex-1 overflow-auto pb-2">
        {problem === undefined ? null : (
          <FilesProblem problem={problem} tokens={designSystem !== null} />
        )}
        <FacesProblem />
        {loaded ? null : <LoadingRows />}
        {foundations.map((item) => (
          <ItemRow item={item} key={item.id} open={item.id === openItem} />
        ))}
        {loaded ? (
          <PatternsGroup
            entries={patternEntries}
            failed={patternsFailed}
            loaded={patternsLoaded}
            openItem={openItem}
            query={query}
          />
        ) : null}
        {guidelines.length > 0 ? <Heading>Guidelines</Heading> : null}
        {guidelines.map((item) => (
          <ItemRow item={item} key={item.id} open={item.id === openItem} />
        ))}
        {loaded &&
        searching &&
        foundations.length + patterns.length + guidelines.length === 0 ? (
          <PanelEmpty
            action={
              <Button
                onClick={() => setQuery("")}
                size="sm"
                variant="secondary"
              >
                Clear search
              </Button>
            }
            icon={<Search />}
            title={`Nothing matches “${query.trim()}”`}
          >
            Search by a token’s name or value, or a pattern’s or guideline’s
            words.
          </PanelEmpty>
        ) : null}
      </div>
    </div>
  );
};
