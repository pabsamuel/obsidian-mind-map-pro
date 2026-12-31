// Keyboard handling for a focused map: navigation, collapse, zoom, and (with Pro) add and edit.
import { navigate } from "../core/navigate";
import type { MindNode } from "../core/types";
import type { MapCanvas } from "./canvas";

/** Handle one key press on `sel`; false when the key is not the map's (it then keeps its usual meaning). */
export function handleMapKey(c: MapCanvas, e: KeyboardEvent, sel: MindNode): boolean {
  const model = c.model!;
  if (e.key === "Enter" && e.shiftKey) c.cb.onInsert?.(sel, "sibling");
  else if (e.key === "Enter") c.cb.onActivate?.(sel, "enter");
  else if (e.key === "Tab" && !e.shiftKey) {
    // Without editing rights Tab keeps its usual meaning (move focus out of the map).
    if (!c.cb.canEdit() || !c.cb.onInsert) return false;
    c.cb.onInsert(sel, "child");
  } else if (e.key === "F2") c.cb.onEdit?.(sel);
  else if (e.key === " ") c.toggleNode(sel);
  else if (e.key === "+" || e.key === "=") c.zoomBy(1.2);
  else if (e.key === "-") c.zoomBy(1 / 1.2);
  else if (e.key === "0") c.fit();
  else if (e.key === "Escape") {
    if (c.drag.active) c.drag.cancel();
    else c.select(null);
  } else {
    const r = navigate(sel, e.key, model.direction, model.visible, c.collapsed);
    if (!r) return false;
    if (r.kind === "expand") c.toggleNode(r.node);
    else c.select(r.node, true);
  }
  return true;
}
