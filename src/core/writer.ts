// Mind map edits → new note text. Every edit touches only the lines it must: the renamed line, or the moved
// block (re-indented / re-levelled / re-marked), the markers of ordered siblings that need new numbers, and at
// most a few separating blank lines. Everything else is kept byte for byte, including each line's own ending
// (LF or CRLF). Each result is parsed again and must match the promised tree (verify.ts), or it is refused.
import { contentAt, listMarkers, remark, shiftLines } from "./markers";
import { isAncestor, subtree } from "./parse";
import { type Placement, region, resolve, slot, type Slot, usesTabs } from "./place";
import { roleOf } from "./scan";
import type { MindNode, MindTree } from "./types";
import { type Expectation, verifyEdit } from "./verify";

export type DropMode = "before" | "after" | "inside";
export interface DropTarget {
  mode: DropMode;
  ref: MindNode;
}

export type EditError =
  | "synthetic_root"
  | "root"
  | "into_self"
  | "heading_under_list"
  | "too_deep"
  | "no_change"
  | "stale"
  | "truncated"
  | "unsafe";
export type EditResult = { ok: true; text: string; line: number } | { ok: false; reason: EditError };

const blank = (l: string | undefined) => l === undefined || l.trim() === "";
const fail = (reason: EditError): EditResult => ({ ok: false, reason });

/** Nodes must belong to this very tree (never to an older parse of the note) and the tree must be complete. */
function guard(tree: MindTree, ...nodes: MindNode[]): EditError | null {
  if (tree.truncated) return "truncated";
  for (const n of nodes) if (tree.nodes[Number(n.id)] !== n) return "stale";
  return null;
}

const finalNewline = (tree: MindTree): boolean => tree.lineCount < tree.lines.length;

/** "\r" when most lines end with CRLF: lines the writer creates get it, existing lines keep their own. */
function eolOf(tree: MindTree): string {
  const real = tree.lines.slice(0, tree.lineCount);
  return real.filter((l) => l.endsWith("\r")).length * 2 > real.length ? "\r" : "";
}

/** The note's lines; a last line without a newline gets the usual ending in case it ends up elsewhere. */
function start(tree: MindTree, eol: string): string[] {
  const body = tree.lines.slice(0, tree.lineCount);
  const last = body.length - 1;
  if (!finalNewline(tree) && !body[last]!.endsWith("\r")) body[last] += eol;
  return body;
}

function result(tree: MindTree, body: string[], line: number, e: Expectation): EditResult {
  if (!finalNewline(tree) && !tree.lines[tree.lineCount - 1]!.endsWith("\r"))
    body[body.length - 1] = body[body.length - 1]!.replace(/\r$/, "");
  const text = finalNewline(tree) ? [...body, ""].join("\n") : body.join("\n");
  if (text === tree.lines.join("\n")) return fail("no_change");
  return verifyEdit(tree, text, e, line) ? { ok: true, text, line } : fail("unsafe");
}

/** Replace a node's text, keeping its marker, checkbox, closing hashes and block id. */
export function renameNode(tree: MindTree, node: MindNode, text: string): EditResult {
  const bad = guard(tree, node);
  if (bad) return fail(bad);
  if (node.line < 0) return fail("synthetic_root");
  let clean = text.replace(/[\r\n]+/g, " ").trim();
  if (node.heading && /[ \t]#+$/.test(` ${clean}`)) clean = clean.replace(/#+$/, (m) => `\\${m}`);
  let prefix = node.prefix;
  if (clean && !/[ \t]$/.test(prefix)) prefix += " ";
  const body = start(tree, eolOf(tree));
  body[node.line] = prefix + clean + node.suffix;
  return result(tree, body, node.line, { op: "rename", node });
}

function relevel(mover: MindNode, block: string[], delta: number): string[] | null {
  const out = [...block];
  for (const d of subtree(mover)) {
    if (d.kind !== "heading" || !d.heading) continue;
    const level = d.level + delta;
    if (level < 1 || level > 6) return null;
    const i = d.line - mover.line;
    out[i] = d.heading.lead + "#".repeat(level) + out[i]!.slice(d.heading.lead.length + d.heading.hashes);
  }
  return out;
}

/** Whether a plain line directly below `line` would continue its paragraph (lazy continuation). */
function continued(line: string | undefined): boolean {
  if (blank(line)) return false;
  const r = roleOf(line!);
  return r === "para" || r === "quote" || (r === "list" && !/^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]*\r?$/.test(line!));
}

/** Keep paragraph text below position `at` from becoming a lazy continuation of the line above it. */
function separate(body: string[], at: number, eol: string): boolean {
  if (at >= body.length || roleOf(body[at]!) !== "para" || !continued(body[at - 1])) return false;
  body.splice(at, 0, eol);
  return true;
}

function insertBlock(tree: MindTree, body: string[], q: number, block: string[], s: Slot, kind: string, eol: string, pad: boolean): number {
  const b = [...block];
  let lead = 0;
  if (kind === "heading") {
    if (q < body.length) {
      if (!blank(b[b.length - 1])) b.push(eol);
    } else while (b.length > 1 && blank(b[b.length - 1])) b.pop();
    if (q > tree.bodyStart && !blank(body[q - 1])) {
      b.unshift(eol);
      lead = 1;
    }
  } else if (s.looseList) {
    const prev = body[q - 1];
    const role = prev === undefined ? "blank" : roleOf(prev);
    if (q > tree.bodyStart && role !== "blank" && role !== "heading" && role !== "list") {
      b.unshift(eol);
      lead = 1;
    }
    if (q < body.length && !blank(body[q])) b.push(eol);
  } else if (q < body.length && roleOf(body[q]!) === "para" && continued(b[b.length - 1])) b.push(eol);
  if (pad && kind === "list") {
    if (!lead && q > tree.bodyStart && !blank(body[q - 1])) {
      b.unshift(eol);
      lead = 1;
    }
    if (q < body.length && !blank(body[q]) && !blank(b[b.length - 1])) b.push(eol);
  }
  body.splice(q, 0, ...b);
  return q + lead;
}

function trimTrailing(tree: MindTree, body: string[]): void {
  let orig = 0;
  for (let i = tree.lineCount - 1; i >= 0 && blank(tree.lines[i]); i--) orig++;
  let now = 0;
  for (let i = body.length - 1; i >= 0 && blank(body[i]); i--) now++;
  if (now > orig && body.length > now) body.splice(body.length - (now - orig), now - orig);
}

/** New markers for the destination list (and the list the item leaves), applied to siblings in place. */
function markSiblings(tree: MindTree, body: string[], pl: Placement, fresh: MindNode | null, ref: MindNode) {
  const source = fresh && fresh.parent !== pl.parent ? region(fresh.parent!, "list", null) : null;
  const marks = listMarkers(region(pl.parent, "list", null), pl.index, fresh, ref, source);
  for (const [n, b] of marks) if (n && n !== fresh) remark(body, 0, n, b, usesTabs(tree, n.list!.indent));
  return marks;
}

/** Move a node (with its subtree and content) before/after/inside another node. */
export function moveNode(tree: MindTree, mover: MindNode, target: DropTarget): EditResult {
  const bad = guard(tree, mover, target.ref);
  if (bad) return fail(bad);
  if (mover.parent === null) return fail("root");
  if (isAncestor(mover, target.ref)) return fail("into_self");
  const kind = mover.kind === "heading" ? "heading" : "list";
  const pl = resolve(tree, kind, target, mover);
  if (pl.parent === mover.parent && region(pl.parent, kind, null).indexOf(mover) === pl.index) return fail("no_change");
  if (kind === "heading" && pl.parent.kind === "list") return fail("heading_under_list");
  if (kind === "heading" && !canDrop(tree, mover, target)) return fail("too_deep");
  // A tight result first; if it would not parse back as promised (an HTML block or a paragraph above would
  // swallow the item), once more with blank lines around the moved item and where it was.
  const tight = buildMove(tree, mover, target.ref, pl, false);
  return tight.ok || tight.reason !== "unsafe" || kind === "heading" ? tight : buildMove(tree, mover, target.ref, pl, true);
}

function buildMove(tree: MindTree, mover: MindNode, ref: MindNode, pl: Placement, pad: boolean): EditResult {
  const kind = pl.kind;
  const s = slot(tree, pl, mover);
  const eol = eolOf(tree);
  const body = start(tree, eol);
  let block = body.slice(mover.line, mover.end);
  if (kind === "list") {
    const bullet = markSiblings(tree, body, pl, mover, ref).get(mover) ?? mover.list!.bullet;
    const l = mover.list!;
    const first = s.indent + bullet + l.gap + l.checkbox + block[0]!.slice(mover.prefix.length);
    const rest = shiftLines(block.slice(1), l.content, contentAt(mover, s.indent, bullet), usesTabs(tree, s.indent));
    block = [first, ...rest];
  } else block = relevel(mover, block, s.level - mover.level)!;
  let removedEnd = mover.end;
  body.splice(mover.line, mover.end - mover.line);
  // A list item that stood alone between two blank lines leaves one blank line behind, not two.
  const at = mover.line;
  if (kind === "list" && at > tree.bodyStart && at < body.length && blank(body[at - 1]) && blank(body[at])) {
    body.splice(at, 1);
    removedEnd++;
  }
  let q = s.q;
  if (q >= removedEnd) q -= removedEnd - mover.line;
  else if (q > mover.line) q = mover.line;
  if (kind === "list" && q !== at) {
    const gap = pad && at > tree.bodyStart && !blank(body[at - 1]) && !blank(body[at]);
    if (gap) body.splice(at, 0, eol);
    if ((gap || separate(body, at, eol)) && q > at) q++;
  }
  const line = insertBlock(tree, body, q, block, s, kind, eol, pad);
  trimTrailing(tree, body);
  return result(tree, body, line, { op: "move", mover, parent: pl.parent, kind, index: pl.index });
}

/** Add a new node with `text` before/after/inside `target.ref` (list item, or heading next to a heading). */
export function insertNode(tree: MindTree, target: DropTarget, text: string): EditResult {
  const bad = guard(tree, target.ref);
  if (bad) return fail(bad);
  const kind = target.mode !== "inside" && target.ref.kind === "heading" && target.ref !== tree.root ? "heading" : "list";
  const pl = resolve(tree, kind, target, null);
  const tight = buildInsert(tree, target.ref, pl, text, false);
  return tight.ok || tight.reason !== "unsafe" || kind === "heading" ? tight : buildInsert(tree, target.ref, pl, text, true);
}

function buildInsert(tree: MindTree, ref: MindNode, pl: Placement, text: string, pad: boolean): EditResult {
  const s = slot(tree, pl, null);
  const clean = text.replace(/[\r\n]+/g, " ").trim();
  const eol = eolOf(tree);
  const body = start(tree, eol);
  let line: string;
  if (pl.kind === "heading") line = `${"#".repeat(s.level)} ${clean}`;
  else {
    const bullet = markSiblings(tree, body, pl, null, ref).get(null) ?? "-";
    const r = region(pl.parent, "list", null);
    const box = r[Math.min(pl.index, r.length - 1)]?.task ? "[ ] " : "";
    line = `${s.indent}${bullet} ${box}${clean}`;
  }
  const at = insertBlock(tree, body, s.q, [line + eol], s, pl.kind, eol, pad);
  return result(tree, body, at, { op: "insert", parent: pl.parent, kind: pl.kind, index: pl.index });
}

/** Whether a drop would be accepted (for highlighting drop targets; the final check runs on drop). */
export function canDrop(tree: MindTree, mover: MindNode, target: DropTarget): boolean {
  if (guard(tree, mover, target.ref) || mover.parent === null || isAncestor(mover, target.ref)) return false;
  if (mover.kind !== "heading") return true;
  const pl = resolve(tree, "heading", target, mover);
  if (pl.parent.kind === "list") return false;
  const s = slot(tree, pl, mover);
  const delta = s.level - mover.level;
  return subtree(mover).every((d) => d.kind !== "heading" || (d.level + delta >= 1 && d.level + delta <= 6));
}

