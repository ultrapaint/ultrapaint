/**
 * Settings › Canvas: how the canvas behaves for the person, its grid, its comments, what the
 * scroll wheel does and what a click on a component does. The person's, in every project, kept in
 * the browser; how the editor's interface looks is Settings › Appearance.
 */
import { Switch } from "@/components/ui/switch";
import { Segmented } from "../components/segmented.tsx";
import { useCanvasGrid } from "../state/canvas-grid.ts";
import { useComments } from "../state/comments.ts";
import {
  type ComponentClick,
  type ScrollWheel,
  usePreferences,
} from "../state/preferences.ts";
import { resetOf } from "./settings-appearance.tsx";
import { Group, Row } from "./settings-group.tsx";

export const CanvasSection = () => {
  const preferences = usePreferences();
  const { set } = preferences;
  const grid = useCanvasGrid((s) => s.visible);
  const comments = useComments((s) => s.visible);
  return (
    <Group>
      <Row
        description="What you place snaps to its 8px cells."
        htmlFor="settings-grid"
        setting="grid"
        title="Show the grid"
      >
        <Switch
          checked={grid}
          id="settings-grid"
          onCheckedChange={() => useCanvasGrid.getState().toggle()}
        />
      </Row>
      <Row htmlFor="settings-comments" setting="comments" title="Show comments">
        <Switch
          checked={comments}
          id="settings-comments"
          onCheckedChange={() => useComments.getState().toggleVisible()}
        />
      </Row>
      <Row
        onReset={resetOf("scrollWheel", preferences.scrollWheel)}
        setting="scroll-wheel"
        title="Scroll wheel"
      >
        <Segmented<ScrollWheel>
          aria-label="Scroll wheel"
          onChange={(v) => set("scrollWheel", v)}
          options={[
            { label: "Pans", value: "pan" },
            { label: "Zooms", value: "zoom" },
          ]}
          value={preferences.scrollWheel}
        />
      </Row>
      <Row
        onReset={resetOf("componentClick", preferences.componentClick)}
        setting="component-click"
        title="Clicking a component in the Library"
      >
        <Segmented<ComponentClick>
          aria-label="Clicking a component in the Library"
          onChange={(v) => set("componentClick", v)}
          options={[
            { label: "Opens it", value: "open" },
            { label: "Inserts it", value: "insert" },
          ]}
          value={preferences.componentClick}
        />
      </Row>
    </Group>
  );
};
