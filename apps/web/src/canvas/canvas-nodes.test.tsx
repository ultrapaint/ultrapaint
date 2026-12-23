// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { emptyDesignSystem } from "@ultrapaint/contracts/design-system";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { addTokens } from "@ultrapaint/contracts/token-table";
import { canvasDocOf } from "@ultrapaint/design-document/tree";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useDesignSystem } from "../state/design-system.ts";
import { useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { Canvas } from "./canvas.tsx";

vi.mock(
  "../state/connection.ts",
  async () => (await import("../testing/fake-api.ts")).connectionModule
);

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const initial = {
  designSystem: useDesignSystem.getState(),
  documents: useDocuments.getState(),
  editor: useEditor.getState(),
};
const CANVAS = canvasDocOf("main");

let root: Root;

beforeEach(async () => {
  useEditor.setState({ canvas: "main", view: { x: 0, y: 0, zoom: 1 } });
  useDocuments.setState({
    canvas: "main",
    docs: {
      [CANVAS]: {
        doc: CANVAS,
        hash: "c@0",
        root: {
          children: [
            {
              at: { md: { height: 300 } },
              children: [],
              height: 100,
              id: "list",
              type: "column",
              width: 900,
              x: 0,
              y: 0,
            },
          ],
          id: "canvas-root",
          type: "group",
        } as unknown as DesignNode,
      },
    },
    loaded: true,
  });
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild as HTMLElement);
  await act(async () => {
    root.render(<Canvas />);
    await Promise.resolve();
  });
});

afterEach(() => {
  act(() => root.unmount());
  useDesignSystem.setState(initial.designSystem, true);
  useDocuments.setState(initial.documents, true);
  useEditor.setState(initial.editor, true);
});

const sizeOnCanvas = () => {
  const style = document.querySelector<HTMLElement>(
    '[data-frame="node:list"]'
  )?.style;
  return [style?.width, style?.height];
};

it("frames a node at the size its breakpoint gives it, the design system's as they are now (ADR 0011)", () => {
  expect(sizeOnCanvas()).toEqual(["900px", "300px"]);
  act(() =>
    useDesignSystem.setState({
      designSystem: addTokens(emptyDesignSystem(), [
        { name: "breakpoint-md", value: "1000px" },
      ]),
    })
  );
  expect(sizeOnCanvas()).toEqual(["900px", "100px"]);
});
