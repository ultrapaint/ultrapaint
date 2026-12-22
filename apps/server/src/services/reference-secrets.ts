/**
 * The secrets of the project's MCP server and S3 bucket references (ADR 0028), on their way in and out of the
 * settings: a secret given in the editor or pasted in a file is moved to the person's store and
 * replaced by where it is; the editor is told only whether each one is there, its last
 * characters, and why it cannot be used; a secret no reference names any more is forgotten; and a
 * chat's agent reaches a server through the editor, never holding a key on its command line.
 */
import type { McpServerConfig } from "@ultrapaint/acp/acp-agent";
import type { Settings } from "@ultrapaint/contracts/settings";
import {
  isKeyed,
  isShared,
  type KeyedReference,
  keptEntry,
  keysOwner,
  type McpReference,
  type Reference,
  type SecretEntry,
  secretId,
  sharedEntry,
} from "@ultrapaint/contracts/sources";
import { Effect, FileSystem, Path } from "effect";
import type { GatewayTarget } from "./mcp/reference-gateway.ts";
import { SecretFailure, type SecretStore } from "./secret-store.ts";

type Secrets = SecretStore["Service"];

/** Why a key written in a committed settings file is not used, as its row says it. */
export const COMMITTED_KEY =
  "The settings file holds this key in git: take it out, change the key, and add yours here";

/** A variable a server's command is started with: what a shell takes as a name. */
const VARIABLE_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export const mcpOf = (
  references: readonly Reference[]
): readonly McpReference[] =>
  references.filter(
    (reference): reference is McpReference => reference.storage === "mcp"
  );

/** The references with keys of their own: MCP servers and S3 buckets. */
export const keyedOf = (
  references: readonly Reference[]
): readonly KeyedReference[] => references.filter(isKeyed);

/** Whether any secret in the settings is still the secret itself, rather than where it is. */
export const holdsSecrets = (settings: Settings): boolean =>
  keyedOf(settings.references).some((reference) =>
    (reference.secrets ?? []).some((entry) => entry.value !== undefined)
  );

/** The ids of the secrets the settings keep in the person's store. */
export const storeIds = (settings: Settings): ReadonlySet<string> =>
  new Set(
    keyedOf(settings.references).flatMap((reference) =>
      (reference.secrets ?? []).flatMap((entry) =>
        entry.secret?.from === "store" ? [entry.secret.id] : []
      )
    )
  );

/** The settings with each keyed reference's secret entries mapped by `f`, in order. */
const mapSecrets = <E>(
  settings: Settings,
  f: (
    reference: KeyedReference,
    entry: SecretEntry
  ) => Effect.Effect<SecretEntry, E>
) =>
  Effect.map(
    Effect.forEach(settings.references, (reference) =>
      isKeyed(reference) && reference.secrets !== undefined
        ? Effect.map(
            Effect.forEach(reference.secrets, (entry) => f(reference, entry)),
            (secrets): Reference => ({ ...reference, secrets })
          )
        : Effect.succeed(reference)
    ),
    (references): Settings => ({ ...settings, references })
  );

/**
 * The settings with each secret given as itself moved to the person's store, under an id each
 * teammate keeps their own secret under too, and named by it. One given empty is left unset. A
 * shared server's entries are only ever the person's store, as each teammate reads them
 * (`sharedEntry`).
 */
export const seal = (secrets: Secrets, projectId: string, settings: Settings) =>
  mapSecrets(settings, (reference, given) => {
    const owner = keysOwner(reference);
    const entry = isShared(reference)
      ? sharedEntry(projectId, owner, given)
      : given;
    if (entry.value === undefined) {
      return Effect.succeed(keptEntry(entry));
    }
    if (entry.value.trim() === "") {
      return Effect.succeed({ name: entry.name } satisfies SecretEntry);
    }
    const id = secretId(projectId, owner, entry.name);
    return Effect.as(secrets.put(id, entry.value.trim()), {
      name: entry.name,
      secret: { from: "store", id },
    } satisfies SecretEntry);
  });

/**
 * The settings as the editor is told them: each secret with whether this person has it, and the
 * last characters of one kept in their store, never the secret. A variable is there when the
 * editor was started with it; a command's secret is read only when a chat needs it. A secret
 * still written as itself is one a committed file holds, which is not used.
 */
export const told = (
  secrets: Secrets,
  env: Readonly<Record<string, string>>,
  settings: Settings
) =>
  mapSecrets(settings, (_reference, entry) => {
    if (entry.value !== undefined) {
      return Effect.succeed({
        name: entry.name,
        problem: COMMITTED_KEY,
        set: false,
      });
    }
    const kept = keptEntry(entry);
    const { secret } = kept;
    if (secret === undefined) {
      return Effect.succeed({ ...kept, set: false });
    }
    switch (secret.from) {
      case "store":
        return Effect.map(secrets.told(secret.id), (state) => ({
          ...kept,
          ...state,
        }));
      case "env":
        return Effect.succeed(
          env[secret.name]
            ? { ...kept, set: true }
            : {
                ...kept,
                problem: `${secret.name} is not set where Ultrapaint was started`,
                set: false,
              }
        );
      default:
        return Effect.succeed({ ...kept, set: true });
    }
  });

/** A server a chat is given, before it is made into what the agent is told. */
type ChatServer =
  | { readonly kind: "gateway"; readonly target: GatewayTarget }
  | {
      readonly command: readonly [string, ...string[]];
      readonly env: readonly {
        readonly name: string;
        readonly value: string;
      }[];
      readonly kind: "command";
      readonly name: string;
    };

/** The MCP servers a chat is given (ADR 0028), and those it is not, with why. */
export interface ChatServers {
  readonly given: readonly {
    readonly name: string;
    readonly purpose: string;
    readonly server: ChatServer;
  }[];
  readonly withheld: readonly {
    readonly name: string;
    readonly reason: string;
  }[];
}

/** Each of a server's secrets, read; the first that cannot be fails, with why. */
const readSecrets = (secrets: Secrets, reference: McpReference) =>
  Effect.forEach(reference.secrets ?? [], (entry) => {
    if (entry.secret === undefined) {
      return Effect.fail(
        new SecretFailure({ message: `needs your ${entry.name}` })
      );
    }
    if (reference.command !== undefined && !VARIABLE_RE.test(entry.name)) {
      return Effect.fail(
        new SecretFailure({ message: `${entry.name} is no variable name` })
      );
    }
    return Effect.map(secrets.resolve(entry.secret), (value) => ({
      name: entry.name,
      value,
    }));
  });

/**
 * The MCP servers that are on, as a chat is given them: each secret read as the session opens,
 * for the gateway to send as a header to a server at an address, or to set in the environment of
 * one the agent starts. A server whose secret cannot be read is withheld, and so is one at an
 * address when the agent reaches servers only by command.
 */
export const serversFor = Effect.fnUntraced(function* (
  secrets: Secrets,
  references: readonly Reference[],
  http: boolean
) {
  const given: ChatServers["given"][number][] = [];
  const withheld: ChatServers["withheld"][number][] = [];
  for (const reference of mcpOf(references)) {
    if (!reference.enabled) {
      continue;
    }
    const { name, purpose } = reference;
    if (reference.url !== undefined && !http) {
      withheld.push({
        name,
        reason: "this agent reaches MCP servers only by a command",
      });
      continue;
    }
    const read = yield* Effect.result(readSecrets(secrets, reference));
    if (read._tag === "Failure") {
      withheld.push({ name, reason: read.failure.message });
      continue;
    }
    if (reference.url !== undefined) {
      given.push({
        name,
        purpose,
        server: {
          kind: "gateway",
          target: { headers: read.success, name, url: reference.url },
        },
      });
    } else if (reference.command !== undefined) {
      given.push({
        name,
        purpose,
        server: {
          command: reference.command,
          env: read.success,
          kind: "command",
          name,
        },
      });
    }
  }
  return { given, withheld } satisfies ChatServers;
});

/** A word as a POSIX shell reads it back exactly: in single quotes, each quote closed and escaped. */
const shellQuoted = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`;

/** What the wrapper runs: the variables in the file it is given, then the server's command. */
const WITH_VARIABLES = 'set -a; . "$0"; set +a; exec "$@"';

/**
 * A server the agent starts by its command, with its secrets in a file of the agent's own
 * temporary folder, only the person may read, and gone when the launch ends: the agent's command
 * line names the file, never a secret. Windows has no such shell, so there the agent is given the
 * variables themselves.
 */
export const commandServer = Effect.fnUntraced(function* (
  tmpDir: string,
  server: Extract<ChatServer, { readonly kind: "command" }>
) {
  const [command, ...args] = server.command;
  const path = yield* Path.Path;
  if (server.env.length === 0) {
    return {
      args,
      command,
      env: [],
      name: server.name,
    } satisfies McpServerConfig;
  }
  if (path.sep === "\\") {
    return {
      args,
      command,
      env: server.env,
      name: server.name,
    } satisfies McpServerConfig;
  }
  const fs = yield* FileSystem.FileSystem;
  const file = path.join(tmpDir, `mcp-${server.name}.env`);
  const lines = server.env.map(
    ({ name, value }) => `${name}=${shellQuoted(value)}\n`
  );
  yield* fs.writeFileString(file, lines.join(""), { mode: 0o600 });
  return {
    args: ["-c", WITH_VARIABLES, file, command, ...args],
    command: "/bin/sh",
    env: [],
    name: server.name,
  } satisfies McpServerConfig;
});
