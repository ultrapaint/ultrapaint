import { Input } from "../../components/ui/input.tsx";
import { Label } from "../../components/ui/label.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <Specimen name="Over its field">
    <Label htmlFor="label-section">Name</Label>
    <Input defaultValue="Checkout" id="label-section" />
  </Specimen>
);
