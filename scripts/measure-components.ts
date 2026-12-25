/// <reference lib="dom" />
/**
 * `pnpm measure:components`: whether a system component is drawn on the canvas at the size a new
 * application gives it (ADR 0015). Each component the starter has is drawn both ways in one
 * headless Chrome, in a frame as the editor draws it and in a page of the starter's own sources
 * and stylesheet: as it is placed, with every part it has drawn and open, and so in each of its
 * variants. Each part is measured: its width and height, padding, text size and
 * line height. It lists the differences over half a pixel, and exits with 1 when there is one that
 * `testing/differences.ts` has no reason for.
 *
 *   pnpm measure:components [--only Badge,Card] [--out result.json] [--chrome <path>]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";
import { build, type Plugin } from "esbuild";
import { chromium, type Page } from "playwright-core";
import {
  COLUMN,
  differencesOf,
  type Parts,
  reasonOf,
  saidOf,
  TOLERANCE,
} from "../packages/framework-react-vite/src/testing/differences.ts";
import {
  type Drawn,
  EVERY_DRAWN,
} from "../packages/framework-react-vite/src/testing/drawn.ts";
import {
  STARTER_FILES,
  starterCss,
} from "../packages/framework-react-vite/src/testing/starter-css.ts";
import { chromePath } from "./chrome-path.ts";
import type { Part } from "./measure-components/parts.ts";

const { values: args } = parseArgs({
  options: {
    chrome: { type: "string" },
    only: { type: "string" },
    out: { type: "string" },
  },
});

const SCREEN = { height: 800, width: 1024 };
/** How many components are drawn at a time, each on a pair of pages of its own. */
const LANES = 4;
/** The longest one drawing may take, in milliseconds. */
const PATIENCE = 5000;

const ROOT = path.resolve(import.meta.dirname, "..");
const STARTER = path.join(ROOT, "packages/framework-react-vite/src");

/** The starter's sources, which are on no disk, under the application's own names. */
const NAMED_RE = /^@\//;
const ANY_RE = /.*/;
const starterSources: Plugin = {
  name: "starter-sources",
  setup: ({ onLoad, onResolve }) => {
    onResolve({ filter: NAMED_RE }, ({ path: id }) => ({
      namespace: "starter",
      path:
        [`src/${id.slice(2)}.ts`, `src/${id.slice(2)}.tsx`].find(
          (file) => file in STARTER_FILES
        ) ?? id,
    }));
    onLoad({ filter: ANY_RE, namespace: "starter" }, ({ path: file }) => ({
      contents: STARTER_FILES[file],
      loader: "tsx",
      resolveDir: STARTER,
    }));
  },
};

const bundled = async (contents: string) => {
  const { outputFiles } = await build({
    bundle: true,
    define: {
      LAYER_CSS: JSON.stringify(
        readFileSync(
          createRequire(path.join(STARTER, "scaffold.ts")).resolve(
            "@ui-sdk/core/layer.css"
          ),
          "utf8"
        )
      ),
      "process.env.NODE_ENV": '"production"',
    },
    format: "esm",
    jsx: "automatic",
    logLevel: "error",
    plugins: [starterSources],
    stdin: { contents, loader: "ts", resolveDir: ROOT },
    write: false,
  });
  return outputFiles[0]?.text ?? "";
};

const canvasScript = () =>
  bundled(`
    import { canvasPage } from "./packages/framework-react-vite/src/testing/canvas-page.ts";
    import { partsUnder, settledFrames } from "./scripts/measure-components/parts.ts";
    import { systemComponentOf } from "./packages/system-components/src/catalogue.ts";
    const { draw } = canvasPage(LAYER_CSS);
    globalThis.measure = async (it, width) => {
      const root = await draw(it, width);
      await settledFrames();
      return partsUnder(root, systemComponentOf(it.component).slots.map((s) => s.name));
    };
  `);

const applicationScript = () => {
  const files = Object.keys(STARTER_FILES).filter((file) =>
    file.startsWith("src/components/ui/")
  );
  return bundled(`
    ${files.map((file, i) => `import * as c${i} from "@/${file.slice(4, -4)}";`).join("\n")}
    import { showIn, typedField } from "./packages/framework-react-vite/src/testing/application-page.ts";
    import { partsUnder, settledFrames } from "./scripts/measure-components/parts.ts";
    import { systemComponentOf } from "./packages/system-components/src/catalogue.ts";
    let root;
    const parts = { ${files.map((_, i) => `...c${i}`).join(", ")} };
    globalThis.measure = async (it, width) => {
      root?.unmount();
      root = showIn(parts, it, width);
      const typed = typedField(it);
      if (typed) {
        const { value } = typed;
        typed.focus();
        typed.select();
        document.execCommand("insertText", false, value);
      }
      await settledFrames();
      return partsUnder(document, systemComponentOf(it.component).slots.map((s) => s.name));
    };
  `);
};

/** Still, as a frame is where pictures are taken of it. */
const STILL =
  "*, *::before, *::after { transition: none !important; animation-duration: 0s !important; animation-delay: 0s !important; }";

type Measure = (it: Drawn) => Promise<Part[]>;

const pageOf = async (page: Page, script: string, css: string) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setContent(
    `<!doctype html><html lang="en"><head><style>${css}</style></head><body></body></html>`
  );
  await page.addScriptTag({ content: script, type: "module" });
  await page.waitForFunction(() => "measure" in globalThis);
  const measure: Measure = async (it) => {
    const parts = await page.evaluate(
      ([json, width, patience]) =>
        Promise.race([
          (
            globalThis as unknown as {
              measure: (it: Drawn, width: number) => Promise<Part[]>;
            }
          ).measure(JSON.parse(json), width),
          new Promise<undefined>((resolve) =>
            setTimeout(() => resolve(undefined), patience)
          ),
        ]),
      [JSON.stringify(it), COLUMN, PATIENCE] as const
    );
    if (!parts) {
      errors.push(`not drawn within ${PATIENCE}ms`);
    }
    if (errors.length > 0) {
      throw new Error(
        `${it.component} ${JSON.stringify(it.props)}: ${errors.join("; ")}`
      );
    }
    return parts ?? [];
  };
  return measure;
};

const pixels = (value: string | number) =>
  String(value)
    .split(" ")
    .map((v) => Number.parseFloat(v));

const isOther = (a: string | number = "", b: string | number = "") => {
  const [x, y] = [pixels(a), pixels(b)];
  return x.some((n, i) =>
    Number.isNaN(n) || Number.isNaN(y[i] ?? 0)
      ? String(a) !== String(b)
      : Math.abs(n - (y[i] ?? 0)) > TOLERANCE
  );
};

const sizesOf = (parts: readonly Part[]): Parts<string | number> =>
  new Map(parts.map(({ part, ...sizes }) => [part, sizes]));

const only = args.only?.split(",");
const wanted = EVERY_DRAWN.filter(
  ({ component }) => !only || only.includes(component)
);
const browser = await chromium.launch({
  executablePath: chromePath(args.chrome),
});
try {
  const [canvasJs, applicationJs, css] = await Promise.all([
    canvasScript(),
    applicationScript(),
    starterCss(),
  ]);
  const results: {
    differences: ReturnType<typeof differencesOf>;
    parts: number;
  }[] = [];
  let next = 0;
  const take = () => {
    next += 1;
    return next - 1;
  };
  const lane = async () => {
    // A window each: a page behind another one is not drawn at full speed.
    const [canvas, application] = await Promise.all(
      (
        [
          [canvasJs, "body { margin: 0; }"],
          [applicationJs, `${css}\n${STILL}`],
        ] as const
      ).map(async ([js, style]) => {
        const context = await browser.newContext({ viewport: SCREEN });
        return pageOf(await context.newPage(), js, style);
      })
    );
    for (let at = take(); at < wanted.length; at = take()) {
      const it = wanted[at];
      if (!(it && canvas && application)) {
        return;
      }
      // biome-ignore lint/performance/noAwaitInLoops: one component is on each page at a time.
      const [a, b] = await Promise.all([canvas(it), application(it)]);
      results[at] = {
        differences: differencesOf(it, sizesOf(a), sizesOf(b), isOther),
        parts: a.length,
      };
    }
  };
  await Promise.all(Array.from({ length: LANES }, lane));
  const differences = results.flatMap((r) => r.differences);
  const unknown = differences.filter((d) => reasonOf(d) === undefined);
  const measured = results.reduce((sum, r) => sum + r.parts, 0);
  for (const d of differences) {
    const why = reasonOf(d);
    console.log(`${saidOf(d)}${why ? ` (known: ${why})` : ""}`);
  }
  console.log(
    `${wanted.length} drawings of ${new Set(wanted.map((it) => it.component)).size} components, ${measured} parts: ${differences.length} differences over ${TOLERANCE}px, ${differences.length - unknown.length} of them known`
  );
  if (args.out) {
    writeFileSync(args.out, `${JSON.stringify(differences, null, 2)}\n`);
  }
  process.exitCode = unknown.length > 0 ? 1 : 0;
} finally {
  await browser.close();
}
