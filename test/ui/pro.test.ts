// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { CODE_BLOCK_LANGUAGE, fileTitle } from "../../src/ui/codeblock";
import { MindMapSettingTab } from "../../src/ui/settings-tab";
import { NOTE_CHANGED } from "../../src/host";
import { MarkdownRenderChild, MarkdownView, Modal, Notice, Setting } from "../helpers/obsidian-fake";
import { center, fakeOf, flush, key, labels, makeWorld, modalButton, nodeEl, pointer } from "../helpers/app";
import { signKey } from "../helpers/keys";

function dblclick(view: Parameters<typeof nodeEl>[0], text: string): void {
  const el = nodeEl(view, text);
  const p = center(view, text);
  pointer(el, "pointerdown", p.x, p.y);
  pointer(el, "pointerup", p.x, p.y);
  pointer(el, "pointerdown", p.x, p.y);
  pointer(el, "pointerup", p.x, p.y);
}

function typeInto(input: HTMLInputElement, value: string, keyName = "Enter"): void {
  input.value = value;
  input.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true }));
}

describe("Pro: editing the note from the map", () => {
  it("double click → inline edit → Enter rewrites only that line", async () => {
    const w = await makeWorld(undefined, { pro: true });
    expect(w.plugin.isPro()).toBe(true);
    dblclick(w.view, "Docs");
    const input = w.view.canvas.el.querySelector<HTMLInputElement>(".mmp-inline-edit")!;
    expect(input.value).toBe("Docs");
    expect(input.style.getPropertyValue("--mmp-edit-left")).toMatch(/px$/);
    typeInto(input, "Docs and **guides**");
    await flush();
    expect(w.editor.value).toBe(
      "# Project\n\n## Goals\n- Ship v1\n\t- Parser\n\t- Layout\n- Docs and **guides**\n\n## Risks\n- Scanner\n- Paddle\n",
    );
    expect(labels(w.view)).toContain("Docs and guides");
    expect(w.view.canvas.selected()?.text).toBe("Docs and **guides**");
    expect(w.view.canvas.el.querySelector(".mmp-inline-edit")).toBeNull();
  });

  it("Escape cancels; blur saves; the synthetic root cannot be renamed", async () => {
    const w = await makeWorld("- a\n- b\n", { pro: true });
    dblclick(w.view, "a");
    typeInto(w.view.canvas.el.querySelector<HTMLInputElement>(".mmp-inline-edit")!, "zzz", "Escape");
    await flush();
    expect(w.editor.value).toBe("- a\n- b\n");
    dblclick(w.view, "b");
    const input = w.view.canvas.el.querySelector<HTMLInputElement>(".mmp-inline-edit")!;
    input.value = "B";
    input.dispatchEvent(new FocusEvent("blur"));
    await flush();
    expect(w.editor.value).toBe("- a\n- B\n");
    dblclick(w.view, "Project");
    expect(Notice.messages.at(-1)).toBe("The root shows the note's name. Rename the note to change it.");
  });

  it("drag and drop reparents, highlights targets, refuses invalid drops", async () => {
    const w = await makeWorld(undefined, { pro: true });
    const from = center(w.view, "Scanner");
    const to = center(w.view, "Docs");
    const el = nodeEl(w.view, "Scanner");
    pointer(el, "pointerdown", from.x, from.y);
    pointer(el, "pointermove", from.x + 20, from.y);
    expect(w.view.canvas.el.querySelector(".mmp-ghost")).not.toBeNull();
    pointer(el, "pointermove", to.x, to.y);
    expect(nodeEl(w.view, "Docs").classList.contains("is-drop-inside")).toBe(true);
    pointer(el, "pointerup", to.x, to.y);
    await flush();
    expect(w.editor.value).toBe("# Project\n\n## Goals\n- Ship v1\n\t- Parser\n\t- Layout\n- Docs\n\t- Scanner\n\n## Risks\n- Paddle\n");
    expect(w.view.canvas.el.querySelector(".mmp-ghost")).toBeNull();
    expect(w.view.canvas.selected()?.text).toBe("Scanner");
    // A heading cannot go under a list item: marked invalid, nothing changes on drop.
    const before = w.editor.value;
    const r = center(w.view, "Risks");
    const p = center(w.view, "Parser");
    const rEl = nodeEl(w.view, "Risks");
    pointer(rEl, "pointerdown", r.x, r.y);
    pointer(rEl, "pointermove", p.x, p.y);
    expect(nodeEl(w.view, "Parser").classList.contains("is-drop-invalid")).toBe(true);
    pointer(rEl, "pointerup", p.x, p.y);
    await flush();
    expect(w.editor.value).toBe(before);
    // Escape cancels a drag in progress.
    const d = center(w.view, "Docs");
    pointer(nodeEl(w.view, "Docs"), "pointerdown", d.x, d.y);
    pointer(nodeEl(w.view, "Docs"), "pointermove", d.x + 30, d.y + 30);
    key(w.view, "Escape");
    expect(w.view.canvas.el.querySelector(".mmp-ghost")).toBeNull();
  });

  it("Tab adds a child, Shift+Enter a sibling, and opens the editor on it", async () => {
    const w = await makeWorld("# R\n- a\n", { pro: true });
    key(w.view, "ArrowRight");
    key(w.view, "Tab");
    await flush();
    expect(w.editor.value).toBe("# R\n- a\n\t- New node\n");
    const input = w.view.canvas.el.querySelector<HTMLInputElement>(".mmp-inline-edit")!;
    typeInto(input, "child");
    await flush();
    expect(w.editor.value).toBe("# R\n- a\n\t- child\n");
    key(w.view, "Enter", { shiftKey: true });
    await flush();
    expect(w.editor.value).toBe("# R\n- a\n\t- child\n\t- New node\n");
  });

  it("refuses to write when the note changed underneath", async () => {
    const w = await makeWorld("- a\n- b\n", { pro: true });
    const tree = w.view.tree!;
    w.editor.value = "- a\n- b\n- c\n";
    const { renameNode } = await import("../../src/core/writer");
    expect(await w.view.apply(renameNode(tree, tree.nodes[1]!, "x"), tree)).toBe("changed");
    expect(Notice.messages.at(-1)).toBe(NOTE_CHANGED);
    expect(w.editor.value).toBe("- a\n- b\n- c\n");
  });

  it("a rename committed after the note changed is not written; the field reopens with the typed text", async () => {
    const w = await makeWorld("- a\n- b\n", { pro: true });
    dblclick(w.view, "b");
    const input = w.view.canvas.el.querySelector<HTMLInputElement>(".mmp-inline-edit")!;
    w.editor.replaceRange("- typed meanwhile\n", { line: 2, ch: 0 });
    await w.view.refresh(false);
    typeInto(input, "B");
    await flush();
    expect(w.editor.value).toBe("- a\n- b\n- typed meanwhile\n");
    expect(Notice.messages.at(-1)).toBe(NOTE_CHANGED);
    const again = w.view.canvas.el.querySelector<HTMLInputElement>(".mmp-inline-edit")!;
    expect(again.value).toBe("B");
    typeInto(again, "B");
    await flush();
    expect(w.editor.value).toBe("- a\n- B\n- typed meanwhile\n");
    // The item itself changed meanwhile: nothing is written and the field does not come back.
    dblclick(w.view, "a");
    const third = w.view.canvas.el.querySelector<HTMLInputElement>(".mmp-inline-edit")!;
    w.editor.setValue("- something else\n");
    await w.view.refresh(false);
    typeInto(third, "A");
    await flush();
    expect(Notice.messages.at(-1)).toBe(NOTE_CHANGED);
    expect(w.editor.value).toBe("- something else\n");
    expect(w.view.canvas.el.querySelector(".mmp-inline-edit")).toBeNull();
  });

  it("only the newest license check decides (fast typing)", async () => {
    const w = await makeWorld();
    const good = await signKey(w.keys);
    const first = w.plugin.setLicenseKey("MMP1.partial");
    const second = w.plugin.setLicenseKey(good);
    await Promise.all([first, second]);
    expect(w.plugin.isPro()).toBe(true);
  });

  it("asks before changing a closed note: cancel, change without undo, or open it and change (undo)", async () => {
    const w = await makeWorld("- a\n- b\n", { pro: true });
    (w.noteLeaf.view as unknown as { file: null }).file = null;
    const { renameNode } = await import("../../src/core/writer");
    let tree = w.view.tree!;
    let pending = w.view.apply(renameNode(tree, tree.nodes[2]!, "B"), tree);
    await flush();
    expect(Modal.last!.titleEl.textContent).toBe("Change a closed note?");
    modalButton("Cancel");
    expect(await pending).toBe("cancelled");
    expect(w.app.vault.files.get("Notes/Project.md")).toBe("- a\n- b\n");
    pending = w.view.apply(renameNode(tree, tree.nodes[2]!, "B"), tree);
    await flush();
    modalButton("Change without undo");
    expect(await pending).toBe("ok");
    expect(w.app.vault.files.get("Notes/Project.md")).toBe("- a\n- B\n");
    tree = w.view.tree!;
    pending = w.view.apply(renameNode(tree, tree.nodes[1]!, "A"), tree);
    await flush();
    modalButton("Open note and change");
    expect(await pending).toBe("ok");
    const opened = w.app.workspace.getLeavesOfType("markdown").find((l) => (l.view as MarkdownView).file?.path === "Notes/Project.md")!;
    expect((opened.view as MarkdownView).editor.value).toBe("- A\n- B\n");
    expect(w.app.vault.files.get("Notes/Project.md")).toBe("- A\n- B\n");
  });
});

describe("exports", () => {
  function stubCanvas() {
    const drawn: { w: string | null; h: string | null }[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
      drawn.push({ w: this.getAttribute("width"), h: this.getAttribute("height") });
      return { scale() {}, drawImage() {}, font: "", measureText: (t: string) => ({ width: t.length * 7 }) } as never;
    });
    HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) {
      cb({ arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer } as unknown as Blob);
    };
    URL.createObjectURL = () => "blob:mmp";
    URL.revokeObjectURL = () => {};
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    vi.stubGlobal("Image", FakeImage);
    return drawn;
  }

  it("Free: PNG at 1x; Pro: SVG and PNG at the chosen scale, saved as attachments", async () => {
    const drawn = stubCanvas();
    const free = await makeWorld();
    await free.view.exportAs("png");
    expect(Notice.messages.at(-1)).toBe("Saved attachments/Project mind map.png");
    expect(free.app.vault.files.get("attachments/Project mind map.png")).toBeInstanceOf(ArrayBuffer);
    const freeCanvas = drawn.at(-1)!;
    const pro = await makeWorld(undefined, { pro: true });
    await pro.view.exportAs("svg");
    const svg = String(pro.app.vault.files.get("attachments/Project mind map.svg"));
    expect(svg.startsWith("<svg xmlns=")).toBe(true);
    expect(svg).toContain("Ship v1");
    await pro.view.exportAs("png");
    const proCanvas = drawn.at(-1)!;
    expect(Number(proCanvas.w)).toBeCloseTo(Number(freeCanvas.w) * 2, -1);
    await pro.view.exportAs("png");
    expect(pro.app.vault.files.has("attachments/Project mind map 1.png")).toBe(true);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reports export failures", async () => {
    const w = await makeWorld();
    vi.stubGlobal(
      "Image",
      class {
        onerror: (() => void) | null = null;
        set src(_v: string) {
          setTimeout(() => this.onerror?.(), 0);
        }
      },
    );
    URL.createObjectURL = () => "blob:x";
    URL.revokeObjectURL = () => {};
    await w.view.exportAs("png");
    expect(Notice.messages.at(-1)).toBe("The map could not be drawn as an image.");
    vi.unstubAllGlobals();
  });
});

describe("code blocks and settings", () => {
  it("```mindmap renders a read-only map with Pro, a notice on Free", async () => {
    const free = await makeWorld();
    const handler = fakeOf(free.plugin).codeBlocks.get(CODE_BLOCK_LANGUAGE)!;
    const el = createDiv();
    const children: MarkdownRenderChild[] = [];
    handler("- a\n- b", el, { sourcePath: "Folder/Doc.md", addChild: (c: MarkdownRenderChild) => children.push(c) });
    expect(el.querySelector(".mmp-block-notice")!.textContent).toContain("Mind map code blocks is part of Mind Map Pro");
    expect(el.querySelector("pre")!.textContent).toBe("- a\n- b");
    const pro = await makeWorld(undefined, { pro: true });
    const el2 = createDiv();
    fakeOf(pro.plugin).codeBlocks.get(CODE_BLOCK_LANGUAGE)!("---\nmindmap-layout: tb\n---\n- a\n\t- [[b]]", el2, {
      sourcePath: "Folder/Doc.md",
      addChild: (c: MarkdownRenderChild) => {
        children.push(c);
        c.load();
      },
    });
    expect([...el2.querySelectorAll(".mmp-node text")].map((t) => t.textContent)).toEqual(["Doc", "a", "b"]);
    expect(el2.querySelector(".mmp-dir-tb")).not.toBeNull();
    const buttons = [...el2.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["Fit", "Expand all", "Collapse all"]);
    buttons[2]!.click();
    expect(el2.querySelectorAll(".mmp-node")).toHaveLength(2);
    buttons[1]!.click();
    buttons[0]!.click();
    const link = el2.querySelector("[data-link]")!;
    pointer(link, "pointerdown", 1, 1, { ctrl: true });
    pointer(link, "pointerup", 1, 1, { ctrl: true });
    expect(pro.app.workspace.links.at(-1)).toEqual(["b", "Folder/Doc.md", true]);
    expect(fileTitle("a/b/Note.MD")).toBe("Note");
    children.forEach((c) => c.unload());
  });

  it("settings tab: classic rows, declarative definitions, license activation", async () => {
    const w = await makeWorld();
    const tab = fakeOf(w.plugin).settingTabs[0] as unknown as MindMapSettingTab;
    tab.display();
    const names = Setting.all.map((s) => s.name);
    expect(names).toContain("Default layout");
    expect(names).toContain("License key");
    const defs = tab.getSettingDefinitions();
    expect(defs).toHaveLength(11);
    expect(tab.getControlValue("direction")).toBe("lr");
    await tab.setControlValue("direction", "tb");
    await flush();
    expect(w.view.canvas.view.direction).toBe("tb");
    expect((w.plugin as unknown as { data: { direction: string } }).data.direction).toBe("tb");
    const layout = Setting.all.find((s) => s.name === "Default layout")!;
    await (layout.controls[0] as unknown as { change: (v: string) => Promise<void> }).change("rl");
    expect(w.plugin.settings.direction).toBe("rl");
    const licenseRow = Setting.all.find((s) => s.name === "License key")!;
    const area = licenseRow.controls[0] as unknown as { change: (v: string) => Promise<void> };
    await area.change(await signKey(w.keys));
    expect(w.plugin.isPro()).toBe(true);
    expect(licenseRow.desc).toBe("Pro is active. Thank you for supporting Mind Map Pro.");
    await area.change("nonsense");
    expect(licenseRow.desc).toContain("does not look like");
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    for (const c of licenseRow.controls.slice(1)) (c as unknown as { click: () => void }).click();
    expect(open).toHaveBeenCalledTimes(2);
    const group = defs[10] as unknown as { items: { render: (s: unknown) => void }[] };
    const holder = new Setting(createDiv());
    group.items[0]!.render(holder);
    expect(holder.controls).toHaveLength(3);
    open.mockRestore();
  });

  it("commands work against the open view; migrated settings are saved once", async () => {
    const w = await makeWorld(undefined, { data: { layout: "down" } });
    expect(w.plugin.settings.direction).toBe("tb");
    expect((w.plugin as unknown as { data: { version: number } }).data.version).toBe(1);
    const ids = fakeOf(w.plugin).commands.map((c) => c.id);
    expect(ids).toEqual(["open", "open-in-tab", "fit", "expand-all", "collapse-all", "export-png", "export-svg", "toggle-pin"]);
    const run = (id: string) => fakeOf(w.plugin).commands.find((c) => c.id === id)!;
    expect(run("collapse-all").checkCallback!(true)).toBe(true);
    run("collapse-all").checkCallback!(false);
    expect(labels(w.view)).toEqual(["Project", "Goals", "Risks"]);
    run("expand-all").checkCallback!(false);
    run("fit").checkCallback!(false);
    run("toggle-pin").checkCallback!(false);
    expect(w.view.pinned).toBe(true);
    run("export-svg").checkCallback!(false);
    await flush();
    expect(Notice.messages.at(-1)).toContain("SVG export is part of Mind Map Pro");
    run("open").callback!();
    run("open-in-tab").callback!();
    await flush();
    expect(w.app.workspace.getLeavesOfType("mind-map-pro-view")).toHaveLength(2);
    fakeOf(w.plugin).ribbon[0]!.cb();
  });
});
