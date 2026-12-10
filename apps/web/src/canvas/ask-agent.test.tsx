// @vitest-environment happy-dom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestAsk, THIS_DESIGN, useAsk } from "../lib/ask-variations.ts";
import { useEditor } from "../state/editor.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { AskAgent } from "./ask-agent.tsx";
import { useAskShown } from "./selection-chrome.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "home.page.json";
const TITLE = { frame: HOME, nodeId: "title" };

let mounted: Root | null = null;

/** The popover open on the heading, as the selection's ✦ opens it; `further` for a container. */
const show = (targets = [TITLE], further = true) => {
  const container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  const r = mounted;
  act(() =>
    r.render(
      <AskAgent
        further={further}
        onOpenChange={() => undefined}
        open
        subject="Title"
        targets={targets}
      />
    )
  );
};

const field = () => document.querySelector("textarea") as HTMLTextAreaElement;

const type = (text: string) => {
  const el = field();
  act(() => {
    const set = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value"
    )?.set;
    set?.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const enter = () =>
  act(() => {
    field().dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key: "Enter" })
    );
  });

/** What the tray's control `name` is set to, as its trigger says it. */
const control = (name = "Variations") =>
  document
    .querySelector(`[aria-label^="${name}:"]`)
    ?.getAttribute("aria-label");

/** Sets the tray's control `name`, as choosing in its menu does. */
const choose = async (label: string, name = "Variations") => {
  act(() =>
    (document.querySelector(`[aria-label^="${name}:"]`) as HTMLElement).click()
  );
  await act(async () => {
    await Promise.resolve();
  });
  const item = [...document.querySelectorAll('[role="menuitemradio"]')].find(
    (el) => el.textContent?.startsWith(label)
  ) as HTMLElement | undefined;
  act(() => item?.click());
};

const sendLabel = () =>
  document
    .querySelector('button[aria-label^="Make"], button[aria-label^="Send"]')
    ?.getAttribute("aria-label");

/** The popover closed and opened again, as the next ask opens it. */
const reopen = (further = true) => {
  act(() => mounted?.unmount());
  mounted = null;
  document.body.innerHTML = "";
  show([TITLE], further);
};

/** What was sent, prompt by prompt. */
const prompts = () =>
  fakeApi.calls
    .filter((c) => c.method === "threads.prompt")
    .map((c) => (c.input as { text: string }).text);

const initialAsk = useAsk.getState();

beforeEach(() => {
  fakeApi.reset();
  localStorage.clear();
  useAsk.setState(
    { ...initialAsk, request: null, start: THIS_DESIGN, takes: 1 },
    true
  );
  useEditor.setState({ canvas: "" });
  fakeApi.respond(
    "threads.create",
    () => ({ id: "thread_1", title: "" }) as never
  );
  fakeApi.respond("threads.prompt", () => undefined as never);
});

afterEach(() => {
  const r = mounted;
  mounted = null;
  act(() => r?.unmount());
  document.body.innerHTML = "";
});

describe("Ask an agent's Variations (ADR 0021)", () => {
  it("leaves One change asking for the change typed, as it always did", async () => {
    show();
    expect(control()).toBe("Variations: One change");
    enter();
    expect(prompts()).toEqual([]);
    type("Make it calmer");
    enter();
    await act(() => fakeApi.requested("threads.prompt"));
    expect(prompts()).toEqual(["Make it calmer"]);
  });

  it("asks for that many takes in a new chat, the field saying what should vary, empty leaving it to the agent", async () => {
    show();
    await choose("3");
    expect(control()).toBe("Variations: 3");
    enter();
    await act(() => fakeApi.requested("threads.prompt"));
    expect(prompts()).toEqual([`/variations ${HOME}#title 3`]);
    expect(
      fakeApi.calls.find((c) => c.method === "threads.create")?.input
    ).toEqual({ title: "Variations of Title" });
  });

  it("says what should vary when it is typed", async () => {
    show();
    await choose("2");
    type("the tone of the words");
    enter();
    await act(() => fakeApi.requested("threads.prompt"));
    expect(prompts()).toEqual([
      `/variations ${HOME}#title 2 the tone of the words`,
    ]);
  });

  it("remembers the count chosen last", async () => {
    show();
    await choose("4");
    reopen();
    expect(control()).toBe("Variations: 4");
    expect(localStorage.getItem("ultrapaint:variations-count")).toBe("4");
  });

  it("opens from Make variations… at the count chosen last, three the first time", () => {
    act(() => requestAsk());
    show();
    expect(control()).toBe("Variations: 3");
  });

  it("is One change only for several elements", () => {
    show([TITLE, { frame: HOME, nodeId: "hero" }]);
    expect(control()).toBeUndefined();
  });
});

describe("Ask an agent's Start from (ADR 0021)", () => {
  it("starts from this design, with no Keep, as it always did", () => {
    show();
    expect(control("Start from")).toBe("Start from: This design");
    expect(control("Keep")).toBeUndefined();
  });

  it("offers Keep only while it is Fresh", async () => {
    show();
    await choose("Fresh", "Start from");
    expect(control("Keep")).toBe("Keep: Design system");
    await choose("Different", "Start from");
    expect(control("Keep")).toBeUndefined();
  });

  it("is not offered for a text or an image", () => {
    show([TITLE], false);
    expect(control("Start from")).toBeUndefined();
    expect(control()).toBe("Variations: One change");
  });

  it("sends where the takes start from and what they keep, the send button naming it", async () => {
    show();
    await choose("3");
    await choose("Fresh", "Start from");
    await choose("Brand only", "Keep");
    expect(sendLabel()).toBe("Make 3 fresh variations in a new chat");
    type("airier");
    enter();
    await act(() => fakeApi.requested("threads.prompt"));
    expect(prompts()).toEqual([
      `/variations ${HOME}#title 3 start=fresh keep=brand airier`,
    ]);
  });

  it("makes a single take from further away at One change, the original kept", async () => {
    show();
    await choose("Different", "Start from");
    expect(sendLabel()).toBe("Make 1 different variation in a new chat");
    enter();
    await act(() => fakeApi.requested("threads.prompt"));
    expect(prompts()).toEqual([`/variations ${HOME}#title 1 start=different`]);
  });

  it("remembers Start from and Keep as they were left", async () => {
    show();
    await choose("Fresh", "Start from");
    await choose("Brand only", "Keep");
    reopen();
    expect(control("Start from")).toBe("Start from: Fresh");
    expect(control("Keep")).toBe("Keep: Brand only");
  });

  it("opens from Make more at the round's own start, as the popover was left otherwise", async () => {
    show();
    await choose("Fresh", "Start from");
    act(() => mounted?.unmount());
    mounted = null;
    act(() => requestAsk({ distance: "different", thread: "thread_9" }));
    show();
    expect(control("Start from")).toBe("Start from: Different");
    expect(sendLabel()).toBe("Make 3 different variations in a new chat");
  });

  it("asks a Fresh round's chat for more there", async () => {
    act(() =>
      requestAsk({ distance: "fresh", keep: "brand", thread: "thread_9" })
    );
    show();
    expect(control("Keep")).toBe("Keep: Brand only");
    expect(sendLabel()).toBe("Make 3 fresh variations in the round's chat");
    enter();
    await act(() => fakeApi.requested("threads.prompt"));
    expect(
      fakeApi.calls.find((c) => c.method === "threads.prompt")?.input
    ).toMatchObject({
      text: `/variations ${HOME}#title 3 start=fresh keep=brand`,
      threadId: "thread_9",
    });
    expect(fakeApi.calls.some((c) => c.method === "threads.create")).toBe(
      false
    );
  });
});

describe("the popover asked for from a menu", () => {
  /** The selection's chrome as it is drawn: whether its popover is open. */
  const Chrome = () => {
    const { ask } = useAskShown(false);
    return <span data-open={ask.open} />;
  };
  const drawChrome = () => {
    const container = document.createElement("div");
    document.body.append(container);
    mounted = createRoot(container);
    const r = mounted;
    act(() => r.render(<Chrome />));
  };
  const isOpen = () =>
    document.querySelector("[data-open]")?.getAttribute("data-open");

  it("opens on a selection drawn after it was asked for, as Make variations… on a page not selected yet asks", () => {
    act(() => requestAsk());
    drawChrome();
    expect(isOpen()).toBe("true");
  });

  it("opens nothing on a selection drawn once the ask was taken", () => {
    act(() => requestAsk());
    show();
    act(() => mounted?.unmount());
    mounted = null;
    document.body.innerHTML = "";
    drawChrome();
    expect(isOpen()).toBe("false");
  });
});
