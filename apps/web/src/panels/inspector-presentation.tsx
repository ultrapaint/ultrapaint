/**
 * The right panel's Presentation tab (ADR 0016): what the presentation follows for the selection, beside
 * Design (its look) and Code. A page's frame selected: its route, the URL the presentation serves it
 * at, or none while it is a draft. Elements of a page: where pressing them goes, mixed for a
 * mixed selection. Anything else, a node beside the pages or a part of a variation, is not in the
 * presentation, and the tab says what to select.
 */
import type { DesignNode } from "@ultrapaint/contracts/document";
import { Route } from "lucide-react";
import type { ReactNode } from "react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import {
  LinkField,
  WordsLinkNote,
  wordsLinkIn,
} from "../components/link-field.tsx";
import { DRAFT_HINT, editPageUrl } from "../lib/page-actions.ts";
import { MIXED } from "../lib/shared-value.ts";
import { frameRefOf, hasPresentationLinks } from "../state/frame-ref.ts";
import { useProject } from "../state/project.ts";
import { useInspected } from "../state/selection.ts";
import { useVariations } from "../state/variations.ts";
import {
  EmptyState,
  InspectedKey,
  Row,
  Section,
  set,
  sharedOf,
} from "./inspector-fields.tsx";
import { InstanceOverrideMarks } from "./inspector-instance.tsx";

/** A page's route: the URL the presentation serves it at, changed in a dialog. */
const RouteSection = ({ frame }: { frame: string }) => {
  const page = useProject((s) => s.pages.find((p) => p.id === frame));
  if (!page) {
    return <NothingInPresentation />;
  }
  return (
    <Section title="Page">
      <Row label="Route">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                className={cn(
                  "h-7 min-w-0 flex-1 truncate rounded-md bg-muted px-2 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/25",
                  "font-body",
                  page.route === undefined && "text-muted-foreground"
                )}
                onClick={() => editPageUrl(page)}
                type="button"
              />
            }
          >
            {page.route ?? "None: a draft"}
          </TooltipTrigger>
          <TooltipContent className="max-w-64">
            {page.route === undefined ? DRAFT_HINT : "Change the route"}
          </TooltipContent>
        </Tooltip>
      </Row>
    </Section>
  );
};

/** Where the nodes lead when pressed in the presentation. */
const LinkSection = ({ nodes }: { nodes: readonly DesignNode[] }) => {
  const shared = sharedOf(nodes, (n) => n.link);
  return (
    <Section title={nodes.length === 1 ? "Element" : "Elements"}>
      <Row fields={["link"]} label="Goes to">
        {wordsLinkIn(nodes) ? (
          <WordsLinkNote />
        ) : (
          <LinkField
            link={shared === MIXED ? undefined : (shared ?? undefined)}
            mixed={shared === MIXED}
            onChange={(link) => set("link", link)}
          />
        )}
      </Row>
    </Section>
  );
};

/** Nothing selected the presentation follows: what the tab is for, and what to select. */
const NothingInPresentation = () => (
  <EmptyState icon={<Route />} title="Nothing here for the presentation">
    Select a page to set its route, or an element on a page to set where it goes
    when pressed.
  </EmptyState>
);

/** Several pages selected: a route is one page's. */
const SeveralPages = () => (
  <EmptyState icon={<Route />} title="Several pages selected">
    Select one page to set its route.
  </EmptyState>
);

export const PresentationInspector = () => {
  const inspected = useInspected();
  const part = useVariations((s) => s.open?.part ?? null);
  if (!inspected || part) {
    return <NothingInPresentation />;
  }
  const { frame, node, nodes } = inspected;
  let shown: ReactNode = <NothingInPresentation />;
  if (node.type === "page") {
    shown =
      nodes.length === 1 ? <RouteSection frame={frame} /> : <SeveralPages />;
  } else if (hasPresentationLinks(frameRefOf(frame))) {
    // Only a page's node is in the presentation: nothing would follow a link anywhere else.
    shown = <LinkSection nodes={nodes} />;
  }
  return (
    <InspectedKey.Provider
      value={`${frame}#${nodes.map((n) => n.id).join(",")}`}
    >
      {/* A layer of an instance whose link is overridden is marked, with the way back (ADR 0015). */}
      <InstanceOverrideMarks
        frame={frame}
        node={nodes.length === 1 ? node : null}
      >
        <div className="flex h-full flex-col pb-4">{shown}</div>
      </InstanceOverrideMarks>
    </InspectedKey.Provider>
  );
};
