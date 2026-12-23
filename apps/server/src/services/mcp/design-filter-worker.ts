/**
 * The worker a filter runs in (`design-filter.ts`): jq over a page at a time, in a thread that is
 * ended when it takes too long. jq is WebAssembly, so a filter reaches what this module gives it and
 * nothing else: its files are in memory and hold none of the machine's, there is no network, and its
 * environment is made up.
 *
 * jq writes through one imported function and grows its memory through another. Both are ours here:
 * what a filter writes is kept only while it fits, and counted past that, so an endless one takes no
 * more memory than a short one; and its memory stops at `HEAP_LIMIT`.
 */
import { readFile } from "node:fs/promises";
import { parentPort, workerData } from "node:worker_threads";
import { loadJq } from "jq-wasm";

/** A page as a filter is run on it. */
export interface FilterPage {
  /** The characters its heading takes in the answer. */
  readonly heading: number;
  /** The JSON the filter reads. */
  readonly json: string;
}

export interface FilterJob {
  readonly filter: string;
  /** jq's WebAssembly, a file. */
  readonly jqFile: string;
  /** The characters the answer may hold: each page's heading and its results, a line each. */
  readonly limit: number;
  readonly pages: readonly FilterPage[];
}

export type FilterAnswer =
  | {
      readonly _tag: "Found";
      /** The results left out: the first that did not fit, and all after it. */
      readonly more: number;
      /** What it gave for each page, in the pages' order: compact JSON. */
      readonly outputs: readonly (readonly string[])[];
    }
  /** jq refused the filter on a page, in its own words. */
  | { readonly _tag: "Refused"; readonly page: number; readonly why: string };

/**
 * The most memory jq is given when it asks for more, which its runtime rounds up by a fifth at
 * most: a page of a megabyte is read in a quarter of it.
 */
const HEAP_LIMIT = 128 * 1024 * 1024;
/** The last bytes kept of what jq says went wrong: its error ends it, after all `debug` wrote. */
const ERROR_LIMIT = 2000;
const STDOUT = 1;
const STDERR = 2;
const NEWLINE = 10;
/** The most bytes a character of a line takes. */
const UTF8_BYTES = 4;

const { filter, jqFile, limit, pages } = workerData as FilterJob;
const decoder = new TextDecoder();

const outputs: string[][] = pages.map(() => []);
let page = 0;
let left = limit;
let more = 0;

/** The line being written, whose bytes may come in parts; `long` when it cannot fit. */
const line = new Uint8Array(limit * UTF8_BYTES);
let length = 0;
let long = false;

let error = new Uint8Array();

const hold = (bytes: Uint8Array) => {
  if (long || length + bytes.length > line.length) {
    long = true;
    return;
  }
  line.set(bytes, length);
  length += bytes.length;
};

/** A result is whole. After one that does not fit the rest are counted, so what is given is the first. */
const close = () => {
  const found = outputs[page] ?? [];
  const text = long || more > 0 ? "" : decoder.decode(line.subarray(0, length));
  const cost =
    text.length + 1 + (found.length === 0 ? (pages[page]?.heading ?? 0) : 0);
  if (long || more > 0 || cost > left) {
    more += 1;
  } else {
    found.push(text);
    left -= cost;
  }
  length = 0;
  long = false;
};

/** Compact JSON has no line break inside a result, so each line is one. */
const takeOutput = (bytes: Uint8Array) => {
  let from = 0;
  for (
    let end = bytes.indexOf(NEWLINE);
    end !== -1;
    end = bytes.indexOf(NEWLINE, from)
  ) {
    hold(bytes.subarray(from, end));
    close();
    from = end + 1;
  }
  hold(bytes.subarray(from));
};

const takeError = (bytes: Uint8Array) => {
  const last = bytes.subarray(-ERROR_LIMIT);
  const kept = error.subarray(
    Math.max(0, error.length + last.length - ERROR_LIMIT)
  );
  error = new Uint8Array(kept.length + last.length);
  error.set(kept);
  error.set(last, kept.length);
};

let memory: WebAssembly.Memory;

/** `fd_write` of WASI: the bytes of each of `count` buffers, listed at `list` by address and size. */
const write = (
  file: number,
  list: number,
  count: number,
  written: number
): number => {
  const view = new DataView(memory.buffer);
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    const at = view.getUint32(list + i * 8, true);
    const size = view.getUint32(list + i * 8 + 4, true);
    const bytes = new Uint8Array(memory.buffer, at, size);
    if (file === STDOUT) {
      takeOutput(bytes);
    } else if (file === STDERR) {
      takeError(bytes);
    }
    total += size;
  }
  view.setUint32(written, total, true);
  return 0;
};

/** A size as WebAssembly hands one over: 32 bits, signed. */
const unsigned = (size: number) => (size < 0 ? size + 2 ** 32 : size);

/**
 * jq's imports with writing and growing replaced. The build names them by a letter, so they are
 * found by the function's own name; one that is not there stops the filter rather than run it
 * without its limits.
 */
const bounded = (imports: WebAssembly.Imports): WebAssembly.Imports => {
  const missing = new Set(["_emscripten_resize_heap", "_fd_write"]);
  const wrap = (value: WebAssembly.ImportValue): WebAssembly.ImportValue => {
    if (typeof value !== "function" || !missing.delete(value.name)) {
      return value;
    }
    return value.name === "_fd_write"
      ? write
      : (size: number) => (unsigned(size) > HEAP_LIMIT ? 0 : value(size));
  };
  const wrapped = Object.fromEntries(
    Object.entries(imports).map(([space, values]) => [
      space,
      Object.fromEntries(
        Object.entries(values).map(([name, value]) => [name, wrap(value)])
      ),
    ])
  );
  if (missing.size > 0) {
    throw new Error(`jq has no ${[...missing].join(" or ")} to put a limit on`);
  }
  return wrapped;
};

// jq makes its environment up, but for the language, which it takes from here.
Object.defineProperty(globalThis, "navigator", { value: undefined });

const module = await WebAssembly.compile(await readFile(jqFile));

const jq = await loadJq({
  // A failure here rejects `loadJq`, which ends the worker: the call is told of it.
  instantiateWasm: async (imports, ready) => {
    const instance = await WebAssembly.instantiate(module, bounded(imports));
    const found = Object.values(instance.exports).find(
      (value) => value instanceof WebAssembly.Memory
    );
    if (found === undefined) {
      throw new Error("jq exports no memory to read its results from");
    }
    memory = found;
    ready(instance, module);
  },
});

/** Runs the filter on a page: null, or jq's words for why it stopped. */
const runOn = ({ json }: FilterPage): string | null => {
  error = new Uint8Array();
  let failed: boolean;
  try {
    // After `--` nothing is a flag, so a filter may start with a minus.
    failed = jq.raw(json, filter, ["-c", "--"]).exitCode !== 0;
  } catch {
    // jq aborts when its memory runs out, after it said so.
    failed = true;
  }
  return failed ? decoder.decode(error).trim() || "it stopped" : null;
};

const answer = (): FilterAnswer => {
  for (const [index, at] of pages.entries()) {
    page = index;
    const why = runOn(at);
    if (why !== null) {
      return { _tag: "Refused", page: index, why };
    }
  }
  return { _tag: "Found", more, outputs };
};

parentPort?.postMessage(answer());
