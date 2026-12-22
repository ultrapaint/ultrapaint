/**
 * A choice in the tray under a composer or Ask an agent's field: its muted name, its value and a
 * chevron, opening a menu of the values, each with the line of what it does when it has one.
 */
import { ChevronDown } from "lucide-react";
import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuContent,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@/components/ui/menu";
import { trayTrigger } from "./composer-style.ts";

/** A value of a tray choice: what it is called, and what it does when the name leaves it open. */
export interface TrayOption<T extends string> {
  readonly label: string;
  readonly line?: string;
  readonly value: T;
}

export const TrayChoice = <T extends string>({
  field,
  name,
  onChange,
  options,
  value,
}: {
  /** The field the menu gives the focus back to. */
  field: RefObject<HTMLTextAreaElement | null>;
  name: string;
  onChange: (value: T) => void;
  options: readonly TrayOption<T>[];
  value: T;
}) => {
  const chosen = options.find((o) => o.value === value)?.label ?? value;
  const described = options.some((o) => o.line !== undefined);
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            aria-label={`${name}: ${chosen}`}
            className={trayTrigger}
            variant="ghost"
          />
        }
      >
        {name}
        <span className="truncate text-foreground">{chosen}</span>
        <ChevronDown
          className="size-3.5 shrink-0 opacity-70"
          data-icon="inline-end"
        />
      </MenuTrigger>
      <MenuContent
        align="start"
        className={described ? "w-64" : "w-auto min-w-32"}
        finalFocus={() => field.current}
      >
        <MenuRadioGroup
          onValueChange={(next: string) =>
            onChange(options.find((o) => o.value === next)?.value ?? value)
          }
          value={value}
        >
          {options.map((o) => (
            <MenuRadioItem closeOnSelect key={o.value} value={o.value}>
              {o.line === undefined ? (
                o.label
              ) : (
                <span className="flex min-w-0 flex-1 flex-col py-0.5">
                  {o.label}
                  <span className="whitespace-normal font-body-small text-muted-foreground">
                    {o.line}
                  </span>
                </span>
              )}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
};
