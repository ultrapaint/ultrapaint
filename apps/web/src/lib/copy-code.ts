/**
 * Copy as code (ADR 0010): the elements a menu acts on, written by the server as JSX without its
 * imports or as HTML that needs nothing of the application, put on the clipboard as one snippet.
 * The outermost of them, in the order the Layers panel lists them, each against its own parent's
 * layout as the Code tab writes it.
 *
 * The clipboard is written while the click's gesture holds (`putOnClipboard`): its write opens at
 * once, its text a promise the server's answers settle. One answer that fails takes the whole
 * write down, so nothing half written reaches the clipboard.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import type { CodeFormat } from "@ultrapaint/contracts/rpc";
import type { ParentLayout } from "@ultrapaint/design-document/css";
import { layerPath } from "@ultrapaint/design-document/instance-layers";
import { parentLayoutOf } from "@ultrapaint/design-document/slots";
import { walk } from "@ultrapaint/design-document/tree";
import { toast } from "@/components/ui/toast";
import { useComponents } from "../state/components.ts";
import { api } from "../state/connection.ts";
import { appFileOf, rootOfFrame, useDocuments } from "../state/documents.ts";
import { type Selection, useEditor } from "../state/editor.ts";
import { reportError } from "../state/project.ts";
import { putOnClipboard } from "./clipboard-write.ts";
import { actedOn, outermost } from "./node-actions.ts";

/** An element to write: itself, its parent's layout, and its place in its frame's tree. */
interface Subject {
  readonly node: DesignNode;
  readonly parent: ParentLayout;
  readonly place: number;
}

/**
 * The elements the menu acts on, all in one frame as a selection is: the outermost of them, in
 * the order the Layers panel lists them, which is the order the frame's tree holds them.
 */
const subjectsOf = (target: Selection): Subject[] => {
  const { docs } = useDocuments.getState();
  const { canvas } = useEditor.getState();
  const { catalogue } = useComponents.getState();
  return outermost(actedOn(target))
    .flatMap((t): Subject[] => {
      const root = rootOfFrame(docs, canvas, t.frame);
      const path = root ? layerPath(root, t.nodeId, appFileOf) : null;
      const node = path?.at(-1);
      if (!(root && path && node)) {
        return [];
      }
      // Before what follows it in the tree; a layer of an instance, which the document does not
      // hold, where its instance is.
      const ids = Array.from(walk(root), (n) => n.id);
      return [
        {
          node,
          parent: parentLayoutOf(node, path.at(-2), catalogue),
          place: Math.max(...path.map((p) => ids.indexOf(p.id))),
        },
      ];
    })
    .sort((a, b) => a.place - b.place);
};

/** Copies the elements' code in `format`, one after the other, and says so. */
export const copyCode = async (target: Selection, format: CodeFormat) => {
  const subjects = subjectsOf(target);
  if (subjects.length === 0) {
    return;
  }
  const { canvas } = useEditor.getState();
  const code = Promise.all(
    subjects.map(({ node, parent }) =>
      api().request("code.write", {
        ...(canvas !== null && { canvas }),
        format,
        imports: false,
        node,
        parent,
      })
    )
  ).then((answers) => answers.map((a) => a.code).join("\n\n"));
  try {
    await putOnClipboard("text/plain", code);
    toast.success(format === "html" ? "HTML copied" : "JSX copied");
  } catch (error) {
    reportError(error);
  }
};
