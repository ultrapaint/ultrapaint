import { useRef, useState } from "react";
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs";
import type { StyleOption } from "./style-combobox.tsx";

type TabOption = Pick<StyleOption, "internal" | "shade">;

/** What a colour field's list is split into, one tab at a time while nothing is typed. */
type ColorTab = "tokens" | "palettes" | "custom";

const TAB_NAMES: Record<ColorTab, string> = {
  custom: "Custom",
  palettes: "Palettes",
  tokens: "Tokens",
};

/** The tabs a colour field's list has something for; none for any other field. */
const tabsOf = (
  options: readonly TabOption[],
  hasPicker: boolean
): ColorTab[] => {
  const shades = options.some((o) => o.shade);
  if (!(shades || hasPicker)) {
    return [];
  }
  return [
    ...(options.some((o) => !(o.shade || o.internal))
      ? ["tokens" as const]
      : []),
    ...(shades ? ["palettes" as const] : []),
    ...(hasPicker ? ["custom" as const] : []),
  ];
};

/** The tab a value is found on, which the list opens at: the first while there is none. */
const tabOfValue = (
  tabs: readonly ColorTab[],
  selected: TabOption | null,
  outside: boolean
): ColorTab | undefined => {
  const own = ((): ColorTab => {
    if (selected) {
      return selected.shade ? "palettes" : "tokens";
    }
    return outside ? "custom" : "tokens";
  })();
  return tabs.includes(own) ? own : tabs[0];
};

/** What a tab lists: its own options, the ways onto the system beside the picker, then Clear. */
export const itemsOnTab = <Option extends TabOption>(
  tab: ColorTab,
  options: readonly Option[],
  ways: readonly Option[]
): Option[] => {
  const clear = options.filter((o) => o.internal);
  if (tab === "custom") {
    return [...ways, ...clear];
  }
  return [
    ...options.filter(
      (o) => !o.internal && (o.shade !== undefined) === (tab === "palettes")
    ),
    ...clear,
  ];
};

/** The tab a colour field's list is on, and the ones it has: none while something is typed. */
export const useColorTabs = ({
  options,
  outside,
  picker,
  selected,
  typing,
}: {
  options: readonly TabOption[];
  outside: boolean;
  picker: boolean;
  selected: TabOption | null;
  typing: boolean;
}) => {
  const [chosen, chooseTab] = useState<ColorTab | null>(null);
  const tabs = typing ? [] : tabsOf(options, picker);
  const tab =
    chosen && tabs.includes(chosen)
      ? chosen
      : tabOfValue(tabs, selected, outside);
  return { chooseTab, tab, tabs };
};

export const ColorTabs = ({
  onChange,
  onPress,
  tab,
  tabs,
}: {
  onChange: (tab: ColorTab) => void;
  /** After a press on a tab, which takes the focus from the field the list's keys go to. */
  onPress: () => void;
  tab: ColorTab | undefined;
  tabs: readonly ColorTab[];
}) =>
  tab && tabs.length > 1 ? (
    <Tabs onValueChange={(next) => onChange(next as ColorTab)} value={tab}>
      <TabsList
        aria-label="Colours"
        className="w-full justify-start border-b px-1.5"
        variant="line"
      >
        {tabs.map((each) => (
          <TabsTab
            className="flex-none"
            key={each}
            // The tab takes the focus itself once it was pressed.
            onClick={() => queueMicrotask(onPress)}
            value={each}
          >
            {TAB_NAMES[each]}
          </TabsTab>
        ))}
      </TabsList>
    </Tabs>
  ) : null;

/** What Tab stops at inside a list: its tabs' current one, a picker's sliders and fields. */
const tabStopsIn = (popup: HTMLElement) =>
  [
    ...popup.querySelectorAll<HTMLElement>(
      "button, input, [tabindex]:not([role=option])"
    ),
  ].filter((el) => el.tabIndex >= 0 && !el.matches(":disabled"));

/**
 * Tab from a list's field through what the list holds besides its items (its tabs, a picker), and
 * from the last of them back to the field: a list with none is left by Tab as any other is.
 */
export const useTabThroughList = (focusField: () => void) => {
  const popup = useRef<HTMLDivElement>(null);
  const intoList = (e: React.KeyboardEvent) => {
    const [first] =
      e.key === "Tab" && !e.shiftKey && popup.current
        ? tabStopsIn(popup.current)
        : [];
    if (!first) {
      return false;
    }
    e.preventDefault();
    first.focus();
    return true;
  };
  const onListKeyDown = (e: React.KeyboardEvent) => {
    if (!popup.current) {
      return;
    }
    const down =
      e.key === "ArrowDown" &&
      (e.target as HTMLElement).getAttribute("role") === "tab";
    // From the tabs down is the list, whose keys the field takes; Escape closes it from the field.
    if (down || e.key === "Escape") {
      focusField();
      return;
    }
    if (e.key !== "Tab") {
      return;
    }
    const stops = tabStopsIn(popup.current);
    if (e.target === (e.shiftKey ? stops[0] : stops.at(-1))) {
      e.preventDefault();
      focusField();
    }
  };
  return { intoList, onListKeyDown, popup };
};
