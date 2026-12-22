#!/usr/bin/env node
/**
 * The `ultrapaint` command as the package has it, bundled as `cli.mjs` by `pack.ts` beside the
 * server's bundle (`server/`) and the editor's build (`web/`). It is the server itself, in this
 * process, told to serve that build and to open the browser on it (ADR 0005): a second process
 * that only watches the first costs its start and its memory for as long as the editor is open.
 * It loads nothing of its own, so that what it does load is kept compiled
 * (`apps/server/src/entry.ts`). A checkout's command is `command.ts`.
 */
import path from "node:path";
import {
  ANSWERS,
  ASKS_SERVER,
  INFORMATIONAL,
  serveEnvironment,
} from "./command-line.ts";

/** How long a command told to stop may take before it is stopped as it is. */
const STOP_MS = 3000;

const args = process.argv.slice(2);
const subcommand = args[0] ?? "";
const given = (name: string) =>
  args.some((arg) => arg === name || arg.startsWith(`${name}=`));

const serves = !(
  ANSWERS.has(subcommand) ||
  ASKS_SERVER.has(subcommand) ||
  args.some((arg) => INFORMATIONAL.has(arg))
);

if (serves && given("--dev")) {
  console.error(
    "[ultrapaint] --dev runs a checkout's sources, and this package has none"
  );
  process.exit(1);
}

if (!serves) {
  // Whether to open the browser means nothing to these, and is no reason to refuse them.
  process.argv = process.argv.filter(
    (arg) => arg !== "--open" && arg !== "--no-open"
  );
}

if (ASKS_SERVER.has(subcommand)) {
  Object.assign(process.env, serveEnvironment());
}

if (serves) {
  if (!given("--web-dist")) {
    process.argv.push("--web-dist", path.join(import.meta.dirname, "web"));
  }
  // Whoever asks for the ready line opens the editor: the desktop app, over SSH too.
  if (!(given("--ready-json") || given("--open") || given("--no-open"))) {
    process.argv.push("--open");
  }
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    setTimeout(() => process.exit(1), STOP_MS).unref();
  });
}

await import(new URL("server/bin.mjs", import.meta.url).href);
