// SVG DOM for a laid-out map. Built only with createSvg/setAttr/text nodes — note text never becomes markup.
import { colorIndex } from "../core/colors";
import { baseline } from "../core/export-svg";
import type { Segment } from "../core/inline";
import type { LabelMetrics } from "../core/label";
import { linkPath } from "../core/layout";
import type { MapModel } from "../core/model";
import type { Box, ColorMode, Direction, MindNode } from "../core/types";
import { isCollapsed } from "../core/visible";

export interface RenderStyle {
  colorMode: ColorMode;
  metrics: LabelMetrics;
  fontSize: number;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

export function colorClass(n: MindNode, mode: ColorMode): string {
  if (n.depth === 0) return "mmp-root";
  const i = colorIndex(n, mode);
  return i < 0 ? "mmp-mono" : `mmp-c${i}`;
}

function spanClasses(s: Segment): string[] {
  const cls: string[] = [];
  if (s.bold) cls.push("mmp-b");
  if (s.italic) cls.push("mmp-i");
  if (s.strike) cls.push("mmp-s");
  if (s.mark) cls.push("mmp-m");
  if (s.code) cls.push("mmp-code");
  if (s.tag) cls.push("mmp-tag");
  if (s.link) cls.push("mmp-link");
  return cls;
}

/** Where the expand/collapse dot sits: on the side the children grow from. */
export function togglePoint(direction: Direction, b: Box): { x: number; y: number } {
  if (direction === "tb") return { x: b.x + b.w / 2, y: b.y + b.h };
  if (direction === "rl") return { x: b.x, y: b.y + b.h / 2 };
  return { x: b.x + b.w, y: b.y + b.h / 2 };
}

function renderNode(parent: SVGGElement, n: MindNode, model: MapModel, collapsed: ReadonlySet<string>, st: RenderStyle): SVGGElement {
  const box = model.layout.boxes.get(n.id)!;
  const label = model.labels.get(n.id)!;
  const g = parent.createSvg("g", { cls: ["mmp-node", colorClass(n, st.colorMode)], attr: { "data-id": n.id } });
  if (n.task === "done") g.addClass("is-done");
  g.createSvg("rect", {
    cls: "mmp-box",
    attr: { x: r1(box.x), y: r1(box.y), width: r1(box.w), height: r1(box.h), rx: 6 },
  });
  label.lines.forEach((line, i) => {
    const text = g.createSvg("text", {
      cls: "mmp-label",
      attr: { x: r1(box.x + st.metrics.padX), y: r1(baseline(box, i, { ...st.metrics, fontSize: st.fontSize })) },
    });
    for (const seg of line) {
      const span = text.createSvg("tspan", { cls: spanClasses(seg) });
      if (seg.link) span.setAttrs({ "data-link": seg.link.target, "data-internal": seg.link.internal ? "1" : "0" });
      span.appendText(seg.text);
    }
  });
  if (n.children.length) {
    const p = togglePoint(model.direction, box);
    g.addClass("has-children");
    g.toggleClass("is-collapsed", isCollapsed(n, collapsed));
    g.createSvg("circle", { cls: "mmp-toggle", attr: { cx: r1(p.x), cy: r1(p.y), r: 5 } });
  }
  return g;
}

/** Rebuild links and nodes; returns the node elements by key. */
export function renderMap(
  links: SVGGElement,
  nodes: SVGGElement,
  model: MapModel,
  collapsed: ReadonlySet<string>,
  st: RenderStyle,
): Map<string, SVGGElement> {
  links.empty();
  nodes.empty();
  for (const [from, to] of model.layout.edges) {
    const child = model.byId.get(to)!;
    const p = model.layout.boxes.get(from)!;
    const c = model.layout.boxes.get(to)!;
    links.createSvg("path", {
      cls: ["mmp-edge", colorClass(child, st.colorMode)],
      attr: { d: linkPath(model.direction, p, c) },
    });
  }
  const byKey = new Map<string, SVGGElement>();
  for (const n of model.visible) byKey.set(n.key, renderNode(nodes, n, model, collapsed, st));
  return byKey;
}
