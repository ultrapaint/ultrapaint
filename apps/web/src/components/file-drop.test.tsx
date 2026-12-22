// @vitest-environment happy-dom
import "../testing/fake-browser.ts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OverlayHost } from "@/components/ui/overlays";
import {
  FileDropBox,
  takingPictures,
  UploadImage,
  useFilePicker,
} from "./file-drop.tsx";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const picture = new File(["a"], "a.png", { type: "image/png" });
const notes = new File(["b"], "b.md", { type: "text/markdown" });

const onFiles = vi.fn<(files: File[]) => void>();
const onLayer = vi.fn<() => void>();

const Box = () => {
  const picker = useFilePicker();
  return (
    <FileDropBox
      accept="image/*"
      hint="Drop to attach"
      onDrop={onLayer}
      onFiles={onFiles}
      picker={picker}
    >
      <textarea aria-label="Prompt" onPasteCapture={takingPictures(onFiles)} />
      <textarea aria-label="Answer" />
    </FileDropBox>
  );
};

let root: Root;

beforeEach(() => {
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild as HTMLElement);
});

afterEach(() => {
  act(() => root.unmount());
  onFiles.mockReset();
  onLayer.mockReset();
});

const draw = (what: React.ReactNode) =>
  act(async () => {
    root.render(
      <>
        {what}
        <OverlayHost />
      </>
    );
    await Promise.resolve();
  });

const field = () => document.querySelector("textarea") as HTMLTextAreaElement;

/** A drag or paste over the prompt, carrying `files`, or a layer when there are none. */
const over = async (
  type: string,
  files: readonly File[],
  { on = field(), text = "" }: { on?: Element; text?: string } = {}
) => {
  const Kind = type === "paste" ? ClipboardEvent : DragEvent;
  const event = new Kind(type, { bubbles: true, cancelable: true });
  const data = {
    dropEffect: "none",
    files,
    getData: () => text,
    items: files.map((file) => ({
      getAsFile: () => file,
      kind: "file",
      type: file.type,
    })),
    types: files.length > 0 ? ["Files"] : ["application/ultrapaint-layer"],
  };
  for (const name of ["clipboardData", "dataTransfer"]) {
    Object.defineProperty(event, name, { value: data });
  }
  await act(() => {
    on.dispatchEvent(event);
    return Promise.resolve();
  });
  return event;
};

const dragging = () => document.querySelector("[data-dragging]") !== null;

describe("a box files are dropped on (ADR 0019)", () => {
  it("shows files are taken while they are over it, and hands on what is dropped", async () => {
    await draw(<Box />);
    await over("dragenter", [picture]);
    expect(dragging()).toBe(true);
    await over("drop", [picture]);
    expect(dragging()).toBe(false);
    expect(onFiles.mock.calls).toEqual([[[picture]]]);
  });

  it("hands on a file its picker does not offer, to be refused in words", async () => {
    await draw(<Box />);
    await over("drop", [notes]);
    expect(onFiles.mock.calls).toEqual([[[notes]]]);
  });

  it("leaves a layer dragged over it to the box's own handler", async () => {
    await draw(<Box />);
    await over("dragenter", []);
    expect(dragging()).toBe(false);
    await over("drop", []);
    expect(onFiles).not.toHaveBeenCalled();
    expect(onLayer).toHaveBeenCalledOnce();
  });

  it("takes a file pasted in its prompt", async () => {
    await draw(<Box />);
    const paste = await over("paste", [picture]);
    expect(onFiles.mock.calls).toEqual([[[picture]]]);
    expect(paste.defaultPrevented).toBe(true);
  });

  it("takes the picture, and not the text copied with it", async () => {
    await draw(<Box />);
    const paste = await over("paste", [picture], { text: "Total 42" });
    expect(onFiles.mock.calls).toEqual([[[picture]]]);
    expect(paste.defaultPrevented).toBe(true);
  });

  it("leaves the text copied with a picture to a field that is not the prompt", async () => {
    await draw(<Box />);
    const answer = document.querySelector("[aria-label='Answer']") as Element;
    const paste = await over("paste", [picture], {
      on: answer,
      text: "Total 42",
    });
    expect(onFiles).not.toHaveBeenCalled();
    expect(paste.defaultPrevented).toBe(false);
  });
});

describe("a picture uploaded", () => {
  it("is picked in the system's picker, the same one again too", async () => {
    const onFile = vi.fn<(file: File) => void>();
    await draw(<UploadImage onFile={onFile} />);
    const input = document.querySelector("input[type=file]") as HTMLElement;
    const opened = vi.fn<() => void>();
    input.addEventListener("click", opened);
    await act(() => {
      document.querySelector("button")?.click();
      return Promise.resolve();
    });
    expect(opened).toHaveBeenCalledOnce();
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [picture],
    });
    for (const _ of [1, 2]) {
      // biome-ignore lint/performance/noAwaitInLoops: one pick after the other
      await act(() => {
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return Promise.resolve();
      });
    }
    expect(onFile.mock.calls).toEqual([[picture], [picture]]);
  });
});
