// @vitest-environment happy-dom
import "../../testing/fake-browser.ts";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONTROLS } from "../../dev/controls-page.tsx";
import { composerBox } from "../composer-style.ts";
import { NumberField } from "../number-field.tsx";
import { Segmented } from "../segmented.tsx";
import {
  Autocomplete,
  AutocompleteArrow,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteList,
  AutocompleteTrigger,
} from "./autocomplete.tsx";
import { Button } from "./button.tsx";
import {
  DatePicker,
  DatePickerContent,
  DatePickerInput,
  DatePickerPreset,
  DatePickerTrigger,
} from "./date-picker.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "./dialog.tsx";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHandle,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "./drawer.tsx";
import {
  HoverCard,
  HoverCardArrow,
  HoverCardContent,
  HoverCardTrigger,
} from "./hover-card.tsx";
import { Input } from "./input.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "./input-group.tsx";
import { Listbox, ListboxItem } from "./listbox.tsx";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "./menu.tsx";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport,
} from "./navigation-menu.tsx";
import { OverlayHost } from "./overlays.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "./popover.tsx";
import {
  OptionSelect,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select.tsx";
import { Switch } from "./switch.tsx";
import { Tabs, TabsList, TabsTab } from "./tabs.tsx";
import { Textarea } from "./textarea.tsx";
import { toast } from "./toast.tsx";
import { Toggle } from "./toggle.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";
import { Tree, TreeItem, TreeItemLabel } from "./tree.tsx";
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuInput,
  TriggerMenuList,
} from "./trigger-menu.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const WHITESPACE = /\s+/;

const host = document.createElement("div");
document.body.append(host);
const root = createRoot(host);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  act(() => root.render(null));
  vi.useRealTimers();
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
      <TabsTab value="a">Design</TabsTab>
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

const inputGroup = (
  <InputGroup>
    <InputGroupInput />
  </InputGroup>
);

const numberField = (
  <NumberField label="W" onCommit={noop} title="Width" value={120} />
);

const menu = (
  <Menu open>
    <MenuTrigger>Open</MenuTrigger>
    <MenuContent>
      <MenuItem>Rename</MenuItem>
    </MenuContent>
  </Menu>
);

const openSelect = (
  <Select defaultValue="fill" open>
    <SelectTrigger>
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value="fill">Fill</SelectItem>
    </SelectContent>
  </Select>
);

/** Each control and the class that gives it a control's height. */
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
    slot: "segmented-control",
  },
  {
    height: "group-data-horizontal/tabs:h-control",
    name: "a tab list",
    node: tabs,
    slot: "tabs-list",
  },
  { height: "h-control", name: "a text field", node: <Input />, slot: "input" },
  {
    height: "h-control",
    name: "a select",
    node: select,
    slot: "select-trigger",
  },
  {
    height: "h-control",
    name: "an input group",
    node: inputGroup,
    slot: "input-group",
  },
  {
    height: "h-control",
    name: "a number field",
    node: numberField,
    slot: "number-input-group",
  },
];

/** What a list or a menu holds: a row, which keeps its height when a control's changes. */
const ROWS: Part[] = [
  { name: "a menu item", node: menu, slot: "menu-item" },
  { name: "a select's option", node: openSelect, slot: "select-item" },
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
    slot: "segmented-control-item",
    text: "font-control",
  },
  { name: "a tab", node: tabs, slot: "tabs-tab", text: "font-control" },
  {
    name: "a menu item",
    node: menu,
    slot: "menu-item",
    text: "font-control",
  },
  {
    name: "a select's option",
    node: openSelect,
    slot: "select-item",
    text: "font-field",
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
    name: "a number field",
    node: numberField,
    slot: "number-input-group",
    text: "font-field",
  },
];

/** Each small control, at the weight of its own size's text. */
const SMALL: (Part & { text: string; over: string })[] = [
  {
    name: "a small button",
    node: <Button size="sm">Save</Button>,
    over: "font-control",
    slot: "button",
    text: "font-body-small-medium",
  },
  {
    name: "a small toggle",
    node: <Toggle size="sm">Bold</Toggle>,
    over: "font-control",
    slot: "toggle",
    text: "font-body-small-medium",
  },
  {
    name: "a small select",
    node: (
      <Select>
        <SelectTrigger size="sm">
          <SelectValue />
        </SelectTrigger>
      </Select>
    ),
    over: "font-field",
    slot: "select-trigger",
    text: "font-body-small",
  },
];

/** Each field to type in. */
const TYPED: Part[] = [
  { name: "a text field", node: <Input />, slot: "input" },
  { name: "a text area", node: <Textarea />, slot: "textarea" },
  { name: "an input group", node: inputGroup, slot: "input-group" },
  { name: "a number field", node: numberField, slot: "number-input-group" },
];

const SELECT: Part = { name: "a select", node: select, slot: "select-trigger" };

/** Each field: it holds a value. */
const FIELDS: Part[] = [...TYPED, SELECT];

describe("the editor's controls", () => {
  it.each(HEIGHTS)("$name is a control's height", (part) => {
    expect(classesOf(part)).toContain(part.height);
  });

  it.each(TEXTS)("$name takes $text", (part) => {
    expect(classesOf(part)).toContain(part.text);
  });

  it.each(ROWS)("$name is a row's height, not a control's", (part) => {
    const classes = classesOf(part);
    expect(classes).toContain("min-h-row");
    expect(classes).not.toContain("min-h-control");
  });

  it.each(SMALL)("$name takes $text, not $over", (part) => {
    const classes = classesOf(part);
    expect(classes).toContain(part.text);
    expect(classes).not.toContain(part.over);
  });

  it.each(TYPED)("$name is a grey fill with no edge at rest", (part) => {
    const classes = classesOf(part);
    expect(classes).toEqual(
      expect.arrayContaining(["bg-muted", "border-transparent"])
    );
    expect(classes).not.toContain("border-input");
  });

  it("a select, which is chosen from and not typed in, is an outline with no fill", () => {
    const classes = classesOf(SELECT);
    expect(classes).toEqual(
      expect.arrayContaining(["border", "bg-transparent"])
    );
    expect(classes).not.toContain("border-transparent");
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

/** Parts by their `data-slot`, each with one of the classes of our look. */
type Look = Record<string, string>;

/**
 * The parts each wrapper draws at rest, looked for in its section of the Controls page. Every
 * wrapper has an entry here or, when all it draws is over the editor, a test of it opened.
 */
const PARTS: Record<string, Look> = {
  accordion: {
    accordion: "flex-col",
    "accordion-header": "flex",
    "accordion-panel": "overflow-hidden",
    "accordion-trigger": "font-control",
  },
  alert: { alert: "rounded-lg", "alert-title": "font-body-medium" },
  autocomplete: {
    "autocomplete-clear": "size-control-sm",
    "autocomplete-input": "bg-muted",
    "autocomplete-label": "font-heading-xsmall",
    "autocomplete-trigger": "size-control-sm",
  },
  avatar: {
    avatar: "rounded-full",
    "avatar-fallback": "size-full",
    "avatar-image": "object-cover",
  },
  badge: { badge: "h-5" },
  bubble: { "bubble-content": "rounded-lg" },
  button: { button: "font-control" },
  calendar: {
    "calendar-day": "size-row",
    "calendar-grid": "border-separate",
    "calendar-heading": "font-control",
    "calendar-month-select": "bg-muted",
    "calendar-next": "size-control-sm",
    "calendar-previous": "size-control-sm",
    "calendar-weekday": "text-muted-foreground",
    "calendar-year-select": "bg-muted",
  },
  carousel: {
    carousel: "flex-col",
    "carousel-content": "gap-2",
    "carousel-indicator": "size-6",
    "carousel-indicator-group": "items-center",
    "carousel-item": "basis-full",
    "carousel-next": "size-control",
    "carousel-play-toggle": "size-control",
    "carousel-previous": "size-control",
    "carousel-viewport": "rounded-lg",
  },
  checkbox: { checkbox: "size-4" },
  collapsible: { "collapsible-panel": "font-body" },
  "color-picker": {
    "color-picker": "flex-col",
    "color-picker-area": "rounded-md",
    "color-picker-area-canvas": "size-full",
    "color-picker-area-thumb": "border-white",
    "color-picker-channel-input": "bg-muted",
    "color-picker-eye-dropper": "size-control",
    "color-picker-input": "bg-muted",
    "color-picker-slider": "rounded-full",
    "color-picker-slider-thumb": "border-white",
    "color-picker-swatch": "size-control",
    "color-picker-swatch-item": "size-6",
    "color-picker-swatches": "flex-wrap",
  },
  combobox: { "combobox-input": "font-field" },
  command: {
    command: "flex-col",
    "command-empty": "text-muted-foreground",
    "command-group-label": "font-body-small",
    "command-input": "font-body",
    "command-item": "font-field",
    "command-item-icon": "size-3.5",
    "command-item-text": "truncate",
    "command-list": "overflow-y-auto",
    "command-separator": "bg-border",
    "command-shortcut": "ml-auto",
    "command-status": "text-muted-foreground",
  },
  "date-input": {
    "date-input": "bg-muted",
    "date-input-segment": "tabular-nums",
  },
  "date-picker": {
    "date-picker": "bg-muted",
    "date-picker-clear": "size-control-sm",
    "date-picker-hint": "text-muted-foreground",
    "date-picker-input": "bg-transparent",
    "date-picker-trigger": "size-control-sm",
  },
  drawer: { "drawer-shortcut": "text-muted-foreground" },
  empty: { "empty-title": "font-heading-xsmall" },
  field: { "field-label": "font-heading-xsmall" },
  "file-input": {
    "file-input": "flex-col",
    "file-input-dropzone": "border-dashed",
    "file-input-item": "min-h-row",
    "file-input-item-remove": "size-control-sm",
    "file-input-list": "flex-col",
    "file-input-trigger": "h-control",
  },
  "hover-card": { "hover-card-trigger": "underline" },
  "image-cropper": {
    "image-cropper": "flex-col",
    "image-cropper-flip": "size-control",
    "image-cropper-grid": "grid-cols-3",
    "image-cropper-handle": "bg-white",
    "image-cropper-image": "max-w-none",
    "image-cropper-rotate": "size-control",
    "image-cropper-selection": "outline-white",
    "image-cropper-viewport": "bg-muted",
    "image-cropper-zoom": "appearance-none",
  },
  input: { input: "bg-muted" },
  "input-group": { "input-group": "bg-muted" },
  kbd: { kbd: "h-5" },
  label: { label: "font-heading-xsmall" },
  listbox: {
    listbox: "overflow-y-auto",
    "listbox-group": "flex-col",
    "listbox-group-label": "font-body-small",
    "listbox-item": "font-field",
    "listbox-item-icon": "size-3.5",
    "listbox-item-indicator": "absolute",
    "listbox-separator": "bg-border",
  },
  marker: { marker: "font-body-small" },
  menu: { "menu-context-trigger": "select-none" },
  menubar: { menubar: "gap-0.5" },
  message: { message: "font-body" },
  meter: {
    meter: "grid",
    "meter-indicator": "bg-primary",
    "meter-label": "font-heading-xsmall",
    "meter-track": "bg-foreground/15",
    "meter-value": "tabular-nums",
  },
  "navigation-menu": {
    "navigation-menu": "w-fit",
    "navigation-menu-indicator": "bg-primary",
    "navigation-menu-link":
      "[[data-slot=navigation-menu-list]>li>&]:min-h-control",
    "navigation-menu-list": "gap-0.5",
    "navigation-menu-trigger": "font-control",
    "navigation-menu-viewport": "bg-popover",
  },
  "number-input": {
    "number-input": "flex-col",
    "number-input-control": "font-field",
    "number-input-decrement": "size-control-sm",
    "number-input-group": "bg-muted",
    "number-input-increment": "size-control-sm",
    "number-input-scrub-area": "cursor-ew-resize",
  },
  "otp-input": {
    "otp-input": "w-fit",
    "otp-input-group": "gap-1",
    "otp-input-separator": "text-muted-foreground",
    "otp-input-slot": "size-control",
  },
  pagination: {
    "pagination-ellipsis": "size-control",
    "pagination-first": "size-control",
    "pagination-last": "size-control",
    "pagination-link": "font-control",
    "pagination-next": "size-control",
    "pagination-previous": "size-control",
  },
  "password-input": {
    "password-input": "bg-muted",
    "password-input-control": "font-field",
    "password-input-toggle": "size-control-sm",
  },
  progress: {
    progress: "grid",
    "progress-indicator": "bg-primary",
    "progress-label": "font-heading-xsmall",
    "progress-track": "bg-foreground/15",
    "progress-value": "tabular-nums",
  },
  radio: {
    radio: "size-4",
    "radio-group": "flex-col",
    "radio-indicator": "size-1.5",
    "radio-mark": "size-4",
  },
  rating: { rating: "inline-flex", "rating-item": "size-control-sm" },
  resizable: {
    resizable: "size-full",
    "resizable-handle": "bg-border",
    "resizable-panel": "overflow-hidden",
  },
  "scroll-area": { "scroll-area-viewport": "scrollbar-thin" },
  "segmented-control": {
    "segmented-control": "bg-muted",
    "segmented-control-indicator": "bg-card",
    "segmented-control-item": "font-control",
  },
  select: { "select-trigger": "bg-transparent" },
  separator: { separator: "bg-border" },
  "side-panel": {
    resizable: "pointer-events-none",
    "resizable-handle": "before:w-px",
  },
  slider: {
    "slider-thumb": "bg-foreground",
    "slider-track": "bg-foreground/15",
  },
  spinner: { spinner: "animate-spin" },
  stepper: {
    stepper: "flex-col",
    "stepper-description": "font-body-small",
    "stepper-indicator": "size-control-sm",
    "stepper-item": "grid",
    "stepper-list": "flex",
    "stepper-next": "bg-primary",
    "stepper-panel": "font-body",
    "stepper-previous": "h-control",
    "stepper-separator": "bg-foreground/15",
    "stepper-title": "font-control",
    "stepper-trigger": "rounded-full",
  },
  switch: { "switch-thumb": "bg-background" },
  tabs: { "tabs-tab": "font-control" },
  textarea: { textarea: "bg-muted" },
  "time-input": {
    "time-input": "bg-muted",
    "time-input-segment": "tabular-nums",
  },
  timeline: {
    timeline: "flex-col",
    "timeline-connector": "bg-foreground/15",
    "timeline-description": "font-body-small",
    "timeline-item": "grid",
    "timeline-marker": "rounded-full",
    "timeline-time": "text-muted-foreground",
    "timeline-title": "font-control",
  },
  toggle: { toggle: "font-control" },
  "token-input": {
    "token-input-editor": "bg-muted",
    "token-input-token": "font-body-small-medium",
    "token-input-token-remove": "size-4",
  },
  toolbar: {
    toolbar: "items-center",
    "toolbar-button": "font-control",
    "toolbar-group": "gap-0.5",
    "toolbar-input": "bg-muted",
    "toolbar-link": "size-control",
    "toolbar-separator": "bg-border",
  },
  tree: {
    tree: "flex-col",
    "tree-checkbox": "rounded-sm",
    "tree-group": "flex-col",
    "tree-indicator": "size-4",
    "tree-item": "outline-none",
    "tree-label": "font-field",
  },
  "trigger-menu": {
    "trigger-menu-input": "bg-muted",
    "trigger-menu-status": "sr-only",
  },
  "virtual-rows": { "virtual-rows": "relative" },
  waterfall: {
    waterfall: "grid",
    "waterfall-axis": "h-row",
    "waterfall-bar": "rounded-sm",
    "waterfall-cell": "tabular-nums",
    "waterfall-column-header": "font-body-small",
    "waterfall-header-row": "grid-cols-subgrid",
    "waterfall-indicator": "size-4",
    "waterfall-mark": "border-dashed",
    "waterfall-row": "grid-cols-subgrid",
    "waterfall-row-header": "truncate",
    "waterfall-tick": "absolute",
  },
};

/** Wrappers that draw nothing in their section until it is opened. */
const OVERLAYS = [
  "alert-dialog",
  "dialog",
  "inline-edit",
  "overlays",
  "popover",
  "toast",
  "tooltip",
];

/** The parts of `look` that are not drawn, or are drawn without their class. */
const amiss = (look: Look) =>
  Object.entries(look)
    .filter(([slot, name]) => {
      const part = document.querySelector(`[data-slot=${slot}]`);
      return !part?.getAttribute("class")?.split(WHITESPACE).includes(name);
    })
    .map(([slot]) => slot);

const sectionOf = (file: string) => {
  const Section = CONTROLS.find((control) => control.file === file)?.Section;
  if (!Section) {
    throw new Error(`no section for ${file}`);
  }
  return <Section />;
};

describe("a wrapper's parts", () => {
  it("are each looked for, whichever the wrapper", () => {
    expect([...Object.keys(PARTS), ...OVERLAYS].sort()).toEqual(
      CONTROLS.map(({ file }) => file).sort()
    );
  });

  it.each(Object.entries(PARTS))(
    "%s draws its parts in our look",
    (file, look) => {
      act(() => root.render(sectionOf(file)));
      expect(amiss(look)).toEqual([]);
    }
  );

  it.each([
    [
      "listbox",
      <Listbox aria-label="Weight" defaultValue="bold" key="listbox">
        <ListboxItem value="bold">
          {({ selected }) => (selected ? "Bold, chosen" : "Bold")}
        </ListboxItem>
      </Listbox>,
      "Bold, chosen",
    ],
    [
      "tree",
      <Tree aria-label="Layers" defaultExpanded={["header"]} key="tree">
        <TreeItem branch value="header">
          <TreeItemLabel>
            {({ expanded }) => (expanded ? "Header, open" : "Header")}
          </TreeItemLabel>
        </TreeItem>
      </Tree>,
      "Header, open",
    ],
  ])("%s draws a row from a function of its state", (_, node, text) => {
    act(() => root.render(node));
    expect(host.textContent).toContain(text);
    expect(host.querySelector("svg")).not.toBeNull();
  });
});

/** Draws `node` and answers the button that opens it, focused as a press leaves it. */
const drawn = async (node: ReactNode) => {
  act(() => root.render(node));
  const opener = host.querySelector("button") as HTMLButtonElement;
  opener.focus();
  act(() => opener.click());
  await settled();
  return opener;
};

/** The open parts of a kind: `menu-content`, `dialog-content`. */
const openPart = (slot: string) =>
  document.querySelector<HTMLElement>(`[data-slot=${slot}][data-open]`);

/** What is open, outermost first. */
const opened = () =>
  ["dialog-content", "popover-content", "menu-content"].filter(
    (slot) => openPart(slot) !== null
  );

const buttonNamed = (name: string) =>
  [...document.querySelectorAll("button")].find(
    (button) => button.textContent === name
  );

/** The item the keyboard is on. */
const highlighted = () =>
  document.querySelector("[data-highlighted]")?.textContent;

const fruits = ["Apple", "Banana", "Cherry"];

const fruitMenu = (
  <Menu>
    <MenuTrigger>Fruit</MenuTrigger>
    <MenuContent>
      {fruits.map((fruit) => (
        <MenuItem key={fruit}>{fruit}</MenuItem>
      ))}
    </MenuContent>
  </Menu>
);

const fruitSelect = (
  <Select defaultValue="Apple">
    <SelectTrigger>
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      {fruits.map((fruit) => (
        <SelectItem key={fruit} value={fruit}>
          {fruit}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

const popover = (
  <Popover>
    <PopoverTrigger>More</PopoverTrigger>
    <PopoverContent aria-label="More">{fruitMenu}</PopoverContent>
  </Popover>
);

const dialog = (
  <Dialog>
    <DialogTrigger>Settings</DialogTrigger>
    <DialogContent>
      <DialogTitle>Settings</DialogTitle>
      <DialogDescription>What this project uses.</DialogDescription>
      {popover}
    </DialogContent>
  </Dialog>
);

const drawer = (
  <Drawer>
    <DrawerTrigger>Settings</DrawerTrigger>
    <DrawerContent>
      <DrawerHandle />
      <DrawerHeader>
        <DrawerTitle>Settings</DrawerTitle>
        <DrawerDescription>What this project uses.</DrawerDescription>
      </DrawerHeader>
      <DrawerFooter>
        <DrawerClose>Done</DrawerClose>
      </DrawerFooter>
    </DrawerContent>
  </Drawer>
);

const datePicker = (
  <DatePicker>
    <DatePickerInput aria-label="Due" />
    <DatePickerTrigger />
    <DatePickerContent>
      <DatePickerPreset value="2026-10-14">Today</DatePickerPreset>
    </DatePickerContent>
  </DatePicker>
);

const fruitField = (
  <Autocomplete items={fruits}>
    <AutocompleteInput aria-label="Fruit" />
    <AutocompleteContent />
  </Autocomplete>
);

const fruitMention = (
  <TriggerMenu triggers={[{ char: "@", items: fruits, type: "fruit" }]}>
    <TriggerMenuInput aria-label="Message" />
    <TriggerMenuContent>
      <TriggerMenuList />
    </TriggerMenuContent>
  </TriggerMenu>
);

/** Types `text` in the field drawn, as a person does: focused, the caret after it. */
const typed = async (text: string) => {
  const field = host.querySelector("input, textarea") as HTMLInputElement;
  field.focus();
  act(() => {
    // Past React, which else takes the value for one it set itself.
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(field),
      "value"
    )?.set?.call(field, text);
    field.setSelectionRange(text.length, text.length);
    const input = new InputEvent("input", {
      bubbles: true,
      inputType: "insertText",
    });
    // ui-sdk suggests only for what a person types.
    Object.defineProperty(input, "isTrusted", { value: true });
    field.dispatchEvent(input);
  });
  await settled();
  return field;
};

describe("what opens over the editor", () => {
  it.each([
    ["a menu", fruitMenu, "menu-content"],
    ["a select", fruitSelect, "select-content"],
    ["a popover", popover, "popover-content"],
    ["a dialog", dialog, "dialog-content"],
    ["a drawer", drawer, "drawer-content"],
    ["a date picker's calendar", datePicker, "date-picker-content"],
  ])(
    "%s opens from its button, and Escape closes it and gives the button its focus back",
    async (_, node, slot) => {
      const opener = await drawn(node);
      expect(openPart(slot)?.className.split(WHITESPACE)).toContain(
        "bg-popover"
      );
      expect(document.activeElement).not.toBe(opener);

      await pressKey("Escape");

      expect(openPart(slot)).toBeNull();
      expect(document.activeElement).toBe(opener);
    }
  );

  it.each<[string, ReactNode, Look]>([
    [
      "a drawer",
      drawer,
      {
        "drawer-backdrop": "bg-black/30",
        "drawer-description": "text-muted-foreground",
        "drawer-footer": "justify-end",
        "drawer-handle": "cursor-grab",
        "drawer-header": "flex-col",
        "drawer-title": "font-heading-small",
      },
    ],
    [
      "a date picker's calendar",
      datePicker,
      { "date-picker-preset": "h-control-sm" },
    ],
    [
      "a hover card",
      <HoverCard defaultOpen key="hover-card">
        <HoverCardTrigger href="#checkout">Checkout</HoverCardTrigger>
        <HoverCardContent>
          <HoverCardArrow />
          <button type="button">Open</button>
        </HoverCardContent>
      </HoverCard>,
      { "hover-card-arrow": "rotate-45", "hover-card-content": "bg-popover" },
    ],
    [
      "an autocomplete",
      <Autocomplete items={fruits} key="autocomplete">
        <AutocompleteInput aria-label="Fruit" />
        <AutocompleteTrigger />
        <AutocompleteContent>
          <AutocompleteArrow />
          <AutocompleteList />
        </AutocompleteContent>
      </Autocomplete>,
      { "autocomplete-arrow": "rotate-45", "autocomplete-item": "font-field" },
    ],
  ])("%s draws what is in it in our look", async (_, node, look) => {
    act(() => root.render(node));
    act(() => host.querySelector("button")?.click());
    await settled();
    expect(amiss(look)).toEqual([]);
  });

  it("a hover card opens over a link the pointer rests on, and closes once it leaves", async () => {
    act(() =>
      root.render(
        <HoverCard>
          <HoverCardTrigger href="#checkout">Checkout</HoverCardTrigger>
          <HoverCardContent>Three pages.</HoverCardContent>
        </HoverCard>
      )
    );
    const link = host.querySelector("a");
    const point = async (type: string) => {
      // Far from the card, which stays open while the pointer is on its way to it.
      act(() => {
        link?.dispatchEvent(new PointerEvent(type, { clientX: 900 }));
      });
      await act(() => vi.advanceTimersByTimeAsync(1000));
    };

    await point("pointerenter");
    expect(openPart("hover-card-content")?.textContent).toBe("Three pages.");

    await point("pointerleave");
    expect(openPart("hover-card-content")).toBeNull();
  });

  it("a navigation menu's name opens its panel, and Escape closes it", async () => {
    await drawn(
      <NavigationMenu aria-label="Editor">
        <NavigationMenuList>
          <NavigationMenuItem value="help">
            <NavigationMenuTrigger>Help</NavigationMenuTrigger>
            <NavigationMenuContent>
              <NavigationMenuLink href="#guides">Guides</NavigationMenuLink>
            </NavigationMenuContent>
          </NavigationMenuItem>
        </NavigationMenuList>
        <NavigationMenuViewport />
      </NavigationMenu>
    );
    const viewport = openPart("navigation-menu-viewport");
    expect(viewport?.className.split(WHITESPACE)).toContain("bg-popover");
    expect(viewport?.textContent).toBe("Guides");

    await pressKey("Escape");
    expect(openPart("navigation-menu-viewport")).toBeNull();
  });

  it.each([
    ["an autocomplete", fruitField, "autocomplete", "an"],
    ["a trigger menu", fruitMention, "trigger-menu", "@an"],
  ])(
    "%s suggests as text is typed, its rows from data in our look, and Escape closes it",
    async (_, node, name, text) => {
      act(() => root.render(node));
      const field = await typed(text);

      const row = openPart(`${name}-content`)?.querySelector("[role=option]");
      expect(row?.textContent).toBe("Banana");
      expect(row?.className.split(WHITESPACE)).toContain("font-field");
      expect(document.activeElement).toBe(field);

      await pressKey("Escape");

      expect(openPart(`${name}-content`)).toBeNull();
      expect(field.value).toBe(text);
    }
  );

  it("closes one at a time on Escape, the innermost first", async () => {
    await drawn(dialog);
    for (const name of ["More", "Fruit"]) {
      const button = buttonNamed(name);
      button?.focus();
      act(() => button?.click());
      // biome-ignore lint/performance/noAwaitInLoops: each opens from the one before
      await settled();
    }
    expect(opened()).toEqual([
      "dialog-content",
      "popover-content",
      "menu-content",
    ]);

    await pressKey("Escape");
    expect(opened()).toEqual(["dialog-content", "popover-content"]);
    await pressKey("Escape");
    expect(opened()).toEqual(["dialog-content"]);
    await pressKey("Escape");
    expect(opened()).toEqual([]);
  });

  it.each([
    ["a menu", fruitMenu],
    ["a select", fruitSelect],
  ])("%s goes to the item typed", async (_, node) => {
    await drawn(node);
    await pressKey("c");
    expect(highlighted()).toContain("Cherry");
  });

  it("draws a menu item's mark on its left, in the room the text leaves it", async () => {
    await drawn(
      <Menu>
        <MenuTrigger>View</MenuTrigger>
        <MenuContent>
          <MenuCheckboxItem checked>Grid</MenuCheckboxItem>
          <MenuRadioGroup value="fit">
            <MenuRadioItem value="fit">Fit</MenuRadioItem>
          </MenuRadioGroup>
        </MenuContent>
      </Menu>
    );
    for (const role of ["menuitemcheckbox", "menuitemradio"]) {
      const item = document.querySelector(`[role=${role}]`);
      expect(item?.className.split(WHITESPACE)).toContain("pl-8");
      expect(item?.querySelector(".absolute.left-2 svg")).not.toBeNull();
    }
  });
});

it("a press in a popover opened from a field's icon stays in it, and one on the icon goes to the field", async () => {
  await drawn(
    <InputGroup>
      <InputGroupAddon>
        <Popover>
          <PopoverTrigger>Swatch</PopoverTrigger>
          <PopoverContent aria-label="Colour">
            <p>Colour</p>
          </PopoverContent>
        </Popover>
      </InputGroupAddon>
      <InputGroupInput />
    </InputGroup>
  );
  const field = host.querySelector("input");
  act(() => openPart("popover-content")?.querySelector("p")?.click());
  await settled();
  expect(openPart("popover-content")).not.toBeNull();
  expect(document.activeElement).not.toBe(field);

  act(() =>
    host.querySelector<HTMLElement>("[data-slot=input-group-addon]")?.click()
  );
  expect(document.activeElement).toBe(field);
});

it("a group fades whole with its field, whose own fade it takes back", () => {
  const classes = classesOf({
    name: "input group",
    node: (
      <InputGroup>
        <InputGroupInput disabled />
      </InputGroup>
    ),
    slot: "input-group",
  });
  expect(classes).toContain(
    "has-[[data-name=input-group-control]:disabled]:opacity-50"
  );
  expect(classes).toContain(
    "has-[[data-name=input-group-control]:disabled]:**:disabled:opacity-100"
  );
  // What says why it is off, and what still works in it, takes the pointer.
  expect(classes.filter((c) => c.endsWith("pointer-events-none"))).toEqual([]);
});

describe("a control filled with the accent", () => {
  it.each<Part>([
    { name: "a primary button", node: <Button>Save</Button>, slot: "button" },
    { name: "a switch", node: <Switch aria-label="Grid" />, slot: "switch" },
  ])("$name has its focus ring 2px off the fill", (part) => {
    const classes = classesOf(part);
    expect(classes).toContain("focus-visible:outline-offset-2");
    expect(classes).toContain("focus-visible:outline-ring");
    expect(classes).not.toContain("focus-visible:ring-1");
  });
});

it("a primary button paints its whole box, under its clear edge too", () => {
  expect(
    classesOf({ name: "button", node: <Button>Save</Button>, slot: "button" })
  ).not.toContain("bg-clip-padding");
});

it("a switch turns on Enter, as a press turns it", async () => {
  const control = await drawn(<Switch aria-label="Grid" />);
  expect(control.getAttribute("aria-checked")).toBe("true");
  await pressKey("Enter");
  expect(control.getAttribute("aria-checked")).toBe("false");
});

it("a list of options shows the tooltip it is the trigger of", async () => {
  act(() =>
    root.render(
      <Tooltip>
        <TooltipTrigger
          render={
            <OptionSelect
              aria-label="Align"
              onChange={noop}
              options={[{ label: "Start", value: "start" }]}
              value="start"
            />
          }
        />
        <TooltipContent>Align</TooltipContent>
      </Tooltip>
    )
  );
  const trigger = host.querySelector("button");
  // React hears a pointer enter through `pointerover`.
  act(() => {
    trigger?.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
  });
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(openPart("tooltip-content")?.textContent).toBe("Align");
});

describe("a button whose press returns a promise", () => {
  it.each([
    ["is pending while it runs, where it says what it does", "Saving", 1],
    ["takes the next press, where it says nothing", undefined, 2],
  ])("%s", async (_, pendingAnnouncement, taken) => {
    let presses = 0;
    const save = () => {
      presses += 1;
      return new Promise<void>(noop);
    };
    const button = await drawn(
      <Button onClick={save} pendingAnnouncement={pendingAnnouncement}>
        Save
      </Button>
    );
    expect(button.getAttribute("aria-busy")).toBe(taken === 1 ? "true" : null);
    act(() => button.click());
    expect(presses).toBe(taken);
  });
});

describe("a toast", () => {
  const shown = () => document.querySelector("[data-slot=toast]");

  afterEach(async () => {
    act(() => toast.dismiss());
    await settled();
  });

  it("shows what it was told and its action, which a click does", async () => {
    act(() => root.render(<OverlayHost />));
    const done: string[] = [];
    act(() => {
      toast.success("Page deleted", {
        action: { label: "Undo", onAction: () => done.push("undo") },
        description: "Home",
      });
    });
    await settled();

    expect(shown()?.textContent).toContain("Page deleted");
    expect(shown()?.textContent).toContain("Home");
    act(() => buttonNamed("Undo")?.click());
    expect(done).toEqual(["undo"]);
  });

  it("goes after 4 seconds, also while another window is in use", async () => {
    act(() => root.render(<OverlayHost />));
    act(() => {
      toast("Copied");
    });
    await settled();
    act(() => {
      window.dispatchEvent(new Event("blur"));
    });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(shown()?.textContent).toContain("Copied");
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(shown()).toBeNull();
  });

  it("says a promise is running, then how it ended, in the same toast", async () => {
    act(() => root.render(<OverlayHost />));
    let finish: (count: number) => void = noop;
    const running = new Promise<number>((resolve) => {
      finish = resolve;
    });
    act(() => {
      toast.promise(running, {
        error: "Not copied",
        loading: "Copying…",
        success: (count: number) => `${count} pages copied`,
      });
    });
    await settled();
    expect(shown()?.textContent).toContain("Copying…");

    finish(3);
    await settled();

    expect(document.querySelectorAll("[data-slot=toast]")).toHaveLength(1);
    expect(shown()?.textContent).toContain("3 pages copied");
  });
});
