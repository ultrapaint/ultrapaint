/**
 * A number typed, stepped or scrubbed (ADR 0012), for values tuned by feel where a slider cannot
 * land on 0.1 or exactly 20: the value is typed and committed with Enter or on leaving; ↑ and ↓
 * step it by `step`, with Shift by ten steps and with Alt by a tenth; its label, dragged sideways,
 * scrubs it a step a pixel (Shift ten, Alt a tenth), committed once when let go. Empty, it shows
 * what it is when unset (`placeholder`), and an emptied field unsets it when `optional`.
 */
import type * as React from "react";
import { useRef, useState } from "react";
import { cn } from "@/lib/cn";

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
export const stepFor = (
  e: { altKey: boolean; shiftKey: boolean },
  step: number,
  fine: number
) => {
  if (e.shiftKey) {
    return step * 10;
  }
  return e.altKey ? fine : step;
};

export const NumberField = ({
  className,
  disabled = false,
  fine,
  label,
  max,
  min,
  onCommit,
  optional = false,
  placeholder,
  step = 1,
  suffix,
  title,
  value,
}: {
  className?: string;
  /** Off: nothing typed or scrubbed; `title` says why. */
  disabled?: boolean;
  /** The Alt step and the precision a value is kept at; a tenth of `step` when absent. */
  fine?: number;
  /** The scrub handle before the value: a letter or an icon. */
  label: React.ReactNode;
  max?: number;
  min?: number;
  onCommit: (value: number | undefined) => void;
  /** Emptied, it unsets the value rather than refusing. */
  optional?: boolean;
  placeholder?: string;
  step?: number;
  /** The unit after the value: ms, °. */
  suffix?: string;
  /** What the field is, for its tooltip and a screen reader. */
  title: string;
  value: number | undefined;
}) => {
  const finest = fine ?? step / 10;
  const bounds = { fine: finest, max, min };
  const [typed, setTyped] = useState<string | null>(null);
  const [scrubbed, setScrubbed] = useState<number | null>(null);
  /** A scrub so far: the value it has reached, unrounded, and where the pointer last was. */
  const drag = useRef<{ reached: number; x: number } | null>(null);
  const shown = scrubbed ?? value;
  const text = typed ?? (shown === undefined ? "" : String(shown));

  const commit = (next: number | undefined) => {
    if (next !== value) {
      onCommit(next);
    }
  };

  const commitTyped = () => {
    if (typed === null) {
      return;
    }
    setTyped(null);
    const trimmed = typed.trim();
    if (trimmed === "") {
      if (optional) {
        commit(undefined);
      }
      return;
    }
    const parsed = Number(trimmed.replace(",", "."));
    if (Number.isFinite(parsed)) {
      commit(settle(parsed, bounds));
    }
  };

  /**
   * What a step or a scrub starts from: what is typed when it reads as a number, else the value,
   * else what it is when unset.
   */
  const base = () => {
    const typedNumber =
      typed === null ? Number.NaN : Number(typed.replace(",", "."));
    if (typed !== null && typed.trim() !== "" && Number.isFinite(typedNumber)) {
      return typedNumber;
    }
    const unset = Number(placeholder);
    return value ?? (Number.isFinite(unset) ? unset : 0);
  };

  return (
    <div
      className={cn(
        "flex h-control min-w-0 flex-1 items-center rounded-md border border-transparent bg-muted font-field transition-colors focus-within:border-ring focus-within:ring-1 focus-within:ring-ring hover:border-input-hover",
        disabled && "opacity-50 hover:border-transparent",
        className
      )}
      data-slot="number-field"
      title={title}
    >
      {/* A drag on the label scrubs; the keyboard steps from the field itself. */}
      <span
        aria-hidden
        className={cn(
          "flex h-full shrink-0 touch-none select-none items-center pr-1 pl-2 text-muted-foreground",
          !disabled && "cursor-ew-resize"
        )}
        data-scrub
        onPointerCancel={() => {
          drag.current = null;
          setScrubbed(null);
        }}
        onPointerDown={(e) => {
          e.preventDefault();
          if (disabled) {
            return;
          }
          e.currentTarget.setPointerCapture?.(e.pointerId);
          drag.current = { reached: base(), x: e.clientX };
        }}
        onPointerMove={(e) => {
          if (!drag.current) {
            return;
          }
          // Each move at the step its keys give now: Shift or Alt pressed mid-scrub changes the
          // rate from there on, never what was scrubbed before.
          const reached = Math.min(
            max ?? Number.POSITIVE_INFINITY,
            Math.max(
              min ?? Number.NEGATIVE_INFINITY,
              drag.current.reached +
                (e.clientX - drag.current.x) * stepFor(e, step, finest)
            )
          );
          drag.current = { reached, x: e.clientX };
          setScrubbed(settle(reached, bounds));
        }}
        onPointerUp={() => {
          drag.current = null;
          if (scrubbed !== null) {
            commit(scrubbed);
            setScrubbed(null);
          }
        }}
      >
        {label}
      </span>
      <input
        aria-label={title}
        className="h-full w-full min-w-0 bg-transparent pr-1 tabular-nums outline-none placeholder:text-muted-foreground"
        disabled={disabled}
        inputMode="decimal"
        onBlur={commitTyped}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commitTyped();
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            setTyped(null);
            e.currentTarget.blur();
          } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const by =
              stepFor(e, step, finest) * (e.key === "ArrowUp" ? 1 : -1);
            setTyped(null);
            commit(settle(base() + by, bounds));
          }
        }}
        placeholder={placeholder}
        value={text}
      />
      {suffix ? (
        <span className="shrink-0 pr-2 text-muted-foreground">{suffix}</span>
      ) : null}
    </div>
  );
};
