import "../testing/fake-browser.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Chip, useAttachments } from "./attachments.ts";
import { useDrafts } from "./drafts.ts";
import { giveBack, useQueuedEdits } from "./queued-edit.ts";

vi.mock(
  "./connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

const element = (name: string): Chip => ({
  component: false,
  file: "docs/designs/main/home.page.json",
  frame: "home",
  kind: "node",
  name,
  nodeId: `n_${name}`,
});

beforeEach(() => {
  useDrafts.setState({ byThread: {} });
  useAttachments.setState({ byThread: {} });
  useQueuedEdits.setState({ byThread: {} });
});

describe("a prompt given back", () => {
  it("goes ahead of the composer's draft, with its chips beside those there", () => {
    useDrafts.setState({ byThread: { t1: "and the footer" } });
    useAttachments.setState({ byThread: { t1: [element("Footer")] } });
    giveBack("t1", "make it calmer", [element("Hero"), element("Footer")]);
    expect(useDrafts.getState().byThread.t1).toBe(
      "make it calmer\n\nand the footer"
    );
    expect(useAttachments.getState().byThread.t1?.map((c) => c.name)).toEqual([
      "Footer",
      "Hero",
    ]);
  });

  it("leaves a queued prompt's edit as it is, and goes to what is set aside for it", () => {
    useDrafts.setState({ byThread: { t1: "the queued prompt" } });
    useQueuedEdits.setState({
      byThread: {
        t1: { aside: { chips: [], text: "half typed" }, id: "q1", kept: [] },
      },
    });
    giveBack("t1", "make it calmer", [element("Hero")]);
    expect(useDrafts.getState().byThread.t1).toBe("the queued prompt");
    expect(useAttachments.getState().byThread.t1).toBeUndefined();
    const aside = useQueuedEdits.getState().byThread.t1?.aside;
    expect(aside?.text).toBe("make it calmer\n\nhalf typed");
    expect(aside?.chips.map((c) => c.name)).toEqual(["Hero"]);
  });
});
