import { readFileSync } from "node:fs";
import { resolveOptions } from "../../src/core/options";
import { describe, expect, it } from "vitest";
import { isAncestor, parseNote, splitDoc, subtree } from "../../src/core/parse";
import { find, fixture, outline, parse } from "../helpers/tree";

describe("parseNote: headings and lists", () => {
  it("builds the mixed fixture: H1 root, nested bullets, tasks, ordered lists, ignores code/quotes/comments", () => {
    const tree = parse(fixture("mixed.md"));
    expect(outline(tree)).toBe(
      [
        "# Project plan",
        "  ## Goals",
        "    - Ship **v1** with [[Roadmap|the roadmap]]",
        "      - Parser",
        "      - Layout",
        "        - Tidy tree",
        "    - Write docs",
        "    - Pick a name",
        "  ## Risks",
        "    - Scanner flags",
        "    - Paddle delay",
        "    ### Deep",
        "      - star item",
        "      - plus item",
      ].join("\n"),
    );
    expect(tree.frontmatter).toEqual({ title: "Plan", "mindmap-layout": "tb", tags: "[a, b]" });
    expect(tree.bodyStart).toBe(5);
    expect(find(tree, "Write docs").task).toBe("open");
    expect(find(tree, "Pick a name").task).toBe("done");
    expect(find(tree, "Tidy tree").suffix).toBe(" ^tidy");
    expect(find(tree, "Risks").suffix).toBe(" ##");
    expect(find(tree, "Paddle delay").list?.bullet).toBe("2)");
  });

  it("keeps prefix + text + suffix identical to every node line", () => {
    for (const name of ["mixed.md", "lists-only.md", "crlf.md"]) {
      const tree = parse(fixture(name));
      for (const n of tree.nodes)
        if (n.line >= 0) expect(n.prefix + n.text + n.suffix).toBe(tree.lines[n.line]);
    }
  });

  it("uses the file name as root when there is no single leading H1", () => {
    const tree = parse(fixture("lists-only.md"), "My list");
    expect(outline(tree)).toBe(
      ["My list", "  - Alpha", "    - A1", "    - A2", "      - A2a", "  - Beta", "  - Gamma", "  - Delta"].join("\n"),
    );
    expect(tree.root.line).toBe(-1);
    expect(tree.root.kind).toBe("root");
    expect(find(tree, "Beta").end).toBe(6);
    expect(find(tree, "Alpha").end).toBe(4);
  });

  it("two H1s, or structure before the H1, keep the synthetic root", () => {
    expect(outline(parse("# A\n# B\n", "T"))).toBe("T\n  # A\n  # B");
    expect(outline(parse("- x\n# A\n", "T"))).toBe("T\n  - x\n  # A");
    expect(outline(parseNote("# A\n## B\n", { title: "T", rootFromH1: false }))).toBe("T\n  # A\n    ## B");
  });

  it("nests skipped heading levels and climbs back correctly", () => {
    const tree = parse("# R\n#### deep\n## two\n### three\n## four\n", "T");
    expect(outline(tree)).toBe("# R\n  #### deep\n  ## two\n    ### three\n  ## four");
    expect(find(tree, "two").end).toBe(4);
    expect(find(tree, "four").end).toBe(5);
  });

  it("does not treat tags, thematic breaks, emphasis or setext underlines as nodes", () => {
    const tree = parse("#tag line\n---\n***\n* * *\n**bold** text\n-not a list\n1.5 apples\n", "T");
    expect(tree.nodes).toHaveLength(1);
  });

  it("supports empty headings and empty list items", () => {
    const tree = parse("## \n-\n- \n", "T");
    expect(tree.nodes.map((n) => [n.kind, n.text])).toEqual([
      ["root", "T"],
      ["heading", ""],
      ["list", ""],
      ["list", ""],
    ]);
  });

  it("handles fences with longer closing runs, tildes and backticks in info strings", () => {
    const text = "````md\n```\n- inner\n```\n````\n~~~\n# no\n~~~\n``` not `fence`\n- real\n";
    const tree = parse(text, "T");
    expect(tree.nodes.map((n) => n.text)).toEqual(["T", "real"]);
  });

  it("an unclosed frontmatter block is ordinary text", () => {
    const tree = parse("---\nkey: v\n- item\n", "T");
    expect(tree.bodyStart).toBe(0);
    expect(tree.frontmatter).toEqual({});
    expect(tree.nodes.map((n) => n.text)).toEqual(["T", "item"]);
  });

  it("lists continue over blank lines and indented code; a dedented paragraph ends them", () => {
    const text = "- a\n\n  - b\n\n      code\n- c\n\nplain\n  - d\n";
    const tree = parse(text, "T");
    expect(outline(tree)).toBe("T\n  - a\n    - b\n  - c\n  - d");
  });

  it("lazy continuation lines stay with the item", () => {
    const tree = parse("- a\nlazy\n- b\n", "T");
    expect(find(tree, "a").end).toBe(2);
    expect(tree.root.children).toHaveLength(2);
  });

  it("keeps wiki links and inline Markdown in the raw text", () => {
    const tree = parse("- [[Page#Part|alias]] and `code` and ==mark==\n", "T");
    expect(tree.nodes[1]!.text).toBe("[[Page#Part|alias]] and `code` and ==mark==");
  });

  it("assigns stable keys that survive edits elsewhere and disambiguate duplicates", () => {
    const a = parse("# R\n## A\n- x\n- x\n## B\n", "T");
    const b = parse("# R\nintro\n## A\n- x\n- x\n## B\n- new\n", "T");
    expect(a.nodes.map((n) => n.key)).toEqual(b.nodes.slice(0, 5).map((n) => n.key));
    expect(new Set(a.nodes.map((n) => n.key)).size).toBe(a.nodes.length);
  });

  it("stops at maxNodes and reports truncation", () => {
    const text = Array.from({ length: 50 }, (_, i) => `- item ${i}`).join("\n");
    const tree = parseNote(text, { title: "T", maxNodes: 10 });
    expect(tree.nodes).toHaveLength(10);
    expect(tree.truncated).toBe(true);
  });

  it("splitDoc handles empty text and final newlines", () => {
    expect(splitDoc("")).toEqual({ lines: [""], lineCount: 1 });
    expect(splitDoc("a\n")).toEqual({ lines: ["a", ""], lineCount: 1 });
    expect(splitDoc("a\nb")).toEqual({ lines: ["a", "b"], lineCount: 2 });
  });

  it("subtree and isAncestor", () => {
    const tree = parse(fixture("lists-only.md"));
    const alpha = find(tree, "Alpha");
    expect(subtree(alpha).map((n) => n.text)).toEqual(["Alpha", "A1", "A2", "A2a"]);
    expect(isAncestor(alpha, find(tree, "A2a"))).toBe(true);
    expect(isAncestor(find(tree, "A2a"), alpha)).toBe(false);
  });

  it("CRLF notes keep \\r in the suffix, not in the text", () => {
    const tree = parse(fixture("crlf.md"));
    expect(tree.root.text).toBe("Title");
    expect(find(tree, "a").suffix).toBe("\r");
    expect(outline(tree)).toBe("# Title\n  ## One\n    - a\n    - b\n  ## Two");
  });
});

describe("frontmatter comments", () => {
  it("the README example can be pasted into a note as it is", () => {
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    const block = /```yaml\r?\n([\s\S]*?)```/.exec(readme)![1]!;
    const tree = parse(`${block}\n- a`);
    const defaults = { direction: "lr", expandLevel: 0, spacing: "normal", colorMode: "branch" } as const;
    expect(resolveOptions(defaults, tree.frontmatter, true)).toMatchObject({
      invalid: [],
      direction: "tb",
      expandLevel: 2,
      spacing: "compact",
      colorMode: "depth",
    });
  });

  it("drops YAML comments and keeps # that is quoted or not preceded by a space", () => {
    const note = ["---", "a: tb  # c", "b: tb#c", 'c: "x # y"', "d: 'x # y' # c", "e: # only a comment", "f: tb\t# c", "---"];
    expect(parse(note.join("\n")).frontmatter).toEqual({ a: "tb", b: "tb#c", c: "x # y", d: "x # y", e: "", f: "tb" });
  });
});
