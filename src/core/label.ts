// Word-wrap styled segments into lines no wider than maxWidth. Measuring is injected (canvas in the app,
// a fixed-width estimate in tests and exports without a canvas).
import type { Segment } from "./inline";
import type { Size } from "./types";

export type Measure = (text: string, seg: Segment) => number;

export interface LabelLayout {
  lines: Segment[][];
  width: number;
  height: number;
}

export interface LabelMetrics {
  maxWidth: number;
  lineHeight: number;
  padX: number;
  padY: number;
  minWidth: number;
}

export const DEFAULT_METRICS: LabelMetrics = { maxWidth: 260, lineHeight: 20, padX: 10, padY: 6, minWidth: 28 };

/** Rough width estimate: 0.56 em per character (0.62 for code), used when no canvas is available. */
export function estimateMeasure(fontSize: number): Measure {
  return (text, seg) => text.length * fontSize * (seg.code ? 0.62 : seg.bold ? 0.6 : 0.56);
}

function sameStyle(a: Segment, b: Segment): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.strike === b.strike &&
    a.mark === b.mark &&
    a.code === b.code &&
    a.tag === b.tag &&
    a.link?.target === b.link?.target
  );
}

function append(line: Segment[], text: string, seg: Segment): void {
  const last = line[line.length - 1];
  if (last && sameStyle(last, seg)) last.text += text;
  else line.push({ ...seg, text });
}

/** Break one over-long word into chunks that each fit maxWidth (at least one character per chunk). */
function chunks(word: string, seg: Segment, measure: Measure, maxWidth: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const ch of word) {
    if (cur && measure(cur + ch, seg) > maxWidth) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

export function wrapSegments(segments: Segment[], measure: Measure, maxWidth: number): Segment[][] {
  const lines: Segment[][] = [];
  let line: Segment[] = [];
  let width = 0;
  let pendingSpace: { text: string; seg: Segment; w: number } | null = null;
  const newLine = () => {
    lines.push(line);
    line = [];
    width = 0;
    pendingSpace = null;
  };
  for (const seg of segments) {
    for (const token of seg.text.split(/(\s+)/)) {
      if (!token) continue;
      if (/^\s+$/.test(token)) {
        if (line.length) pendingSpace = { text: " ", seg, w: measure(" ", seg) };
        continue;
      }
      const w = measure(token, seg);
      const space: { text: string; seg: Segment; w: number } | null = pendingSpace;
      const extra = space ? space.w : 0;
      if (line.length && width + extra + w > maxWidth) newLine();
      else if (space) {
        append(line, space.text, space.seg);
        width += space.w;
      }
      pendingSpace = null;
      if (w > maxWidth) {
        const parts = chunks(token, seg, measure, maxWidth);
        parts.forEach((part, i) => {
          if (i > 0) newLine();
          append(line, part, seg);
          width = measure(part, seg);
        });
      } else {
        append(line, token, seg);
        width += w;
      }
    }
  }
  if (line.length || lines.length === 0) lines.push(line);
  return lines;
}

export function layoutLabel(segments: Segment[], measure: Measure, m: LabelMetrics): LabelLayout {
  const lines = wrapSegments(segments, measure, m.maxWidth);
  let width = 0;
  for (const l of lines) width = Math.max(width, l.reduce((s, seg) => s + measure(seg.text, seg), 0));
  return { lines, width, height: lines.length * m.lineHeight };
}

export function nodeSize(label: LabelLayout, m: LabelMetrics): Size {
  return {
    w: Math.ceil(Math.max(m.minWidth, label.width + 2 * m.padX)),
    h: Math.ceil(label.height + 2 * m.padY),
  };
}
