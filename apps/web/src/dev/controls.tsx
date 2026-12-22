/** The Controls page's entry (`controls.html`), served in dev alone. */
import { createRoot } from "react-dom/client";
import { OverlayHost } from "../components/ui/overlays.tsx";
import { followPreferences } from "../state/preferences.ts";
import { followTheme } from "../state/theme.ts";
import "../styles.css";
import { ControlsPage } from "./controls-page.tsx";
import { followForcedStates } from "./forced-states.ts";

followTheme();
followPreferences();
followForcedStates();

createRoot(document.getElementById("root") as HTMLElement).render(
  <>
    <ControlsPage />
    <OverlayHost />
  </>
);
