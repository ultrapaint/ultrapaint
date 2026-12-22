import { CopyIcon, SearchIcon } from "lucide-react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "../../components/ui/input-group.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="An icon">
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput aria-label="Search" placeholder="Search" />
      </InputGroup>
    </Specimen>
    <Specimen name="A unit and a button">
      <InputGroup>
        <InputGroupInput aria-label="Address" defaultValue="localhost" />
        <InputGroupAddon align="inline-end">
          <InputGroupText>:4770</InputGroupText>
          <InputGroupButton aria-label="Copy" size="icon-xs">
            <CopyIcon />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </Specimen>
    <Specimen name="Focus">
      <InputGroup>
        <InputGroupInput
          aria-label="Address"
          data-force="focus focus-visible"
          defaultValue="localhost"
        />
      </InputGroup>
    </Specimen>
    <Specimen name="Invalid">
      <InputGroup>
        <InputGroupInput
          aria-invalid
          aria-label="Address"
          defaultValue="local host"
        />
      </InputGroup>
    </Specimen>
    <Specimen className="w-72" name="Text over a row of buttons">
      <InputGroup>
        <InputGroupTextarea aria-label="Comment" placeholder="Add a comment" />
        <InputGroupAddon align="block-end">
          <InputGroupButton className="ml-auto" variant="default">
            Send
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </Specimen>
    <Specimen name="Disabled">
      <InputGroup data-disabled>
        <InputGroupInput
          aria-label="Address"
          defaultValue="localhost"
          disabled
        />
      </InputGroup>
    </Specimen>
  </>
);
