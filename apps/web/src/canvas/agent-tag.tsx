import {
  type ChangeEvent,
  type KeyboardEvent,
  type RefObject,
  type SyntheticEvent,
  useId,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { Logo } from "../components/logo.tsx";
import { mentionAt, pickMention, tagParts } from "../state/comment-tag.ts";

/**
 * The suggestion a field offers as `@` is typed: Ultrapaint, the one there is to tag. Enter, Tab
 * or a click picks it; Escape, a space or a letter that leaves the name closes it. Off, the field
 * offers nothing (a behaviour note takes no tag). `field` is the field, which a pick puts the
 * caret of after the tag.
 */
export const useAgentTag = ({
  enabled,
  field,
  setText,
  text,
}: {
  enabled: boolean;
  field: RefObject<HTMLTextAreaElement | null>;
  setText: (text: string) => void;
  text: string;
}) => {
  const id = useId();
  const [caret, setCaret] = useState<number | null>(null);
  // The `@` whose suggestion Escape closed, which stays closed until another is typed.
  const [dismissed, setDismissed] = useState<number | null>(null);
  const mention = enabled && caret !== null ? mentionAt(text, caret) : null;
  const open = mention !== null && mention.start !== dismissed;

  const caretOf = (el: HTMLTextAreaElement) =>
    el.selectionStart === el.selectionEnd ? el.selectionStart : null;

  const pick = () => {
    if (!mention || caret === null) {
      return;
    }
    const next = pickMention(text, caret, mention.start);
    // The field holds the tag before its caret is put after it.
    flushSync(() => {
      setText(next.text);
      setCaret(next.caret);
    });
    field.current?.focus();
    field.current?.setSelectionRange(next.caret, next.caret);
  };

  return {
    /** The field's own change, which this follows the caret of. */
    onChange: (e: ChangeEvent<HTMLTextAreaElement>) => {
      const at = caretOf(e.target);
      setCaret(at);
      if (at === null || mentionAt(e.target.value, at) === null) {
        setDismissed(null);
      }
    },
    /** Whether the key was the suggestion's, which the field then leaves alone. */
    onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (!open) {
        return false;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pick();
        return true;
      }
      if (e.key === "Escape") {
        // Only the suggestion closes, not the comment.
        e.stopPropagation();
        setDismissed(mention.start);
        return true;
      }
      return false;
    },
    onSelect: (e: SyntheticEvent<HTMLTextAreaElement>) =>
      setCaret(caretOf(e.currentTarget)),
    /** What the field says of the suggestion to assistive technology. */
    popup: {
      "aria-activedescendant": open ? `${id}-option` : undefined,
      "aria-autocomplete": enabled ? ("list" as const) : undefined,
      "aria-controls": open ? id : undefined,
    },
    suggestion: open ? <TagSuggestion id={id} onPick={pick} /> : null,
  };
};

const TagSuggestion = ({ id, onPick }: { id: string; onPick: () => void }) => (
  <div
    aria-label="Tag"
    className="fade-in-0 zoom-in-95 absolute top-full left-0 z-10 mt-1 w-56 animate-in rounded-lg bg-popover p-1 text-popover-foreground shadow-overlay ring-1 ring-border duration-150 ease-enter"
    id={id}
    role="listbox"
  >
    <div
      aria-selected
      className="flex min-h-control cursor-pointer select-none items-center gap-2 rounded-md bg-accent px-2 py-1 text-accent-foreground"
      id={`${id}-option`}
      // The field keeps the focus, and its caret.
      onMouseDown={(e) => {
        e.preventDefault();
        onPick();
      }}
      role="option"
      tabIndex={-1}
    >
      <Logo className="size-4 shrink-0" />
      <span className="flex min-w-0 flex-col">
        <span className="font-control">Ultrapaint</span>
        <span className="truncate font-body-small text-muted-foreground">
          An agent makes the change
        </span>
      </span>
    </div>
  </div>
);

/**
 * A comment's text with each @Ultrapaint set apart, to tell the comments that asked the agent. A
 * behaviour note's text is shown as written: it takes no tag.
 */
export const TaggedText = ({
  kind,
  text,
}: {
  kind: "comment" | "behaviour";
  text: string;
}) =>
  kind === "behaviour"
    ? text
    : tagParts(text).map((part, i) =>
        part.tag ? (
          <span
            className="font-body-medium"
            // The parts of one text never move, so their place is their key.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={i}
          >
            {part.text}
          </span>
        ) : (
          part.text
        )
      );
