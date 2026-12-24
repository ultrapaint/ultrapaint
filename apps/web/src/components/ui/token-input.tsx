import {
  createTokenInputController as createController,
  TokenInputEditor as EditorPrimitive,
  TokenInput as RootPrimitive,
  TokenInputToken as TokenPrimitive,
  TokenInputTokenRemove as TokenRemovePrimitive,
} from "@ui-sdk/react/token-input";
import { XIcon } from "lucide-react";
import type { ComponentProps, CompositionEvent, SyntheticEvent } from "react";
import { cn } from "@/lib/cn";
import type { Styled } from "./styled.ts";
import { textareaClass } from "./textarea.tsx";

/**
 * A text that holds tokens, each moved, deleted and copied as one piece: a file, a person. A token
 * is its label and the button that takes it out, unless `renderToken` draws another.
 */
const TokenInput = ({
  renderToken = (token) => (
    <TokenInputToken>
      {token.label}
      <TokenInputTokenRemove />
    </TokenInputToken>
  ),
  ...props
}: ComponentProps<typeof RootPrimitive>) => (
  <RootPrimitive renderToken={renderToken} {...props} />
);

/**
 * An emptied text keeps a caret that Chrome no longer composes at: the first thing an input method
 * writes there would stay beside what replaces it. Put where it is anew, it does.
 */
const placeCaretAnew = (e: CompositionEvent<HTMLElement>) => {
  if (!e.currentTarget.firstChild) {
    e.currentTarget.ownerDocument.getSelection()?.collapse(e.currentTarget, 0);
  }
};

/** Where the caret is drawn; on an empty line, which has none, where what ends the line is. */
const caretRect = (caret: Range) => {
  const { endContainer: node, endOffset: at } = caret;
  const [own] = caret.getClientRects();
  if (own) {
    return own;
  }
  if (node instanceof Text && at < node.length) {
    const next = caret.cloneRange();
    next.setEnd(node, at + 1);
    return next.getClientRects()[0];
  }
  const after = node instanceof Text ? node.nextSibling : node.childNodes[at];
  return after instanceof Element ? after.getBoundingClientRect() : undefined;
};

/**
 * Scrolls a long text to its caret. Chrome does it for the letters it writes itself, not for a new
 * line, a paste or a token, which ui-sdk writes.
 */
const keepCaretInView = ({ currentTarget: field }: SyntheticEvent) => {
  const selection = field.ownerDocument.getSelection();
  if (
    !(selection?.isCollapsed && field.contains(selection.anchorNode)) ||
    field.scrollHeight <= field.clientHeight
  ) {
    return;
  }
  const caret = caretRect(selection.getRangeAt(0));
  const box = field.getBoundingClientRect();
  if (caret && caret.top < box.top) {
    field.scrollTop -= box.top - caret.top;
  } else if (caret && caret.bottom > box.bottom) {
    field.scrollTop += caret.bottom - box.bottom;
  }
};

/**
 * Where the text is typed: a field, or `plain` in a box that has the fill and the ring itself. The
 * placeholder is text, drawn before nothing else is there.
 */
function TokenInputEditor({
  className,
  variant = "field",
  ...props
}: Omit<Styled<typeof EditorPrimitive>, "children"> & {
  variant?: "field" | "plain";
}) {
  return (
    <EditorPrimitive
      className={cn(
        variant === "field" ? textareaClass : "w-full outline-none",
        "relative block max-h-60 cursor-text overflow-y-auto whitespace-pre-wrap break-words data-disabled:pointer-events-none data-disabled:opacity-50 data-empty:before:pointer-events-none data-empty:before:absolute data-empty:before:inset-x-0 data-empty:before:px-[inherit] data-empty:before:text-muted-foreground data-empty:before:content-[attr(aria-placeholder)]",
        className
      )}
      onCompositionStart={placeCaretAnew}
      onSelect={keepCaretInView}
      {...props}
    />
  );
}

function TokenInputToken({
  className,
  ...props
}: Styled<typeof TokenPrimitive>) {
  return (
    <TokenPrimitive
      className={cn(
        "my-0.5 inline-flex h-5 max-w-full select-none items-center gap-0.5 whitespace-nowrap rounded-sm bg-background px-1.5 align-middle font-body-small-medium text-foreground ring-1 ring-border ring-inset not-in-data-disabled:not-in-data-readonly:has-data-[slot=token-input-token-remove]:pr-0.5 data-selected:bg-primary data-pending:text-muted-foreground data-selected:text-primary-foreground data-unresolved:text-destructive data-selected:ring-primary data-unresolved:ring-destructive [&_svg:not([class*='size-'])]:size-3 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className
      )}
      {...props}
    />
  );
}

/** Takes the token out. A text that cannot be changed has none. */
function TokenInputTokenRemove({
  children = <XIcon aria-hidden />,
  className,
  ...props
}: Styled<typeof TokenRemovePrimitive>) {
  return (
    <TokenRemovePrimitive
      className={cn(
        "relative inline-flex in-data-disabled:hidden in-data-readonly:hidden size-4 shrink-0 cursor-pointer items-center justify-center rounded-xs text-muted-foreground transition-colors after:absolute after:-inset-x-0.5 after:-inset-y-1 hover:text-foreground [&_svg]:pointer-events-none [&_svg]:size-3 [[data-selected]>&]:text-primary-foreground",
        className
      )}
      {...props}
    >
      {children}
    </TokenRemovePrimitive>
  );
}

/** Drives the text from outside it. */
const createTokenInputController = createController;

export {
  createTokenInputController,
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
};
