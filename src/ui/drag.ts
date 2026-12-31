// Drag and drop of nodes (Pro): a ghost follows the pointer, the node under it shows where the dragged node
// would land (before / inside / after), and invalid targets are marked. The tree shown when the drag started
// is kept: the drop is computed on it and only written if the note is unchanged (targets from a newer map,
// or a mover from an older one, are refused). The map re-renders from the note afterwards.
import { dropAt } from "../core/drop";
import { subtree } from "../core/parse";
import type { MindNode, MindTree } from "../core/types";
import { toMap } from "../core/viewport";
import type { DropTarget } from "../core/writer";
import type { MapCanvas } from "./canvas";

const DROP_CLASSES = ["is-drop-before", "is-drop-inside", "is-drop-after", "is-drop-invalid"];

export class DragController {
  active = false;
  private mover: MindNode | null = null;
  private tree: MindTree | null = null;
  private ghost: SVGGElement | null = null;
  private start0 = { x: 0, y: 0 };
  private excluded = new Set<string>();
  private target: DropTarget | null = null;
  private valid = false;
  private hitEl: SVGGElement | null = null;

  constructor(private readonly c: MapCanvas) {}

  start(node: MindNode, x: number, y: number): void {
    if (!this.c.model || !node.parent || !this.c.cb.canEdit()) return;
    const el = this.c.elementFor(node);
    if (!el) return;
    this.active = true;
    this.mover = node;
    this.tree = this.c.model.tree;
    this.start0 = toMap(this.c.t, x, y);
    this.excluded = new Set(subtree(node).map((n) => n.id));
    this.ghost = el.cloneNode(true) as SVGGElement;
    this.ghost.addClass("mmp-ghost");
    this.ghost.removeClass("is-selected", "is-cursor");
    this.c.viewport.appendChild(this.ghost);
    el.addClass("is-dragging");
  }

  move(x: number, y: number): void {
    const model = this.c.model;
    const tree = this.tree;
    if (!this.active || !model || !tree || !this.mover || !this.ghost) return;
    const p = toMap(this.c.t, x, y);
    this.ghost.setAttr("transform", `translate(${p.x - this.start0.x},${p.y - this.start0.y})`);
    this.clearHit();
    const hit = dropAt(model.layout.boxes, p.x, p.y, model.direction, this.excluded, model.tree.root.id);
    const ref = hit ? model.byId.get(hit.id) : undefined;
    this.target = hit && ref ? { mode: hit.mode, ref } : null;
    if (!this.target || !ref) return;
    this.valid = this.c.cb.canDrop ? this.c.cb.canDrop(this.mover, this.target, tree) : true;
    this.hitEl = this.c.elementFor(ref);
    this.hitEl?.addClass(this.valid ? `is-drop-${this.target.mode}` : "is-drop-invalid");
  }

  drop(): void {
    const mover = this.mover;
    const target = this.target;
    const tree = this.tree;
    // A mover or target from another parse than the drag's map is still handed over: the writer refuses it
    // with a notice instead of the drop silently doing nothing.
    const mixed = tree !== null && mover !== null && (tree !== this.c.model?.tree || tree.nodes[Number(mover.id)] !== mover);
    const ok = this.valid || mixed;
    this.cleanup();
    if (mover && target && tree && ok) this.c.cb.onDrop?.(mover, target, tree);
  }

  cancel(): void {
    this.cleanup();
  }

  private clearHit(): void {
    this.hitEl?.removeClass(...DROP_CLASSES);
    this.hitEl = null;
  }

  private cleanup(): void {
    this.clearHit();
    this.ghost?.detach();
    this.ghost = null;
    if (this.mover) this.c.elementFor(this.mover)?.removeClass("is-dragging");
    this.mover = null;
    this.tree = null;
    this.target = null;
    this.valid = false;
    this.active = false;
  }
}
