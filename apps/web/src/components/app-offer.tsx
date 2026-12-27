/**
 * In a browser, one line at the top of the canvas that offers to open the project in the desktop
 * app (ADR 0005), as an editor link opens in the browser whatever the person works in. Opened
 * there, it goes, and the next link asks again; closed, this browser is not asked any more, and
 * the project menu keeps the way to the app.
 */
import { X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Banner } from "../canvas/banner.tsx";
import { openInApp, useOpensInApp } from "../lib/desktop-app.ts";
import { useEditor } from "../state/editor.ts";
import { useSnapshotView } from "../state/snapshot-view.ts";
import { IconButton } from "./icon-button.tsx";

/** Set once the offer was closed in this browser. */
const CLOSED = "ultrapaint:app-offer-closed";

const wasClosed = () => {
  try {
    return localStorage.getItem(CLOSED) !== null;
  } catch {
    // Storage refused (a private window): nothing kept, as on a first open.
    return false;
  }
};

const keepClosed = () => {
  try {
    localStorage.setItem(CLOSED, "1");
  } catch {
    // Storage refused: the next load asks again, which is all that is lost.
  }
};

export const AppOffer = () => {
  const [offered, setOffered] = useState(() => !wasClosed());
  const opens = useOpensInApp();
  // A presentation is what the link was sent to show: nothing over it.
  const presenting = useEditor((s) => s.workspace === "presentation");
  // A point of the history says so in the same place, and the app would not show it.
  const viewingPoint = useSnapshotView((s) => s.view !== null);
  if (!(offered && opens) || presenting || viewingPoint) {
    return null;
  }
  return (
    <Banner icon={null} label="Desktop app">
      <span className="min-w-0 truncate font-body-medium">
        Open in the desktop app?
      </span>
      <span className="flex shrink-0 items-center gap-1 pl-1">
        <Button
          onClick={() => {
            openInApp();
            setOffered(false);
          }}
          size="sm"
          variant="outline"
        >
          Open app
        </Button>
        <IconButton
          onClick={() => {
            keepClosed();
            setOffered(false);
          }}
          size="icon-sm"
          tooltip="Don’t ask again"
        >
          <X />
        </IconButton>
      </span>
    </Banner>
  );
};
