import { Textarea } from "../../components/ui/textarea.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const text = "Orders ship on weekdays, before noon.";

export default () => (
  <>
    <Specimen name="Empty">
      <Textarea aria-label="Note" placeholder="Add a note" />
    </Specimen>
    <Specimen name="Filled">
      <Textarea aria-label="Note" defaultValue={text} />
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Textarea aria-label="Note" data-force={force} defaultValue={text} />
      </Specimen>
    ))}
    <Specimen name="Invalid">
      <Textarea aria-invalid aria-label="Note" defaultValue={text} />
    </Specimen>
    <Specimen name="Disabled">
      <Textarea aria-label="Note" defaultValue={text} disabled />
    </Specimen>
  </>
);
