/**
 * A small, dependency-free JavaScript/TypeScript lexer: the one place that knows
 * where a string, a template, a regex literal or a comment ends. `markup.ts` asks
 * it where a `{…}` expression closes and `scope.ts` which literals a region holds,
 * so the two cannot disagree about a quote inside a regex or a brace inside a
 * comment. It yields tokens and no syntax tree.
 */

/** A `[start, end)` span of the source. */
export type Span = readonly [number, number];

export interface Token {
  kind: 'word' | 'number' | 'string' | 'template' | 'regex' | 'punct';
  start: number;
  /** Just past the token; for an unterminated string or template, where the lexer gave up. */
  end: number;
  /** The source text of a `word` or `punct`; empty for the other kinds, read those by offset. */
  text: string;
  /** The code inside each `${…}` of a `template`, without the delimiters. */
  holes?: Span[];
}

/** Words after which a `/` opens a regex; after any other word it divides. */
const REGEX_AFTER_WORD = new Set(
  'return typeof case in of delete void throw new instanceof else do yield await'.split(' ')
);

const WORD = /[A-Za-z_$\u0080-\uffff][\w$\u0080-\uffff]*/y;
const NUMBER = /(?:\d|\.\d)[\w.]*/y;
const PUNCT = /\.\.\.|=>|[=!]==?|\?\.(?!\d)|\?\?=?|&&=?|\|\|=?|\+\+|--|[-+*/%&|^<>]=|[\s\S]/y;

function regexCanFollow(prev: Token | null): boolean {
  if (prev === null) return true;
  if (prev.kind === 'word') return REGEX_AFTER_WORD.has(prev.text);
  return prev.kind === 'punct' && !/^(?:[)\]]|\+\+|--)$/.test(prev.text);
}

/** From the opening quote at `i`, the index past the closing one. An unterminated string ends at its line. */
function stringEnd(src: string, i: number, end: number): number {
  for (let j = i + 1; j < end; j++) {
    const c = src[j];
    if (c === '\\') j++;
    else if (c === src[i]) return j + 1;
    else if (c === '\n') return j;
  }
  return end;
}

/**
 * From the `/` at `i`, the index past the regex literal and its flags, or -1 when it does
 * not close on its line. Past the limit a `/` closes it inside a character class too, which
 * keeps a line full of `/[` from being read once per slash.
 */
function regexEnd(src: string, i: number, end: number): number {
  let inClass = false;
  for (let j = i + 1; j < end; j++) {
    const c = src[j];
    if (c === '\n') return -1;
    if (c === '\\') j++;
    else if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    else if (c === '/' && (!inClass || j - i > 2_000)) {
      while (/[a-z]/.test(src[j + 1] ?? '')) j++;
      return j + 1;
    }
  }
  return -1;
}

/**
 * Templates inside templates that are read. Deeper ones would overflow the call stack; from
 * there on, the code that follows them is not read either.
 */
const MAX_NESTING = 50;
let nesting = 0;

function templateToken(src: string, i: number, end: number): Token {
  const holes: Span[] = [];
  if (nesting === MAX_NESTING) return { kind: 'template', start: i, end, text: '', holes };
  nesting++;
  let j = i + 1;
  while (j < end && src[j] !== '`') {
    if (src[j] === '\\') {
      j += 2;
    } else if (src[j] === '$' && src[j + 1] === '{') {
      const close = braceEnd(src, j + 1, end, new Map());
      const stop = close === -1 ? end : close;
      holes.push([j + 2, close === -1 ? end : close - 1]);
      j = stop;
    } else {
      j++;
    }
  }
  nesting--;
  return { kind: 'template', start: i, end: Math.min(j + 1, end), text: '', holes };
}

/** The first token at or after `i`, past whitespace and comments, or null at `end`. */
export function nextToken(src: string, i: number, end: number, prev: Token | null): Token | null {
  let at = i;
  for (;;) {
    while (at < end && /\s/.test(src[at] ?? '')) at++;
    if (at >= end) return null;
    if (src[at] !== '/') break;
    const close = src[at + 1] === '/' ? '\n' : src[at + 1] === '*' ? '*/' : null;
    if (close === null) break;
    const stop = src.indexOf(close, at + 2);
    if (stop === -1 || stop >= end) return null;
    at = stop + close.length;
  }
  const c = src[at];
  if (c === '"' || c === "'") {
    return { kind: 'string', start: at, end: stringEnd(src, at, end), text: '' };
  }
  if (c === '`') return templateToken(src, at, end);
  if (c === '/' && regexCanFollow(prev)) {
    const stop = regexEnd(src, at, end);
    if (stop !== -1) return { kind: 'regex', start: at, end: stop, text: '' };
  }
  for (const [kind, re] of [
    ['word', WORD],
    ['number', NUMBER],
    ['punct', PUNCT]
  ] as const) {
    re.lastIndex = at;
    const text = re.exec(src)?.[0];
    if (text === undefined) continue;
    const stop = Math.min(at + text.length, end);
    return { kind, start: at, end: stop, text: kind === 'number' ? '' : text };
  }
  return null;
}

/** Every token of the region `[start, end)`. */
export function tokenize(src: string, start: number, end: number): Token[] {
  const tokens: Token[] = [];
  let prev: Token | null = null;
  for (let i = start; ; i = prev.end) {
    const token = nextToken(src, i, end, prev);
    if (token === null) return tokens;
    tokens.push(token);
    prev = token;
  }
}

/**
 * From the `{` at `i`, the index past the matching `}`, or -1 when it never closes.
 *
 * `seen` remembers the braces met on the way: a caller that tries every `{` of a text
 * would otherwise read to the end once per unclosed one.
 */
export function braceEnd(src: string, i: number, end: number, seen: Map<number, number>): number {
  const open: number[] = [];
  let prev: Token | null = null;
  for (let at = i; !seen.has(i); at = prev.end) {
    const token = nextToken(src, at, end, prev);
    if (token === null) {
      for (const start of open) seen.set(start, -1);
      break;
    }
    if (token.text === '{') open.push(token.start);
    else if (token.text === '}') seen.set(open.pop() ?? -1, token.end);
    prev = token;
  }
  return seen.get(i) ?? -1;
}
