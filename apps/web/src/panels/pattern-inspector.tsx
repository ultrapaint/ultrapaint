/**
 * A pattern's inspector (ADR 0014): what it is to the agents, the file it is kept in, its example
 * pages, each opening its page, and its actions: changing it with an agent, walking its examples as
 * one journey (ADR 0022), each a drafted prompt (ADR 0002), and deleting it, with Undo.
 */
import { patternFileOf } from "@ultrapaint/contracts/patterns";
import { ArrowUpRight, Route, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { patternOfItem } from "../boards/pattern-boards.ts";
import { CutText } from "../components/cut-text.tsx";
import { goToPage } from "../lib/page-actions.ts";
import {
  changePatternWithAgent,
  deletePattern,
  walkPatternFlow,
} from "../lib/pattern-actions.ts";
import { usePatterns } from "../state/patterns.ts";
import { useProject } from "../state/project.ts";

export const PatternInspector = ({ item }: { item: string }) => {
  const pattern = usePatterns((s) => patternOfItem(s.entries, item));
  const designsDir = useProject((s) => s.settings?.designsDir);
  const pages = useProject((s) => s.pages);
  if (!pattern) {
    return null;
  }
  const file = patternFileOf(pattern.name);
  const where = designsDir ? `${designsDir}/${file}` : file;
  const examples = pattern.examples ?? [];
  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-1 border-b px-3 py-3">
        <p className="font-body-small text-muted-foreground">
          Agents read it before designing this situation, and review checks the
          pages against it.
        </p>
        <CutText className="truncate font-body-small text-muted-foreground">
          {where}
        </CutText>
      </div>
      {examples.length > 0 ? (
        <div className="flex flex-col gap-0.5 border-b py-2">
          <h3 className="px-3 pb-1 font-body-small text-muted-foreground">
            Examples
          </h3>
          {examples.map((example, i) => {
            const page = pages.find((p) => p.id === example.page);
            return (
              <button
                className="mx-1.5 flex items-center gap-2 rounded-md px-1.5 py-1 text-left font-body-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:text-muted-foreground disabled:hover:bg-transparent"
                disabled={!page}
                key={`${example.page}\n${example.caption}`}
                onClick={() => page && goToPage(page)}
                type="button"
              >
                <span className="w-4 shrink-0 text-muted-foreground tabular-nums">
                  {i + 1}
                </span>
                <CutText className="flex-1 truncate">
                  {example.dont ? `Don’t: ${example.caption}` : example.caption}
                </CutText>
                {page ? (
                  <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2 px-3 py-3">
        <Button
          onClick={() => changePatternWithAgent(pattern.name)}
          size="sm"
          variant="secondary"
        >
          <Sparkles data-icon="inline-start" />
          Change with an agent
        </Button>
        {examples.filter((e) => !e.dont).length > 1 ? (
          <Button
            onClick={() => walkPatternFlow(pattern.name)}
            size="sm"
            variant="secondary"
          >
            <Route data-icon="inline-start" />
            Walk the flow
          </Button>
        ) : null}
        <Button
          onClick={() => deletePattern(pattern.name)}
          size="sm"
          variant="ghost"
        >
          <Trash2 data-icon="inline-start" />
          Delete
        </Button>
      </div>
    </div>
  );
};
