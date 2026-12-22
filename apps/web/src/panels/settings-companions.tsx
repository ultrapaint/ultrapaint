/**
 * What the editor can keep beside each design (ADR 0009), a PNG and a brief: a switch each, and
 * the files one switched off has left, removed together.
 */
import type {
  PageCompanion,
  PageCompanions,
} from "@ultrapaint/contracts/pages";
import type { Settings } from "@ultrapaint/contracts/settings";
import { plural } from "@ultrapaint/shared/text";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { api } from "../state/connection.ts";
import { useProject } from "../state/project.ts";
import { Row, RowMessage } from "./settings-group.tsx";

/** The settings that keep a file beside each design. */
export type CompanionSetting = "pageBriefs" | "pagePngs";

interface Companion {
  readonly description: string;
  readonly key: CompanionSetting;
  readonly kind: PageCompanion;
  readonly setting: string;
  readonly title: string;
  /** One of its files, as the button and a failure name them. */
  readonly what: string;
}

const ROWS: readonly Companion[] = [
  {
    description: "Beside each design, so pull requests show image diffs.",
    key: "pagePngs",
    kind: "png",
    setting: "page-pngs",
    title: "Save a PNG of every design",
    what: "PNG",
  },
  {
    description:
      "A Markdown description beside each design, for agents that work without Ultrapaint.",
    key: "pageBriefs",
    kind: "brief",
    setting: "page-briefs",
    title: "Save a brief of every design",
    what: "brief",
  },
];

/**
 * How many of each there are, read again after every save and whenever the window comes back.
 * Null until read, and when they cannot be: the rows are then their switches alone.
 */
const useCompanions = () => {
  const settings = useProject((s) => s.settings);
  const [companions, setCompanions] = useState<PageCompanions | null>(null);
  const [asked, setAsked] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a save (new settings) or a removal (asked) can change what there is
  useEffect(() => {
    let current = true;
    const read = () => {
      api()
        .request("pages.companions", undefined)
        .then((found) => current && setCompanions(found))
        .catch(() => current && setCompanions(null));
    };
    read();
    window.addEventListener("focus", read);
    return () => {
      current = false;
      window.removeEventListener("focus", read);
    };
  }, [settings, asked]);
  return { companions, readAgain: () => setAsked((n) => n + 1), settings };
};

export const CompanionRows = ({
  draft,
  message,
  onChange,
}: {
  draft: Settings;
  /** The reasons a save of this setting was refused, for under its row. */
  message: (key: CompanionSetting) => ReactNode;
  onChange: (key: CompanionSetting, on: boolean) => void;
}) => {
  const { companions, readAgain, settings } = useCompanions();
  return ROWS.map((row) => {
    const on = draft[row.key] === true;
    // Offered once the setting is saved as off: until then the server may still write one.
    const off = !on && settings?.[row.key] !== true;
    return (
      <CompanionRow
        key={row.key}
        left={off ? (companions?.[row.kind] ?? 0) : 0}
        message={message(row.key)}
        on={on}
        onChange={(next) => onChange(row.key, next)}
        onRemoved={readAgain}
        row={row}
      />
    );
  });
};

const CompanionRow = ({
  left,
  message,
  on,
  onChange,
  onRemoved,
  row: { description, kind, setting, title, what },
}: {
  /** How many of its files there are to remove. */
  left: number;
  message: ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
  onRemoved: () => void;
  row: Companion;
}) => {
  const id = `settings-${setting}`;
  const toggle = useRef<HTMLButtonElement>(null);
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
        // The button goes with the last file: the focus it had moves to the switch beside it.
        toggle.current?.focus();
      }
    } catch (error) {
      setProblem([
        `Couldn’t remove the ${what}s. Try again.`,
        (error as Error).message,
      ]);
    }
    onRemoved();
  };
  return (
    <Row
      description={description}
      htmlFor={id}
      message={
        <>
          {message}
          {problem.length > 0 ? (
            <RowMessage kind="error">
              {problem.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </RowMessage>
          ) : null}
        </>
      }
      setting={setting}
      title={title}
    >
      {/* Under the words, where a narrow window puts them, the switch keeps its place at the start. */}
      <div className="flex @xl:flex-row flex-row-reverse items-center justify-end gap-3">
        <span className="sr-only" role="status">
          {removed > 0 && left === 0 ? `Removed ${plural(removed, what)}` : ""}
        </span>
        {left > 0 ? (
          <Button
            onClick={remove}
            pendingAnnouncement="Removing"
            variant="outline"
          >
            <ButtonSpinner />
            Remove {plural(left, what)}
          </Button>
        ) : null}
        <Switch
          checked={on}
          id={id}
          onCheckedChange={(next) => {
            setProblem([]);
            onChange(next);
          }}
          ref={toggle}
        />
      </div>
    </Row>
  );
};
