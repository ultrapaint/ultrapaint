/** A frame of the editor that draws one system component after the other, as `application-page.ts` does the application's. */
import { SYSTEM_FROM } from "@ultrapaint/contracts/component-names";
import type { DesignNode } from "@ultrapaint/contracts/document";
import { createPreview } from "@ultrapaint/preview-core/frame";
import { renderToCanvas } from "@ultrapaint/renderer-react/render";
import { SYSTEM_COMPONENTS_CSS } from "@ultrapaint/system-components/look";
import type { Drawn } from "./drawn.ts";

const nodeOf = ({ component, props, words }: Drawn): DesignNode => ({
  children: Object.entries(words).flatMap(([slot, said]) =>
    said.map((text, at) => ({
      id: `${slot}-${at}`,
      role: "paragraph" as const,
      slot,
      text,
      type: "text" as const,
    }))
  ),
  component,
  from: SYSTEM_FROM,
  id: "drawn",
  props,
  type: "instance",
});

/** Draws a component alone in a column of a page, in place of the one before. */
export const canvasPage = (layerCss: string) => {
  const preview = createPreview(renderToCanvas, {
    assets: "/api/asset",
    css: `${layerCss}\n${SYSTEM_COMPONENTS_CSS}`,
    remoteFiles: "/api/remote-file",
    theme: "light",
  });
  let shown: { readonly unmount: () => void } | undefined;
  const draw = async (drawn: Drawn, width: number): Promise<ShadowRoot> => {
    shown?.unmount();
    const host = document.createElement("div");
    document.body.replaceChildren(host);
    await new Promise<void>((resolve, reject) => {
      const frame = preview.mountFrame(host, {
        canvas: "",
        events: {
          error: (error) => reject(new Error(JSON.stringify(error))),
          rendered: () => resolve(),
        },
        frame: "measured",
        shown: { style: "width: 100vw; height: 100vh;" },
        still: true,
      });
      shown = frame;
      frame.render({
        designSystem: null,
        mode: "page",
        renderId: 1,
        root: {
          children: [
            {
              children: [nodeOf(drawn)],
              crossAlign: "start",
              id: "column",
              type: "column",
              width,
            },
          ],
          crossAlign: "start",
          id: "page",
          type: "page",
        },
      });
    });
    if (!host.shadowRoot) {
      throw new Error(`${drawn.component} is in no frame`);
    }
    return host.shadowRoot;
  };
  const clear = () => {
    shown?.unmount();
    shown = undefined;
  };
  return { clear, draw };
};
