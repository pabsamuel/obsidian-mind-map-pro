import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, migrateSettings, SETTINGS_VERSION } from "../src/settings";

describe("settings migration", () => {
  it("nothing saved → defaults (changed, so they get written once)", () => {
    for (const raw of [undefined, null, "x", 42, []]) {
      const r = migrateSettings(raw);
      expect(r.settings).toEqual(DEFAULT_SETTINGS);
      expect(r.changed).toBe(true);
    }
  });

  it("current settings round-trip unchanged", () => {
    const saved = { ...DEFAULT_SETTINGS, licenseKey: "MMP1.a.b", direction: "tb" as const, pngScale: 3 };
    expect(migrateSettings(JSON.parse(JSON.stringify(saved)))).toEqual({ settings: saved, changed: false });
  });

  it("0.x beta names and values are mapped to the current schema", () => {
    const r = migrateSettings({ layout: "down", initialExpandLevel: 2, license: " MMP1.x.y ", colorBy: "level", nodeMaxWidth: 300, extra: 1 });
    expect(r.settings).toMatchObject({
      version: SETTINGS_VERSION,
      direction: "tb",
      expandLevel: 2,
      licenseKey: "MMP1.x.y",
      colorMode: "depth",
      maxNodeWidth: 300,
    });
    expect(r.settings).not.toHaveProperty("extra");
    expect(migrateSettings({ defaultLayout: "right" }).settings.direction).toBe("lr");
    expect(migrateSettings({ layout: "rl", direction: "tb" }).settings.direction).toBe("tb");
  });

  it("invalid or out-of-range values fall back to defaults; newer keys are not renamed", () => {
    const r = migrateSettings({
      version: 1,
      direction: "spiral",
      expandLevel: 99,
      spacing: 3,
      colorMode: "rainbow",
      openIn: "window",
      clickToJump: "yes",
      followCursor: null,
      rootFromH1: false,
      maxNodeWidth: 50,
      pngScale: 2.5,
      licenseKey: 7,
      layout: "tb",
    });
    expect(r.settings).toEqual({ ...DEFAULT_SETTINGS, rootFromH1: false });
    expect(migrateSettings({ licenseKey: "x".repeat(5000) }).settings.licenseKey).toHaveLength(4000);
  });
});

describe("edit error messages", () => {
  it("has a message for every writer refusal", async () => {
    const { editErrorMessage } = await import("../src/host");
    for (const r of ["synthetic_root", "root", "into_self", "heading_under_list", "too_deep", "other"])
      expect(editErrorMessage(r).length).toBeGreaterThan(5);
  });
});
