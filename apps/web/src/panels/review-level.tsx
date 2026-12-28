/**
 * How much review a design gets (ADR 0020): the named levels, what each says, and how a chat
 * chooses one: a row of the model menu, and a control of its own in the composer once the chat's
 * differs from the project's. Settings › Agents shows the same levels as a segmented control.
 */
import {
  levelOf,
  REVIEW_LEVELS,
  type ReviewLevel,
  type ReviewSettings,
  reviewSettingsOf,
  withLevel,
} from "@ultrapaint/contracts/review";
import type { Thread } from "@ultrapaint/contracts/threads";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuTrigger,
} from "@/components/ui/menu";
import { quietTrigger } from "../components/composer-style.ts";
import { CutText } from "../components/cut-text.tsx";
import { ValueSubTrigger } from "../components/value-sub-trigger.tsx";
import { api } from "../state/connection.ts";
import { reportError, useProject } from "../state/project.ts";

export const LEVEL_NAMES: Record<ReviewLevel | "custom", string> = {
  custom: "Custom",
  off: "Off",
  quick: "Quick",
  standard: "Standard",
  thorough: "Thorough",
};

/** What each level does, in the person's words: in a chat's menu and under Settings' Level. */
export const LEVEL_LINES: Record<ReviewLevel | "custom", string> = {
  custom: "You choose who reviews each round, who approves, and the goal.",
  off: "Not recommended. Nothing checks the design before it’s done.",
  quick: "Your first review model looks, then checks the fixes.",
  standard: "One model reviews each round, then all check the fixes.",
  thorough:
    "All your review models look, then all check the fixes. Slower, and the most thorough.",
};

/** The fields a level sets in a chat's own settings: over the project's, a goal it has cleared. */
const chatLevel = (level: ReviewLevel): ReviewSettings => {
  const fields = withLevel(undefined, level);
  return level === "off" ? { on: false } : { ...fields, goal: {} };
};

/** This chat's level, the project's, and what sets it; a change applies from the next round. */
const useChatLevel = (thread: Thread) => {
  const project = useProject((s) => s.settings?.review);
  const projectLevel = levelOf(project);
  const level = levelOf(reviewSettingsOf(project, thread.review));
  const onChange = (next: unknown) =>
    api()
      .request("threads.setReview", {
        // The project's own level is the project's again, whatever that becomes; Custom is only
        // ever the project's.
        review:
          next === projectLevel || next === "custom"
            ? null
            : chatLevel(next as ReviewLevel),
        threadId: thread.id,
      })
      .catch(reportError);
  return { level, onChange, projectLevel };
};

type ChatLevel = ReturnType<typeof useChatLevel>;

/** The levels, each with what it does, "Default" on the project's; its settings last. */
const ReviewItems = ({
  chat: { level, onChange, projectLevel },
}: {
  chat: ChatLevel;
}) => {
  const levels =
    projectLevel === "custom"
      ? (["custom", ...REVIEW_LEVELS] as const)
      : REVIEW_LEVELS;
  return (
    <>
      <MenuRadioGroup onValueChange={onChange} value={level}>
        {levels.map((name) => (
          <MenuRadioItem className="items-start" key={name} value={name}>
            <span className="flex min-w-0 flex-1 flex-col py-0.5">
              <span className="flex items-center gap-2">
                {LEVEL_NAMES[name]}
                {name === projectLevel ? (
                  <span className="ml-auto font-body-small text-muted-foreground">
                    Default
                  </span>
                ) : null}
              </span>
              <span className="whitespace-normal text-pretty font-body-small text-muted-foreground">
                {name === "custom"
                  ? "Set in project settings."
                  : LEVEL_LINES[name]}
              </span>
            </span>
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
      <MenuSeparator />
      <MenuItem
        onSelect={() => useProject.getState().openSettings(true, "review")}
      >
        Review settings…
      </MenuItem>
    </>
  );
};

/** Review in the model menu: this chat's level, and the menu that changes it. */
export const ReviewSub = ({ thread }: { thread: Thread }) => {
  const chat = useChatLevel(thread);
  return (
    <MenuSub>
      <ValueSubTrigger name="Review" value={LEVEL_NAMES[chat.level]} />
      <MenuSubContent className="w-72">
        <ReviewItems chat={chat} />
      </MenuSubContent>
    </MenuSub>
  );
};

/**
 * In the composer's row, only in a chat reviewed otherwise than the project's: its level, and the
 * same menu. A chat with no design skill has no review either, which its skills say already.
 */
export const ChangedReview = ({ thread }: { thread: Thread }) => {
  const chat = useChatLevel(thread);
  const { level } = chat;
  if (
    thread.purpose === "implement" ||
    level === chat.projectLevel ||
    (level === "off" && thread.skills?.length === 0)
  ) {
    return null;
  }
  const label = level === "off" ? "No review" : `${LEVEL_NAMES[level]} review`;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            aria-label={`Review: ${LEVEL_NAMES[level]}, changed for this chat`}
            className={quietTrigger}
            variant="ghost"
          />
        }
      >
        <CutText className="min-w-0 truncate">{label}</CutText>
        <ChevronDown className="@max-sm:hidden size-3.5 shrink-0 opacity-70" />
      </MenuTrigger>
      <MenuContent align="start" className="w-72" side="top">
        <ReviewItems chat={chat} />
      </MenuContent>
    </Menu>
  );
};
