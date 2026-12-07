/**
 * A component's usage (ADR 0015), on its board's inspector, a system component's and an app
 * component's alike: when the product reaches for it, when not and what instead, what it does
 * unless told. Agents read it before placing the component; it is written by an agent, from a
 * prompt drafted for the person to send (ADR 0002).
 */
import type { ComponentUsage } from "@ultrapaint/contracts/components";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { startTask } from "../lib/start-thread.ts";
import { Section, SectionAction } from "./inspector-fields.tsx";

const GROUPS = [
  { key: "use", title: "Use for" },
  { key: "avoid", title: "Not for" },
  { key: "defaults", title: "Defaults" },
] as const;

/** A new chat's composer with `/usage` naming the component, for the person to send. */
const writeUsage = (name: string) => startTask({ _tag: "Usage", extra: name });

/** `usage` is the file's, absent for a system component drawn in its default look (no file yet). */
export const UsageSection = ({
  name,
  usage,
}: {
  name: string;
  usage: ComponentUsage | undefined;
}) => {
  const groups = GROUPS.flatMap(({ key, title }) => {
    const lines = usage?.[key] ?? [];
    return lines.length > 0 ? [{ key, lines, title }] : [];
  });
  return (
    <Section
      action={
        groups.length > 0 ? (
          <SectionAction
            onClick={() => writeUsage(name)}
            tooltip="Change with an agent"
          >
            <Sparkles />
          </SectionAction>
        ) : null
      }
      title="Usage"
    >
      {groups.length === 0 ? (
        <div className="flex flex-col items-start gap-2 pb-1 font-body">
          <p className="font-body-small text-muted-foreground">
            When the product reaches for it, when not and what instead. Agents
            read it before placing the component.
          </p>
          <Button
            onClick={() => writeUsage(name)}
            size="sm"
            variant="secondary"
          >
            <Sparkles data-icon="inline-start" />
            Write with an agent
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 pb-1 font-body">
          {groups.map((group) => (
            <div className="flex flex-col gap-0.5" key={group.key}>
              <h4 className="font-body-small text-muted-foreground">
                {group.title}
              </h4>
              <ul className="flex flex-col gap-1">
                {group.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
};
