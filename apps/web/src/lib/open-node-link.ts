/**
 * A link to a node opens the editor on it: once the canvas's documents are read, the node is
 * selected in the page the URL's route serves, or on the canvas beside the pages, and brought
 * into view. The parameter is then dropped: the selection is the editor's state, not the link's.
 * The link is the address the editor was loaded at, or one it is taken to later (an app link's
 * place, ADR 0005).
 */
import { useEffect, useRef, useState } from "react";
import { frameOfCanvasNode, nodeIn, useDocuments } from "../state/documents.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { clearNodeParam, onUrlChange, readUrl } from "../state/url.ts";
import { reveal } from "./reveal.ts";

/** Whether the editor is on its way to another canvas, the one its URL names. */
const onItsWay = (canvas: string) => {
  const { canvases } = useProject.getState();
  const named = readUrl().canvas ?? "";
  return named !== canvas && canvases.some((c) => c.id === named);
};

export const useOpenNodeLink = () => {
  const wanted = useRef(readUrl().node);
  /** Counts the links to a node the editor was taken to since it was loaded. */
  const [links, setLinks] = useState(0);
  const loaded = useDocuments((s) => s.loaded);
  const activePage = useEditor((s) => s.activePage);
  const canvas = useEditor((s) => s.canvas);
  useEffect(
    () =>
      onUrlChange(({ node }) => {
        if (node) {
          wanted.current = node;
          setLinks((n) => n + 1);
        }
      }),
    []
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: another link is the news.
  useEffect(() => {
    const nodeId = wanted.current;
    if (!(nodeId && loaded) || canvas === null || onItsWay(canvas)) {
      return;
    }
    const { docs } = useDocuments.getState();
    const inPage =
      activePage !== null && nodeIn(docs, canvas, activePage, nodeId)
        ? activePage
        : null;
    const frame = inPage ?? frameOfCanvasNode(docs, canvas, nodeId);
    wanted.current = null;
    clearNodeParam();
    if (!frame) {
      return;
    }
    reveal({ frame, nodeId });
  }, [loaded, activePage, canvas, links]);
};
