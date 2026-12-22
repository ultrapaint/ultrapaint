import { TimeInput } from "../../components/ui/time-input.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="Empty">
      <TimeInput aria-label="Start" />
    </Specimen>
    <Specimen name="Set">
      <TimeInput aria-label="Start" defaultValue="09:30" />
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <TimeInput aria-label="Start" data-force={force} defaultValue="09:30" />
      </Specimen>
    ))}
    <Specimen name="Invalid">
      <TimeInput aria-label="Start" defaultValue="09:30" min="10:00" />
    </Specimen>
    <Specimen name="Disabled">
      <TimeInput aria-label="Start" defaultValue="09:30" disabled />
    </Specimen>
  </>
);
