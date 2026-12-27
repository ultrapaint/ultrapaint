/**
 * Handing the project open in a browser over to the desktop app (ADR 0005): the app link to where
 * the editor is, opened as the person asks. A page cannot know whether the app is installed, nor
 * whether it opened: it only sees that the window lost the focus to something, the app or the
 * browser asking whether to open it. Where nothing took it, the person is asked, with where to get
 * the app: some desktops open the app without letting it take the focus.
 */
import { toast } from "@/components/ui/toast";
import { shellPlatform } from "../platform.ts";
import { useBoard } from "../state/board.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { linkToApp } from "../state/url.ts";
import { linkOfNode } from "./node-links.ts";

const DOWNLOAD = "https://github.com/ultrapaint/ultrapaint/releases/latest";

/** How long the app, or the browser's question, has to take the focus, in ms. */
const TAKES_FOCUS = 3000;

const APP_SYSTEM_RE = /Macintosh|Linux/;

/**
 * Whether the page is in a browser on a computer the app is made for: a Mac or Linux, no phone or
 * tablet (an iPad names itself a Mac), and not the app itself.
 */
const appRunsHere = () => {
  const { maxTouchPoints, userAgent } = navigator;
  return (
    shellPlatform().projectId === undefined &&
    APP_SYSTEM_RE.test(userAgent) &&
    !userAgent.includes("Android") &&
    !(userAgent.includes("Macintosh") && maxTouchPoints > 1)
  );
};

/**
 * Whether the project can be opened in the desktop app from here: one saved in its folder, where
 * the app finds it.
 */
export const useOpensInApp = () => {
  const saved = useProject(
    (s) => s.info.configured && s.info.storage.mode === "file"
  );
  return saved && appRunsHere();
};

/** The app link to what is selected on the page canvas, else to where the editor is. */
const addressInApp = () => {
  const { selection } = useEditor.getState();
  return linkToApp({
    link:
      selection && useBoard.getState().open === null
        ? linkOfNode(selection)
        : undefined,
    machine: useProject.getState().info.machine,
  });
};

/** Opens the project in the desktop app, at what is selected or where the editor is. */
export const openInApp = () => {
  const address = addressInApp();
  if (address === null) {
    return;
  }
  let lostFocus = false;
  const onBlur = () => {
    lostFocus = true;
  };
  window.addEventListener("blur", onBlur, { once: true });
  setTimeout(() => {
    window.removeEventListener("blur", onBlur);
    if (!lostFocus) {
      toast("Nothing opened?", {
        action: {
          label: "Download",
          onAction: () => window.open(DOWNLOAD, "_blank", "noopener"),
        },
        description: "The desktop app may not be installed on this computer.",
        duration: 10_000,
      });
    }
  }, TAKES_FOCUS);
  const link = document.createElement("a");
  link.href = address;
  link.click();
};
