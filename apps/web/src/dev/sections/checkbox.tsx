import { Checkbox } from "../../components/ui/checkbox.tsx";
import { Choice, FORCED, Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="Rest">
      <Choice name="Clip content">
        <Checkbox />
      </Choice>
      <Choice name="Show grid">
        <Checkbox defaultChecked />
      </Choice>
      <Choice name="All layers">
        <Checkbox defaultChecked="indeterminate" />
      </Choice>
    </Specimen>
    {FORCED.map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Choice name="Clip content">
          <Checkbox data-force={force} />
        </Choice>
        <Choice name="Show grid">
          <Checkbox data-force={force} defaultChecked />
        </Choice>
      </Specimen>
    ))}
    <Specimen name="Disabled">
      <Choice name="Clip content">
        <Checkbox disabled />
      </Choice>
      <Choice name="Show grid">
        <Checkbox defaultChecked disabled />
      </Choice>
    </Specimen>
    <Specimen name="Invalid">
      <Choice name="I have a backup">
        <Checkbox aria-invalid />
      </Choice>
    </Specimen>
  </>
);
