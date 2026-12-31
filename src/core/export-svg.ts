// Standalone SVG document for export: inline colours and fonts (no CSS variables, no external resources,
// no scripts), every text value XML-escaped.
import type { Segment } from "./inline";
import { linkPath } from "./layout";
import type { Bounds, Box, Direction } from "./types";

export interface ExportNode {
  id: string;
  box: Box;
  lines: Segment[][];
  /** Palette index or -1 (root / mono). */
  color: number;
  root: boolean;
  /** Has hidden children (drawn as a filled dot). */
  collapsed: boolean;
}

export interface ExportTheme {
  background: string;
  text: string;
  muted: string;
  nodeFill: string;
  rootFill: string;
  rootText: string;
  link: string;
  mark: string;
  palette: string[];
  fontFamily: string;
  monoFamily: string;
  fontSize: number;
  lineHeight: number;
  padX: number;
  padY: number;
}

export function xmlEscape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot", "'": "apos" }[c]};`);
}

const num = (v: number) => String(Math.round(v * 10) / 10);

function accent(theme: ExportTheme, color: number): string {
  return color >= 0 ? (theme.palette[color % theme.palette.length] ?? theme.muted) : theme.muted;
}

function tspanAttrs(seg: Segment, theme: ExportTheme): string {
  const a: string[] = [];
  if (seg.bold) a.push('font-weight="700"');
  if (seg.italic) a.push('font-style="italic"');
  const deco = [seg.strike ? "line-through" : "", seg.link ? "underline" : ""].filter(Boolean).join(" ");
  if (deco) a.push(`text-decoration="${deco}"`);
  if (seg.code) a.push(`font-family="${xmlEscape(theme.monoFamily)}"`);
  if (seg.link || seg.tag) a.push(`fill="${xmlEscape(theme.link)}"`);
  else if (seg.mark) a.push(`fill="${xmlEscape(theme.mark)}"`);
  return a.length ? ` ${a.join(" ")}` : "";
}

/** Baseline of line `i` inside a node box. */
export function baseline(box: Box, i: number, theme: Pick<ExportTheme, "padY" | "lineHeight" | "fontSize">): number {
  return box.y + theme.padY + theme.lineHeight * i + (theme.lineHeight + theme.fontSize * 0.7) / 2;
}

export function renderSvg(
  nodes: ExportNode[],
  edges: [string, string][],
  bounds: Bounds,
  direction: Direction,
  theme: ExportTheme,
  padding = 24,
): string {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const w = bounds.maxX - bounds.minX + 2 * padding;
  const h = bounds.maxY - bounds.minY + 2 * padding;
  const ox = padding - bounds.minX;
  const oy = padding - bounds.minY;
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(w)}" height="${num(h)}" viewBox="0 0 ${num(w)} ${num(h)}">`,
    `<rect width="100%" height="100%" fill="${xmlEscape(theme.background)}"/>`,
    `<g transform="translate(${num(ox)},${num(oy)})" font-family="${xmlEscape(theme.fontFamily)}" font-size="${num(theme.fontSize)}">`,
  ];
  for (const [from, to] of edges) {
    const p = byId.get(from);
    const c = byId.get(to);
    if (!p || !c) continue;
    const d = linkPath(direction, p.box, c.box);
    out.push(`<path d="${d}" fill="none" stroke="${xmlEscape(accent(theme, c.color))}" stroke-width="2"/>`);
  }
  for (const n of nodes) {
    const { x, y, w: bw, h: bh } = n.box;
    const fill = n.root ? theme.rootFill : theme.nodeFill;
    const stroke = n.root ? theme.rootFill : accent(theme, n.color);
    out.push(
      `<rect x="${num(x)}" y="${num(y)}" width="${num(bw)}" height="${num(bh)}" rx="6" fill="${xmlEscape(fill)}" stroke="${xmlEscape(stroke)}" stroke-width="1.5"/>`,
    );
    const textFill = n.root ? theme.rootText : theme.text;
    n.lines.forEach((line, i) => {
      const spans = line.map((s) => `<tspan${tspanAttrs(s, theme)}>${xmlEscape(s.text)}</tspan>`).join("");
      out.push(
        `<text x="${num(x + theme.padX)}" y="${num(baseline(n.box, i, theme))}" fill="${xmlEscape(textFill)}" xml:space="preserve">${spans}</text>`,
      );
    });
    if (n.collapsed) {
      const cx = direction === "rl" ? x - 6 : direction === "tb" ? x + bw / 2 : x + bw + 6;
      const cy = direction === "tb" ? y + bh + 6 : y + bh / 2;
      out.push(`<circle cx="${num(cx)}" cy="${num(cy)}" r="4" fill="${xmlEscape(stroke)}"/>`);
    }
  }
  out.push("</g>", "</svg>");
  return out.join("\n");
}
