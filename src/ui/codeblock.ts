// ```mindmap code blocks (Pro): the block's own Markdown outline drawn as a read-only interactive map
// (pan, zoom, collapse). Options go in a frontmatter header inside the block (mindmap-layout, …).
import { MarkdownRenderChild } from "obsidian";
import { resolveOptions } from "../core/options";
import { parseNote } from "../core/parse";
import { type MindMapHost, mapDefaults } from "../host";
import { proNotice } from "../plan";
import { MapCanvas } from "./canvas";

export const CODE_BLOCK_LANGUAGE = "mindmap";

export function renderLockedBlock(source: string, el: HTMLElement): void {
  const box = el.createDiv({ cls: ["mind-map-pro", "mmp-block-locked"] });
  box.createDiv({ cls: "mmp-block-notice", text: proNotice("codeBlock") });
  box.createEl("pre", { text: source });
}

export class MindMapBlock extends MarkdownRenderChild {
  canvas: MapCanvas | null = null;

  constructor(
    el: HTMLElement,
    private readonly source: string,
    private readonly host: MindMapHost,
    private readonly title: string,
    private readonly sourcePath = "",
  ) {
    super(el);
  }

  override onload(): void {
    const s = this.host.settings;
    const wrap = this.containerEl.createDiv({ cls: ["mind-map-pro", "mmp-block"] });
    const tree = parseNote(this.source, { title: this.title || "Mind map", rootFromH1: s.rootFromH1 });
    const opts = resolveOptions(mapDefaults(s), tree.frontmatter, this.host.features().radial);
    const canvas = this.addChild(
      new MapCanvas(wrap, {
        canEdit: () => false,
        onLink: (target, internal, newLeaf) => {
          if (internal) void this.host.app.workspace.openLinkText(target, this.sourcePath, newLeaf);
        },
      }, { maxNodeWidth: s.maxNodeWidth, passive: true }),
    );
    this.canvas = canvas;
    canvas.setTree(tree, opts, { fresh: true });
    this.register(wrap.onNodeInserted(() => canvas.onResize()));
    const toolbar = wrap.createDiv({ cls: "mmp-block-toolbar" });
    const button = (label: string, cb: () => void) => {
      const b = toolbar.createEl("button", { text: label, attr: { "aria-label": label } });
      this.registerDomEvent(b, "click", cb);
    };
    button("Fit", () => canvas.fit());
    button("Expand all", () => canvas.expandAll());
    button("Collapse all", () => canvas.collapseAll());
  }
}

export function fileTitle(sourcePath: string): string {
  const name = sourcePath.split("/").pop() ?? "";
  return name.replace(/\.md$/i, "");
}
