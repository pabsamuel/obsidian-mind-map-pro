// Pro edits from the map. Every edit is computed on the tree its gesture started from (a snapshot: the drag's
// tree at drag start, the menu's tree when it opened, the tree when the text field opened) and written only
// if the note still has exactly that text. Nodes from another parse (stale) or another note are refused with
// a notice — old line numbers are never applied to newer text.
import { Notice } from "obsidian";
import { sameNode } from "../core/parse";
import type { MindNode, MindTree } from "../core/types";
import { type DropTarget, type EditResult, insertNode, moveNode, renameNode } from "../core/writer";
import { editErrorMessage, NOTE_CHANGED } from "../host";
import { proNotice } from "../plan";
import { type InlineEditor, openInlineEditor } from "./inline-edit";
import type { MindMapView } from "./view";

export type ApplyOutcome = "ok" | "changed" | "refused" | "cancelled";

export class EditFlow {
  private input: InlineEditor | null = null;

  constructor(private readonly v: MindMapView) {}

  close(save: boolean): void {
    this.input?.close(save);
  }

  /** Open the text field on `node` (resolved in the current map), optionally pre-filled with `initial`. */
  startEdit(node: MindNode, initial?: string): void {
    const v = this.v;
    if (!v.host.features().edit) {
      new Notice(proNotice("edit"));
      return;
    }
    const tree = v.tree;
    const current = tree ? sameNode(tree, node) : null;
    if (!tree || !current) {
      new Notice(NOTE_CHANGED);
      return;
    }
    if (current.line < 0 || tree.truncated) {
      new Notice(editErrorMessage(tree.truncated ? "truncated" : "synthetic_root"));
      return;
    }
    const box = v.canvas.boxOf(current);
    if (!box) return;
    this.input?.close(true);
    this.input = openInlineEditor(v.canvas.el, box, v.canvas.t, initial ?? current.text, (value) => {
      this.input = null;
      v.canvas.el.focus({ preventScroll: true });
      if (value !== null && value !== current.text) void this.commitRename(tree, current, value);
    });
  }

  private async commitRename(tree: MindTree, node: MindNode, value: string): Promise<void> {
    if ((await this.apply(renameNode(tree, node, value), tree)) !== "changed") return;
    // Nothing was written. Offer the typed text again on the same item of the newest map, if it still exists.
    const now = this.v.tree;
    const again = now ? sameNode(now, node) : null;
    if (again) this.startEdit(again, value);
  }

  async insert(node: MindNode, as: "child" | "sibling", tree: MindTree | null = this.v.tree): Promise<void> {
    if (!this.v.host.features().insert) {
      new Notice(proNotice("insert"));
      return;
    }
    if (!tree) return;
    const target: DropTarget = as === "child" || !node.parent ? { mode: "inside", ref: node } : { mode: "after", ref: node };
    await this.apply(insertNode(tree, target, "New node"), tree, true);
  }

  async drop(mover: MindNode, target: DropTarget, tree: MindTree): Promise<void> {
    await this.apply(moveNode(tree, mover, target), tree);
  }

  /** Write an edit computed from `base`; refused unless `base` is the shown note's and the note still matches. */
  async apply(res: EditResult, base: MindTree, editAfter = false): Promise<ApplyOutcome> {
    const v = this.v;
    if (!res.ok) {
      if (res.reason !== "no_change") new Notice(editErrorMessage(res.reason));
      return "refused";
    }
    const file = v.owners.get(base);
    const outcome = file && file === v.file ? await v.bridge.write(file, base.lines.join("\n"), res.text) : "changed";
    if (outcome === "cancelled") return outcome;
    if (outcome === "changed") {
      new Notice(NOTE_CHANGED);
      await v.refresh(false);
      return outcome;
    }
    v.pendingLine = res.line;
    v.pendingEdit = editAfter;
    await v.refresh(false);
    return "ok";
  }
}
