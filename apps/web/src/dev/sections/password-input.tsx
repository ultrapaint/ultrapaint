import {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
} from "../../components/ui/password-input.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="Empty">
      <PasswordInput>
        <PasswordInputControl aria-label="Password" placeholder="Password" />
        <PasswordInputToggle />
      </PasswordInput>
    </Specimen>
    <Specimen name="Hidden">
      <PasswordInput defaultValue="paper lantern">
        <PasswordInputControl aria-label="Password" />
        <PasswordInputToggle />
      </PasswordInput>
    </Specimen>
    <Specimen name="Shown">
      <PasswordInput defaultValue="paper lantern" defaultVisible>
        <PasswordInputControl aria-label="Password" />
        <PasswordInputToggle />
      </PasswordInput>
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <PasswordInput data-force={force} defaultValue="paper lantern">
          <PasswordInputControl aria-label="Password" data-force={force} />
          <PasswordInputToggle />
        </PasswordInput>
      </Specimen>
    ))}
    <Specimen name="Invalid">
      <PasswordInput defaultValue="pa">
        <PasswordInputControl aria-invalid aria-label="Password" />
        <PasswordInputToggle />
      </PasswordInput>
    </Specimen>
    <Specimen name="Disabled">
      <PasswordInput defaultValue="paper lantern" disabled>
        <PasswordInputControl aria-label="Password" />
        <PasswordInputToggle />
      </PasswordInput>
    </Specimen>
  </>
);
