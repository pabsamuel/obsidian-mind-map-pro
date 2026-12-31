// Tree + collapse state + options → everything the renderer and the exporters need (pure).
import { parseInline } from "./inline";
import { type LabelLayout, type LabelMetrics, layoutLabel, type Measure, nodeSize } from "./label";
import { type LayoutInput, layoutMap, type MapLayout } from "./layout";
import { spacingGaps } from "./options";
import type { Direction, MindNode, MindTree, Spacing } from "./types";
import { isCollapsed, visibleChildren } from "./visible";

export interface MapModel {
  tree: MindTree;
  visible: MindNode[];
  byId: Map<string, MindNode>;
  labels: Map<string, LabelLayout>;
  layout: MapLayout;
  direction: Direction;
}

/** Wrapped labels by text, so typing in one node does not re-measure the others. */
export class LabelCache {
  private map = new Map<string, LabelLayout>();
  constructor(private readonly limit = 20000) {}

  get(text: string, measure: Measure, m: LabelMetrics): LabelLayout {
    const key = `${m.maxWidth}\u0001${text}`;
    let v = this.map.get(key);
    if (!v) {
      if (this.map.size >= this.limit) this.map.clear();
      v = layoutLabel(parseInline(text || " "), measure, m);
      this.map.set(key, v);
    }
    return v;
  }

  clear(): void {
    this.map.clear();
  }
}

export function buildModel(
  tree: MindTree,
  collapsed: ReadonlySet<string>,
  direction: Direction,
  spacing: Spacing,
  measure: Measure,
  metrics: LabelMetrics,
  cache: LabelCache = new LabelCache(),
): MapModel {
  const labels = new Map<string, LabelLayout>();
  const visible: MindNode[] = [];
  const byId = new Map<string, MindNode>();
  const toInput = (n: MindNode): LayoutInput => {
    visible.push(n);
    byId.set(n.id, n);
    const label = cache.get(displayText(n), measure, metrics);
    labels.set(n.id, label);
    return { id: n.id, size: nodeSize(label, metrics), children: visibleChildren(n, collapsed).map(toInput) };
  };
  const input = toInput(tree.root);
  const layout = layoutMap(input, direction, spacingGaps(spacing));
  return { tree, visible, byId, labels, layout, direction };
}

/** Label text: tasks get a checkbox glyph in front. */
export function displayText(n: MindNode): string {
  if (n.task === "open") return `\u2610 ${n.text}`;
  if (n.task === "done") return `\u2611 ${n.text}`;
  return n.text;
}

export const hasHiddenChildren = (n: MindNode, collapsed: ReadonlySet<string>): boolean => isCollapsed(n, collapsed);
