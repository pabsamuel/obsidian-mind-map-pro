// Test helpers: load fixtures, render a tree as indented text, find nodes by text.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseNote } from "../../src/core/parse";
import type { MindNode, MindTree } from "../../src/core/types";

export const fixture = (name: string): string =>
  readFileSync(join(import.meta.dirname, "..", "fixtures", name), "utf8");

export const parse = (text: string, title = "Note"): MindTree => parseNote(text, { title });

/** "root\n  child\n    grandchild" — kind markers: # heading, - list. */
export function outline(tree: MindTree): string {
  const out: string[] = [];
  const walk = (n: MindNode) => {
    const mark = n.kind === "heading" ? `${"#".repeat(n.level)} ` : n.kind === "list" ? "- " : "";
    out.push(`${"  ".repeat(n.depth)}${mark}${n.text}`);
    for (const c of n.children) walk(c);
  };
  walk(tree.root);
  return out.join("\n");
}

export function find(tree: MindTree, text: string): MindNode {
  const n = tree.nodes.find((x) => x.text === text);
  if (!n) throw new Error(`node not found: ${text}`);
  return n;
}
