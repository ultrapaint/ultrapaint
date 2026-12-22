import { Checkbox } from "../../components/ui/checkbox.tsx";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from "../../components/ui/field.tsx";
import { Input } from "../../components/ui/input.tsx";
import { Switch } from "../../components/ui/switch.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="Vertical">
      <Field>
        <FieldLabel>Name</FieldLabel>
        <Input defaultValue="Checkout" />
        <FieldDescription>Links follow a new name.</FieldDescription>
      </Field>
    </Specimen>
    <Specimen name="Invalid">
      <Field invalid>
        <FieldLabel>Port</FieldLabel>
        <Input defaultValue="80a" />
        <FieldError>Digits only, up to 65535.</FieldError>
      </Field>
    </Specimen>
    <Specimen name="Disabled">
      <Field disabled>
        <FieldLabel>Name</FieldLabel>
        <Input defaultValue="Checkout" />
      </Field>
    </Specimen>
    <Specimen className="w-72" name="Horizontal">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel>Snap to grid</FieldLabel>
        </FieldContent>
        <Switch />
      </Field>
    </Specimen>
    <Specimen className="w-72" name="A set">
      <FieldSet className="w-full">
        <FieldLegend>Export</FieldLegend>
        <FieldGroup>
          <Field orientation="horizontal">
            <Checkbox defaultChecked />
            <FieldLabel>Hidden layers</FieldLabel>
          </Field>
          <FieldSeparator />
          <Field orientation="horizontal">
            <Checkbox />
            <FieldLabel>Comments</FieldLabel>
          </Field>
        </FieldGroup>
      </FieldSet>
    </Specimen>
  </>
);
