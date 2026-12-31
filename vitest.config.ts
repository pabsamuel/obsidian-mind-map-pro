import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      obsidian: fileURLToPath(new URL("./test/helpers/obsidian-fake.ts", import.meta.url)),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    testTimeout: 20000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text-summary", "text"],
      thresholds: {
        "src/core/**": { lines: 90, functions: 90, statements: 90, branches: 80 },
        "src/license/**": { lines: 90, functions: 90, statements: 90 },
      },
    },
  },
});
