/**
 * `ultrapaint check`'s reading of the server's answer (ADR 0017): the report it prints, the
 * pictures it keeps, and the exit code a CI job reads; and the command run as its own process.
 */
import { createRequire } from "node:module";
import path from "node:path";
import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { checkAnswerOf } from "./check-command.ts";
import { reportText } from "./services/mcp/build-check.ts";
import { relay } from "./testing/relay.ts";

const STARTS_WITH_NO_DIFFERENCES = /^No differences/;

/** The report the server writes on a check of /orders that found these differences. */
const reportOf = (differences: readonly string[]) =>
  reportText({
    differences: differences.length,
    numbered: differences.length,
    pictureOnly: false,
    reports: differences,
    what: "/orders against http://localhost:5173/orders",
  });

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");

/** The server's answer to a check that ran, as JSON-RPC carries it. */
const answered = (text: string, pictures: readonly string[] = [PNG]) => ({
  id: 1,
  jsonrpc: "2.0",
  result: {
    content: [
      { text, type: "text" },
      ...pictures.map((data) => ({
        data,
        mimeType: "image/png",
        type: "image",
      })),
    ],
  },
});

describe("ultrapaint check's answer", () => {
  it("exits 0 on the report of a build that matches, with its picture", () => {
    const answer = checkAnswerOf(answered(reportOf([])));
    assert.strictEqual(answer.exit, 0);
    assert.match(answer.text, STARTS_WITH_NO_DIFFERENCES);
    assert.lengthOf(answer.pictures, 1);
    assert.deepStrictEqual(
      [...(answer.pictures[0] ?? [])],
      [0x89, 0x50, 0x4e, 0x47]
    );
  });

  it("exits 1 on the report of any difference, with every line of it", () => {
    const answer = checkAnswerOf(
      answered(
        reportOf([
          "1. *New order* (new): radius 6 → 999",
          '2. Text "Status" → "State" (status)',
        ])
      )
    );
    assert.strictEqual(answer.exit, 1);
    assert.include(answer.text, "radius 6 → 999");
    assert.include(answer.text, 'Text "Status" → "State"');
  });

  it("exits 2 when the server could not make the check, saying why", () => {
    const failed = checkAnswerOf({
      id: 1,
      jsonrpc: "2.0",
      result: {
        content: [
          {
            text: "http://localhost:5173/orders does not answer (net::ERR_CONNECTION_REFUSED): start the build, or give its address as it runs",
            type: "text",
          },
        ],
        isError: true,
      },
    });
    assert.strictEqual(failed.exit, 2);
    assert.include(failed.text, "does not answer");
    assert.lengthOf(failed.pictures, 0);
  });

  it("exits 2 when the server refused the call, with its reason", () => {
    const refused = checkAnswerOf({
      error: { code: -32_602, message: "Unknown tool" },
      id: 1,
      jsonrpc: "2.0",
    });
    assert.strictEqual(refused.exit, 2);
    assert.strictEqual(refused.text, "Unknown tool");
  });

  it("exits 2 on an answer that is no server's", () => {
    assert.strictEqual(checkAnswerOf("<html>a proxy's page</html>").exit, 2);
  });
});

const tsx = createRequire(
  path.resolve(import.meta.dirname, "../package.json")
).resolve("tsx/cli");

/** A project's server, played: it says it is ready, answers every check, and stops with its stdin. */
const aServerAnswering = (report: string) => `
import { createServer } from "node:http";
const server = createServer((request, response) => {
  response.setHeader("content-type", "application/json");
  response.end(${JSON.stringify(JSON.stringify(answered(report, [])))});
});
server.listen(0, "127.0.0.1", () => {
  console.log(JSON.stringify({ url: "http://127.0.0.1:" + server.address().port }));
});
process.stdin.resume().on("end", () => process.exit());
`;

/** `ultrapaint check` run in a project no server runs for, starting one that answers `report`. */
const checkedAlone = (report: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const project = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
    const server = path.join(project, "server.mjs");
    yield* fs.writeFileString(server, aServerAnswering(report));
    yield* fs.writeFileString(
      path.join(project, "ultrapaint.config.json"),
      "{}"
    );
    yield* fs.makeDirectory(path.join(project, ".ultrapaint"));
    yield* fs.writeFileString(
      path.join(project, ".ultrapaint", "mcp-token"),
      "test"
    );
    const command = yield* spawner.spawn(
      ChildProcess.make(
        process.execPath,
        [
          tsx,
          "--tsconfig",
          path.resolve(import.meta.dirname, "../tsconfig.json"),
          path.resolve(import.meta.dirname, "bin.ts"),
          "check",
          "/orders",
          "--url",
          "http://localhost:5173/orders",
          "--serve",
          JSON.stringify([process.execPath, server]),
          "--user-dir",
          path.join(project, "user"),
        ],
        { cwd: project, forceKillAfter: "2 seconds", stdin: "ignore" }
      )
    );
    const [said, code] = yield* Effect.all(
      [
        command.stdout.pipe(Stream.decodeText(), Stream.mkString),
        command.exitCode,
      ],
      { concurrency: "unbounded" }
    ).pipe(Effect.timeout("40 seconds"));
    return { exit: Number(code), said };
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer));

describe.skipIf(relay === undefined)(
  "ultrapaint check that starts the project's server",
  () => {
    // real clock: the command is a process of its own.
    it.live(
      "ends with its report's exit code once it has printed it",
      () =>
        Effect.gen(function* () {
          const report = reportOf(["1. *New order* (new): radius 6 → 999"]);
          const { exit, said } = yield* checkedAlone(report);
          assert.strictEqual(said.trim(), report.trim());
          assert.strictEqual(exit, 1);
        }),
      60_000
    );
  }
);
