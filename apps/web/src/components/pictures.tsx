/**
 * Pictures in a chat (ADR 0019), shown as themselves: over the prompt they were sent with, in the
 * queue and in the composer. Pressing one opens it large, the arrows going to the ones beside it.
 */
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { type KeyboardEvent, useState } from "react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { CutText } from "./cut-text.tsx";
import { IconButton } from "./icon-button.tsx";

export interface ShownPicture {
  readonly name: string;
  readonly src: string;
}

/** What a picture is called beside others: its name, with its place when another shares it. */
export const pictureLabel = (
  pictures: readonly ShownPicture[],
  at: number
): string => {
  const name = pictures[at]?.name ?? "";
  return pictures.filter((p) => p.name === name).length > 1
    ? `picture ${at + 1} of ${pictures.length}, ${name}`
    : name;
};

/** Which way an arrow key goes among the pictures. */
const STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
};

/**
 * One picture as large as the window lets it, its name over it. The window of several is one size
 * whatever the picture, so Previous and Next stay under the pointer.
 */
const PictureViewer = ({
  at,
  onAt,
  onOpenChange,
  open,
  pictures,
}: {
  at: number;
  onAt: (at: number) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  pictures: readonly ShownPicture[];
}) => {
  const [failed, setFailed] = useState<string | null>(null);
  const picture = pictures[at];
  if (!picture) {
    return null;
  }
  const several = pictures.length > 1;
  const go = (step: number) => {
    if (pictures[at + step]) {
      onAt(at + step);
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = STEPS[e.key];
    if (step !== undefined) {
      e.preventDefault();
      go(step);
    }
  };
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent
        className={cn(
          "flex max-w-[calc(100vw-4rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[calc(100vw-4rem)]",
          several
            ? "h-[calc(100dvh-4rem)] w-[min(72rem,calc(100vw-4rem))]"
            : "w-fit min-w-80"
        )}
        initialFocus="content"
        onKeyDown={onKeyDown}
        showCloseButton={false}
      >
        {/* As wide as the picture and no wider: a long name is cut to it. */}
        <div className="flex h-11 w-0 min-w-full shrink-0 items-center gap-1 pr-2 pl-4">
          <DialogTitle className="min-w-0 flex-1 font-body-medium">
            <CutText className="block truncate">{picture.name}</CutText>
          </DialogTitle>
          {several ? (
            <>
              <span
                className="px-1 font-body text-muted-foreground tabular-nums"
                role="status"
              >
                {at + 1} of {pictures.length}
              </span>
              <IconButton
                disabled={at === 0}
                label="Previous picture"
                onClick={() => go(-1)}
                size="icon-sm"
                tooltip="Previous"
              >
                <ChevronLeft />
              </IconButton>
              <IconButton
                disabled={at === pictures.length - 1}
                label="Next picture"
                onClick={() => go(1)}
                size="icon-sm"
                tooltip="Next"
              >
                <ChevronRight />
              </IconButton>
            </>
          ) : null}
          <DialogClose
            render={
              <IconButton label="Close" size="icon-sm" tooltip="Close">
                <X />
              </IconButton>
            }
          />
        </div>
        {failed === picture.src ? (
          <p
            className="m-auto px-4 py-16 font-body text-muted-foreground"
            role="status"
          >
            This picture could not be loaded.
          </p>
        ) : (
          // biome-ignore lint/a11y/noNoninteractiveElementInteractions: it only hears that the file did not load
          <img
            alt={picture.name}
            className={
              several
                ? "min-h-0 w-full flex-1 object-scale-down"
                : "m-auto max-h-[calc(100dvh-7rem)] max-w-full object-contain"
            }
            height="auto"
            onError={() => setFailed(picture.src)}
            src={picture.src}
            width="auto"
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

/** The state a row of pictures shares: which one is open large, and the view of it. */
export const usePictureViewer = (pictures: readonly ShownPicture[]) => {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  return {
    show: (index: number) => {
      setAt(index);
      setOpen(true);
    },
    viewer: (
      <PictureViewer
        at={at}
        onAt={setAt}
        onOpenChange={setOpen}
        open={open}
        pictures={pictures}
      />
    ),
  };
};

/** A picture as a tile, which opens it. `className` gives its size and corner. */
export const PictureTile = ({
  className,
  imageClassName,
  label,
  onMissing,
  onOpen,
  picture,
}: {
  className?: string;
  imageClassName?: string;
  /** What it is called to a screen reader, from `pictureLabel`. */
  label: string;
  /** Its file is gone. */
  onMissing?: () => void;
  onOpen: () => void;
  picture: ShownPicture;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <button
          aria-label={`Open ${label}`}
          className={cn(
            "group/tile relative block shrink-0 overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            className
          )}
          onClick={onOpen}
          type="button"
        />
      }
    >
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: it only hears that the file did not load */}
      <img
        alt={picture.name}
        className={cn("size-full object-cover object-top", imageClassName)}
        height="auto"
        onError={onMissing}
        src={picture.src}
        width="auto"
      />
      {/* The edge of a picture as pale or as dark as the ground, and its answer to the pointer. */}
      <span
        aria-hidden
        className="absolute inset-0 rounded-[inherit] ring-1 ring-black/10 ring-inset transition-colors duration-100 group-hover/tile:bg-black/10 dark:ring-white/15 dark:group-hover/tile:bg-white/10"
      />
    </TooltipTrigger>
    <TooltipContent>{picture.name}</TooltipContent>
  </Tooltip>
);
