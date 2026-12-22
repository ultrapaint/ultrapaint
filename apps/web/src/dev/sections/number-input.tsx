import type { ComponentProps } from "react";
import { Field, FieldLabel } from "../../components/ui/field.tsx";
import {
  NumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
  NumberInputScrubArea,
  NumberInputScrubAreaCursor,
} from "../../components/ui/number-input.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const Columns = ({
  force,
  invalid,
  ...props
}: ComponentProps<typeof NumberInput> & {
  force?: string;
  invalid?: boolean;
}) => (
  <NumberInput defaultValue={3} max={12} min={1} {...props}>
    <NumberInputGroup data-force={force}>
      <NumberInputControl
        aria-invalid={invalid}
        aria-label="Columns"
        data-force={force}
      />
      <NumberInputDecrement />
      <NumberInputIncrement />
    </NumberInputGroup>
  </NumberInput>
);

export default () => (
  <>
    <Specimen name="Steps, at its least">
      <Columns defaultValue={1} />
    </Specimen>
    <Specimen name="A label that scrubs">
      <NumberInput defaultValue={24}>
        <NumberInputGroup>
          <NumberInputScrubArea aria-hidden>
            W
            <NumberInputScrubAreaCursor />
          </NumberInputScrubArea>
          <NumberInputControl aria-label="Width" />
        </NumberInputGroup>
      </NumberInput>
    </Specimen>
    <Specimen name="In a field">
      <Field>
        <NumberInput defaultValue={0.5} max={1} min={0} step={0.1}>
          <NumberInputScrubArea>
            <FieldLabel>Opacity</FieldLabel>
            <NumberInputScrubAreaCursor />
          </NumberInputScrubArea>
          <NumberInputGroup>
            <NumberInputControl />
          </NumberInputGroup>
        </NumberInput>
      </Field>
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Columns force={force} />
      </Specimen>
    ))}
    <Specimen name="Invalid">
      <Columns invalid />
    </Specimen>
    <Specimen name="Disabled">
      <Columns disabled />
    </Specimen>
  </>
);
