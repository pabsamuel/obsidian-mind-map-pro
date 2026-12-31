// Collapse state and the visible part of the tree. Collapse state is keyed by node key (text path), so it
// survives edits elsewhere in the note.
import type { MindNode, MindTree } from "./types";

/** Nodes at depth ≥ expandLevel that have children start collapsed (expandLevel 0 = show everything). */
export function initialCollapsed(tree: MindTree, expandLevel: number): Set<string> {
  const out = new Set<string>();
  if (expandLevel <= 0) return out;
  for (const n of tree.nodes) if (n.depth >= expandLevel && n.children.length) out.add(n.key);
  return out;
}

export const isCollapsed = (n: MindNode, collapsed: ReadonlySet<string>): boolean =>
  n.children.length > 0 && collapsed.has(n.key);

/** Visible nodes in pre-order. */
export function visibleNodes(root: MindNode, collapsed: ReadonlySet<string>): MindNode[] {
  const out: MindNode[] = [];
  const stack = [root];
  while (stack.length) {
    const n = stack.pop()!;
    out.push(n);
    if (isCollapsed(n, collapsed)) continue;
    for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]!);
  }
  return out;
}

export function visibleChildren(n: MindNode, collapsed: ReadonlySet<string>): MindNode[] {
  return isCollapsed(n, collapsed) ? [] : n.children;
}

/** Toggle one node; returns a new set. */
export function toggle(collapsed: ReadonlySet<string>, n: MindNode): Set<string> {
  const next = new Set(collapsed);
  if (next.has(n.key)) next.delete(n.key);
  else if (n.children.length) next.add(n.key);
  return next;
}

export function expandAll(): Set<string> {
  return new Set();
}

/** Collapse everything below depth 1 (the root's children stay visible). */
export function collapseAll(tree: MindTree): Set<string> {
  return initialCollapsed(tree, 1);
}

/** Make sure every ancestor of `n` is expanded (e.g. after jumping to a node from the editor). */
export function reveal(collapsed: ReadonlySet<string>, n: MindNode): Set<string> {
  const next = new Set(collapsed);
  for (let p = n.parent; p; p = p.parent) next.delete(p.key);
  return next;
}

/** The deepest node whose block contains `line` (used to follow the editor cursor). */
export function nodeAtLine(tree: MindTree, line: number): MindNode {
  let best = tree.root;
  for (const n of tree.nodes) if (n.line >= 0 && n.line <= line && line < n.end) best = n;
  return best;
}
