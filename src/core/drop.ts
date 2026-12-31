// Where a dragged node would land: the node under the pointer and the zone within it. Along the sibling
// axis the outer 30 % mean "before"/"after", the middle means "inside" (become its last child).
import type { DropMode } from "./writer";
import type { Box, Direction } from "./types";

export interface DropHit {
  id: string;
  mode: DropMode;
}

export function dropAt(
  boxes: ReadonlyMap<string, Box>,
  x: number,
  y: number,
  direction: Direction,
  excluded: ReadonlySet<string>,
  rootId: string,
): DropHit | null {
  for (const [id, b] of boxes) {
    if (excluded.has(id)) continue;
    if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) continue;
    if (id === rootId) return { id, mode: "inside" };
    const f = direction === "tb" ? (x - b.x) / Math.max(1, b.w) : (y - b.y) / Math.max(1, b.h);
    return { id, mode: f < 0.3 ? "before" : f > 0.7 ? "after" : "inside" };
  }
  return null;
}
