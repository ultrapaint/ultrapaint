/**
 * A picture attached to a prompt, shown as itself: in the chat's composer, the start screen's and
 * the look page's agent box (ADR 0019).
 */
import { X } from "lucide-react";
import { useRef } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { ImageChip } from "../lib/file-chips.ts";
import { PictureTile, pictureLabel, usePictureViewer } from "./pictures.tsx";

/** The pictures sent with the next prompt: each opens large, its × over its corner. */
export const ImageThumbs = ({
  chips,
  className,
  onEmptied,
  onRemove,
}: {
  chips: readonly ImageChip[];
  className?: string;
  /** The last one is going: focuses the text they are sent with. */
  onEmptied: () => void;
  onRemove: (chip: ImageChip) => void;
}) => {
  const pictures = chips.map((c) => ({ name: c.name, src: c.dataUrl }));
  const { show, viewer } = usePictureViewer(pictures);
  const list = useRef<HTMLUListElement>(null);
  /** The focus the × held goes to the next picture's, or to the text after the last. */
  const remove = (chip: ImageChip, at: number) => {
    const buttons =
      list.current?.querySelectorAll<HTMLElement>("[data-remove]") ?? [];
    const next = buttons[at + 1] ?? buttons[at - 1];
    if (next) {
      next.focus();
    } else {
      onEmptied();
    }
    onRemove(chip);
  };
  return (
    <div className={className}>
      <ul aria-label="Pictures" className="flex flex-wrap gap-2.5" ref={list}>
        {chips.map((chip, i) => (
          <li className="relative size-16 shrink-0" key={chip.id}>
            <PictureTile
              className="size-full rounded-lg"
              label={pictureLabel(pictures, i)}
              onOpen={() => show(i)}
              picture={{ name: chip.name, src: chip.dataUrl }}
            />
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    aria-label={`Remove ${pictureLabel(pictures, i)}`}
                    className="group/remove absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full outline-none"
                    data-remove
                    onClick={() => remove(chip, i)}
                    type="button"
                  />
                }
              >
                {/* A 20px disc in a 24px target, so the corner stays light and the × easy to hit. */}
                <span className="flex size-5 items-center justify-center rounded-full bg-foreground text-background group-focus-visible/remove:ring-2 group-focus-visible/remove:ring-ring [&_svg]:size-3">
                  <X />
                </span>
              </TooltipTrigger>
              <TooltipContent>Remove</TooltipContent>
            </Tooltip>
          </li>
        ))}
      </ul>
      {viewer}
    </div>
  );
};
