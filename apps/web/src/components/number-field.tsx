/**
 * A number typed, stepped or scrubbed (ADR 0012), for values tuned by feel where a slider cannot
 * land on 0.1 or exactly 20, on ui-sdk's number input: the value is typed and committed with Enter
 * or on leaving; ↑ and ↓ step it by `step`, with Shift by ten steps and with Alt by the fine one;
 * its label, where it has one, dragged sideways, scrubs it a step a pixel. A key held or a scrub is committed once,
 * when let go. Empty, it shows what it is when unset (`placeholder`), and an emptied field unsets
 * it when `optional`.
 */

import type * as React from "react";
import { type ComponentProps, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  NumberInput,
  NumberInputControl,
  NumberInputGroup,
  NumberInputScrubArea,
  NumberInputScrubAreaCursor,
} from "@/components/ui/number-input";
import { cn } from "@/lib/cn";
import { isNothing } from "../lib/shared-value.ts";

type Handler<Name extends "onValueChange" | "onValueCommit"> = NonNullable<
  ComponentProps<typeof NumberInput>[Name]
>;

/** A value as it is written, all its decimals and no separator between the thousands. */
const FORMAT = { maximumFractionDigits: 20, useGrouping: false } as const;

/** How a scrub ends when it is let go; it is taken back when it ends any other way. */
const LET_GO = new Set(["pointermove", "pointerup"]);

/** Why a value is committed when it was typed: followed as it was, or read on leaving. */
const TYPED = new Set(["input-change", "input-commit"]);

const decimalsOf = (n: number) => {
  const text = String(n);
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
};

/** The value held between the bounds and rounded to the finest step, so 0.1 + 0.2 reads 0.3. */
export const settle = (
  value: number,
  { fine, max, min }: { fine: number; max?: number; min?: number }
) => {
  const bounded = Math.min(
    max ?? Number.POSITIVE_INFINITY,
    Math.max(min ?? Number.NEGATIVE_INFINITY, value)
  );
  return Number(bounded.toFixed(decimalsOf(fine)));
};

/** How far a key or a pixel moves the value: ten steps with Shift, the fine step with Alt. */
const stepFor = (e: Event | undefined, step: number, fine: number) => {
  const keys = e as Partial<KeyboardEvent> | undefined;
  if (keys?.shiftKey || keys?.key?.startsWith("Page")) {
    return step * 10;
  }
  return keys?.altKey ? fine : step;
};

/**
 * Home and End move the caret, as in any text, and with Shift select up to there: a bound is no
 * place a value should jump to from a key that edits it.
 */
const moveCaret = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.altKey || e.ctrlKey || e.metaKey) {
    return;
  }
  e.preventDefault();
  const field = e.currentTarget;
  const { selectionDirection, selectionEnd, selectionStart, value } = field;
  const anchor =
    selectionDirection === "backward" ? selectionEnd : selectionStart;
  const to = e.key === "Home" ? 0 : value.length;
  const kept = e.shiftKey ? (anchor ?? to) : to;
  field.setSelectionRange(
    Math.min(kept, to),
    Math.max(kept, to),
    to < kept ? "backward" : "forward"
  );
};

/** The number typed in the field a key was pressed in, when what is typed reads as one. */
const typedIn = (e: Event | undefined) => {
  const text = (e?.target as Partial<HTMLInputElement> | null)?.value?.trim();
  const typed = text ? Number(text) : Number.NaN;
  return Number.isFinite(typed) ? typed : undefined;
};

export const NumberField = ({
  className,
  disabled = false,
  fine,
  label,
  max,
  min,
  name,
  onCommit,
  optional = false,
  placeholder,
  precision,
  step = 1,
  suffix,
  title,
  value,
}: {
  className?: string;
  /** Off: nothing typed or scrubbed; `title` says why. */
  disabled?: boolean;
  /** The Alt step; a tenth of `step` when absent. */
  fine?: number;
  /** The scrub handle before the value: a letter or an icon. None, and it is typed or stepped. */
  label?: React.ReactNode;
  max?: number;
  min?: number;
  /** What a screen reader calls it, where the title says more than its name. */
  name?: string;
  /**
   * Told the value, and whether it is a bare number: typed without the field's unit, not stepped
   * or scrubbed to.
   */
  onCommit: (value: number | undefined, bare: boolean) => void;
  /** Emptied, it unsets the value rather than refusing. */
  optional?: boolean;
  placeholder?: string;
  /** The finest decimal a value is kept at; the Alt step's when absent. */
  precision?: number;
  step?: number;
  /** The unit after the value: ms, °. */
  suffix?: string;
  /** What the field is, for its tooltip, and for a screen reader unless `name` says it. */
  title: string;
  value: number | undefined;
}) => {
  const finest = fine ?? step / 10;
  const kept = precision ?? finest;
  const bounds = { fine: kept, max, min };
  // ui-sdk steps along a grid it also rounds a typed value to. Its grid is the finest decimal, so a
  // typed 13 stays 13 in a field that steps by 10, and each of its steps is one of ours (`stepped`).
  const grid =
    10 ** -Math.max(decimalsOf(kept), min === undefined ? 0 : decimalsOf(min));
  const saved = value ?? null;
  /** The value while it is typed, stepped or scrubbed; undefined at rest. */
  const [live, setLive] = useState<number | null>();
  const shown = live === undefined ? saved : live;
  /** While Escape leaves the field: what is typed is not taken. */
  const dropping = useRef<boolean>(false);
  /** Whether the field's unit was typed after its number: refused as text, since it is drawn there. */
  const unitTyped = useRef<boolean>(false);

  /**
   * What a step or a scrub starts from: what is typed when it reads as a number, else the value,
   * else what it is when unset.
   */
  const base = (event?: Event) => {
    const unset = Number(placeholder);
    return typedIn(event) ?? shown ?? (Number.isFinite(unset) ? unset : 0);
  };

  /** Where ui-sdk's move to `next` goes in steps of ours, from where the field is. */
  const stepped = (next: number, reason: string, event?: Event) => {
    const key = (event as Partial<KeyboardEvent> | undefined)?.key;
    const pressed = key === "ArrowDown" || key === "PageDown" ? -1 : 1;
    const steps =
      reason === "scrub" ? Math.round((next - (shown ?? 0)) / grid) : pressed;
    return settle(base(event) + steps * stepFor(event, step, finest), bounds);
  };

  const follow: Handler<"onValueChange"> = (next, { event, reason }) => {
    if (dropping.current) {
      return;
    }
    const steps = reason === "scrub" || reason === "step-key";
    const to = steps && next !== null ? stepped(next, reason, event) : next;
    const show = () => setLive(to === saved ? undefined : to);
    // Its last move and its end can come in one frame: the end reads the value the move drew.
    if (reason === "scrub") {
      flushSync(show);
    } else {
      show();
    }
  };

  const commit: Handler<"onValueCommit"> = (next, { event, reason }) => {
    setLive(undefined);
    const bare = TYPED.has(reason) && !unitTyped.current;
    unitTyped.current = false;
    const takenBack =
      dropping.current ||
      (reason === "scrub" && !LET_GO.has(event?.type ?? "")) ||
      (next === null && !optional);
    const settled = next === null ? undefined : settle(next, bounds);
    if (!takenBack && settled !== value) {
      onCommit(settled, bare);
    }
  };

  return (
    <NumberInput
      className={cn("flex-1", className)}
      disabled={disabled}
      format={FORMAT}
      largeStep={grid}
      locale="en-US"
      // Unset, a scrub starts from what the placeholder says, which these would cut short.
      max={shown === null ? undefined : max}
      min={shown === null ? undefined : min}
      onValueChange={follow}
      onValueCommit={commit}
      smallStep={grid}
      step={grid}
      value={shown}
    >
      <NumberInputGroup title={title}>
        {/* A drag on the label scrubs; the keyboard steps from the field itself. */}
        {label ? (
          <NumberInputScrubArea
            aria-hidden
            className="min-w-control justify-center [[data-slot=number-input-group]>&]:pl-0"
            pixelsPerStep={1}
          >
            {label}
            <NumberInputScrubAreaCursor />
          </NumberInputScrubArea>
        ) : null}
        <NumberInputControl
          aria-label={name ?? title}
          className={cn(
            // A number there is what holds while nothing is typed: read as a value.
            !isNothing(placeholder ?? "") && "placeholder:text-base-foreground",
            label && "pr-1 pl-0"
          )}
          onBlur={() => setLive(undefined)}
          onChange={(e) => {
            // A comma is the decimal point, whatever the language of the page.
            const field = e.currentTarget;
            if (field.value.includes(",")) {
              const caret = field.selectionStart;
              field.value = field.value.replaceAll(",", ".");
              field.setSelectionRange(caret, caret);
            }
            unitTyped.current = false;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              dropping.current = true;
              e.currentTarget.blur();
              dropping.current = false;
            } else if (e.key === "Home" || e.key === "End") {
              moveCaret(e);
            } else if (e.key === suffix) {
              unitTyped.current = true;
            }
          }}
          placeholder={placeholder}
        />
        {suffix ? (
          <span className="shrink-0 pr-2 text-muted-foreground">{suffix}</span>
        ) : null}
      </NumberInputGroup>
    </NumberInput>
  );
};
