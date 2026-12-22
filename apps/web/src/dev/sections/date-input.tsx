import { DateInput } from "../../components/ui/date-input.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="Empty">
      <DateInput aria-label="Due date" />
    </Specimen>
    <Specimen name="Set">
      <DateInput aria-label="Due date" defaultValue="2026-11-02" />
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <DateInput
          aria-label="Due date"
          data-force={force}
          defaultValue="2026-11-02"
        />
      </Specimen>
    ))}
    <Specimen name="Invalid">
      <DateInput
        aria-label="Due date"
        defaultValue="2026-11-02"
        min="2026-12-01"
      />
    </Specimen>
    <Specimen name="Disabled">
      <DateInput aria-label="Due date" defaultValue="2026-11-02" disabled />
    </Specimen>
  </>
);
