// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { Page } from "@ultrapaint/contracts/pages";
import type { Settings } from "@ultrapaint/contracts/settings";
import type { Thread } from "@ultrapaint/contracts/threads";
import { catalogueOf } from "@ultrapaint/system-components/catalogue";
import {
  pressKey,
  settled,
} from "@ultrapaint/system-components/testing/controls";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Chip,
  chipKey,
  pageChip,
  removeChip,
  useAttachments,
} from "../state/attachments.ts";
import { useComponents } from "../state/components.ts";
import { useDesignSystem } from "../state/design-system.ts";
import { useDrafts } from "../state/drafts.ts";
import { useProject } from "../state/project.ts";
import { useSlashCommands } from "../state/slash-commands.ts";
import { fakeApi } from "../testing/fake-api.ts";
import { erased, promptIn, typedIn } from "../testing/prompt.ts";
import { Composer } from "./thread-composer.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const thread: Thread = {
  agentId: "claude-code",
  createdAt: 0,
  id: "t1",
  status: "idle",
  title: "Landing page",
  updatedAt: 0,
};

const page = (id: string, name: string): Page => ({
  canvas: "",
  file: `designs/${id}.page.json`,
  id,
  name,
  path: `${id}.page.json`,
  route: `/${id}`,
});

const home = page("home", "Home");

let mounted: Root;
let container: HTMLElement;

const prompt = () => promptIn(container);
const draft = () => useDrafts.getState().byThread.t1 ?? "";
const attached = () =>
  (useAttachments.getState().byThread.t1 ?? []).map((c) => c.name);
/** The prompt's tokens, as they read. */
const tokens = () =>
  [...container.querySelectorAll("[data-slot='token-input-token']")].map(
    (t) => t.textContent
  );
const options = () =>
  [...document.querySelectorAll("[role='option']")].map((o) => o.textContent);
const groups = () =>
  [...document.querySelectorAll("[data-slot='trigger-menu-group-label']")].map(
    (l) => l.textContent
  );

const type = async (text: string) => {
  for (const letter of text) {
    act(() => typedIn(prompt(), letter));
  }
  await settled();
};

const backspace = async () => {
  act(() => erased(prompt()));
  await settled();
};

const undo = async () => {
  act(() => {
    prompt()?.dispatchEvent(
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        key: "z",
      })
    );
  });
  await settled();
};

const prompts = () =>
  fakeApi.calls.filter((c) => c.method === "threads.prompt");

beforeEach(() => {
  // fake clock: ui-sdk places its menu and moves the caret a frame after a key.
  vi.useFakeTimers();
  fakeApi.reset();
  useSlashCommands.setState({
    commands: [
      { argument: "[page]", description: "Build the page", name: "implement" },
      { description: "Read it anew", name: "sync" },
    ],
    loaded: true,
  });
  useProject.setState({
    pages: [home, page("pricing", "Pricing plans")],
    settings: { designsDir: "docs/designs" } as Settings,
  });
  useComponents.setState({ catalogue: catalogueOf([]) });
  useDesignSystem.setState({
    designSystem: {
      ...emptyDesignSystem(),
      colors: [
        {
          name: "primary",
          tokens: [{ name: "color-primary-600", value: "#2563eb" }],
        },
      ],
      typography: {
        fonts: [],
        sizes: [],
        styles: [{ name: "body", role: "paragraph", size: "$text-sm" }],
        weights: [],
      },
    },
  });
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
  act(() => mounted.render(<Composer thread={thread} />));
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
  useAttachments.setState({ byThread: {} });
  useDrafts.setState({ byThread: {} });
  useSlashCommands.setState({ commands: [], loaded: false });
  useProject.setState({ pages: [], settings: null });
  useComponents.setState(useComponents.getInitialState());
  useDesignSystem.setState(useDesignSystem.getInitialState());
  vi.useRealTimers();
});

describe("what a character offers in the prompt (ADR 0019)", () => {
  it("offers the pages on @, by name", async () => {
    await type("make @");
    expect(groups()).toEqual(["Pages"]);
    expect(options()).toEqual(["Home", "Pricing plans"]);
    await type("pricing pl");
    expect(options()).toEqual(["Pricing plans"]);
  });

  it("offers the design system's components, text styles and tokens on #", async () => {
    await type("use #");
    expect(groups()).toEqual(["Components", "Text styles", "Tokens"]);
    await type("primary-6");
    expect(options()).toEqual(["color-primary-600"]);
  });

  it("offers the commands on / at the start, and nowhere else", async () => {
    await type("/im");
    expect(options()).toEqual(["/implement[page]Build the page"]);
    await pressKey("Escape");
    await type(" and /");
    expect(options()).toEqual([]);
  });

  it("offers no more for the word it was closed over with Escape, until it is asked", async () => {
    await type("/im");
    expect(options()).toHaveLength(1);
    await pressKey("Escape");
    await type("p");
    expect(options()).toEqual([]);
    act(() => {
      prompt()?.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          code: "Space",
          ctrlKey: true,
          key: " ",
        })
      );
    });
    await settled();
    expect(options()).toHaveLength(1);
  });

  it("offers nothing for a colour's code or an address", async () => {
    await type("make it #fff for me@home");
    expect(options()).toEqual([]);
  });
});

describe("a place picked in the prompt", () => {
  it("is a token in the text and one of the prompt's attachments, not drawn twice", async () => {
    await type("make @ho");
    await pressKey("Enter");
    expect(tokens()).toEqual(["Home"]);
    expect(draft()).toBe("make @Home ");
    expect(attached()).toEqual(["Home"]);
    expect(
      container.querySelectorAll("[aria-label='Remove Home']").length
    ).toBe(0);
    expect(prompts()).toHaveLength(0);
  });

  it("is deleted whole, its attachment with it, and undo brings both back", async () => {
    await type("make @ho");
    await pressKey("Enter");
    await backspace();
    await backspace();
    expect(draft()).toBe("make ");
    expect(attached()).toEqual([]);
    await undo();
    expect(tokens()).toEqual(["Home"]);
    expect(attached()).toEqual(["Home"]);
  });

  it("keeps its attachment while it is named once more", async () => {
    await type("@ho");
    await pressKey("Enter");
    await type("and @ho");
    await pressKey("Enter");
    await backspace();
    await backspace();
    expect(draft()).toBe("@Home and ");
    expect(attached()).toEqual(["Home"]);
  });

  it("stays in the text as its name when its attachment is taken out elsewhere", async () => {
    await type("make @ho");
    await pressKey("Enter");
    act(() => removeChip("t1", chipKey(pageChip(home))));
    await settled();
    expect(tokens()).toEqual([]);
    expect(draft()).toBe("make @Home ");
  });

  it("is a token again when the chat is left and opened", async () => {
    await type("make @ho");
    await pressKey("Enter");
    act(() => mounted.unmount());
    mounted = createRoot(container);
    act(() => mounted.render(<Composer thread={thread} />));
    await settled();
    expect(tokens()).toEqual(["Home"]);
  });

  it("goes with the prompt, which reads as it was written", async () => {
    await type("match #body");
    await pressKey("Enter");
    await type("here");
    await pressKey("Enter");
    expect(prompts().at(-1)?.input).toMatchObject({
      attachments: [{ kind: "board", name: "body", pick: "textStyle" }],
      text: "match #body here",
    });
  });
});

describe("a command picked in the prompt", () => {
  it("is a token the prompt starts with, and is sent as typed", async () => {
    await type("/im");
    await pressKey("Tab");
    expect(tokens()).toEqual(["/implement"]);
    await type("now");
    await pressKey("Enter");
    expect(prompts().at(-1)?.input).toMatchObject({ text: "/implement now" });
  });
});

describe("the prompt's text", () => {
  it("takes a picture pasted as an attachment, and leaves out the text copied with it", async () => {
    const picture = new File(["a"], "image.png", { type: "image/png" });
    const paste = new ClipboardEvent("paste", {
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(paste, "clipboardData", {
      value: {
        files: [picture],
        getData: () => "Total 42",
        items: [],
        types: ["Files", "text/html", "text/plain"],
      },
    });
    act(() => {
      prompt()?.dispatchEvent(paste);
    });
    await settled();
    expect(paste.defaultPrevented).toBe(true);
    expect(draft()).toBe("");
    await vi.waitFor(() => expect(attached()).toEqual(["Pasted image"]));
  });

  it("draws an attachment that the text does not name over it", async () => {
    const chip: Chip = pageChip(home);
    act(() => useAttachments.setState({ byThread: { t1: [chip] } }));
    await settled();
    expect(tokens()).toEqual([]);
    expect(
      container.querySelector("button[aria-label='Remove Home']")
    ).not.toBeNull();
  });

  it("is not sent by the Enter that ends an input method's composition", async () => {
    await type("変更");
    act(() => {
      prompt()?.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          isComposing: true,
          key: "Enter",
        })
      );
    });
    await settled();
    expect(prompts()).toHaveLength(0);
    expect(draft()).toBe("変更");
  });

  it("is sent by ⌘Enter with a menu open over it", async () => {
    await type("make @");
    act(() => {
      prompt()?.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          key: "Enter",
          metaKey: true,
        })
      );
    });
    await settled();
    expect(prompts()).toHaveLength(1);
  });

  it("keeps the canvas's keys from hearing what a menu took", async () => {
    const heard = vi.fn();
    window.addEventListener("keydown", heard);
    await type("make @");
    await pressKey("ArrowDown");
    await pressKey("Escape");
    window.removeEventListener("keydown", heard);
    expect(heard).not.toHaveBeenCalled();
    expect(options()).toEqual([]);
  });
});
