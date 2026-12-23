// @vitest-environment happy-dom
import type { JsonValue } from "@ultrapaint/contracts/base";
import type { ItemDetail } from "@ultrapaint/contracts/catalogue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogueOf } from "./catalogue.ts";
import { SYSTEM_COMPONENT_VIEWS } from "./components.tsx";
import { settled } from "./testing/controls.ts";
import { clearFrames, draw, frame } from "./testing/frame.tsx";

const SAID: Readonly<Record<ItemDetail, JsonValue>> = {
  description: "Within 30 days",
  duration: 480,
  href: "/pricing",
  shortcut: "⌘K",
  start: 230,
  time: "Tue 14:30",
};

/** The ids React and ui-sdk make, others for each drawing. */
const MADE_ID_RE = /_r_\w+_|ui-sdk-native-label-\d+/g;

// fake clock: ui-sdk places a popup a frame after it opens.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  clearFrames();
  await settled();
  vi.useRealTimers();
});

/** What a component draws, open, of a list of one item. */
const drawn = async (
  component: string,
  props: Record<string, JsonValue>
): Promise<string> => {
  const View = SYSTEM_COMPONENT_VIEWS[component];
  if (!View) {
    throw new Error(`no ${component}`);
  }
  const at = frame();
  draw(
    at,
    false,
    <View open {...props}>
      Open
    </View>
  );
  await settled();
  return at.shadow.innerHTML.replaceAll(MADE_ID_RE, "");
};

/** The details that change what is drawn of an item that says them. */
const detailsDrawn = async (saying: (item: JsonValue) => Promise<string>) => {
  const plain = await saying({ label: "First" });
  const shown: string[] = [];
  for (const [detail, said] of Object.entries(SAID)) {
    // biome-ignore lint/performance/noAwaitInLoops: one drawing at a time, each in its own frame
    if ((await saying({ label: "First", [detail]: said })) !== plain) {
      shown.push(detail);
    }
  }
  return shown.sort();
};

const LISTS = catalogueOf([]).flatMap(({ name: component, props }) =>
  props
    .filter(({ type }) => type.kind === "list")
    .map(({ form, name: list }) => ({
      component,
      form,
      list,
      // An Accordion says what its items do in the sections its value has open.
      naming: Object.fromEntries(
        props
          .filter(
            ({ names, type }) => names === "items" && type.kind === "list"
          )
          .map(({ name }) => [name, ["First"]])
      ),
    }))
);

const HEADED = LISTS.filter(({ form }) => form?.parts?.includes("heading"));

describe("what an item says besides its label (ADR 0015)", () => {
  it.each(LISTS)(
    "is drawn by the $component for each detail the catalogue gives its $list, and for no other",
    async ({ component, form, list, naming }) => {
      const said = await detailsDrawn((item) =>
        drawn(component, { ...naming, [list]: [item] })
      );
      expect(said).toEqual(
        form?.detailsIn === "sections" ? [] : [...(form?.details ?? [])].sort()
      );
    }
  );

  it.each(HEADED)(
    "is drawn by the $component for an item of a section of its $list",
    async ({ component, form, list }) => {
      const said = await detailsDrawn((item) =>
        drawn(component, { [list]: ["File:", item] })
      );
      expect(said).toEqual([...(form?.details ?? [])].sort());
    }
  );
});
