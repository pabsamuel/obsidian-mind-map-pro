// Randomised checks on generated notes with nested lists (tabs, spaces and both mixed), ordered lists, tasks,
// lazy and indented continuation lines, callouts, tables, fences, math, comments, HTML blocks and headings
// inside list items — attached to items with and without blank lines — in LF, CRLF and mixed-ending files.
// For thousands of random moves, inserts and renames every accepted result must keep: every node and its
// parent (except the mover's new parent), the mover's exact descendants, every content line under the same
// node, every untouched line byte for byte (ordered numbers aside) and each line's own ending.
import { describe, expect, it } from "vitest";
import { parseNote, subtree } from "../../src/core/parse";
import { indentCols } from "../../src/core/scan";
import type { MindNode, MindTree } from "../../src/core/types";
import { canDrop, type DropMode, insertNode, moveNode, renameNode } from "../../src/core/writer";
import { parse } from "../helpers/tree";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

interface Item {
  indent: string;
  cols: number;
  content: number;
}

function randomDoc(r: () => number, seed: number): string {
  const pick = <T,>(xs: T[]): T => xs[Math.floor(r() * xs.length)]!;
  const lines: string[] = r() < 0.7 ? ["---", "k: v", "---"] : [];
  const units = ["\t", "  ", "    "];
  const fixed = pick(units);
  const mixed = r() < 0.3;
  let id = 0;
  let level = 1;
  let path: Item[] = [];
  const n = 10 + Math.floor(r() * 30);
  for (let i = 0; i < n; i++) {
    const x = r();
    if (x < 0.15) {
      level = Math.max(1, Math.min(5, level + Math.floor(r() * 3) - 1));
      if (r() < 0.3 && lines.length) lines.push("");
      lines.push(`${"#".repeat(level)} H${id++}`);
      path = [];
    } else if (x < 0.7) {
      const d = Math.floor(r() * (path.length + 1));
      let indent = "";
      if (d < path.length && !(mixed && r() < 0.3)) indent = path[d]!.indent;
      else if (d > 0) {
        const p = path[d - 1]!;
        indent = p.indent + (mixed ? pick(units) : fixed);
        const c = indentCols(indent);
        if (c < p.content || c >= p.content + 4) indent = p.indent + " ".repeat(p.content - p.cols);
      }
      const bullet = pick(["-", "-", "*", "+", "1.", "1.", "2)"]);
      const box = r() < 0.15 ? pick(["[ ] ", "[x] "]) : "";
      const cols = indentCols(indent);
      const content = cols + bullet.length + 1;
      lines.push(`${indent}${bullet} ${box}L${id++}${r() < 0.1 ? ` ^b${id}` : ""}`);
      path = [...path.slice(0, d), { indent, cols, content }];
      const cont = indent + " ".repeat(content - cols);
      const y = r();
      if (y < 0.08) lines.push(`lazy${id++}`);
      else if (y < 0.16) lines.push(`${cont}cont${id++}`);
      else if (y < 0.22) lines.push(`${cont}\`\`\``, `${cont}# fake${id}`, `${cont}- fake${id++}`, `${cont}\`\`\``);
      else if (y < 0.28) lines.push(`${cont}> [!note] q${id}`, `${cont}> more${id++}`);
      else if (y < 0.32) lines.push(`${cont}| t${id++} | x |`, `${cont}|---|---|`);
      else if (y < 0.36) lines.push(`${cont}# inner${id++}`, `${cont}text${id++}`);
      else if (y < 0.4) lines.push("", `${cont}para${id++}`);
      else if (y < 0.43) lines.push(`${cont}$$`, `${cont}m${id++}`, `${cont}$$`);
      else if (y < 0.46) lines.push(`${cont}%%`, `${cont}- hidden${id++}`, `${cont}%%`);
      else if (y < 0.49) lines.push(`${cont}<details>`, `${cont}- h${id++}`, `${cont}</details>`, "");
      else if (y < 0.53) {
        lines.push(pick([`> [!warning] w${id}`, `| s${id} | y |`, "```", `<!-- c${id} -->`, "---"]));
        if (lines[lines.length - 1] === "```") lines.push(`- code${id}`, "```");
        id++;
        path = [];
      }
    } else if (x < 0.8) {
      lines.push("");
      if (r() < 0.5) path = [];
    } else if (x < 0.9) {
      lines.push("", `Paragraph P${id++}.`, "");
      path = [];
    } else {
      lines.push("", "```", `# fake ${id}`, `- fake ${id++}`, "```", "");
      path = [];
    }
  }
  let text = lines.join("\n") + (r() < 0.8 ? "\n" : "");
  if (seed % 5 === 0) text = text.replace(/\n/g, "\r\n");
  else if (seed % 7 === 0) text = text.replace(/\n/g, () => (r() < 0.5 ? "\r\n" : "\n"));
  return text;
}

const flat = (text: string) => parseNote(text, { title: "T", rootFromH1: false });
const label = (n: MindNode) => `${n.kind}:${n.text}`;

/** For every non-blank content line: "<owning node> <line, trimmed>", sorted. */
function owned(t: MindTree): string[] {
  const out: string[] = [];
  const nodeLines = new Set(t.nodes.map((n) => n.line));
  const walk = (n: MindNode, a: number, b: number) => {
    let i = a;
    for (const c of n.children) {
      for (; i < c.line; i++) if (!nodeLines.has(i) && t.lines[i]!.trim()) out.push(`${label(n)} ${t.lines[i]!.trim()}`);
      walk(c, c.line + 1, c.end);
      i = c.end;
    }
    for (; i < b; i++) if (!nodeLines.has(i) && t.lines[i]!.trim()) out.push(`${label(n)} ${t.lines[i]!.trim()}`);
  };
  walk(t.root, 0, t.lineCount);
  return out.sort();
}

const parents = (t: MindTree) => new Map(t.nodes.filter((n) => n.parent).map((n) => [label(n), label(n.parent!)]));
const kids = (n: MindNode) => subtree(n).map(label);
const num = (l: string) => l.replace(/^([ \t]*)\d{1,9}([.)])/, "$1#$2");
const nonBlank = (ls: string[]) => ls.filter((l) => l.trim() !== "").map(num);

function checkLines(after: MindTree, text: string, before: string) {
  for (const n of after.nodes) if (n.line >= 0) expect(n.prefix + n.text + n.suffix).toBe(after.lines[n.line]);
  expect(text.endsWith("\n")).toBe(before.endsWith("\n"));
  if (!before.replace(/\r\n/g, "").includes("\n")) for (const l of text.split("\n").slice(0, -1)) expect(l.endsWith("\r")).toBe(true);
}

describe("writer properties (fuzz)", () => {
  it("random moves keep every node, parent, descendant, content line and untouched line", () => {
    const stats = { applied: 0, unsafe: 0, refused: 0 };
    const modes: DropMode[] = ["before", "after", "inside"];
    for (let seed = 1; seed <= 1200; seed++) {
      const r = rng(seed);
      const text = randomDoc(r, seed);
      // The H1 stays an ordinary, movable node here, so a move never changes which node is the root.
      const tree = flat(text);
      if (tree.nodes.length < 3) continue;
      // The document is self-consistent: node lines intact, extents nested.
      for (const n of tree.nodes)
        for (const c of n.children) expect(c.line >= n.line && c.end <= n.end).toBe(true);
      for (let k = 0; k < 4; k++) {
        const mover = tree.nodes[1 + Math.floor(r() * (tree.nodes.length - 1))]!;
        const ref = tree.nodes[Math.floor(r() * tree.nodes.length)]!;
        const mode = modes[Math.floor(r() * 3)]!;
        const res = moveNode(tree, mover, { mode, ref });
        const allowed = canDrop(tree, mover, { mode, ref });
        if (!res.ok) {
          if (res.reason === "unsafe") {
            stats.unsafe++;
            throw new Error(`unsafe seed ${seed}: ${mover.text} ${mode} ${ref.text}\n${text}`);
          }
          stats.refused++;
          if (res.reason !== "no_change") expect(allowed).toBe(false);
          continue;
        }
        expect(allowed).toBe(true);
        stats.applied++;
        const after = flat(res.text);
        const moved = after.nodes.find((n) => label(n) === label(mover))!;
        expect(moved.line).toBe(res.line);
        expect(kids(moved)).toEqual(kids(mover));
        const pb = parents(tree);
        const pa = parents(after);
        for (const [n, p] of pb) if (n !== label(mover) && !n.startsWith("root")) expect(pa.get(n) ?? `root:T`).toBe(p);
        if (mode === "inside" && ref.kind === mover.kind) expect(label(moved.parent!)).toBe(label(ref));
        if (mode !== "inside" && ref.kind === mover.kind && ref.parent) expect(label(moved.parent!)).toBe(label(ref.parent));
        expect(owned(after)).toEqual(owned(tree));
        const outsideBefore = [...tree.lines.slice(0, mover.line), ...tree.lines.slice(mover.end, tree.lineCount)];
        const outsideAfter = [...after.lines.slice(0, moved.line), ...after.lines.slice(moved.end, after.lineCount)];
        const strip = (ls: string[]) => nonBlank(ls).map((l, i, a) => (i === a.length - 1 ? l.replace(/\r$/, "") : l));
        expect(strip(outsideAfter)).toEqual(strip(outsideBefore));
        checkLines(after, res.text, text);
      }
    }
    expect(stats.applied).toBeGreaterThan(2000);
    expect(stats.unsafe).toBe(0);
  });

  it("random inserts and renames keep the rest of the note; tricky names are refused, never written", () => {
    let applied = 0;
    const names = ["New node", "x %% y", "ends with ##", "[ ] task", "- dash", "> quote", "a\nb", "<div>", "```"];
    for (let seed = 2001; seed <= 2600; seed++) {
      const r = rng(seed);
      const text = randomDoc(r, seed);
      const tree = parse(text, "T");
      const ref = tree.nodes[Math.floor(r() * tree.nodes.length)]!;
      const mode = (["before", "after", "inside"] as DropMode[])[Math.floor(r() * 3)]!;
      const name = names[Math.floor(r() * names.length)]!;
      for (const res of [insertNode(tree, { mode, ref }, name), renameNode(tree, ref, name)]) {
        if (!res.ok) {
          expect(["unsafe", "no_change", "synthetic_root"]).toContain(res.reason);
          continue;
        }
        applied++;
        const after = parse(res.text, "T");
        const changed = after.nodes.find((n) => n.line === res.line)!;
        const keep = (t: MindTree) => owned(t).filter((l) => !l.startsWith(label(changed)) && !l.startsWith(label(ref)));
        expect(keep(after)).toEqual(keep(tree));
        expect(after.nodes.length - tree.nodes.length).toBeLessThanOrEqual(1);
        checkLines(after, res.text, text);
      }
    }
    expect(applied).toBeGreaterThan(500);
  });
});
