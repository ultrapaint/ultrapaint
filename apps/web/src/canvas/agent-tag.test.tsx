// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TaggedText, useAgentTag } from "./agent-tag.tsx";

/** A field as the comment's composer has it: the suggestion's keys first, then its own. */
const Field = ({ enabled = true }: { enabled?: boolean }) => {
  const [text, setText] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const tag = useAgentTag({ enabled, field, setText, text });
  return (
    <div>
      <textarea
        aria-label="Comment"
        onChange={(e) => {
          setText(e.target.value);
          tag.onChange(e);
        }}
        onKeyDown={(e) => {
          if (!tag.onKeyDown(e) && e.key === "Enter") {
            e.preventDefault();
            submitted.push(text);
          }
        }}
        onSelect={tag.onSelect}
        ref={field}
        {...tag.popup}
        value={text}
      />
      {tag.suggestion}
    </div>
  );
};

let submitted: string[] = [];
let mounted: Root;
let container: HTMLElement;

const field = () =>
  container.querySelector<HTMLTextAreaElement>(
    "textarea"
  ) as HTMLTextAreaElement;
const suggestion = () => container.querySelector('[role="option"]');

/** Types into the field, the caret at its end. */
const type = (text: string) =>
  act(() => {
    const el = field();
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value"
    )?.set?.call(el, text);
    el.setSelectionRange(text.length, text.length);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

const press = (key: string) => {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key,
  });
  act(() => {
    field().dispatchEvent(event);
  });
  return event;
};

beforeEach(() => {
  submitted = [];
  container = document.createElement("div");
  document.body.append(container);
  mounted = createRoot(container);
});

afterEach(() => {
  act(() => mounted.unmount());
  container.remove();
});

describe("the @Ultrapaint suggestion", () => {
  it("opens as @ is typed and Enter picks it, not posting", () => {
    act(() => mounted.render(<Field />));
    type("Bolder @ul");
    expect(suggestion()?.textContent).toContain("Ultrapaint");
    // The field names the list and its one option, as a combobox would.
    expect(field().getAttribute("aria-activedescendant")).toBe(
      suggestion()?.id
    );
    expect(
      document
        .getElementById(field().getAttribute("aria-controls") ?? "")
        ?.getAttribute("role")
    ).toBe("listbox");
    press("Enter");
    expect(field().value).toBe("Bolder @Ultrapaint ");
    expect(field().selectionStart).toBe(19);
    expect(suggestion()).toBeNull();
    expect(submitted).toEqual([]);
  });

  it("is picked with a press, the field keeping the focus", () => {
    act(() => mounted.render(<Field />));
    act(() => field().focus());
    type("@");
    const down = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      suggestion()?.dispatchEvent(down);
    });
    expect(down.defaultPrevented).toBe(true);
    expect(field().value).toBe("@Ultrapaint ");
    expect(document.activeElement).toBe(field());
  });

  it("closes on Escape, which goes no further, and stays closed for that @", () => {
    act(() => mounted.render(<Field />));
    let heard = false;
    const hear = () => {
      heard = true;
    };
    window.addEventListener("keydown", hear);
    try {
      type("@ul");
      press("Escape");
      expect(suggestion()).toBeNull();
      expect(heard).toBe(false);
      type("@ult");
      expect(suggestion()).toBeNull();
    } finally {
      window.removeEventListener("keydown", hear);
    }
  });

  it("closes on a space or a letter that leaves the name, and Enter posts", () => {
    act(() => mounted.render(<Field />));
    type("@ul ");
    expect(suggestion()).toBeNull();
    type("@ux");
    expect(suggestion()).toBeNull();
    press("Enter");
    expect(submitted).toEqual(["@ux"]);
  });

  it("is never offered in a field that takes no tag", () => {
    act(() => mounted.render(<Field enabled={false} />));
    type("@ul");
    expect(suggestion()).toBeNull();
  });
});

describe("a posted comment's text", () => {
  it("sets each tag apart", () => {
    act(() =>
      mounted.render(
        <p>
          <TaggedText kind="comment" text="Hey @ultrapaint, bolder" />
        </p>
      )
    );
    const tags = [...container.querySelectorAll("span")].map(
      (s) => s.textContent
    );
    expect(tags).toEqual(["@ultrapaint"]);
    expect(container.textContent).toBe("Hey @ultrapaint, bolder");
  });

  it("of a behaviour note is shown as written, as it takes no tag", () => {
    act(() =>
      mounted.render(
        <p>
          <TaggedText kind="behaviour" text="@Ultrapaint only admins" />
        </p>
      )
    );
    expect(container.querySelectorAll("span")).toHaveLength(0);
    expect(container.textContent).toBe("@Ultrapaint only admins");
  });
});
