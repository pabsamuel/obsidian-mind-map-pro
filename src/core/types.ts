// Shared types for the pure core (no Obsidian, DOM or I/O imports).

export type NodeKind = "root" | "heading" | "list";

/** How a heading line is written: leading spaces, hash count, gap before the text. */
export interface HeadingParts {
  lead: string;
  hashes: number;
  gap: string;
}

/** How a list item line is written: indentation, bullet ("-", "*", "+", "1.", "2)"), gap, checkbox. */
export interface ListParts {
  indent: string;
  /** Visual indentation width in columns (tabs count as 4). */
  cols: number;
  bullet: string;
  gap: string;
  /** "" or e.g. "[ ] " / "[x] " (including the trailing space). */
  checkbox: string;
  /** Column where the item's content starts; nested items and continuation blocks sit at or right of it. */
  content: number;
}

export interface MindNode {
  /** Pre-order index as a string; used for DOM lookups within one render. */
  id: string;
  /** Path of texts from the root; stable while unrelated parts of the note change (collapse state). */
  key: string;
  kind: NodeKind;
  /** Raw inline Markdown (wiki links, emphasis…) exactly as written, without marker or block id. */
  text: string;
  /** Everything on the line before `text`. */
  prefix: string;
  /** Everything on the line after `text` (closing hashes, block id, trailing spaces, "\r"). */
  suffix: string;
  /** Heading level 1–6; list nesting level (1 = top-level item); 0 for the root. */
  level: number;
  /** Depth in the mind map (root = 0). */
  depth: number;
  /** 0-based line of the node; -1 for a synthetic root (file name). */
  line: number;
  /** Exclusive end line of the node's whole block (its subtree and content). */
  end: number;
  heading?: HeadingParts;
  list?: ListParts;
  /** Task state for "- [ ]" / "- [x]" items. */
  task: "open" | "done" | null;
  children: MindNode[];
  parent: MindNode | null;
}

export interface MindTree {
  root: MindNode;
  /** All nodes in pre-order, root first. */
  nodes: MindNode[];
  /** The note split on "\n" (a line may keep a trailing "\r"). */
  lines: string[];
  /** Number of structural lines (excludes the empty pseudo-line after a final newline). */
  lineCount: number;
  /** First line after the frontmatter. */
  bodyStart: number;
  /** Simple top-level frontmatter values (strings as written, quotes removed). */
  frontmatter: Record<string, string>;
  /** True when the node limit cut the map short. */
  truncated: boolean;
}

export interface ParseOptions {
  /** Shown as the root when the note has no single top-level H1. */
  title: string;
  /** Use a single leading H1 as the root node (default true). */
  rootFromH1?: boolean;
  /** Hard cap on parsed nodes (default 5000). */
  maxNodes?: number;
}

export type Direction = "lr" | "rl" | "tb" | "radial";
export type Spacing = "compact" | "normal" | "wide";
export type ColorMode = "depth" | "branch" | "mono";

export interface Size {
  w: number;
  h: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
