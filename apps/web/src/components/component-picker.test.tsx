// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { ComponentMeta } from "@ultrapaint/contracts/catalogue";
import { catalogueOf } from "@ultrapaint/system-components/catalogue";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useComponents } from "../state/components.ts";
import { typed } from "../testing/typed.ts";
import { ComponentPicker, pickComponent } from "./component-picker.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const promo = {
  name: "Promo",
  origin: "app",
  properties: [],
  slots: [],
  tree: { children: [], id: "promo-root", type: "column" },
  version: 1,
};

let host: HTMLDivElement;
let mounted: Root;
const initialComponents = useComponents.getState();

/** Dismisses the picker, as Escape does. */
const dismiss = () =>
  act(() => {
    document.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })
    );
  });

beforeEach(() => {
  useComponents.setState({ catalogue: catalogueOf([promo as never]) });
  host = document.createElement("div");
  document.body.append(host);
  mounted = createRoot(host);
  act(() => mounted.render(<ComponentPicker />));
});

afterEach(() => {
  // A request left open would be answered by the next test's.
  dismiss();
  act(() => mounted.unmount());
  host.remove();
  useComponents.setState(initialComponents, true);
});

const options = () =>
  [...document.querySelectorAll<HTMLElement>("[role=option]")].map(
    (o) => o.textContent
  );
const groups = () =>
  [...document.querySelectorAll<HTMLElement>("[role=group]")].map(
    (g) =>
      document.getElementById(g.getAttribute("aria-labelledby") ?? "")
        ?.textContent
  );

const searchField = () => {
  const field = document.querySelector<HTMLInputElement>(
    'input[aria-label="Search components"]'
  );
  if (!field) {
    throw new Error("no search field");
  }
  return field;
};

/** Opens the picker for swapping a Button, as its menu does. */
const pickForButton = () => {
  let answer: Promise<ComponentMeta | null> = Promise.resolve(null);
  act(() => {
    answer = pickComponent({
      except: { component: "Button", from: "@ultrapaint/system" },
      title: "Swap Button for",
    });
  });
  return answer;
};

describe("the component picker (ADR 0015)", () => {
  it("lists the App components, then the System components, as Components does", () => {
    pickForButton();
    expect(groups()).toEqual(["App components", "System components"]);
    expect(options()[0]).toBe("Promo");
  });

  it("leaves out the instance's own component", () => {
    pickForButton();
    expect(options()).not.toContain("Button");
    expect(options()).toContain("Badge");
  });

  it("answers with the component clicked", async () => {
    const answer = pickForButton();
    const badge = [
      ...document.querySelectorAll<HTMLElement>("[role=option]"),
    ].find((o) => o.textContent === "Badge");
    act(() => badge?.click());
    expect((await answer)?.name).toBe("Badge");
  });

  it("answers with the component found and chosen from the keyboard", async () => {
    const answer = pickForButton();
    const search = searchField();
    await act(() => {
      typed(search, "bad");
      return Promise.resolve();
    });
    expect(options()).toEqual(["Badge"]);
    act(() => {
      search.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Enter" })
      );
    });
    expect((await answer)?.name).toBe("Badge");
  });

  it("walks the list with the arrows, from the last component round to the first", async () => {
    const answer = pickForButton();
    const [, second] = options();
    const press = (key: string) =>
      act(() => {
        searchField().dispatchEvent(
          new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            key,
          })
        );
        return Promise.resolve();
      });
    await press("ArrowUp");
    await press("ArrowDown");
    await press("ArrowDown");
    await press("Enter");
    // The one app component leads; the System components follow it by name.
    expect((await answer)?.name).toBe(second);
  });

  it("says no component matches what was typed, and Escape puts it away all the same", async () => {
    const answer = pickForButton();
    const search = searchField();
    await act(() => {
      typed(search, "zzz");
      return Promise.resolve();
    });
    expect(options()).toEqual([]);
    expect(document.body.textContent).toContain("No components match “zzz”");
    act(() => {
      search.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          key: "Escape",
        })
      );
    });
    expect(await answer).toBeNull();
  });

  it("answers null when dismissed", async () => {
    const answer = pickForButton();
    dismiss();
    expect(await answer).toBeNull();
  });
});
