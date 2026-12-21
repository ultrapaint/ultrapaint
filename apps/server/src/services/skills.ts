import { BadRequest } from "@ultrapaint/contracts/errors";
import {
  DESIGN_SKILL,
  DESIGN_SKILL_COPIES,
  type DesignSkillCopy,
  describeSkill,
  designSkillFolder,
  parseSkillFile,
  SKILL_FILE,
  SKILL_FOLDERS,
  type Skill,
  type SkillInstallFolder,
  type SkillList,
  skillFrontMatter,
  skillUri,
} from "@ultrapaint/contracts/skills";
import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Predicate,
} from "effect";
import { ServerConfig } from "../config.ts";
import { EventBus } from "../events.ts";
import { hashContent } from "../hash.ts";
import type { OpenProject } from "../project.ts";
import { compatibilityOf } from "../skills/compatibility.ts";
import {
  CORE_FILE,
  type DesignSkillContent,
  designSkillOf,
  naming,
} from "../skills/index.ts";
import { skillSourceOf } from "../skills/source.ts";
import { DesignSkill, DesignSkillUnreadable } from "./design-skill.ts";
import { ProjectPaths } from "./project-paths.ts";

/**
 * The skills that are on, as a design thread's briefing tells them (the settings'
 * `skills.briefing`). At `router`, the design skill's core and the project's own files whole; the
 * core names where the agent reads each reference. At `full`, every reference whole too. At
 * `summaries`, a line each: its MCP resource with the editor's tools, else its file.
 */
export interface SkillsTold {
  /**
   * Where the design skill's files are written for agents to read, when it is on: the folder its
   * `references/…` are named in.
   */
  readonly dir: string | undefined;
  /** A line per skill told by its title and summary: `- Ultrapaint (<where>): <summary>`. */
  readonly listed: readonly string[];
  /** The skills told, by the names a chat's choice gives them: `ultrapaint`, a project skill's file. */
  readonly names: readonly string[];
  /**
   * The repository's other copies of the design skill, by their folders, each saying other than
   * the one told, which the agent's host may load as well: told only with the design skill.
   */
  readonly otherCopies: readonly string[];
  /** The skills told whole, as one markdown text; empty when none. */
  readonly whole: string;
}

/**
 * The design skill a project's agents are told (ADR 0022): Ultrapaint's own, or the project's copy
 * the settings chose (`skills.designSkill`), with the editor's own references either way; and where
 * it is written for agents to read.
 */
export interface ToldDesignSkill {
  /** The folder of the project's copy, when it is the one told; none for Ultrapaint's. */
  readonly copy?: string;
  /** Where its files are written: the folder its `references/…` are named in. */
  readonly dir: string;
  readonly skill: DesignSkillContent;
}

/** The project's copy of the design skill as read: what the settings show of it, and the skill. */
interface CopyRead {
  /** None when it can't be read (`status.unreadable` says why). */
  readonly skill: DesignSkillContent | undefined;
  readonly status: DesignSkillCopy;
}

/** A skill by the name a chat's choice gives it (`Thread.skills`): `ultrapaint`, else its file. */
export const choiceName = (skill: Skill) =>
  skill.source === "built-in" ? skill.name : (skill.file ?? skill.name);

/**
 * The design skills an agent is told: the design skill (`ultrapaint`), on unless the settings turn
 * it off, then the project's own the settings turn on (ADR 0022): the skill folders under
 * `.claude/skills/`, `.agents/skills/` and `skills/`. The design skill is the one the tool ships,
 * or the project's copy of it when the settings choose it (`skills.designSkill`); a copy chosen
 * that is gone or can't be read leaves agents told the tool's. Read on every call, so a skill
 * saved by hand is the next briefing's. The design skill can be saved into the repository for
 * agents outside the tool.
 */
export class SkillsService extends Context.Service<
  SkillsService,
  {
    /**
     * The skills that are on, as the briefing tells them, to an agent with the editor's tools or
     * without. `chosen`, a chat's own choice (`Thread.skills`): exactly the skills it names,
     * whatever the settings turn on or off; a name that matches no skill is passed over.
     */
    readonly briefing: (
      tools: boolean,
      chosen?: readonly string[]
    ) => Effect.Effect<SkillsTold>;
    /**
     * The design skill agents are told now, written where they read it: what the review's rules
     * and the MCP resources are worked out from.
     */
    readonly designSkill: Effect.Effect<ToldDesignSkill>;
    /** Saves the design skill in `<into>/ultrapaint/`, replacing a copy there; answers with it. */
    readonly install: (
      into: SkillInstallFolder
    ) => Effect.Effect<string, BadRequest>;
    readonly list: Effect.Effect<SkillList>;
  }
>()("ultrapaint/server/SkillsService") {
  static readonly layer = Layer.effect(
    SkillsService,
    Effect.gen(function* () {
      const paths = yield* ProjectPaths;
      const events = yield* EventBus;
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const disabled = new Set(paths.settings.skills?.disabled ?? []);
      const enabled = new Set(paths.settings.skills?.enabled ?? []);
      const told = paths.settings.skills?.briefing ?? "router";
      const choice = paths.settings.skills?.designSkill ?? "ultrapaint";
      const { machine } = yield* ServerConfig;
      const design = yield* DesignSkill;
      const { home } = machine;

      /**
       * The folders whose skill has been written where agents read it, by this service: each
       * written once. One that cannot be written leaves the core pointing at nothing, which costs
       * the agent the reference and nothing else: the thread goes on.
       */
      const writtenDirs = new Set<string>();
      const written = (skill: DesignSkillContent, dir: string) =>
        writtenDirs.has(dir)
          ? Effect.void
          : Effect.forEach(skill.filesAt(dir), ([file, text]) =>
              Effect.gen(function* () {
                const into = path.join(dir, file);
                yield* fs.makeDirectory(path.dirname(into), {
                  recursive: true,
                });
                yield* fs.writeFileString(into, text);
              })
            ).pipe(
              Effect.andThen(Effect.sync(() => writtenDirs.add(dir))),
              Effect.ignore
            );

      /** A skill's entry in the list: its core, named where its files are. */
      const entryOf = (skill: DesignSkillContent, dir: string): Skill => ({
        enabled: !disabled.has(DESIGN_SKILL),
        name: DESIGN_SKILL,
        source: "built-in",
        text: naming(skill.core, dir),
        ...describeSkill(DESIGN_SKILL, skill.core),
        summary: skill.description,
        ...(skill.version === undefined ? {} : { version: skill.version }),
      });

      const ownDir = design.dirOf(home, path.join);
      /** The design skill the tool ships, as the settings list it. */
      const designSkillEntry = entryOf(design, ownDir);

      /** Why a file of a copy can't be read, by its path in the repository. */
      const unreadable = (file: string) => () =>
        new DesignSkillUnreadable({
          message: `${file} can't be read`,
          path: file,
        });

      /**
       * The copy in `folder`, read whole: its `SKILL.md` and every markdown file under its
       * `references/`, with the editor's own references, which take the place of a file of the
       * same path in it. Checked as the tool's skill is (`skillSourceOf`).
       */
      const readCopy = Effect.fn("SkillsService.readCopy")(function* (
        folder: string
      ) {
        const at = path.join(paths.root, folder);
        const core = yield* fs
          .readFileString(path.join(at, SKILL_FILE))
          .pipe(Effect.mapError(unreadable(`${folder}/${SKILL_FILE}`)));
        const referencesAt = path.join(at, "references");
        const names = yield* fs
          .readDirectory(referencesAt, { recursive: true })
          .pipe(
            // A copy without `references/` is its core alone.
            Effect.catchReason("PlatformError", "NotFound", () =>
              Effect.succeed<string[]>([])
            ),
            Effect.mapError(unreadable(`${folder}/references`))
          );
        const references = yield* Effect.forEach(
          names.filter((name) => name.endsWith(".md")).sort(),
          (name) =>
            fs.readFileString(path.join(referencesAt, name)).pipe(
              Effect.map(
                (text) => [name.split(path.sep).join("/"), text] as const
              ),
              Effect.mapError(unreadable(`${folder}/references/${name}`))
            )
        );
        return { core, references };
      });

      /**
       * The last copy read, by its files' content: one unchanged since is not worked out again.
       */
      let lastCopy:
        | { readonly key: string; readonly read: CopyRead }
        | undefined;

      /**
       * A copy's files as the skill they are, and what the editor can't use of it. A copy the
       * skill's checks refuse (`skillSourceOf`) fails as unreadable by its `SKILL.md`: its own
       * references never clash with the editor's, which take their place.
       */
      const copyOf = (
        folder: string,
        files: {
          readonly core: string;
          readonly references: readonly (readonly [string, string])[];
        }
      ): Effect.Effect<CopyRead, DesignSkillUnreadable> => {
        const key = hashContent(JSON.stringify([folder, files]));
        if (lastCopy?.key === key) {
          return Effect.succeed(lastCopy.read);
        }
        const { version } = skillFrontMatter(files.core);
        const references = files.references.filter(
          ([file]) => design.editorReferences[file] === undefined
        );
        return Effect.try({
          catch: (cause) =>
            new DesignSkillUnreadable({
              message: Predicate.isError(cause) ? cause.message : String(cause),
              path: `${folder}/${SKILL_FILE}`,
            }),
          try: () =>
            designSkillOf(
              skillSourceOf({
                core: files.core,
                editorReferences: Object.entries(design.editorReferences),
                references,
              })
            ),
        }).pipe(
          Effect.map((skill): CopyRead => {
            const { missing, unsupported } = compatibilityOf(skill);
            return {
              skill,
              status: {
                folder,
                missing: [...missing],
                unsupported: [...unsupported],
                ...(version === undefined ? {} : { version }),
              },
            };
          }),
          Effect.tap((read) =>
            Effect.sync(() => {
              lastCopy = { key, read };
            })
          )
        );
      };

      /** A copy that can't be read: by the file that can't, and nothing else of it. */
      const unreadableCopy = (
        folder: string,
        error: DesignSkillUnreadable
      ): CopyRead => ({
        skill: undefined,
        status: {
          folder,
          missing: [],
          unreadable: error.path,
          unsupported: [],
        },
      });

      /**
       * The project's copy of the design skill: the first of `DESIGN_SKILL_COPIES` with its
       * `SKILL.md`, read when asked for, so a copy saved by hand is the next one read.
       */
      const projectCopy = Effect.gen(function* () {
        const folder = yield* Effect.findFirst(DESIGN_SKILL_COPIES, (f) =>
          fs.exists(path.join(paths.root, f, SKILL_FILE)).pipe(
            // A `SKILL.md` that can't even be looked at is a copy that can't be read, which
            // reading it then says.
            Effect.catchTag("PlatformError", () => Effect.succeed(true))
          )
        );
        if (Option.isNone(folder)) {
          return;
        }
        return yield* readCopy(folder.value).pipe(
          Effect.flatMap((files) => copyOf(folder.value, files)),
          Effect.catchTag("DesignSkillUnreadable", (error) =>
            Effect.succeed(unreadableCopy(folder.value, error))
          )
        );
      });

      /**
       * The design skill told, from the project's copy as read: the copy when the settings chose
       * it and it reads, else the tool's own. Written where agents read it before it is told.
       */
      const toldOf = (copy: CopyRead | undefined) =>
        Effect.gen(function* () {
          const fromCopy =
            choice === "project" && copy?.skill !== undefined
              ? copy.skill
              : undefined;
          const skill = fromCopy ?? design;
          const dir = fromCopy ? fromCopy.dirOf(home, path.join) : ownDir;
          yield* written(skill, dir);
          const toldSkill: ToldDesignSkill = {
            dir,
            skill,
            ...(fromCopy && copy ? { copy: copy.status.folder } : {}),
          };
          return toldSkill;
        });

      // The copy is read only when the settings chose it.
      const designSkill = Effect.flatMap(
        choice === "project" ? projectCopy : Effect.succeed(undefined),
        toldOf
      ).pipe(Effect.withSpan("SkillsService.designSkill"));

      /**
       * A project's skill, told whole: its title and summary from its front matter, else its
       * first heading and paragraph. A folder's says where its other files are, which it names
       * from there.
       */
      const projectSkill = (
        stem: string,
        file: string,
        text: string,
        folder?: string
      ): Skill => {
        const { body } = parseSkillFile(text);
        const front = skillFrontMatter(text);
        const described = describeSkill(stem, body);
        const whole = folder
          ? `The skill’s files are in \`${folder}/\`: read the files it names from there.\n\n${body}`
          : body;
        return {
          enabled: enabled.has(file),
          file,
          name: stem,
          source: "project",
          summary: front.description ?? described.summary,
          text: whole,
          title: front.name ?? described.title,
        };
      };

      /** A file's text, or nothing when it cannot be read. */
      const readText = (file: string) =>
        Effect.option(fs.readFileString(path.join(paths.root, file)));

      /**
       * The skill folders agents keep in the repository, each with its `SKILL.md`. A folder of
       * the design skill's own name is a copy of the one the tool ships, and left out. Folders
       * that are one folder on disk (a skills pack installed in `.agents/skills`, linked into
       * Claude Code's) are one skill, listed by the first of them in `SKILL_FOLDERS`' order, the
       * others' files its aliases.
       */
      const agentFolders = Effect.forEach(SKILL_FOLDERS, (parent) =>
        Effect.gen(function* () {
          const names = yield* Effect.orElseSucceed(
            fs.readDirectory(path.join(paths.root, parent)),
            (): string[] => []
          );
          const found = yield* Effect.forEach(
            names
              .filter((n) => n !== DESIGN_SKILL && !n.startsWith("."))
              .sort(),
            (name) =>
              Effect.gen(function* () {
                const folder = `${parent}/${name}`;
                const file = `${folder}/${SKILL_FILE}`;
                const text = yield* readText(file);
                if (text._tag === "None") {
                  return [];
                }
                const listed = path.join(paths.root, folder);
                // A folder whose link cannot be followed is no other folder's: it stands alone.
                const onDisk = yield* Effect.orElseSucceed(
                  fs.realPath(listed),
                  () => listed
                );
                return [
                  {
                    onDisk,
                    skill: projectSkill(name, file, text.value, folder),
                  },
                ];
              })
          );
          return found.flat();
        })
      ).pipe(
        Effect.map((read) => {
          // The first folder of each on disk, with the others' files: a setting or a chat that
          // named the skill by another of them still names it.
          const byDisk = new Map<string, Skill>();
          for (const { onDisk, skill } of read.flat()) {
            const first = byDisk.get(onDisk);
            if (first === undefined) {
              byDisk.set(onDisk, skill);
            } else if (skill.file !== undefined) {
              byDisk.set(onDisk, {
                ...first,
                aliases: [...(first.aliases ?? []), skill.file],
                enabled: first.enabled || skill.enabled,
              });
            }
          }
          return [...byDisk.values()];
        })
      );

      /** Two skills of one name are told apart by a number, for their resources' names. */
      const named = (skills: readonly Skill[]): Skill[] => {
        const taken = new Set<string>([DESIGN_SKILL]);
        return skills.map((skill) => {
          const { name: stem } = skill;
          let name = stem;
          for (let n = 2; taken.has(name); n += 1) {
            name = `${stem}-${n}`;
          }
          taken.add(name);
          return { ...skill, name };
        });
      };

      /** The project's own skills, from the agents' folders. */
      const projectFiles = Effect.map(agentFolders, named);

      /** The folders of the repository holding a copy of the design skill. */
      const installed = Effect.filter(
        SKILL_FOLDERS.map((parent) => `${parent}/${DESIGN_SKILL}`),
        (folder) =>
          Effect.orElseSucceed(
            fs.exists(path.join(paths.root, folder, SKILL_FILE)),
            () => false
          )
      );

      // The design skill told is written before any skill is read, whole or in the briefing, so
      // its folder is there.
      const list = Effect.gen(function* () {
        const copy = yield* projectCopy;
        const [, own, copies] = yield* Effect.all([
          toldOf(copy),
          projectFiles,
          installed,
        ]);
        return { copies, copy, own };
      }).pipe(
        Effect.map(
          ({ copies, copy, own }): SkillList => ({
            ...(copy === undefined ? {} : { copy: copy.status }),
            installed: copies,
            skills: [designSkillEntry, ...own],
          })
        ),
        Effect.withSpan("SkillsService.list")
      );

      /**
       * The repository's copies of the design skill whose core says other than the one told:
       * each one the agent's host may load beside it.
       */
      const otherCopiesOf = (
        copies: readonly string[],
        toldSkill: ToldDesignSkill
      ) =>
        Effect.filter(
          copies.filter((folder) => folder !== toldSkill.copy),
          (folder) =>
            Effect.map(readText(`${folder}/${SKILL_FILE}`), (text) =>
              Option.match(text, {
                onNone: () => false,
                onSome: (core) =>
                  parseSkillFile(core).body.trim() !==
                  toldSkill.skill.core.trim(),
              })
            )
        );

      /** Where the agent reads a skill whole, when it is told only its summary. */
      const whereRead = (
        skill: Skill,
        tools: boolean,
        toldSkill: ToldDesignSkill
      ) => {
        if (skill.source === "built-in") {
          // Over MCP the tool's own skill is served; a project's copy is read where it is written.
          return tools && toldSkill.copy === undefined
            ? skillUri(CORE_FILE)
            : `${toldSkill.dir}/${CORE_FILE}`;
        }
        return tools ? skillUri(skill.name) : (skill.file ?? skill.name);
      };

      /** A reference told whole, after the path the core names it by. */
      const referenceTold =
        ({ dir, skill }: ToldDesignSkill) =>
        (file: string) =>
          `The reference \`${dir}/${file}\`:\n\n${naming(skill.files[file] ?? "", dir).trim()}`;

      const briefing = Effect.fn("SkillsService.briefing")(function* (
        tools: boolean,
        chosen?: readonly string[]
      ): Effect.fn.Return<SkillsTold> {
        const [toldSkill, own, copies] = yield* Effect.all([
          designSkill,
          projectFiles,
          installed,
        ]);
        const skills = [entryOf(toldSkill.skill, toldSkill.dir), ...own];
        const picked = chosen === undefined ? undefined : new Set(chosen);
        const on = skills.filter((s) =>
          picked === undefined
            ? s.enabled
            : [choiceName(s), ...(s.aliases ?? [])].some((n) => picked.has(n))
        );
        const designOn = on.some((s) => s.source === "built-in");
        const at = designOn ? toldSkill.dir : undefined;
        const otherCopies = designOn
          ? yield* otherCopiesOf(copies, toldSkill)
          : [];
        const names = on.map(choiceName);
        if (told === "summaries") {
          return {
            dir: at,
            listed: on.map(
              (s) =>
                `- ${s.title} (${whereRead(s, tools, toldSkill)}): ${s.summary}`
            ),
            names,
            otherCopies,
            whole: "",
          };
        }
        const whole = on.flatMap((skill) =>
          skill.source === "built-in" && told === "full"
            ? [
                skill.text.trim(),
                ...toldSkill.skill.references.map(referenceTold(toldSkill)),
              ]
            : [skill.text.trim()]
        );
        return {
          dir: at,
          listed: [],
          names,
          otherCopies,
          whole: whole.join("\n\n"),
        };
      });

      const install = Effect.fn("SkillsService.install")(function* (
        into: SkillInstallFolder
      ) {
        const folder = designSkillFolder(into);
        const at = path.join(paths.root, folder);
        // A copy there is the tool's own, replaced whole: no file of an older version stays.
        yield* Effect.gen(function* () {
          yield* fs.remove(at, { force: true, recursive: true });
          yield* Effect.forEach(design.installedFiles, ([file, text]) =>
            Effect.gen(function* () {
              const to = path.join(at, file);
              yield* fs.makeDirectory(path.dirname(to), { recursive: true });
              yield* fs.writeFileString(to, text);
            })
          );
        }).pipe(
          Effect.mapError(
            (error) =>
              new BadRequest({
                message: `Couldn’t write ${folder}: ${error.message}`,
              })
          )
        );
        yield* events.publish("skills", yield* list);
        return folder;
      });

      return SkillsService.of({ briefing, designSkill, install, list });
    })
  );
}

/**
 * The design skill the open project's agents are told now (ADR 0022), for what is worked out from
 * it outside a chat: a review round's rules, the MCP resources. None while no project is open,
 * where the caller has the tool's own.
 */
export const toldDesignSkillIn = (project: OpenProject["Service"]) =>
  project
    .service(SkillsService)((skills) => skills.designSkill)
    .pipe(
      Effect.map((told): ToldDesignSkill | undefined => told),
      // No project open is no choice of skill yet, not a failure.
      Effect.catchTag("NotConfigured", () => Effect.succeed(undefined))
    );
