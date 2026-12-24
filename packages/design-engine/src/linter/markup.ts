/**
 * A small, dependency-free markup scanner — the structural pass the regex rules
 * cannot be. It does NOT build a full Svelte AST (that would mean a
 * `svelte/compiler` dependency, and this engine is zero-dep): it extracts the
 * one thing the line-based rules miss — *which attribute belongs to which
 * element* — by walking the source once and emitting a flat list of opening
 * tags with their attributes and their parent, plus a helper to slice an
 * element's inner content.
 *
 * It is deliberately conservative: anything it cannot parse confidently (an
 * unterminated tag, an exotic expression) is skipped, never guessed. A rule built
 * on this therefore never fires on a mis-parse — a missed element is silence, not
 * a false positive, which is the contract the correctness gate depends on.
 */

import { braceEnd, type Span } from './js.js';
import { maskHtmlComments, maskScriptAndStyle } from './mask.js';

/** How an attribute carries its value. */
export type AttrKind =
  | 'string' // attr="literal" / attr='literal' / attr=bare
  | 'expression' // attr={expr}
  | 'boolean' // bare attr, no value
  | 'shorthand' // {value} — name and expression are the same identifier
  | 'spread'; // {...rest}

export interface Attr {
  /** Attribute name, e.g. `variant`, `aria-label`, `on:click`. Empty for spread/shorthand. */
  name: string;
  /** Raw inner value (no quotes/braces); `null` for a boolean attribute. */
  value: string | null;
  kind: AttrKind;
  /** 1-based line of the attribute name. */
  line: number;
  /** Char offset of the attribute name (undefined for spread/shorthand, which have none). */
  nameStart?: number;
  /** Char offset where the raw inner value begins (inside quotes/braces). Undefined for boolean attrs. */
  valueStart?: number;
  /** Char offset just past the raw inner value (before the closing quote/brace). Undefined for boolean attrs. */
  valueEnd?: number;
}

export interface Element {
  /** Tag name as written, e.g. `Button`, `button`, `Foo.Bar`. */
  tag: string;
  /** PascalCase or dotted tag → a component (not a raw HTML element). */
  isComponent: boolean;
  attrs: Attr[];
  /** 1-based line of the opening `<`. */
  line: number;
  selfClosing: boolean;
  /** Char offset of the opening `<`. */
  openStart: number;
  /** Char offset just past the opening tag's `>`. */
  openEnd: number;
  /** The element this one stands in, blocks like `{#if}` not counted; `null` at the top. */
  parent: Element | null;
}

/**
 * Blank HTML comments and `<script>`/`<style>` blocks (keeping newlines so line
 * numbers hold) — their bodies are comments/JS/CSS, not markup, and would feed the
 * tag scanner garbage. Comments are blanked here too (not relying on an upstream
 * mask) so {@link scanMarkup} and {@link innerContent} are correct on raw input.
 *
 * Caveat: the `<script>` region ends at the first `</script>`, so such a literal
 * inside a JS string ends the blank early and the trailing JS is then scanned as
 * markup. This is narrower than the line-based rules (which don't blank scripts at
 * all); no real file hits it, and any mis-scan only ever yields a skipped tag,
 * never a wrong finding from the curated rules.
 *
 * Two deliberate differences from the older non-greedy regexes this replaced:
 * the opener requires a word boundary, so a `<ScriptEditor …>` component no longer
 * opens a script region and blanks the markup after it (it did, case-insensitively,
 * and every rule went quiet until the next `</script>`); and the closer allows
 * `</script >`, which HTML permits and which previously left the region open to
 * the end of the file.
 */
function blankNonMarkup(src: string): string {
  return maskScriptAndStyle(maskHtmlComments(src));
}

/** Where each `{` of a document closes, shared so that an unclosed one is read to the end once. */
type Braces = Map<number, number>;

const isNameStart = (c: string | undefined): boolean => c !== undefined && /[A-Za-z]/.test(c);
const isTagNameChar = (c: string | undefined): boolean =>
  c !== undefined && /[A-Za-z0-9.\-:]/.test(c);
const isAttrNameChar = (c: string | undefined): boolean =>
  c !== undefined && !/[\s=/>]/.test(c) && c !== '<';

/** Every `{…}` of a string attribute's value, as the span of the code inside it. */
export function attributeHoles(src: string, start: number, end: number): Span[] {
  const holes: Span[] = [];
  const braces: Braces = new Map();
  for (let i = start; i < end; i++) {
    if (src[i] !== '{') continue;
    const close = braceEnd(src, i, end, braces);
    if (close === -1) break;
    holes.push([i + 1, close - 1]);
    i = close - 1;
  }
  return holes;
}

/**
 * From `i`, the index of the first character `isEnd` accepts outside a `{…}`: as in
 * Svelte, the expression inside an attribute value may hold that character itself
 * (`class="p-4 {open ? "flex" : ""}"`). A brace that never closes is ordinary text.
 */
function valueEnd(src: string, i: number, braces: Braces, isEnd: (c: string) => boolean): number {
  let j = i;
  while (j < src.length && !isEnd(src[j] as string)) {
    const close = src[j] === '{' ? braceEnd(src, j, src.length, braces) : -1;
    j = close === -1 ? j + 1 : close;
  }
  return j;
}

/** Past whitespace and the `//` and block comments Svelte allows between attributes. */
function pastTrivia(src: string, i: number): number {
  for (let j = i; ; ) {
    while (/\s/.test(src[j] ?? '')) j++;
    const close = src.startsWith('//', j) ? '\n' : src.startsWith('/*', j) ? '*/' : null;
    if (close === null) return j;
    const stop = src.indexOf(close, j + 2);
    j = stop === -1 ? src.length : stop + close.length;
  }
}

/** Parse one attribute starting at `src[i]` (first name/`{` char). Returns the attr + next index, or null if malformed. */
function parseAttr(
  src: string,
  i: number,
  line: number,
  braces: Braces
): { attr: Attr; end: number } | null {
  if (src[i] === '{') {
    const end = braceEnd(src, i, src.length, braces);
    if (end === -1) return null;
    const value = src.slice(i + 1, end - 1);
    const trimmed = value.trim();
    const spread = trimmed.startsWith('...');
    return {
      attr: {
        name: spread ? '' : trimmed,
        value: spread ? trimmed.slice(3).trim() : trimmed,
        kind: spread ? 'spread' : 'shorthand',
        line,
        valueStart: i + 1,
        valueEnd: end - 1
      },
      end
    };
  }

  let j = i;
  while (isAttrNameChar(src[j])) j++;
  const name = src.slice(i, j);
  if (name === '') return null; // not a valid attribute start — bail (caller skips the tag)

  // Optional `= value`, allowing whitespace around `=`.
  let k = j;
  while (k < src.length && /\s/.test(src[k] ?? '')) k++;
  if (src[k] !== '=') {
    return { attr: { name, value: null, kind: 'boolean', line, nameStart: i }, end: j };
  }
  k++; // past '='
  while (k < src.length && /\s/.test(src[k] ?? '')) k++;

  const valued = (kind: 'string' | 'expression', from: number, to: number, end: number) => ({
    attr: {
      name,
      value: src.slice(from, to),
      kind,
      line,
      nameStart: i,
      valueStart: from,
      valueEnd: to
    },
    end
  });
  const c = src[k];
  if (c === '"' || c === "'") {
    const stop = valueEnd(src, k + 1, braces, (q) => q === c);
    return valued('string', k + 1, stop, stop + 1);
  }
  if (c === '{') {
    const end = braceEnd(src, k, src.length, braces);
    return end === -1 ? null : valued('expression', k + 1, end - 1, end);
  }
  // Bare unquoted value: read until whitespace or tag end.
  const stop = valueEnd(src, k, braces, (v) => /[\s/>]/.test(v));
  return valued('string', k, stop, stop);
}

/** Parse an opening tag starting at `src[start]` (`<`). Returns the element + index past `>`, or null. */
function parseOpenTag(
  src: string,
  start: number,
  line: number,
  parent: Element | null,
  unclosed: boolean,
  braces: Braces
): { element: Element; end: number } | null {
  let i = start + 1;
  while (isTagNameChar(src[i])) i++;
  const tag = src.slice(start + 1, i);
  if (tag === '') return null;

  const attrs: Attr[] = [];
  let curLine = line;
  // Count newlines as we advance so each attr/tag gets the right line.
  const bump = (from: number, to: number): void => {
    for (let p = from; p < to; p++) if (src[p] === '\n') curLine++;
  };

  let selfClosing = false;
  let closed = false;
  while (i < src.length) {
    const before = i;
    i = pastTrivia(src, i);
    bump(before, i);

    const c = src[i];
    if (c === undefined) break; // EOF reached — `closed` stays false, rejected below
    if (c === '>') {
      i++;
      closed = true;
      break;
    }
    if (c === '/' && src[i + 1] === '>') {
      selfClosing = true;
      i += 2;
      closed = true;
      break;
    }
    const parsed = parseAttr(src, i, curLine, braces);
    if (!parsed) break; // unparseable attribute — `closed` stays false, rejected below
    attrs.push(parsed.attr);
    bump(i, parsed.end);
    i = parsed.end;
  }
  if (!closed && !unclosed) return null; // malformed — skip the whole tag conservatively

  const isComponent = /^[A-Z]/.test(tag) || tag.includes('.');
  return {
    element: { tag, isComponent, attrs, line, selfClosing, openStart: start, openEnd: i, parent },
    end: i
  };
}

/** Elements without a closing tag, which therefore hold nothing. */
const VOID_TAG = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;

/** What a document holds outside its `<script>` and `<style>` blocks. */
export interface MarkupDocument {
  elements: Element[];
  /** The code inside every `{…}` in text position; one in an attribute belongs to its element. */
  expressions: Span[];
}

/**
 * Scan source for opening element/component tags with their attributes, and for the
 * expressions between them. A tag inside an expression is a string, never an element.
 *
 * `unclosed` accepts a tag that never ends, with the attributes read so far: a string
 * that builds HTML may hold only its beginning.
 */
export function scanDocument(source: string, { unclosed = false } = {}): MarkupDocument {
  const src = blankNonMarkup(source);
  const elements: Element[] = [];
  const expressions: Span[] = [];
  /** The elements open at `i`, outermost first. */
  const open: Element[] = [];
  const braces: Braces = new Map();
  let line = 1;
  let i = 0;
  const advance = (to: number): void => {
    for (; i < to; i++) if (src[i] === '\n') line++;
  };
  while (i < src.length) {
    const c = src[i];
    // A tag opens at `<` immediately followed by a letter (not `</`, `<!`, `< `).
    if (c === '<' && isNameStart(src[i + 1])) {
      const parsed = parseOpenTag(src, i, line, open[open.length - 1] ?? null, unclosed, braces);
      if (parsed) {
        const { element } = parsed;
        elements.push(element);
        if (!element.selfClosing && !VOID_TAG.test(element.tag)) open.push(element);
        advance(parsed.end);
        continue;
      }
    } else if (c === '<' && src[i + 1] === '/') {
      let at = open.length - 1;
      while (at >= 0 && !tagAt(src, i, open[at]?.tag ?? '', true)) at--;
      if (at >= 0) open.length = at;
    } else if (c === '{') {
      // `{/if}` holds no code, and its slash would read as the start of a regex.
      const end =
        src[i + 1] === '/' ? src.indexOf('}', i) + 1 : braceEnd(src, i, src.length, braces);
      if (end > 0) {
        expressions.push([i + 1, end - 1]);
        advance(end);
        continue;
      }
    }
    advance(i + 1);
  }
  return { elements, expressions };
}

/** The opening tags of {@link scanDocument}. */
export function scanMarkup(source: string): Element[] {
  return scanDocument(source).elements;
}

/** Does `src` have `<tag`/`</tag` at `pos` with a real tag boundary after the name? */
function tagAt(src: string, pos: number, tag: string, closing: boolean): boolean {
  const lead = closing ? `</${tag}` : `<${tag}`;
  if (!src.startsWith(lead, pos)) return false;
  const after = src[pos + lead.length];
  return after === undefined || /[\s/>]/.test(after);
}

/**
 * The raw inner content of an element (between its opening `>` and matching
 * `</tag>`), honouring same-name nesting. Returns `null` for a self-closing
 * element or when no balanced close is found — callers treat `null` as "unknown",
 * and skip, so an unbalanced document never produces a false finding.
 */
export function innerContent(source: string, el: Element): string | null {
  if (el.selfClosing) return null;
  const src = blankNonMarkup(source);
  let depth = 1;
  let i = el.openEnd;
  while (i < src.length) {
    if (src[i] === '<') {
      if (tagAt(src, i, el.tag, true)) {
        depth--;
        if (depth === 0) return src.slice(el.openEnd, i);
      } else if (tagAt(src, i, el.tag, false)) {
        depth++;
      }
    }
    i++;
  }
  return null;
}
