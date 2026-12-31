// Inline editor for a node's text (Pro): an input over the node, Enter saves, Escape cancels, leaving the
// field saves. Positioned with CSS custom properties (no inline style strings).
import type { Box } from "../core/types";
import type { Transform } from "../core/viewport";

export interface InlineEditor {
  close(save: boolean): void;
}

export function openInlineEditor(
  host: HTMLElement,
  box: Box,
  t: Transform,
  initial: string,
  onDone: (value: string | null) => void,
): InlineEditor {
  const input = host.createEl("input", { cls: "mmp-inline-edit", type: "text", value: initial });
  input.setCssProps({
    "--mmp-edit-left": `${Math.round(box.x * t.k + t.x)}px`,
    "--mmp-edit-top": `${Math.round(box.y * t.k + t.y)}px`,
    "--mmp-edit-width": `${Math.max(160, Math.round(box.w * t.k + 40))}px`,
    "--mmp-edit-height": `${Math.round(Math.max(28, box.h * t.k))}px`,
  });
  let done = false;
  const finish = (save: boolean) => {
    if (done) return;
    done = true;
    const value = save ? input.value : null;
    input.detach();
    onDone(value);
  };
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      finish(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener("blur", () => finish(true));
  input.focus();
  input.select();
  return { close: finish };
}
