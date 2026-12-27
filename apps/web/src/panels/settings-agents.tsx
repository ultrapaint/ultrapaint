/**
 * The settings of the agents: the MCP connection they reach the editor by, the skills they are
 * given, the key that sends a prompt, and what a new chat starts with.
 */

import {
  OUTSIDE_AGENTS,
  type OutsideAgent,
  type OutsideAgentConnected,
  type OutsideAgentLine,
  type OutsideAgents,
  outsideLine,
} from "@ultrapaint/contracts/outside-agents";
import { cannotRun } from "@ultrapaint/contracts/shell-bridge";
import {
  type DesignSkillChoice,
  type DesignSkillCopy,
  designSkillFolder,
  installFolderOf,
  SKILL_INSTALL_COMMAND,
  type Skill,
  type SkillInstallFolder,
  type SkillsBriefing,
  type SkillsConfig,
} from "@ultrapaint/contracts/skills";
import {
  type AgentConfig,
  type AgentOptions,
  type ChatDefaults,
  type FollowUp,
  isEffortOption,
  isModelOption,
  type McpConnection,
  namedChoices,
  startingMode,
  withNamedChoices,
} from "@ultrapaint/contracts/threads";
import { Check, Copy, Ellipsis } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button, ButtonLabel } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { AgentIcon } from "../components/agent-icon.tsx";
import { CutPath } from "../components/cut-path.tsx";
import { CutText } from "../components/cut-text.tsx";
import { IconButton } from "../components/icon-button.tsx";
import { Markdown } from "../components/markdown.tsx";
import { Segmented } from "../components/segmented.tsx";
import { OptionSelect } from "../components/ui/select.tsx";
import { CHAT_GROUPINGS, type ChatGrouping } from "../lib/chat-groups.ts";
import { chordLabel, isMac } from "../lib/keys.ts";
import { devCheckout } from "../lib/ultrapaint-dev.ts";
import {
  type AgentSetup,
  type InstalledCommand,
  type PlatformAgent,
  platform,
} from "../platform.ts";
import { useAgents } from "../state/agents.ts";
import { api } from "../state/connection.ts";
import {
  readiness,
  signIn,
  useMachineAgents,
} from "../state/machine-agents.ts";
import { DEFAULT_PREFERENCES, usePreferences } from "../state/preferences.ts";
import { reportError } from "../state/project.ts";
import { alternateChord, type SendKey, useSendKey } from "../state/send-key.ts";
import { useSkills } from "../state/skills.ts";
import { useUnsent } from "../state/unsent-forms.ts";
import { AgentTrouble } from "./agent-trouble.tsx";
import { Group, Row, RowMessage, rowField, Status } from "./settings-group.tsx";

/** A folder skill's file, shown as its folder. */
const SKILL_FILE_RE = /\/SKILL\.md$/;

const skillsBriefings = [
  { label: "Core", value: "router" },
  { label: "Whole", value: "full" },
  { label: "Summaries", value: "summaries" },
];

/** What a design thread is told, for each way of telling the skills. */
const briefingDescriptions: Record<SkillsBriefing, string> = {
  full: "About 145,000 characters up front.",
  router: "About 22,000 characters up front; references are read as needed.",
  summaries: "The least up front; a skill is read whole before its work.",
};

/** The settings' skills with one changed, absent when they say only what is the default. */
export const skillsWith = (
  config: SkillsConfig | undefined,
  change: SkillsConfig
): SkillsConfig | undefined => {
  const { briefing, designSkill, disabled, enabled } = { ...config, ...change };
  const next = {
    ...(briefing === undefined || briefing === "router" ? {} : { briefing }),
    ...(designSkill === "project" ? { designSkill } : {}),
    ...(disabled && disabled.length > 0 ? { disabled } : {}),
    ...(enabled && enabled.length > 0 ? { enabled } : {}),
  };
  return Object.keys(next).length === 0 ? undefined : next;
};

/**
 * Whether a skill is on in the settings being edited: the design skill unless turned off, a
 * project's once turned on. Read from the form, so a switch moves as it is pressed.
 */
export const skillOn = (
  config: SkillsConfig | undefined,
  skill: Pick<Skill, "aliases" | "file" | "name" | "source">
) =>
  skill.source === "built-in"
    ? !(config?.disabled ?? []).includes(skill.name)
    : (config?.enabled ?? []).some((f) => namesSkill(skill, f));

/** Whether a project skill's file in the settings is this skill's, by its own path or an alias. */
const namesSkill = (
  skill: Pick<Skill, "aliases" | "file" | "name">,
  file: string
) =>
  file === (skill.file ?? skill.name) || (skill.aliases ?? []).includes(file);

/**
 * The skills with one turned on or off: the design skill by its name, a project's by its file,
 * its aliases dropped either way.
 */
export const skillToggled = (
  config: SkillsConfig | undefined,
  skill: Pick<Skill, "aliases" | "file" | "name" | "source">,
  on: boolean
): SkillsConfig | undefined => {
  if (skill.source === "built-in") {
    const others = (config?.disabled ?? []).filter((n) => n !== skill.name);
    return skillsWith(config, {
      disabled: on ? others : [...others, skill.name],
    });
  }
  const file = skill.file ?? skill.name;
  const others = (config?.enabled ?? []).filter((f) => !namesSkill(skill, f));
  return skillsWith(config, { enabled: on ? [...others, file] : others });
};

const sendKeys = [
  { label: "Enter", value: "enter" },
  { label: isMac ? "⌘ Enter" : "Ctrl+Enter", value: "modEnter" },
];

/** A command to copy, on one line that scrolls. */
export const CopyLine = ({
  action,
  command,
  label,
}: {
  /** What the row does with the line itself, after it: Connect. */
  action?: ReactNode;
  command: string;
  label: string;
}) => {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard
      .writeText(command)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(reportError);
  };
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-1 rounded-md bg-muted py-0.5 pr-0.5 pl-2">
        <code className="min-w-0 flex-1 select-text overflow-x-auto whitespace-pre py-1 font-code">
          {command}
        </code>
        <IconButton
          onClick={copy}
          size="icon-sm"
          tooltip={copied ? "Copied" : `Copy the ${label} command`}
        >
          {copied ? <Check /> : <Copy />}
        </IconButton>
      </div>
      {action}
    </div>
  );
};

/** The command's folder is missing from the PATH agents get. */
const NotOnPath = () => (
  <RowMessage kind="notice">
    Its folder isn’t on your PATH yet: add it, then start the agent again.
  </RowMessage>
);

/**
 * Ultrapaint Dev's command row: the command on the PATH runs the release, and Ultrapaint Dev
 * never writes over it (ADR 0005), but says where it is and what is wrong with it, as the release
 * does.
 */
const DevCommandRow = ({
  installed,
}: {
  installed: InstalledCommand | null;
}) => (
  <Row
    description={
      installed ? (
        <span className="break-all">{installed.path}</span>
      ) : (
        "Ultrapaint Dev leaves the command to the installed Ultrapaint."
      )
    }
    message={installed && !installed.onPath ? <NotOnPath /> : null}
    setting="command"
    title="Command line"
  >
    {installed ? (
      <Status tone={installed.onPath ? "success" : "warning"}>
        {installed.onPath ? "Installed" : "Not on your PATH"}
      </Status>
    ) : null}
  </Row>
);

/**
 * Whether the `ultrapaint` command the lines start is on this computer, where the shell can tell
 * (the desktop app), with the way to install it when it is not (ADR 0003).
 */
export const CommandRow = () => {
  const { command } = platform();
  const [installed, setInstalled] = useState<InstalledCommand | null>();
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    command?.installed().then(setInstalled).catch(reportError);
  }, [command]);
  if (!command || installed === undefined) {
    return null;
  }
  const install = () => {
    setProblem(null);
    return command
      .install()
      .then(setInstalled, (error: unknown) =>
        setProblem(error instanceof Error ? error.message : String(error))
      );
  };
  const installButton = (label: string) => (
    <Button
      onClick={install}
      pendingAnnouncement="Installing"
      variant="outline"
    >
      <ButtonLabel pending="Installing…">{label}</ButtonLabel>
    </Button>
  );
  if (devCheckout()) {
    return <DevCommandRow installed={installed} />;
  }
  let description: ReactNode;
  let control: ReactNode;
  let message: ReactNode = problem ? (
    <RowMessage kind="error">
      <p>Couldn’t install the command: {problem}</p>
    </RowMessage>
  ) : null;
  if (installed) {
    description = <span className="break-all">{installed.path}</span>;
    if (!installed.onPath) {
      control = <Status tone="warning">Not on your PATH</Status>;
      message = <NotOnPath />;
    } else if (installed.ours && !installed.shipped) {
      control = (
        <div className="flex items-center gap-3">
          <Status tone="success">Installed</Status>
          {installButton("Install again")}
        </div>
      );
    } else {
      control = (
        <Status tone="success">
          {installed.shipped ? "Installed, linked to this app" : "Installed"}
        </Status>
      );
    }
  } else {
    description =
      "The lines above start it; this computer doesn’t have it yet.";
    control = installButton("Install");
  }
  return (
    <Row
      description={description}
      message={message}
      setting="command"
      title="Command line"
    >
      {control}
    </Row>
  );
};

/** What a failed request said. */
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * One outside agent's row (ADR 0003): its own line to copy, and Connect beside it, which runs
 * that line on the machine the server runs on; Connected once the agent itself lists Ultrapaint.
 * Nothing asks to confirm: the click is the consent, and there is no Disconnect.
 */
const OutsideAgentRow = ({
  agent,
  commandOnPath,
  line,
  onAsk,
  onConnected,
}: {
  agent: OutsideAgent;
  commandOnPath: boolean;
  line: OutsideAgentLine;
  /** Asks the agents again. */
  onAsk: () => void;
  onConnected: (connected: OutsideAgentConnected) => void;
}) => {
  const [problem, setProblem] = useState<string | null>(null);
  const connect = () => {
    setProblem(null);
    return api()
      .request("mcp.connectAgent", { agentId: line.id })
      .then(onConnected, (error: unknown) => setProblem(messageOf(error)));
  };
  let action: ReactNode = null;
  if (agent.status === "connected") {
    action = (
      <span className="inline-flex shrink-0 items-center gap-1.5 font-body-small">
        <Check className="size-3.5 text-success" />
        Connected
      </span>
    );
  } else if (agent.status !== "not-installed") {
    action = (
      <Button
        className="shrink-0"
        onClick={connect}
        pendingAnnouncement="Connecting"
        variant="outline"
      >
        <ButtonLabel pending="Connecting…">Connect</ButtonLabel>
      </Button>
    );
  }
  let message: ReactNode = null;
  if (problem) {
    message = (
      <RowMessage kind="error">
        <p>
          Couldn’t connect {line.name}: {problem}
        </p>
      </RowMessage>
    );
  } else if (agent.status === "not-installed") {
    message = (
      <RowMessage kind="notice">
        {line.name} isn’t installed.{" "}
        <a
          className="underline underline-offset-3 hover:text-foreground"
          href={agent.install}
          rel="noreferrer"
          target="_blank"
        >
          Install {line.name}
        </a>
        , then open Connections again.
      </RowMessage>
    );
  } else if (agent.status === "unanswered") {
    message = (
      <AgentTrouble details={agent.message} onRetry={onAsk}>
        {line.name} didn’t say whether it is connected.
      </AgentTrouble>
    );
  } else if (agent.status === "connected" && !commandOnPath) {
    message = (
      <RowMessage kind="notice">
        {line.name} can’t start Ultrapaint until the{" "}
        <code className="font-code">ultrapaint</code> command is on your PATH.
        {platform().command ? " Command line, below, installs it." : null}
      </RowMessage>
    );
  }
  return (
    <div data-outside-agent={line.name}>
      <Row layout="field" message={message} title={line.name}>
        <CopyLine
          action={action}
          command={outsideLine(line)}
          label={line.name}
        />
      </Row>
    </div>
  );
};

/**
 * The outside agents' rows: where each stands, asked of the agent itself each time the section
 * opens, and kept as each Connect answers.
 */
const OutsideAgentsGroup = () => {
  const [state, setState] = useState<OutsideAgents | null>(null);
  const ask = () => {
    api()
      .request("mcp.outsideAgents", undefined)
      .then(setState)
      .catch(reportError);
  };
  useEffect(ask, []);
  const connected = ({ agent, commandOnPath }: OutsideAgentConnected) =>
    setState((current) =>
      current
        ? {
            agents: current.agents.map((a) => (a.id === agent.id ? agent : a)),
            commandOnPath,
          }
        : current
    );
  return (
    <section data-setting="mcp">
      <Group
        message={
          <p className="max-w-md text-pretty px-4 font-body-small text-muted-foreground">
            If an agent reaches Ultrapaint through a hub, leave its row as it
            is: the hub connects it already.
          </p>
        }
        note="A connected agent designs in the project of the folder it works in."
        title="Agents outside the editor"
      >
        {OUTSIDE_AGENTS.map((line) => {
          const agent = state?.agents.find((a) => a.id === line.id);
          return agent ? (
            <OutsideAgentRow
              agent={agent}
              commandOnPath={state?.commandOnPath ?? true}
              key={line.id}
              line={line}
              onAsk={ask}
              onConnected={connected}
            />
          ) : (
            <div data-outside-agent={line.name} key={line.id}>
              <Row layout="field" title={line.name}>
                <CopyLine command={outsideLine(line)} label={line.name} />
              </Row>
            </div>
          );
        })}
      </Group>
    </section>
  );
};

/** The agents outside the editor and the command they start, unless the server offers no MCP. */
export const McpConnectionGroup = () => {
  const [connection, setConnection] = useState<McpConnection | null>(null);
  useEffect(() => {
    api()
      .request("mcp.connection", undefined)
      .then(setConnection)
      .catch(reportError);
  }, []);
  if (!connection?.enabled) {
    return null;
  }
  return (
    <>
      <OutsideAgentsGroup />
      {platform().command ? (
        <Group>
          <CommandRow />
        </Group>
      ) : null}
    </>
  );
};

/** One skill: on or off, what it says, and the release it is when it says one (the design skill's). */
const SkillRow = ({
  enabled,
  onToggle,
  skill,
}: {
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  skill: Skill;
}) => {
  const [shown, setShown] = useState(false);
  const id = `settings-skill-${skill.name}`;
  return (
    <Row
      description={
        <>
          <CutText className="line-clamp-2">{skill.summary}</CutText>
          {skill.file ? (
            <CutPath
              className="mt-0.5"
              path={skill.file.replace(SKILL_FILE_RE, "")}
            />
          ) : null}
          {shown ? (
            <div className="mt-2 max-h-96 overflow-y-auto rounded-md bg-muted p-3 font-body text-foreground">
              <Markdown>{skill.text}</Markdown>
            </div>
          ) : null}
        </>
      }
      htmlFor={id}
      title={
        skill.version ? (
          <>
            {skill.title}
            <span className="ml-1.5 font-body-small text-muted-foreground tabular-nums">
              v{skill.version}
            </span>
          </>
        ) : (
          skill.title
        )
      }
    >
      <div className="flex items-center gap-1">
        <Button onClick={() => setShown((v) => !v)} size="sm" variant="ghost">
          {shown ? "Hide" : "Read"}
        </Button>
        <Switch
          aria-label={skill.title}
          checked={enabled}
          className="ml-2"
          id={id}
          onCheckedChange={onToggle}
        />
      </div>
    </Row>
  );
};

/** The items of a list in a sentence, each as `mark` writes it: a, b and c. */
const inSentence = (
  items: readonly string[],
  mark: (item: string) => string = (item) => item
) =>
  items
    .map((item, i) => `${listJoin(i, items.length) ?? ""}${mark(item)}`)
    .join("");

/**
 * Saves Ultrapaint's skill into the repository (`skills.install`), replacing a copy there: whether
 * it is saving, and why the last save failed.
 */
const useSkillSave = () => {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const save = (into: SkillInstallFolder) => {
    setSaving(true);
    setProblem(null);
    api()
      .request("skills.install", { into })
      .then((folder) => toast.success(`Saved Ultrapaint’s skill in ${folder}`))
      .catch((error: Error) =>
        setProblem(`Couldn’t save the skill (${error.message}). Try again.`)
      )
      .finally(() => setSaving(false));
  };
  return { problem, save, saving };
};

/** A notice of the copy's, and whether it offers to save Ultrapaint's over the copy. */
interface CopyNote {
  readonly save: boolean;
  readonly text: string;
}

/**
 * What a chosen copy of the design skill says in Settings: that chats get Ultrapaint's when it is
 * gone or can't be read, else what of it Ultrapaint can't use, in one notice.
 */
const chosenCopyNotes = (copy: DesignSkillCopy | undefined): CopyNote[] => {
  if (!copy) {
    return [
      {
        save: false,
        text: "This project has no copy of the design skill now, so chats get Ultrapaint’s.",
      },
    ];
  }
  if (copy.unreadable) {
    return [
      {
        save: true,
        text: `This project’s copy can’t be read, so chats get Ultrapaint’s. Fix ${copy.unreadable}, or save Ultrapaint’s over the copy.`,
      },
    ];
  }
  const unsupported =
    copy.unsupported.length > 0
      ? `Ultrapaint gives chats nothing for ${inSentence(copy.unsupported, (name) => `“${name}”`)}, which this copy names.`
      : null;
  const missing =
    copy.missing.length > 0
      ? `This copy has no ${inSentence(copy.missing)}, which reviews read: they go on without ${copy.missing.length === 1 ? "it" : "them"}.`
      : null;
  const said = [unsupported, missing].filter((note) => note !== null);
  return said.length > 0 ? [{ save: false, text: said.join(" ") }] : [];
};

/**
 * Whose design skill the project's chats are told (ADR 0022): Ultrapaint's, or the copy the
 * project keeps, which says its version. Shown only while the project keeps one, or still chooses
 * it: where the copy is not Ultrapaint's release Ultrapaint's can be saved over it, and a chosen
 * copy says what of it Ultrapaint can't use, or that chats get Ultrapaint's when it can't be read
 * or is gone.
 */
const CopyUsedRow = ({
  choice,
  copy,
  onChange,
  version,
}: {
  choice: DesignSkillChoice;
  copy: DesignSkillCopy | undefined;
  onChange: (choice: DesignSkillChoice) => void;
  /** Ultrapaint's own release. */
  version: string | undefined;
}) => {
  const { problem, save, saving } = useSkillSave();
  const into = copy ? installFolderOf(copy.folder) : undefined;
  const chosen = choice === "project";
  // A copy that says no version is not Ultrapaint's release either.
  const differs =
    copy !== undefined &&
    copy.unreadable === undefined &&
    version !== undefined &&
    copy.version !== version;
  const notes = [
    ...(differs ? [{ save: true, text: `Ultrapaint’s is v${version}.` }] : []),
    ...(chosen ? chosenCopyNotes(copy) : []),
  ];
  const saveButton = into ? (
    <Button
      disabled={saving}
      onClick={() => save(into)}
      size="sm"
      variant="outline"
    >
      {saving ? <Spinner /> : null}
      {`Save Ultrapaint’s in ${into}`}
    </Button>
  ) : null;
  const messages = [
    problem ? (
      <RowMessage key="problem" kind="error">
        {problem}
      </RowMessage>
    ) : null,
    ...notes.map((note) => (
      <RowMessage key={note.text} kind="notice">
        {note.save && saveButton ? (
          <div className="flex flex-col items-start gap-2">
            <p>{note.text}</p>
            {saveButton}
          </div>
        ) : (
          note.text
        )}
      </RowMessage>
    )),
  ].filter(Boolean);
  // A copy gone says so in its notice only.
  const where = copy ? (
    <>
      This project’s is
      {copy.version ? ` v${copy.version},` : ""} in{" "}
      <span className="text-foreground">{copy.folder}</span>
      {copy.version || copy.unreadable ? "" : ", with no version"}.
    </>
  ) : undefined;
  return (
    <Row
      description={where}
      message={messages.length > 0 ? messages : null}
      onReset={chosen ? () => onChange("ultrapaint") : undefined}
      setting="skills-copy-used"
      title="Copy used"
    >
      <Segmented<DesignSkillChoice>
        aria-label="Copy used"
        onChange={onChange}
        options={[
          { label: "Ultrapaint’s", value: "ultrapaint" },
          { label: "This project’s", value: "project" },
        ]}
        value={choice}
      />
    </Row>
  );
};

/**
 * The design skills every agent is told before it designs: the tool's design skill, or the
 * project's copy of it, and the project's own files beside it; any is turned off here.
 */
export const SkillsGroup = ({
  config,
  message,
  onChange,
}: {
  config: SkillsConfig | undefined;
  /** Why a change wasn't saved. */
  message?: ReactNode;
  onChange: (config: SkillsConfig | undefined) => void;
}) => {
  const loaded = useSkills((s) => s.loaded);
  const skills = useSkills((s) => s.skills);
  const copy = useSkills((s) => s.copy);
  useEffect(() => {
    if (!loaded) {
      useSkills.getState().load();
    }
  }, [loaded]);
  const shipped = skills.filter((s) => s.source === "built-in");
  const own = skills.filter((s) => s.source === "project");
  const briefing = config?.briefing ?? "router";
  const choice = config?.designSkill ?? "ultrapaint";
  const designOn = shipped.some((skill) => skillOn(config, skill));
  const row = (skill: Skill) => (
    <SkillRow
      enabled={skillOn(config, skill)}
      key={skill.file ?? skill.name}
      onToggle={(on) => onChange(skillToggled(config, skill, on))}
      skill={skill}
    />
  );
  return (
    <>
      <section data-setting="skills">
        <Group
          message={message}
          note="Told to every chat before it designs."
          title="Design skill"
        >
          {shipped.map(row)}
          {designOn && (copy || choice === "project") ? (
            <CopyUsedRow
              choice={choice}
              copy={copy}
              onChange={(value) =>
                onChange(skillsWith(config, { designSkill: value }))
              }
              version={shipped[0]?.version}
            />
          ) : null}
          <Row
            description={briefingDescriptions[briefing]}
            onReset={
              briefing === "router"
                ? undefined
                : () => onChange(skillsWith(config, { briefing: "router" }))
            }
            setting="skills-sent-as"
            title="Sent as"
          >
            <Segmented<SkillsBriefing>
              aria-label="Sent as"
              onChange={(value) =>
                onChange(skillsWith(config, { briefing: value }))
              }
              options={skillsBriefings.map((b) => ({
                label: b.label,
                value: b.value as SkillsBriefing,
              }))}
              value={briefing}
            />
          </Row>
        </Group>
      </section>
      <section data-setting="project-skills">
        <Group
          note="One turned on is told to every new chat, after Ultrapaint’s."
          title="In this project"
        >
          {own.length > 0 ? (
            own.map(row)
          ) : (
            <div className="flex flex-col gap-0.5 px-4 py-3">
              <span className="font-body">No other skills yet</span>
              <span className="text-pretty font-body-small text-muted-foreground">
                A skill is a folder with a{" "}
                <span className="text-foreground">SKILL.md</span> in{" "}
                <span className="text-foreground">.claude/skills</span>,{" "}
                <span className="text-foreground">.agents/skills</span> or{" "}
                <span className="text-foreground">skills</span>.
              </span>
            </div>
          )}
        </Group>
      </section>
      <InstallSkillGroup />
    </>
  );
};

/** What goes before the `i`th of `count` things in a sentence: "a, b and c". */
const listJoin = (i: number, count: number) => {
  if (i === 0) {
    return null;
  }
  return i === count - 1 ? " and " : ", ";
};

const INSTALL_INTO: readonly { into: SkillInstallFolder; label: string }[] = [
  { into: ".claude/skills", label: "For Claude Code" },
  { into: ".agents/skills", label: "For other agents" },
];

/**
 * Ultrapaint's skill for agents outside the tool (ADR 0022): installed with the open skills
 * installer, or saved into this repository, where a copy already there is said and replaced.
 */
const InstallSkillGroup = () => {
  const installed = useSkills((s) => s.installed);
  const { problem, save, saving } = useSkillSave();
  return (
    <section data-setting="install-skill">
      <Group title="Use it outside Ultrapaint">
        <Row layout="field" title="Install">
          <CopyLine command={SKILL_INSTALL_COMMAND} label="install" />
        </Row>
        <Row
          description={
            installed.length > 0 ? (
              <>
                Saved in{" "}
                {installed.map((folder, i) => (
                  <span key={folder}>
                    {listJoin(i, installed.length)}
                    <span className="text-foreground">{folder}</span>
                  </span>
                ))}
                . Saving again brings it up to date.
              </>
            ) : (
              "A copy your team’s agents read, committed with the code."
            )
          }
          message={
            problem ? <RowMessage kind="error">{problem}</RowMessage> : null
          }
          title="Save in this repository"
        >
          <Menu>
            <MenuTrigger
              render={<Button disabled={saving} variant="outline" />}
            >
              {saving ? <Spinner /> : null}
              {saving ? "Saving…" : "Save…"}
            </MenuTrigger>
            <MenuContent align="end">
              {INSTALL_INTO.map(({ into, label }) => (
                <MenuItem key={into} onSelect={() => save(into)}>
                  <span className="flex flex-col">
                    <span>{label}</span>
                    <span className="font-body-small text-muted-foreground">
                      {designSkillFolder(into)}
                    </span>
                  </span>
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
        </Row>
      </Group>
    </section>
  );
};

/**
 * How the chat list groups its chats (ADR 0019): the person's, in every project, kept in their
 * profile with the theme.
 */
export const ChatGroupingRow = () => {
  const value = usePreferences((s) => s.chatGrouping);
  const pick = (next: string) =>
    usePreferences.getState().set("chatGrouping", next as ChatGrouping);
  return (
    <Row
      htmlFor="settings-chat-grouping"
      onReset={
        value === DEFAULT_PREFERENCES.chatGrouping
          ? undefined
          : () => pick(DEFAULT_PREFERENCES.chatGrouping)
      }
      setting="chat-grouping"
      title="Group chats"
    >
      <OptionSelect
        className={rowField}
        id="settings-chat-grouping"
        onChange={pick}
        options={CHAT_GROUPINGS}
        value={value}
      />
    </Row>
  );
};

/** Kept in this browser rather than the settings file, so it applies at once and to every project. */
export const SendKeyRow = () => {
  const sendKey = useSendKey((s) => s.sendKey);
  const setSendKey = useSendKey((s) => s.setSendKey);
  return (
    <Row
      description={
        sendKey === "enter"
          ? "Shift+Enter starts a new line."
          : "Enter starts a new line."
      }
      onReset={sendKey === "enter" ? undefined : () => setSendKey("enter")}
      setting="send-key"
      title="Send key"
    >
      <Segmented<SendKey>
        aria-label="Send key"
        onChange={setSendKey}
        options={sendKeys.map((k) => ({
          label: k.label,
          value: k.value as SendKey,
        }))}
        value={sendKey}
      />
    </Row>
  );
};

/**
 * What the send key does while the agent works (ADR 0019): sends the prompt into its turn, or
 * queues it for the turn's end; the other chord does the other. Kept in this browser beside the
 * send key.
 */
export const FollowUpRow = () => {
  const followUp = useSendKey((s) => s.followUp);
  const setFollowUp = useSendKey((s) => s.setFollowUp);
  const sendKey = useSendKey((s) => s.sendKey);
  const other = chordLabel(alternateChord(sendKey));
  return (
    <Row
      description={
        followUp === "steer"
          ? `The agent reads it after its current step. ${other} queues it instead.`
          : `It waits for the agent to finish. ${other} sends it now instead.`
      }
      onReset={followUp === "steer" ? undefined : () => setFollowUp("steer")}
      setting="follow-up"
      title="While the agent works"
    >
      <Segmented<FollowUp>
        aria-label="While the agent works"
        onChange={setFollowUp}
        options={[
          { label: "Send now", value: "steer" },
          { label: "Queue", value: "queue" },
        ]}
        value={followUp}
      />
    </Row>
  );
};

/**
 * The agent, model, effort and permissions a new chat starts with (ADR 0020), for this project on
 * this computer: the agents and their sign-ins are the machine's. Saved as soon as it is picked;
 * a chat can still change each in its model menu. Another agent starts from its own defaults.
 */
export const ChatDefaultsGroup = () => {
  const agents = useAgents((s) => s.agents);
  // Which are installed and signed in on this computer, where the shell can tell (Platform).
  const machine = useMachineAgents((s) => s.agents);
  const [known, setKnown] = useState<readonly AgentOptions[]>([]);
  const [defaults, setDefaults] = useState<ChatDefaults | null>(null);
  /** The defaults the server holds: what a save that fails goes back to. */
  const stored = useRef<ChatDefaults | null>(null);
  /** Why the chosen agent could not list its models, once it has been asked. */
  const [unlisted, setUnlisted] = useState<Record<string, string>>({});
  // The agents are the chat's list; what each offers and the defaults are this form's own.
  useEffect(() => {
    useAgents.getState().load();
    Promise.all([
      api().request("agents.options", undefined),
      api().request("chat.defaults", undefined),
    ])
      .then(([options, read]) => {
        setKnown(options);
        stored.current = read;
        setDefaults(read);
      })
      .catch(reportError);
  }, []);
  const agent = agents.find((a) => a.id === defaults?.agentId) ?? agents[0];
  const agentId = agent?.id ?? "";
  const problem = unlisted[agentId];
  const asked =
    !defaults ||
    problem !== undefined ||
    known.some((k) => k.agentId === agentId);
  // An agent never run here is asked now; the server shares the answer with its own asking.
  useEffect(() => {
    if (asked || !agentId) {
      return;
    }
    let live = true;
    api()
      .request("agents.discover", { agentId })
      .then((options) => {
        if (live) {
          setKnown((k) => [...k.filter((x) => x.agentId !== agentId), options]);
        }
      })
      .catch((error: { message?: string }) => {
        if (live) {
          setUnlisted((u) => ({
            ...u,
            [agentId]: error.message ?? String(error),
          }));
        }
      });
    return () => {
      live = false;
    };
  }, [agentId, asked]);
  if (!defaults || agents.length === 0) {
    return null;
  }
  const listed = known.find((k) => k.agentId === agentId);
  const modelOption = listed?.configOptions.find(isModelOption);
  const models = modelOption ? namedChoices(modelOption) : [];
  // The agent's unnamed default stands for the value it names, as the composer shows it.
  const effortOption = withNamedChoices(listed?.configOptions ?? []).find(
    isEffortOption
  );
  const efforts = effortOption ? namedChoices(effortOption) : [];
  const modes = listed?.modes ?? [];
  const save = (next: ChatDefaults) => {
    setDefaults(next);
    api()
      .request("chat.setDefaults", next)
      .then(() => {
        stored.current = next;
      })
      .catch((error: unknown) => {
        // The server kept what it had: the form shows that again, unless picked anew since.
        setDefaults((now) => (now === next ? stored.current : now));
        reportError(error);
      });
  };
  // Another agent's models, efforts and modes are its own: they start from its defaults.
  const onAgent = (id: string) => save({ agentId: id });
  let modelDescription: string | undefined;
  if (!listed && problem === undefined) {
    modelDescription = "Asking the agent for its models…";
  } else if (listed && models.length === 0) {
    modelDescription = "This agent has one model.";
  }
  const kept = { ...defaults, agentId };
  const effort = defaults.effort ?? effortOption?.currentValue ?? null;
  const modeId =
    defaults.modeId ?? startingMode(modes, listed?.currentModeId) ?? null;
  const mode = modes.find((m) => m.id === modeId);
  return (
    <Group
      note="Each chat can change these in its model menu."
      title="New chats"
    >
      <Row htmlFor="settings-chat-agent" setting="chat-agent" title="Agent">
        <OptionSelect
          className={rowField}
          id="settings-chat-agent"
          onChange={onAgent}
          options={agents.map((a) => {
            const word = readiness(machine[a.id]);
            return {
              ...(word === null ? {} : { description: word }),
              label: a.name,
              preview: <AgentIcon agentId={a.id} className="size-4" />,
              value: a.id,
            };
          })}
          value={agentId}
        />
      </Row>
      <Row
        description={modelDescription}
        htmlFor="settings-chat-model"
        message={
          problem === undefined || listed ? null : (
            <AgentTrouble
              details={problem}
              hint={agent?.authHint}
              onRetry={() =>
                setUnlisted(({ [agentId]: _, ...others }) => others)
              }
            >
              {agent?.name} didn’t list its models.
            </AgentTrouble>
          )
        }
        setting="chat-model"
        title="Model"
      >
        <OptionSelect
          className={rowField}
          disabled={models.length === 0}
          id="settings-chat-model"
          onChange={(model) => save({ ...kept, model })}
          options={models.map((m) => ({ label: m.name, value: m.value }))}
          // Unset, a thread starts with the first model the agent names.
          value={defaults.model ?? models[0]?.value ?? null}
        />
      </Row>
      {efforts.length > 0 ? (
        <Row setting="chat-effort" title="Effort">
          <Segmented
            aria-label="Effort"
            className="@xl:w-auto"
            onChange={(value) => save({ ...kept, effort: value })}
            options={efforts.map((e) => ({
              label: effortWord(e.name),
              value: e.value,
            }))}
            value={effort}
          />
        </Row>
      ) : null}
      {modes.length > 0 ? (
        <Row
          description={mode?.description}
          htmlFor="settings-chat-permissions"
          setting="chat-permissions"
          title="Permissions"
        >
          <OptionSelect
            className={rowField}
            id="settings-chat-permissions"
            onChange={(value) => save({ ...kept, modeId: value })}
            options={modes.map((m) => ({ label: m.name, value: m.id }))}
            value={modeId}
          />
        </Row>
      ) : null}
    </Group>
  );
};

/** An effort's name as the agents write "extra high". */
const XHIGH_RE = /^x[- ]?high$/i;

/** An effort's name as a word: the agents' "xhigh" is "Extra high". */
export const effortWord = (name: string) =>
  XHIGH_RE.test(name.trim()) ? "Extra high" : name;

/** Where an agent's executable was found, for the row that says so. */
const foundAt = (agent: PlatformAgent) => {
  const where = {
    download: "downloaded by the app",
    path: "on your PATH",
    setting: "chosen here",
  }[agent.source ?? "path"];
  return [agent.version, `${agent.executable}, ${where}`]
    .filter(Boolean)
    .join(" · ");
};

const megabytes = (bytes: number) =>
  `${Math.max(1, Math.round(bytes / 1e6))} MB`;

/** How far a download got, in a word. */
const downloadLabel = (progress: NonNullable<PlatformAgent["downloading"]>) => {
  if (progress.phase === "verifying") {
    return "Checking the download…";
  }
  if (progress.phase === "unpacking") {
    return "Unpacking…";
  }
  return progress.total > 0
    ? `Downloading… ${Math.floor((progress.received / progress.total) * 100)}%`
    : "Downloading…";
};

/** A key for Claude Code, kept by the desktop app with the system's keychain. */
const ApiKeyField = ({
  busy,
  onSave,
}: {
  busy: boolean;
  onSave: (key: string) => void;
}) => {
  const [key, setKey] = useState("");
  useUnsent(key !== "");
  return (
    <div className="flex @xl:w-80 w-full gap-1">
      <Input
        aria-label="API key"
        autoComplete="off"
        data-agent-secret
        onChange={(e) => setKey(e.target.value)}
        placeholder="sk-ant-…"
        type="password"
        value={key}
      />
      <Button
        disabled={busy || key.trim() === ""}
        onClick={() => onSave(key.trim())}
        variant="outline"
      >
        Save key
      </Button>
    </div>
  );
};

const STATE_WORDS: Record<
  PlatformAgent["state"],
  { tone: "success" | "warning" | "muted"; word: string }
> = {
  missing: { tone: "muted", word: "Not installed" },
  outdated: { tone: "warning", word: "Too old" },
  ready: { tone: "success", word: "Signed in" },
  "signed-out": { tone: "warning", word: "Signed out" },
};

/**
 * One agent on this computer: its mark, how it stands, where it was found, the one thing to do
 * next as a button, and the rest in its ⋯ menu.
 */
const MachineAgentRow = ({
  agent,
  busy,
  change,
  setup,
}: {
  agent: PlatformAgent;
  busy: boolean;
  change: (run: () => Promise<void>) => void;
  setup: AgentSetup;
}) => {
  const progress = agent.downloading;
  const downloading = progress !== undefined && progress.phase !== "failed";
  const offersKey =
    agent.canKeepKey === true && !agent.apiKey && agent.state === "signed-out";
  const status = downloading
    ? { tone: "muted" as const, word: downloadLabel(progress) }
    : STATE_WORDS[agent.state];
  const unusable = cannotRun(agent);
  let next: ReactNode = null;
  if (unusable && agent.download && !downloading) {
    next = (
      <Button
        disabled={busy}
        onClick={() => change(() => setup.download(agent.id))}
        variant="secondary"
      >
        Download ({megabytes(agent.download.size)})
      </Button>
    );
  } else if (agent.state === "signed-out" && agent.signInWith) {
    next = (
      <Button
        disabled={busy}
        onClick={() => change(() => signIn(agent.id))}
        variant="secondary"
      >
        Sign in with {agent.signInWith}
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
          <AgentIcon agentId={agent.id} className="size-4.5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-center gap-2.5">
            <span className="font-body-semibold">{agent.name}</span>
            <Status tone={status.tone}>{status.word}</Status>
          </div>
          <div className="font-body-small text-muted-foreground">
            {agent.executable ? (
              <CutText className="block truncate">{foundAt(agent)}</CutText>
            ) : null}
            {agent.detail ? (
              <span className="block">{agent.detail}</span>
            ) : null}
            {unusable ? (
              <span className="block">
                <a
                  className="underline underline-offset-3 hover:text-foreground"
                  href={agent.install}
                  rel="noreferrer"
                  target="_blank"
                >
                  {agent.state === "missing" ? "Install" : "Update"}{" "}
                  {agent.name}
                </a>
                {agent.download
                  ? `, or download ${agent.download.version} into the app.`
                  : null}
              </span>
            ) : null}
          </div>
        </div>
        {next}
        <Menu>
          <MenuTrigger
            render={
              <IconButton disabled={busy} tooltip={`More for ${agent.name}`} />
            }
          >
            <Ellipsis />
          </MenuTrigger>
          <MenuContent align="end">
            <MenuItem onSelect={() => change(() => setup.choosePath(agent.id))}>
              Choose the executable…
            </MenuItem>
            {agent.customPath ? (
              <MenuItem
                onSelect={() => change(() => setup.clearPath(agent.id))}
              >
                Use the one on your PATH
              </MenuItem>
            ) : null}
            {agent.apiKey ? (
              <MenuItem
                onSelect={() => change(() => setup.setApiKey(agent.id, null))}
              >
                Forget the API key
              </MenuItem>
            ) : null}
          </MenuContent>
        </Menu>
      </div>
      {progress?.phase === "failed" ? (
        <RowMessage kind="error">
          <p>The download failed: {progress.message}</p>
        </RowMessage>
      ) : null}
      {offersKey ? (
        <div className="flex flex-col gap-1.5 pl-11">
          <span className="font-body-small text-muted-foreground">
            Or sign in with an API key, kept in your system’s keychain.
          </span>
          <ApiKeyField
            busy={busy}
            onSave={(key) => change(() => setup.setApiKey(agent.id, key))}
          />
        </div>
      ) : null}
    </div>
  );
};

/**
 * The agents on this computer, as the desktop app finds them: installed or not, signed in or
 * not, and where. A missing one can be downloaded into the app, or pointed at; Codex signs in
 * with ChatGPT from here, Claude Code by itself in a terminal or with an API key. A change to
 * where an agent is, or to its key, starts the project's server again. Nothing in a browser.
 */
export const MachineAgentsGroup = () => {
  const setup = platform().agents;
  const agents = useMachineAgents((s) => s.agents);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (setup) {
      useMachineAgents.getState().load().catch(reportError);
    }
  }, [setup]);
  // While something runs (a download, a sign-in in the browser), how it goes is asked again.
  useEffect(() => {
    if (!busy) {
      return;
    }
    const timer = setInterval(() => {
      useMachineAgents.getState().load().catch(reportError);
    }, 1000);
    return () => clearInterval(timer);
  }, [busy]);
  if (!setup) {
    return <ServerAgents />;
  }
  const change = (run: () => Promise<void>) => {
    setBusy(true);
    run()
      .catch(reportError)
      .then(() => useMachineAgents.getState().load())
      .catch(reportError)
      .finally(() => setBusy(false));
  };
  return (
    <section data-setting="machine-agents">
      <Group>
        {Object.values(agents).map((agent) => (
          <MachineAgentRow
            agent={agent}
            busy={busy}
            change={change}
            key={agent.id}
            setup={setup}
          />
        ))}
      </Group>
    </section>
  );
};

/** One of the server's agents: whether it has answered here, or the button that asks it. */
const ServerAgentRow = ({
  agent,
  answered,
}: {
  agent: AgentConfig;
  answered: boolean;
}) => {
  const [state, setState] = useState<
    "answered" | "asking" | "unasked" | { problem: string }
  >(answered ? "answered" : "unasked");
  const ask = () => {
    setState("asking");
    api()
      .request("agents.discover", { agentId: agent.id })
      .then(() => setState("answered"))
      .catch((error: unknown) => setState({ problem: messageOf(error) }));
  };
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
          <AgentIcon agentId={agent.id} className="size-4.5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-body-semibold">{agent.name}</span>
          <span className="truncate font-body-small text-muted-foreground">
            {agent.package ?? agent.command}
          </span>
        </div>
        {state === "answered" ? (
          <Status tone="success">Ready</Status>
        ) : (
          <Button
            disabled={state === "asking"}
            onClick={ask}
            variant="secondary"
          >
            {state === "asking" ? "Checking…" : "Check"}
          </Button>
        )}
      </div>
      {typeof state === "object" ? (
        <div className="pl-11">
          <AgentTrouble
            details={state.problem}
            hint={agent.authHint}
            onRetry={ask}
          >
            {agent.name} didn’t answer.
          </AgentTrouble>
        </div>
      ) : null}
    </div>
  );
};

/**
 * In a browser there is no app to install or sign in agents: the server starts those it finds
 * on its computer, and says how to install one.
 */
const ServerAgents = () => {
  const agents = useAgents((s) => s.agents);
  /** The agents that have said what they offer, once the server is asked. */
  const [answered, setAnswered] = useState<readonly string[] | null>(null);
  useEffect(() => {
    useAgents.getState().load();
    api()
      .request("agents.options", undefined)
      .then((options) => setAnswered(options.map((o) => o.agentId)))
      .catch((error: unknown) => {
        setAnswered([]);
        reportError(error);
      });
  }, []);
  if (!answered) {
    return null;
  }
  return (
    <section data-setting="machine-agents">
      <Group note="Install or sign in to an agent in a terminal, then start a new chat.">
        {agents.map((agent) => (
          <ServerAgentRow
            agent={agent}
            answered={answered.includes(agent.id)}
            key={agent.id}
          />
        ))}
      </Group>
    </section>
  );
};
