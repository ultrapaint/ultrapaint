/** What is selected, at the top of the right panel. */

import type { DesignNode } from "@ultrapaint/contracts/document";
import { isInstanceLayer } from "@ultrapaint/design-document/instance-layers";
import { nodeKind, nodeLabel } from "@ultrapaint/design-document/tree";
import { Eye, EyeOff } from "lucide-react";
import type * as React from "react";
import { Input } from "@/components/ui/input";
import { CutText } from "../components/cut-text.tsx";
import { IconButton } from "../components/icon-button.tsx";
import { TargetMenuButton } from "../components/target-menu-button.tsx";
import { useEditingBreakpoint } from "../lib/breakpoint-edits.ts";
import { setHidden } from "../lib/node-actions.ts";
import { renamePageTo } from "../lib/page-actions.ts";
import { settledPicks, useCanvasPicks } from "../state/canvas-picks.ts";
import type { MenuTarget } from "../state/context-menu.ts";
import { ownFrameOf } from "../state/frame-ref.ts";
import { useProject } from "../state/project.ts";
import { set, useDraft } from "./inspector-fields.tsx";

/** What is selected, by its name, typed over in place; Escape leaves it as it was. */
const NameInput = ({
  name,
  onSave,
  placeholder,
}: {
  name: string;
  /** Keeps a name that is not what was there: empty when it was emptied. */
  onSave: (name: string) => void;
  placeholder: string;
}) => {
  const [draft, setDraft] = useDraft<string>();
  const commit = () => {
    if (draft === null) {
      return;
    }
    const next = draft.trim();
    setDraft(null);
    if (next !== name) {
      onSave(next);
    }
  };
  return (
    <Input
      aria-label="Name"
      className="-ml-1.5 min-w-0 truncate border-transparent bg-transparent px-1.5 font-heading-xsmall shadow-none placeholder:text-foreground hover:border-input-hover focus-visible:bg-muted focus-visible:placeholder:text-faint-foreground dark:bg-transparent"
      onBlur={commit}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          (e.target as HTMLInputElement).blur();
        }
        if (e.key === "Escape") {
          setDraft(null);
        }
      }}
      placeholder={placeholder}
      value={draft ?? name}
    />
  );
};

/**
 * One node by its kind and, while its frame has views, the breakpoint what is changed lands at;
 * several by how many of which kinds. How large it is, its Size fields say.
 */
const Kinds = ({
  frame,
  node,
  nodes,
}: {
  frame: string;
  node: DesignNode;
  nodes: readonly DesignNode[];
}) => {
  const editing = useEditingBreakpoint(frame);
  if (nodes.length > 1) {
    return (
      <span className="min-w-0 truncate font-body-small text-muted-foreground">
        {[...new Set(nodes.map(nodeKind))].join(", ")}
      </span>
    );
  }
  // A layer named for its kind ("Row") says it once, in the name above.
  const kind = nodeKind(node);
  const named =
    node.name !== undefined && node.name !== "" && node.name !== kind;
  return (
    <span className="flex min-w-0 items-center gap-2 font-body-small text-muted-foreground">
      {named ? <span className="truncate">{kind}</span> : null}
      {editing === null || node.type === "page" ? null : (
        <span className="shrink-0 text-foreground">{editing} and up</span>
      )}
    </span>
  );
};

/** A quiet icon of the header, named by its tooltip. */
const HeaderAction = (props: React.ComponentProps<typeof IconButton>) => (
  <IconButton
    {...props}
    className="text-muted-foreground"
    size="icon-sm"
    variant="ghost"
  />
);

/**
 * What is selected, at the top of the Design and the Presentation tab alike: its name, typed over in
 * place, its eye, and the ⋯ that opens its menu (ADR 0016).
 */
export const SelectionHeader = ({
  frame,
  node,
  nodes,
}: {
  frame: string;
  node: DesignNode;
  nodes: readonly DesignNode[];
}) => {
  const isRoot = node.type === "page";
  // A layer of an instance is the main component's to name, wrap or copy (ADR 0015).
  const layer = nodes.some((n) => isInstanceLayer(n.id));
  const several = nodes.length > 1;
  // A page's root is named by its page, in any of its views.
  const page = useProject((s) =>
    isRoot ? s.pages.find((p) => p.id === ownFrameOf(frame)) : undefined
  );
  // What heads the panel when the name is not this one's to edit: a page in a state is named
  // after its page.
  let title: string | null = layer ? nodeLabel(node) : null;
  if (page?.state !== undefined) {
    title = page.name;
  }
  // Frames picked together on the canvas are their roots (ADR 0024).
  const frames = useCanvasPicks((s) => settledPicks(s).length > 1);
  if (several) {
    title = frames ? `${nodes.length} frames` : `${nodes.length} selected`;
  }
  const hidden = nodes.every((n) => n.hidden === true);
  const menu: MenuTarget = isRoot
    ? { kind: "page", pageId: ownFrameOf(frame) }
    : { frame, kind: "node", nodeId: node.id };
  const nameInput = page ? (
    <NameInput
      name={page.name}
      onSave={(name) => renamePageTo(page, name)}
      placeholder={page.name}
    />
  ) : (
    <NameInput
      name={node.name ?? ""}
      onSave={(name) => set("name", name === "" ? null : name)}
      placeholder={nodeLabel({ ...node, name: undefined })}
    />
  );
  return (
    <div className="flex flex-col border-b px-3 pt-1.5 pb-2.5">
      <div className="flex h-8 items-center gap-1">
        <div className="min-w-0 flex-1">
          {title === null ? (
            nameInput
          ) : (
            <CutText className="block truncate font-heading-xsmall">
              {title}
            </CutText>
          )}
        </div>
        <div className="-mr-1 flex shrink-0 items-center gap-0.5">
          {isRoot ? null : (
            <HeaderAction
              onClick={() => setHidden(!hidden)}
              tooltip={hidden ? "Show" : "Hide"}
            >
              {hidden ? <EyeOff /> : <Eye />}
            </HeaderAction>
          )}
          <TargetMenuButton
            name={title ?? page?.name ?? nodeLabel(node)}
            target={menu}
          />
        </div>
      </div>
      <Kinds frame={frame} node={node} nodes={nodes} />
    </div>
  );
};
