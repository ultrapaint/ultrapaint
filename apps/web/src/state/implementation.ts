/**
 * Which designs are implemented, ready, or changed since (ADR 0017): the Pages panel, the
 * Code tab and the Library's boards read each design's status from here. The server pushes it
 * whenever a design, a binding or a component's file changes; a change to the code is seen when the list is
 * read again, which the panels do when they open.
 */
import {
  componentTarget,
  type ImplementationItem,
  type ImplementationList,
} from "@ultrapaint/contracts/implementation";
import { create } from "zustand";
import { toast } from "@/components/ui/toast";
import { api } from "./connection.ts";
import { reportError } from "./project.ts";
import { follow } from "./server-data.ts";

interface ImplementationStore {
  byTarget: Readonly<Record<string, ImplementationItem>>;
  load: () => Promise<void>;
}

const indexed = (list: ImplementationList) => ({
  byTarget: Object.fromEntries(list.items.map((i) => [i.target, i])),
});

export const useImplementation = create<ImplementationStore>(() => ({
  byTarget: {},
  load: () => implementationData.read().catch(reportError),
}));

const take = (list: ImplementationList) =>
  useImplementation.setState(indexed(list));

const implementationData = follow({
  apply: take,
  on: { implementation: take },
  read: () => api().request("implementation.list", undefined),
  whole: ["implementation"],
});

const codeChangedOf = (
  byTarget: ImplementationStore["byTarget"],
  name: string
) => byTarget[componentTarget(name)]?.codeChanged === true;

/** Whether a component's code changed since it was implemented: it offers Update from code (ADR 0017). */
export const useComponentCodeChanged = (name: string) =>
  useImplementation((s) => codeChangedOf(s.byTarget, name));

/** The same, read once, for a menu built when it opens. */
export const componentCodeChanged = (name: string) =>
  codeChangedOf(useImplementation.getState().byTarget, name);

const statusWords = (item: ImplementationItem): string => {
  switch (item.status) {
    case "draft":
      return "Draft";
    case "ready":
      return "Ready to implement";
    case "exploration":
      return "Exploration";
    case "implemented":
      return "Implemented";
    default:
      return [
        item.designChanged ? "Design changed" : null,
        item.codeChanged ? "Code changed" : null,
      ]
        .filter(Boolean)
        .join(" · ");
  }
};

/**
 * Whether the code draws a design implemented as it is: not while tokens it uses wait for the
 * code (ADR 0013), which the status says alongside.
 */
export const tokensWaiting = (item: ImplementationItem | undefined) =>
  (item?.status === "implemented" || item?.status === "changed") &&
  (item.tokens?.length ?? 0) > 0;

/** What a status reads as, in a few words. */
export const statusLabel = (item: ImplementationItem | undefined): string => {
  if (!item) {
    return "";
  }
  const words = statusWords(item);
  return tokensWaiting(item) ? `${words} · tokens wait for the code` : words;
};

/**
 * The design's values of these tokens written to the code (ADR 0013). What changed on both
 * sides, or never agreed, is left for the Sync view, where the user picks.
 */
export const exportTokens = async (names: readonly string[]) => {
  try {
    const { files, written } = await api().request("sync.apply", {
      decisions: [],
      only: "export",
      source: "code",
      tokens: [...names],
    });
    toast.success(
      written === 0
        ? "Nothing was written: the code has values of its own for them. Pick which to keep in Sync."
        : `${written} token value${written === 1 ? "" : "s"} written to ${files.join(", ")}.`
    );
  } catch (error) {
    reportError(error);
  }
};
