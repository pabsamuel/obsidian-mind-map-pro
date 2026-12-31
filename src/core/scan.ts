// Line classification. Frontmatter, fenced code, math, comments and HTML blocks are opaque regions; headings
// and list items are parsed into prefix / text / suffix so that prefix + text + suffix === the original line.
// Everything that depends on context (which list item a line belongs to, lazy lines, indented code, a heading
// inside a list item) is decided by parse.ts.
import { hasOwn } from "./own";
import type { HeadingParts, ListParts } from "./types";

/**
 * How a non-structural line takes part in block structure:
 * - `para`: paragraph text — continues the paragraph above it (also lazily), and can be continued;
 * - `quote`: a quote / callout or table row — starts a block, but the next plain line can continue it;
 * - `block`: starts a block that cannot be continued (fence, math, comment or HTML opener, thematic break);
 * - `inner`: inside an opaque region — belongs wherever the region's first line belongs.
 */
export type Role = "para" | "quote" | "block" | "inner";

export type LineInfo =
  | { kind: "blank" }
  | { kind: "text"; indent: number; role: Role }
  | { kind: "heading"; indent: number; level: number; prefix: string; text: string; suffix: string; parts: HeadingParts }
  | {
      kind: "list";
      indent: number;
      prefix: string;
      text: string;
      suffix: string;
      parts: ListParts;
      task: "open" | "done" | null;
    };

export interface Scan {
  infos: LineInfo[];
  bodyStart: number;
  frontmatter: Record<string, string>;
}

const TAB = 4;

/** Visual width of `ws` when it starts at column `start` (tabs advance to the next multiple of 4). */
export function widthFrom(start: number, ws: string): number {
  let col = start;
  for (const ch of ws) col = ch === "\t" ? col + TAB - (col % TAB) : col + 1;
  return col - start;
}

/** Visual width of leading whitespace. */
export const indentCols = (ws: string): number => widthFrom(0, ws);

/** Column where an item's content starts: after the marker and 1–4 spaces (5 or more, or none: marker + 1). */
export function contentCol(cols: number, bullet: string, gap: string, empty: boolean): number {
  const after = cols + bullet.length;
  const g = widthFrom(after, gap);
  return empty || g === 0 || g > 4 ? after + 1 : after + g;
}

const HEADING = /^( {0,3})(#{1,6})(?:([ \t]+)(.*?))?$/;
const LIST = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+|$)(.*)$/;
const THEMATIC = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const FENCE = /^([ \t]*)(`{3,}|~{3,})(.*)$/;
const CHECKBOX = /^\[([ xX/\-><!?*])\][ \t]+/;
const BLOCK_ID = /([ \t]+\^[A-Za-z0-9-]+)$/;
const CLOSING = /([ \t]+#+)$/;
const TRAILING_WS = /([ \t]+)$/;
// CommonMark HTML blocks: 1 = raw text tags (until the closing tag), 6 = block tags and 7 = any complete tag
// alone on its line (both until a blank line; 7 cannot interrupt a paragraph).
const HTML1 = /^<(script|pre|style|textarea)(?:[\s>]|$)/i;
const HTML1_END = /<\/(?:script|pre|style|textarea)>/i;
const HTML6 =
  /^<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?:\s|\/?>|$)/i;
const HTML7 =
  /^(?:<[A-Za-z][A-Za-z0-9-]*(?:\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>|<\/[A-Za-z][A-Za-z0-9-]*\s*>)\s*$/;

const percents = (s: string): number => s.split("%%").length - 1;

/** Split trailing "\r", trailing spaces, block id (and for headings, closing hashes) into a suffix. */
function splitSuffix(body: string, heading: boolean): { text: string; suffix: string } {
  let text = body;
  let suffix = "";
  const take = (re: RegExp): boolean => {
    const m = re.exec(text);
    if (!m) return false;
    suffix = m[1]! + suffix;
    text = text.slice(0, text.length - m[1]!.length);
    return true;
  };
  take(TRAILING_WS);
  take(BLOCK_ID);
  if (heading) {
    if (/^#+$/.test(text)) {
      suffix = text + suffix;
      text = "";
    } else take(CLOSING);
  }
  take(TRAILING_WS);
  return { text, suffix };
}

function heading(raw: string, cr: string): LineInfo | null {
  const m = HEADING.exec(raw);
  if (!m) return null;
  const lead = m[1]!;
  const hashes = m[2]!;
  const gap = m[3] ?? "";
  if (!gap && raw.length > lead.length + hashes.length) return null;
  const { text, suffix } = splitSuffix(m[4] ?? "", true);
  return {
    kind: "heading",
    indent: lead.length,
    level: hashes.length,
    prefix: lead + hashes + gap,
    text,
    suffix: suffix + cr,
    parts: { lead, hashes: hashes.length, gap },
  };
}

function listItem(raw: string, cr: string): LineInfo | null {
  if (THEMATIC.test(raw)) return null;
  const m = LIST.exec(raw);
  if (!m) return null;
  const indent = m[1]!;
  const bullet = m[2]!;
  const gap = m[3]!;
  let rest = m[4]!;
  let checkbox = "";
  let task: "open" | "done" | null = null;
  const cb = CHECKBOX.exec(rest);
  if (cb) {
    checkbox = cb[0];
    task = cb[1] === " " ? "open" : "done";
    rest = rest.slice(cb[0].length);
  }
  const { text, suffix } = splitSuffix(rest, false);
  const cols = indentCols(indent);
  return {
    kind: "list",
    indent: cols,
    prefix: indent + bullet + gap + checkbox,
    text,
    suffix: suffix + cr,
    parts: { indent, cols, bullet, gap, checkbox, content: contentCol(cols, bullet, gap, m[4]!.trim() === "") },
    task,
  };
}

const unquote = (v: string): string => {
  const t = v.trim();
  if (t.length >= 2 && ((t[0] === '"' && t.endsWith('"')) || (t[0] === "'" && t.endsWith("'"))))
    return t.slice(1, -1);
  return t;
};

const QUOTED = /^(?:"((?:\\.|[^"\\])*)"|'((?:''|[^'])*)')(?:[ \t]+#.*)?$/;

/** A frontmatter value without its YAML comment: "#" at the start or after a space, outside quotes. */
const scalar = (v: string): string => {
  const t = v.trim();
  const q = QUOTED.exec(t);
  return q ? (q[1] ?? q[2]!) : unquote(t.replace(/(^|[ \t])#.*$/, ""));
};

/** Frontmatter: "---" on the first line up to a closing "---" or "...". Only `key: value` lines are kept. */
function frontmatterEnd(lines: string[], values: Record<string, string>): number {
  if ((lines[0] ?? "").replace(/\r$/, "").trimEnd() !== "---") return 0;
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i]!.replace(/\r$/, "");
    if (l.trimEnd() === "---" || l.trimEnd() === "...") return i + 1;
    const kv = /^([A-Za-z0-9_-]+):[ \t]*(.*)$/.exec(l);
    if (kv && !hasOwn(values, kv[1]!)) values[kv[1]!] = scalar(kv[2]!);
  }
  for (const k of Object.keys(values)) delete values[k];
  return 0;
}

/** An opaque region: ends on a line matching `end` (that line included), or before a blank line. */
interface Region {
  end: (raw: string) => boolean;
  /** HTML blocks: end before a blank line, or before a line indented less than the opener. */
  html: number | null;
}

const fenceRegion = (ch: string, len: number): Region => {
  const close = new RegExp(`^[ \\t]*\\${ch}{${len},}[ \\t]*$`);
  return { end: (r) => close.test(r), html: null };
};
const percentRegion: Region = { end: (r) => percents(r) % 2 === 1, html: null };

/** A region opened by this line (the line itself belongs to it), `false` for a one-line block, or null. */
function opener(raw: string, body: string, indent: number, prevPara: boolean): Region | false | null {
  const fence = FENCE.exec(raw);
  if (fence && !(fence[2]![0] === "`" && fence[3]!.includes("`"))) return fenceRegion(fence[2]![0]!, fence[2]!.length);
  if (body.startsWith("$$")) return body.length > 2 && body.trimEnd().endsWith("$$") ? false : { end: (r) => r.trimEnd().endsWith("$$"), html: null };
  if (body.startsWith("%%")) return percents(body) % 2 === 1 ? percentRegion : null;
  if (!body.startsWith("<")) return null;
  if (body.startsWith("<!--")) return body.includes("-->") ? false : { end: (r) => r.includes("-->"), html: null };
  if (HTML1.test(body)) return HTML1_END.test(body) ? false : { end: (r) => HTML1_END.test(r), html: null };
  if (HTML6.test(body) || (!prevPara && HTML7.test(body))) return { end: () => false, html: indent };
  return null;
}

/** Classify every line. `lineCount` excludes the pseudo-line after a final newline. */
export function scanLines(lines: string[], lineCount: number): Scan {
  const frontmatter: Record<string, string> = {};
  const bodyStart = Math.min(frontmatterEnd(lines, frontmatter), lineCount);
  const infos: LineInfo[] = [];
  for (let i = 0; i < bodyStart; i++) infos.push({ kind: "text", indent: 0, role: "inner" });
  let region: Region | null = null;
  let prevPara = false;
  for (let i = bodyStart; i < lineCount; i++) {
    const line = lines[i]!;
    const cr = line.endsWith("\r") ? "\r" : "";
    const raw = cr ? line.slice(0, -1) : line;
    const blankLine = raw.trim() === "";
    const lead = /^[ \t]*/.exec(raw)![0];
    const indent = indentCols(lead);
    if (region?.html != null && (blankLine || indent < region.html)) region = null;
    if (region) {
      if (region.end(raw)) region = null;
      infos.push({ kind: "text", indent, role: "inner" });
      prevPara = false;
      continue;
    }
    if (blankLine) {
      infos.push({ kind: "blank" });
      prevPara = false;
      continue;
    }
    const body = raw.slice(lead.length);
    const open = opener(raw, body, indent, prevPara);
    if (open !== null) {
      region = open || null;
      infos.push({ kind: "text", indent, role: "block" });
      prevPara = false;
      continue;
    }
    let info: LineInfo;
    if (body.startsWith(">") || body.startsWith("|")) info = { kind: "text", indent, role: "quote" };
    else if (THEMATIC.test(raw)) info = { kind: "text", indent, role: "block" };
    else info = heading(raw, cr) ?? listItem(raw, cr) ?? { kind: "text", indent, role: "para" };
    infos.push(info);
    if (info.kind === "text") prevPara = info.role !== "block";
    else prevPara = info.kind === "list" && (info.text !== "" || info.parts.checkbox !== "");
    // An Obsidian comment may start in the middle of a line and run over the following lines.
    if (info.kind !== "text" || info.role === "para") if (percents(raw) % 2 === 1) region = percentRegion;
  }
  return { infos, bodyStart, frontmatter };
}

/** Role of one line on its own (no surrounding context), for the writer's spacing decisions. */
export function roleOf(line: string): "blank" | "heading" | "list" | Role {
  const raw = line.replace(/\r$/, "");
  if (raw.trim() === "") return "blank";
  const lead = /^[ \t]*/.exec(raw)![0];
  const body = raw.slice(lead.length);
  if (opener(raw, body, indentCols(lead), true) !== null) return "block";
  if (body.startsWith(">") || body.startsWith("|")) return "quote";
  if (THEMATIC.test(raw)) return "block";
  if (heading(raw, "")) return "heading";
  if (listItem(raw, "")) return "list";
  return "para";
}
