// @vitest-environment happy-dom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { useUnsent, useUnsentForms } from "./unsent-forms.ts";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const Form = ({ text }: { text: string }) => {
  useUnsent(text !== "");
  return null;
};

it("a form is unsent while something is typed in it, and no longer once sent or closed", () => {
  const root = createRoot(document.createElement("div"));
  const holding = (reply: string, comment: string | null) => {
    act(() =>
      root.render(
        <>
          <Form text={reply} />
          {comment === null ? null : <Form text={comment} />}
        </>
      )
    );
    return useUnsentForms.getState().holding;
  };
  expect(holding("", "")).toBe(0);
  expect(holding("Looks", "Move")).toBe(2);
  expect(holding("Looks good", "Move it")).toBe(2);
  expect(holding("", "Move it")).toBe(1);
  expect(holding("", null)).toBe(0);
  act(() => root.unmount());
});
