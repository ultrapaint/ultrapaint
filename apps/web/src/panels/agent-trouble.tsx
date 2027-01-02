/**
 * An agent that did not answer, in a settings row: what it means in a sentence, what to do about
 * it, the way to ask again, and the agent's own words folded under Details.
 */
import { type ReactNode, useState } from "react";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { RowMessage } from "./settings-group.tsx";

const ACTION =
  "-my-1 rounded-sm py-1 text-foreground underline decoration-foreground/30 underline-offset-3 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** A sentence whose `code` is in backticks, as an agent's sign-in hint is written. */
const Hint = ({ text }: { text: string }) =>
  text.split("`").map((part, i) =>
    i % 2 === 1 ? (
      <code className="font-body-medium text-foreground" key={part}>
        {part}
      </code>
    ) : (
      part
    )
  );

export const AgentTrouble = ({
  children,
  details,
  hint,
  onRetry,
}: {
  /** What happened, as a sentence. */
  children: ReactNode;
  /** What the agent said, as it said it. */
  details: string | undefined;
  /** What to do about it, its code in backticks. */
  hint?: string | undefined;
  onRetry: () => void;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <RowMessage kind="notice">
      <Collapsible onOpenChange={setOpen} open={open}>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p role="status">
            {children}
            {hint ? (
              <>
                {" "}
                <Hint text={hint} />
              </>
            ) : null}
          </p>
          <span className="flex gap-4">
            <button className={ACTION} onClick={onRetry} type="button">
              Try again
            </button>
            {details ? (
              <CollapsibleTrigger className={ACTION}>
                {open ? "Hide details" : "Details"}
              </CollapsibleTrigger>
            ) : null}
          </span>
        </div>
        <CollapsiblePanel>
          <p className="mt-2 max-h-40 select-text overflow-y-auto whitespace-pre-wrap break-words">
            {details}
          </p>
        </CollapsiblePanel>
      </Collapsible>
    </RowMessage>
  );
};
