// Mind Map Pro: a live, interactive mind map of the active note's headings and lists.
import { MarkdownView, Plugin, type WorkspaceLeaf } from "obsidian";
import { ICON, type MindMapHost, VIEW_TYPE } from "./host";
import { checkLicense, type LicenseState } from "./license/verify";
import { features, type Features } from "./plan";
import { DEFAULT_SETTINGS, migrateSettings, type MindMapSettings } from "./settings";
import { CODE_BLOCK_LANGUAGE, fileTitle, MindMapBlock, renderLockedBlock } from "./ui/codeblock";
import { MindMapSettingTab } from "./ui/settings-tab";
import { MindMapView } from "./ui/view";

export default class MindMapProPlugin extends Plugin implements MindMapHost {
  override settings: MindMapSettings = { ...DEFAULT_SETTINGS };
  license: LicenseState = { pro: false, reason: "empty" };

  override async onload(): Promise<void> {
    await this.loadSettings();
    this.license = await checkLicense(this.settings.licenseKey, new Date());
    this.registerView(VIEW_TYPE, (leaf) => new MindMapView(leaf, this));
    this.addRibbonIcon(ICON, "Open mind map", () => void this.openView());
    this.addCommand({ id: "open", name: "Open mind map", callback: () => void this.openView() });
    this.addCommand({ id: "open-in-tab", name: "Open mind map in a new tab", callback: () => void this.openView("tab") });
    this.addViewCommand("fit", "Fit mind map to view", (v) => v.canvas.fit());
    this.addViewCommand("expand-all", "Expand all nodes", (v) => v.canvas.expandAll());
    this.addViewCommand("collapse-all", "Collapse all nodes", (v) => v.canvas.collapseAll());
    this.addViewCommand("export-png", "Export mind map as PNG", (v) => void v.exportAs("png"));
    this.addViewCommand("export-svg", "Export mind map as SVG", (v) => void v.exportAs("svg"));
    this.addViewCommand("toggle-pin", "Pin or unpin mind map to the current note", (v) => v.togglePin());
    this.registerMarkdownCodeBlockProcessor(CODE_BLOCK_LANGUAGE, (source, el, ctx) => {
      if (!this.features().codeBlock) renderLockedBlock(source, el);
      else ctx.addChild(new MindMapBlock(el, source, this, fileTitle(ctx.sourcePath), ctx.sourcePath));
    });
    this.addSettingTab(new MindMapSettingTab(this.app, this));
  }

  isPro(): boolean {
    return this.license.pro;
  }

  features(): Features {
    return features(this.license.pro);
  }

  async loadSettings(): Promise<void> {
    const { settings, changed } = migrateSettings(await this.loadData());
    this.settings = settings;
    if (changed) await this.saveData(this.settings);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    for (const v of this.views()) void v.refresh(true);
  }

  private licenseSeq = 0;

  async setLicenseKey(key: string): Promise<LicenseState> {
    this.settings.licenseKey = key.trim();
    const seq = ++this.licenseSeq;
    const state = await checkLicense(this.settings.licenseKey, new Date());
    // Typing fires several checks; only the newest one may decide the state.
    if (seq !== this.licenseSeq) return state;
    this.license = state;
    await this.saveData(this.settings);
    for (const v of this.views()) void v.refresh(true);
    return this.license;
  }

  private views(): MindMapView[] {
    return this.app.workspace
      .getLeavesOfType(VIEW_TYPE)
      .map((l) => l.view)
      .filter((v): v is MindMapView => v instanceof MindMapView);
  }

  private addViewCommand(id: string, name: string, run: (v: MindMapView) => void): void {
    this.addCommand({
      id,
      name,
      checkCallback: (checking) => {
        const view = this.app.workspace.getActiveViewOfType(MindMapView) ?? this.views()[0];
        if (!view) return false;
        if (!checking) run(view);
        return true;
      },
    });
  }

  /** Show the mind map for the active note: reuse an open one, else open per the "open in" setting. */
  async openView(where?: "tab"): Promise<void> {
    const ws = this.app.workspace;
    const file = ws.getActiveViewOfType(MarkdownView)?.file ?? null;
    let leaf: WorkspaceLeaf | null = where ? null : (ws.getLeavesOfType(VIEW_TYPE)[0] ?? null);
    if (!leaf) {
      const mode = where ?? this.settings.openIn;
      leaf = mode === "right" ? ws.getRightLeaf(false) : mode === "split" ? ws.getLeaf("split") : ws.getLeaf("tab");
    }
    if (!leaf) return;
    await leaf.setViewState({ type: VIEW_TYPE, active: true, state: file ? { file: file.path } : {} });
    await ws.revealLeaf(leaf);
  }
}
