import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "../../components/ui/slider.tsx";
import { Specimen } from "../specimen.tsx";

const Zoom = ({ disabled, force }: { disabled?: boolean; force?: string }) => (
  <Slider className="w-full" defaultValue={40} disabled={disabled}>
    <SliderControl>
      <SliderTrack>
        <SliderIndicator />
        <SliderThumb aria-label="Zoom" data-force={force} />
      </SliderTrack>
    </SliderControl>
  </Slider>
);

export default () => (
  <>
    <Specimen name="Rest">
      <Zoom />
    </Specimen>
    <Specimen name="Focus">
      <Zoom force="focus focus-visible" />
    </Specimen>
    <Specimen name="Disabled">
      <Zoom disabled />
    </Specimen>
  </>
);
