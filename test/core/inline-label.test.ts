import { describe, expect, it } from "vitest";
import { parseInline, plainText, wikiLabel } from "../../src/core/inline";
import { DEFAULT_METRICS, estimateMeasure, layoutLabel, nodeSize, wrapSegments } from "../../src/core/label";

describe("parseInline", () => {
  it("styles emphasis, strike, highlight and code without touching the text", () => {
    const segs = parseInline("a **bold *both*** ~~gone~~ ==hi== `x*y` $e=mc^2$");
    expect(plainText(segs)).toBe("a bold both gone hi x*y e=mc^2");
    expect(segs.find((s) => s.text === "bold ")).toMatchObject({ bold: true });
    expect(segs.find((s) => s.text === "both")).toMatchObject({ bold: true, italic: true });
    expect(segs.find((s) => s.text === "gone")).toMatchObject({ strike: true });
    expect(segs.find((s) => s.text === "hi")).toMatchObject({ mark: true });
    expect(segs.find((s) => s.text === "x*y")).toMatchObject({ code: true });
    expect(segs.find((s) => s.text === "e=mc^2")).toMatchObject({ code: true });
  });

  it("shows wiki link aliases, headings and embeds; keeps targets", () => {
    expect(wikiLabel("Page|Alias")).toEqual({ label: "Alias", target: "Page" });
    expect(wikiLabel("Page#Part")).toEqual({ label: "Page > Part", target: "Page#Part" });
    expect(wikiLabel("#^block")).toEqual({ label: "block", target: "#^block" });
    const segs = parseInline("see [[Page|the page]] and ![[img.png]]");
    expect(segs[1]).toEqual({ text: "the page", link: { target: "Page", internal: true } });
    expect(plainText(segs)).toBe("see the page and img.png");
  });

  it("markdown links, images, tags, escapes, HTML and unmatched markers", () => {
    const segs = parseInline("[docs](https://x.io/a%20b) [local](Note%20A.md) ![alt](i.png) #tag/sub \\*no\\* <b>x</b> a*b _c_d 5 * 3");
    expect(segs[0]).toEqual({ text: "docs", link: { target: "https://x.io/a b", internal: false } });
    expect(segs.find((s) => s.text === "local")?.link).toEqual({ target: "Note A.md", internal: true });
    expect(segs.find((s) => s.tag)?.text).toBe("#tag/sub");
    expect(plainText(segs)).toBe("docs local alt #tag/sub *no* x a*b _c_d 5 * 3");
    expect(plainText(parseInline("x [t](<a b.md>) ` open"))).toBe("x t ` open");
    expect(plainText(parseInline("# not tag mid#tag $ 5"))).toBe("# not tag mid#tag $ 5");
    expect(parseInline("[bad](%E0%A4%A)")[0]!.link!.target).toBe("%E0%A4%A");
  });
});

describe("label wrapping", () => {
  const measure = estimateMeasure(10);
  it("wraps on spaces, breaks over-long words, never returns zero lines", () => {
    const lines = wrapSegments(parseInline("alpha beta gamma delta"), measure, 64);
    expect(lines.map((l) => plainText(l))).toEqual(["alpha beta", "gamma delta"]);
    const long = wrapSegments(parseInline("x".repeat(30)), measure, 57);
    expect(long.map((l) => plainText(l).length)).toEqual([10, 10, 10]);
    expect(wrapSegments([], measure, 50)).toEqual([[]]);
    expect(wrapSegments(parseInline("   "), measure, 50)).toEqual([[]]);
  });

  it("keeps styles across wrapped segments and sizes the node", () => {
    const label = layoutLabel(parseInline("**bold words here** tail"), measure, { ...DEFAULT_METRICS, maxWidth: 70 });
    expect(label.lines.length).toBeGreaterThan(1);
    expect(label.lines[0]![0]).toMatchObject({ bold: true });
    const size = nodeSize(label, DEFAULT_METRICS);
    expect(size.h).toBe(label.lines.length * 20 + 12);
    expect(nodeSize(layoutLabel([], measure, DEFAULT_METRICS), DEFAULT_METRICS).w).toBe(28);
  });
});
