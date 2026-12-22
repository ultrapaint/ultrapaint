/**
 * What a pattern's menu does (ADR 0014): change it with an agent, or walk its examples as one
 * journey (ADR 0022), each as a prompt drafted for the person to send (ADR 0002), or delete its
 * file without asking, the toast's Undo taking it back.
 */

import { toast } from "@/components/ui/toast";
import { patternItemId } from "../boards/pattern-boards.ts";
import { openBoard, useBoard } from "../state/board.ts";
import { api } from "../state/connection.ts";
import { reportError, useProject } from "../state/project.ts";
import { undoOrRedo } from "./shortcuts.ts";
import { startTask } from "./start-thread.ts";

/** Deletes a pattern; its boards, when open, give way to the Colour's. True when it went. */
export const deletePattern = async (name: string) => {
  try {
    await api().request("patterns.remove", { name });
  } catch (error) {
    reportError(error);
    return false;
  }
  const step = `Delete the pattern “${name}”`;
  toast.success(`Deleted “${name}”`, {
    action: {
      label: "Undo",
      // Only while the delete is the step Undo takes: never an edit made after it.
      onAction: () => {
        if (useProject.getState().undo.undoLabel === step) {
          undoOrRedo(false);
        } else {
          toast.info(
            `Not undone: deleting “${name}” is no longer the last step`
          );
        }
      },
    },
  });
  const { open } = useBoard.getState();
  if (open?.view === "system" && open.item === patternItemId(name)) {
    openBoard({ item: "color", view: "system" }, "replace");
  }
  return true;
};

/** A new chat's composer with `/patterns` naming it, for the person to say what changes. */
export const changePatternWithAgent = (name: string) =>
  startTask({ _tag: "Patterns", extra: `change “${name}”:` });

/** A new chat's composer with `/flow` naming the pattern, whose examples are the pages to walk. */
export const walkPatternFlow = (name: string) =>
  startTask({ _tag: "Flow", extra: `the pattern “${name}”` });
