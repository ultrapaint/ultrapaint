/**
 * The parts of the app, built into `build/app`: the directory Electron runs in development and
 * the one the installers package. `pnpm desktop:dev` builds the app's own code each time and the
 * editor once; `stage.ts` builds all of it, the server's bundle included, for packaging.
 */
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { BUILT_IN_AGENTS, type BuiltInAgent } from "@ultrapaint/acp/built-in";
import { build } from "esbuild";
import { DEV_NAME, RELEASE_NAME } from "../src/edition.ts";

export const desktopDir = path.resolve(import.meta.dirname, "..");
export const root = path.resolve(desktopDir, "../..");
export const appDir = path.join(desktopDir, "build", "app");

const { version } = JSON.parse(
  readFileSync(path.join(root, "package.json"), "utf8")
) as { version: string };

export { version };

/** The Electron the app is developed and packaged with, pinned exactly in its package.json. */
export const electronVersion = (
  JSON.parse(readFileSync(path.join(desktopDir, "package.json"), "utf8")) as {
    devDependencies: { electron: string };
  }
).devDependencies.electron;

/**
 * Which app is built (ADR 0005): the release, which the installers package, or Ultrapaint Dev,
 * which `pnpm desktop:dev` runs from this checkout beside it, with a name and icon of its own.
 */
export type EditionName = "release" | "dev";

/** Bundled CommonJS dependencies require Node's own modules, which ESM has no `require` for. */
const requireBanner =
  "import { createRequire as __ultrapaintRequire } from 'node:module'; const require = __ultrapaintRequire(import.meta.url);";

/**
 * The main process, as ESM, and the preload script, as CommonJS: a sandboxed preload must be.
 * With the app icon, which the window shows on Linux where no launcher entry names it.
 */
export const buildShell = async (edition: EditionName = "release") => {
  mkdirSync(appDir, { recursive: true });
  copyFileSync(
    path.join(
      desktopDir,
      "resources",
      edition === "dev" ? "icon-dev.png" : "icon.png"
    ),
    path.join(appDir, "icon.png")
  );
  await build({
    banner: { js: requireBanner },
    bundle: true,
    entryPoints: [path.join(desktopDir, "src", "main.ts")],
    external: ["electron"],
    format: "esm",
    logLevel: "warning",
    // As the server's bundle is: not the names, so an error's stack still says where it came from.
    minifySyntax: true,
    minifyWhitespace: true,
    outfile: path.join(appDir, "main.mjs"),
    platform: "node",
    target: "node24",
  });
  await build({
    bundle: true,
    entryPoints: [path.join(desktopDir, "src", "preload.ts")],
    external: ["electron"],
    format: "cjs",
    logLevel: "warning",
    outfile: path.join(appDir, "preload.cjs"),
    platform: "node",
    target: "node24",
  });
};

/**
 * The app's own package.json: what Electron reads to start it. It names no dependencies: nothing
 * is installed beside the app's parts.
 */
export const writeManifest = (edition: EditionName = "release") => {
  writeFileSync(
    path.join(appDir, "package.json"),
    `${JSON.stringify(
      {
        author: { email: "alessandro@narciso.dev", name: "Alessandro Narciso" },
        dependencies: {},
        description: "A design tool for teams that work with coding agents",
        // The window's WM_CLASS on Linux, so the desktop links it to the launcher's entry.
        desktopName:
          edition === "dev" ? "ultrapaint-dev.desktop" : "ultrapaint.desktop",
        homepage: "https://github.com/ultrapaint/ultrapaint",
        license: "AGPL-3.0-only",
        main: "main.mjs",
        name: edition === "dev" ? "ultrapaint-dev" : "ultrapaint",
        private: true,
        productName: edition === "dev" ? DEV_NAME : RELEASE_NAME,
        type: "module",
        version,
      },
      null,
      2
    )}\n`
  );
};

/**
 * The editor, built into the app rather than into `apps/web/dist`, which an editor already
 * running from the checkout may be serving. Without its source maps, which no one running it
 * reads.
 */
export const buildWeb = () => {
  const out = path.join(desktopDir, "build", "web");
  execFileSync(
    "pnpm",
    [
      "exec",
      "vite",
      "build",
      "--outDir",
      out,
      "--emptyOutDir",
      "--logLevel",
      "warn",
    ],
    { cwd: path.join(root, "apps", "web"), stdio: "inherit" }
  );
  const web = path.join(appDir, "web");
  rmSync(web, { force: true, recursive: true });
  cpSync(out, web, {
    filter: (file) => !file.endsWith(".map"),
    recursive: true,
  });
};

/**
 * The built-in agents' ACP adapters, each bundled into one file (PLAN-desktop D8), with the
 * script that starts them on Electron's binary. The agents' own native binaries are left out
 * (`ignoredOptionalDependencies`, and the packages each descriptor names): they are the user's,
 * or downloaded when asked for.
 */
export const buildAdapters = async () => {
  const out = path.join(appDir, "adapters");
  const require = createRequire(path.join(desktopDir, "package.json"));
  mkdirSync(out, { recursive: true });
  const bundleOne = async ({ adapter }: BuiltInAgent) => {
    // By its manifest: a package may export that and its library, not the file that starts it.
    const home = path.dirname(
      require.resolve(`${adapter.package}/package.json`)
    );
    const source = path.join(home, adapter.entry);
    // Codex's adapter is a bundle already, with its own `require`; Claude's is plain ESM.
    const bundled = readFileSync(source, "utf8").includes("__createRequire");
    await build({
      ...(bundled ? {} : { banner: { js: requireBanner } }),
      bundle: true,
      entryPoints: [source],
      external: [...adapter.external],
      format: "esm",
      legalComments: "none",
      logLevel: "error",
      minify: true,
      outfile: path.join(out, `${adapter.bundle}.mjs`),
      platform: "node",
      target: "node24",
    });
    // Its licence goes with it.
    cpSync(
      path.join(home, "LICENSE"),
      path.join(out, `${adapter.bundle}.LICENSE`)
    );
  };
  await Promise.all(Object.values(BUILT_IN_AGENTS).map(bundleOne));
  await build({
    bundle: true,
    entryPoints: [path.join(desktopDir, "src", "adapter-run.ts")],
    format: "esm",
    logLevel: "warning",
    outfile: path.join(out, "run.mjs"),
    platform: "node",
    target: "node24",
  });
};

/**
 * Whether the editor was built into the app already, with the start page the window shows as
 * Home (`apps/web/welcome.html`) and the tabs over it (`apps/web/tabs.html`, ADR 0005).
 */
export const hasWeb = () =>
  ["index.html", "welcome.html", "tabs.html"].every((page) =>
    existsSync(path.join(appDir, "web", page))
  );
