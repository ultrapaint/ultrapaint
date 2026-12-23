// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { typed } from "../testing/typed.ts";
import { LinkField } from "./link-field.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);
/** The person's answer to a URL asked for. */
const asked = vi.hoisted(() => vi.fn<() => Promise<string>>());
vi.mock("./dialogs.tsx", () => ({ promptDialog: asked }));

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
  asked.mockReset();
  fakeApi.reset();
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
const openFor = async (link?: string, address = false) => {
  act(() =>
    mounted.render(
      <LinkField
        address={address}
        link={link}
        onChange={(next) => links.push(next)}
      />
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

describe("the link field of an address, one a component opens itself (ADR 0015)", () => {
  it("names a page by its route, and offers no way back", async () => {
    await openFor("/pricing", true);
    expect(field().placeholder).toBe("Pricing");
    expect(options()).toEqual([
      "Nowhere",
      "Home/",
      "Invoice/invoices/:id",
      "Pricing/pricing",
      "A URL or another site…",
    ]);
    await type("home");
    await press("Enter");
    expect(links).toEqual(["/"]);
  });

  it.each([
    { broken: false, link: "#prices" },
    { broken: false, link: "https://example.com" },
    { broken: false, link: "//example.com" },
    { broken: false, link: "/pricing?plan=pro#teams" },
    { broken: true, link: "/nowhere?plan=pro" },
    { broken: true, link: "/nowhere" },
    { broken: true, link: "Pricing.page.json" },
  ])("says whether $link leads anywhere", async ({ broken, link }) => {
    await openFor(link, true);
    expect(host.textContent?.includes("a page that is not there")).toBe(broken);
  });

  it("asks for the parameters of a page's route, which is no address without them", async () => {
    asked.mockResolvedValueOnce("/invoices/42");
    await openFor(undefined, true);
    await type("invoice");
    await press("Enter");
    expect(asked).toHaveBeenLastCalledWith(
      expect.objectContaining({ defaultValue: "/invoices/:id" })
    );
    expect(links).toEqual(["/invoices/42"]);
  });

  it("is a place in the page, typed", async () => {
    await openFor(undefined, true);
    await type("#prices");
    await press("Enter");
    expect(links).toEqual(["#prices"]);
  });

  it("is the route a draft is given as it is picked", async () => {
    const draft = page("Terms");
    useProject.setState({
      info: { configured: true, storage: { mode: "managed" } },
      pages: [page("Home", "/"), draft],
    });
    fakeApi.respond("pages.setRoute", () => page("Terms", "/legal"));
    asked.mockResolvedValueOnce("//legal/");
    await openFor(undefined, true);
    await type("terms");
    await press("Enter");
    expect(links).toEqual(["/legal"]);
  });
});
