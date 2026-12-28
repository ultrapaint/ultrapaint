/**
 * What the editor can keep of each design (ADR 0009). Its PNG, in one of two places or not at all:
 * how many are up to date, Redraw all for the others, and those left once it is off, removed
 * together. Its brief, beside it: a switch, and the same removal.
 */
import type { PageCompanion, PagePngsState } from "@ultrapaint/contracts/pages";
import {
  type PagePngsPlace,
  pagePngsPlace,
  pagePngsSettings,
  type Settings,
} from "@ultrapaint/contracts/settings";
import { plural } from "@ultrapaint/shared/text";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { OptionSelect } from "../components/ui/select.tsx";
import { api } from "../state/connection.ts";
import {
  forgetRedraw,
  redrawAll,
  redrawingWords,
  useCompanionsRead,
  usePagePngs,
} from "../state/page-pngs.ts";
import { useProject } from "../state/project.ts";
import { Row, RowMessage, rowField } from "./settings-group.tsx";

/** The settings that keep a file of each design, as a refused save names them. */
export type CompanionSetting = "pageBriefs" | "pagePngs";

const PLACES: readonly {
  readonly description?: string;
  readonly label: string;
  readonly value: PagePngsPlace;
}[] = [
  { label: "Off", value: "off" },
  {
    description: "In Ultrapaint’s own folder, which git ignores",
    label: "On this computer",
    value: "computer",
  },
  {
    description: "Beside each design, so pull requests show image diffs",
    label: "In the repository",
    value: "repository",
  },
];

/**
 * Removes the files a setting switched off has left. The button goes with the last file, and the
 * focus it had moves to the control beside it.
 */
const useRemoval = (
  kind: PageCompanion,
  what: string,
  control: RefObject<HTMLButtonElement | null>
) => {
  const [problem, setProblem] = useState<readonly string[]>([]);
  const [removed, setRemoved] = useState(0);
  const remove = async () => {
    setProblem([]);
    try {
      const answer = await api().request("pages.removeCompanions", { kind });
      setRemoved(answer.removed);
      if (answer.left > 0) {
        const all = plural(answer.left + answer.removed, what);
        setProblem([`Couldn’t remove ${answer.left} of ${all}. Try again.`]);
      } else {
        control.current?.focus();
      }
    } catch (error) {
      setProblem([
        `Couldn’t remove the ${what}s. Try again.`,
        (error as Error).message,
      ]);
    }
    await usePagePngs.getState().load();
  };
  return { forget: () => setProblem([]), problem, remove, removed };
};

const RemovalProblem = ({ problem }: { problem: readonly string[] }) =>
  problem.length > 0 ? (
    <RowMessage kind="error">
      {problem.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </RowMessage>
  ) : null;

/** The files left, removed by a press, beside the setting's control. */
const RemoveButton = ({
  left,
  onRemove,
  removed,
  what,
}: {
  /** How many of its files there are to remove. */
  left: number;
  onRemove: () => Promise<void>;
  removed: number;
  what: string;
}) => (
  <>
    <span className="sr-only" role="status">
      {removed > 0 && left === 0 ? `Removed ${plural(removed, what)}` : ""}
    </span>
    {left > 0 ? (
      <Button
        onClick={onRemove}
        pendingAnnouncement="Removing"
        variant="outline"
      >
        <ButtonSpinner />
        Remove {plural(left, what)}
      </Button>
    ) : null}
  </>
);

interface CompanionProps {
  readonly draft: Settings;
  /** The reasons a save of this setting was refused, for under its row. */
  readonly message: (key: CompanionSetting) => ReactNode;
  readonly onChange: (change: Partial<Settings>, key: CompanionSetting) => void;
}

export const CompanionRows = (props: CompanionProps) => {
  useCompanionsRead();
  return (
    <>
      <PngRow {...props} />
      <BriefRow {...props} />
    </>
  );
};

const PngRow = ({ draft, message, onChange }: CompanionProps) => {
  const saved = useProject((s) => pagePngsPlace(s.settings ?? {}));
  const png = usePagePngs((s) => s.companions?.png);
  const control = useRef<HTMLButtonElement>(null);
  const removal = useRemoval("png", "PNG", control);
  const place = pagePngsPlace(draft);
  // The counts are of the place that is saved: until then the server may still write there.
  const state = place === saved ? png : undefined;
  return (
    <Row
      description="A picture of each page with its layers, for agents and pull requests."
      htmlFor="settings-page-pngs"
      message={
        <>
          {message("pagePngs")}
          {state && place !== "off" ? <Kept state={state} /> : null}
          <RemovalProblem problem={removal.problem} />
        </>
      }
      setting="page-pngs"
      title="PNG of every design"
    >
      <div className="flex @xl:flex-row flex-col-reverse items-start @xl:items-center @xl:justify-end gap-3">
        <RemoveButton
          left={place === "off" ? (state?.written ?? 0) : 0}
          onRemove={removal.remove}
          removed={removal.removed}
          what="PNG"
        />
        <OptionSelect
          className={rowField}
          id="settings-page-pngs"
          onChange={(next) => {
            removal.forget();
            forgetRedraw();
            onChange(pagePngsSettings(next), "pagePngs");
          }}
          options={PLACES}
          ref={control}
          value={place}
        />
      </div>
    </Row>
  );
};

/** What the PNGs are, by count, none said of what there is none of. */
const countsOf = ({ earlier, others, upToDate, waiting }: PagePngsState) =>
  [
    upToDate > 0 && `${upToDate} up to date`,
    waiting > 0 && `${waiting} waiting to be drawn`,
    earlier > 0 && `${earlier} from an earlier version`,
    others.length > 0 && `${others.length} not saved by Ultrapaint`,
  ]
    .filter(Boolean)
    .join(" · ");

/** The PNGs as they are where they are kept, and Redraw all while some are not up to date. */
const Kept = ({ state }: { state: PagePngsState }) => {
  const { problem, redrawn } = usePagePngs();
  const { earlier, others, redrawing, waiting } = state;
  const counts = countsOf(state);
  const said = redrawing ? redrawingWords(redrawing) : counts;
  const older = earlier + waiting + others.length > 0;
  const redrew = redrawn > 0 ? `Redrew ${plural(redrawn, "PNG")}` : "";
  const status = redrawing ? "Redrawing" : redrew;
  return (
    <>
      {counts ? (
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <p className="font-body-small text-muted-foreground tabular-nums">
            {said}
          </p>
          {older ? (
            <Button
              disabled={redrawing !== null}
              onClick={redrawAll}
              size="sm"
              variant="outline"
            >
              Redraw all
            </Button>
          ) : null}
        </div>
      ) : null}
      <span className="sr-only" role="status">
        {status}
      </span>
      {problem ? <RowMessage kind="error">{problem}</RowMessage> : null}
    </>
  );
};

const BriefRow = ({ draft, message, onChange }: CompanionProps) => {
  const saved = useProject((s) => s.settings?.pageBriefs === true);
  const written = usePagePngs((s) => s.companions?.brief ?? 0);
  const control = useRef<HTMLButtonElement>(null);
  const removal = useRemoval("brief", "brief", control);
  const on = draft.pageBriefs === true;
  return (
    <Row
      description="A Markdown description beside each design, for agents that work without Ultrapaint."
      htmlFor="settings-page-briefs"
      message={
        <>
          {message("pageBriefs")}
          <RemovalProblem problem={removal.problem} />
        </>
      }
      setting="page-briefs"
      title="Save a brief of every design"
    >
      {/* Under the words, where a narrow window puts them, the switch keeps its place at the start. */}
      <div className="flex @xl:flex-row flex-row-reverse items-center justify-end gap-3">
        <RemoveButton
          // Offered once the setting is saved as off: until then the server may still write one.
          left={on || saved ? 0 : written}
          onRemove={removal.remove}
          removed={removal.removed}
          what="brief"
        />
        <Switch
          checked={on}
          id="settings-page-briefs"
          onCheckedChange={(next) => {
            removal.forget();
            onChange({ pageBriefs: next || undefined }, "pageBriefs");
          }}
          ref={control}
        />
      </div>
    </Row>
  );
};
