// Per-note options from frontmatter, merged over the plugin defaults:
//   mindmap-layout: lr | rl | tb | radial     mindmap-expand: 0..9 (0 = everything)
//   mindmap-spacing: compact | normal | wide  mindmap-color: depth | branch | mono
import type { ColorMode, Direction, Spacing } from "./types";
import { hasOwn } from "./own";

export interface MapOptions {
  direction: Direction;
  expandLevel: number;
  spacing: Spacing;
  colorMode: ColorMode;
}

export const DIRECTIONS: readonly Direction[] = ["lr", "rl", "tb", "radial"];
export const SPACINGS: readonly Spacing[] = ["compact", "normal", "wide"];
export const COLOR_MODES: readonly ColorMode[] = ["depth", "branch", "mono"];
export const MAX_EXPAND_LEVEL = 9;

const pick = <T extends string>(allowed: readonly T[], v: string | undefined): T | undefined => {
  const s = v?.trim().toLowerCase();
  return allowed.find((a) => a === s);
};

export interface ResolvedOptions extends MapOptions {
  /** Frontmatter asked for a layout this license does not include (shown as a notice). */
  downgraded: boolean;
  /** Keys present in the frontmatter that had invalid values. */
  invalid: string[];
}

export function resolveOptions(
  defaults: MapOptions,
  frontmatter: Record<string, string>,
  radialAllowed: boolean,
): ResolvedOptions {
  const invalid: string[] = [];
  const read = <T extends string>(key: string, allowed: readonly T[]): T | undefined => {
    if (!hasOwn(frontmatter, key)) return undefined;
    const v = pick(allowed, frontmatter[key]);
    if (!v) invalid.push(key);
    return v;
  };
  let direction = read("mindmap-layout", DIRECTIONS) ?? defaults.direction;
  let downgraded = false;
  if (direction === "radial" && !radialAllowed) {
    direction = "lr";
    downgraded = true;
  }
  let expandLevel = defaults.expandLevel;
  if (hasOwn(frontmatter, "mindmap-expand")) {
    const raw = frontmatter["mindmap-expand"]!.trim();
    const n = /^\d{1,2}$/.test(raw) ? Number(raw) : Number.NaN;
    if (Number.isInteger(n) && n >= 0 && n <= MAX_EXPAND_LEVEL) expandLevel = n;
    else invalid.push("mindmap-expand");
  }
  return {
    direction,
    expandLevel,
    spacing: read("mindmap-spacing", SPACINGS) ?? defaults.spacing,
    colorMode: read("mindmap-color", COLOR_MODES) ?? defaults.colorMode,
    downgraded,
    invalid,
  };
}

/** Gaps in pixels between siblings and between levels. */
export function spacingGaps(spacing: Spacing): { sibling: number; level: number } {
  if (spacing === "compact") return { sibling: 6, level: 28 };
  if (spacing === "wide") return { sibling: 20, level: 72 };
  return { sibling: 12, level: 48 };
}
