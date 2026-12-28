import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  codeOf,
  ProjectConfig,
  pagePngsPlace,
  pagePngsSettings,
  stylesheetsOf,
} from "./settings.ts";
import {
  applicationsOf,
  codeStylesheetsOf,
  componentDirsOf,
  mainApplication,
} from "./sources.ts";

describe("a configuration file", () => {
  it("still reads with a field that is no setting any more, which is dropped", () => {
    const config = Schema.decodeUnknownSync(ProjectConfig)({
      designsDir: "docs/designs",
      framework: "react-vite",
      providersModule: "providers.tsx",
      storybookUrl: "http://localhost:6006",
    });
    expect(config).toEqual({ designsDir: "docs/designs" });
  });

  it("drops a theme and component packages, which nothing honoured", () => {
    const config = Schema.decodeUnknownSync(ProjectConfig)({
      componentPackages: ["@acme/ui"],
      designsDir: "docs/designs",
      theme: "dark",
    });
    expect(config).toEqual({ designsDir: "docs/designs" });
  });
});

describe("where a configuration keeps the PNG of every page (ADR 0009)", () => {
  const read = Schema.decodeUnknownSync(ProjectConfig);

  it("is nowhere when it says neither", () => {
    expect(pagePngsPlace(read({ designsDir: "designs" }))).toBe("off");
  });

  it("is the repository for the setting version 1.0.0 wrote, whatever the other says", () => {
    const old = { designsDir: "designs", pagePngs: true };
    expect(pagePngsPlace(read(old))).toBe("repository");
    expect(pagePngsPlace(read({ ...old, localPagePngs: true }))).toBe(
      "repository"
    );
  });

  it("is this computer in a setting of its own, so version 1.0.0 reads PNGs as off", () => {
    const config = read({ designsDir: "designs", localPagePngs: true });
    expect(pagePngsPlace(config)).toBe("computer");
    expect(config.pagePngs).toBeUndefined();
  });

  it("is written as one of the two settings, and neither when off", () => {
    expect(pagePngsSettings("repository")).toEqual({
      localPagePngs: undefined,
      pagePngs: true,
    });
    expect(pagePngsSettings("computer")).toEqual({
      localPagePngs: true,
      pagePngs: undefined,
    });
    expect(pagePngsSettings("off")).toEqual({
      localPagePngs: undefined,
      pagePngs: undefined,
    });
  });
});

describe("a configuration's stylesheets, from the repository's root (ADR 0013)", () => {
  it("reads the old hostCss from where it was relative to, wherever the designs are", () => {
    expect(
      stylesheetsOf({ designsDir: ".", hostCss: ["../src/index.css"] })
    ).toEqual(["src/index.css"]);
    expect(
      stylesheetsOf({ designsDir: "designs", hostCss: ["../../src/index.css"] })
    ).toEqual(["src/index.css"]);
    expect(
      stylesheetsOf({
        designsDir: "docs/designs",
        hostCss: ["../../../apps/web/src/styles.css", "../host.css"],
      })
    ).toEqual(["apps/web/src/styles.css", "docs/designs/host.css"]);
  });

  it("names a package's stylesheet as it is, in either field", () => {
    const spec = "@acme/ui/styles.css";
    expect(
      stylesheetsOf({ designsDir: "docs/designs", hostCss: [spec] })
    ).toEqual([spec]);
    expect(
      stylesheetsOf({ designsDir: "docs/designs", stylesheets: [spec] })
    ).toEqual([spec]);
  });

  it("reads stylesheets over a hostCss beside it", () => {
    expect(
      stylesheetsOf({
        designsDir: "docs/designs",
        hostCss: ["../../../old.css"],
        stylesheets: ["src/index.css"],
      })
    ).toEqual(["src/index.css"]);
  });

  it("names none when neither field is there", () => {
    expect(stylesheetsOf({ designsDir: "docs/designs" })).toEqual([]);
  });
});

describe("a project's name and icon in its configuration (ADR 0005)", () => {
  const read = Schema.decodeUnknownExit(ProjectConfig);

  it("reads an icon of the set in a colour, or an image file of the project", () => {
    const icon = { color: "teal", kind: "icon", name: "boxes" };
    const file = { kind: "file", path: "public/favicon.svg" };
    for (const given of [icon, file]) {
      const config = Schema.decodeUnknownSync(ProjectConfig)({
        designsDir: "docs/designs",
        icon: given,
        name: "Shop admin",
      });
      expect(config).toEqual({
        designsDir: "docs/designs",
        icon: given,
        name: "Shop admin",
      });
    }
  });

  it("refuses a colour outside the set, an icon with no name, and a file outside the project", () => {
    for (const icon of [
      { color: "mauve", kind: "icon", name: "boxes" },
      { color: "teal", kind: "icon", name: "" },
      { kind: "file", path: "../elsewhere/logo.svg" },
      { kind: "file", path: "/etc/logo.svg" },
    ]) {
      expect(read({ designsDir: "docs/designs", icon })._tag).toBe("Failure");
    }
  });
});

describe("a configuration's code sources (ADR 0028)", () => {
  it("reads the old application and folders as the repository's code source", () => {
    expect(
      codeOf({
        designsDir: "docs/designs",
        libraryDirs: ["packages/ui/src"],
        resolveFrom: "apps/web",
        stylesheets: ["apps/web/src/index.css"],
      })
    ).toEqual([
      {
        apps: ["apps/web"],
        components: ["packages/ui/src"],
        path: ".",
        stylesheets: ["apps/web/src/index.css"],
      },
    ]);
  });

  it("reads a configuration that says nothing of the code as the repository's, with nothing in it", () => {
    expect(codeOf({ designsDir: "docs/designs" })).toEqual([
      { apps: [], components: [], path: ".", stylesheets: [] },
    ]);
  });

  it("reads code as it is written, none for a project of designs only", () => {
    const code = [
      { apps: ["web"], components: [], path: "front", stylesheets: [] },
    ];
    expect(
      codeOf({ code, designsDir: "docs/designs", resolveFrom: "old" })
    ).toEqual(code);
    expect(codeOf({ code: [], designsDir: "docs/designs" })).toEqual([]);
  });
});

describe("a project's code, from the repository's root (ADR 0028)", () => {
  const settings = {
    code: [
      {
        apps: ["apps/web", "apps/admin"],
        components: ["packages/ui/src"],
        path: ".",
        stylesheets: ["apps/web/src/index.css", "@acme/ui/styles.css"],
      },
      {
        apps: ["."],
        components: ["src/components"],
        path: "tools/site",
        stylesheets: ["src/site.css"],
      },
    ],
  };

  it("names every application, the main one first", () => {
    expect(applicationsOf(settings)).toEqual([
      "apps/web",
      "apps/admin",
      "tools/site",
    ]);
    expect(mainApplication(settings)).toBe("apps/web");
    expect(mainApplication({ code: [] })).toBeUndefined();
  });

  it("names every component folder and stylesheet, a package's as it is", () => {
    expect(componentDirsOf(settings)).toEqual([
      "packages/ui/src",
      "tools/site/src/components",
    ]);
    expect(codeStylesheetsOf(settings)).toEqual([
      "apps/web/src/index.css",
      "@acme/ui/styles.css",
      "tools/site/src/site.css",
    ]);
  });
});
