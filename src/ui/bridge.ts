// Reading and writing the note behind a map. Notes open in an editor — including background tabs that
// Obsidian has not loaded yet (deferred views, 1.7.2+) — are edited through the editor: one minimal
// replacement keeps cursor, folds and undo history. A closed note is only changed after asking (no undo
// there): either it is opened first, or it is written atomically with Vault.process. Every write is refused
// when the note no longer has exactly the text the edit was computed from.
import { type App, type Editor, MarkdownView, type TFile, type WorkspaceLeaf } from "obsidian";
import { minimalEdit } from "../core/diff";
import type { ClosedNoteChoice } from "./confirm";

export type WriteOutcome = "ok" | "changed" | "cancelled";

export class NoteBridge {
  constructor(
    private readonly app: App,
    private readonly askClosed: (file: TFile) => Promise<ClosedNoteChoice> = async () => "write",
  ) {}

  /** A leaf showing this note: a loaded editor first, else a deferred background tab. */
  markdownLeaf(file: TFile): WorkspaceLeaf | null {
    let deferred: WorkspaceLeaf | null = null;
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (view instanceof MarkdownView) {
        if (view.file?.path === file.path) return leaf;
      } else if (!deferred && leaf.getViewState().state?.file === file.path) deferred = leaf;
    }
    return deferred;
  }

  /** The loaded editor of this note, if any (deferred tabs have none until loaded). */
  editorFor(file: TFile): Editor | null {
    const view = this.markdownLeaf(file)?.view;
    return view instanceof MarkdownView && view.file?.path === file.path ? view.editor : null;
  }

  private async loadedEditor(file: TFile): Promise<Editor | null> {
    const leaf = this.markdownLeaf(file);
    if (!leaf) return null;
    await leaf.loadIfDeferred();
    return this.editorFor(file);
  }

  async read(file: TFile): Promise<string> {
    const editor = this.editorFor(file);
    return editor ? editor.getValue() : this.app.vault.cachedRead(file);
  }

  async write(file: TFile, expected: string, next: string): Promise<WriteOutcome> {
    let editor = await this.loadedEditor(file);
    if (!editor) {
      const choice = await this.askClosed(file);
      if (choice === "cancel") return "cancelled";
      if (choice === "open") {
        await this.app.workspace.getLeaf("tab").openFile(file, { active: false });
        editor = await this.loadedEditor(file);
        if (!editor) return "cancelled";
      }
    }
    if (editor) {
      const current = editor.getValue();
      if (current !== expected) return "changed";
      const e = minimalEdit(current, next);
      editor.replaceRange(e.insert, editor.offsetToPos(e.from), editor.offsetToPos(e.to));
      return "ok";
    }
    let outcome: WriteOutcome = "ok";
    await this.app.vault.process(file, (data) => {
      if (data !== expected) {
        outcome = "changed";
        return data;
      }
      return next;
    });
    return outcome;
  }

  /** Move the editor cursor to a line; `focus` also activates the note (Enter), a click keeps map focus. */
  async jump(file: TFile, line: number, focus: boolean): Promise<void> {
    let leaf = this.markdownLeaf(file);
    if (!leaf) {
      // Never reuse the active leaf here: it may be the mind map itself (opened in a tab).
      leaf = this.app.workspace.getLeaf("tab");
      await leaf.openFile(file, { active: focus });
    } else if (focus) {
      await this.app.workspace.revealLeaf(leaf);
      this.app.workspace.setActiveLeaf(leaf, { focus: true });
    } else await leaf.loadIfDeferred();
    const editor = this.editorFor(file);
    if (!editor) return;
    const target = Math.max(0, Math.min(line, editor.lineCount() - 1));
    editor.setCursor({ line: target, ch: 0 });
    editor.scrollIntoView({ from: { line: target, ch: 0 }, to: { line: target, ch: 0 } }, true);
    if (focus) editor.focus();
  }

  /** Wiki links open in Obsidian; only web and mail links go to the system browser. */
  openLink(target: string, internal: boolean, newLeaf: boolean, sourcePath: string): void {
    if (internal) void this.app.workspace.openLinkText(target, sourcePath, newLeaf);
    else if (/^(https?|mailto):/i.test(target)) window.open(target, "_blank");
  }
}
