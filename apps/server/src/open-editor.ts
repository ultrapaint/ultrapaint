/**
 * What the `ultrapaint` command says and does once the editor answers (ADR 0005): its address, the
 * ones other machines reach it at when it listens on every interface, and the browser opened on it.
 */
import { isIPv4 } from "node:net";
import { Console, Effect } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { isWildcard } from "./config.ts";

/** What opens an address in the person's browser on each system; Linux and the rest: `xdg-open`. */
const OPENERS: Partial<
  Record<NodeJS.Platform, readonly [string, ...string[]]>
> = {
  darwin: ["open"],
  win32: ["cmd", "/c", "start", ""],
};

/** Where another machine reaches what answers at `url`: the same port, at `address`. */
const atAddress = (url: string, address: string) => {
  const there = new URL(url);
  there.hostname = address;
  return there.origin;
};

const openBrowser = Effect.fnUntraced(function* (url: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const [command, ...args] = OPENERS[process.platform] ?? ["xdg-open"];
  const child = yield* spawner.spawn(
    ChildProcess.make(command, [...args, url], {
      // Not the project: Windows looks for the command in the folder it is started in first.
      cwd: import.meta.dirname,
      stderr: "inherit",
      stdin: "ignore",
      stdout: "inherit",
    })
  );
  yield* child.exitCode;
}, Effect.scoped);

export const showEditor = Effect.fnUntraced(function* (options: {
  /** The machine's addresses, as `ServerConfig.machine` reads them. */
  readonly addresses: () => readonly string[];
  /** The address the server was told to listen on. */
  readonly host: string;
  /** Whether to open the browser, or only say where the editor is. */
  readonly open: boolean;
  /** Whether stdout is kept for another: the address is said on stderr then. */
  readonly toStderr: boolean;
  readonly url: string;
}) {
  const { host, url } = options;
  const say = options.toStderr ? Console.error : Console.log;
  yield* say(`[ultrapaint] ${url}`);
  if (isWildcard(host)) {
    for (const address of options.addresses()) {
      if (isIPv4(address) && !address.startsWith("127.")) {
        yield* say(`[ultrapaint] from the network: ${atAddress(url, address)}`);
      }
    }
  }
  if (options.open) {
    // No browser to open is no reason to stop: the address is said above.
    yield* Effect.ignore(openBrowser(url));
  }
});
