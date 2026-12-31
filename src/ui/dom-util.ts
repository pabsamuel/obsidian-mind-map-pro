// Small DOM helpers shared by the map components.

/** An event target as a DOM element (cross-window safe), or null. */
export function asElement(target: EventTarget | null): Element | null {
  const node = target as Node | null;
  return node && typeof node.instanceOf === "function" && node.instanceOf(Element) ? node : null;
}
