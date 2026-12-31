// @vitest-environment jsdom
// End-to-end: install → free map → buy (key signed like the licensing server signs it) → activate offline →
// edit, reorder and export from the map → restart keeps Pro → a refunded key is disabled by a later release.
import { describe, expect, it } from "vitest";
import { bundledLicenseDeps } from "../src/license/verify";
import MindMapProPlugin from "../src/main";
import { VIEW_TYPE } from "../src/host";
import type { MindMapView } from "../src/ui/view";
import { center, flush, key, labels, makeWorld, nodeEl, pointer } from "./helpers/app";
import { signKey } from "./helpers/keys";

describe("main flow", () => {
  it("free → Pro → edit, move, export → restart → revoked", async () => {
    const w = await makeWorld();
    expect((w.plugin as unknown as { data: { version: number } }).data.version).toBe(1);
    expect(labels(w.view)).toEqual(["Project", "Goals", "Ship v1", "Parser", "Layout", "Docs", "Risks", "Scanner", "Paddle"]);

    // Free: dragging pans the map and never touches the note.
    const original = w.editor.value;
    const p0 = center(w.view, "Paddle");
    pointer(nodeEl(w.view, "Paddle"), "pointerdown", p0.x, p0.y);
    pointer(nodeEl(w.view, "Paddle"), "pointermove", p0.x, p0.y - 60);
    pointer(nodeEl(w.view, "Paddle"), "pointerup", p0.x, p0.y - 60);
    expect(w.editor.value).toBe(original);

    // Purchase: the Worker signs MMP1 keys with the same Ed25519 format; activation is offline.
    const key1 = await signKey(w.keys, { kid: "k_purchase_01", eh: "a1b2c3d4e5f60718" });
    const state = await w.plugin.setLicenseKey(`\n${key1}\n`);
    expect(state).toMatchObject({ pro: true, reason: "ok" });
    await flush();

    // Reorder: drag "Paddle" onto the top edge of "Scanner".
    const from = center(w.view, "Paddle");
    const scanner = w.view.canvas.boxOf(w.view.canvas.model!.visible.find((n) => n.text === "Scanner")!)!;
    const t = w.view.canvas.t;
    const toY = (scanner.y + scanner.h * 0.1) * t.k + t.y;
    const toX = (scanner.x + scanner.w / 2) * t.k + t.x;
    const el = nodeEl(w.view, "Paddle");
    pointer(el, "pointerdown", from.x, from.y);
    pointer(el, "pointermove", from.x, from.y - 10);
    pointer(el, "pointermove", toX, toY);
    expect(nodeEl(w.view, "Scanner").classList.contains("is-drop-before")).toBe(true);
    pointer(el, "pointerup", toX, toY);
    await flush();
    expect(w.editor.value).toBe("# Project\n\n## Goals\n- Ship v1\n\t- Parser\n\t- Layout\n- Docs\n\n## Risks\n- Paddle\n- Scanner\n");

    // Rename with F2 on the selected (moved) node.
    expect(w.view.canvas.selected()?.text).toBe("Paddle");
    key(w.view, "F2");
    const input = w.view.canvas.el.querySelector<HTMLInputElement>(".mmp-inline-edit")!;
    input.value = "Paddle approval";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await flush();
    expect(w.editor.value).toContain("- Paddle approval\n- Scanner\n");

    // Export SVG (Pro) into the vault.
    await w.view.exportAs("svg");
    expect(String(w.app.vault.files.get("attachments/Project mind map.svg"))).toContain("Paddle approval");

    // Restart: the key is stored in the plugin data and checked again offline.
    const data = (w.plugin as unknown as { data: { licenseKey: string } }).data;
    expect(data.licenseKey).toBe(key1);
    const again = new MindMapProPlugin(w.app as never, { id: "mind-map-pro", version: "1.0.0" } as never);
    (again as unknown as { data: unknown }).data = data;
    await again.onload();
    expect(again.isPro()).toBe(true);

    // A later release lists the refunded key id: Pro features turn off, the free map keeps working.
    bundledLicenseDeps.revoked = new Set(["k_purchase_01"]);
    const third = new MindMapProPlugin(w.app as never, { id: "mind-map-pro", version: "1.0.1" } as never);
    (third as unknown as { data: unknown }).data = data;
    await third.onload();
    expect(third.license.reason).toBe("revoked");
    expect(third.features().drag).toBe(false);
    bundledLicenseDeps.revoked = new Set();
    const views = w.app.workspace.getLeavesOfType(VIEW_TYPE).map((l) => l.view as unknown as MindMapView);
    expect(views.length).toBeGreaterThan(0);
  });
});
