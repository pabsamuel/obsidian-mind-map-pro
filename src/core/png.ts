// PNG export size limits: browsers refuse canvases above ~16k px per side, and iOS Safari above
// 16,777,216 pixels in total. The requested scale is reduced until the image fits both.

export const MAX_SIDE = 16384;
export const MAX_AREA = 16_777_216;

export function pngScale(width: number, height: number, requested: number, maxSide = MAX_SIDE, maxArea = MAX_AREA): number {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const bySide = Math.min(maxSide / w, maxSide / h);
  const byArea = Math.sqrt(maxArea / (w * h));
  const s = Math.min(Math.max(requested, 0.05), bySide, byArea);
  return Math.floor(s * 100) / 100;
}

/** "Project plan" → "Project plan mind map.png" — safe for every file system. */
export function exportFileName(title: string, ext: "png" | "svg"): string {
  const visible = [...title].map((ch) => (ch.charCodeAt(0) < 32 ? " " : ch)).join("");
  const base = visible.replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return `${base || "Untitled"} mind map.${ext}`;
}
