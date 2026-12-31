// Markdown note → mind map tree. Headings nest by level; list items nest under the nearest heading by
// CommonMark containment (content columns, lazy lines). Frontmatter, code, math, comments, HTML blocks, quotes,
// tables and headings inside list items never become nodes.
import { type LineInfo, scanLines } from "./scan";
import type { MindNode, MindTree, ParseOptions } from "./types";

export const DEFAULT_MAX_NODES = 5000;

/** Split on "\n"; `lineCount` excludes the empty pseudo-line that follows a final newline. */
export function splitDoc(text: string): { lines: string[]; lineCount: number } {
  const lines = text.split("\n");
  const lineCount = lines.length > 1 && lines[lines.length - 1] === "" ? lines.length - 1 : lines.length;
  return { lines, lineCount };
}

type Structural = Extract<LineInfo, { kind: "heading" } | { kind: "list" }>;

function makeNode(info: Structural, line: number, parent: MindNode): MindNode {
  const node: MindNode = {
    id: "",
    key: "",
    kind: info.kind,
    text: info.text,
    prefix: info.prefix,
    suffix: info.suffix,
    level: info.kind === "heading" ? info.level : parent.kind === "list" ? parent.level + 1 : 1,
    depth: parent.depth + 1,
    line,
    end: line + 1,
    task: info.kind === "list" ? info.task : null,
    children: [],
    parent,
  };
  if (info.kind === "heading") node.heading = info.parts;
  else node.list = info.parts;
  parent.children.push(node);
  return node;
}

const HEADING_NODE = 1;
const LIST_NODE = 2;

/** Block structure, line by line: which lines are nodes, each list item's parent item and extent. */
interface Structure {
  /** 0 = not a node, 1 = heading, 2 = list item. */
  kind: Uint8Array;
  /** For list items: line of the parent item, or -1 when the item sits directly under a heading. */
  parent: Int32Array;
  /** For list items: exclusive end line of everything the item contains. */
  end: Int32Array;
}

/**
 * CommonMark-style list containment. An item contains the lines indented at least to its content column, and
 * paragraph text that directly continues one of its paragraphs (lazy lines). Block starts (quotes, tables,
 * fences, math, comments, HTML, headings, thematic breaks) and text after a blank line belong to the deepest
 * open item whose content column they reach — or end the list. Indented code (4+ columns past the container,
 * not continuing a paragraph) never makes nodes; a heading inside a list item is that item's content.
 */
function structure(infos: LineInfo[], from: number, to: number): Structure {
  const kind = new Uint8Array(to);
  const parent = new Int32Array(to).fill(-1);
  const end = new Int32Array(to);
  const open: { line: number; content: number }[] = [];
  const own = (i: number) => {
    for (const o of open) end[o.line] = i + 1;
  };
  let prevPara = false;
  for (let i = from; i < to; i++) {
    const info = infos[i]!;
    if (info.kind === "blank") {
      prevPara = false;
      continue;
    }
    if (info.kind === "text" && (info.role === "inner" || (prevPara && info.role === "para"))) {
      own(i);
      prevPara = info.role === "para";
      continue;
    }
    const col = info.indent;
    const top = () => open[open.length - 1];
    // "-" right under paragraph text in the same container is a setext underline, not an empty item.
    if (prevPara && info.kind === "list" && info.text === "" && !info.parts.checkbox && info.parts.bullet === "-") {
      const c = top()?.content ?? 0;
      if (col >= c && col - c <= 3) {
        own(i);
        prevPara = false;
        continue;
      }
    }
    while (open.length && top()!.content > col) open.pop();
    if (!prevPara && col - (top()?.content ?? 0) >= 4) {
      own(i);
      continue;
    }
    if (info.kind === "heading") {
      if (open.length) own(i);
      else kind[i] = HEADING_NODE;
      prevPara = false;
      continue;
    }
    if (info.kind === "list") {
      kind[i] = LIST_NODE;
      parent[i] = top()?.line ?? -1;
      open.push({ line: i, content: info.parts.content });
      own(i);
      prevPara = info.text !== "" || info.parts.checkbox !== "";
      continue;
    }
    own(i);
    prevPara = info.role !== "block";
  }
  return { kind, parent, end };
}

/** The single leading H1 that becomes the root, or -1. */
function rootHeadingLine(infos: LineInfo[], s: Structure, from: number, to: number): number {
  let found = -1;
  for (let i = from; i < to; i++) {
    if (!s.kind[i]) continue;
    const info = infos[i]!;
    if (info.kind === "heading" && info.level === 1) {
      if (found >= 0) return -1;
      found = i;
    } else if (found < 0) return -1;
  }
  return found;
}

export function parseNote(text: string, opts: ParseOptions): MindTree {
  const { lines, lineCount } = splitDoc(text);
  const { infos, bodyStart, frontmatter } = scanLines(lines, lineCount);
  const s = structure(infos, bodyStart, lineCount);
  const maxNodes = opts.maxNodes ?? DEFAULT_MAX_NODES;
  const h1 = (opts.rootFromH1 ?? true) ? rootHeadingLine(infos, s, bodyStart, lineCount) : -1;
  const h1Info = h1 >= 0 ? (infos[h1] as Structural) : null;
  const root: MindNode = {
    id: "0",
    key: "root",
    kind: h1Info ? "heading" : "root",
    text: h1Info ? h1Info.text : opts.title,
    prefix: h1Info ? h1Info.prefix : "",
    suffix: h1Info ? h1Info.suffix : "",
    level: h1Info ? 1 : 0,
    depth: 0,
    line: h1,
    end: lineCount,
    task: null,
    children: [],
    parent: null,
  };
  if (h1Info?.kind === "heading") root.heading = h1Info.parts;

  const nodes: MindNode[] = [root];
  const headings: MindNode[] = [root];
  const items = new Map<number, MindNode>();
  let truncated = false;
  for (let i = bodyStart; i < lineCount; i++) {
    if (!s.kind[i] || i === h1) continue;
    if (nodes.length >= maxNodes) {
      truncated = true;
      break;
    }
    const info = infos[i] as Structural;
    if (info.kind === "heading") {
      while (headings.length > 1 && headings[headings.length - 1]!.level >= info.level) headings.pop();
      const node = makeNode(info, i, headings[headings.length - 1]!);
      headings.push(node);
      nodes.push(node);
    } else {
      const node = makeNode(info, i, items.get(s.parent[i]!) ?? headings[headings.length - 1]!);
      node.end = s.end[i]!;
      items.set(i, node);
      nodes.push(node);
    }
  }
  finishHeadingEnds(nodes, lineCount);
  assignKeys(root, nodes);
  return { root, nodes, lines, lineCount, bodyStart, frontmatter, truncated };
}

/** A heading's block runs to the next heading of the same or a higher level (or the end of the note). */
function finishHeadingEnds(nodes: MindNode[], lineCount: number): void {
  const stack: MindNode[] = [];
  for (const n of nodes) {
    if (n.kind !== "heading" || n.parent === null) continue;
    while (stack.length && stack[stack.length - 1]!.level >= n.level) stack.pop()!.end = n.line;
    stack.push(n);
  }
  for (const n of stack) n.end = lineCount;
}

function assignKeys(root: MindNode, nodes: MindNode[]): void {
  nodes.forEach((n, i) => {
    n.id = String(i);
  });
  const walk = (n: MindNode) => {
    const seen = new Map<string, number>();
    for (const c of n.children) {
      const base = `${c.kind === "heading" ? "h" : "l"}:${c.text}`;
      const dup = seen.get(base) ?? 0;
      seen.set(base, dup + 1);
      c.key = `${n.key}\u0001${base}${dup ? `#${dup}` : ""}`;
      walk(c);
    }
  };
  walk(root);
}

/** Pre-order descendants of `node` (including itself). */
export function subtree(node: MindNode): MindNode[] {
  const out: MindNode[] = [];
  const stack = [node];
  while (stack.length) {
    const n = stack.pop()!;
    out.push(n);
    for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]!);
  }
  return out;
}

export function isAncestor(a: MindNode, b: MindNode): boolean {
  for (let p: MindNode | null = b; p; p = p.parent) if (p === a) return true;
  return false;
}

/**
 * `node` (possibly from an older parse of the note) as a node of `tree`: the node itself, or the one with the
 * same identity — the same path of texts and duplicate ordinal (its key) and the same line text — or null.
 */
export function sameNode(tree: MindTree, node: MindNode): MindNode | null {
  if (tree.nodes[Number(node.id)] === node) return node;
  const raw = node.prefix + node.text + node.suffix;
  return tree.nodes.find((n) => n.key === node.key && n.prefix + n.text + n.suffix === raw) ?? null;
}
