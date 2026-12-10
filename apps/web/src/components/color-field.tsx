import { useState } from "react";
import { Input } from "@/components/ui/input";
import { pickerHex } from "../lib/picker-hex.ts";

/**
 * A colour: its swatch, a picker over it, and its value typed. Drawn while it is picked or
 * typed, made on leaving it; Escape lets a typed value go. Without a value of its own, the
 * colour it takes from the light theme is drawn faded and named "As light".
 */
export const ColorField = ({
  inherits,
  label,
  onCancel,
  onPreview,
  onSet,
  value,
}: {
  /** The light theme's colour it takes while it has none of its own. */
  inherits?: string;
  label: string;
  /** What is drawn while it is picked or typed goes back: a value let go, or none changed. */
  onCancel: () => void;
  onPreview: (color: string) => void;
  onSet: (color: string) => void;
  value: string | undefined;
}) => {
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed ?? value ?? "";
  const commit = () => {
    if (typed !== null && typed.trim() !== (value ?? "")) {
      onSet(typed.trim());
    } else {
      onCancel();
    }
    setTyped(null);
  };
  const type = (color: string) => {
    setTyped(color);
    if (CSS.supports("color", color)) {
      onPreview(color);
    }
  };
  return (
    <>
      <span
        className="relative size-7 shrink-0 cursor-pointer overflow-hidden rounded-md shadow-[inset_0_0_0_1px_var(--color-input)] focus-within:ring-2 focus-within:ring-ring/25"
        style={{ background: shown || inherits }}
      >
        {shown ? null : <span className="absolute inset-0 bg-background/60" />}
        <input
          aria-label={`Pick ${label}`}
          className="absolute inset-0 cursor-pointer opacity-0"
          onBlur={commit}
          onChange={(e) => type(e.target.value)}
          type="color"
          value={pickerHex(shown || inherits)}
        />
      </span>
      <Input
        aria-label={label}
        className="h-7 font-body"
        onBlur={commit}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            setTyped(null);
            onCancel();
          }
        }}
        placeholder={inherits === undefined ? undefined : "As light"}
        value={shown}
      />
    </>
  );
};
