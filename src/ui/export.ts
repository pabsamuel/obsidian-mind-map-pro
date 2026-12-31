// Export the current map as PNG (Free: 1x, Pro: up to 4x) or SVG (Pro) into the vault, next to the note's
// attachments. Everything happens locally: the SVG is drawn onto a canvas, nothing is uploaded.
import { type App, Notice, type TFile } from "obsidian";
import { type ExportNode, renderSvg } from "../core/export-svg";
import { colorIndex } from "../core/colors";
import { exportFileName, pngScale } from "../core/png";
import { isCollapsed } from "../core/visible";
import { type Features, proNotice } from "../plan";
import type { MapCanvas } from "./canvas";
import { resolveTheme } from "./theme";

export const EXPORT_PADDING = 24;

export function exportSvgString(c: MapCanvas): { svg: string; width: number; height: number } | null {
  const model = c.model;
  if (!model) return null;
  const theme = resolveTheme(c.el, c.fontSize, c.metrics);
  const nodes: ExportNode[] = model.visible.map((n) => ({
    id: n.id,
    box: model.layout.boxes.get(n.id)!,
    lines: model.labels.get(n.id)!.lines,
    color: colorIndex(n, c.view.colorMode),
    root: n.depth === 0,
    collapsed: isCollapsed(n, c.collapsed),
  }));
  const b = model.layout.bounds;
  const svg = renderSvg(nodes, model.layout.edges, b, model.direction, theme, EXPORT_PADDING);
  return { svg, width: b.maxX - b.minX + 2 * EXPORT_PADDING, height: b.maxY - b.minY + 2 * EXPORT_PADDING };
}

async function rasterize(svg: string, width: number, height: number, scale: number): Promise<ArrayBuffer> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("The map could not be drawn as an image."));
      img.src = url;
    });
    const canvas = createEl("canvas", { attr: { width: Math.ceil(width * scale), height: Math.ceil(height * scale) } });
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This device cannot create images.");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("The image is too large for this device.");
    return await blob.arrayBuffer();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Saves the export and returns its vault path. */
export async function exportMap(
  app: App,
  c: MapCanvas,
  title: string,
  sourcePath: string,
  format: "png" | "svg",
  requestedScale: number,
): Promise<string> {
  const out = exportSvgString(c);
  if (!out) throw new Error("Nothing to export.");
  const path = await app.fileManager.getAvailablePathForAttachment(exportFileName(title, format), sourcePath);
  if (format === "svg") {
    await app.vault.create(path, out.svg);
    return path;
  }
  const data = await rasterize(out.svg, out.width, out.height, pngScale(out.width, out.height, requestedScale));
  await app.vault.createBinary(path, data);
  return path;
}

/** Menu/command entry point: Pro gate for SVG, 1x PNG on Free, result or error as a notice. */
export async function exportFromView(
  app: App,
  f: Features,
  pngScaleSetting: number,
  c: MapCanvas,
  file: TFile | null,
  format: "png" | "svg",
): Promise<void> {
  if (format === "svg" && !f.svg) {
    new Notice(proNotice("svg"));
    return;
  }
  if (!file) {
    new Notice("Open a note first.");
    return;
  }
  try {
    const path = await exportMap(app, c, file.basename, file.path, format, f.hiResPng ? pngScaleSetting : 1);
    new Notice(`Saved ${path}`);
  } catch (e) {
    new Notice(e instanceof Error ? e.message : "Export failed.");
  }
}
