import { OverlayHost as OverlayHostPrimitive } from "@ui-sdk/react/overlays";
import { ToastItem } from "./toast.tsx";

/**
 * Where what code opens is drawn: the toasts, at the window's bottom right, above everything.
 * Mounted once in each page's React root (`main.tsx`, `tabs-main.tsx`, `welcome-main.tsx`).
 */
const OverlayHost = () => (
  <OverlayHostPrimitive
    toast={{
      align: "end",
      children: (item) => <ToastItem item={item} />,
      className:
        "right-6 bottom-6 h-(--toast-front-height) w-89 overflow-visible data-expanded:h-[calc(var(--toast-stack-height)+(var(--toast-count)-1)*14px)] max-[600px]:inset-x-4 max-[600px]:bottom-4 max-[600px]:w-auto",
      // A toast goes in its time whether or not the window is the one in use.
      pauseOnWindowBlur: false,
      side: "bottom",
    }}
  />
);

export { OverlayHost };
