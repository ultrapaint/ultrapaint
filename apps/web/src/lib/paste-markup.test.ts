// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type { InstanceNode } from "@ultrapaint/contracts/document";
import { systemComponentOf } from "@ultrapaint/system-components/catalogue";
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
  <input type="text" list="cities" value="Be" placeholder="c" disabled aria-invalid="true">
  <datalist id="cities"><option>Bern</option></datalist>
  <select multiple disabled aria-invalid="true"><option selected>Red</option></select>
  <label>Guests <input type="number"></label>
  <label for="x">Name</label>`;

/** The instances some markup pastes as. */
const instances = (html: string) => {
  const pasted = markupOn(
    {
      files: [],
      getData: (type: string) => (type === "text/plain" ? html.trim() : ""),
    } as unknown as DataTransfer,
    null
  );
  return pasted?.kind === "layers"
    ? pasted.conversion.nodes.filter(
        (node): node is InstanceNode => node.type === "instance"
      )
    : [];
};

it("pastes a form control as a system component, with the props the catalogue gives it alone", () => {
  const pasted = instances(CONTROLS);
  expect(pasted.map((node) => node.component)).toEqual([
    "Slider",
    "NumberInput",
    "PasswordInput",
    "FileInput",
    "ColorPicker",
    "Autocomplete",
    "Listbox",
    "NumberInput",
    "Label",
  ]);
  for (const { component, from, props } of pasted) {
    const meta = systemComponentOf(component);
    expect(from).toBe(SYSTEM_FROM);
    expect(meta?.props.map((prop) => prop.name)).toEqual(
      expect.arrayContaining(Object.keys(props ?? {}))
    );
  }
});
