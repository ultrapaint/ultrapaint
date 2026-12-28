/**
 * The design skills a chat is told (ADR 0019): a row of the model menu, and a control of their own
 * in the composer once the chat's differ from the project's.
 */
import type { Skill } from "@ultrapaint/contracts/skills";
import type { Thread } from "@ultrapaint/contracts/threads";
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuTrigger,
} from "@/components/ui/menu";
import { quietTrigger } from "../components/composer-style.ts";
import { CutText } from "../components/cut-text.tsx";
import { ValueSubTrigger } from "../components/value-sub-trigger.tsx";
import { chosenSkills, chosenTitles, skillKey } from "../lib/chat-skills.ts";
import { api } from "../state/connection.ts";
import { reportError, useProject } from "../state/project.ts";
import { useSkills } from "../state/skills.ts";

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((key) => b.includes(key));

/**
 * The chat's skills as the person changes them: back to the project's when they match its
 * defaults. None also turns the review off, as nothing would hold the design to rules; a skill
 * chosen again from none gives the review back to the project.
 */
const setSkills = (
  thread: Thread,
  next: readonly string[],
  defaults: readonly string[]
) => {
  const was = thread.skills;
  const request = api().request("threads.setSkills", {
    skills: sameSet(next, defaults) ? null : [...next],
    threadId: thread.id,
  });
  // None turns the review off; a skill chosen again from none gives it back to the project.
  const backFromNone = was?.length === 0 && thread.review?.on === false;
  let review: Promise<void> | null = null;
  if (next.length === 0 || backFromNone) {
    review = api().request("threads.setReview", {
      review: next.length === 0 ? { on: false } : null,
      threadId: thread.id,
    });
  }
  Promise.all([request, review]).catch(reportError);
};

/** "Ultrapaint", "Ultrapaint +1", "None": the chosen skills in a word or two. */
const chosenLabel = (titles: readonly string[]) => {
  const [first] = titles;
  if (first === undefined) {
    return "None";
  }
  return titles.length > 1 ? `${first} +${titles.length - 1}` : first;
};

/**
 * A skill in the picker: checked when the chat is told it, "Default" when the project's is. The
 * menu's own rows are a line each, so it stays short however many the chat chose; "Other skills"
 * adds what each does, read when choosing one not yet known.
 */
const SkillItem = ({
  chosen,
  onToggle,
  skill,
  summary = false,
}: {
  chosen: readonly string[];
  onToggle: (key: string, on: boolean) => void;
  skill: Skill;
  summary?: boolean;
}) => {
  const key = skillKey(skill);
  return (
    <MenuCheckboxItem
      checked={chosen.includes(key)}
      onCheckedChange={(on) => onToggle(key, on)}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate">{skill.title}</span>
          {skill.enabled ? (
            <span className="ml-auto shrink-0 font-body-small text-muted-foreground">
              Default
            </span>
          ) : null}
        </span>
        {summary ? (
          <span className="line-clamp-1 font-body-small text-muted-foreground">
            {skill.summary}
          </span>
        ) : null}
      </span>
    </MenuCheckboxItem>
  );
};

/** The skills as this chat has them, read once for every chat. */
const useChatSkills = (thread: Thread) => {
  const skills = useSkills((s) => s.skills);
  const loaded = useSkills((s) => s.loaded);
  useEffect(() => {
    if (!useSkills.getState().loaded) {
      useSkills.getState().load();
    }
  }, []);
  const defaults = skills.filter((s) => s.enabled).map(skillKey);
  const chosen = chosenSkills(thread, skills);
  return {
    chosen,
    defaults,
    label: chosenLabel(chosenTitles(chosen, skills)),
    loaded,
    skills,
  };
};

type ChatSkills = ReturnType<typeof useChatSkills>;

/**
 * The menu's rows: the design skill and the project's own, each checked when this chat is told
 * it, "Default" beside the project's; No skills for a question or code; the settings last.
 */
const SkillItems = ({
  chat: { chosen, defaults, skills },
  thread,
}: {
  chat: ChatSkills;
  thread: Thread;
}) => {
  // What the chat had chosen as the menu opened: a skill checked under Other skills stays there
  // until the menu opens again, rather than leaving the list it was checked in.
  const [chosenAtOpen] = useState(chosen);
  // The design skill, the project's defaults and what this chat chose; the others a level down.
  const near = skills.filter(
    (s) =>
      s.source === "built-in" || s.enabled || chosenAtOpen.includes(skillKey(s))
  );
  const other = skills.filter((s) => !near.includes(s));
  const toggle = (key: string, on: boolean) =>
    setSkills(
      thread,
      on ? [...chosen, key] : chosen.filter((k) => k !== key),
      defaults
    );
  return (
    <>
      <MenuGroup>
        {near.map((skill) => (
          <SkillItem
            chosen={chosen}
            key={skillKey(skill)}
            onToggle={toggle}
            skill={skill}
          />
        ))}
        {/* The rest of the project's skills, off by default: one level down. */}
        {other.length > 0 ? (
          <MenuSub>
            <MenuSubTrigger>Other skills</MenuSubTrigger>
            <MenuSubContent className="max-h-96 w-72 overflow-y-auto">
              {other.map((skill) => (
                <SkillItem
                  chosen={chosen}
                  key={skillKey(skill)}
                  onToggle={toggle}
                  skill={skill}
                  summary
                />
              ))}
            </MenuSubContent>
          </MenuSub>
        ) : null}
      </MenuGroup>
      <MenuSeparator />
      <MenuCheckboxItem
        checked={chosen.length === 0}
        onCheckedChange={(on) => {
          if (on) {
            setSkills(thread, [], defaults);
          }
        }}
      >
        No skills
      </MenuCheckboxItem>
      <MenuSeparator />
      <MenuItem
        onSelect={() => useProject.getState().openSettings(true, "skills")}
      >
        Skill settings…
      </MenuItem>
    </>
  );
};

/** Skills in the model menu: which this chat is told, and the menu that changes them. */
export const SkillsSub = ({ thread }: { thread: Thread }) => {
  const chat = useChatSkills(thread);
  return chat.loaded ? (
    <MenuSub>
      <ValueSubTrigger name="Skills" value={chat.label} />
      <MenuSubContent className="w-72">
        <SkillItems chat={chat} thread={thread} />
      </MenuSubContent>
    </MenuSub>
  ) : null;
};

/**
 * In the composer's row, only in a chat told other skills than the project's: which, and the same
 * menu. The usual case is not said.
 */
export const ChangedSkills = ({ thread }: { thread: Thread }) => {
  const chat = useChatSkills(thread);
  if (
    thread.purpose === "implement" ||
    !chat.loaded ||
    sameSet(chat.chosen, chat.defaults)
  ) {
    return null;
  }
  const label = chat.chosen.length === 0 ? "No skills" : chat.label;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            aria-label={`Skills: ${label}, changed for this chat`}
            className={quietTrigger}
            variant="ghost"
          />
        }
      >
        <CutText className="min-w-0 truncate">{label}</CutText>
        <ChevronDown className="@max-sm:hidden size-3.5 shrink-0 opacity-70" />
      </MenuTrigger>
      <MenuContent align="start" className="w-72" side="top">
        <SkillItems chat={chat} thread={thread} />
      </MenuContent>
    </Menu>
  );
};
