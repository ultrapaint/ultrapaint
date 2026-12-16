// @vitest-environment happy-dom
import "../../testing/fake-browser.ts";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { composerBox } from "../composer-style.ts";
import { NumberField } from "../number-field.tsx";
import { Segmented } from "../segmented.tsx";
import { Button } from "./button.tsx";
import { Combobox, ComboboxChips, ComboboxChipsInput } from "./combobox.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu.tsx";
import { Input } from "./input.tsx";
import { InputGroup, InputGroupInput } from "./input-group.tsx";
import { NativeSelect, NativeSelectOption } from "./native-select.tsx";
import { Select, SelectTrigger, SelectValue } from "./select.tsx";
import { Tabs, TabsList, TabsTrigger } from "./tabs.tsx";
import { Textarea } from "./textarea.tsx";
import { Toggle } from "./toggle.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const WHITESPACE = /\s+/;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);

afterEach(() => {
  act(() => root.render(null));
});

/** A rendered part of a control, found by its `data-slot` (a menu's items are in a portal). */
interface Part {
  name: string;
  node: ReactNode;
  slot: string;
}

const classesOf = ({ node, slot }: Part): string[] => {
  act(() => root.render(node));
  const element = document.querySelector(`[data-slot=${slot}]`);
  if (element === null) {
    throw new Error(`no ${slot} rendered`);
  }
  return element.className.split(WHITESPACE);
};

const noop = () => undefined;

const segmented = (
  <Segmented
    onChange={noop}
    options={[
      { label: "Fill", value: "fill" },
      { label: "Hug", value: "hug" },
    ]}
    value="fill"
  />
);

const tabs = (
  <Tabs defaultValue="a">
    <TabsList>
      <TabsTrigger value="a">Design</TabsTrigger>
    </TabsList>
  </Tabs>
);

const select = (
  <Select>
    <SelectTrigger>
      <SelectValue />
    </SelectTrigger>
  </Select>
);

const nativeSelect = (
  <NativeSelect>
    <NativeSelectOption value="a">A</NativeSelectOption>
  </NativeSelect>
);

const inputGroup = (
  <InputGroup>
    <InputGroupInput />
  </InputGroup>
);

const chips = (
  <Combobox multiple>
    <ComboboxChips>
      <ComboboxChipsInput />
    </ComboboxChips>
  </Combobox>
);

const numberField = (
  <NumberField label="W" onCommit={noop} title="Width" value={120} />
);

const menu = (
  <DropdownMenu open>
    <DropdownMenuTrigger>Open</DropdownMenuTrigger>
    <DropdownMenuContent>
      <DropdownMenuItem>Rename</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

/** Each control and the height class that draws it 28px. */
const HEIGHTS: (Part & { height: string })[] = [
  {
    height: "h-control",
    name: "a button",
    node: <Button>Save</Button>,
    slot: "button",
  },
  {
    height: "size-control",
    name: "an icon button",
    node: <Button aria-label="Add" size="icon" />,
    slot: "button",
  },
  {
    height: "h-control",
    name: "a toggle",
    node: <Toggle>Bold</Toggle>,
    slot: "toggle",
  },
  {
    height: "h-control",
    name: "a segmented control",
    node: segmented,
    slot: "toggle-group",
  },
  {
    height: "group-data-horizontal/tabs:h-control",
    name: "a tab list",
    node: tabs,
    slot: "tabs-list",
  },
  { height: "h-control", name: "a text field", node: <Input />, slot: "input" },
  {
    height: "data-[size=default]:h-control",
    name: "a select",
    node: select,
    slot: "select-trigger",
  },
  {
    height: "h-control",
    name: "a native select",
    node: nativeSelect,
    slot: "native-select",
  },
  {
    height: "h-control",
    name: "an input group",
    node: inputGroup,
    slot: "input-group",
  },
  {
    height: "min-h-control",
    name: "a combobox's chips",
    node: chips,
    slot: "combobox-chips",
  },
  {
    height: "h-control",
    name: "a number field",
    node: numberField,
    slot: "number-field",
  },
  {
    height: "min-h-control",
    name: "a menu item",
    node: menu,
    slot: "dropdown-menu-item",
  },
];

/** Each control and its text style: a control's label, or the value a field holds. */
const TEXTS: (Part & { text: "font-control" | "font-field" })[] = [
  {
    name: "a button",
    node: <Button>Save</Button>,
    slot: "button",
    text: "font-control",
  },
  {
    name: "a toggle",
    node: <Toggle>Bold</Toggle>,
    slot: "toggle",
    text: "font-control",
  },
  {
    name: "a segmented item",
    node: segmented,
    slot: "toggle-group-item",
    text: "font-control",
  },
  { name: "a tab", node: tabs, slot: "tabs-trigger", text: "font-control" },
  {
    name: "a menu item",
    node: menu,
    slot: "dropdown-menu-item",
    text: "font-control",
  },
  { name: "a text field", node: <Input />, slot: "input", text: "font-field" },
  {
    name: "a text area",
    node: <Textarea />,
    slot: "textarea",
    text: "font-field",
  },
  {
    name: "a select",
    node: select,
    slot: "select-trigger",
    text: "font-field",
  },
  {
    name: "a native select",
    node: nativeSelect,
    slot: "native-select",
    text: "font-field",
  },
  {
    name: "a combobox's chips",
    node: chips,
    slot: "combobox-chips",
    text: "font-field",
  },
  {
    name: "a number field",
    node: numberField,
    slot: "number-field",
    text: "font-field",
  },
];

/** Each field: it holds a value. */
const FIELDS: Part[] = [
  { name: "a text field", node: <Input />, slot: "input" },
  { name: "a text area", node: <Textarea />, slot: "textarea" },
  { name: "a select", node: select, slot: "select-trigger" },
  { name: "a native select", node: nativeSelect, slot: "native-select" },
  { name: "an input group", node: inputGroup, slot: "input-group" },
  { name: "a combobox's chips", node: chips, slot: "combobox-chips" },
  { name: "a number field", node: numberField, slot: "number-field" },
];

describe("the editor's controls", () => {
  it.each(HEIGHTS)("$name is a control's height", (part) => {
    expect(classesOf(part)).toContain(part.height);
  });

  it.each(TEXTS)("$name takes $text", (part) => {
    expect(classesOf(part)).toContain(part.text);
  });

  it.each(FIELDS)("$name is a grey fill with no edge at rest", (part) => {
    const classes = classesOf(part);
    expect(classes).toEqual(
      expect.arrayContaining(["bg-muted", "border-transparent"])
    );
    expect(classes).not.toContain("border-input");
  });

  it.each(FIELDS)("$name shows its edge on hover", (part) => {
    expect(classesOf(part)).toContain("hover:border-input-hover");
  });

  it("keeps a composer's box edged at rest, as the tray under it is", () => {
    const classes = composerBox.split(" ");
    expect(classes).toContain("border-border");
    expect(classes).not.toContain("border-transparent");
  });
});
