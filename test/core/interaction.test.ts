import { describe, expect, it } from "vitest";
import { dropAt } from "../../src/core/drop";
import { DEFAULT_GESTURES, Gestures, type PointerInput } from "../../src/core/gestures";
import { navigate } from "../../src/core/navigate";
import {
  clampZoom,
  ensureVisible,
  fitTransform,
  openingTransform,
  pan,
  toMap,
  transformAttr,
  wheelFactor,
  zoomAt,
} from "../../src/core/viewport";
import {
  collapseAll,
  expandAll,
  initialCollapsed,
  isCollapsed,
  nodeAtLine,
  reveal,
  toggle,
  visibleNodes,
} from "../../src/core/visible";
import { find, parse } from "../helpers/tree";

const doc = "# R\n## A\n- a1\n\t- a1x\n- a2\n## B\n- b1\n";

describe("visible / collapse", () => {
  it("expand level, toggle, collapse all, reveal", () => {
    const tree = parse(doc);
    const c1 = initialCollapsed(tree, 1);
    expect(visibleNodes(tree.root, c1).map((n) => n.text)).toEqual(["R", "A", "B"]);
    expect(initialCollapsed(tree, 0).size).toBe(0);
    const c2 = initialCollapsed(tree, 2);
    expect(visibleNodes(tree.root, c2).map((n) => n.text)).toEqual(["R", "A", "a1", "a2", "B", "b1"]);
    const a = find(tree, "A");
    const t = toggle(new Set(), a);
    expect(isCollapsed(a, t)).toBe(true);
    expect(toggle(t, a).has(a.key)).toBe(false);
    expect(toggle(new Set(), find(tree, "a2")).size).toBe(0);
    expect(collapseAll(tree)).toEqual(c1);
    expect(expandAll().size).toBe(0);
    const revealed = reveal(c1, find(tree, "a1x"));
    expect(visibleNodes(tree.root, revealed).map((n) => n.text)).toContain("a1x");
  });

  it("nodeAtLine finds the deepest node containing a line", () => {
    const tree = parse(doc);
    expect(nodeAtLine(tree, 3).text).toBe("a1x");
    expect(nodeAtLine(tree, 4).text).toBe("a2");
    expect(nodeAtLine(tree, 0).text).toBe("R");
    expect(nodeAtLine(parse("text\n- x\n", "T"), 0).text).toBe("T");
  });
});

describe("viewport", () => {
  it("fit centres the bounds and caps the zoom", () => {
    const t = fitTransform({ minX: 0, minY: 0, maxX: 200, maxY: 100 }, 448, 248, 24);
    expect(t.k).toBe(1.5);
    const big = fitTransform({ minX: -100, minY: 0, maxX: 900, maxY: 200 }, 548, 300, 24);
    expect(big.k).toBeCloseTo(0.5, 6);
    expect(big.x + -100 * big.k).toBeCloseTo(24, 6);
    expect(fitTransform({ minX: 0, minY: 0, maxX: 0, maxY: 0 }, 0, 0).k).toBe(1);
  });

  it("opening view: narrow panels keep labels readable and the root in view; wide panels fit all", () => {
    const b = { minX: 0, minY: -400, maxX: 900, maxY: 400 };
    const root = { x: 0, y: -15, w: 100, h: 30 };
    const t = openingTransform(b, root, 320, 700, 14);
    expect(t.k * 14).toBeCloseTo(11.5, 6);
    expect(t.x).toBeCloseTo(24, 6);
    expect(t.y + 0 * t.k).toBeCloseTo(350, 6);
    expect(openingTransform(b, root, 1200, 700, 14)).toEqual(fitTransform(b, 1200, 700));
    const small = { minX: 0, minY: 0, maxX: 200, maxY: 100 };
    expect(openingTransform(small, root, 320, 700, 14)).toEqual(fitTransform(small, 320, 700));
  });

  it("zoomAt keeps the anchor point, clamps zoom; pan, toMap, wheel", () => {
    const t = { x: 10, y: 20, k: 1 };
    const z = zoomAt(t, 2, 110, 120);
    expect(toMap(z, 110, 120)).toEqual(toMap(t, 110, 120));
    expect(zoomAt(t, 100, 0, 0).k).toBe(4);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(pan(t, 5, -5)).toEqual({ x: 15, y: 15, k: 1 });
    expect(wheelFactor(100, 0)).toBeLessThan(1);
    expect(wheelFactor(-3, 1)).toBeGreaterThan(1);
    expect(wheelFactor(1, 2)).toBeCloseTo(Math.exp(-0.6), 6);
    expect(transformAttr({ x: 1.23456, y: 2, k: 0.5 })).toBe("translate(1.235,2) scale(0.5)");
  });

  it("ensureVisible pans the minimum amount", () => {
    const t = { x: 0, y: 0, k: 1 };
    expect(ensureVisible(t, { x: 10, y: 10, w: 50, h: 20 }, 300, 200, 0)).toBe(t);
    expect(ensureVisible(t, { x: 400, y: 10, w: 50, h: 20 }, 300, 200, 10)).toEqual({ x: -160, y: 0, k: 1 });
    expect(ensureVisible(t, { x: -50, y: -40, w: 20, h: 20 }, 300, 200, 10)).toEqual({ x: 60, y: 50, k: 1 });
    expect(ensureVisible(t, { x: 0, y: 300, w: 20, h: 20 }, 300, 200, 10).y).toBe(-130);
    expect(ensureVisible(t, { x: 0, y: 0, w: 1000, h: 1000 }, 300, 200, 10)).toEqual({ x: -350, y: -400, k: 1 });
  });
});

describe("keyboard navigation", () => {
  const tree = parse(doc);
  const all = visibleNodes(tree.root, new Set());
  it("follows the layout direction", () => {
    const a1 = find(tree, "a1");
    expect(navigate(a1, "ArrowLeft", "lr", all, new Set())).toEqual({ kind: "select", node: find(tree, "A") });
    expect(navigate(a1, "ArrowRight", "lr", all, new Set())).toEqual({ kind: "select", node: find(tree, "a1x") });
    expect(navigate(a1, "ArrowDown", "lr", all, new Set())).toEqual({ kind: "select", node: find(tree, "a2") });
    expect(navigate(find(tree, "a2"), "ArrowDown", "lr", all, new Set())).toEqual({ kind: "select", node: find(tree, "b1") });
    expect(navigate(a1, "ArrowRight", "rl", all, new Set())?.node.text).toBe("A");
    expect(navigate(a1, "ArrowUp", "tb", all, new Set())?.node.text).toBe("A");
    expect(navigate(a1, "ArrowRight", "tb", all, new Set())?.node.text).toBe("a2");
    expect(navigate(a1, "Home", "lr", all, new Set())?.node.text).toBe("R");
    expect(navigate(a1, "End", "lr", all, new Set())?.node.text).toBe("b1");
    expect(navigate(tree.root, "ArrowLeft", "lr", all, new Set())).toBeNull();
    expect(navigate(find(tree, "a2"), "ArrowRight", "lr", all, new Set())).toBeNull();
    expect(navigate(find(tree, "A"), "ArrowUp", "lr", all, new Set())).toBeNull();
    expect(navigate(a1, "x", "lr", all, new Set())).toBeNull();
  });
  it("asks to expand a collapsed node instead of entering it", () => {
    const a = find(tree, "A");
    expect(navigate(a, "ArrowRight", "radial", all, new Set([a.key]))).toEqual({ kind: "expand", node: a });
  });
});

describe("gestures", () => {
  const p = (o: Partial<PointerInput>): PointerInput => ({ id: 1, x: 0, y: 0, t: 0, kind: "mouse", node: null, ...o });

  it("mouse: click, double click, drag a node, pan the background", () => {
    const g = new Gestures();
    g.down(p({ node: "3", draggable: true }));
    expect(g.up(p({ node: "3", t: 50 }))).toEqual([{ type: "tap", node: "3", x: 0, y: 0 }]);
    g.down(p({ node: "3", t: 100 }));
    expect(g.up(p({ t: 150 }))[0]!.type).toBe("doubletap");
    g.down(p({ node: "3", draggable: true, t: 1000 }));
    expect(g.move(p({ x: 3, t: 1010 }))).toEqual([]);
    expect(g.move(p({ x: 10, t: 1020 }))).toEqual([
      { type: "dragstart", node: "3", x: 0, y: 0 },
      { type: "dragmove", x: 10, y: 0 },
    ]);
    expect(g.dragging).toBe(true);
    expect(g.move(p({ x: 20 }))).toEqual([{ type: "dragmove", x: 20, y: 0 }]);
    expect(g.up(p({ x: 20 }))).toEqual([{ type: "drop", x: 20, y: 0 }]);
    g.down(p({ t: 3000 }));
    expect(g.move(p({ x: 10, y: 10 }))).toEqual([{ type: "pan", dx: 10, dy: 10 }]);
    expect(g.move(p({ x: 15, y: 10 }))).toEqual([{ type: "pan", dx: 5, dy: 0 }]);
    expect(g.up(p({ x: 15, y: 10 }))).toEqual([]);
    expect(g.timer(9999)).toEqual([]);
  });

  it("a non-draggable node pans instead of dragging (Free plan, root)", () => {
    const g = new Gestures();
    g.down(p({ node: "0", draggable: false }));
    expect(g.move(p({ x: 20 }))[0]!.type).toBe("pan");
  });

  it("touch: long press drags a draggable node, or opens the menu when lifted in place", () => {
    const g = new Gestures();
    g.down(p({ kind: "touch", node: "5", draggable: true }));
    expect(g.timer(DEFAULT_GESTURES.longPressMs - 1)).toEqual([]);
    expect(g.timer(DEFAULT_GESTURES.longPressMs)).toEqual([{ type: "dragstart", node: "5", x: 0, y: 0 }]);
    expect(g.up(p({ kind: "touch", x: 2 }))).toEqual([
      { type: "dragcancel" },
      { type: "longpress", node: "5", x: 0, y: 0 },
    ]);
    g.down(p({ kind: "touch", node: "5", draggable: true, t: 2000 }));
    g.timer(2600);
    g.move(p({ kind: "touch", x: 50, t: 2700 }));
    expect(g.up(p({ kind: "touch", x: 50 }))).toEqual([{ type: "drop", x: 50, y: 0 }]);
    g.down(p({ kind: "touch", node: "5", draggable: false, t: 5000 }));
    expect(g.timer(5600)).toEqual([{ type: "longpress", node: "5", x: 0, y: 0 }]);
    expect(g.up(p({ kind: "touch" }))).toEqual([]);
  });

  it("touch: one finger pans (even on a node), two fingers pinch, lifting one continues panning", () => {
    const g = new Gestures();
    g.down(p({ kind: "touch", node: "2", draggable: true }));
    expect(g.move(p({ kind: "touch", x: 5 }))).toEqual([]);
    expect(g.move(p({ kind: "touch", x: 20 }))).toEqual([{ type: "pan", dx: 20, dy: 0 }]);
    g.down(p({ id: 2, kind: "touch", x: 120 }));
    expect(g.move(p({ id: 2, kind: "touch", x: 220 }))).toEqual([
      { type: "pinch", factor: 2, cx: 120, cy: 0, dx: 50, dy: 0 },
    ]);
    expect(g.up(p({ id: 2, kind: "touch", x: 220 }))).toEqual([]);
    expect(g.move(p({ kind: "touch", x: 30 }))).toEqual([{ type: "pan", dx: 10, dy: 0 }]);
    expect(g.up(p({ kind: "touch", x: 30 }))).toEqual([]);
  });

  it("a second finger cancels a drag; cancel and reset clear state", () => {
    const g = new Gestures();
    g.down(p({ kind: "touch", node: "5", draggable: true }));
    g.timer(600);
    expect(g.down(p({ id: 2, kind: "touch", x: 50 }))).toEqual([{ type: "dragcancel" }]);
    g.reset();
    g.down(p({ node: "1", draggable: true }));
    g.move(p({ x: 30 }));
    expect(g.cancel(p({}))).toEqual([{ type: "dragcancel" }]);
    expect(g.move(p({ x: 40 }))).toEqual([]);
    expect(g.up(p({ id: 9 }))).toEqual([]);
    expect(g.cancel(p({ id: 9 }))).toEqual([]);
  });
});

describe("dropAt", () => {
  const boxes = new Map([
    ["0", { x: 0, y: 0, w: 100, h: 40 }],
    ["1", { x: 150, y: 0, w: 100, h: 40 }],
    ["2", { x: 150, y: 60, w: 100, h: 40 }],
  ]);
  it("before / inside / after by position, root only inside, excluded subtree ignored", () => {
    expect(dropAt(boxes, 200, 5, "lr", new Set(), "0")).toEqual({ id: "1", mode: "before" });
    expect(dropAt(boxes, 200, 20, "lr", new Set(), "0")).toEqual({ id: "1", mode: "inside" });
    expect(dropAt(boxes, 200, 38, "lr", new Set(), "0")).toEqual({ id: "1", mode: "after" });
    expect(dropAt(boxes, 155, 20, "tb", new Set(), "0")).toEqual({ id: "1", mode: "before" });
    expect(dropAt(boxes, 5, 5, "lr", new Set(), "0")).toEqual({ id: "0", mode: "inside" });
    expect(dropAt(boxes, 200, 70, "lr", new Set(["2"]), "0")).toBeNull();
    expect(dropAt(boxes, 500, 500, "lr", new Set(), "0")).toBeNull();
  });
});
