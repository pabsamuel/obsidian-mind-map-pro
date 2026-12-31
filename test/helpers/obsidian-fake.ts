// A small, behaviour-faithful stand-in for the "obsidian" module (it only ships type definitions), used by
// the UI tests through a Vitest alias. Implements what Mind Map Pro calls: components and events, vault,
// workspace leaves, Markdown views with an editor, settings, notices, menus.
import { installDom } from "./dom";

if (typeof Node !== "undefined") installDom();

type Cb = (...args: any[]) => unknown;

export class Events {
  private handlers = new Map<string, Set<Cb>>();
  on(name: string, cb: Cb): { e: Events; name: string; cb: Cb } {
    if (!this.handlers.has(name)) this.handlers.set(name, new Set());
    this.handlers.get(name)!.add(cb);
    return { e: this, name, cb };
  }
  offref(ref: { name: string; cb: Cb }): void {
    this.handlers.get(ref.name)?.delete(ref.cb);
  }
  trigger(name: string, ...args: unknown[]): void {
    for (const cb of [...(this.handlers.get(name) ?? [])]) cb(...args);
  }
  count(name: string): number {
    return this.handlers.get(name)?.size ?? 0;
  }
}

export class Component {
  _loaded = false;
  private _cleanups: (() => void)[] = [];
  private _children: Component[] = [];
  load(): void {
    if (this._loaded) return;
    this._loaded = true;
    void this.onload();
    for (const c of this._children) c.load();
  }
  unload(): void {
    if (!this._loaded) return;
    this._loaded = false;
    for (const c of this._children.splice(0)) c.unload();
    for (const fn of this._cleanups.splice(0).reverse()) fn();
    this.onunload();
  }
  onload(): void | Promise<void> {}
  onunload(): void {}
  addChild<T extends Component>(c: T): T {
    this._children.push(c);
    if (this._loaded) c.load();
    return c;
  }
  removeChild<T extends Component>(c: T): T {
    this._children = this._children.filter((x) => x !== c);
    c.unload();
    return c;
  }
  register(cb: () => void): void {
    this._cleanups.push(cb);
  }
  registerEvent(ref: { e: Events; name: string; cb: Cb }): void {
    this._cleanups.push(() => ref.e.offref(ref));
  }
  registerDomEvent(el: EventTarget, type: string, cb: Cb, options?: AddEventListenerOptions): void {
    el.addEventListener(type, cb as EventListener, options);
    this._cleanups.push(() => el.removeEventListener(type, cb as EventListener, options));
  }
  registerInterval(id: number): number {
    this._cleanups.push(() => window.clearInterval(id));
    return id;
  }
}

export class TAbstractFile {
  constructor(public path: string) {}
  get name(): string {
    return this.path.split("/").pop() ?? this.path;
  }
}

export class TFile extends TAbstractFile {
  get extension(): string {
    return this.name.includes(".") ? this.name.split(".").pop()! : "";
  }
  get basename(): string {
    return this.name.replace(/\.[^.]+$/, "");
  }
}

export class Vault extends Events {
  files = new Map<string, string | ArrayBuffer>();
  objects = new Map<string, TFile>();
  add(path: string, content: string | ArrayBuffer): TFile {
    this.files.set(path, content);
    const f = this.objects.get(path) ?? new TFile(path);
    this.objects.set(path, f);
    return f;
  }
  getFileByPath(path: string): TFile | null {
    return this.objects.get(path) ?? null;
  }
  async cachedRead(f: TFile): Promise<string> {
    return String(this.files.get(f.path) ?? "");
  }
  async read(f: TFile): Promise<string> {
    return this.cachedRead(f);
  }
  async process(f: TFile, fn: (data: string) => string): Promise<string> {
    const next = fn(String(this.files.get(f.path) ?? ""));
    if (next !== this.files.get(f.path)) {
      this.files.set(f.path, next);
      this.trigger("modify", f);
    }
    return next;
  }
  async create(path: string, data: string): Promise<TFile> {
    if (this.files.has(path)) throw new Error("exists");
    const f = this.add(path, data);
    this.trigger("create", f);
    return f;
  }
  async createBinary(path: string, data: ArrayBuffer): Promise<TFile> {
    return this.create(path, data as unknown as string);
  }
}

export class FileManager {
  constructor(private vault: Vault) {}
  async getAvailablePathForAttachment(name: string, _source?: string): Promise<string> {
    let path = `attachments/${name}`;
    for (let i = 1; this.vault.files.has(path); i++) path = `attachments/${name.replace(/(\.[^.]+)$/, ` ${i}$1`)}`;
    return path;
  }
}

export interface EditorPosition {
  line: number;
  ch: number;
}

export class FakeEditor {
  cursor: EditorPosition = { line: 0, ch: 0 };
  focused = false;
  scrolledTo: number | null = null;
  constructor(
    public value: string,
    private onChange: (ed: FakeEditor) => void,
  ) {}
  getValue(): string {
    return this.value;
  }
  setValue(v: string): void {
    this.value = v;
    this.onChange(this);
  }
  lineCount(): number {
    return this.value.split("\n").length;
  }
  posToOffset(p: EditorPosition): number {
    const lines = this.value.split("\n");
    let off = 0;
    for (let i = 0; i < p.line; i++) off += lines[i]!.length + 1;
    return off + p.ch;
  }
  offsetToPos(offset: number): EditorPosition {
    const before = this.value.slice(0, offset).split("\n");
    return { line: before.length - 1, ch: before[before.length - 1]!.length };
  }
  replaceRange(text: string, from: EditorPosition, to: EditorPosition = from): void {
    const a = this.posToOffset(from);
    const b = this.posToOffset(to);
    this.value = this.value.slice(0, a) + text + this.value.slice(b);
    this.onChange(this);
  }
  getCursor(): EditorPosition {
    return this.cursor;
  }
  setCursor(p: EditorPosition): void {
    this.cursor = p;
  }
  scrollIntoView(range: { from: EditorPosition }): void {
    this.scrolledTo = range.from.line;
  }
  focus(): void {
    this.focused = true;
  }
  hasFocus(): boolean {
    return this.focused;
  }
}

export class View extends Component {
  containerEl: HTMLElement;
  navigation = false;
  constructor(public leaf: WorkspaceLeaf) {
    super();
    this.containerEl = createDiv();
  }
  get app(): App {
    return this.leaf.app;
  }
  getViewType(): string {
    return "";
  }
  getState(): Record<string, unknown> {
    return {};
  }
  async setState(_s: unknown, _r: unknown): Promise<void> {}
  onResize(): void {}
  async onOpen(): Promise<void> {}
  async onClose(): Promise<void> {}
}

export class ItemView extends View {
  contentEl: HTMLElement;
  actions: { icon: string; title: string; cb: Cb }[] = [];
  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.contentEl = this.containerEl.createDiv();
  }
  addAction(icon: string, title: string, cb: Cb): HTMLElement {
    this.actions.push({ icon, title, cb });
    return createDiv();
  }
}

export class MarkdownView extends View {
  file: TFile | null = null;
  editor!: FakeEditor;
  override getViewType(): string {
    return "markdown";
  }
}

/** A background tab Obsidian has not loaded yet (1.7.2+): no editor until `loadIfDeferred`. */
export class DeferredView extends View {
  constructor(
    leaf: WorkspaceLeaf,
    public type: string,
    public file: TFile,
  ) {
    super(leaf);
  }
  override getViewType(): string {
    return this.type;
  }
}

export class WorkspaceLeaf {
  view: View;
  constructor(public app: App) {
    this.view = new View(this);
  }
  async setViewState(vs: { type: string; state?: Record<string, unknown>; active?: boolean }): Promise<void> {
    const creator = this.app.viewCreators.get(vs.type);
    if (!creator) throw new Error(`unknown view ${vs.type}`);
    this.view.unload();
    this.view = creator(this);
    this.view.load();
    await this.view.onOpen();
    await this.view.setState(vs.state ?? {}, {});
    if (vs.active) this.app.workspace.setActiveLeaf(this);
  }
  async openFile(file: TFile, o?: { active?: boolean }): Promise<void> {
    const app = this.app;
    const view = new MarkdownView(this);
    view.file = file;
    view.editor = new FakeEditor(String(app.vault.files.get(file.path) ?? ""), (ed) => {
      app.vault.files.set(file.path, ed.value);
      app.workspace.trigger("editor-change", ed, view);
    });
    this.view = view;
    view.load();
    if (o?.active !== false) app.workspace.setActiveLeaf(this);
  }
  /** Turn this leaf into a deferred tab for `file` (as after a restart). */
  defer(file: TFile): this {
    this.view = new DeferredView(this, "markdown", file);
    return this;
  }
  get isDeferred(): boolean {
    return this.view instanceof DeferredView;
  }
  loadCalls = 0;
  async loadIfDeferred(): Promise<void> {
    if (!(this.view instanceof DeferredView)) return;
    this.loadCalls++;
    await this.openFile(this.view.file, { active: false });
  }
  getViewState(): { type: string; state?: Record<string, unknown> } {
    const v = this.view;
    const file = v instanceof MarkdownView || v instanceof DeferredView ? v.file?.path : undefined;
    return { type: v.getViewType(), state: file ? { file } : {} };
  }
}

export class Workspace extends Events {
  leaves: WorkspaceLeaf[] = [];
  activeLeaf: WorkspaceLeaf | null = null;
  links: [string, string, unknown][] = [];
  saveLayoutCalls = 0;
  requestSaveLayout = () => {
    this.saveLayoutCalls++;
  };
  constructor(private app: App) {
    super();
  }
  getLeaf(_n?: unknown): WorkspaceLeaf {
    const leaf = new WorkspaceLeaf(this.app);
    this.leaves.push(leaf);
    return leaf;
  }
  getRightLeaf(_split: boolean): WorkspaceLeaf {
    return this.getLeaf();
  }
  revealed: WorkspaceLeaf[] = [];
  async revealLeaf(l: WorkspaceLeaf): Promise<void> {
    this.revealed.push(l);
    await l.loadIfDeferred();
  }
  setActiveLeaf(leaf: WorkspaceLeaf, _o?: unknown): void {
    this.activeLeaf = leaf;
    this.trigger("active-leaf-change", leaf);
  }
  getLeavesOfType(type: string): WorkspaceLeaf[] {
    return this.leaves.filter((l) => l.view.getViewType() === type);
  }
  getActiveViewOfType<T>(cls: abstract new (...a: any[]) => T): T | null {
    const v = this.activeLeaf?.view;
    return v instanceof cls ? (v as T) : null;
  }
  getActiveFile(): TFile | null {
    const v = this.activeLeaf?.view;
    return v instanceof MarkdownView ? v.file : null;
  }
  async openLinkText(link: string, source: string, newLeaf?: unknown): Promise<void> {
    this.links.push([link, source, newLeaf]);
  }
}

export class App {
  vault = new Vault();
  workspace: Workspace;
  fileManager: FileManager;
  viewCreators = new Map<string, (leaf: WorkspaceLeaf) => View>();
  constructor() {
    this.workspace = new Workspace(this);
    this.fileManager = new FileManager(this.vault);
  }
}

export class Plugin extends Component {
  data: unknown = undefined;
  commands: { id: string; name: string; callback?: Cb; checkCallback?: (c: boolean) => boolean }[] = [];
  ribbon: { icon: string; title: string; cb: Cb }[] = [];
  codeBlocks = new Map<string, Cb>();
  settingTabs: PluginSettingTab[] = [];
  settings?: unknown;
  constructor(
    public app: App,
    public manifest: { id: string; version: string } = { id: "mind-map-pro", version: "1.0.0" },
  ) {
    super();
  }
  async loadData(): Promise<unknown> {
    return this.data === undefined ? undefined : JSON.parse(JSON.stringify(this.data));
  }
  async saveData(d: unknown): Promise<void> {
    this.data = JSON.parse(JSON.stringify(d));
  }
  addCommand(c: Plugin["commands"][number]): unknown {
    this.commands.push(c);
    return c;
  }
  addRibbonIcon(icon: string, title: string, cb: Cb): HTMLElement {
    this.ribbon.push({ icon, title, cb });
    return createDiv();
  }
  registerView(type: string, creator: (leaf: WorkspaceLeaf) => View): void {
    this.app.viewCreators.set(type, creator);
  }
  registerMarkdownCodeBlockProcessor(lang: string, handler: Cb): void {
    this.codeBlocks.set(lang, handler);
  }
  addSettingTab(tab: PluginSettingTab): void {
    this.settingTabs.push(tab);
  }
}

export class MarkdownRenderChild extends Component {
  constructor(public containerEl: HTMLElement) {
    super();
  }
}

export class Modal {
  static last: Modal | null = null;
  titleEl: HTMLElement = createDiv();
  contentEl: HTMLElement = createDiv();
  isOpen = false;
  constructor(public app: App) {}
  open(): void {
    Modal.last = this;
    this.isOpen = true;
    this.onOpen();
  }
  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.onClose();
  }
  onOpen(): void {}
  onClose(): void {}
}

export class Notice {
  static messages: string[] = [];
  constructor(public message: string) {
    Notice.messages.push(message);
  }
}

export class MenuItem {
  title = "";
  icon = "";
  click: Cb = () => {};
  setTitle(t: string): this {
    this.title = t;
    return this;
  }
  setIcon(i: string): this {
    this.icon = i;
    return this;
  }
  onClick(cb: Cb): this {
    this.click = cb;
    return this;
  }
}

export class Menu {
  static last: Menu | null = null;
  items: MenuItem[] = [];
  addItem(cb: (i: MenuItem) => void): this {
    const i = new MenuItem();
    cb(i);
    this.items.push(i);
    return this;
  }
  addSeparator(): this {
    return this;
  }
  showAtPosition(_p: unknown): this {
    Menu.last = this;
    return this;
  }
  showAtMouseEvent(_e: unknown): this {
    Menu.last = this;
    return this;
  }
  item(title: string): MenuItem {
    const i = this.items.find((x) => x.title === title);
    if (!i) throw new Error(`no menu item ${title}`);
    return i;
  }
}

class ValueComponent<T> {
  value!: T;
  change: Cb = () => {};
  inputEl = createEl("textarea");
  setValue(v: T): this {
    this.value = v;
    return this;
  }
  onChange(cb: Cb): this {
    this.change = cb;
    return this;
  }
  setPlaceholder(_p: string): this {
    return this;
  }
  addOptions(_o: Record<string, string>): this {
    return this;
  }
  setLimits(_a: number, _b: number, _c: number): this {
    return this;
  }
}

class ButtonComponent {
  text = "";
  click: Cb = () => {};
  setButtonText(t: string): this {
    this.text = t;
    return this;
  }
  setCta(): this {
    return this;
  }
  onClick(cb: Cb): this {
    this.click = cb;
    return this;
  }
}

export class Setting {
  static all: Setting[] = [];
  name = "";
  desc = "";
  heading = false;
  controls: (ValueComponent<unknown> | ButtonComponent)[] = [];
  settingEl: HTMLElement;
  controlEl: HTMLElement;
  constructor(containerEl: HTMLElement) {
    this.settingEl = containerEl.createDiv({ cls: "setting-item" });
    this.controlEl = this.settingEl.createDiv();
    Setting.all.push(this);
  }
  setName(n: string): this {
    this.name = n;
    return this;
  }
  setDesc(d: string): this {
    this.desc = d;
    return this;
  }
  setHeading(): this {
    this.heading = true;
    return this;
  }
  private add<T>(cb: (c: ValueComponent<T>) => unknown): this {
    const c = new ValueComponent<T>();
    cb(c);
    this.controls.push(c as ValueComponent<unknown>);
    return this;
  }
  addToggle(cb: (c: ValueComponent<boolean>) => unknown): this {
    return this.add(cb);
  }
  addDropdown(cb: (c: ValueComponent<string>) => unknown): this {
    return this.add(cb);
  }
  addSlider(cb: (c: ValueComponent<number>) => unknown): this {
    return this.add(cb);
  }
  addTextArea(cb: (c: ValueComponent<string>) => unknown): this {
    return this.add(cb);
  }
  addButton(cb: (c: ButtonComponent) => unknown): this {
    const b = new ButtonComponent();
    cb(b);
    this.controls.push(b);
    return this;
  }
}

export class PluginSettingTab {
  containerEl: HTMLElement;
  constructor(
    public app: App,
    public plugin: Plugin,
  ) {
    this.containerEl = createDiv();
  }
  display(): void {}
  getSettingDefinitions(): unknown[] {
    return [];
  }
  getControlValue(_k: string): unknown {
    return undefined;
  }
  setControlValue(_k: string, _v: unknown): void | Promise<void> {}
}

export const Platform = { isMobile: false, isDesktop: true };
export function setIcon(): void {}
export function normalizePath(p: string): string {
  return p.replace(/\\/g, "/").replace(/\/+/g, "/");
}
export type ViewStateResult = Record<string, unknown>;
export type SettingDefinitionItem = Record<string, unknown>;
