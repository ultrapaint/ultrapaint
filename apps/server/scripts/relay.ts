/**
 * Builds the relay (`ultrapaint mcp`, ADR 0003): its program from `apps/relay`, with cargo, in a
 * folder for the system it runs on; the facts it answers from, `relay.json`; and the licences of
 * the crates in it. In `apps/relay/dist`, where the sources look for it, or in `--outdir <dir>`.
 *
 * Built for this machine as it is, or for each `--system <platform>-<arch>` asked for, as a program
 * any such system runs: on Linux without a C library of its own, so that an older one runs it.
 *
 * Where there is no cargo it says so and builds none, and `ultrapaint mcp` then says that it is
 * missing; in CI, and for a system asked for, that is a failure.
 */
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { NO_CARGO, RELAY_TARGETS, rustTool } from "../../../scripts/cargo.ts";
import { relayFacts } from "../src/relay-facts.ts";
import { designSkillOf } from "../src/skills/index.ts";
import { checkoutSkill, readSkillSource } from "../src/skills/source.ts";

const crate = path.resolve(import.meta.dirname, "..", "..", "relay");
const PROGRAM = "ultrapaint-relay";
const LICENCE_RE = /^(licen[cs]e|copying|notice)/i;

/** Written aside, then put in place: a relay running from there keeps the one it started with. */
const place = (to: string, write: (aside: string) => void) => {
  mkdirSync(path.dirname(to), { recursive: true });
  const aside = `${to}.${process.pid}`;
  write(aside);
  renameSync(aside, to);
};

interface Metadata {
  readonly packages: readonly {
    readonly id: string;
    readonly license: string | null;
    readonly manifest_path: string;
    readonly name: string;
    readonly source: string | null;
    readonly version: string;
  }[];
  readonly resolve: {
    readonly nodes: readonly { readonly id: string }[];
  };
}

/** The licences of the crates the program holds, which go wherever it does. */
const licences = (cargo: string, targets: readonly string[]) => {
  const metadata = JSON.parse(
    execFileSync(
      cargo,
      [
        "metadata",
        "--format-version=1",
        "--locked",
        ...targets.flatMap((target) => ["--filter-platform", target]),
      ],
      { cwd: crate, encoding: "utf8", maxBuffer: 1e8 }
    )
  ) as Metadata;
  const used = new Set(metadata.resolve.nodes.map((node) => node.id));
  return metadata.packages
    .filter((one) => one.source !== null && used.has(one.id))
    .map((one) => {
      const dir = path.dirname(one.manifest_path);
      const texts = readdirSync(dir)
        .filter((file) => LICENCE_RE.test(file))
        .map((file) => readFileSync(path.join(dir, file), "utf8").trim());
      return [`${one.name} ${one.version} (${one.license})`, ...texts].join(
        "\n\n"
      );
    })
    .join(`\n\n${"-".repeat(80)}\n\n`);
};

/** Builds the program for one system, and says where cargo left it. */
const compile = (cargo: string, target: string | undefined) => {
  // Said, as the person's own cargo may be told to build elsewhere.
  const built = path.join(crate, "target");
  execFileSync(
    cargo,
    [
      "build",
      "--release",
      "--locked",
      "--target-dir",
      built,
      ...(target ? ["--target", target] : []),
    ],
    {
      cwd: crate,
      env: {
        ...process.env,
        // Rust's own linker, which needs no other system's compiler.
        CARGO_TARGET_AARCH64_UNKNOWN_LINUX_MUSL_LINKER: "rust-lld",
      },
      // Stdout may be an agent's (`ultrapaint mcp` in a checkout).
      stdio: ["ignore", 2, "inherit"],
    }
  );
  return path.join(built, target ?? "", "release", PROGRAM);
};

const targetOf = (system: string) => {
  const target = RELAY_TARGETS[system];
  if (target === undefined) {
    throw new Error(
      `No relay is built for ${system}, only for ${Object.keys(RELAY_TARGETS).join(", ")}`
    );
  }
  return target;
};

/** Builds the relay into `outdir`. */
const buildRelay = (outdir: string, systems: readonly string[]) => {
  const cargo = rustTool("cargo");
  if (cargo === undefined) {
    if (process.env.CI || systems.length > 0) {
      throw new Error(NO_CARGO);
    }
    console.error(`[relay] ${NO_CARGO}`);
    return;
  }
  const targets = systems.map(targetOf);
  if (targets.length > 0) {
    execFileSync(
      rustTool("rustup") ?? "rustup",
      ["target", "add", ...targets],
      {
        cwd: crate,
        stdio: ["ignore", 2, "inherit"],
      }
    );
  }
  const built = systems.length
    ? systems.map((system) => [system, targetOf(system)] as const)
    : [[`${process.platform}-${process.arch}`, undefined] as const];
  for (const [system, target] of built) {
    const program = compile(cargo, target);
    place(path.join(outdir, system, PROGRAM), (aside) =>
      copyFileSync(program, aside)
    );
  }
  const facts = JSON.stringify(
    relayFacts(designSkillOf(readSkillSource(checkoutSkill())))
  );
  place(path.join(outdir, "LICENSES.txt"), (aside) =>
    writeFileSync(aside, `${licences(cargo, targets)}\n`)
  );
  place(path.join(outdir, "relay.json"), (aside) =>
    writeFileSync(aside, facts)
  );
};

const { values } = parseArgs({
  options: {
    outdir: { type: "string" },
    system: { multiple: true, type: "string" },
  },
});
buildRelay(
  path.resolve(values.outdir ?? path.join(crate, "dist")),
  values.system ?? []
);
