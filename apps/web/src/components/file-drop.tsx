/**
 * Files from the desktop (ADR 0019), on ui-sdk's file input: a box they are dropped on, pasted in
 * or picked for, the chat's composer or the look page's agent box, and a button that uploads one.
 * Files are handed on as they come, and nothing of them is kept here; a layer, a component or text
 * dragged over a box is left to its own handlers.
 */

import { Upload } from "lucide-react";
import { type ClipboardEvent, type ComponentProps, useState } from "react";
import {
  createFileInputController,
  FileInput,
  FileInputBox,
} from "@/components/ui/file-input";
import { pastedImages, takenApart, tellRefused } from "../lib/attach-files.ts";
import { IconButton } from "./icon-button.tsx";

/** Nothing is held: what comes is handed on, and the same file can come again. */
const NONE: File[] = [];

/** The system's file picker of a `FileDropBox`, opened by a button or a menu's item of its own. */
export const useFilePicker = () => useState(createFileInputController)[0];

/**
 * A box that takes files dropped on it or pasted in it, `hint` saying what a drop does while they
 * are over it, and those chosen in its `picker`; the rest of a div's props go to the box.
 */
export const FileDropBox = ({
  accept,
  children,
  onFiles,
  picker,
  ...props
}: ComponentProps<typeof FileInputBox> & {
  /** What the picker offers; a file of another kind that is dropped is handed on, to be refused. */
  accept?: string;
  onFiles: (files: File[]) => void;
  picker: ReturnType<typeof useFilePicker>;
}) => {
  const take = (files: readonly File[]) => {
    const { loose, refused } = takenApart(files);
    tellRefused(refused);
    if (loose.length > 0) {
      onFiles(loose);
    }
  };
  return (
    <FileInput
      accept={accept}
      className="contents"
      controller={picker}
      multiple
      onReject={(rejected) => take(rejected.map(({ file }) => file))}
      onValueChange={(files) => take(files)}
      value={NONE}
    >
      <FileInputBox {...props}>{children}</FileInputBox>
    </FileInput>
  );
};

/**
 * What a prompt in a `FileDropBox` does with a paste, before the box and the prompt hear it: a
 * picture is attached, whatever text was copied with it, which the box would leave to be pasted.
 */
export const takingPictures =
  (onFiles: (files: File[]) => void) => (e: ClipboardEvent) => {
    const pictures = pastedImages(e.clipboardData);
    if (pictures.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      onFiles(pictures);
    }
  };

/** A button that opens the system's file picker for one picture, and hands it on. */
export const UploadImage = ({
  onFile,
  size,
}: {
  onFile: (file: File) => void;
  size?: ComponentProps<typeof IconButton>["size"];
}) => {
  const picker = useFilePicker();
  const take = (file: File | undefined) => {
    if (file) {
      onFile(file);
    }
  };
  return (
    <FileInput
      accept="image/*"
      className="w-auto shrink-0"
      controller={picker}
      // One that is no picture, let through by the system's picker, is the upload's to refuse.
      onReject={([rejected]) => take(rejected?.file)}
      onValueChange={([file]) => take(file)}
      value={NONE}
    >
      <IconButton
        className="text-muted-foreground"
        onClick={() => picker.open()}
        size={size}
        tooltip="Upload an image"
      >
        <Upload />
      </IconButton>
    </FileInput>
  );
};
