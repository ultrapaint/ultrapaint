import type { JsonValue } from "@ultrapaint/contracts/base";
import type { PropMeta } from "@ultrapaint/contracts/catalogue";
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { describe, expect, it } from "vitest";
import { withAddresses } from "./addresses.ts";
import { SYSTEM_COMPONENTS } from "./catalogue.ts";

/** What a prop is given that has an `href` wherever one can be: itself, or each of its items'. */
const withHref = ({ name, type }: PropMeta, href: string): JsonValue => {
  if (type.kind === "list") {
    // In a section, where the lists whose items say more only there take it.
    return ["Section:", { href, label: "First" }];
  }
  return name === "href" ? href : "First";
};

const rewritten = (component: string, props: Record<string, JsonValue>) => {
  const root: DesignNode = {
    children: [
      { component, from: SYSTEM_FROM, id: "it", props, type: "instance" },
    ],
    id: "root",
    type: "page",
  };
  const after = withAddresses(root, [], (address) =>
    address === "/pricing" ? "/plans" : undefined
  );
  return JSON.stringify(after).includes("/plans");
};

const PROPS = SYSTEM_COMPONENTS.flatMap(({ name: component, props }) =>
  props.map((prop) => ({ component, name: prop.name, prop }))
);

describe("the addresses of a tree's components (ADR 0015)", () => {
  it.each(PROPS)(
    "are rewritten in the $component's $name when it can have one, and only then",
    ({ component, name, prop }) => {
      // Said here a second way, as text: any mention of an `href` in what the catalogue says of it.
      const has = JSON.stringify({ form: prop.form, name }).includes('"href"');
      expect(rewritten(component, { [name]: withHref(prop, "/pricing") })).toBe(
        has
      );
    }
  );

  it("are found in the components the catalogue gives one", () => {
    const holders = PROPS.filter(({ component, name, prop }) =>
      rewritten(component, { [name]: withHref(prop, "/pricing") })
    ).map(({ component, name }) => `${component}.${name}`);
    expect(holders.sort()).toEqual([
      "HoverCard.href",
      "NavigationMenu.items",
      "Toolbar.items",
    ]);
  });
});
