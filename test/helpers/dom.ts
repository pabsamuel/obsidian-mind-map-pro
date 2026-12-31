// Obsidian's DOM helpers (createEl, createSvg, addClass, …) for jsdom, close to the real behaviour.
const SVG_NS = "http://www.w3.org/2000/svg";

type Info = {
  cls?: string | string[];
  text?: string;
  attr?: Record<string, string | number | boolean | null>;
  parent?: Node;
  value?: string;
  type?: string;
  placeholder?: string;
  href?: string;
  prepend?: boolean;
};

function apply(el: Element, o: Info | string | undefined): void {
  const info: Info = typeof o === "string" ? { cls: o } : (o ?? {});
  const cls = Array.isArray(info.cls) ? info.cls : info.cls ? info.cls.split(" ") : [];
  for (const c of cls) if (c) el.classList.add(c);
  if (info.text !== undefined) el.textContent = info.text;
  for (const [k, v] of Object.entries(info.attr ?? {})) if (v !== null && v !== false) el.setAttribute(k, String(v));
  if (info.value !== undefined) (el as HTMLInputElement).value = info.value;
  if (info.type !== undefined) el.setAttribute("type", info.type);
  if (info.placeholder !== undefined) el.setAttribute("placeholder", info.placeholder);
  if (info.href !== undefined) el.setAttribute("href", info.href);
}

export function installDom(): void {
  const P = Node.prototype as unknown as Record<string, unknown>;
  if (P.createEl) return;
  const doc = () => document;
  P.createEl = function (this: Node, tag: string, o?: Info | string, cb?: (el: Element) => void) {
    const el = doc().createElement(tag);
    apply(el, o);
    const info = typeof o === "object" ? o : undefined;
    if (info?.prepend) this.insertBefore(el, this.firstChild);
    else this.appendChild(el);
    cb?.(el);
    return el;
  };
  P.createDiv = function (this: Node, o?: Info | string, cb?: (el: Element) => void) {
    return (this as unknown as { createEl: (t: string, o?: unknown, c?: unknown) => Element }).createEl("div", o, cb);
  };
  P.createSpan = function (this: Node, o?: Info | string, cb?: (el: Element) => void) {
    return (this as unknown as { createEl: (t: string, o?: unknown, c?: unknown) => Element }).createEl("span", o, cb);
  };
  P.createSvg = function (this: Node, tag: string, o?: Info | string, cb?: (el: Element) => void) {
    const el = doc().createElementNS(SVG_NS, tag);
    apply(el, o);
    this.appendChild(el);
    cb?.(el);
    return el;
  };
  P.empty = function (this: Node) {
    while (this.firstChild) this.removeChild(this.firstChild);
  };
  P.detach = function (this: Node) {
    this.parentNode?.removeChild(this);
  };
  P.appendText = function (this: Node, t: string) {
    this.appendChild(doc().createTextNode(t));
  };
  P.instanceOf = function (this: Node, type: abstract new () => unknown) {
    return this instanceof type;
  };
  Object.defineProperty(P, "win", { get: () => window, configurable: true });
  Object.defineProperty(P, "doc", { get: () => document, configurable: true });
  const E = Element.prototype as unknown as Record<string, unknown>;
  E.setText = function (this: Element, t: string) {
    this.textContent = t;
  };
  E.getText = function (this: Element) {
    return this.textContent ?? "";
  };
  E.addClass = function (this: Element, ...c: string[]) {
    this.classList.add(...c.filter(Boolean));
  };
  E.addClasses = function (this: Element, c: string[]) {
    this.classList.add(...c);
  };
  E.removeClass = function (this: Element, ...c: string[]) {
    this.classList.remove(...c);
  };
  E.removeClasses = function (this: Element, c: string[]) {
    this.classList.remove(...c);
  };
  E.toggleClass = function (this: Element, c: string, v: boolean) {
    this.classList.toggle(c, v);
  };
  E.hasClass = function (this: Element, c: string) {
    return this.classList.contains(c);
  };
  E.setAttr = function (this: Element, k: string, v: unknown) {
    if (v === null) this.removeAttribute(k);
    else this.setAttribute(k, String(v));
  };
  E.setAttrs = function (this: Element, o: Record<string, unknown>) {
    for (const [k, v] of Object.entries(o)) (this as unknown as { setAttr: (k: string, v: unknown) => void }).setAttr(k, v);
  };
  E.getAttr = function (this: Element, k: string) {
    return this.getAttribute(k);
  };
  E.find = function (this: Element, s: string) {
    return this.querySelector(s);
  };
  E.findAll = function (this: Element, s: string) {
    return [...this.querySelectorAll(s)];
  };
  E.setCssProps = function (this: HTMLElement, props: Record<string, string>) {
    for (const [k, v] of Object.entries(props)) this.style.setProperty(k, v);
  };
  E.setCssStyles = function (this: HTMLElement, props: Record<string, string>) {
    Object.assign(this.style, props);
  };
  E.show = function (this: HTMLElement) {
    this.style.removeProperty("display");
  };
  E.hide = function (this: HTMLElement) {
    this.style.setProperty("display", "none");
  };
  // Like Obsidian: hidden when the element or an ancestor has display: none (attachment is not required here).
  E.isShown = function (this: HTMLElement) {
    for (let el: HTMLElement | null = this; el; el = el.parentElement) if (el.style.display === "none") return false;
    return true;
  };
  E.onNodeInserted = function () {
    return () => {};
  };
  const g = globalThis as unknown as Record<string, unknown>;
  g.createEl = (tag: string, o?: Info | string) => {
    const el = doc().createElement(tag);
    apply(el, o);
    return el;
  };
  g.createDiv = (o?: Info | string) => (g.createEl as (t: string, o?: unknown) => Element)("div", o);
  g.createSvg = (tag: string, o?: Info | string) => {
    const el = doc().createElementNS(SVG_NS, tag);
    apply(el, o);
    return el;
  };
  g.activeDocument = document;
  g.activeWindow = window;
}
