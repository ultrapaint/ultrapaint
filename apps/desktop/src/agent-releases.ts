/**
 * The agents the app offers to download when one is not found (PLAN-desktop D8): a pinned
 * release of each, per platform, with the size and SHA-256 of every file, taken from the
 * vendors' own release manifests. A download that does not match is thrown away. Raising a
 * version means taking the new figures from the same places.
 *
 * A table of the app's own, beside the agents' descriptors (acp's `built-in`) and keyed by their
 * ids, which it must name every one of: only the app downloads an agent, and the server, built on
 * acp too, has no use for the digests of a dozen binaries.
 *
 * - Claude Code, from Anthropic's native installer's bucket (what `claude.ai/install.sh`
 *   fetches): `<base>/<version>/manifest.zst.json` lists the compressed binary of each
 *   platform, `manifest.json` the binary itself.
 * - Codex, from the openai/codex GitHub release: the complete package of each platform (the
 *   `codex` binary with its companions), its digest as GitHub lists it. 0.160 is the line the
 *   bundled codex-acp is built against.
 */

import type { BuiltInAgentId } from "@ultrapaint/contracts/threads";

interface ClaudeRelease {
  readonly kind: "zst-binary";
  /** The binary, once decompressed. */
  readonly sha256: string;
  readonly size: number;
  readonly url: string;
  readonly version: string;
  /** The compressed download. */
  readonly zstSha256: string;
  readonly zstSize: number;
}

export interface CodexRelease {
  /** The executable inside the package, as its `codex-package.json` names it. */
  readonly entrypoint: string;
  readonly kind: "tar-gz-package";
  readonly sha256: string;
  readonly size: number;
  /** The package's target, which its `codex-package.json` says too. */
  readonly target: string;
  readonly url: string;
  readonly version: string;
}

export type AgentRelease = ClaudeRelease | CodexRelease;

const CLAUDE_VERSION = "2.1.355";
const claude = (
  platform: string,
  zst: readonly [string, number],
  binary: readonly [string, number]
): ClaudeRelease => ({
  kind: "zst-binary",
  sha256: binary[0],
  size: binary[1],
  url: `https://downloads.claude.ai/claude-code-releases/${CLAUDE_VERSION}/${platform}/claude.zst`,
  version: CLAUDE_VERSION,
  zstSha256: zst[0],
  zstSize: zst[1],
});

const CODEX_VERSION = "0.160.1";
const codex = (target: string, sha256: string, size: number): CodexRelease => ({
  entrypoint: "bin/codex",
  kind: "tar-gz-package",
  sha256,
  size,
  target,
  url: `https://github.com/openai/codex/releases/download/rust-v${CODEX_VERSION}/codex-package-${target}.tar.gz`,
  version: CODEX_VERSION,
});

/** By agent, then by `<platform>-<arch>` (with `-musl` for a Linux on musl). */
const RELEASES = {
  "claude-code": {
    "darwin-arm64": claude(
      "darwin-arm64",
      [
        "ab57703c66f6da53767aba34309ba69dea142dcc1a39bd4845878ec6db94b026",
        120_472_894,
      ],
      [
        "6242fc4c883d615fa49ad051efe64b5879bc8d580252cf5e85ebb6860ee64853",
        339_611_984,
      ]
    ),
    "darwin-x64": claude(
      "darwin-x64",
      [
        "8e0dad10ec0077a812886ea72a9f563617185e55238de5e0fbf27f16391662fe",
        125_047_285,
      ],
      [
        "fe99e8b15d56c7411accf28e98ad0d72975520690b4f609ff44e0438d7347ec9",
        318_132_368,
      ]
    ),
    "linux-arm64": claude(
      "linux-arm64",
      [
        "95a32606169178802aeb6196df14ba3b79dab9ce77c7d10e7ca36f8dbe2ee869",
        129_610_919,
      ],
      [
        "9122e782be1afe2477fc686d38ef821670a92d5a9ae1b7a24835bf924b4d9947",
        350_545_480,
      ]
    ),
    "linux-arm64-musl": claude(
      "linux-arm64-musl",
      [
        "801ebc49b0d3a9276cd99f8fb514ac57af88b9acc8afdfe6007ec5084ee4b9fb",
        125_623_885,
      ],
      [
        "5e2998af7aca24fd14b62700389a056dcced847ebafc610a09e73c5002436b1c",
        341_865_496,
      ]
    ),
    "linux-x64": claude(
      "linux-x64",
      [
        "e0e4c62c5d9c9ae6b8c66104ab3dedca89d8b702fddd21a219a44e4a57a18426",
        130_720_506,
      ],
      [
        "74c5538dddbdbacc701f55ada9b49f5b28790929678fcefe7e2e0c0331e48eb2",
        326_361_776,
      ]
    ),
    "linux-x64-musl": claude(
      "linux-x64-musl",
      [
        "34fca3199647e76a253f8bd43f202f44800f16feb5fba9cc29bf476a31ccad38",
        126_618_465,
      ],
      [
        "9379e8d2af9f9c0f5ee053d18facf0b6eac6b230fbf2333a519a030e4aff2b18",
        317_002_960,
      ]
    ),
  },
  codex: {
    "darwin-arm64": codex(
      "aarch64-apple-darwin",
      "f73527ee09c6db869acbb37b709866b339ea74ef91d2de255e9c74ec960c6314",
      129_977_637
    ),
    "darwin-x64": codex(
      "x86_64-apple-darwin",
      "a98f330c9b1652cef2edc7bc2ee4c47a0fe19fa098b686381be3c8842abf0ac0",
      141_316_108
    ),
    // Codex builds Linux on musl only, statically: one package runs on glibc and musl alike.
    "linux-arm64": codex(
      "aarch64-unknown-linux-musl",
      "dff0954438fa455c2197ddb1f421d8d68625d98de610f76bedb6e5bc837ea35b",
      150_931_915
    ),
    "linux-arm64-musl": codex(
      "aarch64-unknown-linux-musl",
      "dff0954438fa455c2197ddb1f421d8d68625d98de610f76bedb6e5bc837ea35b",
      150_931_915
    ),
    "linux-x64": codex(
      "x86_64-unknown-linux-musl",
      "340801565906a7028f6baaa9ab6853addaef221f0016a1417a7c1ffdd96c21f0",
      160_785_122
    ),
    "linux-x64-musl": codex(
      "x86_64-unknown-linux-musl",
      "340801565906a7028f6baaa9ab6853addaef221f0016a1417a7c1ffdd96c21f0",
      160_785_122
    ),
  },
} as const satisfies Record<BuiltInAgentId, Record<string, AgentRelease>>;

/** Whether this Linux runs on musl rather than glibc: Node says which C library it was built on. */
const isMusl = () => {
  const report = process.report?.getReport() as
    | { readonly header?: { readonly glibcVersionRuntime?: string } }
    | undefined;
  return process.platform === "linux" && !report?.header?.glibcVersionRuntime;
};

/** This machine's key in the release tables. */
const platformKey = (
  platform: string = process.platform,
  arch: string = process.arch,
  musl: boolean = isMusl()
) => `${platform}-${arch}${musl ? "-musl" : ""}`;

/** The release of each agent for this machine, where there is one. */
export const releasesFor = (
  key: string = platformKey()
): Readonly<Record<string, AgentRelease | undefined>> =>
  Object.fromEntries(
    Object.entries(RELEASES).map(([agent, releases]) => [
      agent,
      (releases as Readonly<Record<string, AgentRelease>>)[key],
    ])
  );
