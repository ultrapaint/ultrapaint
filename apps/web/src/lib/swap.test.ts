// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { RequestError } from "@ultrapaint/client-runtime/connection";
import type {
  AppliedChanges,
  ApplyInput,
  DesignNode,
  DocumentState,
  InstanceNode,
} from "@ultrapaint/contracts/document";
import { defaultSettings } from "@ultrapaint/contracts/settings";
import { applyOps } from "@ultrapaint/design-document/ops";
import { catalogueOf } from "@ultrapaint/system-components/catalogue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useComponents } from "../state/components.ts";
import { appFileOf, nodeIn, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { fakeApi } from "../testing/fake-api.ts";
import {
  fieldsOf,
  overriddenOn,
  resetInstanceOverride,
} from "./instance-overrides.ts";
import { swapInstance, swappedInstance } from "./swap.ts";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const catalogue = catalogueOf([]);
const meta = (name: string) => {
  const found = catalogue.find((c) => c.name === name);
  if (!found) {
    throw new Error(`no ${name} in the catalogue`);
  }
  return found;
};

const button = (more: Partial<InstanceNode> = {}): InstanceNode => ({
  component: "Button",
  from: "@ultrapaint/system",
  id: "save",
  props: { size: "sm", variant: "secondary" },
  text: "Save",
  type: "instance",
  ...more,
});

describe("an instance swapped (ADR 0015)", () => {
  it("keeps its id, place, size and name", () => {
    const placed = button({
      height: "hug",
      name: "Save button",
      width: 120,
      x: 40,
      y: 60,
    } as Partial<InstanceNode>);
    expect(swappedInstance(placed, meta("Badge"))).toMatchObject({
      component: "Badge",
      height: "hug",
      id: "save",
      name: "Save button",
      width: 120,
      x: 40,
      y: 60,
    });
  });

  it("keeps its size at each breakpoint, and leaves the look set at one", () => {
    const placed = button({
      at: { lg: { width: 200 }, md: { opacity: 0.5 } },
    } as Partial<InstanceNode>);
    expect(swappedInstance(placed, meta("Badge")).at).toEqual({
      lg: { width: 200 },
    });
  });

  it("keeps its order among its siblings, its own and the one at a breakpoint", () => {
    const placed = button({ at: { lg: { order: 0 } }, order: 2 });
    expect(swappedInstance(placed, meta("Badge"))).toMatchObject({
      at: { lg: { order: 0 } },
      order: 2,
    });
  });

  it("keeps the props the new component takes, by name and value", () => {
    const swapped = swappedInstance(
      button({ props: { size: "lg", variant: "primary" } }),
      meta("Input")
    );
    expect(swapped.props).toMatchObject({ size: "lg" });
  });

  it("drops the props the new component cannot take, its own example standing", () => {
    const swapped = swappedInstance(
      button({ props: { loading: true, variant: "ghost" } }),
      meta("Badge")
    );
    expect(swapped.props).toEqual({ variant: "default" });
  });

  it("keeps its children and its text when the new component takes a default slot", () => {
    const label: DesignNode = {
      id: "label",
      role: "paragraph",
      text: "Hi",
      type: "text",
    };
    const swapped = swappedInstance(
      button({ children: [label] }),
      meta("Badge")
    );
    expect(swapped).toMatchObject({ children: [label], text: "Save" });
  });

  it("drops its children and its text when the new component takes none", () => {
    const label: DesignNode = {
      id: "label",
      role: "paragraph",
      text: "Hi",
      type: "text",
    };
    const swapped = swappedInstance(
      button({ children: [label] }),
      meta("Avatar")
    );
    expect(swapped.children).toBeUndefined();
    expect(swapped.text).toBeUndefined();
  });

  it("drops a child that fills a slot the new component does not have", () => {
    const footer = {
      id: "footer",
      role: "paragraph",
      slot: "card-footer",
      text: "Footer",
      type: "text",
    } as DesignNode;
    const body: DesignNode = {
      id: "body",
      role: "paragraph",
      text: "Body",
      type: "text",
    };
    const swapped = swappedInstance(
      {
        children: [body, footer],
        component: "Card",
        from: "@ultrapaint/system",
        id: "card",
        type: "instance",
      },
      meta("Badge")
    );
    expect(swapped.children).toEqual([body]);
  });

  it("drops the old component's overrides of its layers", () => {
    const swapped = swappedInstance(
      button({ overrides: { label: { text: "Hey" } } }),
      meta("Badge")
    );
    expect(swapped.overrides).toBeUndefined();
  });
});

describe("swapping an instance on a page (ADR 0015)", () => {
  const HOME = "home.page.json";
  const stateOf = (root: DesignNode): DocumentState => ({
    doc: HOME,
    hash: `${HOME}@0`,
    root,
  });
  const initial = {
    components: useComponents.getState(),
    documents: useDocuments.getState(),
    editor: useEditor.getState(),
    project: useProject.getState(),
  };
  /** Each state the fake server answers with has a hash of its own. */
  let versions = 0;

  /** The App component Shell, whose layer `cta` is a Button. */
  const shell = {
    name: "Shell",
    origin: "app",
    properties: [],
    slots: [],
    tree: {
      children: [
        {
          component: "Button",
          from: "@ultrapaint/system",
          id: "cta",
          props: { size: "lg", variant: "primary" },
          text: "Go",
          type: "instance",
        },
      ],
      id: "shell-root",
      type: "column",
    },
    version: 1,
  };

  beforeEach(() => {
    localStorage.clear();
    versions = 0;
    fakeApi.reset();
    fakeApi.respond("documents.apply", (input: ApplyInput): AppliedChanges => {
      const created: string[] = [];
      const changes = input.edits.map(({ doc, ops }) => {
        const before = useDocuments.getState().docs[doc];
        const applied = applyOps(before?.root as DesignNode, ops, {
          canvas: false,
          next: (prefix = "n") => `${prefix}_${versions}`,
        });
        created.push(...applied.created);
        versions += 1;
        return { doc, hash: `${doc}@${versions}`, root: applied.root };
      });
      return { changes, created };
    });
    useProject.setState({
      info: { ...initial.project.info, configured: true, repoPath: "/repo" },
      settings: defaultSettings("/repo"),
    });
    useComponents.setState({
      catalogue: catalogueOf([shell as never]),
      components: [shell as never],
    });
    useEditor.setState({ canvas: "main" });
    useDocuments.setState({
      canvas: "main",
      docs: {
        [HOME]: stateOf({
          children: [
            button(),
            { component: "Shell", from: "#app", id: "a", type: "instance" },
            { component: "Shell", from: "#app", id: "b", type: "instance" },
          ],
          id: "home",
          type: "page",
        }),
      },
      loaded: true,
    });
  });

  afterEach(() => {
    localStorage.clear();
    useComponents.setState(initial.components, true);
    useDocuments.setState(initial.documents, true);
    useEditor.setState(initial.editor, true);
    useProject.setState(initial.project, true);
  });

  const now = (id: string) =>
    nodeIn(useDocuments.getState().docs, "main", HOME, id, appFileOf);

  it("replaces it in one change, keeping its id", async () => {
    await swapInstance({ frame: HOME, nodeId: "save" }, meta("Badge"));
    const applied = fakeApi.calls.filter((c) => c.method === "documents.apply");
    expect(applied).toHaveLength(1);
    const input = applied[0]?.input as ApplyInput | undefined;
    expect(input?.edits[0]?.ops).toMatchObject([
      { ids: ["save"], op: "replace" },
    ]);
    expect(now("save")).toMatchObject({ component: "Badge", id: "save" });
  });

  it("is not done for its own component", async () => {
    await swapInstance({ frame: HOME, nodeId: "save" }, meta("Button"));
    expect(fakeApi.calls.map((c) => c.method)).not.toContain("documents.apply");
  });

  it("notes the new component in Recent once it lands", async () => {
    await swapInstance({ frame: HOME, nodeId: "save" }, meta("Badge"));
    expect(localStorage.getItem("ultrapaint:recent-components:/repo")).toBe(
      JSON.stringify(["Badge"])
    );
  });

  it("leaves Recent as it was when the swap does not land", async () => {
    fakeApi.respond("documents.apply", () =>
      Promise.reject(new RequestError("internal", "the file is read-only"))
    );
    await swapInstance({ frame: HOME, nodeId: "save" }, meta("Badge"));
    expect(
      localStorage.getItem("ultrapaint:recent-components:/repo")
    ).toBeNull();
  });

  it("swaps a nested instance for this instance alone, as its instance override", async () => {
    await swapInstance({ frame: HOME, nodeId: "a/cta" }, meta("Badge"));
    expect(now("a/cta")).toMatchObject({
      component: "Badge",
      props: { variant: "default" },
      text: "Go",
    });
    expect(now("b/cta")).toMatchObject({ component: "Button" });
  });

  it("takes out of a nested instance the main's props the new component has not", async () => {
    await swapInstance({ frame: HOME, nodeId: "a/cta" }, meta("Badge"));
    expect(now("a/cta")).not.toHaveProperty("props.size");
  });

  it("gives the main component's nested instance back when its overrides are reset", async () => {
    await swapInstance({ frame: HOME, nodeId: "a/cta" }, meta("Badge"));
    const on = overriddenOn(HOME, "a/cta");
    await resetInstanceOverride(HOME, "a/cta", fieldsOf(on?.over));
    expect(now("a/cta")).toMatchObject({
      component: "Button",
      props: { size: "lg", variant: "primary" },
    });
  });
});
