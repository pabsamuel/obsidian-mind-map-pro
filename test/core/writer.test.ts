import { describe, expect, it } from "vitest";
import { indentUnit } from "../../src/core/place";
import { canDrop, type EditResult, insertNode, moveNode, renameNode } from "../../src/core/writer";
import { find, fixture, outline, parse } from "../helpers/tree";

const ok = (r: EditResult): { text: string; line: number } => {
  if (!r.ok) throw new Error(`edit failed: ${r.reason}`);
  return r;
};

/** [first changed line, last changed line + 1) of the old text — everything outside is byte-identical. */
function changed(oldText: string, newText: string): [number, number] {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return [p, a.length - s];
}

describe("renameNode", () => {
  it("replaces only the text, keeping marker, checkbox and block id", () => {
    const text = "- [ ] Write docs ^abc\n- other\n";
    const tree = parse(text);
    const r = ok(renameNode(tree, find(tree, "Write docs"), "Write the README"));
    expect(r.text).toBe("- [ ] Write the README ^abc\n- other\n");
    expect(r.line).toBe(0);
  });

  it("keeps closing hashes, escapes a trailing hash run and flattens new lines", () => {
    const tree = parse("# Root\n## Risks ##\n");
    expect(ok(renameNode(tree, find(tree, "Risks"), "Big\nrisks")).text).toBe("# Root\n## Big risks ##\n");
    expect(ok(renameNode(tree, find(tree, "Risks"), "Use C #")).text).toBe("# Root\n## Use C \\# ##\n");
    expect(ok(renameNode(tree, find(tree, "Risks"), "C#")).text).toBe("# Root\n## C# ##\n");
  });

  it("adds the missing space after an empty marker", () => {
    const tree = parse("##\n-\n", "T");
    expect(ok(renameNode(tree, tree.nodes[1]!, "Title")).text).toBe("## Title\n-\n");
    expect(ok(renameNode(tree, tree.nodes[2]!, "item")).text).toBe("##\n- item\n");
  });

  it("refuses the synthetic root and reports unchanged text", () => {
    const tree = parse("- a\n", "File");
    expect(renameNode(tree, tree.root, "x")).toEqual({ ok: false, reason: "synthetic_root" });
    expect(renameNode(tree, find(tree, "a"), "a")).toEqual({ ok: false, reason: "no_change" });
  });

  it("keeps CRLF endings and a missing final newline", () => {
    const crlf = parse(fixture("crlf.md"));
    expect(ok(renameNode(crlf, find(crlf, "a"), "A")).text).toBe(fixture("crlf.md").replace("- a\r", "- A\r"));
    const bare = parse("# R\r\n- a\r\n- b", "T");
    expect(ok(renameNode(bare, find(bare, "b"), "B")).text).toBe("# R\r\n- a\r\n- B");
  });
});

describe("moveNode: list items", () => {
  const doc = "# R\n\n## A\n- one\n\t- one.a\n- two\n- three\n\n## B\nPara B.\n\n## C\n- c1\n";

  it("reorders siblings; only the moved lines change", () => {
    const tree = parse(doc);
    const r = ok(moveNode(tree, find(tree, "three"), { mode: "before", ref: find(tree, "one") }));
    expect(r.text).toBe("# R\n\n## A\n- three\n- one\n\t- one.a\n- two\n\n## B\nPara B.\n\n## C\n- c1\n");
    expect(r.line).toBe(3);
    expect(changed(doc, r.text)).toEqual([3, 7]);
  });

  it("moves a subtree after a sibling with its children", () => {
    const tree = parse(doc);
    const r = ok(moveNode(tree, find(tree, "one"), { mode: "after", ref: find(tree, "two") }));
    expect(r.text).toBe("# R\n\n## A\n- two\n- one\n\t- one.a\n- three\n\n## B\nPara B.\n\n## C\n- c1\n");
    expect(r.line).toBe(4);
  });

  it("reparents into a list item, re-indenting with the note's indent unit", () => {
    const tree = parse(doc);
    expect(indentUnit(tree)).toBe("\t");
    const r = ok(moveNode(tree, find(tree, "three"), { mode: "inside", ref: find(tree, "two") }));
    expect(r.text).toBe("# R\n\n## A\n- one\n\t- one.a\n- two\n\t- three\n\n## B\nPara B.\n\n## C\n- c1\n");
    const t2 = parse(r.text);
    expect(find(t2, "three").parent!.text).toBe("two");
  });

  it("outdents a nested item to the top level, including its own children", () => {
    const text = "- a\n  - b\n    - c\n- d\n";
    const tree = parse(text, "T");
    expect(indentUnit(tree)).toBe("  ");
    const r = ok(moveNode(tree, find(tree, "b"), { mode: "after", ref: find(tree, "d") }));
    expect(r.text).toBe("- a\n- d\n- b\n  - c\n");
  });

  it("moves into a heading without a list: separated from paragraphs and the next heading", () => {
    const tree = parse(doc);
    const r = ok(moveNode(tree, find(tree, "two"), { mode: "inside", ref: find(tree, "B") }));
    expect(r.text).toBe("# R\n\n## A\n- one\n\t- one.a\n- three\n\n## B\nPara B.\n\n- two\n\n## C\n- c1\n");
    expect(r.line).toBe(10);
    expect(outline(parse(r.text))).toContain("## B\n    - two");
  });

  it("dropping a list item onto a heading's edge appends it to that parent's list", () => {
    const tree = parse(doc);
    const r = ok(moveNode(tree, find(tree, "c1"), { mode: "before", ref: find(tree, "B") }));
    expect(find(parse(r.text), "c1").parent!.text).toBe("R");
  });

  it("leaves one blank line where a lone item was removed", () => {
    const text = "## A\n\n- x\n\nPara\n\n## B\n- y\n";
    const tree = parse(text, "T");
    const r = ok(moveNode(tree, find(tree, "x"), { mode: "before", ref: find(tree, "y") }));
    expect(r.text).toBe("## A\n\nPara\n\n## B\n- x\n- y\n");
  });

  it("keeps CRLF line endings", () => {
    const text = fixture("crlf.md");
    const tree = parse(text);
    const r = ok(moveNode(tree, find(tree, "b"), { mode: "before", ref: find(tree, "a") }));
    expect(r.text).toBe(text.replace("- a\r\n- b\r\n", "- b\r\n- a\r\n"));
  });
});

describe("moveNode: headings", () => {
  const doc = "# Root\n\n## A\na text\n\n```\n## not\n```\n\n## B\nb text\n### B1\nb1\n";

  it("moves a section before its sibling, carrying content and code blocks", () => {
    const tree = parse(doc);
    const r = ok(moveNode(tree, find(tree, "B"), { mode: "before", ref: find(tree, "A") }));
    expect(r.text).toBe("# Root\n\n## B\nb text\n### B1\nb1\n\n## A\na text\n\n```\n## not\n```\n");
    expect(r.line).toBe(2);
  });

  it("moves a section to the end of the note", () => {
    const tree = parse(doc);
    const r = ok(moveNode(tree, find(tree, "A"), { mode: "after", ref: find(tree, "B") }));
    expect(r.text).toBe("# Root\n\n## B\nb text\n### B1\nb1\n\n## A\na text\n\n```\n## not\n```\n");
    expect(r.line).toBe(7);
  });

  it("re-levels a moved heading and all of its sub-headings", () => {
    const tree = parse(doc);
    const r = ok(moveNode(tree, find(tree, "B"), { mode: "inside", ref: find(tree, "A") }));
    expect(r.text).toBe("# Root\n\n## A\na text\n\n```\n## not\n```\n\n### B\nb text\n#### B1\nb1\n");
    expect(outline(parse(r.text))).toBe("# Root\n  ## A\n    ### B\n      #### B1");
  });

  it("promotes a sub-heading to a sibling of its parent", () => {
    const tree = parse(doc);
    const r = ok(moveNode(tree, find(tree, "B1"), { mode: "before", ref: find(tree, "A") }));
    expect(r.text).toBe("# Root\n\n## B1\nb1\n\n## A\na text\n\n```\n## not\n```\n\n## B\nb text\n");
  });

  it("refuses levels beyond H6, headings under list items, the root and moves into itself", () => {
    const deep = parse("# R\n## a\n### b\n#### c\n##### d\n###### e\n## x\n### y\n");
    expect(moveNode(deep, find(deep, "x"), { mode: "inside", ref: find(deep, "e") })).toEqual({
      ok: false,
      reason: "too_deep",
    });
    expect(canDrop(deep, find(deep, "x"), { mode: "inside", ref: find(deep, "e") })).toBe(false);
    const mixed = parse("# R\n- item\n## H\n");
    expect(moveNode(mixed, find(mixed, "H"), { mode: "inside", ref: find(mixed, "item") })).toEqual({
      ok: false,
      reason: "heading_under_list",
    });
    expect(canDrop(mixed, find(mixed, "H"), { mode: "inside", ref: find(mixed, "item") })).toBe(false);
    expect(moveNode(mixed, mixed.root, { mode: "inside", ref: find(mixed, "H") }).ok).toBe(false);
    const tree = parse(doc);
    expect(moveNode(tree, find(tree, "B"), { mode: "inside", ref: find(tree, "B1") })).toEqual({
      ok: false,
      reason: "into_self",
    });
    expect(canDrop(tree, find(tree, "B"), { mode: "inside", ref: find(tree, "B1") })).toBe(false);
    expect(canDrop(tree, find(tree, "B1"), { mode: "before", ref: find(tree, "A") })).toBe(true);
  });

  it("a heading dropped next to a list item becomes the first sub-heading of that section", () => {
    const tree = parse("# R\n## A\n- item\n### A1\n## B\n");
    const r = ok(moveNode(tree, find(tree, "B"), { mode: "after", ref: find(tree, "item") }));
    expect(outline(parse(r.text))).toBe("# R\n  ## A\n    - item\n    ### B\n    ### A1");
  });

  it("reports no change when dropped where it already is", () => {
    const tree = parse(doc);
    expect(moveNode(tree, find(tree, "B"), { mode: "after", ref: find(tree, "A") })).toEqual({
      ok: false,
      reason: "no_change",
    });
    expect(moveNode(tree, find(tree, "B1"), { mode: "inside", ref: find(tree, "B") }).ok).toBe(false);
  });
});

describe("insertNode", () => {
  it("adds a sibling list item copying bullet and checkbox style", () => {
    const tree = parse("- [ ] a\n- [x] b\n", "T");
    const r = ok(insertNode(tree, { mode: "after", ref: find(tree, "a") }, "new"));
    expect(r.text).toBe("- [ ] a\n- [ ] new\n- [x] b\n");
    expect(r.line).toBe(1);
  });

  it("numbers ordered lists and nests children under list items", () => {
    const tree = parse("1. a\n2. b\n", "T");
    expect(ok(insertNode(tree, { mode: "after", ref: find(tree, "b") }, "c")).text).toBe("1. a\n2. b\n3. c\n");
    expect(ok(insertNode(tree, { mode: "inside", ref: find(tree, "a") }, "a1")).text).toBe("1. a\n\t- a1\n2. b\n");
  });

  it("adds a child list under a heading with only a paragraph", () => {
    const tree = parse("# R\n## H\nSome text.\n## Next\n");
    const r = ok(insertNode(tree, { mode: "inside", ref: find(tree, "H") }, "point"));
    expect(r.text).toBe("# R\n## H\nSome text.\n\n- point\n\n## Next\n");
    expect(r.line).toBe(4);
  });

  it("adds a heading next to a heading and a first item under the synthetic root", () => {
    const tree = parse("# R\n## A\n", "T");
    expect(ok(insertNode(tree, { mode: "after", ref: find(tree, "A") }, "B")).text).toBe("# R\n## A\n\n## B\n");
    const empty = parse("", "T");
    expect(ok(insertNode(empty, { mode: "inside", ref: empty.root }, "first")).text).toBe("- first\n");
    const fm = parse("---\na: 1\n---\n", "T");
    expect(ok(insertNode(fm, { mode: "inside", ref: fm.root }, "x")).text).toBe("---\na: 1\n---\n- x\n");
  });

  it("next to an H6 adds an H6; inside a heading always adds a list item", () => {
    const tree = parse("# a\n## b\n### c\n#### d\n##### e\n###### f\n");
    expect(ok(insertNode(tree, { mode: "after", ref: find(tree, "f") }, "g")).text).toContain("###### f\n\n###### g");
    expect(ok(insertNode(tree, { mode: "inside", ref: find(tree, "f") }, "g")).text).toContain("###### f\n- g");
  });
});
