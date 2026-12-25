/** A page of a new application that draws one component after the other: `pnpm measure:components`. */
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { applicationOf, type Parts } from "./application-side.ts";
import type { Drawn } from "./drawn.ts";

/** Draws a component alone in a column of the page, until it is unmounted. */
export const showIn = (parts: Parts, drawn: Drawn, width: number) => {
  const page = document.createElement("div");
  document.body.replaceChildren(page);
  const root = createRoot(page);
  flushSync(() =>
    root.render(
      createElement(
        "div",
        {
          style: {
            alignItems: "flex-start",
            display: "flex",
            flexDirection: "column",
            width,
          },
        },
        applicationOf(parts, drawn)
      )
    )
  );
  return root;
};

/**
 * The field whose list opens only for what a person types: a TriggerMenu's, which whoever draws one
 * open types in again, as only it knows how to.
 */
export const typedField = ({ component, props }: Drawn) =>
  component === "TriggerMenu" && props.open
    ? document.querySelector<HTMLTextAreaElement>(
        '[data-slot="trigger-menu-input"]'
      )
    : null;
