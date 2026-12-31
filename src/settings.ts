// Plugin settings: defaults, validation and migration of older saved data (pure; saved with saveData()).
import { COLOR_MODES, DIRECTIONS, MAX_EXPAND_LEVEL, SPACINGS } from "./core/options";
import { hasOwn } from "./core/own";
import type { ColorMode, Direction, Spacing } from "./core/types";

export const SETTINGS_VERSION = 1;

export type OpenIn = "right" | "tab" | "split";
export const OPEN_IN: readonly OpenIn[] = ["right", "tab", "split"];

export interface MindMapSettings {
  version: number;
  licenseKey: string;
  direction: Direction;
  expandLevel: number;
  spacing: Spacing;
  colorMode: ColorMode;
  openIn: OpenIn;
  /** Clicking a node moves the editor cursor to its line. */
  clickToJump: boolean;
  /** Highlight the node under the editor cursor. */
  followCursor: boolean;
  /** Use a single top-level H1 as the root node. */
  rootFromH1: boolean;
  /** Wrap labels wider than this (px). */
  maxNodeWidth: number;
  /** PNG export scale (above 1 needs Pro). */
  pngScale: number;
}

export const DEFAULT_SETTINGS: MindMapSettings = {
  version: SETTINGS_VERSION,
  licenseKey: "",
  direction: "lr",
  expandLevel: 0,
  spacing: "normal",
  colorMode: "branch",
  openIn: "right",
  clickToJump: true,
  followCursor: true,
  rootFromH1: true,
  maxNodeWidth: 260,
  pngScale: 2,
};

const oneOf = <T extends string>(allowed: readonly T[], v: unknown, d: T): T =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : d;
const bool = (v: unknown, d: boolean): boolean => (typeof v === "boolean" ? v : d);
const int = (v: unknown, min: number, max: number, d: number): number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : d;

/** 0.x beta builds (BRAT testers) saved these names; mapped to the current ones. */
const LEGACY_KEYS: Record<string, keyof MindMapSettings> = {
  layout: "direction",
  defaultLayout: "direction",
  initialExpandLevel: "expandLevel",
  license: "licenseKey",
  colorBy: "colorMode",
  nodeMaxWidth: "maxNodeWidth",
};

/** Turn whatever was saved (nothing, older versions, hand-edited JSON) into valid current settings. */
export function migrateSettings(raw: unknown): { settings: MindMapSettings; changed: boolean } {
  const src: Record<string, unknown> =
    typeof raw === "object" && raw !== null && !Array.isArray(raw) ? { ...(raw as Record<string, unknown>) } : {};
  const version = typeof src.version === "number" ? src.version : 0;
  if (version < 1) {
    for (const [old, cur] of Object.entries(LEGACY_KEYS))
      if (hasOwn(src, old) && !hasOwn(src, cur)) src[cur] = src[old];
    if (src.colorMode === "level") src.colorMode = "depth";
    if (src.direction === "right") src.direction = "lr";
    if (src.direction === "down") src.direction = "tb";
  }
  const d = DEFAULT_SETTINGS;
  const settings: MindMapSettings = {
    version: SETTINGS_VERSION,
    licenseKey: typeof src.licenseKey === "string" ? src.licenseKey.trim().slice(0, 4000) : d.licenseKey,
    direction: oneOf(DIRECTIONS, src.direction, d.direction),
    expandLevel: int(src.expandLevel, 0, MAX_EXPAND_LEVEL, d.expandLevel),
    spacing: oneOf(SPACINGS, src.spacing, d.spacing),
    colorMode: oneOf(COLOR_MODES, src.colorMode, d.colorMode),
    openIn: oneOf(OPEN_IN, src.openIn, d.openIn),
    clickToJump: bool(src.clickToJump, d.clickToJump),
    followCursor: bool(src.followCursor, d.followCursor),
    rootFromH1: bool(src.rootFromH1, d.rootFromH1),
    maxNodeWidth: int(src.maxNodeWidth, 120, 600, d.maxNodeWidth),
    pngScale: int(src.pngScale, 1, 4, d.pngScale),
  };
  const changed = JSON.stringify(settings) !== JSON.stringify(raw);
  return { settings, changed };
}
