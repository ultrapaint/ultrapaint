/** `ultrapaint`'s commands run as processes of their own, in a project whose server is played. */
import { createRequire } from "node:module";
import path from "node:path";
import { Effect, FileSystem, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

const tsx = createRequire(
  path.resolve(import.meta.dirname, "../../package.json")
).resolve("tsx/cli");

/** What the played server answers every request with. */
interface Played {
  readonly body: string;
  readonly status?: number;
  readonly type: string;
}

/** A project's server, played: it says it is ready, answers, and stops with its stdin. */
const serverAnswering = ({ body, status = 200, type }: Played) => `
import { createServer } from "node:http";
const server = createServer((request, response) => {
  response.writeHead(${status}, { "content-type": ${JSON.stringify(type)} });
  response.end(${JSON.stringify(body)});
});
server.listen(0, "127.0.0.1", () => {
  console.log(JSON.stringify({ url: "http://127.0.0.1:" + server.address().port }));
});
process.stdin.resume().on("end", () => process.exit());
`;

/** A folder with a project in it, whose settings file says `config`. */
export const aProjectFolder = Effect.fnUntraced(function* (
  config = '{ "designsDir": "designs" }'
) {
  const fs = yield* FileSystem.FileSystem;
  const dir = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  yield* fs.writeFileString(path.join(dir, "ultrapaint.config.json"), config);
  yield* fs.makeDirectory(path.join(dir, ".ultrapaint"));
  yield* fs.writeFileString(path.join(dir, ".ultrapaint", "mcp-token"), "test");
  return dir;
});

/**
 * `ultrapaint` with these arguments, run in `cwd` with no server running there: what it printed,
 * what it told on stderr, and its exit code. With `played`, that server is the one it starts.
 */
export const ranCommand = Effect.fnUntraced(function* (
  args: readonly string[],
  { cwd, played }: { readonly cwd: string; readonly played?: Played }
) {
  const fs = yield* FileSystem.FileSystem;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const aside = yield* fs.makeTempDirectoryScoped();
  const server = path.join(aside, "server.mjs");
  if (played) {
    yield* fs.writeFileString(server, serverAnswering(played));
  }
  const command = yield* spawner.spawn(
    ChildProcess.make(
      process.execPath,
      [
        tsx,
        "--tsconfig",
        path.resolve(import.meta.dirname, "../../tsconfig.json"),
        path.resolve(import.meta.dirname, "../bin.ts"),
        ...args,
        ...(played
          ? ["--serve", JSON.stringify([process.execPath, server])]
          : []),
        "--user-dir",
        path.join(aside, "user"),
      ],
      { cwd, forceKillAfter: "2 seconds", stdin: "ignore" }
    )
  );
  const textOf = (stream: typeof command.stdout) =>
    stream.pipe(Stream.decodeText(), Stream.mkString);
  const [said, told, code] = yield* Effect.all(
    [textOf(command.stdout), textOf(command.stderr), command.exitCode],
    { concurrency: "unbounded" }
  ).pipe(Effect.timeout("40 seconds"));
  return { exit: Number(code), said, told };
}, Effect.scoped);
