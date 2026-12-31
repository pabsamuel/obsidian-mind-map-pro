// Keyboard navigation: arrows follow the layout direction (towards the parent / first child / neighbour on
// the same level); Home goes to the root and End to the last visible node.
import type { Direction, MindNode } from "./types";
import { isCollapsed } from "./visible";

export type NavResult = { kind: "select"; node: MindNode } | { kind: "expand"; node: MindNode } | null;

type Move = "parent" | "child" | "prev" | "next";

function moveFor(key: string, direction: Direction): Move | null {
  const table: Record<string, Move> =
    direction === "tb"
      ? { ArrowUp: "parent", ArrowDown: "child", ArrowLeft: "prev", ArrowRight: "next" }
      : direction === "rl"
        ? { ArrowRight: "parent", ArrowLeft: "child", ArrowUp: "prev", ArrowDown: "next" }
        : { ArrowLeft: "parent", ArrowRight: "child", ArrowUp: "prev", ArrowDown: "next" };
  return table[key] ?? null;
}

export function navigate(
  current: MindNode,
  key: string,
  direction: Direction,
  visible: MindNode[],
  collapsed: ReadonlySet<string>,
): NavResult {
  if (key === "Home") return { kind: "select", node: visible[0] ?? current };
  if (key === "End") return { kind: "select", node: visible[visible.length - 1] ?? current };
  const move = moveFor(key, direction);
  if (!move) return null;
  if (move === "parent") return current.parent ? { kind: "select", node: current.parent } : null;
  if (move === "child") {
    if (!current.children.length) return null;
    if (isCollapsed(current, collapsed)) return { kind: "expand", node: current };
    return { kind: "select", node: current.children[0]! };
  }
  const level = visible.filter((n) => n.depth === current.depth);
  const i = level.indexOf(current);
  const target = move === "prev" ? level[i - 1] : level[i + 1];
  return target ? { kind: "select", node: target } : null;
}
