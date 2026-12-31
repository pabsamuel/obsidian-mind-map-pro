// What the views need from the plugin (kept as an interface so views never import the plugin class).
import type { App } from "obsidian";
import type { MapOptions } from "./core/options";
import type { Features } from "./plan";
import type { MindMapSettings } from "./settings";

export interface MindMapHost {
  readonly app: App;
  settings: MindMapSettings;
  isPro(): boolean;
  features(): Features;
}

export function mapDefaults(s: MindMapSettings): MapOptions {
  return { direction: s.direction, expandLevel: s.expandLevel, spacing: s.spacing, colorMode: s.colorMode };
}

export const VIEW_TYPE = "mind-map-pro-view";
export const ICON = "git-fork";
export const MAX_NOTE_CHARS = 3_000_000;
export const SITE_URL = "https://atesensoftware.com/obsidian-mind-map/";

export const NOTE_CHANGED = "The note changed before the edit was saved. Nothing was written.";

export function editErrorMessage(reason: string): string {
  switch (reason) {
    case "synthetic_root":
      return "The root shows the note's name. Rename the note to change it.";
    case "root":
      return "The root can't be moved.";
    case "into_self":
      return "A node can't be moved into its own branch.";
    case "heading_under_list":
      return "Headings can't be placed under list items.";
    case "too_deep":
      return "That would need a heading level deeper than 6.";
    case "stale":
      return NOTE_CHANGED;
    case "truncated":
      return "This note is too large to edit from the map. Edit it in the note instead.";
    case "unsafe":
      return "This change can't be made safely from the map in this note's Markdown. Nothing was written.";
    default:
      return "Nothing changed.";
  }
}
