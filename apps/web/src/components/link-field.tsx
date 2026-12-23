import type { DesignNode } from "@ultrapaint/contracts/document";
import type { Page } from "@ultrapaint/contracts/pages";
import { runLinks } from "@ultrapaint/design-document/text-runs";
import { BACK_LINK, linkTargetOf } from "@ultrapaint/shared/link";
import { takesParameters } from "@ultrapaint/shared/route";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { useState } from "react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox";
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group";
import { ringOffClass } from "@/components/ui/looks";
import { cn } from "@/lib/cn";
import { describeAddress, describeLink, linkToPage } from "../lib/links.ts";
import { basePageOf, editPageUrl, isDraft } from "../lib/page-actions.ts";
import { useEditor } from "../state/editor.ts";
import { useProject } from "../state/project.ts";
import { CutText } from "./cut-text.tsx";
import { promptDialog } from "./dialogs.tsx";

const NOWHERE = "";

/**
 * Whether some of these nodes' words link (ADR 0009): such a text leads nowhere as a whole, and
 * offering it a link would put one anchor in another.
 */
export const wordsLinkIn = (nodes: readonly DesignNode[]) =>
  nodes.some((node) => runLinks(node).length > 0);

/** What "Goes to" says of a text whose words link, in place of a link for the whole of it. */
export const WordsLinkNote = () => (
  <p className="font-body-small text-muted-foreground">
    Its words link: select them in the text and press ⌘K.
  </p>
);
/** The option that asks for a URL of the canvas or another site. */
const OTHER = "\u0000other";

const PLACE_RE = /^#./;
/** A place in the page an address is on: `#prices`. */
const isPlace = (typed?: string) => PLACE_RE.test(typed ?? "");

/** Asks for a URL with its parameters, or another site; null when the dialog is cancelled. */
export const askLinkUrl = async (current?: string) => {
  const target = current ? linkTargetOf(current) : null;
  const typed = await promptDialog({
    confirmLabel: "Link",
    defaultValue:
      target?.kind === "url" || target?.kind === "external" || isPlace(current)
        ? current
        : "",
    description:
      "A URL of this canvas with its parameters (/invoices/42), or another site (https://…), opened beside the presentation.",
    placeholder: "/invoices/42",
    title: "Link to a URL",
  });
  const trimmed = typed?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

interface LinkOption {
  /** Muted at the row's end: the page's route, or that it has none. */
  readonly description?: string;
  readonly group?: string;
  readonly label: string;
  readonly value: string;
}

/**
 * The options what is typed finds, by name or route, in their groups; and, when it is a URL no
 * page serves as it is, a link to it, last.
 */
const optionsFor = (
  options: readonly LinkOption[],
  query: string,
  address: boolean
) => {
  const typed = query.trim();
  const q = typed.toLowerCase();
  const found = options.filter((o) =>
    `${o.label} ${o.description ?? ""}`.toLowerCase().includes(q)
  );
  const kind = linkTargetOf(typed)?.kind;
  if (
    (kind === "url" || kind === "external" || (address && isPlace(typed))) &&
    !found.some((o) => o.description === typed || o.value === typed)
  ) {
    found.push({ group: "URL", label: typed, value: typed });
  }
  return [...new Set(found.map((o) => o.group))].map((group) => ({
    group,
    items: found.filter((o) => o.group === group),
  }));
};

/**
 * Where a node leads when pressed in the presentation: a route of the canvas (named by its page's
 * file, so a change of URL leaves the link alone), back, a URL with its parameters, or another
 * site. A draft, a page without a route (ADR 0011), is listed after the routes: picked, it is
 * given its route first. The pages are found by typing their name or route, and a URL typed is a
 * link to it. A link to a page that is not there, or to a draft, says so.
 *
 * Where the link is an `address`, one a component opens itself (ADR 0015), a page is named by its
 * route, and back and a page's states, which have no URL, are not offered.
 */
export const LinkField = ({
  address = false,
  link,
  mixed = false,
  onChange,
}: {
  address?: boolean;
  link: string | undefined;
  /** Several elements are set at once and lead to different places. */
  mixed?: boolean;
  onChange: (link: string | null) => void;
}) => {
  const canvas = useEditor((s) => s.canvas);
  const pages = useProject((s) => s.pages);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const own = pages.filter((p) => p.canvas === canvas);
  const routed = own
    .filter(
      (p) => !(isDraft(p, own) || (address && basePageOf(p, own).id !== p.id))
    )
    .sort((a, b) =>
      (basePageOf(a, own).route ?? "").localeCompare(
        basePageOf(b, own).route ?? ""
      )
    );
  const drafts = own
    .filter((p) => p.state === undefined && isDraft(p, own))
    .sort((a, b) => a.name.localeCompare(b.name));
  const current = link ?? NOWHERE;
  const described = link
    ? (address ? describeAddress : describeLink)(own, link)
    : null;
  const options: LinkOption[] = [
    { label: "Nowhere", value: NOWHERE },
    ...routed.map((p) => ({
      // A page in a state (ADR 0017) serves its page's route: a link names its file.
      description: p.state === undefined ? (p.route ?? "") : "state",
      group: "Routes",
      label: p.state === undefined ? p.name : `${p.name} · ${p.state}`,
      value: address ? (p.route ?? "") : linkToPage(p),
    })),
    ...drafts.map((p) => ({
      description: "no route",
      group: "Drafts",
      label: p.name,
      value: linkToPage(p),
    })),
  ];
  if (!address) {
    options.push({ group: "Other", label: "Back", value: BACK_LINK });
  }
  if (link && !options.some((o) => o.value === link)) {
    options.push({
      group: "Other",
      label: described?.label ?? link,
      value: link,
    });
  }
  options.push({
    group: "Other",
    label: "A URL or another site…",
    value: OTHER,
  });

  const ask = async (from?: string) => {
    const typed = await askLinkUrl(from);
    if (typed !== null) {
      onChange(typed);
    }
  };
  /** A draft is given its route first: the presentation shows only routes. */
  const chooseDraft = async (page: Page) => {
    const route = await editPageUrl(page);
    if (route) {
      onChange(address ? route : linkToPage(page));
    }
  };
  const choose = (value: string) => {
    const picked = drafts.find((p) => linkToPage(p) === value);
    if (picked) {
      return chooseDraft(picked);
    }
    if (value === OTHER) {
      return ask(link);
    }
    // A route with parameters is no address until they are typed.
    if (address && value !== link && takesParameters(value)) {
      return ask(value);
    }
    onChange(value === NOWHERE ? null : value);
  };

  const draft = described?.draft ?? null;
  const shown = mixed
    ? "Mixed"
    : (options.find((o) => o.value === current)?.label ?? "");
  const found = optionsFor(options, query, address);
  return (
    <div className="flex w-full min-w-0 flex-col gap-1">
      <Combobox<string>
        autoHighlight
        filter={false}
        itemToLabel={(value) =>
          options.find((o) => o.value === value)?.label ?? value
        }
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setQuery("");
          }
        }}
        onQueryChange={(next, { reason }) => {
          if (reason === "input-change") {
            setQuery(next);
          }
        }}
        onValueChange={(value) => {
          if (value !== null && (mixed || value !== current)) {
            choose(value);
          }
        }}
        open={open}
        query={open ? query : shown}
        value={mixed ? null : current}
      >
        <InputGroup className="w-full min-w-0">
          <ComboboxInput
            aria-label="Goes to"
            className="h-full min-w-0 flex-1 cursor-default truncate bg-transparent px-2 font-field outline-none placeholder:text-muted-foreground focus:cursor-text"
            data-name="input-group-control"
            onFocus={(e) => e.target.select()}
            placeholder={shown}
            spellCheck={false}
          />
          <InputGroupAddon align="inline-end" className="py-0 pr-1">
            <ComboboxTrigger
              aria-label="Pages"
              className="flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronDown className="size-3" />
            </ComboboxTrigger>
          </InputGroupAddon>
        </InputGroup>
        <ComboboxContent>
          <ComboboxEmpty className="px-2">
            No page by that name. A URL starts with / or https://
          </ComboboxEmpty>
          <ComboboxList>
            {found.map(({ group, items }) => (
              <ComboboxGroup key={group ?? ""}>
                {group ? (
                  <ComboboxGroupLabel>{group}</ComboboxGroupLabel>
                ) : null}
                {items.map((o) => (
                  <ComboboxItem
                    className="pr-7"
                    key={o.value}
                    label={o.label}
                    value={o.value}
                  >
                    <CutText className="min-w-0 truncate">{o.label}</CutText>
                    {o.description ? (
                      <span className="ml-auto max-w-1/2 shrink-0 truncate pl-3 font-body-small text-muted-foreground">
                        {o.description}
                      </span>
                    ) : null}
                  </ComboboxItem>
                ))}
              </ComboboxGroup>
            ))}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {described?.broken ? (
        <span className="flex items-center gap-1.5 font-body-small text-destructive">
          <TriangleAlert className="size-3.5 shrink-0" />
          Goes to a page that is not there
        </span>
      ) : null}
      {draft && !described?.broken ? (
        <span className="flex flex-wrap items-center gap-x-1.5 font-body-small text-muted-foreground">
          <TriangleAlert className="size-3.5 shrink-0 text-warning" />
          {draft.name} is a draft, not in the presentation.
          <button
            className={cn(
              ringOffClass,
              "rounded-xs text-foreground underline-offset-2 hover:underline"
            )}
            onClick={() => editPageUrl(draft)}
            type="button"
          >
            Give it a route
          </button>
        </span>
      ) : null}
    </div>
  );
};
