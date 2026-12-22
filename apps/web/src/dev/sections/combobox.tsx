import { ChevronDownIcon } from "lucide-react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "../../components/ui/combobox.tsx";
import {
  InputGroup,
  InputGroupAddon,
} from "../../components/ui/input-group.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const faces = ["Archivo", "Figtree", "Newsreader", "Work Sans"];

const Faces = ({
  disabled,
  force,
  invalid,
}: {
  disabled?: boolean;
  force?: string;
  invalid?: boolean;
}) => (
  <Combobox<string> defaultValue="Figtree" disabled={disabled} items={faces}>
    <InputGroup data-disabled={disabled} data-force={force}>
      <ComboboxInput
        aria-invalid={invalid}
        aria-label="Typeface"
        className="h-full min-w-0 flex-1 bg-transparent px-2 font-field outline-none disabled:opacity-50"
        data-name="input-group-control"
      />
      <InputGroupAddon align="inline-end" className="py-0 pr-1">
        <ComboboxTrigger
          aria-label="Typefaces"
          className="flex size-5 cursor-pointer items-center justify-center rounded-sm"
        >
          <ChevronDownIcon className="size-3" />
        </ComboboxTrigger>
      </InputGroupAddon>
    </InputGroup>
    <ComboboxContent className="min-w-(--anchor-width)">
      <ComboboxEmpty>No typeface</ComboboxEmpty>
      <ComboboxList>
        {faces.map((face) => (
          <ComboboxItem key={face} value={face}>
            {face}
          </ComboboxItem>
        ))}
      </ComboboxList>
    </ComboboxContent>
  </Combobox>
);

export default () => (
  <>
    <Specimen name="Opens from its field and its chevron">
      <Faces />
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Faces force={force} />
      </Specimen>
    ))}
    <Specimen name="Disabled">
      <Faces disabled />
    </Specimen>
    <Specimen name="Invalid">
      <Faces invalid />
    </Specimen>
  </>
);
