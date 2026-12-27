import type { JsonValue } from "@ultrapaint/contracts/base";
import { metaOf } from "@ultrapaint/contracts/catalogue";
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type {
  AppComponentFile,
  ComponentFile,
  SystemComponentFile,
} from "@ultrapaint/contracts/components";
import type { DesignNode, InstanceNode } from "@ultrapaint/contracts/document";
import { toCode } from "@ultrapaint/design-document/code";
import { describe, expect, it } from "vitest";
import { catalogueOf, drawsWords, systemComponentOf } from "./catalogue.ts";
import { lookOf } from "./defaults.ts";

/** Badge's built-in members (UP-252): the neutral three, the destructive, the three statuses. */
const BADGE_MEMBERS = [
  "default",
  "secondary",
  "outline",
  "destructive",
  "warning",
  "success",
  "info",
];

const PLAN: AppComponentFile = {
  category: "Marketing",
  name: "Plan",
  origin: "app",
  properties: [
    { default: "Pro", kind: "text", name: "title", targets: [{ node: "t" }] },
    {
      default: "outline",
      kind: "choice",
      members: ["outline", "primary"],
      name: "tone",
    },
    { default: true, kind: "boolean", name: "badge", targets: [{ node: "t" }] },
  ],
  slots: [{ default: true, name: "body", node: "s" }],
  tree: {
    children: [
      { id: "t", role: "heading", text: "Title", type: "text" },
      { children: [], id: "s", type: "column" },
    ],
    id: "root",
    type: "column",
  },
  version: 1,
};

describe("the catalogue", () => {
  it("is the editor's system components when the project has none of its own", () => {
    const catalogue = catalogueOf([]);
    expect(catalogue.map((c) => c.name)).toEqual(
      expect.arrayContaining(["Button", "Dialog", "Select", "Menu"])
    );
    expect(catalogue.every((c) => c.importFrom === SYSTEM_FROM)).toBe(true);
    expect(
      metaOf(catalogue, { component: "Dialog", from: SYSTEM_FROM })
        ?.slots.filter((s) => s.holds !== undefined)
        .map((s) => s.name)
    ).toEqual(["trigger", "dialog-header", "dialog-content", "dialog-footer"]);
  });

  it("leaves a name to the app component that has it: no system component is beside it", () => {
    const label: AppComponentFile = { ...PLAN, name: "Label" };
    expect(
      catalogueOf([label])
        .filter((c) => c.name === "Label")
        .map((c) => c.importFrom)
    ).toEqual(["#app"]);
  });

  it.each([
    { name: "Label", slot: "root" },
    { name: "Field", slot: "field-content" },
    { name: "Toggle", slot: "root" },
  ])(
    "lets a design put what it wants in the $name, in its $slot",
    ({ name, slot }) => {
      expect(
        metaOf(catalogueOf([]), {
          component: name,
          from: SYSTEM_FROM,
        })?.slots.find((s) => s.holds === "default")?.name
      ).toBe(slot);
    }
  );

  it.each<{ file: string; name: string; props: Record<string, JsonValue> }>([
    { file: "calendar", name: "Calendar", props: { value: ["2027-01-14"] } },
    { file: "date-input", name: "DateInput", props: { value: "2027-01-14" } },
    { file: "date-picker", name: "DatePicker", props: { value: "2027-01-14" } },
    { file: "time-input", name: "TimeInput", props: { seconds: true } },
    { file: "number-input", name: "NumberInput", props: { value: 2 } },
    { file: "password-input", name: "PasswordInput", props: { visible: true } },
    {
      file: "token-input",
      name: "TokenInput",
      props: { value: "[@Ada](person:ada)" },
    },
    { file: "otp-input", name: "OTPInput", props: { length: 4 } },
    { file: "combobox", name: "Combobox", props: { value: "Italy" } },
    { file: "autocomplete", name: "Autocomplete", props: { value: "Italy" } },
    { file: "listbox", name: "Listbox", props: { multiple: true } },
    { file: "file-input", name: "FileInput", props: { value: ["plan.pdf"] } },
    { file: "color-picker", name: "ColorPicker", props: { alpha: true } },
    { file: "slider", name: "Slider", props: { showValue: true } },
    { file: "rating", name: "Rating", props: { halves: true } },
    {
      file: "segmented-control",
      name: "SegmentedControl",
      props: { value: "Week" },
    },
    { file: "toggle-group", name: "ToggleGroup", props: { multiple: true } },
    {
      file: "alert-dialog",
      name: "AlertDialog",
      props: { variant: "destructive" },
    },
    { file: "drawer", name: "Drawer", props: { side: "right" } },
    { file: "hover-card", name: "HoverCard", props: { side: "top" } },
    { file: "command", name: "Command", props: { dialog: true } },
    { file: "menubar", name: "Menubar", props: { value: "File" } },
    {
      file: "navigation-menu",
      name: "NavigationMenu",
      props: { current: "Docs" },
    },
    { file: "trigger-menu", name: "TriggerMenu", props: { char: "/" } },
    { file: "pagination", name: "Pagination", props: { page: 3 } },
    { file: "stepper", name: "Stepper", props: { linear: true } },
    { file: "toolbar", name: "Toolbar", props: { orientation: "vertical" } },
    { file: "accordion", name: "Accordion", props: { multiple: true } },
    { file: "collapsible", name: "Collapsible", props: { open: true } },
    { file: "progress", name: "Progress", props: { indeterminate: true } },
    { file: "meter", name: "Meter", props: { variant: "success" } },
    { file: "carousel", name: "Carousel", props: { slidesPerPage: 2 } },
    { file: "image-cropper", name: "ImageCropper", props: { aspectRatio: 1 } },
    { file: "scroll-area", name: "ScrollArea", props: { type: "always" } },
    { file: "resizable", name: "Resizable", props: { split: 30 } },
    { file: "timeline", name: "Timeline", props: { value: "Sent" } },
    { file: "tree", name: "Tree", props: { value: "src/index.ts" } },
    {
      file: "waterfall",
      name: "Waterfall",
      props: { marks: [{ label: "Paid", start: 710 }] },
    },
  ])(
    "has the $name, which the Code tab writes as the application's own",
    ({ file, name, props }) => {
      const catalogue = catalogueOf([]);
      const node: InstanceNode = {
        component: name,
        from: SYSTEM_FROM,
        id: "c",
        props,
        type: "instance",
      };
      expect(
        Object.keys(props).filter(
          (prop) => !metaOf(catalogue, node)?.props.some((p) => p.name === prop)
        )
      ).toEqual([]);
      expect(toCode(node, { classes: () => [] }, { catalogue })).toContain(
        `import { ${name} } from "@/components/ui/${file}";`
      );
    }
  );

  it("gives the Input an icon slot at its start, which the Code tab writes as its InputIcon part", () => {
    const catalogue = catalogueOf([]);
    expect(
      metaOf(catalogue, { component: "Input", from: SYSTEM_FROM })?.slots.find(
        (s) => s.holds !== undefined
      )
    ).toEqual({
      holds: "nodes",
      label: "Icon",
      layout: "row",
      name: "input-icon",
    });
    const email: DesignNode = {
      children: [
        {
          alt: "",
          id: "mail",
          slot: "input-icon",
          src: "assets/icons/mail.svg",
          type: "image",
        },
      ],
      component: "Input",
      from: SYSTEM_FROM,
      id: "email",
      props: { placeholder: "you@example.com" },
      type: "instance",
    };
    expect(toCode(email, { classes: () => [] }, { catalogue })).toBe(
      `import { Input, InputIcon } from "@/components/ui/input";

<Input placeholder="you@example.com">
  <InputIcon>
    <img alt="" src="assets/icons/mail.svg" />
  </InputIcon>
</Input>`
    );
  });

  it("lists the app components after the system ones: properties as props, choices as axes, slots as parts", () => {
    const look: ComponentFile = {
      base: {},
      name: "Button",
      origin: "system",
      states: {},
      variants: {},
      version: 1,
    };
    const catalogue = catalogueOf([look, PLAN]);
    expect(catalogue.filter((c) => c.name === "Button")).toHaveLength(1);
    const plan = catalogue.at(-1);
    expect(plan?.name).toBe("Plan");
    expect(plan?.importFrom).toBe("#app");
    expect(plan?.category).toBe("Marketing");
    expect(plan?.props.map((p) => [p.name, p.type.kind])).toEqual([
      ["title", "string"],
      ["tone", "enum"],
      ["badge", "boolean"],
    ]);
    expect(plan?.variants).toEqual({ tone: ["outline", "primary"] });
    expect(plan?.slots).toEqual([
      { holds: "default", label: "body", layout: "column", name: "body" },
    ]);
  });

  it("finds an instance's entry by its origin and its name", () => {
    const catalogue = catalogueOf([PLAN]);
    expect(
      metaOf(catalogue, { component: "Plan", from: "#app" })?.importFrom
    ).toBe("#app");
    expect(
      metaOf(catalogue, { component: "Plan", from: SYSTEM_FROM })
    ).toBeUndefined();
  });

  it("lays an app component's slot out as its container turns in a member or at a breakpoint", () => {
    const turning: AppComponentFile = {
      ...PLAN,
      tree: {
        children: [
          {
            at: { md: { type: "row" }, "tone=primary": { gap: 8 } },
            children: [],
            id: "s",
            type: "column",
          },
        ],
        id: "root",
        type: "column",
      },
    };
    const entry = catalogueOf([turning]).find((e) => e.name === "Plan");
    expect(entry?.slots).toEqual([
      {
        holds: "default",
        label: "body",
        layout: "column",
        layoutIn: { md: "row" },
        name: "body",
      },
    ]);
  });

  it("says how an app component's slot places what it holds across, and where that turns", () => {
    const placing: AppComponentFile = {
      ...PLAN,
      tree: {
        children: [
          {
            at: { md: { crossAlign: "end" }, "tone=primary": { gap: 8 } },
            children: [],
            crossAlign: "center",
            id: "s",
            type: "column",
          },
        ],
        id: "root",
        type: "column",
      },
    };
    const entry = catalogueOf([placing]).find((e) => e.name === "Plan");
    expect(entry?.slots).toEqual([
      {
        across: "center",
        acrossIn: { md: "end" },
        holds: "default",
        label: "body",
        layout: "column",
        name: "body",
      },
    ]);
  });

  it("says how a look places what a system component's slot holds across, in a variant too", () => {
    const look: SystemComponentFile = {
      base: { "card-content": { crossAlign: "center" } },
      name: "Card",
      origin: "system",
      states: {},
      variants: { size: { sm: { "card-content": { crossAlign: "end" } } } },
      version: 1,
    };
    const slots = metaOf(catalogueOf([look]), {
      component: "Card",
      from: SYSTEM_FROM,
    })?.slots;
    expect(slots?.find((s) => s.name === "card-content")).toMatchObject({
      across: "center",
      acrossIn: { "size=sm": "end" },
    });
  });

  describe("a system component's members as the project's look makes them (ADR 0015)", () => {
    const badge = (
      members: SystemComponentFile["members"]
    ): SystemComponentFile => ({
      base: {},
      ...(members && { members }),
      name: "Badge",
      origin: "system",
      states: {},
      variants: {},
      version: 1,
    });
    const entryOf = (look: SystemComponentFile) =>
      metaOf(catalogueOf([look]), { component: "Badge", from: SYSTEM_FROM });

    it("offers a member the look adds to an axis after the catalogue's, in the axis and its prop", () => {
      const entry = entryOf(badge({ variant: { add: ["neutral-strong"] } }));
      expect(entry?.variants).toEqual({
        variant: [...BADGE_MEMBERS, "neutral-strong"],
      });
      expect(entry?.props.find((p) => p.name === "variant")).toEqual({
        defaultValue: "default",
        name: "variant",
        type: {
          kind: "enum",
          members: [...BADGE_MEMBERS, "neutral-strong"],
        },
      });
    });

    it("gives an axis of the project's own a prop of its own, starting in its first member", () => {
      const entry = entryOf(badge({ shape: { add: ["default", "pill"] } }));
      expect(entry?.variants).toEqual({
        shape: ["default", "pill"],
        variant: BADGE_MEMBERS,
      });
      expect(entry?.props.at(-1)).toEqual({
        defaultValue: "default",
        name: "shape",
        type: { kind: "enum", members: ["default", "pill"] },
      });
    });

    it("no longer offers a member the look takes out, and starts a new instance in one it offers", () => {
      const entry = entryOf(
        badge({ variant: { add: ["neutral"], remove: ["default", "outline"] } })
      );
      expect(entry?.variants.variant).toEqual([
        "secondary",
        "destructive",
        "warning",
        "success",
        "info",
        "neutral",
      ]);
      expect(entry?.example).toEqual({ variant: "secondary" });
      expect(
        lookOf(badge({ variant: { add: ["neutral"], remove: ["default"] } }))
          ?.defaults
      ).toEqual({ variant: "secondary" });
    });

    it("is written as code with the product's members as the component's own props", () => {
      const catalogue = catalogueOf([
        badge({
          shape: { add: ["default", "pill"] },
          variant: { add: ["neutral-strong"] },
        }),
      ]);
      const placed: DesignNode = {
        component: "Badge",
        from: SYSTEM_FROM,
        id: "b",
        props: { shape: "pill", variant: "neutral-strong" },
        text: "Beta",
        type: "instance",
      };
      expect(toCode(placed, { classes: () => [] }, { catalogue })).toBe(
        `import { Badge } from "@/components/ui/badge";

<Badge shape="pill" variant="neutral-strong">Beta</Badge>`
      );
    });

    it("is the catalogue's own for a look that adds and takes out nothing", () => {
      expect(entryOf(badge(undefined))).toEqual(entryOf(badge({})));
      expect(entryOf(badge({}))).toEqual(
        metaOf(catalogueOf([]), { component: "Badge", from: SYSTEM_FROM })
      );
    });
  });
});

describe("Badge's built-in members (UP-252)", () => {
  const badge = metaOf(catalogueOf([]), {
    component: "Badge",
    from: SYSTEM_FROM,
  });

  it("offers seven, the statuses after the destructive, in the axis and its Variant field", () => {
    expect(badge?.variants).toEqual({ variant: BADGE_MEMBERS });
    expect(badge?.props).toEqual([
      {
        defaultValue: "default",
        name: "variant",
        type: { kind: "enum", members: BADGE_MEMBERS },
      },
    ]);
  });

  it("writes a status badge as code in the product's member", () => {
    const placed: DesignNode = {
      component: "Badge",
      from: SYSTEM_FROM,
      id: "b",
      props: { variant: "warning" },
      text: "Overdue",
      type: "instance",
    };
    expect(
      toCode(placed, { classes: () => [] }, { catalogue: catalogueOf([]) })
    ).toBe(
      `import { Badge } from "@/components/ui/badge";

<Badge variant="warning">Overdue</Badge>`
    );
  });
});

describe("the Radio group (UP-250)", () => {
  const radios = metaOf(catalogueOf([]), {
    component: "RadioGroup",
    from: SYSTEM_FROM,
  });

  it("is a Forms entry of its options, the selected one, a layout, its flags and its name, its label optional", () => {
    expect(radios?.category).toBe("Forms");
    expect(radios?.props.map((p) => [p.name, p.type.kind])).toEqual([
      ["label", "string"],
      ["items", "list"],
      ["value", "string"],
      ["orientation", "enum"],
      ["disabled", "boolean"],
      ["invalid", "boolean"],
      ["name", "string"],
    ]);
    expect(radios?.variants).toEqual({
      orientation: ["vertical", "horizontal"],
    });
    expect(radios?.slots.map((s) => s.name)).toEqual([
      "root",
      "field-label",
      "radio-group",
      "radio-item",
      "radio",
      "radio-indicator",
      "radio-label",
    ]);
    // Its options come from its items: no slot holds children.
    expect(radios?.slots.filter((s) => s.holds !== undefined)).toEqual([]);
    const meta = systemComponentOf("RadioGroup");
    expect(meta?.states).toEqual([
      "hover",
      "focus",
      "checked",
      "disabled",
      "invalid",
    ]);
    expect(meta?.slots.filter((s) => s.optional).map((s) => s.name)).toEqual([
      "field-label",
    ]);
    expect(radios?.example).toMatchObject({ items: expect.any(Array) });
  });

  it("is written as code as the application's own radio group, its options and value as props", () => {
    const placed: DesignNode = {
      component: "RadioGroup",
      from: SYSTEM_FROM,
      id: "plan",
      props: { items: ["Starter", "Pro"], label: "Plan", value: "Pro" },
      type: "instance",
    };
    expect(
      toCode(placed, { classes: () => [] }, { catalogue: catalogueOf([]) })
    ).toBe(
      `import { RadioGroup } from "@/components/ui/radio-group";

<RadioGroup items={["Starter","Pro"]} label="Plan" value="Pro" />`
    );
  });
});

describe("whether a placed system component draws words (ADR 0013)", () => {
  it.each([
    ["Button", { text: "Save" }],
    ["Checkbox", { props: { label: "Remember me" } }],
    ["Tabs", { props: { items: ["Day", "Week"] } }],
    // The months and the days are written in its locale, which it has by default.
    ["Calendar", {}],
    ["NumberInput", { props: { value: 3 } }],
    ["Progress", { props: { showValue: true, value: 40 } }],
    // A field writes the value it was given, whatever its list holds.
    ["Select", { props: { items: [], value: "France" } }],
  ])("%s does with what it is given", (component, given) => {
    expect(drawsWords({ component, ...given })).toBe(true);
  });

  it.each([
    ["Separator", {}],
    ["Button", { text: "" }],
    // The nodes it holds are drawn in place of its text.
    [
      "Button",
      {
        children: [
          { alt: "", id: "i1", src: "logo.svg", type: "image" as const },
        ],
        text: "Save",
      },
    ],
    ["Checkbox", { props: { label: "", name: "remember" } }],
    ["Tabs", { props: { items: [] } }],
    ["Tabs", { props: { items: [], value: "Day" } }],
    ["Listbox", { props: { items: [], value: ["Day"] } }],
    ["NumberInput", {}],
    ["Progress", { props: { value: 40 } }],
    ["Progress", { props: { indeterminate: true, showValue: true } }],
  ])("%s does not with nothing to say", (component, given) => {
    expect(drawsWords({ component, ...given })).toBe(false);
  });
});
