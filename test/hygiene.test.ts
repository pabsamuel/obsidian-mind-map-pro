// Scanner readiness: the things the Obsidian Community directory review and its ESLint rules look at, checked
// on every test run (no network code, no innerHTML, scoped styles, valid manifest, MIT license, disclosures).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

function sources(dir = "src"): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  for (const name of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${name}`;
    if (statSync(join(ROOT, p)).isDirectory()) out.push(...sources(p));
    else if (p.endsWith(".ts")) out.push({ path: p, text: read(p) });
  }
  return out;
}

describe("scanner readiness", () => {
  const src = sources();

  it("no network, telemetry, dynamic code or unsafe DOM APIs anywhere in the plugin", () => {
    const banned: [RegExp, string][] = [
      [/\bfetch\s*\(/, "fetch"],
      [/\brequestUrl\b/, "requestUrl"],
      [/XMLHttpRequest|WebSocket|EventSource|sendBeacon/, "network API"],
      [/\binnerHTML\b|\bouterHTML\b|insertAdjacentHTML/, "HTML injection"],
      [/\beval\s*\(|new Function\s*\(/, "dynamic code"],
      [/document\.createElement\s*\(/, "createElement (use createEl)"],
      [/\blocalStorage\b|\bsessionStorage\b/, "browser storage"],
      [/console\.log/, "console.log"],
      [/\bimport\s*\(/, "dynamic import"],
      [/require\s*\(\s*["'](fs|path|child_process|electron|os|crypto)["']/, "Node/Electron modules"],
      [/\.style\.[a-zA-Z]+\s*=/, "static style assignment"],
      [/window\.app\b/, "global app"],
      // ES2022 APIs missing from older iOS WebViews (the build targets ES2021 and adds no polyfills).
      [/Object\.hasOwn\s*\(|\.at\(\s*-?\d|structuredClone|\.findLast(Index)?\(/, "ES2022 runtime API"],
    ];
    for (const { path, text } of src) for (const [re, what] of banned) expect(re.test(text), `${what} in ${path}`).toBe(false);
  });

  it("files stay small (≤300 lines)", () => {
    for (const { path, text } of src) expect(text.split("\n").length, path).toBeLessThanOrEqual(300);
  });

  it("every CSS rule is scoped to the plugin's own classes", () => {
    const css = read("styles.css").replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1]!.trim());
    expect(selectors.length).toBeGreaterThan(20);
    for (const group of selectors)
      for (const sel of group.split(",")) expect(sel.trim(), sel).toMatch(/\.mind-map-pro\b|\.mind-map-pro-/);
    expect(css).not.toMatch(/!important/);
    expect(css).not.toMatch(/@import|url\(/);
  });

  it("manifest follows the submission requirements", () => {
    const m = JSON.parse(read("manifest.json")) as Record<string, unknown>;
    expect(Object.keys(m).sort()).toEqual(
      ["author", "authorUrl", "description", "id", "isDesktopOnly", "minAppVersion", "name", "version"].sort(),
    );
    for (const k of ["id", "name", "description"]) expect(String(m[k]).toLowerCase()).not.toMatch(/obsidian|plugin/);
    expect(m.id).toMatch(/^[a-z0-9-]+$/);
    const d = String(m.description);
    expect(d.length).toBeLessThanOrEqual(250);
    expect(d).toMatch(/^[A-Z][A-Za-z0-9\s.,!?'"-]+\.$/);
    expect(m.isDesktopOnly).toBe(false);
    const versions = JSON.parse(read("versions.json")) as Record<string, string>;
    expect(versions[String(m.version)]).toBe(m.minAppVersion);
    const pkg = JSON.parse(read("package.json")) as { version: string; scripts: Record<string, string> };
    expect(pkg.version).toBe(m.version);
    expect(pkg.scripts.build).toContain("esbuild.config.mjs production");
  });

  it("no Node-only modules on mobile, no lookbehind regexes (old iOS)", () => {
    for (const { path, text } of src) {
      expect(text, path).not.toMatch(/from "node:|from "(fs|path|os|electron)"/);
      expect(text, path).not.toMatch(/\(\?<[=!]/);
    }
  });

  it("commands and views clean up after themselves (registerEvent / registerDomEvent only)", () => {
    for (const { path, text } of src) {
      if (path.endsWith("inline-edit.ts")) continue; // listeners live on an element removed on close
      expect(text, path).not.toMatch(/\.addEventListener\(/);
    }
    expect(read("src/main.ts")).not.toMatch(/detachLeavesOfType/);
  });

  it("license, README disclosures and release workflow are in place", () => {
    expect(read("LICENSE")).toMatch(/^MIT License\n\nCopyright \(c\) 2026 /);
    const readme = read("README.md");
    expect(readme).toContain("Payment is required for full access");
    expect(readme).toContain("does not use the network");
    expect(readme).toMatch(/no telemetry/i);
    const wf = read(".github/workflows/release.yml");
    expect(wf).toContain("npm run build");
    expect(wf).toMatch(/main\.js manifest\.json styles\.css/);
  });

  it("the build is readable: no minification", () => {
    expect(read("esbuild.config.mjs")).toContain("minify: false");
    // The source link in main.js follows the manifest; a typed-in version goes stale on the next release.
    expect(read("esbuild.config.mjs")).toContain("mind-map-pro-${version}-source.zip");
  });
});
