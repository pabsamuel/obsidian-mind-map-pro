// Text width measurement with an off-screen canvas, using the view's own font (theme aware). Falls back to
// an estimate when no 2D canvas is available.
import { estimateMeasure, type Measure } from "../core/label";

export function canvasMeasure(host: HTMLElement, fontSize: number): Measure {
  const style = host.win.getComputedStyle(host);
  const family = style.fontFamily || "sans-serif";
  const mono = style.getPropertyValue("--font-monospace").trim() || "monospace";
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = createEl("canvas").getContext("2d");
  } catch {
    ctx = null;
  }
  if (!ctx) return estimateMeasure(fontSize);
  const c = ctx;
  const cache = new Map<string, number>();
  return (text, seg) => {
    const font = `${seg.italic ? "italic " : ""}${seg.bold ? "700 " : ""}${fontSize}px ${seg.code ? mono : family}`;
    const key = `${font}\u0001${text}`;
    let w = cache.get(key);
    if (w === undefined) {
      if (cache.size > 50000) cache.clear();
      c.font = font;
      w = c.measureText(text).width;
      cache.set(key, w);
    }
    return w;
  };
}
