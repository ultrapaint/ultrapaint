import { HeartIcon } from "lucide-react";
import { Rating, RatingItem } from "../../components/ui/rating.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="Scored">
      <Rating aria-label="Design" defaultValue={3} />
    </Specimen>
    <Specimen name="Not scored">
      <Rating aria-label="Design" />
    </Specimen>
    <Specimen name="Halves, read only">
      <Rating aria-label="Design" readOnly step={0.5} value={3.5} />
    </Specimen>
    <Specimen name="Focus">
      <Rating aria-label="Design" max={1}>
        <RatingItem data-force="focus focus-visible" />
      </Rating>
    </Specimen>
    <Specimen name="Another icon">
      <Rating aria-label="Design" defaultValue={2}>
        <RatingItem icon={HeartIcon} />
      </Rating>
    </Specimen>
    <Specimen name="Disabled">
      <Rating aria-label="Design" defaultValue={3} disabled />
    </Specimen>
  </>
);
