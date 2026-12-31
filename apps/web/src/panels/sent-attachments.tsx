/**
 * What a sent prompt had attached, over its words (ADR 0019): its pictures as themselves, each
 * opening large, then a chip for each thing else, what it is in full in its tooltip. A picture
 * whose file was not kept, or is gone, is a chip with its name.
 */
import type { ThreadItem } from "@ultrapaint/contracts/threads";
import {
  AppWindow,
  FileText,
  Image as ImageIcon,
  type LucideIcon,
  Palette,
  SquareDashedMousePointer,
} from "lucide-react";
import { useState } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { chipClass } from "../components/chip.tsx";
import {
  PictureTile,
  pictureLabel,
  usePictureViewer,
} from "../components/pictures.tsx";
import {
  type SentKind,
  sentAttachment,
  sentPictureUrl,
} from "../lib/sent-attachment.ts";
import { useProject } from "../state/project.ts";

const ATTACHED: Record<SentKind, LucideIcon> = {
  file: FileText,
  image: ImageIcon,
  layer: SquareDashedMousePointer,
  page: AppWindow,
  pick: Palette,
};

const SentChip = ({ label }: { label: string }) => {
  const pages = useProject((s) => s.pages);
  const { kind, name } = sentAttachment(label);
  const Icon = ATTACHED[kind];
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn(
              chipClass,
              "border bg-background pr-2 text-muted-foreground"
            )}
          />
        }
      >
        <Icon aria-hidden />
        <span className="truncate">
          {pages.find((p) => p.file === label)?.name ?? name}
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
};

export const SentAttachments = ({
  item,
  threadId,
}: {
  item: Extract<ThreadItem, { kind: "user" }>;
  threadId: string;
}) => {
  const [missing, setMissing] = useState<readonly string[]>([]);
  const kept = (item.pictures ?? []).filter((p) => !missing.includes(p.file));
  const pictures = kept.map(({ attachment, file }) => ({
    file,
    name: sentAttachment(item.attachments[attachment] ?? "Picture").name,
    src: sentPictureUrl(threadId, file),
  }));
  const { show, viewer } = usePictureViewer(pictures);
  const drawn = new Set(kept.map((p) => p.attachment));
  const rest = item.attachments.flatMap((label, i) =>
    drawn.has(i) ? [] : [{ i, label }]
  );
  // One is shown as it is, up to a height known before it loads; several are tiles of one size.
  const alone = pictures.length === 1;
  return (
    <>
      {pictures.length > 0 ? (
        <ul
          aria-label="Pictures"
          className="flex max-w-full flex-wrap justify-end gap-1.5 self-end"
        >
          {pictures.map((picture, i) => (
            <li
              className="max-w-full"
              key={`${picture.file}:${kept[i]?.attachment}`}
            >
              <PictureTile
                className={cn("rounded-xl", alone ? "max-w-full" : "size-21")}
                imageClassName={
                  alone ? "h-40 w-auto min-w-16 max-w-full" : undefined
                }
                label={pictureLabel(pictures, i)}
                onMissing={() => setMissing((m) => [...m, picture.file])}
                onOpen={() => show(i)}
                picture={picture}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {rest.length > 0 ? (
        <ul
          aria-label="Attached"
          className="flex max-w-full flex-wrap justify-end gap-1 self-end"
        >
          {rest.map(({ i, label }) => (
            <li className="min-w-0" key={i}>
              <SentChip label={label} />
            </li>
          ))}
        </ul>
      ) : null}
      {viewer}
    </>
  );
};
