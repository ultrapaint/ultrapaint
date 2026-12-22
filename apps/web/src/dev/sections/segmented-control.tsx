import { LayoutGridIcon, ListIcon } from "lucide-react";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "../../components/ui/segmented-control.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="Text, one disabled">
      <SegmentedControl aria-label="Width" defaultValue="hug">
        <SegmentedControlItem value="hug">Hug</SegmentedControlItem>
        <SegmentedControlItem value="fill">Fill</SegmentedControlItem>
        <SegmentedControlItem disabled value="fixed">
          Fixed
        </SegmentedControlItem>
      </SegmentedControl>
    </Specimen>
    <Specimen name="Icons">
      <SegmentedControl aria-label="View" className="w-fit" defaultValue="list">
        <SegmentedControlItem aria-label="List" value="list">
          <ListIcon />
        </SegmentedControlItem>
        <SegmentedControlItem aria-label="Grid" value="grid">
          <LayoutGridIcon />
        </SegmentedControlItem>
      </SegmentedControl>
    </Specimen>
    <Specimen name="Vertical">
      <SegmentedControl
        aria-label="View"
        defaultValue="list"
        orientation="vertical"
      >
        <SegmentedControlItem value="list">List</SegmentedControlItem>
        <SegmentedControlItem value="grid">Grid</SegmentedControlItem>
      </SegmentedControl>
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <SegmentedControl aria-label="View" defaultValue="list">
          <SegmentedControlItem value="list">List</SegmentedControlItem>
          <SegmentedControlItem data-force={force} value="grid">
            Grid
          </SegmentedControlItem>
        </SegmentedControl>
      </Specimen>
    ))}
    <Specimen name="Disabled">
      <SegmentedControl aria-label="View" defaultValue="list" disabled>
        <SegmentedControlItem value="list">List</SegmentedControlItem>
        <SegmentedControlItem value="grid">Grid</SegmentedControlItem>
      </SegmentedControl>
    </Specimen>
  </>
);
