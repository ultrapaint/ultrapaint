import { createRoot } from "react-dom/client";
import { App } from "./app.tsx";
import { frameErrors, frameOf } from "./canvas/editor-frame.ts";
import { OverlayHost } from "./components/ui/overlays.tsx";
import { followAgentNotifications } from "./lib/agent-notifications.ts";
import { openCanvas } from "./lib/canvas-actions.ts";
import { openLookPage } from "./lib/look-page.ts";
import { followOutOfSight } from "./lib/out-of-sight.ts";
import { pageById, zoomToPage } from "./lib/page-actions.ts";
import { followNotificationsPreference } from "./lib/project-notices.ts";
import { followShellTab } from "./lib/shell-tab.ts";
import { useAgents } from "./state/agents.ts";
import { useAttachments } from "./state/attachments.ts";
import { leaveBoard, openBoard, useBoard } from "./state/board.ts";
import { setView, zoomToFit } from "./state/camera.ts";
import { useComponents } from "./state/components.ts";
import { api } from "./state/connection.ts";
import { useDocuments } from "./state/documents.ts";
import { useEditor } from "./state/editor.ts";
import { useIsolation } from "./state/isolation.ts";
import { goTo } from "./state/location.ts";
import { showLeftPanel } from "./state/panels.ts";
import { followPersonPreferences } from "./state/person-preferences.ts";
import { followPreferences } from "./state/preferences.ts";
import { useProject } from "./state/project.ts";
import { followProjectColorPresets } from "./state/project-color-presets.ts";
import { select } from "./state/selection.ts";
import { followTheme } from "./state/theme.ts";
import { useVariations } from "./state/variations.ts";
import "./styles.css";

if (import.meta.env.DEV) {
  (window as unknown as { __ed: unknown }).__ed = {
    api,
    frameErrors,
    frameOf,
    goTo,
    leaveBoard,
    openBoard,
    // What `pnpm bench:canvas` drives the canvas with.
    openCanvas,
    openLookPage,
    select,
    setView,
    showLeftPanel,
    useAgents,
    useAttachments,
    useBoard,
    useComponents,
    useDocuments,
    useEditor,
    useIsolation,
    useProject,
    useVariations,
    zoomToFit,
    // A page by its id, as a script has it.
    zoomToPage: (id: string) => {
      const page = pageById(id);
      if (!page) {
        throw new Error(`zoomToPage: no page ${id}`);
      }
      return zoomToPage(page);
    },
  };
}

followTheme();
followPreferences();
followAgentNotifications();
followNotificationsPreference();
followPersonPreferences();
followProjectColorPresets();
followShellTab();
followOutOfSight();

createRoot(document.getElementById("root") as HTMLElement).render(
  <>
    <App />
    <OverlayHost />
  </>
);
