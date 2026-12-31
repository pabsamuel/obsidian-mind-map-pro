// Settings: one table of rows drives both the declarative API (Obsidian 1.13+, searchable) and the classic
// display() for older versions. The license key is checked on this device only.
import {
  type App,
  Notice,
  type Plugin,
  PluginSettingTab,
  Setting,
  type SettingDefinitionItem,
} from "obsidian";
import { MAX_EXPAND_LEVEL } from "../core/options";
import { SITE_URL } from "../host";
import { licenseMessage, type LicenseState } from "../license/verify";
import type { MindMapSettings } from "../settings";

export interface SettingsHost extends Plugin {
  settings: MindMapSettings;
  license: LicenseState;
  saveSettings(): Promise<void>;
  setLicenseKey(key: string): Promise<LicenseState>;
}

type Key = Exclude<keyof MindMapSettings, "version" | "licenseKey">;
type Row =
  | { name: string; desc?: string; key: Key; type: "toggle" }
  | { name: string; desc?: string; key: Key; type: "dropdown"; options: Record<string, string> }
  | { name: string; desc?: string; key: Key; type: "slider"; min: number; max: number; step: number };

export const ROWS: Row[] = [
  {
    name: "Default layout",
    desc: "Per note: add mindmap-layout to the frontmatter (lr, rl, tb or radial).",
    key: "direction",
    type: "dropdown",
    options: { lr: "Left to right", rl: "Right to left", tb: "Top to bottom", radial: "Radial (Pro)" },
  },
  {
    name: "Initial expand level",
    desc: "Levels shown when a note opens (0 for all). Per note: mindmap-expand.",
    key: "expandLevel",
    type: "slider",
    min: 0,
    max: MAX_EXPAND_LEVEL,
    step: 1,
  },
  { name: "Spacing", key: "spacing", type: "dropdown", options: { compact: "Compact", normal: "Normal", wide: "Wide" } },
  {
    name: "Colors",
    key: "colorMode",
    type: "dropdown",
    options: { branch: "By branch", depth: "By level", mono: "Single color" },
  },
  {
    name: "Open the mind map in",
    key: "openIn",
    type: "dropdown",
    options: { right: "Right sidebar", tab: "New tab", split: "Split pane" },
  },
  { name: "Click jumps to the line", desc: "Clicking a node moves the editor to its line.", key: "clickToJump", type: "toggle" },
  { name: "Highlight the current line's node", key: "followCursor", type: "toggle" },
  {
    name: "Use a single top heading as the root",
    desc: "Otherwise the note's name is the root.",
    key: "rootFromH1",
    type: "toggle",
  },
  {
    name: "Maximum node width",
    desc: "Longer labels wrap. Takes effect when the mind map is reopened.",
    key: "maxNodeWidth",
    type: "slider",
    min: 120,
    max: 600,
    step: 20,
  },
  { name: "PNG export scale", desc: "Scales above 1 need a license key.", key: "pngScale", type: "slider", min: 1, max: 4, step: 1 },
];

export class MindMapSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private readonly plugin: SettingsHost,
  ) {
    super(app, plugin);
  }

  override getControlValue(key: string): unknown {
    return (this.plugin.settings as unknown as Record<string, unknown>)[key];
  }

  override async setControlValue(key: string, value: unknown): Promise<void> {
    await this.set(key as Key, value);
  }

  private async set(key: Key, value: unknown): Promise<void> {
    (this.plugin.settings as unknown as Record<string, unknown>)[key] = value;
    await this.plugin.saveSettings();
  }

  /** Obsidian 1.13+: declarative, searchable settings. */
  override getSettingDefinitions(): SettingDefinitionItem[] {
    const controls = ROWS.map((r) => ({
      name: r.name,
      ...(r.desc ? { desc: r.desc } : {}),
      control:
        r.type === "toggle"
          ? { type: "toggle" as const, key: r.key }
          : r.type === "dropdown"
            ? { type: "dropdown" as const, key: r.key, options: r.options }
            : { type: "slider" as const, key: r.key, min: r.min, max: r.max, step: r.step },
    }));
    return [
      ...controls,
      { type: "group", heading: "License", items: [{ name: "License key", render: (s: Setting) => this.licenseRow(s) }] },
    ];
  }

  /** Obsidian before 1.13. */
  override display(): void {
    const { containerEl } = this;
    containerEl.empty();
    const s = this.plugin.settings as unknown as Record<string, unknown>;
    for (const r of ROWS) {
      const row = new Setting(containerEl).setName(r.name);
      if (r.desc) row.setDesc(r.desc);
      if (r.type === "toggle") row.addToggle((t) => t.setValue(s[r.key] === true).onChange((v) => this.set(r.key, v)));
      else if (r.type === "dropdown")
        row.addDropdown((d) => d.addOptions(r.options).setValue(String(s[r.key])).onChange((v) => this.set(r.key, v)));
      else
        row.addSlider((sl) =>
          sl.setLimits(r.min, r.max, r.step).setValue(Number(s[r.key])).onChange((v) => this.set(r.key, v)),
        );
    }
    new Setting(containerEl).setName("License").setHeading();
    this.licenseRow(new Setting(containerEl).setName("License key"));
  }

  licenseRow(row: Setting): void {
    row.setDesc(licenseMessage(this.plugin.license.reason));
    row.addTextArea((t) => {
      t.setPlaceholder("Paste your key").setValue(this.plugin.settings.licenseKey);
      t.inputEl.addClass("mind-map-pro-license");
      t.onChange(async (v) => {
        const state = await this.plugin.setLicenseKey(v);
        row.setDesc(licenseMessage(state.reason));
      });
    });
    row.addButton((b) =>
      b
        .setButtonText("Buy a license")
        .setCta()
        .onClick(() => {
          window.open(SITE_URL, "_blank");
        }),
    );
    row.addButton((b) =>
      b.setButtonText("Lost your key?").onClick(() => {
        window.open(new URL("#delivery", SITE_URL).toString(), "_blank");
        new Notice("Select your saved purchase or import your recovery file. Contact support if you need help with an older key.");
      }),
    );
  }
}
