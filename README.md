# Mind Map Pro

See the note you are writing as a mind map, live. Mind Map Pro turns the headings and lists of the active note into an interactive map in the sidebar that updates as you type. Click a node to jump to its line. With a Pro license you can also edit the note from the map: rename nodes, add new ones and drag branches to reorder or reparent them.

> **Payment is required for full access.** The core mind map is free with no time limit. Editing from the map, drag and drop, radial layout, SVG and high-resolution PNG export and `mindmap` code blocks need a one-time Pro license (see [Free and Pro](#free-and-pro)).

## Features

- **Live map of the active note.** Headings and nested bullet, numbered and task lists become branches. Frontmatter, code blocks, math, comments, quotes and tables are ignored. Wiki links, bold, italic, highlights, inline code and tags are shown as written.
- **Follows you.** Switch notes and the map follows, or pin it to one note.
- **Navigate.** Collapse and expand branches, zoom, pan, fit to view, keyboard navigation, click a node to move the editor to its line.
- **Readable in any theme.** Colors come from your theme (light or dark), by branch, by level or a single color.
- **Per-note options** in frontmatter (below).
- **Export** the map as PNG.
- **Works on mobile.** Pan with one finger, pinch to zoom, tap to select, long-press for the menu.

## Free and Pro

| | Free | Pro |
|---|---|---|
| Live mind map of the active note, collapse/expand, zoom, pan, fit | ✓ | ✓ |
| Keyboard navigation, click to jump to the line, follows the cursor | ✓ | ✓ |
| Left-to-right, right-to-left and top-to-bottom layouts | ✓ | ✓ |
| Per-note frontmatter options, colors, mobile | ✓ | ✓ |
| PNG export | 1x | up to 4x |
| Edit node text from the map (double-click or F2) | | ✓ |
| Add child and sibling nodes from the map (Tab, Shift+Enter) | | ✓ |
| Drag and drop to reorder and reparent (rewrites the Markdown) | | ✓ |
| Radial layout | | ✓ |
| SVG export | | ✓ |
| `mindmap` code blocks in reading view | | ✓ |

Pro is a **one-time payment of $19** (before applicable VAT or sales tax) per person, for all your vaults and devices, including future updates. Buy it at [product website](https://atesensoftware.com/obsidian-mind-map/). Payments are handled by Paddle, our reseller. After verified payment the product page delivers the licence key in your browser. Save your recovery file and paste the key in **Settings → Mind Map Pro → License key**. Full refunds within 14 days of purchase: write to support@atesensoftware.com or use [paddle.net](https://paddle.net).

## Privacy and network use

- Mind Map Pro **does not use the network**. Nothing about your notes ever leaves your device.
- License keys are checked **offline**, on your device, with a digital signature (Ed25519). No account, no sign-in, no activation server.
- **No telemetry**, no analytics, no ads.
- The **Buy a license** and **Lost your key?** buttons in the settings only open our website in your browser.
- Writing to notes (Pro) only changes the lines you edit or move, plus the numbers of ordered list items that need renumbering and a blank line where one keeps Markdown from joining blocks. Every other line keeps its exact bytes, including its line ending (LF or CRLF). The plugin never deletes notes.
- Before anything is written, the new text is parsed again and must give exactly the expected map; otherwise nothing is written. If the note changed after the map was drawn (you typed, a sync tool or another plugin edited it), the edit is refused with a notice instead of being applied to the newer text.
- **Undo:** edits to a note that is open in an editor (also in a background tab) go through that editor, so Ctrl/Cmd+Z in the note undoes them. For a note that is not open, the plugin asks first: open the note and change it (undo works), change it without undo, or cancel. Obsidian's File recovery core plugin keeps earlier versions either way.

## How to use

Open a note and run **Mind Map Pro: Open mind map** from the command palette (or click the ribbon icon). The map opens in the right sidebar; change this under **Settings → Mind Map Pro → Open the mind map in**.

Mouse and touch:

| Action | Mouse / trackpad | Touch |
|---|---|---|
| Select a node, move the editor to its line | Click | Tap |
| Collapse or expand | Click the dot next to the node | Tap the dot |
| Pan | Drag the background, scroll | Drag with one finger |
| Zoom | Ctrl/Cmd + scroll, pinch | Pinch |
| In a `mindmap` code block | Scroll moves the page; click the map first to pan with the wheel; Ctrl/Cmd + scroll zooms | Swipe up/down scrolls the page; swipe sideways pans; pinch zooms |
| Open a link in a node | Ctrl/Cmd + click | |
| Menu | Right-click | Long press |
| Edit text (Pro) | Double-click | Double tap |
| Move a branch (Pro) | Drag the node onto another node: top or bottom edge = before/after, middle = inside | Long press, then drag |

Keyboard (click the map first):

| Key | Action |
|---|---|
| Arrow keys | Move between nodes (follows the layout direction) |
| Home / End | First / last node |
| Space | Collapse or expand |
| Enter | Open the node's line in the editor |
| F2 | Edit text (Pro) |
| Tab / Shift+Enter | Add a child / a sibling (Pro) |
| + / - / 0 | Zoom in / out / fit |
| Escape | Clear the selection or cancel a drag |

How the note becomes a map: a single top-level `# Heading` becomes the root (otherwise the note's name is the root). Headings nest by level, list items nest by indentation under the nearest heading, following CommonMark: a nested item starts at or right of its parent's text column. Moving a heading moves its whole section and changes its level and the levels of its sub-headings. Moving a list item moves it with its children and everything attached to it (continuation lines, code blocks, callouts, tables) and re-indents all of it by column, so tabs and spaces can be mixed. A moved or new item takes the marker style of the list it joins, and ordered lists are renumbered from their first number (lists written as `1. 1. 1.` keep that style).

### Per-note options

Add any of these to the note's frontmatter:

```yaml
---
mindmap-layout: tb        # lr, rl, tb or radial (Pro)
mindmap-expand: 2         # levels shown when the note opens (0 = all)
mindmap-spacing: compact  # compact, normal or wide
mindmap-color: depth      # branch, depth or mono
---
```

### Code blocks (Pro)

````markdown
```mindmap
# Launch
## Product
- Landing page
- Pricing
## Channels
- Forum
- Newsletter
```
````

The block's outline is drawn as a map you can pan, zoom and collapse. A frontmatter header inside the block sets the same options as above.

## Commands

Open mind map · Open mind map in a new tab · Fit mind map to view · Expand all nodes · Collapse all nodes · Export mind map as PNG · Export mind map as SVG · Pin or unpin mind map to the current note.

## Limits

- Up to 5,000 nodes per note are shown; notes longer than 3,000,000 characters are not drawn. When a note has more than 5,000 nodes the map is read-only (edit the note itself).
- Setext headings (underlined with `===` or `---`) are not treated as headings, and their underline never becomes a list item.
- A heading inside a list item, list-like lines inside HTML blocks, comments (`%%`, `<!-- -->`), math and code (fenced or indented) never become nodes.
- A heading cannot be moved under a list item, and moves that would need a heading level deeper than 6 are refused.
- An edit whose result would not parse back exactly as shown on the map (for example a name that opens a `%%` comment) is refused; edit such notes directly.

## About

Mind Map Pro is an independent project by Atesen Software, written from scratch. It is not a fork of, and not affiliated with, the earlier "Mind Map" plugin. It does not use markmap or d3: the parser, layout (a non-layered tidy tree) and renderer are its own code, about 135 KB unminified.

The source is MIT licensed, including the license check, which runs locally. If Mind Map Pro is useful to you, please buy a license: it pays for the time spent on it.

- Support: support@atesensoftware.com
- Website, privacy policy, terms and refunds: https://atesensoftware.com/obsidian-mind-map/
- Legal: Atesen Software
