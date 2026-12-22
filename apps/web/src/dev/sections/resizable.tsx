import {
  Resizable,
  ResizableHandle,
  ResizablePanel,
} from "../../components/ui/resizable.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const Panels = ({
  orientation,
  ...props
}: {
  "data-force"?: string;
  "data-hovering"?: "";
  orientation?: "horizontal" | "vertical";
}) => (
  <div className="h-28 w-full overflow-hidden rounded-lg border font-body text-muted-foreground">
    <Resizable orientation={orientation}>
      <ResizablePanel className="p-2" defaultSize={40} minSize={20}>
        Layers
      </ResizablePanel>
      <ResizableHandle aria-label="Resize Layers" {...props} />
      <ResizablePanel className="p-2" minSize={20}>
        Canvas
      </ResizablePanel>
    </Resizable>
  </div>
);

export default () => (
  <>
    <Specimen name="Side by side">
      <Panels />
    </Specimen>
    <Specimen name="One over the other">
      <Panels orientation="vertical" />
    </Specimen>
    <Specimen name="Hover, dragged">
      <Panels data-hovering="" />
    </Specimen>
    {FORCED.slice(1, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Panels data-force={force} />
      </Specimen>
    ))}
  </>
);
