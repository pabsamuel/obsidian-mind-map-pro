// Where an edit lands: the parent and index among its list or heading children (resolve), and the note line
// and indentation for it (slot).
import { indentCols } from "./scan";
import type { MindNode, MindTree } from "./types";
import type { DropTarget } from "./writer";

const blank = (l: string | undefined) => l === undefined || l.trim() === "";

export interface Placement {
  parent: MindNode;
  kind: "list" | "heading";
  index: number;
}

export const region = (p: MindNode, kind: "list" | "heading", skip: MindNode | null) =>
  p.children.filter((c) => c.kind === kind && c !== skip);

function nearestHeading(n: MindNode): MindNode {
  let p = n;
  while (p.kind === "list" && p.parent) p = p.parent;
  return p;
}

export function resolve(tree: MindTree, kind: "list" | "heading", t: DropTarget, skip: MindNode | null): Placement {
  if (t.mode === "inside" || t.ref === tree.root)
    return { parent: t.ref, kind, index: region(t.ref, kind, skip).length };
  if (kind === "heading" && t.ref.kind === "list") return { parent: nearestHeading(t.ref), kind, index: 0 };
  const parent = t.ref.parent!;
  const r = region(parent, kind, skip);
  if (t.ref.kind !== kind) return { parent, kind, index: r.length };
  const i = r.indexOf(t.ref);
  return { parent, kind, index: t.mode === "before" ? i : i + 1 };
}

/** Most common extra indentation of a nested list item relative to its parent (default: a tab). */
export function indentUnit(tree: MindTree): string {
  const counts = new Map<string, number>();
  for (const n of tree.nodes) {
    const p = n.parent;
    if (n.list && p?.list && n.list.indent.startsWith(p.list.indent)) {
      const u = n.list.indent.slice(p.list.indent.length);
      if (u) counts.set(u, (counts.get(u) ?? 0) + 1);
    }
  }
  let best = "\t";
  let max = 0;
  for (const [u, c] of counts)
    if (c > max) {
      best = u;
      max = c;
    }
  return best;
}

/** Indentation for a first child of list item `p`: one indent unit, but never left of p's content column. */
function childIndent(tree: MindTree, p: MindNode): string {
  const l = p.list!;
  const unit = l.indent + indentUnit(tree);
  return indentCols(unit) >= l.content ? unit : l.indent + " ".repeat(l.content - l.cols);
}

/** Lines in this indentation use tabs (an empty indentation follows the note's usual unit). */
export const usesTabs = (tree: MindTree, indent: string): boolean =>
  indent ? indent.includes("\t") : indentUnit(tree).includes("\t");

export interface Slot {
  q: number;
  indent: string;
  level: number;
  /** Region was empty under a heading/root: separate the new list from paragraphs and headings. */
  looseList: boolean;
}

export function slot(tree: MindTree, pl: Placement, skip: MindNode | null): Slot {
  const { parent: p, kind, index } = pl;
  const r = region(p, kind, skip);
  const ref = r[Math.min(index, r.length - 1)];
  if (kind === "heading") {
    const level = ref ? ref.level : p.kind === "root" ? 1 : p.level + 1;
    return { q: index < r.length ? r[index]!.line : p.end, indent: "", level, looseList: false };
  }
  if (ref) {
    const q = index < r.length ? r[index]!.line : r[r.length - 1]!.end;
    return { q, indent: ref.list!.indent, level: 0, looseList: false };
  }
  if (p.kind === "list") return { q: p.end, indent: childIndent(tree, p), level: 0, looseList: false };
  const firstHeading = region(p, "heading", null)[0];
  let q = firstHeading ? firstHeading.line : p.end;
  const floor = Math.max(p.line + 1, tree.bodyStart);
  while (q > floor && blank(tree.lines[q - 1])) q--;
  return { q, indent: "", level: 0, looseList: true };
}

