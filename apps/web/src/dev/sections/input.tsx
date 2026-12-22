import { Input } from "../../components/ui/input.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="Empty">
      <Input aria-label="Name" placeholder="Landing" />
    </Specimen>
    <Specimen name="Filled">
      <Input aria-label="Name" defaultValue="Checkout" />
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Input aria-label="Name" data-force={force} defaultValue="Checkout" />
      </Specimen>
    ))}
    <Specimen name="Invalid">
      <Input aria-invalid aria-label="Name" defaultValue="Check/out" />
    </Specimen>
    <Specimen name="Disabled">
      <Input aria-label="Name" defaultValue="Checkout" disabled />
    </Specimen>
  </>
);
