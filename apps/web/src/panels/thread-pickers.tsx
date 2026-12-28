/**
 * The composer's model menu: the agent, its model, effort and options, and what it may do without
 * asking (its session mode, "Permissions"), as the agent offers them (ADR 0020), then the design skills it is
 * told and how much its design is reviewed.
 */
import {
  type ConfigOption,
  defaultChoice,
  isBusy,
  isEffortOption,
  isModelOption,
  isPersonaOption,
  namedChoices,
  type Thread,
  withNamedChoices,
} from "@ultrapaint/contracts/threads";
import { ChevronDown } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuTrigger,
} from "@/components/ui/menu";
import { SwitchMark } from "@/components/ui/switch";
import { AgentIcon } from "../components/agent-icon.tsx";
import { quietTrigger } from "../components/composer-style.ts";
import { CutText } from "../components/cut-text.tsx";
import { ValueSubTrigger } from "../components/value-sub-trigger.tsx";
import { useAgents } from "../state/agents.ts";
import { api } from "../state/connection.ts";
import { readiness, useMachineAgents } from "../state/machine-agents.ts";
import { reportError } from "../state/project.ts";
import { ReviewSub } from "./review-level.tsx";
import { SkillsSub } from "./thread-skills.tsx";

const ON_OFF = [
  ["on", "off"],
  ["true", "false"],
  ["enabled", "disabled"],
  ["yes", "no"],
];

/** The "on" value of an option that is really a switch (two values like on/off), else null. */
const switchOnValue = (option: ConfigOption): string | null => {
  if (option.type === "boolean") {
    return "true";
  }
  if (option.options.length !== 2) {
    return null;
  }
  for (const [on, off] of ON_OFF) {
    const on_ = option.options.find(
      (o) => o.value.toLowerCase() === on || o.name.toLowerCase() === on
    );
    const off_ = option.options.find(
      (o) => o.value.toLowerCase() === off || o.name.toLowerCase() === off
    );
    if (on_ && off_) {
      return on_.value;
    }
  }
  return null;
};

const setConfigOption = (threadId: string, optionId: string, value: string) =>
  api()
    .request("threads.setConfigOption", { optionId, threadId, value })
    .catch(reportError);

const currentName = (option: ConfigOption | undefined) =>
  option?.options.find((o) => o.value === option.currentValue)?.name;

const SwitchOptionItem = ({
  option,
  onValue,
  threadId,
}: {
  option: ConfigOption;
  onValue: string;
  threadId: string;
}) => {
  const checked = option.currentValue === onValue;
  const offValue =
    option.options.find((o) => o.value !== onValue)?.value ?? onValue;
  const onCheckedChange = (next: boolean) =>
    setConfigOption(threadId, option.id, next ? onValue : offValue);
  return (
    <MenuCheckboxItem
      checked={checked}
      className="pl-2 [&>[data-name=menu-item-mark]]:hidden"
      onCheckedChange={onCheckedChange}
    >
      {option.name}
      {/* The item is the control; the system Switch is only drawn in it. */}
      <SwitchMark checked={checked} className="ml-auto" />
    </MenuCheckboxItem>
  );
};

/**
 * A choice among an option's values, in a submenu. The agent's unnamed default is not offered:
 * the value it stands for carries a badge instead.
 */
const SelectOptionSub = ({
  option,
  threadId,
}: {
  option: ConfigOption;
  threadId: string;
}) => {
  const onValueChange = (value: unknown) =>
    setConfigOption(threadId, option.id, value as string);
  const fallback = defaultChoice(option);
  return (
    <MenuSub>
      <ValueSubTrigger name={option.name} value={currentName(option)} />
      <MenuSubContent className="max-h-80 min-w-52">
        <MenuRadioGroup
          onValueChange={onValueChange}
          value={option.currentValue}
        >
          {namedChoices(option).map((o) => (
            <MenuRadioItem key={o.value} value={o.value}>
              {o.name}
              {o.value === fallback ? (
                <span className="ml-auto pl-4 font-body-small text-muted-foreground">
                  Default
                </span>
              ) : null}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuSubContent>
    </MenuSub>
  );
};

/** The agent a thread's next prompt goes to, by its name. */
const AgentSub = ({ thread }: { thread: Thread }) => {
  const agents = useAgents((s) => s.agents);
  // Which are installed and signed in on this computer, where the shell can tell (Platform).
  const machine = useMachineAgents((s) => s.agents);
  useEffect(() => {
    useMachineAgents.getState().load().catch(reportError);
  }, []);
  const agent = agents.find((a) => a.id === thread.agentId);
  const busy = isBusy(thread.status);
  const onAgentChange = (agentId: unknown) => {
    if (agentId !== thread.agentId) {
      api()
        .request("threads.setAgent", {
          agentId: agentId as string,
          threadId: thread.id,
        })
        .catch(reportError);
    }
  };
  return (
    <MenuSub>
      <ValueSubTrigger name="Agent" value={agent?.name ?? thread.agentId} />
      <MenuSubContent className="min-w-52">
        <MenuGroup>
          <MenuRadioGroup onValueChange={onAgentChange} value={thread.agentId}>
            {agents.map((a) => (
              <MenuRadioItem
                closeOnSelect
                disabled={busy}
                key={a.id}
                value={a.id}
              >
                {a.name}
                {readiness(machine[a.id]) ? (
                  <span className="ml-auto pl-2 font-body-small text-muted-foreground">
                    {readiness(machine[a.id])}
                  </span>
                ) : null}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuSubContent>
    </MenuSub>
  );
};

/**
 * What the agent may do without asking: its session modes, each with what it lets the agent do. Changed on the live session when there is one, else for the next.
 */
const PermissionsSub = ({ thread }: { thread: Thread }) => {
  const modes = thread.modes ?? [];
  const current = modes.find((m) => m.id === thread.currentModeId);
  const onValueChange = (modeId: unknown) =>
    api()
      .request("threads.setMode", {
        modeId: modeId as string,
        threadId: thread.id,
      })
      .catch(reportError);
  return (
    <MenuSub>
      <ValueSubTrigger name="Permissions" value={current?.name} />
      <MenuSubContent className="w-72">
        <MenuRadioGroup
          onValueChange={onValueChange}
          value={thread.currentModeId ?? null}
        >
          {modes.map((m) => (
            <MenuRadioItem className="items-start" key={m.id} value={m.id}>
              <span className="flex min-w-0 flex-col py-0.5">
                <span>{m.name}</span>
                {m.description ? (
                  <span className="whitespace-normal text-pretty font-body-small text-muted-foreground">
                    {m.description}
                  </span>
                ) : null}
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuSubContent>
    </MenuSub>
  );
};

/**
 * Agent, model, effort, permissions and the agent's other options in one menu below the prompt,
 * beside Send; its switches below a divider, the skills and the review below another. The trigger names the model and effort, led by the
 * agent's mark; the permission mode is the menu's to show.
 * Before the thread's session exists the options are the ones the agent offered last time, applied
 * when it starts.
 */
export const ModelPicker = ({ thread }: { thread: Thread }) => {
  const agents = useAgents((s) => s.agents);
  const agent = agents.find((a) => a.id === thread.agentId);
  const modes = thread.modes ?? [];
  const hasModes = modes.length > 0;
  // The agent's unnamed default is never shown: the thread starts on the first model it names.
  // A mode offered as an option too is Permissions' to show; Claude Code's persona is never shown.
  const options = withNamedChoices(thread.configOptions ?? []).filter(
    (o) =>
      !(
        (hasModes && o.category === "mode") ||
        isPersonaOption(thread.agentId, o)
      )
  );
  const model = options.find(isModelOption);
  const effort = options.find(isEffortOption);
  const switches = options.flatMap((o) => {
    const onValue = switchOnValue(o);
    return onValue ? [{ onValue, option: o }] : [];
  });
  const selects = options.filter(
    (o) => !(switchOnValue(o) || isModelOption(o) || o === effort)
  );
  const effortName =
    effort && !switchOnValue(effort) ? currentName(effort) : null;
  const agentName = agent?.name ?? thread.agentId;
  const modelName = model ? currentName(model) : undefined;
  const mode = modes.find((m) => m.id === thread.currentModeId);
  const label = [
    modelName ? `${agentName}, ${modelName}` : agentName,
    effortName,
    mode ? `permissions: ${mode.name}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            aria-label={`Agent and model: ${label}`}
            className={quietTrigger}
            variant="ghost"
          />
        }
      >
        {/* The agent's mark leads, as nothing else in the chat names it (ADR 0019). */}
        <AgentIcon agentId={thread.agentId} className="size-3.5 shrink-0" />
        {/* The value is read first, in the foreground; what qualifies it stays muted. */}
        <CutText className="min-w-0 truncate text-foreground">
          {modelName ?? agentName}
        </CutText>
        {effortName ? (
          // The menu names it; a narrow composer keeps the model and the review legible.
          <span className="@max-sm:hidden shrink-0 opacity-70">
            {effortName}
          </span>
        ) : null}
        <ChevronDown className="size-3.5 shrink-0 opacity-70" />
      </MenuTrigger>
      <MenuContent align="end" className="w-60" side="top">
        <MenuGroup>
          <AgentSub thread={thread} />
          {model ? (
            <SelectOptionSub option={model} threadId={thread.id} />
          ) : null}
          {effort && !switchOnValue(effort) ? (
            <SelectOptionSub option={effort} threadId={thread.id} />
          ) : null}
          {hasModes ? <PermissionsSub thread={thread} /> : null}
          {selects.map((o) => (
            <SelectOptionSub key={o.id} option={o} threadId={thread.id} />
          ))}
        </MenuGroup>
        {switches.length > 0 && (
          <>
            <MenuSeparator />
            <MenuGroup>
              {switches.map(({ option, onValue }) => (
                <SwitchOptionItem
                  key={option.id}
                  onValue={onValue}
                  option={option}
                  threadId={thread.id}
                />
              ))}
            </MenuGroup>
          </>
        )}
        {/* A thread that writes the code is told no design skill and reviewed by no one. */}
        {thread.purpose === "implement" ? null : (
          <>
            <MenuSeparator />
            <MenuGroup>
              <SkillsSub thread={thread} />
              <ReviewSub thread={thread} />
            </MenuGroup>
          </>
        )}
      </MenuContent>
    </Menu>
  );
};
