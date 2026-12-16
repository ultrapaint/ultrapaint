/**
 * The agent tag: `@Ultrapaint` in a comment or a reply asks an agent to make the change. Posted,
 * the comment goes to an agent at once, as Send to an agent sends it. The tag stays in the text as
 * written; it is matched in any case, as a whole word.
 */
export const AGENT_TAG = "@Ultrapaint";

const NAME = AGENT_TAG.slice(1).toLowerCase();

/** The tag, not inside a word (`me@ultrapaint`) nor the start of a longer one (`@Ultrapaintx`). */
const TAG = /(?<![\w@])@ultrapaint(?![\w-])/gi;

const ONE_TAG = new RegExp(TAG.source, "i");

const IN_A_WORD = /[\w@]/;

/** Whether the text tags the agent. */
export const tagsAgent = (text: string) => ONE_TAG.test(text);

/** The text cut at each tag, the tags marked, to be shown set apart. */
export const tagParts = (text: string) => {
  const parts: { tag: boolean; text: string }[] = [];
  let from = 0;
  for (const match of text.matchAll(TAG)) {
    if (match.index > from) {
      parts.push({ tag: false, text: text.slice(from, match.index) });
    }
    parts.push({ tag: true, text: match[0] });
    from = match.index + match[0].length;
  }
  if (from < text.length) {
    parts.push({ tag: false, text: text.slice(from) });
  }
  return parts;
};

/**
 * The tag being typed before the caret: an `@` that starts the text or follows no word (a space,
 * a bracket), then the start of the agent's name, as the tag is matched. Null when there is none, so a space or a letter that leaves the name closes
 * the suggestion.
 */
export const mentionAt = (text: string, caret: number) => {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at === -1 || (at > 0 && IN_A_WORD.test(before[at - 1] ?? ""))) {
    return null;
  }
  const typed = before.slice(at + 1).toLowerCase();
  return NAME.startsWith(typed) ? { start: at } : null;
};

/** The text with the tag being typed completed, and the caret after it and its space. */
export const pickMention = (text: string, caret: number, start: number) => {
  const after = text.slice(caret);
  const tag = after.startsWith(" ") ? AGENT_TAG : `${AGENT_TAG} `;
  return {
    caret: start + tag.length + (after.startsWith(" ") ? 1 : 0),
    text: `${text.slice(0, start)}${tag}${after}`,
  };
};
