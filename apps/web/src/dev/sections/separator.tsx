import { Separator } from "../../components/ui/separator.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="Horizontal">
      <Separator />
    </Specimen>
    <Specimen name="Vertical">
      <div className="flex h-control">
        <Separator orientation="vertical" />
      </div>
    </Specimen>
  </>
);
