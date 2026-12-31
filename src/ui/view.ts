// The side view: follows the active note (or stays pinned), re-renders as you type, and — with Pro —
// writes edits, new nodes and drag-and-drop moves back into the note.
import { ItemView, MarkdownView, Notice, TFile, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { parseNote } from "../core/parse";
import { resolveOptions } from "../core/options";
import type { MindNode, MindTree } from "../core/types";
import { nodeAtLine } from "../core/visible";
import { canDrop, type EditResult } from "../core/writer";
import { ICON, MAX_NOTE_CHARS, type MindMapHost, mapDefaults, VIEW_TYPE } from "../host";
import { proNotice } from "../plan";
import { NoteBridge } from "./bridge";
import { MapCanvas } from "./canvas";
import { askClosedNote } from "./confirm";
import { type ApplyOutcome, EditFlow } from "./edit-flow";
import { exportFromView } from "./export";
import { buildExportMenu, buildMenu } from "./menu";

export class MindMapView extends ItemView {
  canvas!: MapCanvas;
  file: TFile | null = null;
  pinned = false;
  tree: MindTree | null = null;
  /** The note each parsed tree was read from: an edit is only written to the note its tree came from. */
  readonly owners = new WeakMap<MindTree, TFile>();
  readonly bridge: NoteBridge;
  readonly edits = new EditFlow(this);
  pendingLine: number | null = null;
  pendingEdit = false;
  private text = "";
  private titleEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private timer = 0;
  private cursorTimer = 0;
  private saved = new Map<string, Set<string>>();
  private hinted = false;
  /** The note changed while the map was hidden: refresh when it is shown again. */
  private dirty = false;
  private docs = new WeakSet<Document>();

  constructor(
    leaf: WorkspaceLeaf,
    readonly host: MindMapHost,
  ) {
    super(leaf);
    this.bridge = new NoteBridge(this.app, (file) => askClosedNote(this.app, file));
  }

  getViewType(): string {
    return VIEW_TYPE;
  }

  getDisplayText(): string {
    return this.file ? `Mind map: ${this.file.basename}` : "Mind map";
  }

  override getIcon(): string {
    return ICON;
  }

  override async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("mind-map-pro", "mmp-view");
    this.titleEl = this.contentEl.createDiv({ cls: "mmp-title" });
    this.statusEl = this.contentEl.createDiv({ cls: "mmp-status" });
    this.canvas = this.addChild(
      new MapCanvas(this.contentEl, {
        canEdit: () => this.host.features().drag && this.file !== null && this.tree?.truncated === false,
        onActivate: (n, how) => this.activate(n, how),
        onEdit: (n) => this.edits.startEdit(n),
        onInsert: (n, as) => void this.edits.insert(n, as),
        onDrop: (m, t, tree) => void this.edits.drop(m, t, tree),
        canDrop: (m, t, tree) => canDrop(tree, m, t),
        onLink: (target, internal, newLeaf) => this.bridge.openLink(target, internal, newLeaf, this.file?.path ?? ""),
        onMenu: (n, at) => buildMenu(this, n).showAtPosition(at),
        onDragHint: () => {
          if (this.hinted) return;
          this.hinted = true;
          new Notice(proNotice("drag"));
        },
      }, { maxNodeWidth: this.host.settings.maxNodeWidth }),
    );
    this.addAction("maximize", "Fit to view", () => this.canvas.fit());
    this.addAction("download", "Export", (e) => buildExportMenu(this).showAtMouseEvent(e));
    this.addAction("pin", "Pin to this note", () => this.togglePin());
    this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => this.onLeafChange(leaf)));
    this.registerEvent(
      this.app.workspace.on("editor-change", (_editor, info) => {
        if (info.file && info.file.path === this.file?.path) this.schedule();
      }),
    );
    this.registerEvent(this.app.vault.on("modify", (f) => f.path === this.file?.path && this.schedule()));
    this.registerEvent(
      this.app.vault.on("rename", (f, old) => {
        if (old === this.file?.path && f instanceof TFile) {
          this.file = f;
          this.updateTitle();
        }
      }),
    );
    this.registerEvent(this.app.vault.on("delete", (f) => f.path === this.file?.path && void this.bind(null)));
    this.registerEvent(
      this.app.workspace.on("css-change", () => {
        this.canvas.resetMeasure();
        void this.refresh(true);
      }),
    );
    this.registerEvent(this.app.workspace.on("resize", () => this.canvas.onResize()));
    this.registerEvent(this.app.workspace.on("layout-change", () => this.wake()));
    // Follow the cursor in the main window and in pop-out windows.
    this.watchSelection(document);
    this.registerEvent(this.app.workspace.on("window-open", (w) => this.watchSelection(w.doc)));
    this.register(() => {
      window.clearTimeout(this.timer);
      window.clearTimeout(this.cursorTimer);
      this.edits.close(false);
    });
    if (!this.file) {
      const active = this.app.workspace.getActiveViewOfType(MarkdownView)?.file ?? null;
      await this.bind(active);
    }
  }

  override getState(): Record<string, unknown> {
    return { file: this.file?.path ?? null, pinned: this.pinned };
  }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const s = (state ?? {}) as { file?: unknown; pinned?: unknown };
    this.pinned = s.pinned === true;
    if (typeof s.file === "string") {
      const f = this.app.vault.getFileByPath(s.file);
      if (f) await this.bind(f);
    }
    await super.setState(state, result);
  }

  override onResize(): void {
    this.canvas?.onResize();
    this.wake();
  }

  private watchSelection(doc: Document): void {
    if (this.docs.has(doc)) return;
    this.docs.add(doc);
    this.registerDomEvent(doc, "selectionchange", () => this.onSelectionChange());
  }

  /** Refresh skipped while hidden (collapsed sidebar, background tab): catch up once the map is visible. */
  private wake(): void {
    if (this.dirty && this.contentEl.isShown()) {
      this.dirty = false;
      void this.refresh(false);
    }
  }

  private onLeafChange(leaf: WorkspaceLeaf | null): void {
    if (this.pinned || !leaf) return;
    const view = leaf.view;
    if (view instanceof MarkdownView && view.file && view.file.path !== this.file?.path) void this.bind(view.file);
  }

  async bind(file: TFile | null): Promise<void> {
    if (file && file.extension !== "md") return;
    if (file && file.path === this.file?.path && this.tree) return;
    this.edits.close(true);
    if (this.file) this.saved.set(this.file.path, this.canvas.collapsed);
    this.file = file;
    this.text = "";
    this.tree = null;
    this.updateTitle();
    await this.refresh(true);
  }

  togglePin(): void {
    this.pinned = !this.pinned;
    new Notice(this.pinned ? "Mind map pinned to this note." : "Mind map follows the active note.");
    this.app.workspace.requestSaveLayout();
  }

  private updateTitle(): void {
    this.titleEl.setText(this.file ? this.file.basename : "");
  }

  private setStatus(msg: string): void {
    this.statusEl.setText(msg);
    this.statusEl.toggleClass("is-empty", msg === "");
  }

  /** Re-read the note after a pause in typing; bigger maps wait longer. Hidden maps only remember it. */
  schedule(): void {
    const nodes = this.tree?.nodes.length ?? 0;
    const delay = Math.min(1000, Math.max(this.text.length > 200_000 ? 400 : 150, 150 + Math.floor(nodes / 8)));
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (this.contentEl.isShown()) void this.refresh(false);
      else this.dirty = true;
    }, delay);
  }

  async refresh(fresh: boolean): Promise<void> {
    if (!this.file) {
      this.setStatus("Open a Markdown note to see its mind map.");
      this.canvas.el.hide();
      return;
    }
    const file = this.file;
    const text = await this.bridge.read(file);
    if (file !== this.file) return;
    if (!fresh && text === this.text && this.tree) return;
    if (text.length > MAX_NOTE_CHARS) {
      this.setStatus("This note is too large to show as a mind map.");
      this.canvas.el.hide();
      return;
    }
    this.canvas.el.show();
    this.text = text;
    const s = this.host.settings;
    const tree = parseNote(text, { title: file.basename, rootFromH1: s.rootFromH1 });
    this.owners.set(tree, file);
    const leaf = this.bridge.markdownLeaf(file);
    if (leaf) this.watchSelection(leaf.view.containerEl.ownerDocument);
    const opts = resolveOptions(mapDefaults(s), tree.frontmatter, this.host.features().radial);
    const isNew = fresh && this.tree === null;
    const saved = isNew ? this.saved.get(file.path) : undefined;
    if (saved) this.canvas.collapsed = saved;
    this.tree = tree;
    this.canvas.setTree(tree, opts, { fresh: isNew && !saved });
    if (isNew && saved) this.canvas.open();
    const notes: string[] = [];
    if (tree.truncated) notes.push(`Showing the first ${tree.nodes.length} items; editing from the map is off for this note.`);
    if (opts.downgraded) notes.push(proNotice("radial"));
    if (opts.invalid.length) notes.push(`Ignored invalid frontmatter: ${opts.invalid.join(", ")}.`);
    if (tree.nodes.length === 1) notes.push("Add headings or list items to grow the map.");
    this.setStatus(notes.join(" "));
    this.afterRefresh(tree);
  }

  private afterRefresh(tree: MindTree): void {
    if (this.pendingLine === null) return;
    const target = nodeAtLine(tree, this.pendingLine);
    this.pendingLine = null;
    this.canvas.showCursor(target, true);
    const shown = this.canvas.model?.visible.find((n) => n.key === target.key) ?? null;
    this.canvas.select(shown, true);
    if (this.pendingEdit && shown) {
      this.pendingEdit = false;
      this.edits.startEdit(shown);
    }
  }

  private onSelectionChange(): void {
    if (!this.host.settings.followCursor || !this.file) return;
    window.clearTimeout(this.cursorTimer);
    this.cursorTimer = window.setTimeout(() => {
      const editor = this.file ? this.bridge.editorFor(this.file) : null;
      if (!editor || !this.tree || !editor.hasFocus()) return;
      this.canvas.showCursor(nodeAtLine(this.tree, editor.getCursor().line), false);
    }, 120);
  }

  activate(node: MindNode, how: "click" | "enter"): void {
    if (!this.file || node.line < 0) return;
    if (how === "enter" || this.host.settings.clickToJump) void this.bridge.jump(this.file, node.line, how === "enter");
  }

  /** Write an edit computed from `base` (see EditFlow.apply). */
  apply(res: EditResult, base: MindTree, editAfter = false): Promise<ApplyOutcome> {
    return this.edits.apply(res, base, editAfter);
  }

  async exportAs(format: "png" | "svg"): Promise<void> {
    await exportFromView(this.app, this.host.features(), this.host.settings.pngScale, this.canvas, this.tree ? this.file : null, format);
  }
}
