/** @jsxRuntime automatic */
// The runtime said here, not only in this package's tsconfig: the server runs this file under
// tsx in development with its own tsconfig, which tsx applies to its own files alone (ADR 0010).
import { Tabs, TabsIndicator, TabsList, TabsTab } from "@ui-sdk/react/tabs";
import { useComponentFrame } from "../../frame.ts";
import {
  items,
  marksOf,
  named,
  type SystemComponentProps,
  type SystemComponentViews,
  str,
} from "../views-kit.tsx";

function SystemTabs(props: SystemComponentProps) {
  const labels = items(props.items).map((item) => item.label);
  const designed = str(props.value) || labels[0] || "";
  const { interactive } = useComponentFrame();
  return (
    <Tabs
      {...marksOf(props)}
      activation="manual"
      data-system="tabs"
      // Designed, the design's tab is selected; running, it is where the user starts.
      key={interactive ? `run:${designed}` : "designed"}
      render={named("root")}
      {...(interactive ? { defaultValue: designed } : { value: designed })}
      onClickCapture={props.onClickCapture}
      style={props.style}
    >
      <TabsList data-slot="tabs-list">
        {labels.map((label) => (
          <TabsTab key={label} render={named("tab", "button")} value={label}>
            {label}
          </TabsTab>
        ))}
        <TabsIndicator data-slot="tabs-indicator" />
      </TabsList>
      {/* The children are the designed tab's panel: what another tab shows is not drawn. */}
      <div data-slot="tab-panel">{props.children}</div>
    </Tabs>
  );
}

/** The family's views, by the name an instance gives. */
export const NAVIGATION_VIEWS: SystemComponentViews = {
  Tabs: SystemTabs,
};
