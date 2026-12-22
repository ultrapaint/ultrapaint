/**
 * The selection's chat button (ADR 0019), beside the agent's on its left edge: it adds what is
 * selected to the open chat, or to a new one when none is open, and once all of it is in the chat
 * it shows so and takes it back out. A click with S held does the same for the element under the
 * pointer, which shows this button while the key is held (`held`, ADR 0019).
 */
import {
  MessageSquareCheck,
  MessageSquarePlus,
  MessageSquareX,
} from "lucide-react";
import { useState } from "react";
import { Kbd } from "@/components/ui/kbd";
import { ringOffClass } from "@/components/ui/looks";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { toggleInChat, useInChat } from "../lib/add-to-chat.ts";
import type { Selection } from "../state/editor.ts";
import { CHAT_KEY_LABEL } from "./click-keys.ts";

/** As the agent's button is: an icon in the selection's colour on its own, filled when lit. */
const BUTTON =
  "flex size-6 items-center justify-center rounded-md text-selection outline-none transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-ring";

/**
 * How the button looks, which says what a press does: a plus to add; a check, tinted and edged,
 * once in the chat; filled while the pointer is on it or ⌘ is held over its element, then with a
 * cross for what is in.
 */
export const ChatButtonFace = ({
  inChat,
  lit,
}: {
  inChat: boolean;
  lit: boolean;
}) => {
  const inIcon = lit ? MessageSquareX : MessageSquareCheck;
  const Icon = inChat ? inIcon : MessageSquarePlus;
  return (
    <span
      className={cn(
        BUTTON,
        lit
          ? "bg-selection text-white"
          : inChat && "border border-selection bg-selection/15"
      )}
      data-chat={inChat ? "in" : "out"}
      data-lit={lit || undefined}
    >
      <Icon className="size-4" strokeWidth={1.75} />
    </span>
  );
};

/**
 * The button on the selection. `held` is ⌘ held with the pointer over the selection.
 */
export const ChatButton = ({
  held = false,
  targets,
}: {
  held?: boolean;
  targets: readonly Selection[];
}) => {
  const inChat = useInChat(targets);
  const [hovered, setHovered] = useState(false);
  const label = inChat ? "Remove from chat" : "Add to chat";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            aria-label={label}
            aria-pressed={inChat}
            className={cn(ringOffClass, "rounded-md")}
            onClick={() => toggleInChat(targets)}
            // A press here is not a press on the canvas or the frame under it.
            onPointerDown={(e) => e.stopPropagation()}
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => setHovered(false)}
            type="button"
          />
        }
      >
        <ChatButtonFace inChat={inChat} lit={hovered || held} />
      </TooltipTrigger>
      <TooltipContent>
        {label} <Kbd>{CHAT_KEY_LABEL}-click</Kbd>
      </TooltipContent>
    </Tooltip>
  );
};

/** The button drawn on the element under the pointer while S is held: lit, and not pressed. */
export const HeldChatButton = ({ target }: { target: Selection }) => (
  <ChatButtonFace inChat={useInChat([target])} lit />
);
