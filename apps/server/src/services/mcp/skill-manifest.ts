/**
 * The design skill as MCP's Skills extension gives it (ADR 0003), worked out from the files a
 * server serves (`servedSkillFiles`), for `ultrapaint mcp` to answer with where there is no project
 * to ask: its listing, its manifest, its files as resources and their folders. A project's server
 * gives the same through `McpServer.registerSkill` (`skill-resources.ts`), and a test holds the two
 * equal (`mcp-relay.test.ts`).
 */
import { DESIGN_SKILL, skillUri } from "@ultrapaint/contracts/skills";
import { hashBytes } from "../../hash.ts";
import {
  CORE_FILE,
  servedSkillFiles,
  skillDescription,
} from "../../skills/index.ts";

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

/** The skill's files by path, in the order the extension lists them, each as a resource too. */
const files = Object.entries(servedSkillFiles)
  .map(([file, text]) => {
    const bytes = encoder.encode(text);
    const resource: Listed = {
      ...(file === CORE_FILE
        ? { description: skillDescription, name: DESIGN_SKILL }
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
export const designSkillEntry = {
  frontmatter: { description: skillDescription, name: DESIGN_SKILL },
  resources: files.map(({ bytes, file }) => ({
    digest: `sha256:${hashBytes(bytes)}`,
    size: bytes.byteLength,
    uri: skillUri(file),
  })),
  uri: skillUri(CORE_FILE),
};

/** Every folder from `skill://ultrapaint` down, with what is directly in it, files and folders. */
const folders = (() => {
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
  return new Map(
    [...children].map(([folder, inFolder]) => [folder, [...inFolder.values()]])
  );
})();

const texts = new Map(files.map(({ file, text }) => [skillUri(file), text]));

/**
 * The answer to a request about the design skill, as a project's server gives it without what
 * the revision adds: its result, or `undefined` when the request is not about the skill.
 */
export const designSkillResult = (
  method: string | undefined,
  uri: string | undefined
): Record<string, unknown> | undefined => {
  switch (method) {
    case "skills/list":
      return { skills: [designSkillEntry] };
    case "skills/get":
      return uri === designSkillEntry.uri
        ? { skill: designSkillEntry }
        : undefined;
    case "resources/list":
      return { resources };
    case "resources/templates/list":
      return { resourceTemplates: [] };
    case "resources/read": {
      const text = uri === undefined ? undefined : texts.get(uri);
      return text === undefined
        ? undefined
        : { contents: [{ mimeType: MARKDOWN, text, uri }] };
    }
    case "resources/directory/read": {
      const listed = uri === undefined ? undefined : folders.get(uri);
      return listed === undefined ? undefined : { resources: listed };
    }
    default:
      return;
  }
};
