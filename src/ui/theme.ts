// Resolve the current Obsidian theme (CSS variables, light or dark) into concrete colours for exports.
import { PALETTE_VARS } from "../core/colors";
import type { ExportTheme } from "../core/export-svg";
import type { LabelMetrics } from "../core/label";

const FALLBACK = {
  background: "#ffffff",
  text: "#222222",
  muted: "#8a8a8a",
  nodeFill: "#ffffff",
  rootFill: "#7c3aed",
  rootText: "#ffffff",
  link: "#7c3aed",
  mark: "#b8860b",
  palette: ["#086ddd", "#ec7500", "#08b94e", "#7852ee", "#e93147", "#00bfbc", "#e0ac00", "#d53984"],
};

export function resolveTheme(host: HTMLElement, fontSize: number, m: LabelMetrics): ExportTheme {
  const probe = host.createDiv({ cls: "mmp-probe" });
  const color = (cssVar: string, fallback: string): string => {
    probe.setCssProps({ "--mmp-probe": `var(${cssVar})` });
    const v = host.win.getComputedStyle(probe).color;
    return v && !v.includes("var(") ? v : fallback;
  };
  try {
    const style = host.win.getComputedStyle(host);
    return {
      background: color("--background-primary", FALLBACK.background),
      text: color("--text-normal", FALLBACK.text),
      muted: color("--text-faint", FALLBACK.muted),
      nodeFill: color("--background-primary", FALLBACK.nodeFill),
      rootFill: color("--interactive-accent", FALLBACK.rootFill),
      rootText: color("--text-on-accent", FALLBACK.rootText),
      link: color("--text-accent", FALLBACK.link),
      mark: color("--color-yellow", FALLBACK.mark),
      palette: PALETTE_VARS.map((v, i) => color(v, FALLBACK.palette[i]!)),
      fontFamily: style.fontFamily || "sans-serif",
      monoFamily: style.getPropertyValue("--font-monospace").trim() || "monospace",
      fontSize,
      lineHeight: m.lineHeight,
      padX: m.padX,
      padY: m.padY,
    };
  } finally {
    probe.detach();
  }
}
