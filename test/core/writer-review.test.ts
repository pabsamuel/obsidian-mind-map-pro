// Regression tests for the independent review (docs/03 §11): each case is the reviewer's reproduction.
import { describe, expect, it } from "vitest";
import { parseNote } from "../../src/core/parse";
import { canDrop, type EditResult, insertNode, moveNode, renameNode } from "../../src/core/writer";
import { find, outline, parse } from "../helpers/tree";

const ok = (r: EditResult): { text: string; line: number } => {
  if (!r.ok) throw new Error(`edit failed: ${r.reason}`);
  return r;
};

describe("review 1: edits never mix trees", () => {
  it("refuses nodes from an older parse of the note (stale), even when the text looks alike", () => {
    const text = "# Root\n## Alpha\nImportant paragraph the user wrote\n### Deep\nDeep body\n## Beta\nBeta body\n";
    const old = parse(text);
    const now = parse(text.replace("# Root\n", "# Root\nNew line typed\n"));
    expect(moveNode(now, find(old, "Deep"), { mode: "after", ref: find(now, "Beta") })).toEqual({ ok: false, reason: "stale" });
    expect(moveNode(old, find(old, "Deep"), { mode: "after", ref: find(now, "Beta") })).toEqual({ ok: false, reason: "stale" });
    expect(insertNode(now, { mode: "inside", ref: old.root }, "x")).toEqual({ ok: false, reason: "stale" });
    expect(renameNode(now, find(old, "Alpha"), "x")).toEqual({ ok: false, reason: "stale" });
    expect(canDrop(now, find(old, "Deep"), { mode: "after", ref: find(now, "Beta") })).toBe(false);
  });
});

describe("review 2: truncated maps are read-only", () => {
  it("refuses every edit when the node limit cut the map short", () => {
    const tree = parseNote("## H\n- a\n- b\n\t- c\n\t- d\n## H2\n", { title: "T", maxNodes: 4 });
    expect(tree.truncated).toBe(true);
    const b = find(tree, "b");
    expect(moveNode(tree, b, { mode: "before", ref: find(tree, "a") })).toEqual({ ok: false, reason: "truncated" });
    expect(insertNode(tree, { mode: "after", ref: b }, "x")).toEqual({ ok: false, reason: "truncated" });
    expect(renameNode(tree, b, "x")).toEqual({ ok: false, reason: "truncated" });
    expect(canDrop(tree, b, { mode: "before", ref: find(tree, "a") })).toBe(false);
  });
});

describe("review 3: blocks next to list items", () => {
  it("a callout right after an item belongs to the section, not the item", () => {
    const text = "## Tasks\n- buy milk\n> [!warning] Deadline\n> Friday\n\n## Later\n- x\n";
    const tree = parse(text, "T");
    expect(find(tree, "buy milk").end).toBe(2);
    const r = ok(moveNode(tree, find(tree, "buy milk"), { mode: "inside", ref: find(tree, "x") }));
    expect(r.text).toBe("## Tasks\n> [!warning] Deadline\n> Friday\n\n## Later\n- x\n\t- buy milk\n");
  });

  it("an indented continuation line moves with its item", () => {
    const tree = parse("- a\n  - b\n  more of b\n- c\n", "T");
    expect(find(tree, "b").end).toBe(3);
    const r = ok(moveNode(tree, find(tree, "b"), { mode: "inside", ref: find(tree, "c") }));
    expect(r.text).toBe("- a\n- c\n  - b\n  more of b\n");
  });

  it("fences, tables and callouts indented into an item move with it, even without blank lines", () => {
    const text = "- a\n  ```js\n  # not a heading\n  ```\n  | x | y |\n  |---|---|\n  > [!note] n\n- b\n";
    const tree = parse(text, "T");
    expect(find(tree, "a").end).toBe(7);
    const r = ok(moveNode(tree, find(tree, "a"), { mode: "inside", ref: find(tree, "b") }));
    // The note has no nested items yet, so the new level uses Obsidian's default tab; columns stay aligned.
    expect(r.text).toBe("- b\n\t- a\n\t  ```js\n\t  # not a heading\n\t  ```\n\t  | x | y |\n\t  |---|---|\n\t  > [!note] n\n");
  });
});

describe("review 4: mixed tabs and spaces", () => {
  it("re-indents by column, so children stay with their parent", () => {
    const tree = parse("- x\n  - a\n\t- child\n- y\n\t- y1\n", "T");
    expect(find(tree, "child").parent!.text).toBe("a");
    const r = ok(moveNode(tree, find(tree, "a"), { mode: "inside", ref: find(tree, "y1") }));
    const after = parse(r.text, "T");
    expect(find(after, "a").parent!.text).toBe("y1");
    expect(find(after, "child").parent!.text).toBe("a");
    expect(r.text).toBe("- x\n- y\n\t- y1\n\t  - a\n\t\t- child\n");
  });
});

describe("review 5: ordered lists", () => {
  it("renumbers after a move and keeps the list's start number", () => {
    const tree = parse("1. a\n2. b\n3. c\n", "T");
    expect(ok(moveNode(tree, find(tree, "c"), { mode: "before", ref: find(tree, "a") })).text).toBe("1. c\n2. a\n3. b\n");
    expect(ok(moveNode(tree, find(tree, "a"), { mode: "after", ref: find(tree, "c") })).text).toBe("1. b\n2. c\n3. a\n");
    const five = parse("5. a\n6. b\n", "T");
    expect(ok(insertNode(five, { mode: "before", ref: find(five, "a") }, "N")).text).toBe("5. N\n6. a\n7. b\n");
    const same = parse("1. a\n1. b\n1. c\n", "T");
    expect(ok(moveNode(same, find(same, "c"), { mode: "before", ref: find(same, "a") })).text).toBe("1. c\n1. a\n1. b\n");
  });

  it("a moved item takes the destination's marker style; the list it left is renumbered", () => {
    const tree = parse("1. a\n2. b\n3. c\n\n- x\n- y\n", "T");
    expect(ok(moveNode(tree, find(tree, "x"), { mode: "after", ref: find(tree, "a") })).text).toBe(
      "1. a\n2. x\n3. b\n4. c\n\n- y\n",
    );
    expect(ok(moveNode(tree, find(tree, "a"), { mode: "after", ref: find(tree, "x") })).text).toBe(
      "1. b\n2. c\n\n- x\n- a\n- y\n",
    );
    const stars = parse("- a\n- b\n* c\n", "T");
    expect(ok(moveNode(stars, find(stars, "c"), { mode: "after", ref: find(stars, "a") })).text).toBe("- a\n- c\n- b\n");
  });

  it("new children sit at least at the parent's content column", () => {
    const tree = parse("10. item\n  - x\n", "T");
    expect(find(tree, "x").parent!.text).not.toBe("item");
    const r = ok(insertNode(tree, { mode: "inside", ref: find(tree, "item") }, "child"));
    expect(find(parse(r.text, "T"), "child").parent!.text).toBe("item");
    const spaces = parse("- p\n  - q\n1. a\n", "T");
    expect(ok(insertNode(spaces, { mode: "inside", ref: find(spaces, "a") }, "c")).text).toBe("- p\n  - q\n1. a\n   - c\n");
  });
});

describe("review 6: line endings per line", () => {
  it("never rewrites the ending of an untouched line", () => {
    const tree = parse("# R\r\n- a\r\n- b\n- c\r\n");
    expect(ok(renameNode(tree, find(tree, "a"), "A")).text).toBe("# R\r\n- A\r\n- b\n- c\r\n");
    expect(ok(moveNode(tree, find(tree, "c"), { mode: "before", ref: find(tree, "a") })).text).toBe(
      "# R\r\n- c\r\n- a\r\n- b\n",
    );
  });

  it("a last line without newline gets an ending when it moves up; the new last line has none", () => {
    const tree = parse("# R\r\n- a\r\n- b");
    expect(ok(moveNode(tree, find(tree, "b"), { mode: "before", ref: find(tree, "a") })).text).toBe("# R\r\n- b\r\n- a");
    expect(ok(insertNode(tree, { mode: "after", ref: find(tree, "b") }, "c")).text).toBe("# R\r\n- a\r\n- b\r\n- c");
  });
});

describe("review 7: parser fidelity", () => {
  it("a heading inside a list item is item content", () => {
    const tree = parse("## H1\n- item\n  # inner\n  text\n## H2\n- other\n", "T");
    expect(outline(tree)).toBe("T\n  ## H1\n    - item\n  ## H2\n    - other");
    expect(find(tree, "item").end).toBe(4);
    const r = ok(moveNode(tree, find(tree, "item"), { mode: "after", ref: find(tree, "other") }));
    expect(r.text).toBe("## H1\n## H2\n- other\n- item\n  # inner\n  text\n");
  });

  it("HTML blocks, mid-line comments, indented code and setext underlines never become nodes", () => {
    expect(outline(parse("<details>\n- x\n</details>\n\n- real\n", "T"))).toBe("T\n  - real");
    expect(outline(parse("- a %% hidden\n- b\nstill hidden %%\n- c\n", "T"))).toBe("T\n  - a %% hidden\n  - c");
    expect(outline(parse("## H\n\n    - code\n    # code\n\n- real\n", "T"))).toBe("T\n  ## H\n    - real");
    expect(outline(parse("Para\n-\n- real\n", "T"))).toBe("T\n  - real");
    expect(outline(parse("- a\n\n      - code in a\n- b\n", "T"))).toBe("T\n  - a\n  - b");
    // A block tag inside a list item ends where the item does.
    expect(outline(parse("- a\n  <div>\n  - inside html\n- b\n", "T"))).toBe("T\n  - a\n  - b");
  });

  it("refuses an edit whose result would not parse back as promised", () => {
    const tree = parse("- a\n- b\n- c\n", "T");
    expect(renameNode(tree, find(tree, "a"), "a %% opens a comment")).toEqual({ ok: false, reason: "unsafe" });
  });
});
