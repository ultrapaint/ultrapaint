import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "../../components/ui/progress.tsx";
import { Specimen } from "../specimen.tsx";

const states = [
  { name: "Under way", value: 40 },
  { name: "Done", value: 100 },
  { name: "No known end", value: null },
];

export default () => (
  <>
    {states.map(({ name, value }) => (
      <Specimen key={name} name={name}>
        <Progress value={value}>
          <ProgressLabel>Exporting pages</ProgressLabel>
          <ProgressValue />
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
      </Specimen>
    ))}
  </>
);
