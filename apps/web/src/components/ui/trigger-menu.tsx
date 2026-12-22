import {
  type TriggerMenuPrimitive,
  triggerMenu,
} from "@ui-sdk/core/trigger-menu";
import { PartAttributesProvider } from "@ui-sdk/react/primitive";
import {
  TriggerMenuContent as ContentPrimitive,
  createTriggerMenuController as createController,
  TriggerMenuEmpty as EmptyPrimitive,
  TriggerMenuGroupLabel as GroupLabelPrimitive,
  TriggerMenuGroup as GroupPrimitive,
  TriggerMenuHint as HintPrimitive,
  TriggerMenuInput as InputPrimitive,
  TriggerMenuItemIcon as ItemIconPrimitive,
  TriggerMenuItem as ItemPrimitive,
  TriggerMenuItems as ItemsPrimitive,
  TriggerMenuList as ListPrimitive,
  TriggerMenu as RootPrimitive,
  TriggerMenuSeparator as SeparatorPrimitive,
  TriggerMenuStatus as StatusPrimitive,
} from "@ui-sdk/react/trigger-menu";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import {
  groupLabelClass,
  listNoteClass,
  listPopupClass,
  listSeparatorClass,
  popupListClass,
  rowClass,
  rowIconClass,
  rowIconGapClass,
} from "./looks.ts";
import { overlayContainer, WINDOW_EDGE } from "./overlay-container.ts";
import { partsLook } from "./styled.ts";
import { textareaClass } from "./textarea.tsx";

const look = partsLook<TriggerMenuPrimitive>({
  // It opens at the caret, which has no width to take.
  content: cn(listPopupClass, "w-max min-w-44 max-w-72"),
  empty: listNoteClass,
  "group-label": groupLabelClass,
  hint: "whitespace-pre font-field text-muted-foreground",
  input: cn(textareaClass, "field-sizing-content"),
  item: cn(rowClass, rowIconGapClass),
  "item-icon": rowIconClass,
  list: popupListClass,
  separator: listSeparatorClass,
  status: "sr-only",
});

/** A menu a character typed in a text opens, as `@` for a person: it opens at the caret. */
const TriggerMenu: typeof RootPrimitive = (props) => (
  <PartAttributesProvider attributes={look} primitive={triggerMenu}>
    <RootPrimitive container={overlayContainer()} {...props} />
  </PartAttributesProvider>
);

const TriggerMenuContent = (props: ComponentProps<typeof ContentPrimitive>) => (
  <ContentPrimitive collisionPadding={WINDOW_EDGE} sideOffset={4} {...props} />
);

const TriggerMenuEmpty = EmptyPrimitive;
const TriggerMenuGroup = GroupPrimitive;
const TriggerMenuGroupLabel = GroupLabelPrimitive;
/** What is still to type, drawn after the caret. */
const TriggerMenuHint = HintPrimitive;
/** The text itself. Inside a `TokenInput`, whose editor is the text, it is left out. */
const TriggerMenuInput = InputPrimitive;
const TriggerMenuItem = ItemPrimitive;
const TriggerMenuItemIcon = ItemIconPrimitive;
const TriggerMenuItems = ItemsPrimitive;
const TriggerMenuList = ListPrimitive;
const TriggerMenuSeparator = SeparatorPrimitive;
/** Says how many there are to a screen reader; it is not drawn. */
const TriggerMenuStatus = StatusPrimitive;

/** Drives the menu from outside it. */
const createTriggerMenuController = createController;

export {
  createTriggerMenuController,
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuEmpty,
  TriggerMenuGroup,
  TriggerMenuGroupLabel,
  TriggerMenuHint,
  TriggerMenuInput,
  TriggerMenuItem,
  TriggerMenuItemIcon,
  TriggerMenuItems,
  TriggerMenuList,
  TriggerMenuSeparator,
  TriggerMenuStatus,
};
