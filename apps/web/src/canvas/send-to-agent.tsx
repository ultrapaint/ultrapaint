import type { Comment, CommentReply } from "@ultrapaint/contracts/comments";
import { isBusy } from "@ultrapaint/contracts/threads";
import { Bot, MessageSquarePlus, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { openChat } from "../lib/thread-actions.ts";
import { useAgents } from "../state/agents.ts";
import { tagsAgent } from "../state/comment-tag.ts";
import {
  postDraft,
  type SendTarget,
  sendToAgent,
  taggedTarget,
} from "../state/comments.ts";

/** Sends a comment, or one message of it, and says where it went. */
export const sendComment = async (
  comment: Comment,
  target: SendTarget,
  reply: CommentReply | undefined,
  tagged = false
) => {
  const thread = await sendToAgent(comment, target, reply, tagged);
  if (!thread) {
    return;
  }
  // A session started from here is the one the chat shows next.
  if ("newThread" in target) {
    useAgents.getState().open(thread.id);
  }
  toast.success(`Sent to ${thread.title}`, {
    action: { label: "Open chat", onClick: () => openChat(thread.id) },
  });
};

/**
 * Posts the comment being written. One that tags @Ultrapaint is the person's own prompt, sent as
 * they post it (ADR 0002), to a new chat; a behaviour note takes no tag, as it goes to the code
 * when the page is implemented. A send that fails leaves the comment posted.
 */
export const postComment = async (
  text: string,
  kind: "comment" | "behaviour"
) => {
  const comment = await postDraft(text, kind);
  if (comment?.kind === "comment" && tagsAgent(comment.text)) {
    await sendComment(comment, taggedTarget(comment), undefined, true);
  }
  return comment;
};

/**
 * Sends the reply just posted, the comment's last, when it tags @Ultrapaint: on in the chat the
 * comment went to, else to a new one. A behaviour note's replies take no tag.
 */
export const sendTaggedReply = async (comment: Comment) => {
  const reply = comment.replies.at(-1);
  if (comment.kind === "comment" && reply && tagsAgent(reply.text)) {
    await sendComment(comment, taggedTarget(comment), reply, true);
  }
};

/**
 * Hands a comment to an agent: the whole thread, or with `reply` that one message. It goes to
 * the session in use, or starts a new one with the chat's default agent, which the thread can
 * switch in its composer.
 */
export const SendToAgent = ({
  comment,
  reply,
  className,
  single = false,
  small = false,
}: {
  className?: string;
  comment: Comment;
  reply?: CommentReply;
  /** Only the first comment of a thread, without its replies. */
  single?: boolean;
  /** The size of the per-message actions rather than the card's. */
  small?: boolean;
}) => {
  const current = useAgents((s) => s.threads.find((t) => t.id === s.current));
  const busy = isBusy(current?.status);
  const whole = !(reply || single) && comment.replies.length > 0;
  // The first comment alone is the comment without the thread under it.
  const sent = single ? { ...comment, replies: [] } : comment;
  const label = whole
    ? "Send the comment and its replies to an agent"
    : "Send to an agent";
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  aria-label={label}
                  className={className}
                  size={small ? "icon-xs" : "icon-sm"}
                  variant="ghost"
                />
              }
            />
          }
        >
          <Send />
        </TooltipTrigger>
        <TooltipContent>Send to an agent</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {whole
              ? "Send the comment and its replies to"
              : "Send this comment to"}
          </DropdownMenuLabel>
          <DropdownMenuItem
            disabled={!current || busy}
            onClick={() =>
              current && sendComment(sent, { threadId: current.id }, reply)
            }
          >
            <MessageSquarePlus />
            <span className="flex min-w-0 flex-col">
              <span>Current chat</span>
              <span
                className={cn(
                  "truncate font-body text-muted-foreground",
                  busy && "text-warning"
                )}
              >
                {current
                  ? `${current.title}${busy ? " · still working" : ""}`
                  : "No chat yet"}
              </span>
            </span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem
            onClick={() => sendComment(sent, { newThread: true }, reply)}
          >
            <Bot />
            New chat
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
