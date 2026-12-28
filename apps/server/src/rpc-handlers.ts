import { BadRequest, NotFound } from "@ultrapaint/contracts/errors";
import {
  type EventName,
  type EventPayload,
  eventNames,
  UltrapaintRpcs,
} from "@ultrapaint/contracts/rpc";
import type { Settings } from "@ultrapaint/contracts/settings";
import { Clock, Effect, FileSystem, type Stream } from "effect";
import { AppLog } from "./app-log.ts";
import { EventBus } from "./events.ts";
import { lineOfKey } from "./line-of-key.ts";
import { OpenProject, ProjectManager } from "./project.ts";
import { CodeEditor } from "./services/code-editor.ts";
import { CodeSources } from "./services/code-sources.ts";
import { CommentsService } from "./services/comments.ts";
import { ComponentService } from "./services/components.ts";
import { DesignMd } from "./services/design-md.ts";
import { DesignSystemService } from "./services/design-system.ts";
import { DesignSystemSetupService } from "./services/design-system-setup.ts";
import { DesignSystemSyncService } from "./services/design-system-sync.ts";
import { DocumentService } from "./services/documents.ts";
import { EditService } from "./services/edit.ts";
import { EditorSelection } from "./services/editor-selection.ts";
import { FigmaImportService } from "./services/figma-import.ts";
import { GitService } from "./services/git.ts";
import { History } from "./services/history.ts";
import { ImplementationService } from "./services/implementation.ts";
import { McpAccess } from "./services/mcp/access.ts";
import { OutsideAgents } from "./services/outside-agents.ts";
import { PageBriefs } from "./services/page-briefs.ts";
import { PagePngs } from "./services/page-pngs.ts";
import { PagesService } from "./services/pages.ts";
import { PatternService } from "./services/patterns.ts";
import { ProfileService } from "./services/profile.ts";
import { ProjectImages } from "./services/project-images.ts";
import { ProjectPaths } from "./services/project-paths.ts";
import { ReviewLoop } from "./services/review/review-loop.ts";
import { Screenshots } from "./services/screenshots.ts";
import { SecretStore } from "./services/secret-store.ts";
import { SettingsService } from "./services/settings.ts";
import { SetupService } from "./services/setup.ts";
import { SetupSteps } from "./services/setup-steps.ts";
import { SkillsService } from "./services/skills.ts";
import { AgentConfigs } from "./services/threads/agent-configs.ts";
import { AgentDiscovery } from "./services/threads/agent-discovery.ts";
import { AgentSandbox } from "./services/threads/agent-sandbox.ts";
import { ChatPreferences } from "./services/threads/chat-preferences.ts";
import { SlashCommands } from "./services/threads/commands.ts";
import {
  type ThreadSession,
  ThreadSessions,
} from "./services/threads/thread-session.ts";
import { ThreadStore } from "./services/threads/thread-store.ts";
import { Thumbnails } from "./services/thumbnails.ts";
import { VariationRounds } from "./services/variation-rounds.ts";
import { VariationsService } from "./services/variations.ts";

const RECENT_LOG_LINES = 200;

/** One handler per RPC. They only route: every decision lives in a service. */
export const RpcHandlers = UltrapaintRpcs.toLayer(
  Effect.gen(function* () {
    const setup = yield* SetupService;
    const codeSources = yield* CodeSources;
    const settingsService = yield* SettingsService;
    const secrets = yield* SecretStore;
    /** What the open project's settings answer; a request with no project open is refused. */
    const withProject = <A, E>(
      act: (settings: Settings) => Effect.Effect<A, E>
    ): Effect.Effect<A, E | BadRequest> =>
      Effect.flatMap(
        settingsService.get,
        (settings): Effect.Effect<A, E | BadRequest> =>
          settings === null
            ? Effect.fail(new BadRequest({ message: "No project is open." }))
            : act(settings)
      );
    const project = yield* ProjectManager;
    const open = yield* OpenProject;
    const events = yield* EventBus;
    const log = yield* AppLog;
    const agents = yield* AgentConfigs;
    const store = yield* ThreadStore;
    const preferences = yield* ChatPreferences;
    const discovery = yield* AgentDiscovery;
    const reviews = yield* ReviewLoop;
    const sandbox = yield* AgentSandbox;
    const threads = yield* ThreadSessions;
    /**
     * What a thread's session does: once for a command id the editor made for it, a request
     * sent again answered as the first one was (ADR 0019).
     */
    const thread = <A, E>(
      threadId: string,
      act: (session: ThreadSession) => Effect.Effect<A, E>,
      commandId?: string
    ) => threads.command(commandId, Effect.flatMap(threads.of(threadId), act));
    const access = yield* McpAccess;
    const outsideAgents = yield* OutsideAgents;
    const selection = yield* EditorSelection;
    const commands = yield* SlashCommands;
    const screenshots = yield* Screenshots;
    const dsSetup = yield* DesignSystemSetupService;
    const setupSteps = yield* SetupSteps;
    const profile = yield* ProfileService;
    const sync = yield* DesignSystemSyncService;

    const pages = open.service(PagesService);
    const pageBriefs = open.service(PageBriefs);
    const pagePngs = open.service(PagePngs);
    const comments = open.service(CommentsService);
    const edit = open.service(EditService);
    const git = open.service(GitService);
    const history = open.service(History);
    const documents = open.service(DocumentService);
    const designSystem = open.service(DesignSystemService);
    const designMd = open.service(DesignMd);
    const thumbnails = open.service(Thumbnails);
    const skills = open.service(SkillsService);
    const figma = open.service(FigmaImportService);
    const components = open.service(ComponentService);
    const patterns = open.service(PatternService);
    const implementation = open.service(ImplementationService);
    const variations = open.service(VariationsService);
    const rounds = open.service(VariationRounds);
    const projectPaths = open.service(ProjectPaths);
    const codeEditor = yield* CodeEditor;
    const fs = yield* FileSystem.FileSystem;
    const images = open.service(ProjectImages);

    // Every event as the bus carries it, but a screenshot request: an editor listening for those
    // is one that can draw, which the screenshots count.
    const eventHandlers = {
      ...(Object.fromEntries(
        eventNames.map((name) => [`events.${name}`, () => events.follow(name)])
      ) as {
        readonly [E in EventName as `events.${E}`]: () => Stream.Stream<
          EventPayload<E>
        >;
      }),
      "events.screenshot": () => screenshots.requests,
    };

    return UltrapaintRpcs.of({
      "agents.discover": ({ agentId }) => discovery.discover(agentId),
      "agents.list": () => agents.list,
      "agents.options": () => preferences.options,
      "agents.sandbox": () =>
        Effect.succeed({
          available: sandbox.available,
          platform: sandbox.platform,
          ...(sandbox.problem !== undefined && { problem: sandbox.problem }),
        }),
      "agents.signedIn": ({ agentId }) => reviews.signedIn(agentId),
      "assets.upload": (input) => documents((d) => d.upload(input)),
      "canvas.get": ({ canvas }) => pages((s) => s.readCanvas(canvas)),
      "canvas.place": (input) =>
        documents((d) =>
          Effect.map(d.place(input), ({ changes }) => ({ changes }))
        ),
      "canvas.set": ({ canvas, frames }) =>
        pages((s) => s.writeFrames(canvas, frames)),
      "canvas.setAnimations": ({ animations, canvas, label }) =>
        pages((s) => s.writeAnimations(canvas, animations, label)),
      "canvases.create": ({ name }) => pages((s) => s.createCanvas(name)),
      "canvases.delete": ({ id }) => pages((s) => s.deleteCanvas(id)),
      "canvases.duplicate": ({ id, name }) =>
        pages((s) => s.duplicateCanvas(id, name)),
      "canvases.rename": ({ id, name }) =>
        pages((s) => s.renameCanvas(id, name)),
      "canvases.reorder": ({ order }) => pages((s) => s.reorderCanvases(order)),

      "chat.defaults": () => preferences.defaults,
      "chat.setDefaults": (defaults) => preferences.setDefaults(defaults),

      "code.write": ({ node, ...options }) =>
        designSystem((d) =>
          Effect.map(d.codeOf(node, options), (code) => ({
            code,
            language: options.format ?? "tsx",
          }))
        ),
      "commands.list": () => Effect.succeed(commands.list),
      "comments.create": (input) => comments((c) => c.create(input)),
      "comments.delete": ({ id, canvas }) =>
        comments((c) => c.delete(canvas, id)),
      "comments.deleteReply": ({ id, replyId, canvas }) =>
        comments((c) => c.deleteReply(canvas, id, replyId)),
      "comments.list": ({ canvas }) => comments((c) => c.list(canvas)),
      "comments.reply": (input) => comments((c) => c.reply(input)),
      "comments.update": (input) => comments((c) => c.update(input)),
      "components.change": ({ change, name }) =>
        components((c) => c.change(name, change)),
      "components.create": ({ name }) => components((c) => c.create(name)),
      "components.fromDefault": ({ name }) =>
        components((c) => c.fromDefault(name)),
      "components.list": () => components((c) => c.list),
      "components.makeApp": ({ id, name, nodeIds }) =>
        components((c) => c.makeApp(id, nodeIds, name)),
      "components.remove": ({ name }) => components((c) => c.remove(name)),
      "designSystem.detect": () => designSystem((d) => d.detect),
      "designSystem.edit": ({ component, edits, label, ops }) =>
        designSystem((d) => d.edit(ops, label, { component, edits })),
      "designSystem.get": () => designSystem((d) => d.get),
      "designSystem.placeDocument": () => designSystem((d) => d.placeDocument),
      "designSystem.setSection": ({ name, text }) =>
        designMd((m) => m.setSection(name, text)),
      "designSystem.write": ({ designSystem: input, document }) =>
        designSystem((d) =>
          Effect.map(d.write(input, document), ({ findings }) => ({
            findings,
          }))
        ),
      "documents.apply": (input) =>
        documents((d) =>
          Effect.map(d.apply(input), ({ changes, created }) => ({
            changes,
            created,
          }))
        ),
      "documents.get": ({ doc }) => documents((d) => d.get(doc)),
      "documents.list": ({ canvas }) => documents((d) => d.list(canvas)),
      "dsSetup.audit": () => dsSetup.audit,
      "dsSetup.batchPreview": ({ batchId }) => dsSetup.batchPreview(batchId),
      "dsSetup.complete": ({ step }) => dsSetup.complete(step),
      "dsSetup.get": () => dsSetup.get,
      "dsSetup.inventory": () => dsSetup.inventory,
      "dsSetup.mapping": () => dsSetup.mapping,
      "dsSetup.redo": ({ step }) => setupSteps.redo(step),
      "dsSetup.redoPreview": ({ step }) => dsSetup.redoPreview(step),
      "dsSetup.resume": ({ step }) => dsSetup.resume(step),
      "dsSetup.revertBatch": ({ batchId }) => setupSteps.revertBatch(batchId),
      "dsSetup.setMapping": ({ changes }) =>
        Effect.map(dsSetup.setMapping(changes, "user"), (r) => ({
          mapping: r.mapping,
          problems: r.problems,
        })),
      "dsSetup.start": ({ mode, step }) => setupSteps.start(step, mode),
      "dsSetup.stop": ({ step }) => setupSteps.stop(step),
      "edit.redo": () => edit((e) => e.redo),
      "edit.state": () => edit((e) => e.state),
      "edit.undo": () => edit((e) => e.undo),

      ...eventHandlers,
      "editor.select": ({ nodes }) => selection.set(nodes),
      // A file of the repository in the person's code editor, at the line of a key (ADR 0016).
      "files.open": ({ at, path }) =>
        projectPaths((paths) =>
          Effect.gen(function* () {
            const file = yield* paths.resolve(path);
            const text = yield* fs
              .readFileString(file)
              .pipe(
                Effect.mapError(
                  () => new NotFound({ message: `${path} can't be read` })
                )
              );
            yield* codeEditor.open(
              file,
              at === undefined ? undefined : lineOfKey(text, at)
            );
          })
        ),
      "git.commit": ({ message, paths }) =>
        git((g) => Effect.map(g.commit(message, paths), (sha) => ({ sha }))),
      "git.diff": ({ path }) => git((g) => g.diff(path)),

      "git.status": () => git((g) => g.status),
      "history.compare": ({ id }) => history((h) => h.compare(id)),
      "history.get": () => history((h) => h.get),
      "history.rename": ({ id, name }) => history((h) => h.rename(id, name)),
      "history.restore": ({ id }) => history((h) => h.restore(id)),
      "history.save": ({ id, name }) => history((h) => h.save(name, id)),
      "history.view": ({ id }) => history((h) => h.view(id)),
      "implementation.changes": ({ target }) =>
        implementation((s) => s.changes(target)),
      "implementation.list": () => implementation((s) => s.list),
      "implementation.mark": ({ files, target }) =>
        implementation((s) => s.mark(target, files)),
      "implementation.setReady": ({ ready, target }) =>
        implementation((s) => s.setReady(target, ready)),
      "implementation.setReadyAll": ({ ready, targets }) =>
        implementation((s) =>
          Effect.map(s.setReadyAll(targets, ready), (changed) => ({
            changed,
          }))
        ),
      "implementation.unbind": ({ target }) =>
        implementation((s) => s.unbind(target)),
      "implementation.unmarkExploration": ({ target }) =>
        implementation((s) => s.setExploration(target, false)),
      "logs.recent": () => log.recent(RECENT_LOG_LINES),
      "mcp.connectAgent": ({ agentId }) => outsideAgents.connect(agentId),
      "mcp.connection": () => access.connection,
      "mcp.outsideAgents": () => outsideAgents.state,
      "pages.companions": () =>
        Effect.all({
          brief: Effect.map(
            pageBriefs((s) => s.written),
            (files) => files.length
          ),
          png: pagePngs((s) => s.state),
        }),
      "pages.copyTo": ({ ids, move, target }) =>
        pages((s) => s.copyTo(ids, target, move)),
      "pages.create": ({ canvas, name, route, template }) =>
        pages((s) => s.create(canvas, { name, route }, template)),
      "pages.createState": ({ id, state }) =>
        pages((s) => s.createState(id, state)),
      "pages.delete": ({ ids }) => pages((s) => Effect.asVoid(s.delete(ids))),
      "pages.duplicate": ({ id }) => pages((s) => s.duplicate(id)),

      "pages.list": () => pages((s) => s.list),
      "pages.redrawPngs": ({ replace }) => pagePngs((s) => s.redraw(replace)),
      "pages.removeCompanions": ({ kind }) =>
        Effect.map(
          kind === "brief"
            ? pageBriefs((s) => s.remove)
            : pagePngs((s) => s.remove),
          ({ left, removed }) => ({ left, removed: removed.length })
        ),
      "pages.rename": ({ id, name }) => pages((s) => s.rename(id, name)),
      "pages.setRoute": ({ id, route }) => pages((s) => s.setRoute(id, route)),
      "patterns.list": () => patterns((p) => p.list),
      "patterns.remove": ({ name }) => patterns((p) => p.remove(name)),
      "pictures.serve": () => screenshots.pictureRequests,
      "profile.get": () => profile.get,
      "profile.set": (input) => profile.set(input),

      "project.images": () => images((i) => i.found),
      "project.info": () => project.info,

      "screenshots.deliver": (result) => screenshots.deliver(result),

      "settings.cloneCode": ({ into, remote }) =>
        withProject((settings) => codeSources.clone(remote, into, settings)),
      "settings.codeSource": ({ folder }) =>
        withProject((settings) => codeSources.propose(folder, settings)),
      "settings.keyKeeping": () => Effect.succeed(secrets.keeping),
      "settings.locateCode": ({ folder, remote }) =>
        withProject((settings) => codeSources.locate(remote, folder, settings)),
      "settings.moveDesigns": ({ place }) => project.moveDesigns(place),
      "settings.persist": (input) => project.persist(input),
      "settings.planMove": ({ place }) => project.planMove(place),
      "settings.projectFile": () => project.projectFile,
      "settings.refreshReference": ({ name }) => project.refreshReference(name),
      "settings.renameConfig": () => project.renameConfig,
      // A setting changed is a change too: an unsaved session saves on it (ADRs 0007 and 0004).
      "settings.set": (input) =>
        Effect.tap(project.set(input), (validation) =>
          validation.ok ? project.changed : Effect.void
        ),
      "setup.createDesigns": (input) => setup.createDesigns(input),
      "setup.detect": ({ repoPath }) => setup.detect(repoPath),
      // The open project's latest Figma import starts the application's theme.
      "setup.scaffold": (input) =>
        setup.scaffold(
          input,
          figma((f) => f.theme)
        ),
      "skills.install": ({ into }) => skills((s) => s.install(into)),
      "skills.list": () => skills((s) => s.list),
      "sync.apply": ({ decisions, only, source, tokens }) =>
        sync.apply(source, decisions, only, tokens),
      "sync.match": ({ entries, source }) =>
        sync.match(source, entries, "user"),
      "sync.plan": () => sync.plan,
      "sync.tokens": ({ source }) => sync.tokens(source),
      "threads.answer": ({ answers, commandId, itemId, threadId }) =>
        thread(threadId, (s) => s.answer(itemId, answers), commandId),
      "threads.cancel": ({ commandId, threadId }) =>
        thread(threadId, (s) => s.cancel, commandId),
      "threads.create": ({ agentId, from, purpose, title }) =>
        threads.create({ agentId, from, purpose, title }),
      "threads.decline": ({ commandId, itemId, threadId }) =>
        thread(threadId, (s) => s.cards.decline(itemId), commandId),
      "threads.delete": ({ threadId }) => threads.delete(threadId),
      "threads.editQueued": ({ commandId, edit: change, id, threadId }) =>
        thread(threadId, (s) => s.editQueued(id, change), commandId),
      "threads.follow": ({ afterSequence, run, threadId }) =>
        store.follow(threadId, afterSequence, run),
      "threads.forceStop": ({ threadId }) =>
        thread(threadId, (s) => s.forceStop),
      "threads.items": ({ threadId }) => store.items(threadId),
      "threads.list": () => store.list,
      "threads.moveQueued": ({ before, commandId, id, threadId }) =>
        thread(threadId, (s) => s.moveQueued(id, before), commandId),
      "threads.permission": ({ commandId, optionId, requestId, threadId }) =>
        thread(threadId, (s) => s.cards.choose(requestId, optionId), commandId),
      // A prompt is a change of the person's: an unsaved session saves first (ADR 0007).
      "threads.prompt": ({ commandId, ...input }) =>
        thread(
          input.threadId,
          (s) => Effect.andThen(project.changed, s.prompt(input)),
          commandId
        ),
      // The designer's own title for a chat (ADR 0019): `named` keeps it from the agent's.
      "threads.rename": Effect.fnUntraced(function* ({ threadId, title }) {
        if (!(yield* store.get(threadId))) {
          return yield* new NotFound({ message: `unknown thread ${threadId}` });
        }
        const given = title.trim();
        if (!given) {
          return yield* new BadRequest({
            message: "a chat's title is not empty",
          });
        }
        yield* store.update(
          threadId,
          { named: true, title: given },
          { news: false }
        );
      }),
      "threads.sendQueued": ({ commandId, id, threadId }) =>
        thread(threadId, (s) => s.sendNow(id), commandId),
      "threads.setAgent": ({ threadId, agentId }) =>
        thread(threadId, (s) => s.switchAgent(agentId)),
      "threads.setConfigOption": ({ threadId, optionId, value }) =>
        thread(threadId, (s) => s.setConfigOption(optionId, value)),
      "threads.setMode": ({ threadId, modeId }) =>
        thread(threadId, (s) => s.setMode(modeId)),
      // The design's own review settings: kept on the thread, read when its next review starts.
      "threads.setReview": Effect.fnUntraced(function* ({ review, threadId }) {
        if (!(yield* store.get(threadId))) {
          return yield* new NotFound({ message: `unknown thread ${threadId}` });
        }
        yield* store.update(threadId, { review: review ?? undefined });
      }),
      // The chat's own design skills (ADR 0019): kept on the thread, told from its next prompt.
      "threads.setSkills": Effect.fnUntraced(function* ({
        skills: chosen,
        threadId,
      }) {
        if (!(yield* store.get(threadId))) {
          return yield* new NotFound({ message: `unknown thread ${threadId}` });
        }
        yield* store.update(threadId, { skills: chosen ?? undefined });
      }),
      // A chat put aside from the list, or brought back (ADR 0019).
      "threads.settle": Effect.fnUntraced(function* ({ settled, threadId }) {
        if (!(yield* store.get(threadId))) {
          return yield* new NotFound({ message: `unknown thread ${threadId}` });
        }
        const settledAt = settled ? yield* Clock.currentTimeMillis : undefined;
        yield* store.update(threadId, { settledAt }, { news: false });
      }),
      "threads.unqueue": ({ commandId, id, threadId }) =>
        thread(threadId, (s) => s.unqueue(id), commandId),
      "thumbnails.get": ({ key }) => thumbnails((t) => t.get(key)),
      "thumbnails.put": ({ dataUrl, key, name }) =>
        thumbnails((t) => t.put(key, name, dataUrl)),
      "variations.add": (target) => variations((v) => v.add(target)),
      "variations.clear": (target) => variations((v) => v.clear(target)),
      "variations.list": ({ canvas }) =>
        Effect.all({
          listed: variations((v) => v.list(canvas)),
          rounds: rounds((r) => r.list),
        }).pipe(
          Effect.map(({ listed, rounds: under }) => ({
            ...listed,
            rounds: under,
          }))
        ),
      "variations.remove": ({ doc, node, variation }) =>
        variations((v) => v.remove({ doc, node }, variation)),
      "variations.rename": ({ doc, name, node, variation }) =>
        variations((v) => v.rename({ doc, node }, variation, name)),
      "variations.use": ({ doc, node, variation }) =>
        variations((v) => v.use({ doc, node }, variation)),
      "variations.useTree": ({ doc, name, node, tree }) =>
        variations((v) => v.useTree({ doc, node }, name, tree)),
    });
  })
);
