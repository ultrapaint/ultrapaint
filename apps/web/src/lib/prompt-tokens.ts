/**
 * The prompt's text and the chips named in it (ADR 0019). The draft is the text alone: a place
 * chosen with `@` or `#` reads there as `@Home` or `#primary`, a command as `/implement`. The
 * field draws those as tokens, made here from the text and the chips the prompt carries. Pure:
 * the chips are given.
 */
import type { Token, TokenInputValue } from "@ui-sdk/core/token-input";
import { type Chip, chipKey, isPlace } from "../state/attachments.ts";
import { boardChipLabel } from "./board-chip.ts";

/** A place the prompt names, whose `value` is its chip's key. */
export const REFERENCE = "reference";
/** The command the prompt starts with, whose `value` is its name. */
export const COMMAND = "command";

const isToken = (segment: string | Token): segment is Token =>
  typeof segment !== "string";

/** A chip's name as its tag and its token show it. */
export const chipName = (chip: Chip) =>
  chip.kind === "board" ? boardChipLabel(chip) : chip.name;

export const referenceToken = (chip: Chip): Token => ({
  label: `${chip.kind === "board" ? "#" : "@"}${chipName(chip)}`,
  type: REFERENCE,
  value: chipKey(chip),
});

export const commandToken = (name: string): Token => ({
  label: `/${name}`,
  type: COMMAND,
  value: name,
});

/** The draft a field's value is: its text, each token as it reads. */
export const promptText = (value: TokenInputValue) =>
  value.map((s) => (isToken(s) ? s.label : s)).join("");

/** The keys of the chips a field's value names. */
export const namedIn = (value: TokenInputValue): ReadonlySet<string> =>
  new Set(
    value.flatMap((s) => (isToken(s) && s.type === REFERENCE ? [s.value] : []))
  );

/** What may stand before a name and after it: `@Home` in `see @Home.`, not in `me@Home` or `@Homes`. */
const OPENS_RE = /[\s([{"']$/;
const GOES_ON_RE = /^[\p{L}\p{N}_-]/u;

const nameAt = (text: string, at: number, names: readonly Token[]) =>
  at === 0 || OPENS_RE.test(text.slice(0, at))
    ? names.find(
        ({ label }) =>
          text.startsWith(label, at) &&
          !GOES_ON_RE.test(text.slice(at + label.length))
      )
    : undefined;

/** `text` with the names of `chips` in it as tokens, the longest name that fits first. */
export const withReferences = (
  text: string,
  chips: readonly Chip[]
): TokenInputValue => {
  const names = chips
    .filter(isPlace)
    .map(referenceToken)
    .sort((a, b) => b.label.length - a.label.length);
  const value: TokenInputValue = [];
  let from = 0;
  for (let at = 0; at < text.length; at += 1) {
    const name = nameAt(text, at, names);
    if (name) {
      value.push(text.slice(from, at), { ...name });
      from = at + name.label.length;
      at = from - 1;
    }
  }
  return [...value, text.slice(from)].filter((s) => s !== "");
};

const COMMAND_RE = /^\/([\w.-]+)(?=\s|$)/;

/** A draft as the field holds it: the command it starts with, then its text and what it names. */
export const promptValue = (
  text: string,
  chips: readonly Chip[],
  commands: readonly string[]
): TokenInputValue => {
  const match: RegExpExecArray | null = COMMAND_RE.exec(text);
  const name = match?.[1];
  return name !== undefined && commands.includes(name)
    ? [
        commandToken(name),
        ...withReferences(text.slice(name.length + 1), chips),
      ]
    : withReferences(text, chips);
};
