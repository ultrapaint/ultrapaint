// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { DenseContext } from "./density.ts";
import { Dialog, DialogContent, DialogTitle } from "./dialog.tsx";
import { Popover, PopoverContent } from "./popover.tsx";

it("what opens from a dense surface is dense, and a dialog's own popups are not", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <DenseContext value>
        <Popover open>
          <PopoverContent aria-label="From the inspector">Gap</PopoverContent>
        </Popover>
        <Dialog open>
          <DialogContent>
            <DialogTitle>Export</DialogTitle>
            <Popover open>
              <PopoverContent aria-label="From the dialog">Size</PopoverContent>
            </Popover>
          </DialogContent>
        </Dialog>
      </DenseContext>
    )
  );
  const dense = (name: string) =>
    document
      .querySelector(`[aria-label="${name}"]`)
      ?.classList.contains("dense");
  expect([dense("From the inspector"), dense("From the dialog")]).toEqual([
    true,
    false,
  ]);
  await act(async () => root.unmount());
  host.remove();
});
