// Pointer events → gesture intents → canvas actions (pan, pinch, select, toggle, edit, menu, drag).
import { DEFAULT_GESTURES, Gestures, type Intent, type PointerInput } from "../core/gestures";
import type { MindNode } from "../core/types";
import type { MapCanvas } from "./canvas";
import { asElement } from "./dom-util";

interface Press {
  node: MindNode | null;
  toggle: boolean;
  link: { target: string; internal: boolean } | null;
  modifier: boolean;
  kind: string;
  clientX: number;
  clientY: number;
}

export class PointerRouter {
  private gestures = new Gestures();
  private press: Press | null = null;
  private timer = 0;
  private lastTouch = 0;
  private panning = false;

  constructor(private readonly c: MapCanvas) {}

  private input(e: PointerEvent): PointerInput {
    const p = this.c.local(e);
    const kind = e.pointerType === "touch" ? "touch" : e.pointerType === "pen" ? "pen" : "mouse";
    const node = this.press?.node ?? null;
    return {
      id: e.pointerId,
      x: p.x,
      y: p.y,
      t: e.timeStamp,
      kind,
      node: node?.id ?? null,
      draggable: Boolean(node?.parent) && this.c.cb.canEdit(),
    };
  }

  down(e: PointerEvent): void {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.pointerType === "touch") this.lastTouch = e.timeStamp;
    const target = asElement(e.target);
    if (this.gestures.dragging === false && !this.press) {
      const linkEl = target?.closest("[data-link]");
      this.press = {
        node: this.c.nodeAt(e.target),
        toggle: Boolean(target?.closest(".mmp-toggle")),
        link: linkEl
          ? { target: linkEl.getAttribute("data-link") ?? "", internal: linkEl.getAttribute("data-internal") === "1" }
          : null,
        modifier: e.ctrlKey || e.metaKey,
        kind: e.pointerType,
        clientX: e.clientX,
        clientY: e.clientY,
      };
    }
    this.c.el.focus({ preventScroll: true });
    try {
      this.c.el.setPointerCapture(e.pointerId);
    } catch {
      /* not supported (old WebViews): moves outside the map are simply lost */
    }
    this.handle(this.gestures.down(this.input(e)));
    if (e.pointerType === "touch") {
      window.clearTimeout(this.timer);
      const t0 = e.timeStamp;
      this.timer = window.setTimeout(
        () => this.handle(this.gestures.timer(t0 + DEFAULT_GESTURES.longPressMs)),
        DEFAULT_GESTURES.longPressMs,
      );
    }
  }

  move(e: PointerEvent): void {
    const intents = this.gestures.move(this.input(e));
    if (intents.length) window.clearTimeout(this.timer);
    this.handle(intents);
  }

  up(e: PointerEvent): void {
    window.clearTimeout(this.timer);
    this.handle(this.gestures.up(this.input(e)));
    this.press = null;
    this.panning = false;
  }

  cancel(e: PointerEvent): void {
    window.clearTimeout(this.timer);
    this.handle(this.gestures.cancel(this.input(e)));
    this.press = null;
    this.panning = false;
  }

  contextMenu(e: MouseEvent): void {
    e.preventDefault();
    if (e.timeStamp - this.lastTouch < 1000) return;
    this.c.cb.onMenu?.(this.c.nodeAt(e.target), { x: e.clientX, y: e.clientY });
  }

  dispose(): void {
    window.clearTimeout(this.timer);
  }

  private handle(intents: Intent[]): void {
    for (const it of intents) this.apply(it);
  }

  private apply(it: Intent): void {
    const c = this.c;
    const press = this.press;
    switch (it.type) {
      case "pan":
        if (!this.panning && press?.node?.parent && press.kind === "mouse" && !c.cb.canEdit()) c.cb.onDragHint?.();
        this.panning = true;
        c.panBy(it.dx, it.dy);
        break;
      case "pinch":
        c.zoomAround(it.factor, it.cx, it.cy);
        c.panBy(it.dx, it.dy);
        break;
      case "tap": {
        const node = press?.node ?? null;
        if (node && press?.toggle) c.toggleNode(node);
        else if (press?.link && press.modifier) c.cb.onLink?.(press.link.target, press.link.internal, true);
        else {
          c.select(node);
          if (node) c.cb.onActivate?.(node, "click");
        }
        break;
      }
      case "doubletap":
        if (press?.node) c.cb.onEdit?.(press.node);
        break;
      case "longpress":
        c.cb.onMenu?.(press?.node ?? null, { x: press?.clientX ?? 0, y: press?.clientY ?? 0 });
        break;
      case "dragstart":
        if (press?.node) c.drag.start(press.node, it.x, it.y);
        break;
      case "dragmove":
        c.drag.move(it.x, it.y);
        break;
      case "drop":
        c.drag.drop();
        break;
      case "dragcancel":
        c.drag.cancel();
        break;
    }
  }
}
