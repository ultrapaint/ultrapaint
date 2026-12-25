/** A new application's own component, drawn with what the system component is (`drawn.ts`). */
import { applicationNameOf } from "@ultrapaint/contracts/catalogue";
import { systemComponentOf } from "@ultrapaint/system-components/catalogue";
import { type ComponentType, createElement, type ReactNode } from "react";
import type { Drawn } from "./drawn.ts";

/** What a starter component's file exports: the component and its parts. */
export type Parts = Readonly<
  Record<
    string,
    ComponentType<Record<string, unknown> & { children?: ReactNode }>
  >
>;

/** The component as the application writes it: a slot's words in its part, the default one's its children. */
export const applicationOf = (
  parts: Parts,
  { component, props, words }: Drawn
): ReactNode => {
  const View = parts[component];
  if (!View) {
    throw new Error(`the starter has no ${component}`);
  }
  const slots = systemComponentOf(component)?.slots ?? [];
  const children = Object.entries(words).flatMap(
    ([slot, said]): ReactNode[] => {
      const held = said.map((text) =>
        createElement("p", { key: `${slot}/${text}` }, text)
      );
      if (slots.find((s) => s.name === slot)?.holds === "default") {
        return held;
      }
      const name = applicationNameOf(component, slot);
      const Part = parts[name];
      if (!Part) {
        throw new Error(`the starter has no ${name}`);
      }
      return [createElement(Part, { key: slot }, held)];
    }
  );
  return children.length > 0
    ? createElement(View, props, children)
    : createElement(View, props);
};
