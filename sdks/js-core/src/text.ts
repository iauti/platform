/**
 * Spec §10.1: the Markdown that IAUTI Platform text may contain, read into blocks an app can render with
 * its own text views. Pure and small on purpose: every SDK implements the same rules and passes the
 * same conformance cases (spec/conformance/text.json), so a message looks the same everywhere.
 */

/** A run of text. Strings may contain "\n" (a line break inside the block). */
export type TextInline = string | { b: TextInline[] } | { i: TextInline[] } | { a: string; c: TextInline[] };

export type TextBlock =
  | { p: TextInline[] }
  | { ul: TextInline[][] }
  | { ol: TextInline[][]; start: number };

const BULLET = /^\s*[-*+]\s+(.*)$/;
const ORDERED = /^\s*(\d{1,9})[.)]\s+(.*)$/;
const PUNCTUATION = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
const SAFE_URL = /^(https?:\/\/|mailto:)/i;

/** Markdown (spec §10.1) → blocks. Never throws: anything it does not know stays as text. */
export function parseText(source: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [];
  let list: { kind: 'ul' | 'ol'; start: number; items: string[] } | null = null;

  const flushPara = () => {
    if (para.length) blocks.push({ p: parseInline(para.join('\n')) });
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map((s) => parseInline(s));
    const last = blocks[blocks.length - 1];
    // A blank line between items does not split the list.
    if (list.kind === 'ul' && last && 'ul' in last) last.ul.push(...items);
    else if (list.kind === 'ol' && last && 'ol' in last) last.ol.push(...items);
    else blocks.push(list.kind === 'ul' ? { ul: items } : { ol: items, start: list.start });
    list = null;
  };

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }
    const bullet = BULLET.exec(line);
    const ordered = bullet ? null : ORDERED.exec(line);
    if (bullet || ordered) {
      const kind = bullet ? 'ul' : 'ol';
      flushPara();
      if (list && list.kind !== kind) flushList();
      if (!list) list = { kind, start: ordered ? Number(ordered[1]) : 1, items: [] };
      list.items.push((bullet ? bullet[1] : ordered![2])!.trim());
    } else if (list && /^\s/.test(line)) {
      // An indented line continues the item above it.
      list.items[list.items.length - 1] += '\n' + line.trim();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return blocks;
}

/** One block's text → inlines: escapes, links, bold, italic. */
export function parseInline(s: string): TextInline[] {
  const out: TextInline[] = [];
  let text = '';
  const push = (node: TextInline) => {
    if (text) out.push(text);
    text = '';
    out.push(node);
  };
  let i = 0;
  while (i < s.length) {
    const ch = s[i]!;
    if (ch === '\\' && i + 1 < s.length && PUNCTUATION.includes(s[i + 1]!)) {
      text += s[i + 1];
      i += 2;
      continue;
    }
    if (ch === '<') {
      const m = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.exec(s.slice(i));
      if (m) {
        push({ a: m[1]!, c: [m[1]!] });
        i += m[0].length;
        continue;
      }
    }
    if (ch === '[') {
      const link = readLink(s, i);
      if (link) {
        const label = parseInline(link.label);
        if (SAFE_URL.test(link.url)) push({ a: link.url, c: label });
        else for (const node of label) typeof node === 'string' ? (text += node) : push(node);
        i = link.end;
        continue;
      }
    }
    if (ch === '*' || ch === '_') {
      // "***both***": bold and italic at once.
      const triple = ch + ch + ch;
      if (s.startsWith(triple, i) && canOpen(s, i, triple)) {
        const close = findClose(s, i + 3, triple);
        if (close > 0) {
          push({ b: [{ i: parseInline(s.slice(i + 3, close)) }] });
          i = close + 3;
          continue;
        }
      }
      const double = s[i + 1] === ch;
      const delim = double ? ch + ch : ch;
      const close = canOpen(s, i, delim) ? findClose(s, i + delim.length, delim) : -1;
      if (close > 0) {
        const inner = parseInline(s.slice(i + delim.length, close));
        push(double ? { b: inner } : { i: inner });
        i = close + delim.length;
        continue;
      }
      // Not emphasis: keep the whole run as text so "**" is not read as two "*".
      text += delim;
      i += delim.length;
      continue;
    }
    text += ch;
    i++;
  }
  if (text) out.push(text);
  return out;
}

const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);
const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

function canOpen(s: string, at: number, delim: string): boolean {
  const after = s[at + delim.length];
  if (isSpace(after) || after === delim[0]) return false;
  // "_" inside a word (snake_case) is not emphasis.
  return !(delim[0] === '_' && isWord(s[at - 1]));
}

function canClose(s: string, at: number, delim: string): boolean {
  const before = s[at - 1];
  if (isSpace(before)) return false;
  if (s[at + delim.length] === delim[0] || s[at - 1] === delim[0]) return false;
  return !(delim[0] === '_' && isWord(s[at + delim.length]));
}

/** The next unescaped `delim` that can close, skipping link brackets. -1 when none. */
function findClose(s: string, from: number, delim: string): number {
  for (let j = from; j < s.length; j++) {
    const c = s[j]!;
    if (c === '\\') {
      j++;
      continue;
    }
    if (c === '[') {
      const link = readLink(s, j);
      if (link) {
        j = link.end - 1;
        continue;
      }
    }
    if (s.startsWith(delim, j) && j > from && canClose(s, j, delim)) return j;
    // Skip over a run of the other width so "**" never closes "*" and the reverse.
    if (c === delim[0]) while (s[j + 1] === c) j++;
  }
  return -1;
}

/** `[label](url)` starting at `at`, or null. */
function readLink(s: string, at: number): { label: string; url: string; end: number } | null {
  let j = at + 1;
  for (; j < s.length && s[j] !== ']'; j++) {
    if (s[j] === '\\') j++;
    else if (s[j] === '[') return null;
  }
  if (s[j] !== ']' || s[j + 1] !== '(') return null;
  // Balanced parentheses may appear in the address: [x](https://w.org/A_(b)).
  let close = -1;
  for (let k = j + 2, depth = 0; k < s.length; k++) {
    if (s[k] === '(') depth++;
    else if (s[k] === ')' && depth-- === 0) {
      close = k;
      break;
    }
  }
  if (close < 0) return null;
  const url = s.slice(j + 2, close).trim();
  if (!url || /\s/.test(url)) return null;
  return { label: s.slice(at + 1, j), url, end: close + 1 };
}

/** Blocks → plain text, for a native alert or an accessibility label. */
export function textToPlain(blocks: TextBlock[]): string {
  const inline = (nodes: TextInline[]): string =>
    nodes.map((n) => (typeof n === 'string' ? n : 'b' in n ? inline(n.b) : 'i' in n ? inline(n.i) : inline(n.c))).join('');
  return blocks
    .map((b) =>
      'p' in b
        ? inline(b.p)
        : 'ul' in b
          ? b.ul.map((item) => `• ${inline(item)}`).join('\n')
          : b.ol.map((item, k) => `${b.start + k}. ${inline(item)}`).join('\n'),
    )
    .join('\n\n');
}
