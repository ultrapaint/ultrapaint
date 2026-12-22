import { Kbd, KbdGroup } from "../../components/ui/kbd.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="A key">
      <Kbd>⌘K</Kbd>
    </Specimen>
    <Specimen name="A group">
      <KbdGroup>
        <Kbd>Ctrl</Kbd>
        <Kbd>Shift</Kbd>
        <Kbd>P</Kbd>
      </KbdGroup>
    </Specimen>
  </>
);
