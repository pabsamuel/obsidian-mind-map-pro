import { describe, expect, it } from "vitest";
import { boundsOf, type LayoutInput, layoutMap, linkPath } from "../../src/core/layout";
import { DEFAULT_METRICS, estimateMeasure } from "../../src/core/label";
import { buildModel, LabelCache } from "../../src/core/model";
import { type TidyNode, tidyLayout } from "../../src/core/tidy";
import type { Box } from "../../src/core/types";
import { parse } from "../helpers/tree";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function randomInput(r: () => number, n: number): LayoutInput {
  const nodes: LayoutInput[] = [{ id: "0", size: { w: 40 + r() * 160, h: 20 + r() * 40 }, children: [] }];
  for (let i = 1; i < n; i++) {
    const parent = nodes[Math.floor(r() ** 0.7 * nodes.length)]!;
    const node: LayoutInput = { id: String(i), size: { w: 30 + r() * 200, h: 20 + r() * 50 }, children: [] };
    parent.children.push(node);
    nodes.push(node);
  }
  return nodes[0]!;
}

const overlap = (a: Box, b: Box) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.01 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.01;

function assertNoOverlap(boxes: Map<string, Box>) {
  const list = [...boxes.entries()];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++)
      if (overlap(list[i]![1], list[j]![1])) throw new Error(`overlap ${list[i]![0]} / ${list[j]![0]}`);
}

describe("tidy tree", () => {
  it("never overlaps, centres parents over children and keeps sibling order (300 random trees)", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const r = rng(seed);
      const order: TidyNode[] = [];
      const make = (depth: number): TidyNode => {
        const n: TidyNode = { w: 10 + r() * 50, h: 10 + r() * 70, children: [] };
        order.push(n);
        const k = depth > 5 ? 0 : Math.floor(r() * (depth === 0 ? 6 : 4));
        for (let i = 0; i < k; i++) n.children.push(make(depth + 1));
        return n;
      };
      const root = make(0);
      const pts = tidyLayout(root);
      const pos = new Map(order.map((n, i) => [n, pts[i]!]));
      for (let i = 0; i < order.length; i++)
        for (let j = i + 1; j < order.length; j++) {
          const a = order[i]!;
          const b = order[j]!;
          const pa = pos.get(a)!;
          const pb = pos.get(b)!;
          expect(overlap({ x: pa.x, y: pa.y, w: a.w, h: a.h }, { x: pb.x, y: pb.y, w: b.w, h: b.h })).toBe(false);
        }
      for (const n of order) {
        if (!n.children.length) continue;
        const p = pos.get(n)!;
        const first = pos.get(n.children[0]!)!;
        const lastNode = n.children[n.children.length - 1]!;
        const last = pos.get(lastNode)!;
        expect(p.x + n.w / 2).toBeCloseTo((first.x + last.x + lastNode.w) / 2, 6);
        for (let i = 1; i < n.children.length; i++)
          expect(pos.get(n.children[i]!)!.x).toBeGreaterThan(pos.get(n.children[i - 1]!)!.x);
        for (const c of n.children) expect(pos.get(c)!.y).toBeCloseTo(p.y + n.h, 6);
      }
      expect(Math.min(...pts.map((p) => p.x))).toBe(0);
    }
  });

  it("a single node sits at the origin", () => {
    expect(tidyLayout({ w: 5, h: 5, children: [] })).toEqual([{ x: 0, y: 0 }]);
  });
});

describe("layoutMap", () => {
  const gaps = { sibling: 12, level: 48 };

  it("lr / rl / tb: no overlaps, children on the correct side of their parent", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const input = randomInput(rng(seed), 80);
      const lr = layoutMap(input, "lr", gaps);
      const rl = layoutMap(input, "rl", gaps);
      const tb = layoutMap(input, "tb", gaps);
      for (const l of [lr, rl, tb]) assertNoOverlap(l.boxes);
      for (const [p, c] of lr.edges) {
        expect(lr.boxes.get(c)!.x).toBeGreaterThanOrEqual(lr.boxes.get(p)!.x + lr.boxes.get(p)!.w + gaps.level - 0.01);
        expect(rl.boxes.get(c)!.x + rl.boxes.get(c)!.w).toBeLessThanOrEqual(rl.boxes.get(p)!.x - gaps.level + 0.01);
        expect(tb.boxes.get(c)!.y).toBeGreaterThanOrEqual(tb.boxes.get(p)!.y + tb.boxes.get(p)!.h + gaps.level - 0.01);
      }
      expect(lr.bounds).toEqual(boundsOf(lr.boxes.values()));
    }
  });

  it("radial: root at the centre, rings outward, no overlaps", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const input = randomInput(rng(seed), 60);
      const l = layoutMap(input, "radial", gaps);
      assertNoOverlap(l.boxes);
      const root = l.boxes.get("0")!;
      expect(root.x + root.w / 2).toBeCloseTo(0, 6);
      for (const [p, c] of l.edges) {
        const d = (b: Box) => Math.hypot(b.x + b.w / 2, b.y + b.h / 2);
        expect(d(l.boxes.get(c)!)).toBeGreaterThan(d(l.boxes.get(p)!));
      }
    }
  });

  it("is deterministic and lays out 2,000 nodes (parse + measure + layout) in under 200 ms", () => {
    const lines: string[] = ["# Big"];
    for (let h = 0; h < 41; h++) {
      lines.push(`## Section ${h}`);
      for (let i = 0; i < 12; i++) {
        lines.push(`- Item ${h}.${i} with some **bold** words and [[a link]]`);
        for (let j = 0; j < 3; j++) lines.push(`\t- Sub ${h}.${i}.${j}`);
      }
    }
    const text = lines.join("\n");
    const measure = estimateMeasure(14);
    const run = () => buildModel(parse(text), new Set(), "lr", "normal", measure, DEFAULT_METRICS, new LabelCache());
    run();
    const t0 = performance.now();
    const model = run();
    const ms = performance.now() - t0;
    expect(model.visible.length).toBe(2010);
    expect(ms).toBeLessThan(200);
    const again = run();
    expect([...again.layout.boxes.entries()]).toEqual([...model.layout.boxes.entries()]);
    for (const d of ["rl", "tb", "radial"] as const) {
      const t1 = performance.now();
      buildModel(parse(text), new Set(), d, "compact", measure, DEFAULT_METRICS);
      expect(performance.now() - t1).toBeLessThan(200);
    }
  });

  it("collapsed nodes hide their subtree from the layout", () => {
    const tree = parse("# R\n## A\n- a1\n- a2\n## B\n");
    const a = tree.nodes.find((n) => n.text === "A")!;
    const m = buildModel(tree, new Set([a.key]), "lr", "wide", estimateMeasure(14), DEFAULT_METRICS);
    expect(m.visible.map((n) => n.text)).toEqual(["R", "A", "B"]);
    expect(m.layout.edges).toHaveLength(2);
  });

  it("link paths connect the facing sides", () => {
    const p = { x: 0, y: 0, w: 100, h: 20 };
    const c = { x: 150, y: 50, w: 80, h: 20 };
    expect(linkPath("lr", p, c)).toBe("M100,10 C125,10 125,60 150,60");
    expect(linkPath("rl", { ...p, x: 200 }, { ...c, x: 0 })).toBe("M200,10 C140,10 140,60 80,60");
    expect(linkPath("tb", p, c)).toBe("M50,20 C50,35 190,35 190,50");
    expect(linkPath("radial", p, c)).toBe("M50,10 L190,60");
  });

  it("bounds of nothing is an empty box", () => {
    expect(boundsOf([])).toEqual({ minX: 0, minY: 0, maxX: 0, maxY: 0 });
  });
});
