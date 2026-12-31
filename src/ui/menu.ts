// Node context menu (right click, or long press on touch screens). The menu keeps the map it was opened on:
// its edits are computed on that tree and refused if the note changed before an item was clicked.
import { Menu } from "obsidian";
import { sameNode } from "../core/parse";
import type { MindNode } from "../core/types";
import { isCollapsed } from "../core/visible";
import type { MindMapView } from "./view";

export function buildMenu(view: MindMapView, pressed: MindNode | null): Menu {
  const menu = new Menu();
  const c = view.canvas;
  const tree = view.tree;
  // A long press picks its node half a second before the menu opens; the map may have been redrawn since.
  const node = pressed && tree ? sameNode(tree, pressed) : null;
  if (node && tree) {
    c.select(node);
    if (node.line >= 0)
      menu.addItem((i) => i.setTitle("Open in editor").setIcon("file-text").onClick(() => view.activate(node, "enter")));
    menu.addItem((i) => i.setTitle("Edit text").setIcon("pencil").onClick(() => view.edits.startEdit(node)));
    menu.addItem((i) =>
      i.setTitle("Add child").setIcon("corner-down-right").onClick(() => void view.edits.insert(node, "child", tree)),
    );
    if (node.parent)
      menu.addItem((i) =>
        i.setTitle("Add sibling").setIcon("plus").onClick(() => void view.edits.insert(node, "sibling", tree)),
      );
    if (node.children.length)
      menu.addItem((i) =>
        i
          .setTitle(isCollapsed(node, c.collapsed) ? "Expand" : "Collapse")
          .setIcon("chevrons-up-down")
          .onClick(() => c.toggleNode(node)),
      );
    menu.addSeparator();
  }
  menu.addItem((i) => i.setTitle("Expand all").setIcon("unfold-vertical").onClick(() => c.expandAll()));
  menu.addItem((i) => i.setTitle("Collapse all").setIcon("fold-vertical").onClick(() => c.collapseAll()));
  menu.addItem((i) => i.setTitle("Fit to view").setIcon("maximize").onClick(() => c.fit()));
  menu.addSeparator();
  addExportItems(menu, view);
  return menu;
}

function addExportItems(menu: Menu, view: MindMapView): void {
  menu.addItem((i) => i.setTitle("Export as PNG").setIcon("image").onClick(() => void view.exportAs("png")));
  menu.addItem((i) => i.setTitle("Export as SVG").setIcon("file-code").onClick(() => void view.exportAs("svg")));
}

export function buildExportMenu(view: MindMapView): Menu {
  const menu = new Menu();
  addExportItems(menu, view);
  return menu;
}
