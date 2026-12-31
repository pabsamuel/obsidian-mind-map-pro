// Pointer gesture recogniser (mouse, pen and touch), free of DOM: the view feeds pointer events and a
// long-press timer, and acts on the returned intents.
//   mouse/pen: press-move on a draggable node → drag; on the background → pan; click → tap / double tap
//   touch: one finger → pan; long press on a draggable node → drag (lift without moving → long press menu);
//          two fingers → pinch zoom + pan; tap / double tap as above.

export type PointerKind = "mouse" | "touch" | "pen";

export interface PointerInput {
  id: number;
  x: number;
  y: number;
  t: number;
  kind: PointerKind;
  /** Node under the pointer at press time (null = background). */
  node: string | null;
  /** The node can be dragged (Pro, not the root). */
  draggable?: boolean;
}

export type Intent =
  | { type: "tap" | "doubletap" | "longpress"; node: string | null; x: number; y: number }
  | { type: "pan"; dx: number; dy: number }
  | { type: "pinch"; factor: number; cx: number; cy: number; dx: number; dy: number }
  | { type: "dragstart"; node: string; x: number; y: number }
  | { type: "dragmove" | "drop"; x: number; y: number }
  | { type: "dragcancel" };

export interface GestureConfig {
  slop: number;
  touchSlop: number;
  longPressMs: number;
  doubleTapMs: number;
}

export const DEFAULT_GESTURES: GestureConfig = { slop: 5, touchSlop: 10, longPressMs: 500, doubleTapMs: 350 };

interface Pt {
  x: number;
  y: number;
  sx: number;
  sy: number;
  t0: number;
  kind: PointerKind;
  node: string | null;
  draggable: boolean;
}

type Mode = "idle" | "press" | "pan" | "drag" | "pinch";

export class Gestures {
  private pts = new Map<number, Pt>();
  private mode: Mode = "idle";
  private primary = -1;
  private longFired = false;
  private lastTap: { t: number; node: string | null; x: number; y: number } | null = null;
  private pinchDist = 0;
  private pinchCx = 0;
  private pinchCy = 0;

  constructor(private readonly cfg: GestureConfig = DEFAULT_GESTURES) {}

  get dragging(): boolean {
    return this.mode === "drag";
  }

  private center(): { cx: number; cy: number; d: number } {
    const [a, b] = [...this.pts.values()];
    if (!a || !b) return { cx: a?.x ?? 0, cy: a?.y ?? 0, d: 0 };
    return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  down(p: PointerInput): Intent[] {
    const out: Intent[] = [];
    this.pts.set(p.id, {
      x: p.x,
      y: p.y,
      sx: p.x,
      sy: p.y,
      t0: p.t,
      kind: p.kind,
      node: p.node,
      draggable: Boolean(p.draggable),
    });
    if (this.pts.size === 1) {
      this.mode = "press";
      this.primary = p.id;
      this.longFired = false;
    } else if (this.pts.size === 2) {
      if (this.mode === "drag") out.push({ type: "dragcancel" });
      this.mode = "pinch";
      const c = this.center();
      this.pinchDist = c.d;
      this.pinchCx = c.cx;
      this.pinchCy = c.cy;
    }
    return out;
  }

  move(p: PointerInput): Intent[] {
    const pt = this.pts.get(p.id);
    if (!pt) return [];
    const px = pt.x;
    const py = pt.y;
    pt.x = p.x;
    pt.y = p.y;
    if (this.mode === "pinch") {
      const c = this.center();
      if (c.d <= 0 || this.pinchDist <= 0) return [];
      const intent: Intent = {
        type: "pinch",
        factor: c.d / this.pinchDist,
        cx: c.cx,
        cy: c.cy,
        dx: c.cx - this.pinchCx,
        dy: c.cy - this.pinchCy,
      };
      this.pinchDist = c.d;
      this.pinchCx = c.cx;
      this.pinchCy = c.cy;
      return [intent];
    }
    if (p.id !== this.primary) return [];
    if (this.mode === "drag") return [{ type: "dragmove", x: p.x, y: p.y }];
    if (this.mode === "pan") return [{ type: "pan", dx: p.x - px, dy: p.y - py }];
    if (this.mode !== "press") return [];
    const slop = pt.kind === "touch" ? this.cfg.touchSlop : this.cfg.slop;
    if (Math.hypot(p.x - pt.sx, p.y - pt.sy) <= slop) return [];
    if (pt.kind !== "touch" && pt.node && pt.draggable) {
      this.mode = "drag";
      return [
        { type: "dragstart", node: pt.node, x: pt.sx, y: pt.sy },
        { type: "dragmove", x: p.x, y: p.y },
      ];
    }
    this.mode = "pan";
    return [{ type: "pan", dx: p.x - pt.sx, dy: p.y - pt.sy }];
  }

  up(p: PointerInput): Intent[] {
    const pt = this.pts.get(p.id);
    if (!pt) return [];
    this.pts.delete(p.id);
    if (this.mode === "pinch") {
      if (this.pts.size === 1) {
        this.mode = "pan";
        this.primary = [...this.pts.keys()][0]!;
      } else if (this.pts.size === 0) this.mode = "idle";
      return [];
    }
    if (p.id !== this.primary) return [];
    const mode = this.mode;
    this.mode = this.pts.size ? this.mode : "idle";
    if (mode === "drag") {
      if (this.longFired && Math.hypot(p.x - pt.sx, p.y - pt.sy) <= this.cfg.touchSlop)
        return [{ type: "dragcancel" }, { type: "longpress", node: pt.node, x: pt.sx, y: pt.sy }];
      return [{ type: "drop", x: p.x, y: p.y }];
    }
    if (mode !== "press" || this.longFired) return [];
    const last = this.lastTap;
    const isDouble =
      last !== null &&
      p.t - last.t <= this.cfg.doubleTapMs &&
      last.node === pt.node &&
      Math.hypot(last.x - p.x, last.y - p.y) <= this.cfg.touchSlop * 2;
    this.lastTap = isDouble ? null : { t: p.t, node: pt.node, x: p.x, y: p.y };
    return [{ type: isDouble ? "doubletap" : "tap", node: pt.node, x: p.x, y: p.y }];
  }

  cancel(p: PointerInput): Intent[] {
    const wasDrag = this.mode === "drag";
    this.pts.delete(p.id);
    if (this.pts.size === 0) this.mode = "idle";
    return wasDrag ? [{ type: "dragcancel" }] : [];
  }

  /** Call `longPressMs` after a touch press: starts a drag on a draggable node, else fires a long press. */
  timer(t: number): Intent[] {
    const pt = this.pts.get(this.primary);
    if (this.mode !== "press" || !pt || pt.kind !== "touch") return [];
    if (this.pts.size !== 1 || t - pt.t0 < this.cfg.longPressMs) return [];
    this.longFired = true;
    if (pt.node && pt.draggable) {
      this.mode = "drag";
      return [{ type: "dragstart", node: pt.node, x: pt.sx, y: pt.sy }];
    }
    return [{ type: "longpress", node: pt.node, x: pt.sx, y: pt.sy }];
  }

  reset(): void {
    this.pts.clear();
    this.mode = "idle";
    this.primary = -1;
    this.longFired = false;
  }
}
