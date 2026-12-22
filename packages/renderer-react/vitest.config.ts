import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { setupFiles: ["@ultrapaint/system-components/testing/ui-sdk"] },
});
