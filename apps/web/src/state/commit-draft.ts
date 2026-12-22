/**
 * What the person chose of a commit in Changes, kept while the panel shows a diff or another tab:
 * the message, the designs' changes they unticked, the other files they ticked.
 */
import { create } from "zustand";

export interface CommitDraft {
  message: string;
  ticked: ReadonlySet<string>;
  unticked: ReadonlySet<string>;
}

export const useCommitDraft = create<CommitDraft>(() => ({
  message: "",
  ticked: new Set(),
  unticked: new Set(),
}));
