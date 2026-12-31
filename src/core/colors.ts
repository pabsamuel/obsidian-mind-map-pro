// Node colours: by depth, by top-level branch, or one neutral colour. The live view maps the index to a CSS
// class (theme variables, light/dark aware); the SVG export maps it to resolved colours.
import type { ColorMode, MindNode } from "./types";

export const PALETTE_SIZE = 8;

/** Obsidian's theme colour variables, in palette order. */
export const PALETTE_VARS = [
  "--color-blue",
  "--color-orange",
  "--color-green",
  "--color-purple",
  "--color-red",
  "--color-cyan",
  "--color-yellow",
  "--color-pink",
] as const;

/** Index of the top-level branch a node belongs to (-1 for the root). */
export function branchIndex(n: MindNode): number {
  let cur = n;
  while (cur.parent && cur.parent.parent) cur = cur.parent;
  if (!cur.parent) return -1;
  return cur.parent.children.indexOf(cur);
}

/** Palette index for a node, or -1 for "no accent colour" (root and mono mode). */
export function colorIndex(n: MindNode, mode: ColorMode): number {
  if (n.depth === 0 || mode === "mono") return -1;
  if (mode === "branch") return branchIndex(n) % PALETTE_SIZE;
  return (n.depth - 1) % PALETTE_SIZE;
}
