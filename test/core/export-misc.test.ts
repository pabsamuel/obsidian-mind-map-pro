import { describe, expect, it } from "vitest";
import { branchIndex, colorIndex } from "../../src/core/colors";
import { baseline, type ExportTheme, renderSvg, xmlEscape } from "../../src/core/export-svg";
import { parseInline } from "../../src/core/inline";
import { resolveOptions, spacingGaps } from "../../src/core/options";
import { exportFileName, pngScale } from "../../src/core/png";
import { features, PRO_FEATURE_LABELS, proNotice } from "../../src/plan";
import { find, parse } from "../helpers/tree";

const theme: ExportTheme = {
  background: "#fff",
  text: "#222",
  muted: "#999",
  nodeFill: "#fafafa",
  rootFill: "#7c3aed",
  rootText: "#fff",
  link: "#2563eb",
  mark: "#ca8a04",
  palette: ["#1", "#2", "#3"],
  fontFamily: 'Inter, "Segoe UI"',
  monoFamily: "monospace",
  fontSize: 14,
  lineHeight: 20,
  padX: 10,
  padY: 6,
};

describe("colors", () => {
  it("by depth, by branch, mono", () => {
    const tree = parse("# R\n## A\n- a1\n## B\n- b1\n\t- b2\n");
    expect(branchIndex(tree.root)).toBe(-1);
    expect(branchIndex(find(tree, "b2"))).toBe(1);
    expect(colorIndex(find(tree, "b2"), "depth")).toBe(2);
    expect(colorIndex(find(tree, "b2"), "branch")).toBe(1);
    expect(colorIndex(find(tree, "b2"), "mono")).toBe(-1);
    expect(colorIndex(tree.root, "depth")).toBe(-1);
  });
});

describe("renderSvg", () => {
  it("produces a standalone, escaped SVG with styled spans and a collapsed marker", () => {
    const nodes = [
      { id: "0", box: { x: 0, y: 0, w: 100, h: 32 }, lines: [parseInline("Root <script> < 3 > 2")], color: -1, root: true, collapsed: false },
      {
        id: "1",
        box: { x: 150, y: 0, w: 120, h: 32 },
        lines: [parseInline("**b** *i* ~~s~~ ==m== `c` [[L]] #t & \"q\"")],
        color: 4,
        root: false,
        collapsed: true,
      },
    ];
    const svg = renderSvg(nodes, [["0", "1"], ["0", "missing"]], { minX: 0, minY: 0, maxX: 270, maxY: 32 }, "lr", theme);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="318" height="80"')).toBe(true);
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("Root  &lt; 3 &gt; 2");
    expect(svg).toContain('font-family="Inter, &quot;Segoe UI&quot;"');
    expect(svg).toContain('<tspan font-weight="700">b</tspan>');
    expect(svg).toContain('<tspan font-style="italic">i</tspan>');
    expect(svg).toContain('text-decoration="line-through"');
    expect(svg).toContain('fill="#ca8a04"');
    expect(svg).toContain('font-family="monospace"');
    expect(svg).toContain('text-decoration="underline" fill="#2563eb"');
    expect(svg).toContain("&amp; &quot;q&quot;");
    expect(svg).toContain('stroke="#2"');
    expect(svg).toContain('<circle cx="276" cy="16" r="4"');
    expect((svg.match(/<path /g) ?? []).length).toBe(1);
    const tb = renderSvg(nodes, [], { minX: 0, minY: 0, maxX: 270, maxY: 32 }, "tb", theme);
    expect(tb).toContain('<circle cx="210" cy="38"');
    const rl = renderSvg(nodes, [], { minX: 0, minY: 0, maxX: 270, maxY: 32 }, "rl", { ...theme, palette: [] });
    expect(rl).toContain('<circle cx="144" cy="16"');
    expect(rl).toContain('stroke="#999"');
  });

  it("xmlEscape and baselines", () => {
    expect(xmlEscape(`<a href='x'>&</a>`)).toBe("&lt;a href=&apos;x&apos;&gt;&amp;&lt;/a&gt;");
    expect(baseline({ x: 0, y: 10, w: 1, h: 1 }, 1, theme)).toBeCloseTo(10 + 6 + 20 + (20 + 9.8) / 2, 6);
  });
});

describe("png helpers", () => {
  it("caps the scale by side and by total pixels", () => {
    expect(pngScale(1000, 500, 2)).toBe(2);
    expect(pngScale(10000, 100, 3)).toBe(1.63);
    expect(pngScale(4000, 4000, 4)).toBe(1.02);
    expect(pngScale(0, 0, 0)).toBe(0.05);
  });
  it("makes safe file names", () => {
    expect(exportFileName('My: plan/"draft"', "png")).toBe("My plan draft mind map.png");
    expect(exportFileName("   ", "svg")).toBe("Untitled mind map.svg");
    expect(exportFileName("a\u0007b#c^d[e]", "svg")).toBe("a b c d e mind map.svg");
  });
});

describe("options", () => {
  const defaults = { direction: "lr", expandLevel: 0, spacing: "normal", colorMode: "branch" } as const;
  it("frontmatter overrides defaults; invalid values are reported; radial needs Pro", () => {
    expect(resolveOptions(defaults, { "mindmap-layout": "TB", "mindmap-expand": "2" }, false)).toEqual({
      direction: "tb",
      expandLevel: 2,
      spacing: "normal",
      colorMode: "branch",
      downgraded: false,
      invalid: [],
    });
    const r = resolveOptions(defaults, { "mindmap-layout": "radial", "mindmap-expand": "x", "mindmap-spacing": "huge", "mindmap-color": "mono" }, false);
    expect(r).toMatchObject({ direction: "lr", downgraded: true, expandLevel: 0, colorMode: "mono" });
    expect(r.invalid).toEqual(["mindmap-expand", "mindmap-spacing"]);
    expect(resolveOptions(defaults, { "mindmap-layout": "radial", "mindmap-expand": "10" }, true)).toMatchObject({
      direction: "radial",
      invalid: ["mindmap-expand"],
    });
  });
  it("spacing presets", () => {
    expect(spacingGaps("compact").level).toBeLessThan(spacingGaps("normal").level);
    expect(spacingGaps("wide").sibling).toBeGreaterThan(spacingGaps("normal").sibling);
  });
});

describe("plan", () => {
  it("free has none of the Pro features; Pro has all", () => {
    expect(Object.values(features(false)).every((v) => v === false)).toBe(true);
    expect(Object.values(features(true)).every((v) => v === true)).toBe(true);
    expect(Object.keys(PRO_FEATURE_LABELS).sort()).toEqual(Object.keys(features(true)).sort());
    expect(proNotice("svg")).toBe("SVG export is part of Mind Map Pro. Add a license key in the plugin settings.");
  });
});
