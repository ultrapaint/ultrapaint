/**
 * The relay's program (`apps/relay`, ADR 0003): where it is, and how a command becomes it. `ultrapaint
 * mcp` is the relay itself, in the process the agent started, with nothing of Node left beside it.
 *
 * It loads next to nothing: the server's entry asks it before any code is kept compiled
 * (`entry.ts`).
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { systemStateFolder } from "@ultrapaint/contracts/system-folders";
import { SKILL_DIR_ENV } from "./skills/skill-dir-env.ts";

/**
 * Where the build puts it: beside the server's bundle, or in the relay's own package when the
 * server runs from its sources.
 */
const relayDir = import.meta.filename.endsWith(".ts")
  ? path.resolve(import.meta.dirname, "../../relay/dist")
  : path.join(import.meta.dirname, "relay");

const PROGRAM = "ultrapaint-relay";
const FACTS = "relay.json";

interface Relay {
  /** What it says of its own (`relay-facts.ts`). */
  readonly facts: string;
  readonly program: string;
}

/** The program for this system, or why there is none. */
export const relayProgram = (): Relay | { readonly missing: string } => {
  const system = `${process.platform}-${process.arch}`;
  const relay = {
    facts: path.join(relayDir, FACTS),
    program: path.join(relayDir, system, PROGRAM),
  };
  const absent = [relay.program, relay.facts].find((file) => !existsSync(file));
  return absent === undefined
    ? relay
    : {
        missing: `This build of Ultrapaint has no ultrapaint mcp for ${system}: ${absent} is not there.`,
      };
};

/** Where what the relay needs is kept for it, by its contents: not a folder an agent writes. */
const kept = () => {
  const state = systemStateFolder({
    env: process.env,
    home: homedir(),
    platform: process.platform,
  });
  // Relative with no home: it would land in the project (`entry.ts`).
  return path.isAbsolute(state)
    ? path.join(state, "ultrapaint", "relay")
    : mkdtempSync(path.join(tmpdir(), "ultrapaint-relay-"));
};

/** How long what was kept stays once something else is: a relay about to start from it has. */
const KEPT_MS = 24 * 60 * 60 * 1000;

/**
 * Keeps files together in a folder named by what is in them, and says where. What was kept before
 * goes, but for what another start may be about to run: a relay already running has its program
 * open.
 */
const keep = (files: Readonly<Record<string, string | Uint8Array>>) => {
  const hash = createHash("sha256");
  for (const contents of Object.values(files)) {
    hash.update(contents);
  }
  const all = kept();
  const own = path.join(all, hash.digest("hex").slice(0, 16));
  if (existsSync(own)) {
    return own;
  }
  mkdirSync(all, { recursive: true });
  for (const name of readdirSync(all)) {
    const older = path.join(all, name);
    const since = statSync(older, { throwIfNoEntry: false })?.mtimeMs;
    if (since !== undefined && Date.now() - since > KEPT_MS) {
      rmSync(older, { force: true, recursive: true });
    }
  }
  // Whole at once: another start finds all of it or none.
  const whole = mkdtempSync(path.join(all, "new-"));
  for (const [name, contents] of Object.entries(files)) {
    writeFileSync(path.join(whole, name), contents, { mode: 0o755 });
  }
  try {
    renameSync(whole, own);
  } catch (error) {
    // Another start kept the same meanwhile.
    if (!existsSync(own)) {
      throw error;
    }
  }
  return own;
};

/** What the command answers itself, as every command does. */
const ANSWERED = new Set(["--help", "-h", "--version", "-v"]);

/**
 * Whether a command's arguments ask for the relay as the build made it. One that answers about a
 * skill folder of the person's own (`ULTRAPAINT_SKILL_DIR`) needs that skill read first, which
 * `mcp-command.ts` does.
 */
export const startsRelay = (args: readonly string[]) =>
  args[0] === "mcp" &&
  !args.some((arg) => ANSWERED.has(arg)) &&
  !process.env[SKILL_DIR_ENV];

/**
 * Where the relay can be started from, once this process is no more: where the build put it, or a
 * copy kept for it.
 */
const lasting = (relay: Relay, ownFacts: string | undefined): Relay => {
  let { facts, program } = relay;
  // An AppImage is mounted for as long as its own process runs, which this one is no more.
  if (process.env.APPDIR && relayDir.startsWith(process.env.APPDIR)) {
    const copy = keep({
      [FACTS]: readFileSync(facts),
      [PROGRAM]: readFileSync(program),
    });
    facts = path.join(copy, FACTS);
    program = path.join(copy, PROGRAM);
  }
  if (ownFacts !== undefined) {
    facts = path.join(keep({ [FACTS]: ownFacts }), FACTS);
  }
  return { facts, program };
};

/**
 * Turns this process into the relay (`execve`), with the arguments `ultrapaint mcp` was given and
 * other facts than the build's when they are given (`ownFacts`). It comes back only to say why it
 * could not.
 */
export const becomeRelay = (
  args: readonly string[],
  ownFacts?: string
): { readonly missing: string } => {
  const relay = relayProgram();
  if ("missing" in relay) {
    return relay;
  }
  if (process.execve === undefined) {
    return { missing: "ultrapaint mcp needs Node.js 24 or newer." };
  }
  let from: Relay;
  try {
    from = lasting(relay, ownFacts);
  } catch (error) {
    return {
      missing: `ultrapaint mcp could not be kept to start from: ${String(error)}`,
    };
  }
  // The desktop app's binary as Node (`launcher.ts`), which a server started later is told anew.
  const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
  return process.execve(
    from.program,
    [from.program, "--facts", from.facts, "mcp", ...args],
    env
  );
};
