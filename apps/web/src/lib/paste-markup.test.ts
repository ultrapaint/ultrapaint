// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type { AppComponentFile } from "@ultrapaint/contracts/components";
import type { InstanceNode } from "@ultrapaint/contracts/document";
import {
  catalogueOf,
  systemComponentOf,
} from "@ultrapaint/system-components/catalogue";
import { expect, it } from "vitest";
import { markupOn } from "./paste-markup.ts";

/** Every control HTML names for a system component, with all it can say of it. */
const CONTROLS = `
  <input type="range" min="0" max="10" step="2" value="4" disabled aria-invalid="true">
  <input type="number" min="0" max="10" step="2" value="4" placeholder="n" disabled aria-invalid="true">
  <input type="password" placeholder="p" disabled aria-invalid="true">
  <input type="file" accept="image/*" multiple disabled aria-invalid="true">
  <input type="color" value="#ff0000" list="colors" disabled aria-invalid="true">
  <datalist id="colors"><option value="#00ff00"></datalist>
  <input type="date" name="d" value="2027-01-14" min="2027-01-01" max="2027-12-31" disabled aria-invalid="true">
  <input type="time" name="t" value="09:30:15" min="08:00" max="18:00" disabled aria-invalid="true">
  <input type="text" list="cities" value="Be" placeholder="c" disabled aria-invalid="true">
  <datalist id="cities"><option>Bern</option></datalist>
  <select multiple disabled aria-invalid="true"><option selected>Red</option></select>
  <input type="email" name="e" value="ada@example.com" placeholder="e" disabled aria-invalid="true">
  <textarea name="n" rows="5" placeholder="n" disabled aria-invalid="true">Words</textarea>
  <input type="checkbox" name="c" checked disabled aria-invalid="true">
  <input type="checkbox" role="switch" name="s" checked disabled aria-invalid="true">
  <label><input type="checkbox" name="c" class="sr-only" checked disabled aria-invalid="true"><span class="h-4 w-4 border"></span> Terms</label>
  <label><input type="checkbox" name="s" class="sr-only" checked disabled aria-invalid="true"><span class="h-6 w-11 border"></span> News</label>
  <button role="checkbox" aria-checked="true" aria-disabled="true" aria-invalid="true">Terms</button>
  <button role="switch" aria-checked="true" aria-disabled="true" aria-invalid="true">News</button>
  <label><button role="combobox" disabled aria-invalid="true">Bern</button><select name="r" aria-hidden="true"><option value="">Choose</option><option selected>Bern</option></select></label>
  <div role="radiogroup" aria-orientation="horizontal" aria-disabled="true" aria-invalid="true"><button role="radio" aria-checked="true">Free</button><button role="radio">Team</button></div>
  <fieldset disabled aria-invalid="true"><legend>Plan</legend><div class="flex">
    <label><input type="radio" name="plan" checked> Free</label><label><input type="radio" name="plan"> Team</label>
  </div></fieldset>
  <select name="r" disabled aria-invalid="true"><option value="">Choose</option><option selected>Bern</option></select>
  <progress value="4" max="8"></progress>
  <progress></progress>
  <meter value="4" min="1" max="8" low="2" high="6"></meter>
  <label>Guests <input type="number"></label>
  <label>Due <input type="date"></label>
  <label for="x">Name</label>
  <div role="alertdialog"><h2>Delete it?</h2><p>It goes.</p><button>Keep</button><button>Delete</button></div>
  <nav aria-label="Pagination"><a>Newer</a><a>1</a><a aria-current="page">2</a><a>Older</a></nav>
  <div role="menubar"><span role="menuitem">File<span role="menu"><span role="menuitem">New <kbd>⌘N</kbd></span></span></span></div>
  <div role="toolbar" aria-orientation="vertical"><button>Undo</button><a href="/help">Help</a></div>
  <nav><ul><li><button aria-haspopup="true">Products</button><ul><li><a href="/a" aria-current="page">Analytics</a></li></ul></li></ul></nav>
  <details open><summary>One</summary>Words</details>
  <p>Between</p>
  <details name="q" open><summary>One</summary>Words</details><details name="q"><summary>Two</summary></details>`;

/** The instances some markup pastes as. */
const instances = (html: string, apps: readonly AppComponentFile[] = []) => {
  const pasted = markupOn(
    {
      files: [],
      getData: (type: string) => (type === "text/plain" ? html.trim() : ""),
    } as unknown as DataTransfer,
    null,
    catalogueOf(apps)
  );
  return pasted?.kind === "layers"
    ? pasted.conversion.nodes.filter(
        (node): node is InstanceNode => node.type === "instance"
      )
    : [];
};

it("pastes what HTML names as a system component, with the props the catalogue gives it alone", () => {
  const pasted = instances(CONTROLS);
  expect(pasted.map((node) => node.component)).toEqual([
    "Slider",
    "NumberInput",
    "PasswordInput",
    "FileInput",
    "ColorPicker",
    "DatePicker",
    "TimeInput",
    "Autocomplete",
    "Listbox",
    "Input",
    "Textarea",
    "Checkbox",
    "Switch",
    "Checkbox",
    "Switch",
    "Checkbox",
    "Switch",
    "Select",
    "RadioGroup",
    "RadioGroup",
    "Select",
    "Progress",
    "Progress",
    "Meter",
    "NumberInput",
    "DatePicker",
    "Label",
    "AlertDialog",
    "Pagination",
    "Menubar",
    "Toolbar",
    "NavigationMenu",
    "Collapsible",
    "Accordion",
  ]);
  for (const { component, from, props } of pasted) {
    const meta = systemComponentOf(component);
    expect(from).toBe(SYSTEM_FROM);
    expect(meta?.props.map((prop) => prop.name)).toEqual(
      expect.arrayContaining(Object.keys(props ?? {}))
    );
  }
});

it("pastes no system component the project has one of its own in the place of", () => {
  const slider: AppComponentFile = {
    name: "Slider",
    origin: "app",
    properties: [],
    slots: [],
    tree: { children: [], id: "root", type: "row" },
    version: 1,
  };
  const pasted = instances(`<input type="range"><input type="number">`, [
    slider,
  ]);
  expect(pasted.map((node) => node.component)).toEqual(["NumberInput"]);
});
