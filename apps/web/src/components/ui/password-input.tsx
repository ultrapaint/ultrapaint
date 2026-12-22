import {
  PasswordInputControl as ControlPrimitive,
  PasswordInput as RootPrimitive,
  PasswordInputToggle as TogglePrimitive,
} from "@ui-sdk/react/password-input";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  fieldBoxButtonClass,
  fieldBoxClass,
  fieldBoxInputClass,
} from "./looks.ts";
import type { Styled } from "./styled.ts";

function PasswordInput({ className, ...props }: Styled<typeof RootPrimitive>) {
  return <RootPrimitive className={cn(fieldBoxClass, className)} {...props} />;
}

function PasswordInputControl({
  className,
  ...props
}: Omit<Styled<typeof ControlPrimitive>, "children">) {
  return (
    <ControlPrimitive
      className={cn(fieldBoxInputClass, className)}
      {...props}
    />
  );
}

/** Shows what was typed, and hides it again. */
function PasswordInputToggle({
  className,
  ...props
}: Omit<Styled<typeof TogglePrimitive>, "children">) {
  return (
    <TogglePrimitive
      aria-label="Show password"
      className={cn(fieldBoxButtonClass, "mr-px", className)}
      {...props}
    >
      {(state) => (state.visible ? <EyeOffIcon /> : <EyeIcon />)}
    </TogglePrimitive>
  );
}

export { PasswordInput, PasswordInputControl, PasswordInputToggle };
