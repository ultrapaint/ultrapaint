/**
 * The starter's components (ADR 0015): one for each of ultrapaint's system components, by the same
 * name, taking the same props, its parts marked with the system component's `data-slot`s (the root
 * `root`, as a look names it), its variants in a `cva` whose axes and members are the
 * system component's, and on ui-sdk where the system component is. A system component's slots are
 * parts here: a Dialog's footer is a `DialogFooter` among its children, as the Code tab writes it.
 * Implementing a design then gives each its component file's look, part by part.
 *
 * An application installs ui-sdk as it is published, and this workspace patches it
 * (`patches/@ui-sdk__*`): nothing here uses what the patches add. A part of ui-sdk's keeps its own
 * `data-slot` over one it is given, so a part the catalogue names otherwise gets its name from the
 * element it renders (`render={<div data-slot="select-popup" />}`).
 *
 * Each source is in its family's module (`starter/`), by the families the system components have.
 */
import { applicationFileOf } from "@ultrapaint/contracts/catalogue";
import { BASICS_STARTERS } from "./starter/basics.ts";
import { CHOICES_STARTERS } from "./starter/choices.ts";
import { CONTENT_STARTERS } from "./starter/content.ts";
import { DATES_STARTERS } from "./starter/dates.ts";
import { FIELDS_STARTERS } from "./starter/fields.ts";
import { STARTER_LIB } from "./starter/lib.ts";
import { MENUS_STARTERS } from "./starter/menus.ts";
import { NAVIGATION_STARTERS } from "./starter/navigation.ts";
import { OVERLAYS_STARTERS } from "./starter/overlays.ts";
import { PANES_STARTERS } from "./starter/panes.ts";
import { PICKERS_STARTERS } from "./starter/pickers.ts";

/** The starter's components, one per system component, by file inside `src/` (`applicationFileOf`). */
export const STARTER_COMPONENTS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    Object.entries({
      ...BASICS_STARTERS,
      ...FIELDS_STARTERS,
      ...CHOICES_STARTERS,
      ...PICKERS_STARTERS,
      ...DATES_STARTERS,
      ...NAVIGATION_STARTERS,
      ...CONTENT_STARTERS,
      ...PANES_STARTERS,
      ...MENUS_STARTERS,
      ...OVERLAYS_STARTERS,
    }).map(([name, text]) => [
      `components/ui/${applicationFileOf(name)}.tsx`,
      text,
    ])
  ),
  ...STARTER_LIB,
};

/** The starter's first screen, made of its components. */
export const STARTER_APP = `import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

/** The first screen: replace it with yours, designed in Ultrapaint and implemented here. */
export const App = () => (
  <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-6">
    <Badge variant="secondary">New</Badge>
    <Card description="Design it in Ultrapaint, then implement it here." title="Your application">
      <Input label="Email" placeholder="you@example.com" type="email" />
      <CardFooter>
        <Button>Get started</Button>
      </CardFooter>
    </Card>
  </main>
);
`;
