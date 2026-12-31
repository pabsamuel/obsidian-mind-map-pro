// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Menu, Notice, TFile } from "../helpers/obsidian-fake";
import { actionsOf, center, click, flush, key, labels, makeWorld, NOTE, nodeEl, pointer } from "../helpers/app";

afterEach(() => {
  vi.useRealTimers();
});

describe("mind map view (Free)", () => {
  it("renders the active note, theme classes and links", async () => {
    const w = await makeWorld();
    expect(labels(w.view)).toEqual(["Project", "Goals", "Ship v1", "Parser", "Layout", "Docs", "Risks", "Scanner", "Paddle"]);
    expect(w.view.getDisplayText()).toBe("Mind map: Project");
    expect(w.view.getState()).toEqual({ file: "Notes/Project.md", pinned: false });
    expect(w.view.canvas.el.querySelectorAll(".mmp-edge")).toHaveLength(8);
    expect(nodeEl(w.view, "Project").classList.contains("mmp-root")).toBe(true);
    expect(nodeEl(w.view, "Goals").classList.contains("mmp-c0")).toBe(true);
    expect(nodeEl(w.view, "Risks").classList.contains("mmp-c1")).toBe(true);
    expect(w.view.canvas.el.classList.contains("mmp-dir-lr")).toBe(true);
    expect(w.view.contentEl.querySelector(".mmp-status")!.classList.contains("is-empty")).toBe(true);
  });

  it("re-renders as you type and keeps collapse state", async () => {
    vi.useFakeTimers();
    const w = await makeWorld();
    const goals = w.view.canvas.model!.visible.find((n) => n.text === "Goals")!;
    w.view.canvas.toggleNode(goals);
    expect(labels(w.view)).not.toContain("Ship v1");
    w.editor.replaceRange("- Budget\n", { line: 11, ch: 0 });
    await vi.advanceTimersByTimeAsync(200);
    expect(labels(w.view)).toContain("Budget");
    expect(labels(w.view)).not.toContain("Ship v1");
  });

  it("click selects and moves the editor cursor; Enter focuses the editor", async () => {
    const w = await makeWorld();
    click(w.view, "Docs");
    await flush();
    expect(nodeEl(w.view, "Docs").classList.contains("is-selected")).toBe(true);
    expect(w.editor.cursor.line).toBe(6);
    expect(w.editor.focused).toBe(false);
    key(w.view, "ArrowUp");
    expect(nodeEl(w.view, "Ship v1").classList.contains("is-selected")).toBe(true);
    key(w.view, "Enter");
    await flush();
    expect(w.editor.cursor.line).toBe(3);
    expect(w.editor.focused).toBe(true);
    pointer(w.view.canvas.svg, "pointerdown", 790, 590);
    pointer(w.view.canvas.svg, "pointerup", 790, 590);
    expect(w.view.canvas.el.querySelector(".is-selected")).toBeNull();
  });

  it("keyboard: arrows, space collapses, zoom keys, fit, escape", async () => {
    const w = await makeWorld();
    key(w.view, "ArrowRight");
    expect(w.view.canvas.selected()?.text).toBe("Goals");
    key(w.view, "ArrowRight");
    expect(w.view.canvas.selected()?.text).toBe("Ship v1");
    key(w.view, " ");
    expect(labels(w.view)).not.toContain("Parser");
    key(w.view, "ArrowRight");
    expect(labels(w.view)).toContain("Parser");
    const k = w.view.canvas.t.k;
    key(w.view, "+");
    expect(w.view.canvas.t.k).toBeGreaterThan(k);
    key(w.view, "-");
    key(w.view, "0");
    expect(w.view.canvas.t.k).toBeCloseTo(k, 6);
    key(w.view, "Escape");
    expect(w.view.canvas.selected()).toBeNull();
    key(w.view, "q");
  });

  it("Pro actions explain themselves on Free: edit, add, drag (pans instead), SVG, radial", async () => {
    const w = await makeWorld("---\nmindmap-layout: radial\n---\n- a\n- b\n");
    expect(w.view.contentEl.querySelector(".mmp-status")!.textContent).toContain("Radial layout is part of Mind Map Pro");
    expect(w.view.canvas.view.direction).toBe("lr");
    key(w.view, "ArrowRight");
    key(w.view, "F2");
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    w.view.canvas.el.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    key(w.view, "Enter", { shiftKey: true });
    expect(Notice.messages).toEqual([
      "Editing node text from the map is part of Mind Map Pro. Add a license key in the plugin settings.",
      "Adding nodes from the map is part of Mind Map Pro. Add a license key in the plugin settings.",
    ]);
    const t0 = { ...w.view.canvas.t };
    const p = center(w.view, "a");
    pointer(nodeEl(w.view, "a"), "pointerdown", p.x, p.y);
    pointer(nodeEl(w.view, "a"), "pointermove", p.x + 40, p.y + 30);
    pointer(nodeEl(w.view, "a"), "pointerup", p.x + 40, p.y + 30);
    expect(w.view.canvas.t.x).toBe(t0.x + 40);
    expect(w.editor.value).toBe("---\nmindmap-layout: radial\n---\n- a\n- b\n");
    expect(Notice.messages.at(-1)).toBe(
      "Drag and drop to reorder and reparent is part of Mind Map Pro. Add a license key in the plugin settings.",
    );
    pointer(nodeEl(w.view, "a"), "pointerdown", p.x, p.y);
    pointer(nodeEl(w.view, "a"), "pointermove", p.x + 40, p.y + 30);
    pointer(nodeEl(w.view, "a"), "pointerup", p.x + 40, p.y + 30);
    expect(Notice.messages.filter((m) => m.startsWith("Drag and drop"))).toHaveLength(1);
    await w.view.exportAs("svg");
    expect(Notice.messages.at(-1)).toContain("SVG export is part of Mind Map Pro");
  });

  it("follows the active note unless pinned; handles rename and delete", async () => {
    const w = await makeWorld();
    const other = w.app.vault.add("Other.md", "- x\n- y\n");
    const leaf2 = w.app.workspace.getLeaf();
    await leaf2.openFile(other);
    await flush();
    expect(labels(w.view)).toEqual(["Other", "x", "y"]);
    w.view.togglePin();
    await w.app.workspace.getLeaf().openFile(w.app.vault.getFileByPath("Notes/Project.md")!);
    await flush();
    expect(labels(w.view)[0]).toBe("Other");
    const renamed = new TFile("Renamed.md");
    w.app.vault.trigger("rename", renamed, "Other.md");
    expect(w.view.file?.path).toBe("Renamed.md");
    w.app.vault.trigger("delete", renamed);
    await flush();
    expect(w.view.contentEl.querySelector(".mmp-status")!.textContent).toBe("Open a Markdown note to see its mind map.");
    expect(w.app.workspace.saveLayoutCalls).toBe(1);
  });

  it("restores state, reports truncation, empty notes and invalid frontmatter", async () => {
    const big = Array.from({ length: 5100 }, (_, i) => `- n${i}`).join("\n");
    const w = await makeWorld(`---\nmindmap-expand: lots\n---\n${big}`);
    expect(w.view.contentEl.querySelector(".mmp-status")!.textContent).toBe(
      "Showing the first 5000 items; editing from the map is off for this note. Ignored invalid frontmatter: mindmap-expand.",
    );
    const w2 = await makeWorld("just text\n");
    expect(w2.view.contentEl.querySelector(".mmp-status")!.textContent).toBe("Add headings or list items to grow the map.");
    const f = w2.app.vault.add("Third.md", "- z\n");
    await w2.view.setState({ file: f.path, pinned: true }, { history: false });
    expect(w2.view.pinned).toBe(true);
    expect(labels(w2.view)).toEqual(["Third", "z"]);
  });

  it("context menu and header actions", async () => {
    const w = await makeWorld();
    const target = nodeEl(w.view, "Goals");
    target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 5, clientY: 5 }));
    const menu = Menu.last!;
    expect(menu.items.map((i) => i.title)).toEqual([
      "Open in editor",
      "Edit text",
      "Add child",
      "Add sibling",
      "Collapse",
      "Expand all",
      "Collapse all",
      "Fit to view",
      "Export as PNG",
      "Export as SVG",
    ]);
    menu.item("Collapse").click();
    expect(labels(w.view)).not.toContain("Ship v1");
    menu.item("Expand all").click();
    expect(labels(w.view)).toContain("Ship v1");
    menu.item("Collapse all").click();
    expect(labels(w.view)).toEqual(["Project", "Goals", "Risks"]);
    menu.item("Open in editor").click();
    await flush();
    expect(w.editor.cursor.line).toBe(2);
    expect(actionsOf(w.view).map((a) => a.title)).toEqual(["Fit to view", "Export", "Pin to this note"]);
    actionsOf(w.view)[1]!.cb(new MouseEvent("click"));
    expect(Menu.last!.items.map((i) => i.title)).toEqual(["Export as PNG", "Export as SVG"]);
    actionsOf(w.view)[0]!.cb(new MouseEvent("click"));
  });

  it("wheel pans, ctrl+wheel zooms around the pointer", async () => {
    const w = await makeWorld();
    const t0 = { ...w.view.canvas.t };
    w.view.canvas.el.dispatchEvent(new WheelEvent("wheel", { deltaX: 10, deltaY: 20, bubbles: true, cancelable: true }));
    expect(w.view.canvas.t).toEqual({ ...t0, x: t0.x - 10, y: t0.y - 20 });
    w.view.canvas.el.dispatchEvent(new WheelEvent("wheel", { deltaY: 30, shiftKey: true, bubbles: true, cancelable: true }));
    expect(w.view.canvas.t.x).toBe(t0.x - 40);
    w.view.canvas.el.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, clientX: 100, clientY: 100, bubbles: true, cancelable: true }));
    expect(w.view.canvas.t.k).toBeGreaterThan(t0.k);
  });

  it("ctrl-click on a link opens it; touch pinch zooms; toggle dot collapses", async () => {
    const w = await makeWorld("- see [[Other note|other]] now\n\t- child\n");
    const span = w.view.canvas.el.querySelector("[data-link]")!;
    pointer(span, "pointerdown", 50, 50, { ctrl: true });
    pointer(span, "pointerup", 50, 50, { ctrl: true });
    expect(w.app.workspace.links).toEqual([["Other note", "Notes/Project.md", true]]);
    const dot = nodeEl(w.view, "see [[Other note|other]] now").querySelector(".mmp-toggle")!;
    pointer(dot, "pointerdown", 10, 10);
    pointer(dot, "pointerup", 10, 10);
    expect(labels(w.view)).not.toContain("child");
    const k = w.view.canvas.t.k;
    const svg = w.view.canvas.svg;
    pointer(svg, "pointerdown", 100, 100, { id: 1, kind: "touch" });
    pointer(svg, "pointerdown", 200, 100, { id: 2, kind: "touch" });
    pointer(svg, "pointermove", 300, 100, { id: 2, kind: "touch" });
    pointer(svg, "pointerup", 300, 100, { id: 2, kind: "touch" });
    pointer(svg, "pointerup", 100, 100, { id: 1, kind: "touch" });
    expect(w.view.canvas.t.k).toBeCloseTo(k * 2, 6);
    expect(NOTE.length).toBeGreaterThan(0);
  });
});
