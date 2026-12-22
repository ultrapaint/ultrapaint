import { defineConfig } from "vitest/config";
import { scaffold } from "./src/scaffold.ts";

/** Where the starter's sources are served from: files beside this package's own that are on no disk. */
const STARTER = `${import.meta.dirname}/src/.starter/`;
/** A source by its application's own name for it, or by its path here, as a test imports it. */
const NAMED_RE = /^(?:@|\/src\/\.starter)\//;

const starter = scaffold({ dir: ".", name: "starter", tokens: {} }).files;

/** The starter's sources, as the application it scaffolds imports them (`@/lib/parts`). */
export default defineConfig({
  plugins: [
    {
      enforce: "pre",
      load: (id) =>
        id.startsWith(STARTER)
          ? starter[`src/${id.slice(STARTER.length)}`]
          : undefined,
      name: "starter-sources",
      resolveId: (id) => {
        if (NAMED_RE.test(id)) {
          const name = id.replace(NAMED_RE, "");
          const file = [`${name}.ts`, `${name}.tsx`].find(
            (f) => `src/${f}` in starter
          );
          return file && `${STARTER}${file}`;
        }
      },
    },
  ],
  test: { setupFiles: ["@ultrapaint/system-components/testing/ui-sdk"] },
});
