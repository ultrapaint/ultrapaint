import type { ComponentProps } from "react";
import {
  OTPInput,
  OTPInputGroup,
  OTPInputSeparator,
  OTPInputSlot,
} from "../../components/ui/otp-input.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const Code = ({
  active,
  ...props
}: Omit<ComponentProps<typeof OTPInput>, "maxLength"> & {
  /** The slot shown as the one typed in, as if the field had the focus. */
  active?: number;
}) => (
  <OTPInput aria-label="Code" maxLength={6} {...props}>
    <OTPInputGroup>
      {[0, 1, 2].map((index) => (
        <OTPInputSlot index={index} key={index} />
      ))}
    </OTPInputGroup>
    <OTPInputSeparator />
    <OTPInputGroup>
      {[3, 4, 5].map((index) => (
        <OTPInputSlot
          index={index}
          key={index}
          render={index === active ? <div data-active="" /> : undefined}
        />
      ))}
    </OTPInputGroup>
  </OTPInput>
);

export default () => (
  <>
    <Specimen className="w-56" name="Empty">
      <Code />
    </Specimen>
    <Specimen className="w-56" name="Typed">
      <Code defaultValue="4821" />
    </Specimen>
    {FORCED.slice(0, 1).map(({ force, name }) => (
      <Specimen className="w-56" key={name} name={name}>
        <Code data-force={force} defaultValue="4821" />
      </Specimen>
    ))}
    <Specimen className="w-56" name="Focus">
      <Code active={4} defaultValue="4821" />
    </Specimen>
    <Specimen className="w-56" name="Invalid">
      <Code aria-invalid defaultValue="482160" />
    </Specimen>
    <Specimen className="w-56" name="Disabled">
      <Code defaultValue="482160" disabled />
    </Specimen>
  </>
);
