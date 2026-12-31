import { readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import process from "node:process";
import esbuild from "esbuild";

const { version } = JSON.parse(readFileSync("manifest.json", "utf8"));

// Readable output on purpose: no minification, no obfuscation, so reviewers and users can read main.js.
const banner = `/*
Mind Map Pro by Atesen Software. Bundled with esbuild from the TypeScript sources in this repository.
Source: https://atesensoftware.com/obsidian-mind-map/downloads/mind-map-pro-${version}-source.zip (MIT license).
*/
`;

const prod = process.argv[2] === "production";

const context = await esbuild.context({
  banner: { js: banner },
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: [
    "obsidian",
    "electron",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
    ...builtinModules,
  ],
  format: "cjs",
  target: "es2021",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  minify: false,
  legalComments: "inline",
  outfile: "main.js",
});

if (prod) {
  await context.rebuild();
  process.exit(0);
} else {
  await context.watch();
}
