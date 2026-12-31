// Asked before the map changes a note that is not open in any editor: such a change has no undo in the
// editor, so the user can open the note first (the change then goes through its editor and can be undone).
import { type App, Modal, Setting, type TFile } from "obsidian";

export type ClosedNoteChoice = "open" | "write" | "cancel";

class ClosedNoteModal extends Modal {
  private choice: ClosedNoteChoice = "cancel";

  constructor(
    app: App,
    private readonly file: TFile,
    private readonly done: (c: ClosedNoteChoice) => void,
  ) {
    super(app);
  }

  override onOpen(): void {
    this.titleEl.setText("Change a closed note?");
    this.contentEl.createEl("p", {
      text: `"${this.file.basename}" is not open in an editor, so this change could not be undone there. File recovery keeps earlier versions of the note.`,
    });
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.pick("cancel")))
      .addButton((b) => b.setButtonText("Change without undo").onClick(() => this.pick("write")))
      .addButton((b) => b.setButtonText("Open note and change").setCta().onClick(() => this.pick("open")));
  }

  private pick(c: ClosedNoteChoice): void {
    this.choice = c;
    this.close();
  }

  override onClose(): void {
    this.contentEl.empty();
    this.done(this.choice);
  }
}

export function askClosedNote(app: App, file: TFile): Promise<ClosedNoteChoice> {
  return new Promise((resolve) => new ClosedNoteModal(app, file, resolve).open());
}
