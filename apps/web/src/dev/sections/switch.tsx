import { Switch } from "../../components/ui/switch.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const Both = ({
  disabled,
  force,
  invalid,
  size,
}: {
  disabled?: boolean;
  force?: string;
  invalid?: boolean;
  size?: "default" | "sm";
}) => (
  <div className="flex items-center gap-3">
    {[false, true].map((on) => (
      <Switch
        aria-invalid={invalid}
        aria-label="Snap to grid"
        data-force={force}
        defaultChecked={on}
        disabled={disabled}
        key={String(on)}
        size={size}
      />
    ))}
  </div>
);

export default () => (
  <>
    <Specimen name="Off, on">
      <Both />
    </Specimen>
    <Specimen name="Small">
      <Both size="sm" />
    </Specimen>
    {FORCED.map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Both force={force} />
      </Specimen>
    ))}
    <Specimen name="Disabled">
      <Both disabled />
    </Specimen>
    <Specimen name="Invalid">
      <Both invalid />
    </Specimen>
  </>
);
