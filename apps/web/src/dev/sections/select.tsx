import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const Weight = ({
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
  <Select defaultValue="regular" disabled={disabled}>
    <SelectTrigger
      aria-invalid={invalid}
      aria-label="Weight"
      className="w-full"
      data-force={force}
      size={size}
    >
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectGroup>
        <SelectGroupLabel>Text</SelectGroupLabel>
        <SelectItem value="regular">Regular</SelectItem>
        <SelectItem value="medium">Medium</SelectItem>
      </SelectGroup>
      <SelectSeparator />
      <SelectGroup>
        <SelectGroupLabel>Display</SelectGroupLabel>
        <SelectItem value="bold">Bold</SelectItem>
        <SelectItem disabled value="black">
          Black
        </SelectItem>
      </SelectGroup>
    </SelectContent>
  </Select>
);

export default () => (
  <>
    <Specimen name="Rest">
      <Weight />
    </Specimen>
    <Specimen name="Small">
      <Weight size="sm" />
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Weight force={force} />
      </Specimen>
    ))}
    <Specimen name="Invalid">
      <Weight invalid />
    </Specimen>
    <Specimen name="Disabled">
      <Weight disabled />
    </Specimen>
  </>
);
