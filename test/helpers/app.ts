// Test world for the UI: a fake Obsidian app with one note open in an editor, the plugin loaded and the
// mind map view open. Pointer and wheel events are dispatched like a browser would.
import MindMapProPlugin from "../../src/main";
import { bundledLicenseDeps } from "../../src/license/verify";
import { VIEW_TYPE } from "../../src/host";
import type { MindMapView } from "../../src/ui/view";
import {
  App,
  type FakeEditor,
  type ItemView as FakeItemView,
  MarkdownView,
  Menu,
  Modal,
  Notice,
  type Plugin as FakePlugin,
  Setting,
  type WorkspaceLeaf,
} from "./obsidian-fake";
import { makeKeys, signKey, type TestKeys } from "./keys";

if (typeof window !== "undefined" && !("PointerEvent" in window)) {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, init: MouseEventInit & { pointerId?: number; pointerType?: string } = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
      this.pointerType = init.pointerType ?? "mouse";
    }
  }
  (window as unknown as Record<string, unknown>).PointerEvent = PointerEventPolyfill;
  (globalThis as unknown as Record<string, unknown>).PointerEvent = PointerEventPolyfill;
}
if (typeof HTMLElement !== "undefined") {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 600 });
  (HTMLElement.prototype as unknown as Record<string, unknown>).setPointerCapture = () => {};
  // jsdom has no 2D canvas: text is measured with the built-in estimate (tests that export stub this).
  (HTMLCanvasElement.prototype as unknown as Record<string, unknown>).getContext = () => null;
}

export interface World {
  app: App;
  plugin: MindMapProPlugin;
  noteLeaf: WorkspaceLeaf;
  editor: FakeEditor;
  view: MindMapView;
  keys: TestKeys;
}

export const NOTE = "# Project\n\n## Goals\n- Ship v1\n\t- Parser\n\t- Layout\n- Docs\n\n## Risks\n- Scanner\n- Paddle\n";

export async function makeWorld(text = NOTE, opts: { pro?: boolean; data?: unknown } = {}): Promise<World> {
  Notice.messages = [];
  Menu.last = null;
  Modal.last = null;
  Setting.all = [];
  const keys = await makeKeys();
  bundledLicenseDeps.publicKeys = keys.publicKeys;
  const app = new App();
  const file = app.vault.add("Notes/Project.md", text);
  const noteLeaf = app.workspace.getLeaf();
  await noteLeaf.openFile(file);
  const plugin = new MindMapProPlugin(app as never, { id: "mind-map-pro", version: "1.0.0" } as never);
  if (opts.pro) (plugin as unknown as { data: unknown }).data = { licenseKey: await signKey(keys) };
  else if (opts.data) (plugin as unknown as { data: unknown }).data = opts.data;
  await plugin.onload();
  (plugin as unknown as { _loaded: boolean })._loaded = true;
  await plugin.openView();
  const view = app.workspace.getLeavesOfType(VIEW_TYPE)[0]!.view as unknown as MindMapView;
  const editor = (noteLeaf.view as MarkdownView).editor;
  return { app, plugin, noteLeaf, editor, view, keys };
}

/** The fake-only parts of the plugin (registered commands, code blocks, setting tabs, ribbon). */
export const fakeOf = (p: MindMapProPlugin): FakePlugin => p as unknown as FakePlugin;
export const actionsOf = (v: MindMapView): FakeItemView["actions"] => (v as unknown as FakeItemView).actions;

export function nodeEl(view: MindMapView, text: string): SVGGElement {
  const n = view.canvas.model!.visible.find((x) => x.text === text);
  if (!n) throw new Error(`no visible node ${text}`);
  return view.canvas.elementFor(n)!;
}

export function labels(view: MindMapView): string[] {
  return [...view.canvas.el.querySelectorAll(".mmp-node")].map((g) => g.querySelector("text")?.textContent ?? "");
}

let pointerTime = 1000;
export function pointer(target: Element, type: string, x: number, y: number, o: { id?: number; kind?: string; ctrl?: boolean } = {}): void {
  pointerTime += 20;
  const e = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
    ctrlKey: o.ctrl ?? false,
    pointerId: o.id ?? 1,
    pointerType: o.kind ?? "mouse",
  } as PointerEventInit);
  Object.defineProperty(e, "timeStamp", { value: pointerTime });
  target.dispatchEvent(e);
}

/** Centre of a node in client coordinates (the SVG sits at 0,0 in jsdom). */
export function center(view: MindMapView, text: string): { x: number; y: number } {
  const n = view.canvas.model!.visible.find((x) => x.text === text)!;
  const b = view.canvas.boxOf(n)!;
  const t = view.canvas.t;
  return { x: (b.x + b.w / 2) * t.k + t.x, y: (b.y + b.h / 2) * t.k + t.y };
}

export function click(view: MindMapView, text: string, opts: { ctrl?: boolean } = {}): void {
  const target = nodeEl(view, text).querySelector("rect")!;
  const p = center(view, text);
  pointer(target, "pointerdown", p.x, p.y, opts);
  pointer(target, "pointerup", p.x, p.y, opts);
}

export function key(view: MindMapView, k: string, o: KeyboardEventInit = {}): void {
  view.canvas.el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...o }));
}

export async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
}

/** Click a button of the open modal by its text. */
export function modalButton(text: string): void {
  const modal = Modal.last!;
  const row = Setting.all.find((s) => modal.contentEl.contains(s.settingEl));
  const b = row?.controls.find((c) => (c as { text?: string }).text === text) as { click: () => void } | undefined;
  if (!b) throw new Error(`no modal button ${text}`);
  b.click();
}
