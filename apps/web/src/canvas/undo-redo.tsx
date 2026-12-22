/**
 * Undo and Redo, in the tools' row. Each names the step it would take in its tooltip. One whose
 * history was dropped (a file changed outside the editor) says why instead, for as long as it has
 * nothing to step to: it can then be pointed at. Out of steps, it does nothing and keeps its place
 * among the tools, so the arrows still reach it.
 */
import { Redo2, Undo2 } from "lucide-react";
import { CommandKeys } from "../components/shortcut-sheet.tsx";
import { undoOrRedo } from "../lib/shortcuts.ts";
import { useProject } from "../state/project.ts";
import { ToolButton } from "./tool-button.tsx";

type Step = "undo" | "redo";

const STEPS = {
  redo: { icon: <Redo2 />, name: "Redo", run: () => undoOrRedo(true) },
  undo: { icon: <Undo2 />, name: "Undo", run: () => undoOrRedo(false) },
} as const;

const StepButton = ({ step }: { step: Step }) => {
  const state = useProject((s) => s.undo);
  const { icon, name, run } = STEPS[step];
  const can = step === "undo" ? state.canUndo : state.canRedo;
  const label = step === "undo" ? state.undoLabel : state.redoLabel;
  const dropped =
    !can && state.invalidated?.history === step
      ? `Nothing to ${step}: ${state.invalidated.reason}`
      : undefined;
  return (
    <ToolButton
      aria-description={dropped}
      className={
        dropped
          ? "hover:bg-transparent data-disabled:pointer-events-auto"
          : undefined
      }
      disabled={!can}
      label={label ? `${name} ${label}` : name}
      onClick={run}
      tooltip={
        dropped ? (
          <span className="wrap-anywhere min-w-0">{dropped}</span>
        ) : (
          <>
            {name}
            {label ? ` · ${label}` : ""} <CommandKeys id={step} />
          </>
        )
      }
    >
      {icon}
    </ToolButton>
  );
};

export const UndoRedo = () => (
  <>
    <StepButton step="undo" />
    <StepButton step="redo" />
  </>
);
