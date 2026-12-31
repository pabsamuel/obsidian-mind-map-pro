// Inline Markdown → styled text segments for display. The raw text is never modified; this is display only.
// Supports **bold**, *italic*, ~~strike~~, ==highlight==, `code`, $math$, [[wiki|alias]], [text](url),
// ![[embeds]], #tags and backslash escapes. HTML tags are dropped (never interpreted).

export interface Segment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  mark?: boolean;
  code?: boolean;
  tag?: boolean;
  /** Link target: a wiki link path (internal) or a URL (external). */
  link?: { target: string; internal: boolean };
}

type Style = Omit<Segment, "text">;

const PAIRS: [string, keyof Style][] = [
  ["**", "bold"],
  ["__", "bold"],
  ["~~", "strike"],
  ["==", "mark"],
  ["*", "italic"],
  ["_", "italic"],
];

function push(out: Segment[], text: string, style: Style): void {
  if (!text) return;
  const last = out[out.length - 1];
  const same =
    last &&
    !last.link &&
    !style.link &&
    !last.tag &&
    !style.tag &&
    last.bold === style.bold &&
    last.italic === style.italic &&
    last.strike === style.strike &&
    last.mark === style.mark &&
    last.code === style.code;
  if (same) last.text += text;
  else out.push({ text, ...style });
}

/** Wiki link "[[path#heading|alias]]" → label shown and the link target. */
export function wikiLabel(inner: string): { label: string; target: string } {
  const bar = inner.indexOf("|");
  const target = (bar >= 0 ? inner.slice(0, bar) : inner).trim();
  if (bar >= 0) return { label: inner.slice(bar + 1).trim(), target };
  const hash = target.indexOf("#");
  const file = hash >= 0 ? target.slice(0, hash) : target;
  const sub = hash >= 0 ? target.slice(hash + 1).replace(/^\^/, "") : "";
  const label = file && sub ? `${file} > ${sub}` : file || sub;
  return { label, target };
}

/** Next unescaped `delim`; inside a run of the same character ("***") the last possible position wins. */
function closing(s: string, from: number, delim: string): number {
  let i = s.indexOf(delim, from);
  while (i >= 0 && s[i - 1] === "\\") i = s.indexOf(delim, i + 1);
  const ch = delim[0];
  if (i >= 0 && delim === ch!.repeat(delim.length)) while (s[i + delim.length] === ch) i++;
  return i;
}

function parseInto(s: string, style: Style, out: Segment[]): void {
  let buf = "";
  const flush = () => {
    push(out, buf, style);
    buf = "";
  };
  let i = 0;
  while (i < s.length) {
    const ch = s[i]!;
    const rest = s.slice(i);
    if (ch === "\\" && i + 1 < s.length && /[\\`*_{}[\]()#+\-.!|~=$<>]/.test(s[i + 1]!)) {
      buf += s[i + 1];
      i += 2;
      continue;
    }
    if (ch === "`") {
      const end = s.indexOf("`", i + 1);
      if (end > i) {
        flush();
        push(out, s.slice(i + 1, end), { ...style, code: true });
        i = end + 1;
        continue;
      }
    }
    if (ch === "$" && s[i + 1] !== " " && s[i + 1] !== "$") {
      const end = closing(s, i + 1, "$");
      if (end > i + 1 && s[end - 1] !== " ") {
        flush();
        push(out, s.slice(i + 1, end), { ...style, code: true });
        i = end + 1;
        continue;
      }
    }
    const wiki = /^!?\[\[([^\]\n]+)\]\]/.exec(rest);
    if (wiki) {
      flush();
      const { label, target } = wikiLabel(wiki[1]!);
      push(out, label, { ...style, link: { target, internal: true } });
      i += wiki[0].length;
      continue;
    }
    const md = /^(!?)\[([^\]\n]*)\]\(([^)\s]+|<[^>\n]+>)(?:\s+"[^"\n]*")?\)/.exec(rest);
    if (md) {
      flush();
      const target = md[3]!.replace(/^<|>$/g, "");
      const internal = !/^[a-z][a-z0-9+.-]*:/i.test(target);
      const label = md[2] || target;
      if (md[1]) push(out, label, style);
      else parseInto(label, { ...style, link: { target: decodeTarget(target), internal } }, out);
      i += md[0].length;
      continue;
    }
    const tag = /^#[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*/u.exec(rest);
    if (tag && (i === 0 || /\s/.test(s[i - 1]!))) {
      flush();
      push(out, tag[0], { ...style, tag: true });
      i += tag[0].length;
      continue;
    }
    const html = /^<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>/.exec(rest);
    if (html) {
      i += html[0].length;
      continue;
    }
    const pair = PAIRS.find(([d]) => rest.startsWith(d));
    if (pair && s[i + pair[0].length] !== " ") {
      const [d, key] = pair;
      const end = closing(s, i + d.length, d);
      const intraword =
        d[0] === "_" && ((i > 0 && /\w/.test(s[i - 1]!)) || /\w/.test(s[end + d.length] ?? ""));
      if (end > i + d.length && s[end - 1] !== " " && !intraword && !style[key]) {
        flush();
        parseInto(s.slice(i + d.length, end), { ...style, [key]: true }, out);
        i = end + d.length;
        continue;
      }
    }
    buf += ch;
    i++;
  }
  flush();
}

function decodeTarget(t: string): string {
  try {
    return decodeURI(t);
  } catch {
    return t;
  }
}

export function parseInline(raw: string): Segment[] {
  const out: Segment[] = [];
  parseInto(raw, {}, out);
  return out;
}

export function plainText(segments: Segment[]): string {
  return segments.map((s) => s.text).join("");
}
