/**
 * The pages' companions (ADR 0009) as the server has them now, and Redraw all, which Settings ›
 * Sources and Problems both start: how far it is, and what it could not draw.
 */
import type {
  OtherPng,
  PageCompanions,
  PagePngsProgress,
} from "@ultrapaint/contracts/pages";
import { pagePngsPlace } from "@ultrapaint/contracts/settings";
import { plural } from "@ultrapaint/shared/text";
import { useEffect } from "react";
import { create } from "zustand";
import { confirmDialog } from "../components/dialogs.tsx";
import { sentence } from "../lib/problems.ts";
import { api } from "./connection.ts";
import { useProject } from "./project.ts";
import { follow } from "./server-data.ts";

interface PagePngsStore {
  /** Null until read, and when they cannot be. */
  readonly companions: PageCompanions | null;
  /** Reads them again: after a change the server does not tell of, a file a git pull brought. */
  readonly load: () => Promise<void>;
  /** Why the last Redraw all left some as they were, until the next one. */
  readonly problem: string | null;
  /** How many the last Redraw all drew. */
  readonly redrawn: number;
}

const NOTHING_SAID = { problem: null, redrawn: 0 } as const;

export const usePagePngs = create<PagePngsStore>(() => ({
  companions: null,
  load: () => companionsData.read(),
  ...NOTHING_SAID,
}));

const sayRedrawing = (redrawing: PagePngsProgress | null) =>
  usePagePngs.setState(({ companions }) =>
    companions
      ? {
          companions: {
            ...companions,
            png: { ...companions.png, redrawing },
          },
        }
      : {}
  );

const companionsData = follow({
  apply: (companions: PageCompanions | null) =>
    usePagePngs.setState({ companions }),
  news: ["pagePngs"],
  on: {
    pagePngs: ({ redrawing }) => {
      sayRedrawing(redrawing);
      if (redrawing === null) {
        companionsData.read();
      }
    },
    project: () => {
      companionsData.read();
    },
  },
  // Counts that cannot be read are not said: nothing the person asked for failed.
  read: () =>
    api()
      .request("pages.companions", undefined)
      .catch(() => null),
});

/** Has them read as what shows them opens, and whenever the window comes back. */
export const useCompanionsRead = () => {
  useEffect(() => {
    const { load } = usePagePngs.getState();
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);
};

/** Forgets what the last Redraw all said: once the PNGs are kept elsewhere it is over. */
export const forgetRedraw = () => usePagePngs.setState(NOTHING_SAID);

/** How far a Redraw all is, by the PNG it is at. */
export const redrawingWords = ({ done, total }: PagePngsProgress) =>
  `Redrawing ${Math.min(done + 1, total)} of ${total}…`;

/** How many of the files a question names before it counts the rest. */
const NAMED = 5;

const namesOf = (others: readonly OtherPng[]) => {
  const named = others.length > NAMED + 1 ? others.slice(0, NAMED) : others;
  const rest = others.length - named.length;
  return [
    ...named.map(({ file }) => file),
    ...(rest > 0 ? [`and ${rest} more`] : []),
  ].join("\n");
};

/** What a yes does to them, by where the PNGs are kept: the page's own is there or here instead. */
const consequence = (one: boolean, onThisComputer: boolean) => {
  if (onThisComputer) {
    return one
      ? "It’s in the designs folder, under a page’s name. It’s removed once Ultrapaint’s own PNG of the page is on this computer."
      : "They’re in the designs folder, under pages’ names. Each is removed once Ultrapaint’s own PNG of its page is on this computer.";
  }
  return one
    ? "It’s under a page’s name. Ultrapaint’s own PNG of the page takes its place."
    : "They’re under pages’ names. Ultrapaint’s own PNGs of the pages take their place.";
};

/** Whether to replace the PNGs Ultrapaint did not save; no leaves them and draws the others. */
const mayReplace = (others: readonly OtherPng[], hasMore: boolean) => {
  const one = others.length === 1;
  const { settings } = useProject.getState();
  return confirmDialog({
    cancelLabel: hasMore ? `Keep ${one ? "it" : "them"}` : "Cancel",
    confirmLabel: "Replace",
    description: `${consequence(one, pagePngsPlace(settings ?? {}) === "computer")}${
      hasMore ? " The other PNGs are redrawn either way." : ""
    }\n\n${namesOf(others)}`,
    destructive: true,
    title: `Replace ${plural(others.length, "PNG")} not saved by Ultrapaint?`,
  });
};

/**
 * Brings every PNG up to date, asking first about those Ultrapaint did not save: what is
 * replaced is the files the question named, as they were then.
 */
export const redrawAll = async () => {
  forgetRedraw();
  await usePagePngs.getState().load();
  const png = usePagePngs.getState().companions?.png;
  const others = png?.others ?? [];
  const more = png ? png.earlier + png.waiting : 0;
  const hasMore = more > 0;
  const replace = others.length > 0 && (await mayReplace(others, hasMore));
  if (others.length > 0 && !(replace || hasMore)) {
    return;
  }
  // Said from the yes on, not from the press: while it is asked nothing is being redrawn.
  sayRedrawing({ done: 0, total: more + (replace ? others.length : 0) });
  try {
    const { drawn, left, reason } = await api().request("pages.redrawPngs", {
      replace: replace ? others : [],
    });
    usePagePngs.setState({
      problem:
        left > 0
          ? [
              `Couldn’t redraw ${left} of ${plural(drawn + left, "PNG")}.`,
              ...(reason ? [sentence(reason)] : []),
            ].join(" ")
          : null,
      redrawn: drawn,
    });
  } catch (error) {
    usePagePngs.setState({
      problem: `Couldn’t redraw the PNGs. ${sentence((error as Error).message)}`,
    });
  }
  await usePagePngs.getState().load();
};
