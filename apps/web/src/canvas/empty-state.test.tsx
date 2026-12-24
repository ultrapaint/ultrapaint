// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { Covers, EmptyState } from "./empty-state.tsx";

it("an empty canvas is centred in what the side columns leave of it, as they come and go", () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const padding = (covers: { left: number; right: number }) => {
    act(() =>
      root.render(
        <Covers value={covers}>
          <EmptyState />
        </Covers>
      )
    );
    const { paddingLeft, paddingRight } = (
      container.firstElementChild as HTMLElement
    ).style;
    return [paddingLeft, paddingRight];
  };
  expect(padding({ left: 320, right: 280 })).toEqual(["320px", "280px"]);
  expect(padding({ left: 320, right: 0 })).toEqual(["320px", "0px"]);
  act(() => root.unmount());
});
