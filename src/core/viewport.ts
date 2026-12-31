// Pan/zoom math. A transform maps map coordinates to screen: screen = map * k + (x, y).
import type { Bounds, Box } from "./types";

export interface Transform {
  x: number;
  y: number;
  k: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;

export const clampZoom = (k: number, min = MIN_ZOOM, max = MAX_ZOOM): number =>
  Math.min(max, Math.max(min, Number.isFinite(k) ? k : 1));

/** Fit the bounds into a w×h viewport with padding, never zooming in beyond `maxFit`. */
export function fitTransform(b: Bounds, w: number, h: number, padding = 24, maxFit = 1.5): Transform {
  const bw = Math.max(1, b.maxX - b.minX);
  const bh = Math.max(1, b.maxY - b.minY);
  const availW = Math.max(1, w - 2 * padding);
  const availH = Math.max(1, h - 2 * padding);
  const k = clampZoom(Math.min(availW / bw, availH / bh, maxFit));
  return { k, x: (w - bw * k) / 2 - b.minX * k, y: (h - bh * k) / 2 - b.minY * k };
}

/** Smallest label size, in screen pixels, that the first view of a narrow panel may use. */
export const MIN_READABLE_PX = 11.5;
/** Panels up to this width count as narrow (sidebar, phone). */
export const NARROW_PANEL = 600;

/**
 * First view of a map: the full fit, except that a narrow panel never shrinks labels below a readable size.
 * The root then stays in view, and no empty margin is shown where the map continues.
 */
export function openingTransform(b: Bounds, root: Box, w: number, h: number, fontSize: number, padding = 24): Transform {
  const full = fitTransform(b, w, h, padding);
  const minK = MIN_READABLE_PX / fontSize;
  if (w > NARROW_PANEL || full.k >= minK) return full;
  const axis = (size: number, min: number, max: number, rootMid: number): number => {
    if ((max - min) * minK <= size - 2 * padding) return (size - (min + max) * minK) / 2;
    const centred = size / 2 - rootMid * minK;
    return Math.min(padding - min * minK, Math.max(size - padding - max * minK, centred));
  };
  return { k: minK, x: axis(w, b.minX, b.maxX, root.x + root.w / 2), y: axis(h, b.minY, b.maxY, root.y + root.h / 2) };
}

/** Zoom by `factor` keeping the screen point (cx, cy) fixed. */
export function zoomAt(t: Transform, factor: number, cx: number, cy: number): Transform {
  const k = clampZoom(t.k * factor);
  const f = k / t.k;
  return { k, x: cx - (cx - t.x) * f, y: cy - (cy - t.y) * f };
}

export function pan(t: Transform, dx: number, dy: number): Transform {
  return { k: t.k, x: t.x + dx, y: t.y + dy };
}

/** Wheel event → zoom factor (pinch-to-zoom on trackpads arrives as ctrl+wheel). */
export function wheelFactor(deltaY: number, deltaMode: number): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(-Math.max(-300, Math.min(300, px)) * 0.002);
}

/** Smallest pan that brings the box fully into view (with margin); unchanged when already visible. */
export function ensureVisible(t: Transform, box: Box, w: number, h: number, margin = 32): Transform {
  const left = box.x * t.k + t.x;
  const top = box.y * t.k + t.y;
  const right = left + box.w * t.k;
  const bottom = top + box.h * t.k;
  let dx = 0;
  let dy = 0;
  if (right - left > w - 2 * margin) dx = w / 2 - (left + right) / 2;
  else if (left < margin) dx = margin - left;
  else if (right > w - margin) dx = w - margin - right;
  if (bottom - top > h - 2 * margin) dy = h / 2 - (top + bottom) / 2;
  else if (top < margin) dy = margin - top;
  else if (bottom > h - margin) dy = h - margin - bottom;
  return dx || dy ? pan(t, dx, dy) : t;
}

/** Screen point → map point. */
export function toMap(t: Transform, sx: number, sy: number): { x: number; y: number } {
  return { x: (sx - t.x) / t.k, y: (sy - t.y) / t.k };
}

export function transformAttr(t: Transform): string {
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return `translate(${r(t.x)},${r(t.y)}) scale(${r(t.k)})`;
}
