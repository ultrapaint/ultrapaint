/**
 * `pnpm desktop:build`: the app staged (`stage.ts`) and packaged with electron-builder into
 * `release/` (D14): an AppImage and a deb on Linux, a dmg and a zip on macOS, for the machine it
 * runs on. The macOS app is signed with the Developer ID and notarized where the release gives
 * them (`CSC_LINK` and an App Store Connect key, ADR 0006), and unsigned anywhere else. Each comes
 * with its update feed (`latest-linux.yml`, `latest-mac.yml`), which the release workflow attaches
 * to the GitHub release with the installers (ADR 0006): an AppImage updates itself from it. `--dir` packages without making the installers, to try the app as it is
 * installed.
 *
 * electron-builder is run at a pinned version with npx rather than installed in the workspace:
 * its dependency tree is large, and only this script needs it.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { APP_SCHEME } from "@ultrapaint/contracts/app-link";
import { NAME, shippedLauncherScript } from "../src/launcher.ts";
import { appDir, desktopDir, electronVersion, version } from "./parts.ts";

const ELECTRON_BUILDER = "electron-builder@26.18.0";

const onlyDir = process.argv.includes("--dir");

/** One of electron-builder's own placeholders, which it fills in for each installer. */
const placeholder = (name: string) => `\${${name}}`;

execFileSync(process.execPath, [path.join(desktopDir, "scripts", "stage.ts")], {
  stdio: "inherit",
});

/** The app icon: the mark on its tile, on Apple's grid, from `resources/icon.svg`. */
const icon = path.join(desktopDir, "resources", "icon.png");

/**
 * The macOS icon as Icon Composer makes it (`resources/icon.icon`: the black fill and the mark as
 * its layer), compiled into the app's asset catalog by Xcode's actool. macOS 26 draws an app that
 * has only an icns inside a grey tile of its own, whatever the icns's shape.
 */
const macIcon = path.join(desktopDir, "resources", "icon.icon");

const productName = "Ultrapaint";

/**
 * Whether the macOS app is signed and notarized (ADR 0006): the release workflow gives the
 * Developer ID certificate as `CSC_LINK` and the App Store Connect key as `APPLE_API_KEY`,
 * `APPLE_API_KEY_ID` and `APPLE_API_ISSUER`, which electron-builder reads. A build without them,
 * on a Mac of one's own or in a fork, stays unsigned.
 */
const signed = process.platform === "darwin" && Boolean(process.env.CSC_LINK);

/** The hardened runtime's exceptions a signed app needs, for it and what it runs as Node. */
const entitlements = path.join(
  desktopDir,
  "resources",
  "entitlements.mac.plist"
);

/**
 * The app's executable: `Contents/MacOS/ultrapaint` on macOS (`CFBundleExecutable`), whatever the
 * bundle is called. The launcher names it exactly: a case-sensitive volume tells the two apart.
 */
const executableName = "ultrapaint";

/**
 * The `ultrapaint` command the macOS app ships, at `Contents/Resources/bin/ultrapaint`, which the
 * Homebrew cask links onto the PATH (ADR 0005). electron-builder keeps the launcher's mode.
 */
const shippedLauncher = path.join(desktopDir, "build", "bin", NAME);
mkdirSync(path.dirname(shippedLauncher), { recursive: true });
writeFileSync(shippedLauncher, shippedLauncherScript(executableName));
chmodSync(shippedLauncher, 0o755);

const config = {
  appId: "dev.ultrapaint.desktop",
  artifactName: `ultrapaint-${placeholder("version")}-${placeholder("os")}-${placeholder("arch")}.${placeholder("ext")}`,
  // The server and the adapters are run by other processes and read through the sandbox's
  // binds: plain files, not an archive.
  asar: false,
  buildVersion: version,
  copyright: `Copyright © ${new Date().getFullYear()} Ultrapaint`,
  deb: {
    // The agents run inside bubblewrap where it is installed (ADR 0002).
    recommends: ["bubblewrap", "git"],
  },
  directories: { output: path.join(desktopDir, "release") },
  electronVersion,
  executableName,
  linux: {
    category: "Development",
    icon,
    maintainer: "Alessandro Narciso <alessandro@narciso.dev>",
    syncDesktopName: true,
    synopsis: "A design tool for teams that work with coding agents",
    target: onlyDir ? ["dir"] : ["AppImage", "deb"],
  },
  mac: {
    category: "public.app-category.developer-tools",
    extraResources: [{ from: shippedLauncher, to: `bin/${NAME}` }],
    hardenedRuntime: signed,
    icon: macIcon,
    target: onlyDir ? ["dir"] : ["dmg", "zip"],
    ...(signed
      ? { entitlements, entitlementsInherit: entitlements, notarize: !onlyDir }
      : { identity: null }),
  },
  // `stage.ts` installs nothing beside the app's parts: there is nothing to rebuild.
  npmRebuild: false,
  productName,
  // The app link a browser opens the app with (ADR 0005): the release's alone, so that one app
  // answers it whatever checkout runs beside it.
  protocols: [{ name: "Ultrapaint project", schemes: [APP_SCHEME] }],
  // Where the update feed points; the workflow uploads, so electron-builder never publishes.
  publish: { owner: "ultrapaint", provider: "github", repo: "ultrapaint" },
};

const configFile = path.join(desktopDir, "build", "electron-builder.json");
writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
execFileSync(
  "npx",
  [
    "--yes",
    ELECTRON_BUILDER,
    "--config",
    configFile,
    "--projectDir",
    appDir,
    process.platform === "darwin" ? "--mac" : "--linux",
    "--publish",
    "never",
  ],
  { cwd: desktopDir, stdio: "inherit" }
);
console.log(`[dist] ${path.join(desktopDir, "release")}`);
