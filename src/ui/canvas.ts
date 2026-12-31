// The interactive map: SVG rendering, pan/zoom, selection, collapse, keyboard and pointer gestures. Used by
// the side view (editable) and by ```mindmap``` code blocks (read-only). All listeners go through
// registerDomEvent, so they are removed when the component unloads.
import { Component } from "obsidian";
import { DEFAULT_METRICS, type LabelMetrics, type Measure } from "../core/label";
import { buildModel, LabelCache, type MapModel } from "../core/model";
import type { ColorMode, Direction, MindNode, MindTree, Spacing } from "../core/types";
import { ensureVisible, fitTransform, openingTransform, pan, type Transform, toMap, transformAttr, wheelFactor, zoomAt } from "../core/viewport";
import { collapseAll, initialCollapsed, isCollapsed, reveal, toggle } from "../core/visible";
import type { DropTarget } from "../core/writer";
import { asElement } from "./dom-util";
import { DragController } from "./drag";
import { handleMapKey } from "./keys";
import { canvasMeasure } from "./measure";
import { renderMap } from "./render";
import { PointerRouter } from "./pointer";

export interface CanvasCallbacks {
  /** Drag and drop / editing allowed right now (Pro and an editable map). */
  canEdit(): boolean;
  onActivate?(node: MindNode, how: "click" | "enter"): void;
  onEdit?(node: MindNode): void;
  onInsert?(node: MindNode, as: "child" | "sibling"): void;
  /** `tree` is the map shown when the drag started (mover and target should both belong to it). */
  onDrop?(mover: MindNode, target: DropTarget, tree: MindTree): void;
  canDrop?(mover: MindNode, target: DropTarget, tree: MindTree): boolean;
  onLink?(target: string, internal: boolean, newLeaf: boolean): void;
  onMenu?(node: MindNode | null, at: { x: number; y: number }): void;
  /** A mouse drag started on a node while editing is not available (explain Pro once). */
  onDragHint?(): void;
}

export interface MapView {
  direction: Direction;
  spacing: Spacing;
  colorMode: ColorMode;
  expandLevel: number;
}

export class MapCanvas extends Component {
  readonly el: HTMLDivElement;
  readonly svg: SVGSVGElement;
  readonly viewport: SVGGElement;
  private links: SVGGElement;
  private nodes: SVGGElement;
  model: MapModel | null = null;
  view: MapView = { direction: "lr", spacing: "normal", colorMode: "branch", expandLevel: 0 };
  t: Transform = { x: 0, y: 0, k: 1 };
  collapsed = new Set<string>();
  private selectedKey: string | null = null;
  private cursorKey: string | null = null;
  private nodeEls = new Map<string, SVGGElement>();
  private cache = new LabelCache();
  private pendingFit: "full" | "opening" | null = null;
  /** What the DOM currently shows; an identical map (typing in a paragraph) is not rebuilt. */
  private drawn = "";
  /** In a note (code block): the wheel scrolls the page unless the map has focus or Ctrl/Cmd is held. */
  private readonly passive: boolean;
  readonly metrics: LabelMetrics;
  readonly fontSize: number;
  readonly drag: DragController;

  constructor(
    parent: HTMLElement,
    readonly cb: CanvasCallbacks,
    opts: { maxNodeWidth?: number; fontSize?: number; cls?: string; passive?: boolean } = {},
  ) {
    super();
    this.passive = opts.passive ?? false;
    this.fontSize = opts.fontSize ?? 14;
    this.metrics = { ...DEFAULT_METRICS, maxWidth: opts.maxNodeWidth ?? DEFAULT_METRICS.maxWidth };
    this.el = parent.createDiv({ cls: ["mmp-map", opts.cls ?? ""].filter(Boolean), attr: { tabindex: "0" } });
    this.svg = this.el.createSvg("svg", { cls: "mmp-svg" });
    this.viewport = this.svg.createSvg("g", { cls: "mmp-viewport" });
    this.links = this.viewport.createSvg("g", { cls: "mmp-links" });
    this.nodes = this.viewport.createSvg("g", { cls: "mmp-nodes" });
    this.drag = new DragController(this);
  }

  override onload(): void {
    const router = new PointerRouter(this);
    this.registerDomEvent(this.el, "pointerdown", (e) => router.down(e));
    this.registerDomEvent(this.el, "pointermove", (e) => router.move(e));
    this.registerDomEvent(this.el, "pointerup", (e) => router.up(e));
    this.registerDomEvent(this.el, "pointercancel", (e) => router.cancel(e));
    this.registerDomEvent(this.el, "contextmenu", (e) => router.contextMenu(e));
    this.registerDomEvent(this.el, "wheel", (e) => this.onWheel(e), { passive: false });
    this.registerDomEvent(this.el, "keydown", (e) => this.onKey(e));
    this.register(() => router.dispose());
  }

  /** Show a (new) tree. Collapse state is kept by key; the first tree of a note uses the expand level. */
  setTree(tree: MindTree, view: MapView, opts: { fresh: boolean }): void {
    if (opts.fresh) this.collapsed = initialCollapsed(tree, view.expandLevel);
    this.view = view;
    this.el.removeClass("mmp-dir-lr", "mmp-dir-rl", "mmp-dir-tb", "mmp-dir-radial");
    this.el.addClass(`mmp-dir-${view.direction}`);
    this.model = buildModel(tree, this.collapsed, view.direction, view.spacing, this.measureFn(), this.metrics, this.cache);
    this.render();
    if (opts.fresh) this.open();
  }

  private measure: Measure | null = null;

  private measureFn(): Measure {
    this.measure ??= canvasMeasure(this.el, this.fontSize);
    return this.measure;
  }

  /** Fonts may have changed (theme / CSS snippet): measure labels again. */
  resetMeasure(): void {
    this.measure = null;
    this.cache.clear();
    this.drawn = "";
  }

  private relayout(): void {
    if (!this.model) return;
    this.setTree(this.model.tree, this.view, { fresh: false });
  }

  render(): void {
    if (!this.model) return;
    const sig = this.signature(this.model);
    if (sig !== this.drawn) {
      this.nodeEls = renderMap(this.links, this.nodes, this.model, this.collapsed, {
        colorMode: this.view.colorMode,
        metrics: this.metrics,
        fontSize: this.fontSize,
      });
      this.drawn = sig;
    }
    this.markClass(this.selectedKey, "is-selected");
    this.markClass(this.cursorKey, "is-cursor");
    this.applyTransform();
  }

  /** Everything the SVG depends on: ids, keys, texts, task state, collapse state and boxes of shown nodes. */
  private signature(m: MapModel): string {
    const out: string[] = [this.view.colorMode, m.direction];
    for (const n of m.visible) {
      const b = m.layout.boxes.get(n.id)!;
      const c = isCollapsed(n, this.collapsed) ? 1 : 0;
      out.push(`${n.id}|${n.key}|${n.text}|${n.task}|${n.children.length}|${c}|${b.x},${b.y},${b.w},${b.h}`);
    }
    return out.join("\n");
  }

  private markClass(key: string | null, cls: string): void {
    for (const el of this.nodes.findAll(`.${cls}`)) el.removeClass(cls);
    if (key) this.nodeEls.get(key)?.addClass(cls);
  }

  applyTransform(): void {
    this.viewport.setAttr("transform", transformAttr(this.t));
  }

  size(): { w: number; h: number } {
    return { w: this.el.clientWidth, h: this.el.clientHeight };
  }

  /** Show the whole map. */
  fit(): void {
    this.place("full");
  }

  /** First view of a note: like fit, but labels stay readable in a narrow panel. */
  open(): void {
    this.place("opening");
  }

  private place(mode: "full" | "opening"): void {
    const { w, h } = this.size();
    if (!this.model || w === 0 || h === 0) {
      this.pendingFit = mode;
      return;
    }
    this.pendingFit = null;
    const { bounds, boxes } = this.model.layout;
    this.t =
      mode === "full"
        ? fitTransform(bounds, w, h)
        : openingTransform(bounds, boxes.get(this.model.tree.root.id)!, w, h, this.fontSize);
    this.applyTransform();
  }

  /** Call when the container was resized (the view forwards workspace resizes). */
  onResize(): void {
    if (this.pendingFit) this.place(this.pendingFit);
  }

  zoomBy(factor: number): void {
    const { w, h } = this.size();
    this.t = zoomAt(this.t, factor, w / 2, h / 2);
    this.applyTransform();
  }

  panBy(dx: number, dy: number): void {
    this.t = pan(this.t, dx, dy);
    this.applyTransform();
  }

  zoomAround(factor: number, x: number, y: number): void {
    this.t = zoomAt(this.t, factor, x, y);
    this.applyTransform();
  }

  local(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = this.svg.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  mapPoint(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const p = this.local(e);
    return toMap(this.t, p.x, p.y);
  }

  nodeAt(target: EventTarget | null): MindNode | null {
    const el = asElement(target);
    if (!this.model || !el) return null;
    const g = el.closest(".mmp-node");
    const id = g?.getAttribute("data-id");
    return id ? (this.model.byId.get(id) ?? null) : null;
  }

  selected(): MindNode | null {
    if (!this.model || !this.selectedKey) return null;
    return this.model.visible.find((n) => n.key === this.selectedKey) ?? null;
  }

  select(node: MindNode | null, scroll = false): void {
    this.selectedKey = node?.key ?? null;
    this.markClass(this.selectedKey, "is-selected");
    if (node && scroll && this.model) {
      const box = this.model.layout.boxes.get(node.id);
      const { w, h } = this.size();
      if (box && w && h) {
        this.t = ensureVisible(this.t, box, w, h);
        this.applyTransform();
      }
    }
  }

  /** Highlight the node under the editor cursor (expanding its ancestors when asked). */
  showCursor(node: MindNode | null, expand: boolean): void {
    if (node && expand && node.parent && this.collapsed.size) {
      const next = reveal(this.collapsed, node);
      if (next.size !== this.collapsed.size) {
        this.collapsed = next;
        this.relayout();
      }
    }
    this.cursorKey = node?.key ?? null;
    this.markClass(this.cursorKey, "is-cursor");
  }

  toggleNode(node: MindNode): void {
    this.collapsed = toggle(this.collapsed, node);
    this.relayout();
  }

  expandAll(): void {
    this.collapsed = new Set();
    this.relayout();
  }

  collapseAll(): void {
    if (!this.model) return;
    this.collapsed = collapseAll(this.model.tree);
    this.relayout();
    this.fit();
  }

  elementFor(node: MindNode): SVGGElement | null {
    return this.nodeEls.get(node.key) ?? null;
  }

  boxOf(node: MindNode) {
    return this.model?.layout.boxes.get(node.id) ?? null;
  }

  private onWheel(e: WheelEvent): void {
    const zoom = e.ctrlKey || e.metaKey;
    if (this.passive && !zoom && !this.el.contains(this.el.ownerDocument.activeElement)) return;
    e.preventDefault();
    const p = this.local(e);
    if (zoom) this.zoomAround(wheelFactor(e.deltaY, e.deltaMode), p.x, p.y);
    else if (e.shiftKey && !e.deltaX) this.panBy(-e.deltaY, 0);
    else this.panBy(-e.deltaX, -e.deltaY);
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.model || e.isComposing) return;
    if (handleMapKey(this, e, this.selected() ?? this.model.tree.root)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
}
