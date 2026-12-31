// Mind map layout: tidy tree in four directions (left→right, right→left, top→bottom) and a radial layout.
// Input is the visible tree with measured node sizes; output is one box per node in map coordinates.
import { tidyLayout, type TidyNode } from "./tidy";
import type { Bounds, Box, Direction, Size } from "./types";

export interface LayoutInput {
  id: string;
  size: Size;
  children: LayoutInput[];
}

export interface MapLayout {
  direction: Direction;
  boxes: Map<string, Box>;
  /** Parent → child pairs in pre-order. */
  edges: [string, string][];
  bounds: Bounds;
}

export interface Gaps {
  sibling: number;
  level: number;
}

function preorder(root: LayoutInput): LayoutInput[] {
  const out: LayoutInput[] = [];
  const stack = [root];
  while (stack.length) {
    const n = stack.pop()!;
    out.push(n);
    for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]!);
  }
  return out;
}

export function boundsOf(boxes: Iterable<Box>): Bounds {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const b of boxes) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  if (minX > maxX) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

function edgesOf(order: LayoutInput[]): [string, string][] {
  const edges: [string, string][] = [];
  for (const n of order) for (const c of n.children) edges.push([n.id, c.id]);
  return edges;
}

function tidyBoxes(root: LayoutInput, direction: "lr" | "rl" | "tb", gaps: Gaps): Map<string, Box> {
  const horizontal = direction !== "tb";
  const toTidy = (n: LayoutInput): TidyNode => ({
    w: (horizontal ? n.size.h : n.size.w) + gaps.sibling,
    h: (horizontal ? n.size.w : n.size.h) + gaps.level,
    children: n.children.map(toTidy),
  });
  const pts = tidyLayout(toTidy(root));
  const order = preorder(root);
  const boxes = new Map<string, Box>();
  order.forEach((n, i) => {
    const p = pts[i]!;
    const { w, h } = n.size;
    const across = p.x + gaps.sibling / 2;
    if (direction === "tb") boxes.set(n.id, { x: across, y: p.y, w, h });
    else if (direction === "lr") boxes.set(n.id, { x: p.y, y: across, w, h });
    else boxes.set(n.id, { x: -p.y - w, y: across, w, h });
  });
  return boxes;
}

/**
 * Radial: the root in the centre, each subtree gets an angular wedge proportional to its leaf count, and
 * every ring is pushed out until its labels fit their wedges and clear the previous ring.
 */
function radialBoxes(root: LayoutInput, gaps: Gaps): Map<string, Box> {
  const leaves = new Map<LayoutInput, number>();
  const countLeaves = (n: LayoutInput): number => {
    const v = n.children.length ? n.children.reduce((s, c) => s + countLeaves(c), 0) : 1;
    leaves.set(n, v);
    return v;
  };
  countLeaves(root);
  const angle = new Map<LayoutInput, { a: number; span: number; depth: number }>();
  const byDepth: LayoutInput[][] = [];
  const assign = (n: LayoutInput, start: number, span: number, depth: number) => {
    angle.set(n, { a: start + span / 2, span, depth });
    (byDepth[depth] ??= []).push(n);
    const total = leaves.get(n)!;
    let at = start;
    for (const c of n.children) {
      const s = (span * leaves.get(c)!) / total;
      assign(c, at, s, depth + 1);
      at += s;
    }
  };
  assign(root, -Math.PI / 2, 2 * Math.PI, 0);
  const radius: number[] = [0];
  const maxHalf = byDepth.map((ns) => Math.max(...ns.map((n) => Math.hypot(n.size.w, n.size.h) / 2)));
  for (let d = 1; d < byDepth.length; d++) {
    let r = radius[d - 1]! + maxHalf[d - 1]! + maxHalf[d]! + gaps.level;
    for (const n of byDepth[d]!) {
      const { a, span } = angle.get(n)!;
      const tangent = Math.abs(n.size.w * Math.sin(a)) + Math.abs(n.size.h * Math.cos(a)) + gaps.sibling;
      const chord = Math.min(span, Math.PI);
      r = Math.max(r, (tangent / (2 * Math.sin(chord / 2))) * 1.05);
    }
    radius.push(r);
  }
  const boxes = new Map<string, Box>();
  for (const [n, { a, depth }] of angle) {
    const r = radius[depth]!;
    const cx = depth === 0 ? 0 : r * Math.cos(a);
    const cy = depth === 0 ? 0 : r * Math.sin(a);
    boxes.set(n.id, { x: cx - n.size.w / 2, y: cy - n.size.h / 2, w: n.size.w, h: n.size.h });
  }
  return boxes;
}

export function layoutMap(root: LayoutInput, direction: Direction, gaps: Gaps): MapLayout {
  const boxes = direction === "radial" ? radialBoxes(root, gaps) : tidyBoxes(root, direction, gaps);
  return { direction, boxes, edges: edgesOf(preorder(root)), bounds: boundsOf(boxes.values()) };
}

/** SVG path for the link between a parent and a child box. */
export function linkPath(direction: Direction, p: Box, c: Box): string {
  const r = (v: number) => Math.round(v * 10) / 10;
  if (direction === "tb") {
    const x1 = p.x + p.w / 2;
    const y1 = p.y + p.h;
    const x2 = c.x + c.w / 2;
    const y2 = c.y;
    const my = (y1 + y2) / 2;
    return `M${r(x1)},${r(y1)} C${r(x1)},${r(my)} ${r(x2)},${r(my)} ${r(x2)},${r(y2)}`;
  }
  if (direction === "radial") {
    const x1 = p.x + p.w / 2;
    const y1 = p.y + p.h / 2;
    const x2 = c.x + c.w / 2;
    const y2 = c.y + c.h / 2;
    return `M${r(x1)},${r(y1)} L${r(x2)},${r(y2)}`;
  }
  const rtl = direction === "rl";
  const x1 = rtl ? p.x : p.x + p.w;
  const y1 = p.y + p.h / 2;
  const x2 = rtl ? c.x + c.w : c.x;
  const y2 = c.y + c.h / 2;
  const mx = (x1 + x2) / 2;
  return `M${r(x1)},${r(y1)} C${r(mx)},${r(y1)} ${r(mx)},${r(y2)} ${r(x2)},${r(y2)}`;
}
