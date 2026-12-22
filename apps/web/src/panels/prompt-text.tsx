/**
 * The composer's text (ADR 0019): typed as any text, with a menu at the caret on `@` (the
 * selection and the pages), `#` (the design system's components, text styles and tokens) and, at
 * the start, `/` (the commands). What is chosen is a token in the text, moved, copied and deleted
 * as one piece; a place's token is one of the prompt's chips, there for as long as it is named.
 */
import type {
  Token,
  TokenInputController,
  TokenInputValue,
  TokenInputValueChangeDetails,
} from "@ui-sdk/core/token-input";
import type {
  TriggerDefinition,
  TriggerMenuData,
  TriggerMenuDataGroup,
  TriggerMenuDataItem,
} from "@ui-sdk/core/trigger-menu";
import type { SlashCommand } from "@ultrapaint/contracts/threads";
import { type KeyboardEvent, useMemo, useRef, useState } from "react";
import {
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
} from "@/components/ui/token-input";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuGroup,
  TriggerMenuGroupLabel,
  TriggerMenuItem,
  TriggerMenuItemIcon,
  TriggerMenuList,
  TriggerMenuStatus,
} from "@/components/ui/trigger-menu";
import { composerText } from "../components/composer-style.ts";
import { takingPictures } from "../components/file-drop.tsx";
import { useDesignSystemChips, useSelectedChip } from "../lib/add-to-chat.ts";
import {
  COMMAND,
  chipName,
  commandToken,
  namedIn,
  promptText,
  promptValue,
  REFERENCE,
  referenceToken,
  withReferences,
} from "../lib/prompt-tokens.ts";
import {
  addChip,
  type Chip,
  chipKey,
  pageChip,
  removeChip,
} from "../state/attachments.ts";
import { setDraft } from "../state/drafts.ts";
import { useProject } from "../state/project.ts";
import { ChipIcon, chipTitle } from "./prompt-chip.tsx";

/** Whether `value` is still the draft and every place it names is still one of the chips. */
const holds = (
  value: TokenInputValue,
  text: string,
  keys: ReadonlySet<string>
) =>
  promptText(value) === text && [...namedIn(value)].every((k) => keys.has(k));

/**
 * The draft of a thread as its field holds it. A draft written from elsewhere (a starter, a queued
 * prompt opened) is read anew, its names as tokens; a chip taken out elsewhere leaves its name in
 * the text.
 */
export const usePromptValue = (
  threadId: string,
  text: string,
  chips: readonly Chip[],
  commands: readonly SlashCommand[]
) => {
  const read = () =>
    promptValue(
      text,
      chips,
      commands.map((c) => c.name)
    );
  const [kept, setKept] = useState(read);
  const value = holds(kept, text, new Set(chips.map(chipKey))) ? kept : read();
  if (value !== kept) {
    setKept(value);
  }
  /** The chips named here that may be gone from the prompt, for undo and paste to bring back. */
  const known = useRef(new Map<string, Chip>());
  const onValueChange = (
    next: TokenInputValue,
    { removed }: Pick<TokenInputValueChangeDetails, "removed">
  ) => {
    const named = namedIn(next);
    for (const key of named) {
      const chip = known.current.get(key);
      if (chip) {
        addChip(threadId, chip);
      }
    }
    for (const token of removed) {
      if (token.type === REFERENCE && !named.has(token.value)) {
        const chip = chips.find((c) => chipKey(c) === token.value);
        if (chip) {
          known.current.set(token.value, chip);
        }
        removeChip(threadId, token.value);
      }
    }
    setKept(next);
    setDraft(threadId, promptText(next));
  };
  return {
    known,
    /** The keys of the chips named in the text, which are not drawn over it too. */
    named: namedIn(value),
    onValueChange,
    value,
  };
};

const group = (
  label: string,
  chips: readonly Chip[]
): TriggerMenuDataGroup[] =>
  chips.length > 0
    ? [
        {
          items: chips.map((chip) => ({
            label: chipName(chip),
            value: chipKey(chip),
          })),
          label,
          type: "group",
        },
      ]
    : [];

/** The menus of `@`, `#` and `/`, and the chips the first two offer, by key. */
const useTriggers = (
  commands: readonly SlashCommand[],
  known: { readonly current: Map<string, Chip> }
) => {
  const selected = useSelectedChip();
  const pages = useProject((s) => s.pages);
  const system = useDesignSystemChips();
  return useMemo(() => {
    const picked = selected ? [selected] : [];
    const pageChips = pages.map(pageChip);
    const components = system?.components ?? [];
    const styles = system?.styles ?? [];
    const tokens = system?.tokens ?? [];
    const offered = new Map(
      [...picked, ...pageChips, ...components, ...styles, ...tokens].map(
        (chip) => [chipKey(chip), chip] as const
      )
    );
    const insert = ({ value }: TriggerMenuDataItem) => {
      const chip = offered.get(value);
      if (!chip) {
        return "";
      }
      known.current.set(value, chip);
      return referenceToken(chip);
    };
    const triggers: TriggerDefinition[] = [
      {
        char: "@",
        insert,
        items: [...group("Selected", picked), ...group("Pages", pageChips)],
        spaces: 3,
      },
      {
        char: "#",
        insert,
        items: [
          ...group("Components", components),
          ...group("Text styles", styles),
          ...group("Tokens", tokens),
        ],
      },
      {
        boundary: "start",
        char: "/",
        filter: "startsWith",
        insert: ({ value }) => commandToken(value),
        items: commands.map(({ name }) => ({ label: name, value: name })),
      },
    ];
    return { offered, triggers };
  }, [selected, pages, system, commands, known]);
};

/** What a token is, said with its name to a screen reader. */
const kindOf = (chip: Chip | undefined) => {
  if (chip?.kind === "page") {
    return "page";
  }
  if (chip?.kind === "node") {
    return chip.component ? "component" : "element";
  }
  switch (chip?.kind === "board" ? chip.pick : undefined) {
    case "token":
      return "token";
    case "textStyle":
      return "text style";
    case "systemComponent":
    case "appComponent":
      return "component";
    default:
      return "pick";
  }
};

/** A name in the text: a place with its icon and, in a tooltip, where it is; a command as typed. */
const PromptToken = ({
  chip,
  token,
}: {
  chip: Chip | undefined;
  token: Token;
}) => {
  if (!chip) {
    return (
      <TokenInputToken>
        {token.label}
        <TokenInputTokenRemove />
      </TokenInputToken>
    );
  }
  return (
    <TokenInputToken>
      <Tooltip>
        <TooltipTrigger
          render={<span className="flex min-w-0 items-center gap-1" />}
        >
          <ChipIcon chip={chip} />
          <span className="max-w-48 truncate">{chipName(chip)}</span>
        </TooltipTrigger>
        <TooltipContent className="max-w-72">{chipTitle(chip)}</TooltipContent>
      </Tooltip>
      <TokenInputTokenRemove />
    </TokenInputToken>
  );
};

type Entry = TriggerMenuData[number];

const isGroup = (entry: Entry): entry is TriggerMenuDataGroup =>
  typeof entry !== "string" && "type" in entry && entry.type === "group";

const isItem = (entry: Entry): entry is TriggerMenuDataItem =>
  typeof entry !== "string" && !("type" in entry);

export const PromptText = ({
  chips,
  commands,
  controller,
  onFiles,
  onKeyDown,
  placeholder,
  prompt: { known, onValueChange, value },
}: {
  chips: readonly Chip[];
  commands: readonly SlashCommand[];
  controller: TokenInputController;
  /** Attaches the pictures pasted. */
  onFiles: (files: File[]) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  placeholder: string;
  prompt: ReturnType<typeof usePromptValue>;
}) => {
  const { offered, triggers } = useTriggers(commands, known);
  const chipOf = (key: string) => chips.find((c) => chipKey(c) === key);
  const row = (item: TriggerMenuDataItem) => {
    const chip = offered.get(item.value);
    const command = chip
      ? undefined
      : commands.find((c) => c.name === item.value);
    return (
      <TriggerMenuItem key={item.value} label={item.label} value={item.value}>
        {chip ? (
          <>
            <TriggerMenuItemIcon>
              <ChipIcon chip={chip} />
            </TriggerMenuItemIcon>
            <span className="min-w-0 truncate">{item.label}</span>
          </>
        ) : (
          <span className="flex min-w-0 flex-col">
            <span>
              /{item.label}
              {command?.argument ? (
                <span className="ml-1.5 text-muted-foreground">
                  {command.argument}
                </span>
              ) : null}
            </span>
            <span className="font-body-small text-muted-foreground">
              {command?.description}
            </span>
          </span>
        )}
      </TriggerMenuItem>
    );
  };
  return (
    <TokenInput
      codec={{
        format: (token) => token.label,
        parse: (text) =>
          withReferences(text, [...known.current.values(), ...chips]),
      }}
      controller={controller}
      getTokenDescription={(token) =>
        token.type === COMMAND ? "command" : kindOf(chipOf(token.value))
      }
      onValueChange={onValueChange}
      renderToken={(token) => (
        <PromptToken
          chip={token.type === COMMAND ? undefined : chipOf(token.value)}
          token={token}
        />
      )}
      value={value}
    >
      <TriggerMenu triggers={triggers}>
        <TokenInputEditor
          aria-label="Prompt"
          className={composerText}
          onKeyDown={onKeyDown}
          onPasteCapture={takingPictures(onFiles)}
          placeholder={placeholder}
          variant="plain"
        />
        <TriggerMenuStatus />
        <TriggerMenuContent side="top">
          <TriggerMenuList>
            {({ items }) =>
              (items as TriggerMenuData).map((entry) => {
                if (isGroup(entry)) {
                  return (
                    <TriggerMenuGroup key={entry.label}>
                      <TriggerMenuGroupLabel>
                        {entry.label}
                      </TriggerMenuGroupLabel>
                      {entry.items.filter(isItem).map(row)}
                    </TriggerMenuGroup>
                  );
                }
                return isItem(entry) ? row(entry) : null;
              })
            }
          </TriggerMenuList>
        </TriggerMenuContent>
      </TriggerMenu>
    </TokenInput>
  );
};
