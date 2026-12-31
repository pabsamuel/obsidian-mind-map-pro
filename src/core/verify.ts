// Safety net for every edit: the new note must parse into exactly the tree the edit promises — the same nodes
// under the same parents in the same order, and the same content lines under each node (indentation, markers
// and blank lines aside). Anything else is refused instead of written.
import { parseNote } from "./parse";
import type { MindNode, MindTree } from "./types";

interface Shape {
  k: string;
  t: string;
  own: string[];
  c: Shape[];
}

export type Expectation =
  | { op: "rename"; node: MindNode }
  | { op: "move"; mover: MindNode; parent: MindNode; kind: "list" | "heading"; index: number }
  | { op: "insert"; parent: MindNode; kind: "list" | "heading"; index: number };

const FLAT = { title: "", rootFromH1: false, maxNodes: Number.MAX_SAFE_INTEGER };

/** Each node as kind, text, its own non-blank content lines (trimmed) and children; `wild` = line to ignore. */
function shapes(tree: MindTree, wild: number): { root: Shape; byLine: Map<number, Shape> } {
  const byLine = new Map<number, Shape>();
  const build = (n: MindNode): Shape => {
    const own: string[] = [];
    const take = (a: number, b: number) => {
      for (let i = a; i < b; i++) {
        const l = tree.lines[i]!.trim();
        if (l) own.push(l);
      }
    };
    let i = n.line + 1;
    for (const c of n.children) {
      take(i, c.line);
      i = c.end;
    }
    take(i, n.end);
    const isWild = n.line === wild && n.line >= 0;
    const sh: Shape = {
      k: isWild || !n.task ? n.kind : `${n.kind}:${n.task}`,
      t: isWild ? "*" : n.text,
      own,
      c: n.children.map(build),
    };
    byLine.set(n.line, sh);
    return sh;
  };
  return { root: build(tree.root), byLine };
}

function place(parent: Shape, sh: Shape, kind: "list" | "heading", index: number): void {
  const at = parent.c.flatMap((s, i) => (s.k.startsWith(kind) ? [i] : []));
  const i = index < at.length ? at[index]! : at.length ? at[at.length - 1]! + 1 : kind === "list" ? 0 : parent.c.length;
  parent.c.splice(i, 0, sh);
}

/** Whether `text` (the edited note) parses into what `e` promises for `tree`; `line` = the edited node's line. */
export function verifyEdit(tree: MindTree, text: string, e: Expectation, line: number): boolean {
  const before = shapes(parseNote(tree.lines.join("\n"), FLAT), e.op === "rename" ? e.node.line : -1);
  const of = (n: MindNode): Shape => before.byLine.get(n.line)!;
  if (e.op === "move") {
    const m = of(e.mover);
    const from = of(e.mover.parent!);
    from.c.splice(from.c.indexOf(m), 1);
    place(of(e.parent), m, e.kind, e.index);
  } else if (e.op === "insert") place(of(e.parent), { k: e.kind, t: "*", own: [], c: [] }, e.kind, e.index);
  const after = shapes(parseNote(text, FLAT), e.op === "move" ? -1 : line);
  return JSON.stringify(after.root) === JSON.stringify(before.root);
}
