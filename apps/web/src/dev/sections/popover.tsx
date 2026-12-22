import { Button } from "../../components/ui/button.tsx";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "../../components/ui/popover.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <Specimen name="Opens from its button">
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        Share
      </PopoverTrigger>
      <PopoverContent>
        <PopoverHeader>
          <PopoverTitle>Share this canvas</PopoverTitle>
          <PopoverDescription>
            Whoever has the link can read it.
          </PopoverDescription>
        </PopoverHeader>
        <Button>Copy link</Button>
      </PopoverContent>
    </Popover>
  </Specimen>
);
