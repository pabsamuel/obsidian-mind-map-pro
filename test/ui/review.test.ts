// @vitest-environment jsdom
// The independent review's UI reproductions (docs/03 §11), driven through the real view, drag, menu,
// pointer and bridge code.
import { afterEach, describe, expect, it, vi } from "vitest";
import { renameNode } from "../../src/core/writer";
import { NOTE_CHANGED } from "../../src/host";
import { CODE_BLOCK_LANGUAGE } from "../../src/ui/codeblock";
import { type MarkdownRenderChild, type MarkdownView, Menu, Modal, Notice } from "../helpers/obsidian-fake";
import { center, click, fakeOf, flush, key, labels, makeWorld, nodeEl, pointer } from "../helpers/app";

afterEach(() => {
  vi.useRealTimers();
});

const NOTE = "# Root\n## Alpha\nImportant paragraph the user wrote\n### Deep\nDeep body\n## Beta\nBeta body\n";

describe("review 1: gestures keep the map they started on", () => {
  it("a drag during which the note changed writes nothing (the paragraph above survives)", async () => {
    const w = await makeWorld(NOTE, { pro: true });
    const from = center(w.view, "Deep");
    const el = nodeEl(w.view, "Deep");
    pointer(el, "pointerdown", from.x, from.y);
    pointer(el, "pointermove", from.x + 20, from.y);
    const to = center(w.view, "Beta");
    pointer(el, "pointermove", to.x, to.y);
    w.editor.replaceRange("New line typed\n", { line: 1, ch: 0 });
    await w.view.refresh(false);
    pointer(w.view.canvas.svg, "pointerup", to.x, to.y);
    await flush();
    expect(w.editor.value).toBe(NOTE.replace("# Root\n", "# Root\nNew line typed\n"));
    expect(Notice.messages.at(-1)).toBe(NOTE_CHANGED);
  });

  it("a drop target from a map redrawn during the drag is refused too", async () => {
    const w = await makeWorld(NOTE, { pro: true });
    const from = center(w.view, "Deep");
    pointer(nodeEl(w.view, "Deep"), "pointerdown", from.x, from.y);
    pointer(w.view.canvas.svg, "pointermove", from.x + 20, from.y);
    w.editor.replaceRange("- added\n", { line: 1, ch: 0 });
    await w.view.refresh(false);
    const to = center(w.view, "Beta");
    pointer(w.view.canvas.svg, "pointermove", to.x, to.y);
    expect(nodeEl(w.view, "Beta").classList.contains("is-drop-invalid")).toBe(true);
    pointer(w.view.canvas.svg, "pointerup", to.x, to.y);
    await flush();
    expect(w.editor.value).toBe(NOTE.replace("# Root\n", "# Root\n- added\n"));
    expect(Notice.messages.at(-1)).toBe(NOTE_CHANGED);
  });

  it("a menu action clicked after the note changed writes nothing (the frontmatter stays intact)", async () => {
    const text = "---\na: 1\n---\n- x\n";
    const w = await makeWorld(text, { pro: true });
    nodeEl(w.view, "Project").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 5, clientY: 5 }));
    const menu = Menu.last!;
    w.editor.replaceRange("updated: 2026-10-04\n", { line: 2, ch: 0 });
    await w.view.refresh(false);
    menu.item("Add child").click();
    await flush();
    expect(w.editor.value).toBe("---\na: 1\nupdated: 2026-10-04\n---\n- x\n");
    expect(Notice.messages.at(-1)).toBe(NOTE_CHANGED);
  });

  it("touch: a drag that starts after a redraw during the long press moves nothing", async () => {
    vi.useFakeTimers();
    const w = await makeWorld("- a\n- b\n- c\n", { pro: true });
    const p = center(w.view, "c");
    pointer(nodeEl(w.view, "c"), "pointerdown", p.x, p.y, { kind: "touch" });
    w.editor.replaceRange("- new\n", { line: 0, ch: 0 });
    await w.view.refresh(false);
    await vi.advanceTimersByTimeAsync(600);
    const to = center(w.view, "a");
    pointer(w.view.canvas.svg, "pointermove", to.x, to.y - 4, { kind: "touch" });
    pointer(w.view.canvas.svg, "pointerup", to.x, to.y - 4, { kind: "touch" });
    await vi.advanceTimersByTimeAsync(10);
    expect(w.editor.value).toBe("- new\n- a\n- b\n- c\n");
    expect(Notice.messages.at(-1)).toBe(NOTE_CHANGED);
  });

  it("touch: a long-press menu that opens after a redraw acts on the same item of the newest map", async () => {
    vi.useFakeTimers();
    const w = await makeWorld("- a\n- b\n", { pro: true });
    const p = center(w.view, "b");
    pointer(nodeEl(w.view, "b"), "pointerdown", p.x, p.y, { kind: "touch" });
    w.editor.replaceRange("- new\n", { line: 0, ch: 0 });
    await w.view.refresh(false);
    await vi.advanceTimersByTimeAsync(600);
    pointer(w.view.canvas.svg, "pointerup", p.x, p.y, { kind: "touch" });
    Menu.last!.item("Add sibling").click();
    await vi.advanceTimersByTimeAsync(10);
    expect(w.editor.value).toBe("- new\n- a\n- b\n- New node\n");
  });
});

describe("review 2: truncated maps are read-only", () => {
  it("no drag, no text field, no new nodes when the map stops at 5,000 items", async () => {
    const big = Array.from({ length: 5100 }, (_, i) => `- n${i}`).join("\n");
    const w = await makeWorld(big, { pro: true });
    expect(w.view.tree!.truncated).toBe(true);
    expect(w.view.canvas.cb.canEdit()).toBe(false);
    key(w.view, "ArrowRight");
    key(w.view, "F2");
    expect(w.view.canvas.el.querySelector(".mmp-inline-edit")).toBeNull();
    expect(Notice.messages.at(-1)).toBe("This note is too large to edit from the map. Edit it in the note instead.");
    key(w.view, "Enter", { shiftKey: true });
    await flush();
    expect(Notice.messages.at(-1)).toBe("This note is too large to edit from the map. Edit it in the note instead.");
    expect(w.editor.value).toBe(big);
  });
});

describe("review 6 and 9: closed notes and deferred tabs", () => {
  it("a note in a deferred background tab is loaded and used: no second tab, undoable writes, no prompt", async () => {
    const w = await makeWorld("- a\n- b\n", { pro: true });
    const file = w.app.vault.getFileByPath("Notes/Project.md")!;
    w.noteLeaf.defer(file);
    const leaves = w.app.workspace.leaves.length;
    click(w.view, "b");
    await flush();
    expect(w.app.workspace.leaves.length).toBe(leaves);
    expect(w.noteLeaf.loadCalls).toBe(1);
    expect((w.noteLeaf.view as unknown as MarkdownView).editor.cursor.line).toBe(1);
    w.noteLeaf.defer(file);
    key(w.view, "Enter");
    await flush();
    expect(w.app.workspace.revealed).toContain(w.noteLeaf);
    w.noteLeaf.defer(file);
    const tree = w.view.tree!;
    expect(await w.view.apply(renameNode(tree, tree.nodes[1]!, "A"), tree)).toBe("ok");
    expect(Modal.last).toBeNull();
    expect((w.noteLeaf.view as unknown as MarkdownView).editor.value).toBe("- A\n- b\n");
  });
});

describe("review 8, 10 and 12: scrolling, hidden maps, pop-out windows", () => {
  it("code blocks let the page scroll: the wheel pans only a focused map; Ctrl+wheel zooms", async () => {
    const w = await makeWorld(undefined, { pro: true });
    const host = createDiv();
    document.body.appendChild(host);
    fakeOf(w.plugin).codeBlocks.get(CODE_BLOCK_LANGUAGE)!("- a\n- b", host, {
      sourcePath: "D.md",
      addChild: (c: MarkdownRenderChild) => c.load(),
    });
    const map = host.querySelector<HTMLElement>(".mmp-map")!;
    const wheel = (o: WheelEventInit) => {
      const e = new WheelEvent("wheel", { deltaY: 40, bubbles: true, cancelable: true, ...o });
      map.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(wheel({})).toBe(false);
    expect(wheel({ ctrlKey: true })).toBe(true);
    map.focus();
    expect(wheel({})).toBe(true);
    host.remove();
  });

  it("skips redraws while hidden and catches up when shown; typing in a paragraph keeps the drawing", async () => {
    vi.useFakeTimers();
    const w = await makeWorld("# R\n\nSome text\n\n- a\n");
    const el = nodeEl(w.view, "a");
    w.editor.replaceRange("more ", { line: 2, ch: 0 });
    await vi.advanceTimersByTimeAsync(400);
    expect(w.view.tree!.lines[2]).toBe("more Some text");
    expect(nodeEl(w.view, "a")).toBe(el);
    w.view.contentEl.hide();
    w.editor.replaceRange("- b\n", { line: 5, ch: 0 });
    await vi.advanceTimersByTimeAsync(400);
    expect(labels(w.view)).not.toContain("b");
    w.view.contentEl.show();
    w.app.workspace.trigger("layout-change");
    await vi.advanceTimersByTimeAsync(10);
    expect(labels(w.view)).toContain("b");
  });

  it("follows the cursor in pop-out windows", async () => {
    vi.useFakeTimers();
    const w = await makeWorld();
    const popout = document.implementation.createHTMLDocument("pop-out");
    w.app.workspace.trigger("window-open", { doc: popout, win: window }, window);
    w.editor.focused = true;
    w.editor.cursor = { line: 9, ch: 0 };
    popout.dispatchEvent(new Event("selectionchange"));
    await vi.advanceTimersByTimeAsync(200);
    expect(nodeEl(w.view, "Scanner").classList.contains("is-cursor")).toBe(true);
  });
});
