// List items for the writer: column-based re-indentation (tabs and spaces mixed safely), markers that match
// the destination list, and ordered-list renumbering.
import { contentCol, indentCols, widthFrom } from "./scan";
import type { MindNode } from "./types";

export const isOrdered = (bullet: string): boolean => /^\d/.test(bullet);
const delim = (bullet: string): string => bullet.slice(-1);

/** `cols` columns of indentation: tabs (4 columns each, the remainder as spaces) or spaces only. */
export function emitIndent(cols: number, tabs: boolean): string {
  return tabs ? "\t".repeat(Math.floor(cols / 4)) + " ".repeat(cols % 4) : " ".repeat(cols);
}

/**
 * Move an item's content lines from content column `from` to `to`. Lines left of `from` (lazy continuation
 * text) stay as they are. For the others the container part (up to the content column) is written again in
 * the target style; whatever lies right of it is kept, with tabs expanded when they would no longer line up.
 */
export function shiftLines(lines: string[], from: number, to: number, tabs: boolean): string[] {
  const d = to - from;
  if (d === 0) return lines;
  return lines.map((l) => {
    const lead = /^[ \t]*/.exec(l)![0];
    if (l.slice(lead.length).trim() === "" || indentCols(lead) < from) return l;
    let k = 0;
    let w = 0;
    while (w < from) w += widthFrom(w, lead[k++]!);
    let rest = lead.slice(k);
    if (rest.includes("\t") && d % 4 !== 0) rest = " ".repeat(widthFrom(w, rest));
    return emitIndent(to, tabs) + " ".repeat(w - from) + rest + l.slice(lead.length);
  });
}

const isEmptyItem = (n: MindNode): boolean => n.text === "" && !n.list!.checkbox && n.suffix.trim() === "";

/** Content column of item `n` written at indentation `indent` with marker `bullet`. */
export const contentAt = (n: MindNode, indent: string, bullet: string): number =>
  contentCol(indentCols(indent), bullet, n.list!.gap, isEmptyItem(n));

/** Rewrite item `n`'s marker in `lines` (where `lines[0]` is note line `offset`), shifting its content. */
export function remark(lines: string[], offset: number, n: MindNode, bullet: string, tabs: boolean): void {
  const l = n.list!;
  const i = n.line - offset;
  lines[i] = l.indent + bullet + l.gap + l.checkbox + lines[i]!.slice(n.prefix.length);
  const to = contentAt(n, l.indent, bullet);
  if (to === l.content) return;
  const shifted = shiftLines(lines.slice(i + 1, n.end - offset), l.content, to, tabs);
  lines.splice(i + 1, shifted.length, ...shifted);
}

interface Entry {
  node: MindNode | null;
  bullet: string;
  fresh: boolean;
}

/**
 * Markers for a list after an item lands in it (`fresh`: the moved item, or null for a new one) and for the
 * list it left. The fresh item takes the style of the item it was dropped next to (ordered or bullet,
 * delimiter, bullet character). Ordered runs are numbered from the run's original start ("1. 1. 1." lists
 * keep their style). Returns only the markers that change, keyed by node (null = the new item).
 */
export function listMarkers(
  dest: MindNode[],
  index: number,
  fresh: MindNode | null,
  ref: MindNode,
  source: MindNode[] | null,
): Map<MindNode | null, string> {
  const out = new Map<MindNode | null, string>();
  const others = dest.filter((n) => n !== fresh);
  const nearRef = others.includes(ref) ? ref : (others[index - 1] ?? others[index]);
  const like = nearRef?.list!.bullet ?? null;
  const own = fresh?.list!.bullet ?? "-";
  const pick = like ?? own;
  const bullet = isOrdered(pick) ? `1${delim(pick)}` : pick;
  const final: Entry[] = others.map((n) => ({ node: n, bullet: n.list!.bullet, fresh: false }));
  final.splice(index, 0, { node: fresh, bullet, fresh: true });
  number(final, dest, out);
  if (source) number(source.filter((n) => n !== fresh).map((n) => ({ node: n, bullet: n.list!.bullet, fresh: false })), source, out);
  return out;
}

function number(final: Entry[], orig: MindNode[], out: Map<MindNode | null, string>): void {
  for (let i = 0; i < final.length; ) {
    const b = final[i]!.bullet;
    let j = i + 1;
    if (isOrdered(b)) while (j < final.length && isOrdered(final[j]!.bullet) && delim(final[j]!.bullet) === delim(b)) j++;
    else if (final[i]!.fresh) out.set(final[i]!.node, b);
    if (isOrdered(b)) assign(final.slice(i, j), orig, out);
    i = j;
  }
}

function assign(run: Entry[], orig: MindNode[], out: Map<MindNode | null, string>): void {
  const olds = run.filter((e) => !e.fresh);
  const nums = olds.map((e) => Number.parseInt(e.bullet, 10));
  const same = nums.length >= 2 && nums.every((x) => x === nums[0]);
  let start = 1;
  if (olds.length) {
    let k = orig.indexOf(olds[0]!.node!);
    const d = delim(olds[0]!.bullet);
    while (k > 0 && isOrdered(orig[k - 1]!.list!.bullet) && delim(orig[k - 1]!.list!.bullet) === d) k--;
    start = Number.parseInt(orig[k]!.list!.bullet, 10);
  }
  run.forEach((e, k) => {
    const next = `${same ? nums[0]! : start + k}${delim(e.bullet)}`;
    if (e.fresh || next !== e.bullet) out.set(e.node, next);
  });
}
