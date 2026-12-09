// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type {
  ApplyInput,
  DesignNode,
  DocumentState,
} from "@ultrapaint/contracts/document";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { AnimationSection } from "./inspector-animation.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";

const fade = { from: { opacity: 0 }, transition: { type: "ease" } };

/** A toast that fades in, and the Buy button beside it. */
const toast = (animation: unknown): DesignNode =>
  ({
    animation,
    id: "toast",
    name: "Toast",
    role: "paragraph",
    text: "Added",
    type: "text",
  }) as DesignNode;

const homeWith = (node: DesignNode): DocumentState => ({
  doc: HOME,
  hash: `${HOME}@0`,
  root: {
    children: [
      { id: "buy", name: "Buy", role: "paragraph", text: "Buy", type: "text" },
      // A layout's own box, which no one presses.
      { children: [], id: "wrap", type: "group" },
      node,
    ],
    id: "home",
    type: "page",
  } as DesignNode,
});

const initialEditor = useEditor.getState();
const initialProject = useProject.getState();

let mounted: Root;
let container: HTMLElement;

/** The section shown for the toast as `homeWith` holds it. */
const show = (node: DesignNode) => {
  useDocuments.setState({ canvas: "main", docs: { [HOME]: homeWith(node) } });
  act(() => mounted.render(<AnimationSection frame={HOME} node={node} />));
};

const settle = () =>
  act(async () => {
    await Promise.resolve();
  });

/** The value the Plays in row shows. */
const plays = () =>
  container
    .querySelector('[aria-label="What plays it"] [data-slot="select-value"]')
    ?.textContent?.trim();

/** Picks an option of the Plays in field. */
const pick = async (label: string) => {
  act(() =>
    container
      .querySelector<HTMLElement>('[aria-label="What plays it"]')
      ?.click()
  );
  await settle();
  const option = [
    ...document.querySelectorAll<HTMLElement>('[role="option"]'),
  ].find((o) => o.textContent === label);
  if (!option) {
    throw new Error(`No option ${label}`);
  }
  act(() => option.click());
  await settle();
};

/** The animations sent, in order. */
const sent = () =>
  fakeApi.calls
    .filter((c) => c.method === "documents.apply")
    .flatMap((c) => (c.input as ApplyInput).edits)
    .flatMap((e) => e.ops)
    .map((op) => (op as { set?: { animation?: unknown } }).set?.animation);

beforeEach(() => {
  fakeApi.reset();
  fakeApi.respond("documents.apply", () => ({ changes: [], created: [] }));
  useProject.setState({
    info: { configured: true, storage: { mode: "managed" } },
  });
  useEditor.setState(initialEditor, true);
  useEditor.setState({
    canvas: "main",
    selection: { frame: HOME, nodeId: "toast" },
    workspace: "design",
  });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  useEditor.setState(initialEditor, true);
  useProject.setState(initialProject, true);
  useDocuments.setState({ canvas: null, docs: {} });
});

describe("an animation's Plays in field (ADR 0012)", () => {
  it("says an animation with no trigger plays in its page's entrance", () => {
    show(toast(fade));
    expect(plays()).toBe("Entrance");
  });

  it("says a press by the element pressed", () => {
    show(toast([{ ...fade, on: { press: "buy" } }]));
    expect(plays()).toBe("Press Buy");
  });

  it("says a track its page's leaving plays as the exit", () => {
    show(toast({ ...fade, on: "leave" }));
    expect(plays()).toBe("Exit");
  });

  it("offers a press of each named element of the page, the element itself among them", async () => {
    show(toast(fade));
    act(() =>
      container
        .querySelector<HTMLElement>('[aria-label="What plays it"]')
        ?.click()
    );
    await settle();
    expect(
      [...document.querySelectorAll('[role="option"]')].map(
        (o) => o.textContent
      )
    ).toEqual(["Entrance", "Exit", "Press Buy", "Press Toast"]);
  });

  it("sets a press of the element picked, then the page's exit, then its entrance again", async () => {
    show(toast(fade));
    await pick("Press Buy");
    show(toast({ ...fade, on: { press: "buy" } }));
    await pick("Exit");
    show(toast({ ...fade, on: "leave" }));
    await pick("Entrance");
    expect(sent()).toEqual([
      { ...fade, on: { press: "buy" } },
      { ...fade, on: "leave" },
      fade,
    ]);
  });
});
