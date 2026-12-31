// The same rules the Obsidian Community directory scanner runs (eslint-plugin-obsidianmd, recommended).
import obsidianmd from "eslint-plugin-obsidianmd";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";

export default defineConfig(
  globalIgnores([
    "node_modules",
    "coverage",
    "main.js",
    "test",
    "scripts",
    "esbuild.config.mjs",
    "version-bump.mjs",
    "eslint.config.mjs",
    "vitest.config.ts",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "versions.json",
  ]),
  {
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: {
        projectService: { allowDefaultProject: ["manifest.json"] },
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: [".json"],
      },
    },
  },
  ...obsidianmd.configs.recommended,
  {
    // manifest.json checks (forbidden words, description format, required keys), as in the directory review.
    files: ["manifest.json"],
    languageOptions: { parser: tseslint.parser, parserOptions: { projectService: false, project: null } },
    plugins: { obsidianmd },
    rules: { "obsidianmd/validate-manifest": "error" },
  },
);
