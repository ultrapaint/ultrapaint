import { hostname } from "node:os";
import { fileURLToPath } from "node:url";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const serverPort = Number(process.env.ULTRAPAINT_PORT ?? 4770);
const webPort = Number(process.env.ULTRAPAINT_WEB_PORT ?? 4771);
// The same address as the server, so the editor is reached from another machine with it.
const host = process.env.ULTRAPAINT_HOST ?? "127.0.0.1";
const wildcard = host === "0.0.0.0" || host === "::";
const serverHost = wildcard ? "127.0.0.1" : host;
// The names the server answers to beyond the addresses, which Vite allows by itself: the
// machine's own on every interface, and those given with `--allowed-host`.
const allowedHosts = [
  ...(wildcard ? [hostname(), `${hostname()}.local`] : []),
  ...(process.env.ULTRAPAINT_ALLOWED_HOSTS ?? "").split(",").filter(Boolean),
];

export default defineConfig({
  build: {
    outDir: "dist",
    rolldownOptions: {
      // The editor, the desktop app's start page, its tabs over the window, and the page the
      // server's browser draws pictures in (ADR 0008).
      input: {
        index: fileURLToPath(new URL("./index.html", import.meta.url)),
        picture: fileURLToPath(new URL("./picture.html", import.meta.url)),
        tabs: fileURLToPath(new URL("./tabs.html", import.meta.url)),
        welcome: fileURLToPath(new URL("./welcome.html", import.meta.url)),
      },
      output: {
        // A project's icon is picked among every icon (`lucide-react/dynamic`), so each is an entry
        // of its own: the few hundred the editor's own controls draw are kept in one file, rather
        // than fetched one by one before the editor starts.
        codeSplitting: {
          groups: [
            {
              minShareCount: 2,
              name: "icons",
              test: /[\\/]lucide-react[\\/]dist[\\/]esm[\\/]icons[\\/]/,
            },
          ],
        },
      },
    },
    sourcemap: true,
  },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    allowedHosts,
    host,
    port: webPort,
    proxy: {
      "/api": { target: `http://${serverHost}:${serverPort}` },
      // The editor's MCP server, for `ultrapaint mcp` reaching a --dev session (ADR 0003).
      "/mcp": { target: `http://${serverHost}:${serverPort}` },
      "/ws": { target: `ws://${serverHost}:${serverPort}`, ws: true },
    },
    strictPort: true,
    // Compiled as the server starts rather than when first asked for: the editor fetches every
    // panel's code behind its splash, and each file's first compile is what kept it waiting.
    warmup: {
      clientFiles: [
        "./src/main.tsx",
        "./src/canvas/board-canvas.tsx",
        "./src/components/markdown-render.tsx",
        "./src/panels/board-inspector.tsx",
        "./src/panels/changes.tsx",
        "./src/panels/comments.tsx",
        "./src/panels/design-system-list.tsx",
        "./src/panels/layers.tsx",
        "./src/panels/library.tsx",
        "./src/panels/problems.tsx",
        "./src/panels/routes.tsx",
        "./src/panels/settings.tsx",
      ],
    },
  },
  test: { setupFiles: ["@ultrapaint/system-components/testing/ui-sdk"] },
});
