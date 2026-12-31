// Free vs Pro. Free: the full live map (sync, collapse, zoom, fit, keyboard, jump to line, colours, PNG at
// 1x, per-note options, mobile). Pro adds editing the note from the map, extra layouts and exports.

export interface Features {
  edit: boolean;
  drag: boolean;
  insert: boolean;
  svg: boolean;
  hiResPng: boolean;
  radial: boolean;
  codeBlock: boolean;
}

export type ProFeature = keyof Features;

export function features(pro: boolean): Features {
  return { edit: pro, drag: pro, insert: pro, svg: pro, hiResPng: pro, radial: pro, codeBlock: pro };
}

export const PRO_FEATURE_LABELS: Record<ProFeature, string> = {
  edit: "Editing node text from the map",
  drag: "Drag and drop to reorder and reparent",
  insert: "Adding nodes from the map",
  svg: "SVG export",
  hiResPng: "High-resolution PNG export",
  radial: "Radial layout",
  codeBlock: "Mind map code blocks",
};

export function proNotice(feature: ProFeature): string {
  return `${PRO_FEATURE_LABELS[feature]} is part of Mind Map Pro. Add a license key in the plugin settings.`;
}
