// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import type { ThreadItem } from "@ultrapaint/contracts/threads";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chordLabel } from "../lib/keys.ts";
import { useSendKey } from "../state/send-key.ts";
import { fakeApi } from "../testing/fake-api.ts";
import {
  Permission,
  permissionDetail,
  SendKeyHint,
} from "./thread-questions.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: Root;
let container: HTMLElement;

beforeEach(() => {
  container = document.createElement("div");
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  useSendKey.getState().setSendKey("enter");
});

describe("the key a Send tooltip names", () => {
  it("is the send key in force: Enter, or ⌘/Ctrl+Enter once that is chosen", () => {
    act(() => mounted.render(<SendKeyHint />));
    expect(container.textContent).toBe(chordLabel("enter"));
    act(() => useSendKey.getState().setSendKey("modEnter"));
    expect(container.textContent).toBe(chordLabel("mod+enter"));
  });
});

const EDIT_HOME: Extract<ThreadItem, { kind: "permission" }> = {
  at: 1,
  decision: null,
  id: "perm_1",
  kind: "permission",
  options: [
    { kind: "allow_once", name: "Allow", optionId: "allow" },
    { kind: "reject_once", name: "Reject", optionId: "reject" },
  ],
  requestId: "perm_1",
  title: "Edit home",
};

const buttons = () =>
  [...container.querySelectorAll("button")].map((b) => b.textContent);

describe("the answers of a permission", () => {
  it("a long answer is whole, in a button that wraps inside its card", () => {
    const name =
      "Yes, and don't ask again for List Pages commands in this project";
    act(() =>
      mounted.render(
        <Permission
          item={{
            ...EDIT_HOME,
            options: [
              ...EDIT_HOME.options,
              { kind: "allow_always", name, optionId: "always" },
            ],
          }}
          threadId="t1"
        />
      )
    );
    expect(buttons()).toEqual([name, "Reject", "Allow"]);
    const long = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === name
    );
    // Nothing is laid out here: the classes say that it wraps, grows and stays in the card.
    expect([...(long?.classList ?? [])]).toEqual(
      expect.arrayContaining([
        "h-auto",
        "min-h-control",
        "max-w-full",
        "whitespace-normal",
        "wrap-anywhere",
      ])
    );
    expect(long?.classList).not.toContain("whitespace-nowrap");
    expect(long?.classList).not.toContain("h-control");
  });

  it("takes one answer: the rest wait while it goes, and the focus goes on to the composer", async () => {
    document.body.append(container);
    act(() =>
      mounted.render(
        <>
          <Permission item={EDIT_HOME} threadId="t1" />
          <div data-composer>
            {/* biome-ignore lint/a11y/useSemanticElements: the composer is a contenteditable, found by its role */}
            <div role="textbox" tabIndex={0} />
          </div>
        </>
      )
    );
    const answers = [...container.querySelectorAll("button")];
    act(() => answers[1]?.focus());
    let arrived: () => void = () => undefined;
    fakeApi.respond(
      "threads.permission",
      () =>
        new Promise<void>((resolve) => {
          arrived = resolve;
        })
    );
    await act(async () => {
      answers[1]?.click();
      await fakeApi.requested("threads.permission");
    });
    expect(answers[0]?.disabled).toBe(true);
    await act(async () => {
      arrived();
      await Promise.resolve();
    });
    expect(document.activeElement?.getAttribute("role")).toBe("textbox");
    container.remove();
  });

  it("the answer picked wraps too, a path with no spaces included", () => {
    const name = "/srv/harbor/scripts/generate-seasonal-thumbnails.mjs";
    act(() =>
      mounted.render(
        <Permission
          item={{
            ...EDIT_HOME,
            decision: "always",
            options: [{ kind: "allow_always", name, optionId: "always" }],
          }}
          threadId="t1"
        />
      )
    );
    const picked = [...container.querySelectorAll("p")].find((p) =>
      p.textContent?.endsWith(name)
    );
    expect(picked?.textContent).toBe(`Edit home · ${name}`);
    expect(picked?.classList).toContain("wrap-break-word");
  });
});

describe("what a permission is asked for", () => {
  it("reads a command without the JSON an agent sends it in, its reason in words", () => {
    expect(
      permissionDetail(
        '{"description":"Install the fonts","command":"pnpm add fonts","timeout":60}',
        "Run a command"
      )
    ).toEqual({
      input: "pnpm add fonts\ntimeout: 60",
      reason: "Install the fonts",
    });
  });

  it("does not say again what its title says", () => {
    expect(permissionDetail('{"command":"ls"}', "ls")).toEqual({ input: "" });
  });

  it("keeps what it can't read as it was sent", () => {
    expect(permissionDetail('{"command":"pnpm a…', "Run")).toEqual({
      input: '{"command":"pnpm a…',
    });
  });
});

describe("a card no agent waits on any more (ADR 0003)", () => {
  it("a permission open when the server restarted reads Expired, with nothing to pick", () => {
    act(() =>
      mounted.render(
        <Permission
          item={{
            ...EDIT_HOME,
            decision: "expired",
            settled: { at: 2, how: "expired" },
          }}
          threadId="t1"
        />
      )
    );
    expect(container.textContent).toContain("Expired");
    expect(buttons()).toEqual([]);
  });

  it("reads Expired even when one of the agent's options is named expired", () => {
    act(() =>
      mounted.render(
        <Permission
          item={{
            ...EDIT_HOME,
            decision: "expired",
            options: [
              { kind: "allow_once", name: "Allow", optionId: "expired" },
              { kind: "reject_once", name: "Reject", optionId: "reject" },
            ],
            settled: { at: 2, how: "expired" },
          }}
          threadId="t1"
        />
      )
    );
    expect(container.textContent).toContain("Expired");
    expect(container.textContent).not.toContain("Allow");
  });

  it("a permission the agent stopped asking reads No longer asked", () => {
    act(() =>
      mounted.render(
        <Permission
          item={{ ...EDIT_HOME, decision: "cancelled" }}
          threadId="t1"
        />
      )
    );
    expect(container.textContent).toContain("No longer asked");
  });

  it("a pick that could not be delivered says so", () => {
    act(() =>
      mounted.render(
        <Permission
          item={{
            ...EDIT_HOME,
            decision: "allow",
            settled: { at: 2, how: "undelivered" },
          }}
          threadId="t1"
        />
      )
    );
    expect(container.textContent).toContain("Delivery not confirmed");
    expect(container.textContent).toContain("Allow");
  });
});
