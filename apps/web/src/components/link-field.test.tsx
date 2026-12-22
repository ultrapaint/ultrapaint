// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { typed } from "../testing/typed.ts";
import { LinkField } from "./link-field.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const initialEditor = useEditor.getState();
const initialProject = useProject.getState();

const page = (name: string, route?: string) => ({
  canvas: "main",
  file: `designs/${name}.page.json`,
  id: `${name}.page.json`,
  name,
  path: `${name}.page.json`,
  ...(route === undefined ? {} : { route }),
});

let host: HTMLDivElement;
let mounted: Root;
let links: (string | null)[];

beforeEach(() => {
  useEditor.setState({ canvas: "main" });
  useProject.setState({
    pages: [
      page("Home", "/"),
      page("Pricing", "/pricing"),
      page("Invoice", "/invoices/:id"),
    ],
  });
  links = [];
  host = document.createElement("div");
  document.body.append(host);
  mounted = createRoot(host);
});

afterEach(() => {
  act(() => mounted.unmount());
  host.remove();
  useEditor.setState(initialEditor, true);
  useProject.setState(initialProject, true);
});

const field = () => {
  const input = host.querySelector<HTMLInputElement>(
    'input[aria-label="Goes to"]'
  );
  if (!input) {
    throw new Error("no field");
  }
  return input;
};

/** The field for an element that leads to `link`, its list open. */
const openFor = async (link?: string) => {
  act(() =>
    mounted.render(
      <LinkField link={link} onChange={(next) => links.push(next)} />
    )
  );
  await act(() => {
    host.querySelector<HTMLElement>('[aria-label="Pages"]')?.click();
    return Promise.resolve();
  });
};

const type = (text: string) =>
  act(() => {
    typed(field(), text);
    return Promise.resolve();
  });

const press = (key: string) =>
  act(() => {
    field().dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key })
    );
    return Promise.resolve();
  });

const options = () =>
  [...document.querySelectorAll<HTMLElement>("[role=option]")].map(
    (o) => o.textContent
  );

describe("the link field (ADR 0012)", () => {
  it("shows where the element leads, and its canvas's routes under it", async () => {
    await openFor("Pricing.page.json");
    expect(field().placeholder).toBe("Pricing");
    expect(options()).toEqual([
      "Nowhere",
      "Home/",
      "Invoice/invoices/:id",
      "Pricing/pricing",
      "Back",
      "A URL or another site…",
    ]);
  });

  it("links to the page found by its name and picked with Enter", async () => {
    await openFor();
    await type("pri");
    expect(options()).toEqual(["Pricing/pricing"]);
    await press("Enter");
    expect(links).toEqual(["Pricing.page.json"]);
  });

  it("walks what was found with the arrows", async () => {
    await openFor();
    await type("ic");
    expect(options()).toEqual(["Invoice/invoices/:id", "Pricing/pricing"]);
    await press("ArrowDown");
    await press("Enter");
    expect(links).toEqual(["Pricing.page.json"]);
  });

  it("links to a URL typed whole, with its parameters or of another site", async () => {
    await openFor();
    await type("/invoices/42");
    expect(options()).toEqual(["/invoices/42"]);
    await press("Enter");
    await openFor("Home.page.json");
    await type("https://example.com");
    await press("Enter");
    expect(links).toEqual(["/invoices/42", "https://example.com"]);
  });

  it("offers a page, not a URL, for the route it serves", async () => {
    await openFor();
    await type("/pricing");
    expect(options()).toEqual(["Pricing/pricing"]);
  });

  it("takes the link off with Nowhere", async () => {
    await openFor("Pricing.page.json");
    await type("nowhere");
    await press("Enter");
    expect(links).toEqual([null]);
  });

  it("leaves the link alone when what is typed is no page and no URL", async () => {
    await openFor("Pricing.page.json");
    await type("zzz");
    expect(options()).toEqual([]);
    await press("Enter");
    await press("Escape");
    expect(links).toEqual([]);
    expect(field().value).toBe("Pricing");
  });
});
