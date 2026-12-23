import { type EmphasisMarker, OpenerStack } from './openers';
import type { InlineNode, MarkdownParseOptions } from './types';
import { checkImageUrl, checkLinkUrl } from './url-policy';

/**
 * Inline parser for the streaming-markdown subset: code spans, links/images
 * (inline + reference + shortcut), citations, emphasis (`*`/`_`), strong,
 * strikethrough (`~~`), hard breaks, optional autolinks. Raw HTML is not a
 * concept here; angle brackets are plain text.
 *
 * Two passes: tokenize into a flat list (code/link/image/citation/break/text
 * and emphasis delimiter runs), then match delimiter runs into a tree. The
 * delimiter rules are CommonMark-lite: `*` needs non-space on the inner side,
 * `_` additionally must not sit inside a word, `~~` only pairs as a double.
 *
 * Both passes take time linear in the input. Whatever searches ahead either
 * consumes what it searched or reads the answer from an index built once.
 */

/**
 * How many containers — lists, quotes, links, emphasis, counted together — may
 * enclose a node. A list, quote, link or emphasis below that is shown as its
 * source text. The renderer recurses once per level, so this is what keeps a
 * message inside the call stack.
 */
export const MAX_DEPTH = 32;

export interface InlineContext {
  linkRefs: ReadonlyMap<string, { href: string; title?: string }>;
  options: MarkdownParseOptions;
  /** Length of the longest id in `options.citationIds`; no longer label is looked up. */
  longestCitationId: number;
  /**
   * Fired for `[label][ref]` / `[label]` candidates whose definition is not
   * (yet) known. The incremental parser uses this to know which settled
   * blocks must be invalidated when a late `[ref]: url` definition streams in.
   */
  onUnresolvedRef?: (label: string) => void;
}

// ── Tokenize ─────────────────────────────────────────────────────────────────

type DelimToken = {
  t: 'delim';
  marker: EmphasisMarker;
  length: number;
  canOpen: boolean;
  canClose: boolean;
};

/** A link stays tokens and source until the tree walk knows whether its depth allows one. */
type LinkToken = { t: 'link'; href: string; title?: string; label: Token[]; source: string };

type ImageToken = { t: 'image'; src: string; title?: string; alt: string };

type Token =
  | { t: 'text'; text: string }
  | { t: 'node'; node: InlineNode }
  | LinkToken
  | ImageToken
  | DelimToken;

const PUNCT_BANG = '!';

function isWordChar(ch: string | undefined): boolean {
  if (ch === undefined) return false;
  return /[\p{L}\p{N}_]/u.test(ch);
}

function isSpaceLike(ch: string | undefined): boolean {
  return ch === undefined || /\s/.test(ch);
}

/** Read `pattern`, which is sticky, at exactly `at`. */
function matchAt(pattern: RegExp, input: string, at: number): RegExpExecArray | null {
  pattern.lastIndex = at;
  return pattern.exec(input);
}

/** `depth` is the number of containers around `input`. */
export function parseInlines(input: string, ctx: InlineContext, depth: number): InlineNode[] {
  return buildTree(tokenize(input, ctx, false), ctx, depth);
}

function tokenize(input: string, ctx: InlineContext, insideLink: boolean): Token[] {
  const tokens: Token[] = [];
  let text = '';
  const flush = () => {
    if (text.length > 0) {
      tokens.push({ t: 'text', text });
      text = '';
    }
  };
  let brackets: Map<number, Bracket> | undefined;
  let lastBackticks: Map<number, number> | undefined;

  let i = 0;
  while (i < input.length) {
    const ch = input[i];

    // Backslash escapes — the escaped char becomes literal text.
    if (ch === '\\' && i + 1 < input.length) {
      const next = input[i + 1];
      if (next === '\n') {
        flush();
        tokens.push({ t: 'node', node: { kind: 'break' } });
      } else {
        text += next;
      }
      i += 2;
      continue;
    }

    // Hard break: two+ spaces before newline. Soft break renders as a space.
    if (ch === '\n') {
      const hard = text.endsWith('  ');
      let end = text.length;
      while (text[end - 1] === ' ' || text[end - 1] === '\t') end -= 1;
      text = text.slice(0, end);
      flush();
      if (hard) tokens.push({ t: 'node', node: { kind: 'break' } });
      else text += ' ';
      i += 1;
      continue;
    }

    // Code spans: a backtick run closed by an equally long run.
    if (ch === '`') {
      let runLen = 1;
      while (input[i + runLen] === '`') runLen += 1;
      const from = i + runLen;
      const mayClose = !lastBackticks || (lastBackticks.get(runLen) ?? -1) >= from;
      const close = mayClose ? findCodeSpanClose(input, from, runLen) : -1;
      if (close === -1) lastBackticks ??= lastBacktickRuns(input);
      if (close !== -1) {
        flush();
        let code = input.slice(i + runLen, close).replace(/\n/g, ' ');
        if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '') {
          code = code.slice(1, -1);
        }
        tokens.push({ t: 'node', node: { kind: 'code', text: code } });
        i = close + runLen;
      } else {
        text += input.slice(i, i + runLen);
        i += runLen;
      }
      continue;
    }

    // Images / links / citations / reference links.
    const isImage = ch === PUNCT_BANG && input[i + 1] === '[';
    if ((ch === '[' && !insideLink) || isImage) {
      brackets ??= matchBrackets(input);
      const parsed = parseBracketConstruct(input, i, isImage, brackets, ctx);
      if (parsed) {
        flush();
        tokens.push(parsed.token);
        i = parsed.end;
        continue;
      }
    }

    // Fullwidth citation markers 【id】 (some models emit these).
    if (ch === '【') {
      const parsed = tryFullwidthCitation(input, i, ctx);
      if (parsed) {
        flush();
        tokens.push({ t: 'node', node: parsed.node });
        i = parsed.end;
        continue;
      }
    }

    // Emphasis / strike delimiter runs.
    if (ch === '*' || ch === '_' || ch === '~') {
      let runLen = 1;
      while (input[i + runLen] === ch) runLen += 1;
      const before = i > 0 ? input[i - 1] : undefined;
      const after = input[i + runLen];
      let canOpen = !isSpaceLike(after);
      let canClose = !isSpaceLike(before);
      if (ch === '_') {
        // No intraword emphasis for underscores (snake_case stays intact).
        if (isWordChar(before) && isWordChar(after)) {
          canOpen = false;
          canClose = false;
        }
      }
      if (ch === '~' && runLen < 2) {
        // Single tilde is plain text (20~25°C).
        text += input.slice(i, i + runLen);
        i += runLen;
        continue;
      }
      if (canOpen || canClose) {
        flush();
        tokens.push({ t: 'delim', marker: ch, length: runLen, canOpen, canClose });
      } else {
        text += input.slice(i, i + runLen);
      }
      i += runLen;
      continue;
    }

    // GFM-style autolinks (opt-in).
    if (ctx.options.autolink && (ch === 'h' || ch === 'H') && !isWordChar(input[i - 1])) {
      const match = matchAt(AUTOLINK, input, i);
      if (match) {
        let end = i + match[0].length;
        while ('.,;:!?)]'.includes(input[end - 1])) end -= 1;
        const url = input.slice(i, end);
        flush();
        tokens.push({ t: 'link', href: url, label: [{ t: 'text', text: url }], source: url });
        i = end;
        continue;
      }
    }

    text += ch;
    i += 1;
  }
  flush();
  return tokens;
}

/**
 * Where the last backtick run of each length starts, built once a run has found
 * no partner. The next one without a partner is then known without a search: a
 * text can hold runs of many lengths, and each would search to the end.
 */
function lastBacktickRuns(input: string): Map<number, number> {
  const last = new Map<number, number>();
  for (const run of input.matchAll(/`+/g)) last.set(run[0].length, run.index);
  return last;
}

function findCodeSpanClose(input: string, from: number, runLen: number): number {
  let i = from;
  while (i < input.length) {
    if (input[i] === '`') {
      let len = 1;
      while (input[i + len] === '`') len += 1;
      if (len === runLen) return i;
      i += len;
    } else {
      i += 1;
    }
  }
  return -1;
}

// ── Bracket constructs: links, images, references, citations ────────────────

const AUTOLINK = /https?:\/\/[^\s<>]+/iy;
const CITATION_FULLWIDTH = /【([^】\n]{1,64})】/y;
/** `<…>` around a link destination; an inner `<`, escaped or not, makes it text. */
const ANGLE_DESTINATION = /<([^<>]*)>/y;

interface Bracket {
  close: number;
  /** Whether another `]` stands inside, escaped or not. */
  holdsClose: boolean;
}

/** The `]` that closes each `[`, by the position of the `[`. */
function matchBrackets(input: string): Map<number, Bracket> {
  const pairs = new Map<number, Bracket>();
  const open: number[] = [];
  let lastClose = -1;
  for (const { 0: found, index } of input.matchAll(/\\[\s\S]|[[\]]/g)) {
    if (found === '[') {
      open.push(index);
    } else if (found === ']') {
      const start = open.pop();
      if (start !== undefined) pairs.set(start, { close: index, holdsClose: lastClose > start });
      lastClose = index;
    } else if (found === '\\]') {
      lastClose = index;
    }
  }
  return pairs;
}

function parseBracketConstruct(
  input: string,
  start: number,
  isImage: boolean,
  brackets: ReadonlyMap<number, Bracket>,
  ctx: InlineContext
): { token: Token; end: number } | null {
  const openBracket = isImage ? start + 1 : start;
  const bracket = brackets.get(openBracket);
  if (!bracket) return null;
  const label = input.slice(openBracket + 1, bracket.close);
  const afterLabel = bracket.close + 1;

  const target = (href: string, title: string | undefined, end: number) => ({
    token: isImage
      ? ({ t: 'image', src: href, title, alt: label } as const)
      : ({
          t: 'link',
          href,
          title,
          // Link text is parsed without nested links (CommonMark rule).
          label: tokenize(label, ctx, true),
          source: input.slice(start, end)
        } as const),
    end
  });

  // Inline destination: [label](dest "title")
  if (input[afterLabel] === '(') {
    const dest = parseDestination(input, afterLabel + 1);
    return dest && target(dest.href, dest.title, dest.end);
  }

  // Reference: [label][ref] — empty ref falls back to the label.
  if (input[afterLabel] === '[') {
    const refClose = input.indexOf(']', afterLabel + 1);
    if (refClose !== -1) {
      const ref = input.slice(afterLabel + 1, refClose);
      if (!ref && bracket.holdsClose) return null;
      const refLabel = (ref || label).trim().toLowerCase();
      const def = ctx.linkRefs.get(refLabel);
      if (def) return target(def.href, def.title, refClose + 1);
      ctx.onUnresolvedRef?.(refLabel);
      return null;
    }
  }

  if (!isImage) {
    // Citation marker [id] — only for known ids, so prose like [1] survives.
    if (label.length <= ctx.longestCitationId && ctx.options.citationIds?.has(label)) {
      return { token: { t: 'node', node: { kind: 'citation', id: label } }, end: afterLabel };
    }
    // Shortcut reference [label]. No definition has a `]` in its label.
    if (bracket.holdsClose) return null;
    const shortcutLabel = label.trim().toLowerCase();
    const def = ctx.linkRefs.get(shortcutLabel);
    if (def) return target(def.href, def.title, afterLabel);
    if (shortcutLabel.length > 0) ctx.onUnresolvedRef?.(shortcutLabel);
  }
  return null;
}

/** Parse citation markers of the form 【id】 (some models emit fullwidth brackets). */
export function tryFullwidthCitation(
  input: string,
  at: number,
  ctx: InlineContext
): { node: InlineNode; end: number } | null {
  const match = matchAt(CITATION_FULLWIDTH, input, at);
  if (match && ctx.options.citationIds?.has(match[1])) {
    return { node: { kind: 'citation', id: match[1] }, end: at + match[0].length };
  }
  return null;
}

function parseDestination(
  input: string,
  from: number
): { href: string; title?: string; end: number } | null {
  let i = from;
  while (i < input.length && /[ \t\n]/.test(input[i])) i += 1;
  let href = '';
  let depth = 0;
  if (input[i] === '<') {
    const angle = matchAt(ANGLE_DESTINATION, input, i);
    if (!angle) return null;
    href = angle[1];
    i += angle[0].length;
  } else {
    while (i < input.length) {
      const ch = input[i];
      if (ch === '\\' && i + 1 < input.length) {
        href += input[i + 1];
        i += 2;
        continue;
      }
      if (/[\s]/.test(ch)) break;
      if (ch === '(') {
        depth += 1;
        // CommonMark § 6.3 allows a limit. Without one, every `](` in a row of
        // them reads to the end of the text.
        if (depth > MAX_DEPTH) return null;
      }
      if (ch === ')') {
        if (depth === 0) break;
        depth -= 1;
      }
      href += ch;
      i += 1;
    }
  }
  while (i < input.length && /[ \t\n]/.test(input[i])) i += 1;
  let title: string | undefined;
  const quote = input[i];
  if (quote === '"' || quote === "'") {
    const close = input.indexOf(quote, i + 1);
    if (close === -1) return null;
    title = input.slice(i + 1, close);
    i = close + 1;
    while (i < input.length && /[ \t\n]/.test(input[i])) i += 1;
  }
  if (input[i] !== ')') return null;
  return { href, title, end: i + 1 };
}

function makeLink(
  href: string,
  title: string | undefined,
  children: InlineNode[],
  ctx: InlineContext
): InlineNode {
  const check = checkLinkUrl(href, ctx.options.urlPolicy);
  if (check.ok) return { kind: 'link', href: check.href, title, children };
  return { kind: 'link', href: '', title, children, blocked: true };
}

function makeImage(
  src: string,
  alt: string,
  title: string | undefined,
  ctx: InlineContext
): InlineNode {
  const check = checkImageUrl(src, ctx.options.urlPolicy);
  if (check.ok) return { kind: 'image', src: check.href, alt, title };
  return { kind: 'image', src: '', alt, title, blocked: true };
}

// ── Delimiter matching (emphasis / strong / strike) ──────────────────────────

interface OpenDelim {
  tokenIndex: number;
  marker: EmphasisMarker;
  remaining: number;
}

interface Span {
  openToken: number;
  closeToken: number;
  /** Marker characters it takes from the run at either end. */
  length: number;
  kind: 'em' | 'strong' | 'strike';
}

/** Resolve delimiter runs into pairs, innermost first. The pairs nest strictly. */
function pairDelimiters(tokens: Token[]): Span[] {
  const opens = new OpenerStack<OpenDelim>();
  const spans: Span[] = [];
  tokens.forEach((token, index) => {
    if (token.t !== 'delim') return;
    let remainingClose = token.length;
    if (token.canClose) {
      while (remainingClose > 0) {
        const openerIdx = opens.find(token.marker);
        if (openerIdx === -1) break;
        const opener = opens.items[openerIdx];
        const isStrike = token.marker === '~';
        const take = isStrike ? 2 : Math.min(2, opener.remaining, remainingClose);
        if (isStrike && (opener.remaining < 2 || remainingClose < 2)) break;
        spans.push({
          openToken: opener.tokenIndex,
          closeToken: index,
          length: take,
          kind: isStrike ? 'strike' : take === 2 ? 'strong' : 'em'
        });
        opener.remaining -= take;
        remainingClose -= take;
        // Discard younger openers of other markers (CommonMark rule) — this
        // keeps resolved spans strictly nested, which the tree walk relies on.
        opens.cut(opener.remaining === 0 ? openerIdx : openerIdx + 1);
      }
    }
    // What is left of a closer that cannot open renders literally in the walk.
    if (token.canOpen && remainingClose > 0) {
      opens.push({ tokenIndex: index, marker: token.marker, remaining: remainingClose });
    }
  });
  return spans;
}

/** Build the tree in one walk over the tokens, entering and leaving spans on the way. */
function buildTree(tokens: Token[], ctx: InlineContext, depth: number): InlineNode[] {
  const byOpen = new Map<number, Span[]>();
  for (const span of pairDelimiters(tokens)) push(byOpen, span.openToken, span);
  // How many open spans close at a token. Counted as they open, so every open span
  // has its closer ahead, and one that finds no room leaves its markers in the text
  // at both ends.
  const byClose = new Map<number, number>();

  const root: InlineNode[] = [];
  const stack: { span: Span; children: InlineNode[] }[] = [];
  const sink = () => (stack.length > 0 ? stack[stack.length - 1].children : root);
  const room = () => MAX_DEPTH - depth - stack.length;

  tokens.forEach((token, index) => {
    switch (token.t) {
      case 'text':
        appendText(sink(), token.text);
        return;
      case 'node':
        sink().push(token.node);
        return;
      case 'image':
        sink().push(makeImage(token.src, token.alt, token.title, ctx));
        return;
      case 'link': {
        if (room() <= 0) {
          appendText(sink(), token.source);
          return;
        }
        const children = buildTree(token.label, ctx, depth + stack.length + 1);
        sink().push(makeLink(token.href, token.title, children, ctx));
        return;
      }
    }

    let literal = token.length;
    // Spans nest, so the ones that close here are the innermost ones.
    for (let left = byClose.get(index) ?? 0; left > 0; left -= 1) {
      const top = stack.pop();
      if (!top) break;
      literal -= top.span.length;
      sink().push({ kind: top.span.kind, children: top.children });
    }
    const opening = (byOpen.get(index) ?? [])
      .sort((a, b) => b.closeToken - a.closeToken)
      .slice(0, room());
    for (const span of opening) literal -= span.length;
    if (literal > 0) appendText(sink(), token.marker.repeat(literal));
    for (const span of opening) {
      stack.push({ span, children: [] });
      byClose.set(span.closeToken, (byClose.get(span.closeToken) ?? 0) + 1);
    }
  });
  return root;
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function appendText(target: InlineNode[], text: string): void {
  if (text.length === 0) return;
  const last = target[target.length - 1];
  if (last && last.kind === 'text') last.text += text;
  else target.push({ kind: 'text', text });
}
