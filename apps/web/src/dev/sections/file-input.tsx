import { FileIcon, UploadIcon } from "lucide-react";
import {
  FileInput,
  FileInputBox,
  FileInputDropzone,
  FileInputItem,
  FileInputItemRemove,
  FileInputList,
  FileInputTrigger,
} from "../../components/ui/file-input.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const files = [
  new File(["a".repeat(2048)], "cover.png", { type: "image/png" }),
  new File(["a".repeat(512)], "a-very-long-name-for-one-logo.svg", {
    type: "image/svg+xml",
  }),
];

const list = (force?: string) => (
  <FileInputList aria-label="Pictures">
    <FileInputItem data-force={force}>
      {({ file }) => (
        <>
          <FileIcon aria-hidden />
          <span className="truncate">{file.name}</span>
          <FileInputItemRemove />
        </>
      )}
    </FileInputItem>
  </FileInputList>
);

export default () => (
  <>
    <Specimen className="w-64" name="A place to drop, and files">
      <FileInput defaultValue={files} multiple>
        <FileInputDropzone>
          <UploadIcon aria-hidden />
          Drop pictures here
          <FileInputTrigger>Browse files</FileInputTrigger>
        </FileInputDropzone>
        {list()}
      </FileInput>
    </Specimen>
    <Specimen className="w-64" name="Button only">
      <FileInput>
        <FileInputTrigger>Choose a file</FileInputTrigger>
      </FileInput>
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen className="w-64" key={name} name={name}>
        <FileInput defaultValue={files.slice(0, 1)}>{list(force)}</FileInput>
      </Specimen>
    ))}
    <Specimen className="w-64" name="Disabled, with a file">
      <FileInput defaultValue={files.slice(0, 1)} disabled>
        {list()}
      </FileInput>
    </Specimen>
    <Specimen className="w-64" name="Files over it">
      <FileInput>
        <FileInputDropzone data-dragging="">
          Drop pictures here
        </FileInputDropzone>
      </FileInput>
    </Specimen>
    <Specimen className="w-64" name="Files it refuses over it">
      <FileInput>
        <FileInputDropzone data-drag-reject="" data-dragging="">
          Pictures only
        </FileInputDropzone>
      </FileInput>
    </Specimen>
    {["", undefined].map((dragging) => (
      <Specimen
        className="w-64"
        key={String(dragging)}
        name={
          dragging === ""
            ? "A box that takes files too, files over it"
            : "A box that takes files too"
        }
      >
        <FileInput>
          <FileInputBox
            className="rounded-lg border bg-background p-3"
            data-dragging={dragging}
            hint="Drop to attach"
          >
            A box of something else
          </FileInputBox>
        </FileInput>
      </Specimen>
    ))}
    <Specimen className="w-64" name="Disabled">
      <FileInput disabled>
        <FileInputDropzone>
          Drop pictures here
          <FileInputTrigger>Browse files</FileInputTrigger>
        </FileInputDropzone>
      </FileInput>
    </Specimen>
  </>
);
