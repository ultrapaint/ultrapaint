import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ComponentFrameProvider, FRAME_HOST_ATTRIBUTE } from "../frame.ts";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const roots = new Map<TestFrame, Root>();

/** A frame of the editor's page: a host with a shadow root, its body where popups go. */
export const frame = () => {
  const host = document.createElement("div");
  host.setAttribute(FRAME_HOST_ATTRIBUTE, "test");
  document.body.append(host);
  const shadow = host.attachShadow({ mode: "open" });
  const body = document.createElement("div");
  const canvas = document.createElement("div");
  body.append(canvas);
  shadow.append(body);
  return { body, canvas, host, shadow };
};
export type TestFrame = ReturnType<typeof frame>;

/** Draws in a frame, running (`interactive`) or designed. */
export const draw = (
  at: TestFrame,
  interactive: boolean,
  element: ReactNode
) => {
  const root = roots.get(at) ?? createRoot(at.canvas);
  roots.set(at, root);
  act(() =>
    root.render(
      <ComponentFrameProvider
        frame={{ container: at.body, host: at.host, interactive }}
      >
        {element}
      </ComponentFrameProvider>
    )
  );
};

/** Takes every frame off the page, for `afterEach`. */
export const clearFrames = () => {
  act(() => {
    for (const root of roots.values()) {
      root.unmount();
    }
  });
  roots.clear();
  document.body.replaceChildren();
};
