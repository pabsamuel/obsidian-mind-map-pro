// Non-layered tidy tree layout in linear time (A. van der Ploeg, "Drawing non-layered tidy trees in linear
// time", Software: Practice and Experience, 2014) — an extension of Reingold–Tilford / Walker for nodes of
// different sizes. Coordinates are "vertical": x runs across siblings, y runs down the levels. A child's
// y is its parent's y + parent's height, so wide labels never overlap deeper levels.
// Implemented from the paper's description; pure, no dependencies.

export interface TidyNode {
  /** Extent across siblings (including the sibling gap). */
  w: number;
  /** Extent along the depth axis (including the level gap). */
  h: number;
  children: TidyNode[];
}

/** Left/top corner of each node's slot, in input pre-order. */
export interface TidyPoint {
  x: number;
  y: number;
}

class T {
  x = 0;
  y = 0;
  prelim = 0;
  mod = 0;
  shift = 0;
  change = 0;
  tl: T | null = null;
  tr: T | null = null;
  el: T = this;
  er: T = this;
  msel = 0;
  mser = 0;
  c: T[] = [];
  constructor(
    readonly w: number,
    readonly h: number,
  ) {}
}

interface IYL {
  lowY: number;
  index: number;
  nxt: IYL | null;
}

const bottom = (t: T) => t.y + t.h;

function setExtremes(t: T): void {
  if (t.c.length === 0) {
    t.el = t;
    t.er = t;
    t.msel = 0;
    t.mser = 0;
  } else {
    const first = t.c[0]!;
    const last = t.c[t.c.length - 1]!;
    t.el = first.el;
    t.msel = first.msel;
    t.er = last.er;
    t.mser = last.mser;
  }
}

function updateIYL(lowY: number, index: number, ih: IYL | null): IYL {
  let h = ih;
  while (h !== null && lowY >= h.lowY) h = h.nxt;
  return { lowY, index, nxt: h };
}

function distributeExtra(t: T, i: number, si: number, dist: number): void {
  if (si !== i - 1) {
    const nr = i - si;
    t.c[si + 1]!.shift += dist / nr;
    t.c[i]!.shift -= dist / nr;
    t.c[i]!.change -= dist - dist / nr;
  }
}

function moveSubtree(t: T, i: number, si: number, dist: number): void {
  const ci = t.c[i]!;
  ci.mod += dist;
  ci.msel += dist;
  ci.mser += dist;
  distributeExtra(t, i, si, dist);
}

function setLeftThread(t: T, i: number, cl: T, modsumcl: number): void {
  const first = t.c[0]!;
  const li = first.el;
  li.tl = cl;
  const diff = modsumcl - cl.mod - first.msel;
  li.mod += diff;
  li.prelim -= diff;
  first.el = t.c[i]!.el;
  first.msel = t.c[i]!.msel;
}

function setRightThread(t: T, i: number, sr: T, modsumsr: number): void {
  const ci = t.c[i]!;
  const ri = ci.er;
  ri.tr = sr;
  const diff = modsumsr - sr.mod - ci.mser;
  ri.mod += diff;
  ri.prelim -= diff;
  ci.er = t.c[i - 1]!.er;
  ci.mser = t.c[i - 1]!.mser;
}

function separate(t: T, i: number, start: IYL): void {
  let ih: IYL = start;
  let sr: T | null = t.c[i - 1]!;
  let mssr = sr.mod;
  let cl: T | null = t.c[i]!;
  let mscl = cl.mod;
  while (sr !== null && cl !== null) {
    if (bottom(sr) > ih.lowY && ih.nxt !== null) ih = ih.nxt;
    const dist = mssr + sr.prelim + sr.w - (mscl + cl.prelim);
    if (dist > 0) {
      mscl += dist;
      moveSubtree(t, i, ih.index, dist);
    }
    const sy = bottom(sr);
    const cy = bottom(cl);
    if (sy <= cy) {
      sr = sr.c.length === 0 ? sr.tr : sr.c[sr.c.length - 1]!;
      if (sr !== null) mssr += sr.mod;
    }
    if (sy >= cy) {
      cl = cl.c.length === 0 ? cl.tl : cl.c[0]!;
      if (cl !== null) mscl += cl.mod;
    }
  }
  if (sr === null && cl !== null) setLeftThread(t, i, cl, mscl);
  else if (sr !== null && cl === null) setRightThread(t, i, sr, mssr);
}

function positionRoot(t: T): void {
  const first = t.c[0]!;
  const last = t.c[t.c.length - 1]!;
  t.prelim = (first.prelim + first.mod + last.mod + last.prelim + last.w) / 2 - t.w / 2;
}

function firstWalk(t: T): void {
  if (t.c.length === 0) {
    setExtremes(t);
    return;
  }
  firstWalk(t.c[0]!);
  let ih = updateIYL(bottom(t.c[0]!.el), 0, null);
  for (let i = 1; i < t.c.length; i++) {
    firstWalk(t.c[i]!);
    const minY = bottom(t.c[i]!.er);
    separate(t, i, ih);
    ih = updateIYL(minY, i, ih);
  }
  positionRoot(t);
  setExtremes(t);
}

function addChildSpacing(t: T): void {
  let d = 0;
  let modsumdelta = 0;
  for (const c of t.c) {
    d += c.shift;
    modsumdelta += d + c.change;
    c.mod += modsumdelta;
  }
}

function secondWalk(t: T, modsum: number): void {
  const sum = modsum + t.mod;
  t.x = t.prelim + sum;
  addChildSpacing(t);
  for (const c of t.c) secondWalk(c, sum);
}

/** Lay out the tree; returns slot corners in pre-order (root first), shifted so the minimum x is 0. */
export function tidyLayout(root: TidyNode): TidyPoint[] {
  const order: T[] = [];
  const build = (n: TidyNode, y: number): T => {
    const t = new T(n.w, n.h);
    t.y = y;
    order.push(t);
    for (const c of n.children) t.c.push(build(c, y + n.h));
    return t;
  };
  const r = build(root, 0);
  firstWalk(r);
  secondWalk(r, 0);
  let minX = Number.POSITIVE_INFINITY;
  for (const t of order) minX = Math.min(minX, t.x);
  return order.map((t) => ({ x: t.x - minX, y: t.y }));
}
