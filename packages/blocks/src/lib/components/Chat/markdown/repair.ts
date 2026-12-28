/**
 * Streaming tail repair — the "remend" step for the incremental markdown engine.
 *
 * The incremental parser calls {@link repairMarkdownTail} on the *unsettled tail*
 * of the stream before parsing it, so half-arrived syntax renders as its settled
 * form instead of flickering (a dangling `**bold` shows as bold immediately, not
 * as two literal asterisks that vanish on the next chunk).
 *
 * A guess about what comes next, so it is for a text that is still growing: the
 * `[` of `[0, 1)` reads as a link on its way. The parser leaves it out once the
 * text has ended. On text that ends in complete syntax it changes nothing, and it
 * is idempotent — `repairMarkdownTail(repairMarkdownTail(x)) === repairMarkdownTail(x)`.
 *
 * Scope: this operates on the CommonMark/GFM subset the engine renders. Raw HTML
 * is plain text here (no tag balancing), and `$$` math is ordinary text — neither
 * is repaired. Open fenced code blocks are left entirely untouched so the block
 * parser can keep rendering them as an open code block.
 */

import { closesFence, type Fence, openFence } from './fence';
import { endOfBareUrl, matchBrackets, parseDestination } from './inline';
import { type EmphasisMarker, flanking, OpenerStack } from './openers';
import type { MarkdownParseOptions } from './types';

// ── Runs ─────────────────────────────────────────────────────────────────────

function runLength(s: string, i: number, ch: string): number {
  let n = 0;
  while (s[i + n] === ch) n++;
  return n;
}

// ── Fenced code blocks ───────────────────────────────────────────────────────

/**
 * Where the text behind the last fenced code block starts, or `null` when the
 * text ends inside an open one. Nothing in a fence is markup, its own line
 * included: the `~~~` of a closed `~~~md` block reads as an open strikethrough.
 */
function endOfFences(text: string): number | null {
  let open: Fence | null = null;
  let end = 0;
  let offset = 0;
  for (const line of text.split('\n')) {
    offset += line.length + 1;
    if (open === null) open = openFence(line);
    else if (closesFence(line, open)) {
      open = null;
      end = Math.min(offset, text.length);
    }
  }
  return open === null ? end : null;
}

// ── Inline code spans ────────────────────────────────────────────────────────

/** Index of the next backtick run of *exactly* `len` (a code-span closer), or -1. */
function findClosingBacktick(s: string, from: number, len: number): number {
  let i = from;
  while (i < s.length) {
    if (s[i] === '`') {
      const run = runLength(s, i, '`');
      if (run === len) return i;
      i += run;
    } else {
      i++;
    }
  }
  return -1;
}

// ── Link / image detection ───────────────────────────────────────────────────

/** Match the `(` at `open` against its closing `)`, honouring nested parens. */
function findMatchingParen(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Match the `[` at `open` against its closing `]`, honouring nested brackets. */
function findClosingBracket(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '[') depth++;
    else if (c === ']') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

interface Dangling {
  /** Index of the opening `[`. */
  bracket: number;
  isImage: boolean;
  /** Where removal starts — the `!` for images, the `[` otherwise. */
  markStart: number;
}

function makeDangling(s: string, bracket: number): Dangling | null {
  // A blank line inside the candidate means it is settled literal text (a link
  // label cannot span a paragraph break), not a half-streamed link.
  if (s.indexOf('\n\n', bracket) !== -1) return null;
  const isImage =
    bracket >= 1 && s[bracket - 1] === '!' && !(bracket >= 2 && s[bracket - 2] === '\\');
  return { bracket, isImage, markStart: isImage ? bracket - 1 : bracket };
}

/**
 * Find an incomplete link/image whose syntax runs to the end of the text. A
 * construct is complete once its `](url)` or `][ref]` (or a bare closed `[...]`)
 * has arrived; anything short of that is dangling.
 */
function findDanglingConstruct(s: string): Dangling | null {
  let i = 0;
  let lastOpen = -1;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === '\\') {
      i += 2;
      continue;
    }
    if (c === '`') {
      const run = runLength(s, i, '`');
      const close = findClosingBacktick(s, i + run, run);
      if (close === -1) break; // open code span owns the rest of the string
      i = close + run;
      continue;
    }
    if (c === '[') {
      lastOpen = i;
      i++;
      continue;
    }
    if (c === ']' && lastOpen !== -1) {
      const j = i + 1;
      const next = s[j];
      if (next === '(') {
        const cp = findMatchingParen(s, j);
        if (cp === -1) return makeDangling(s, lastOpen); // `[label](url…`
        i = cp + 1;
        lastOpen = -1;
        continue;
      }
      if (next === '[') {
        const cb = findClosingBracket(s, j);
        if (cb === -1) return makeDangling(s, lastOpen); // `[label][ref…`
        i = cb + 1;
        lastOpen = -1;
        continue;
      }
      // Closed bracket with no link/ref continuation → complete/plain `[...]`.
      lastOpen = -1;
      i = j;
      continue;
    }
    i++;
  }
  return lastOpen === -1 ? null : makeDangling(s, lastOpen);
}

function extractLabel(s: string, bracket: number): string {
  const close = findClosingBracket(s, bracket);
  return close === -1 ? s.slice(bracket + 1) : s.slice(bracket + 1, close);
}

/**
 * Strip a trailing incomplete link/image. Links keep their label text (which is
 * then marker-repaired downstream); images are removed whole, since a broken
 * image placeholder is worse than nothing.
 */
function stripDanglingLinkOrImage(text: string): string {
  const found = findDanglingConstruct(text);
  if (found === null) return text;
  if (found.isImage) return text.slice(0, found.markStart);
  return text.slice(0, found.bracket) + extractLabel(text, found.bracket);
}

// ── Emphasis / strike / inline-code marker balancing ─────────────────────────

interface Delim {
  marker: EmphasisMarker;
  len: number;
  canOpen: boolean;
  canClose: boolean;
  inUrl: boolean;
}

interface OpenMarker {
  marker: EmphasisMarker;
  remaining: number;
  inUrl: boolean;
}

/**
 * Tokenize inline markers, skipping escapes, closed code spans and complete links.
 * `openCode` is the length of a trailing unclosed backtick run (0 if none); when
 * set, scanning stops there — everything after an unclosed run is code, not markup.
 */
function scanInline(s: string, autolink: boolean): { tokens: Delim[]; openCode: number } {
  const tokens: Delim[] = [];
  let openCode = 0;
  let brackets: ReturnType<typeof matchBrackets> | undefined;
  let urlEnd = -1;
  let i = 0;
  const n = s.length;
  while (i < n) {
    const c = s[i];
    if (c === '\\') {
      i += 2; // escaped char is literal — the marker after `\` does not count
      continue;
    }
    if (c === '[') {
      brackets ??= matchBrackets(s);
      const close = brackets.get(i)?.close;
      const destination =
        close !== undefined && s[close + 1] === '(' ? parseDestination(s, close + 2) : null;
      if (destination) {
        i = destination.end;
        continue;
      }
    }
    if (i >= urlEnd) {
      urlEnd = endOfBareUrl(s, i);
      // A link then, whose text holds no markup.
      if (autolink && urlEnd !== -1) {
        i = urlEnd;
        continue;
      }
    }
    if (c === '`') {
      const run = runLength(s, i, '`');
      const close = findClosingBacktick(s, i + run, run);
      if (close === -1) {
        // Only close a backtick that plausibly opens a still-streaming span:
        // its content is non-empty and on the same line (a lone trailing
        // backtick, or one with a full prose line after it, is literal in
        // CommonMark — closing it would break the no-op invariant). Content
        // ending in a backtick is skipped too, so the appended closer cannot
        // merge into the run and defeat idempotency.
        const content = s.slice(i + run);
        if (content.length > 0 && !content.includes('\n') && content[content.length - 1] !== '`') {
          openCode = run;
        }
        break;
      }
      i = close + run;
      continue;
    }
    if (c === '*' || c === '_' || c === '~') {
      const run = runLength(s, i, c);
      // A lone `~` is not a marker — only `~~` is strikethrough.
      if (c === '~' && run < 2) {
        i += run;
        continue;
      }
      const { canOpen, canClose } = flanking(c, s[i - 1], s[i + run]);
      // Normalize `~` runs to a single strike delimiter (length 2).
      tokens.push({ marker: c, len: c === '~' ? 2 : run, canOpen, canClose, inUrl: i < urlEnd });
      i += run;
      continue;
    }
    i++;
  }
  return { tokens, openCode };
}

/**
 * Reduce the delimiter run list to the openers still unmatched at the end
 * (bottom-of-stack first). Closers without a matching opener are left as literal
 * text; only genuinely open markers are reported. The `_` of `/_next/` in a bare
 * URL is none, though it pairs like any other: the closer in `**https://a.b**“` is
 * in the URL as well, which goes on to the next space.
 */
function resolveOpenMarkers(tokens: Delim[]): OpenMarker[] {
  const opens = new OpenerStack<OpenMarker>();
  for (const tok of tokens) {
    let remaining = tok.len;
    if (tok.canClose) {
      while (remaining > 0) {
        const idx = opens.find(tok.marker);
        if (idx === -1) break;
        const opener = opens.items[idx];
        let use = tok.marker === '~' ? 2 : opener.remaining >= 2 && remaining >= 2 ? 2 : 1;
        use = Math.min(use, opener.remaining, remaining);
        opener.remaining -= use;
        remaining -= use;
        // Openers stacked above the match cannot pair with this closer.
        opens.cut(opener.remaining === 0 ? idx : idx + 1);
      }
    }
    if (tok.canOpen && remaining > 0) {
      opens.push({ marker: tok.marker, remaining, inUrl: tok.inUrl });
    }
  }
  return opens.items.filter((opener) => !opener.inUrl);
}

// ── Public API ───────────────────────────────────────────────────────────────

/** Whether the text ends in half an escape. */
function endsInEscape(text: string): boolean {
  let from = text.length;
  while (text[from - 1] === '\\') from -= 1;
  return (text.length - from) % 2 === 1;
}

function repairInline(text: string, autolink: boolean): string {
  const linked = stripDanglingLinkOrImage(text);
  // In code a backslash is one.
  const stripped =
    endsInEscape(linked) && scanInline(linked, autolink).openCode === 0
      ? linked.slice(0, -1)
      : linked;
  const { tokens, openCode } = scanInline(stripped, autolink);
  const openMarkers = resolveOpenMarkers(tokens);
  if (openCode === 0 && openMarkers.length === 0) return stripped;
  // Innermost first: an open code span sits inside any open emphasis, and the
  // emphasis stack is innermost-at-top. A marker behind a space closes nothing.
  let out = openCode > 0 ? stripped + '`'.repeat(openCode) : stripped.trimEnd();
  const space = openCode > 0 ? '' : stripped.slice(out.length);
  for (let k = openMarkers.length - 1; k >= 0; k--) {
    out += openMarkers[k].marker.repeat(openMarkers[k].remaining);
  }
  return out + space;
}

/**
 * Repair the unsettled tail of a streamed markdown source: close unpaired inline
 * markers and drop half-arrived links, images and escapes. A no-op on complete syntax.
 * `autolink` as the text will be parsed with.
 */
export function repairMarkdownTail(
  text: string,
  { autolink = false }: MarkdownParseOptions = {}
): string {
  if (text.length === 0) return text;
  const end = endOfFences(text);
  // Inside an open fence, everything is code — leave it exactly as-is.
  if (end === null) return text;
  return text.slice(0, end) + repairInline(text.slice(end), autolink);
}
