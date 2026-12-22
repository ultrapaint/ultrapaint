/**
 * How a chip of the next prompt is drawn (ADR 0019): its icon, its whole name and file in a
 * tooltip, and the raised tag it is over the composer's text.
 */
import {
  AppWindow,
  BookText,
  Component,
  FileText,
  Palette,
  SquareDashedMousePointer,
  Type,
  Workflow,
} from "lucide-react";
import { ChipTag } from "../components/chip.tsx";
import { sizeLabel } from "../lib/attach-files.ts";
import { boardChipLabel } from "../lib/board-chip.ts";
import { chipName } from "../lib/prompt-tokens.ts";
import type { Chip } from "../state/attachments.ts";

/** A chip in full: its name and the file it is in, or how large it is. */
export const chipTitle = (chip: Chip) => {
  if (chip.kind === "board") {
    return `${boardChipLabel(chip)} · ${chip.file}`;
  }
  if (chip.kind === "image") {
    return chip.name;
  }
  if (chip.kind === "text") {
    return `${chip.name} · ${sizeLabel(chip.size)}`;
  }
  return chip.kind === "node" ? `${chip.name} · ${chip.file}` : chip.file;
};

/** A board's chip's icon: a palette for tokens, type for a text style, a component, a page of text. */
const BoardIcon = ({ chip }: { chip: Chip & { kind: "board" } }) => {
  switch (chip.pick) {
    case "textStyle":
      return <Type />;
    case "guideline":
      return <BookText />;
    case "pattern":
      return <Workflow />;
    case "systemComponent":
    case "appComponent":
      return <Component />;
    default:
      return <Palette />;
  }
};

/** The icon a chip leads with: a page, a component, an element, a board's pick, a file. */
export const ChipIcon = ({ chip }: { chip: Chip }) => {
  if (chip.kind === "board") {
    return <BoardIcon chip={chip} />;
  }
  if (chip.kind === "text") {
    return <FileText />;
  }
  if (chip.kind === "page") {
    return <AppWindow />;
  }
  return chip.kind === "node" && chip.component ? (
    <Component />
  ) : (
    <SquareDashedMousePointer />
  );
};

/**
 * An attachment of the next prompt: a raised tag with its icon, an element, a component, a page
 * or a board's pick, its whole name and file in its tooltip.
 */
export const AttachmentChip = ({
  chip,
  onRemove,
}: {
  chip: Chip;
  onRemove: () => void;
}) => (
  <ChipTag
    icon={<ChipIcon chip={chip} />}
    name={chipName(chip)}
    onRemove={onRemove}
    tip={chipTitle(chip)}
  />
);
