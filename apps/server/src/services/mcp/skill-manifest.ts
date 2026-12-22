/**
 * The design skill as MCP's Skills extension gives it (ADR 0003), worked out from the files a
 * server serves (`DesignSkill`'s `servedFiles`), for `ultrapaint mcp` to answer with where there is
 * no project to ask: its listing, its manifest, its files as resources and their folders. A
 * project's server gives the same through `McpServer.registerSkill` (`skill-resources.ts`), and a
 * test holds the two equal (`mcp-relay.test.ts`).
 */
import { DESIGN_SKILL, skillUri } from "@ultrapaint/contracts/skills";
import { hashBytes } from "../../hash.ts";
import { CORE_FILE, type DesignSkillContent } from "../../skills/index.ts";

/** The extension's name, under a server's `capabilities.extensions`. */
export const SKILLS_EXTENSION = "io.modelcontextprotocol/skills";

/** What a server declares of the extension: it answers `resources/directory/read` too. */
export const SKILLS_CAPABILITY = {
  [SKILLS_EXTENSION]: { directoryRead: true },
} as const;

/** The skill's files are Markdown. */
export const MARKDOWN = "text/markdown";
const DIRECTORY = "inode/directory";
const ROOT = "skill://";

/** A file of the skill or one of its folders, as `resources/list` and a folder's read list it. */
interface Listed {
  readonly description?: string;
  readonly mimeType: string;
  readonly name: string;
  readonly size?: number;
  readonly uri: string;
}

const encoder = new TextEncoder();

/** Paths in the order the extension lists them: by their code units, as JavaScript compares. */
const byPath = (a: { file: string }, b: { file: string }) => {
  if (a.file === b.file) {
    return 0;
  }
  return a.file < b.file ? -1 : 1;
};

/**
 * What a request about the design skill is answered with, as a project's server answers it but for
 * what the revision adds: the same whatever is asked, or by the address it asks for.
 */
type SkillAnswer =
  | { readonly result: object }
  | { readonly byUri: Readonly<Record<string, object>> };

/** The answers about the design skill, by the request's method, from the files it serves. */
export const designSkillAnswers = (
  skill: DesignSkillContent
): Readonly<Record<string, SkillAnswer>> => {
  /** The skill's files by path, in the order the extension lists them, each as a resource too. */
  const files = Object.entries(skill.servedFiles)
    .map(([file, text]) => {
      const bytes = encoder.encode(text);
      const resource: Listed = {
        ...(file === CORE_FILE
          ? { description: skill.description, name: DESIGN_SKILL }
          : { name: file.split("/").at(-1) ?? file }),
        mimeType: MARKDOWN,
        size: bytes.byteLength,
        uri: skillUri(file),
      };
      return { bytes, file, resource, text };
    })
    .sort(byPath);

  /** Each file as a resource. */
  const resources = files.map(({ resource }) => resource);

  /** The skill as `skills/list` and `skills/get` give it: its front matter and its manifest. */
  const entry = {
    frontmatter: { description: skill.description, name: DESIGN_SKILL },
    resources: files.map(({ bytes, file }) => ({
      digest: `sha256:${hashBytes(bytes)}`,
      size: bytes.byteLength,
      uri: skillUri(file),
    })),
    uri: skillUri(CORE_FILE),
  };

  /** Every folder from `skill://ultrapaint` down, with what is directly in it, files and folders. */
  const children = new Map<string, Map<string, Listed>>();
  for (const { file, resource } of files) {
    const segments = `${DESIGN_SKILL}/${file}`.split("/");
    for (let depth = 1; depth < segments.length; depth += 1) {
      const folder = `${ROOT}${segments.slice(0, depth).join("/")}`;
      const child: Listed =
        depth === segments.length - 1
          ? resource
          : {
              mimeType: DIRECTORY,
              name: segments[depth] ?? "",
              uri: `${ROOT}${segments.slice(0, depth + 1).join("/")}`,
            };
      const inFolder = children.get(folder) ?? new Map<string, Listed>();
      inFolder.set(child.uri, child);
      children.set(folder, inFolder);
    }
  }

  return {
    "resources/directory/read": {
      byUri: Object.fromEntries(
        [...children].map(([folder, inFolder]) => [
          folder,
          { resources: [...inFolder.values()] },
        ])
      ),
    },
    "resources/list": { result: { resources } },
    "resources/read": {
      byUri: Object.fromEntries(
        files.map(({ resource: { uri }, text }) => [
          uri,
          { contents: [{ mimeType: MARKDOWN, text, uri }] },
        ])
      ),
    },
    "resources/templates/list": { result: { resourceTemplates: [] } },
    "skills/get": { byUri: { [entry.uri]: { skill: entry } } },
    "skills/list": { result: { skills: [entry] } },
  };
};
