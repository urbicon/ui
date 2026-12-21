/**
 * Reads a playground's own source and lifts out the markup its demo puts
 * *inside* the component.
 *
 * `codeSetup` closed the gap for demos whose content is data — it prints the
 * very objects the preview renders. It cannot reach content that is **markup**:
 * a Card's header and footer snippets, a SplitPane's two panes, the
 * `<SegmentItem>`s inside a SegmentGroup. Those snippets read `<Card />`, which
 * is true and useless.
 *
 * The obvious patch — a hand-written `children` string in `codeSetup` — would
 * reintroduce the second, drifting copy the whole change removed. So the
 * `{#snippet children}` body *is* the source of truth: a playground passes its
 * own text (`import playgroundSource from './Playground.svelte?raw'`) and this
 * lifts the component's children out of it verbatim.
 *
 * Deliberately **only the children**. The opening tag stays generated from the
 * live control values, because that is what keeps default props out of the
 * snippet — a reader wants `<Card variant="outlined">`, not every prop the
 * component has.
 *
 * What it will not do is guess. An identifier in the markup that the snippet
 * cannot resolve (a `const` from the playground's script that `codeSetup` does
 * not declare) makes the extraction fail loudly via {@link ExtractResult.unresolved}
 * rather than print code that does not run.
 */

export interface ExtractResult {
  /** The children, de-indented — or `null` when there are none to show. */
  markup: string | null;
  /**
   * Identifiers the markup refers to that the snippet has no declaration for.
   * Non-empty means the caller must drop the markup: printing it would hand a
   * reader code referring to names that are not there.
   */
  unresolved: string[];
}

/** Index of the `>` that closes the tag opening at `from`, brace- and quote-aware. */
function closeOfOpeningTag(src: string, from: number): { end: number; selfClosing: boolean } {
  let depth = 0;
  let quote = '';
  for (let i = from; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === '>' && depth === 0) {
      return { end: i, selfClosing: src[i - 1] === '/' };
    }
  }
  return { end: -1, selfClosing: false };
}

/** Index of the `</name>` that closes the element opened at `from`, nesting-aware. */
function closeOfElement(src: string, from: number, name: string): number {
  const open = new RegExp(`<${name}\\b`, 'g');
  const close = `</${name}>`;
  let depth = 1;
  let cursor = from;
  while (cursor < src.length) {
    open.lastIndex = cursor;
    const nextOpen = open.exec(src);
    const nextClose = src.indexOf(close, cursor);
    if (nextClose === -1) return -1;
    if (nextOpen && nextOpen.index < nextClose) {
      // A self-closing nested tag never needs a matching close.
      const { selfClosing } = closeOfOpeningTag(src, nextOpen.index);
      if (!selfClosing) depth++;
      cursor = nextOpen.index + 1;
      continue;
    }
    depth--;
    if (depth === 0) return nextClose;
    cursor = nextClose + close.length;
  }
  return -1;
}

/** Drop the common leading whitespace, so the snippet starts at column 0. */
function dedent(block: string): string {
  const lines = block.replace(/^\n/, '').replace(/\s+$/, '').split('\n');
  const indents = lines
    .filter((l) => l.trim() !== '')
    .map((l) => l.match(/^[ \t]*/)?.[0].length ?? 0);
  const common = indents.length > 0 ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(common)).join('\n');
}

/** Replace string literal bodies with spaces — their contents are not code. */
function blankStrings(text: string): string {
  return text.replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, (m) => ' '.repeat(m.length));
}

/**
 * Top-level `const`/`let`/`function` names in the playground's `<script>`.
 *
 * This is the only set worth checking, and framing it this way avoids guessing
 * at JavaScript: an earlier version scanned every identifier in the markup and
 * had to special-case globals, block bindings, arrow parameters and object
 * keys — it still reported `x`, `y`, `v` and `i` from `demo.map((v, i) => ({ x,
 * y }))` as missing. A name the *playground* declares is exactly the kind the
 * snippet has to declare too; everything else is either syntax, a local, or
 * part of the standard library.
 */
function scriptDeclarations(source: string): Set<string> {
  const scriptEnd = source.indexOf('</script>');
  const script = scriptEnd < 0 ? '' : source.slice(0, scriptEnd);
  const names = new Set<string>();
  for (const m of script.matchAll(/^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  for (const m of script.matchAll(/^\s*function\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  return names;
}

/**
 * Index just past the string literal, template literal or comment that opens
 * at `at` in JavaScript `code` — or `at` itself when none opens there. Their
 * text is not code: a `{`, `,` or `=` inside one must not count, and an
 * apostrophe in a comment must not open a string. A template's `${…}` holds
 * code of its own. Regex literals are not recognised.
 */
function skipNonCode(code: string, at: number): number {
  const commentEnd = code.startsWith('/*', at) ? '*/' : code.startsWith('//', at) ? '\n' : '';
  if (commentEnd) {
    const end = code.indexOf(commentEnd, at + 2);
    return end < 0 ? code.length : end + commentEnd.length;
  }
  const ch = code[at];
  if (ch !== "'" && ch !== '"' && ch !== '`') return at;
  for (let i = at + 1; i < code.length; i++) {
    if (code[i] === '\\') i++;
    else if (code[i] === ch) return i + 1;
    else if (ch === '`' && code.startsWith('${', i)) {
      const close = closeOfBrace(code, i + 1);
      if (close < 0) return code.length;
      i = close;
    }
  }
  return code.length;
}

/** Index of the `}` that matches the `{` at `from`, or -1. */
function closeOfBrace(code: string, from: number): number {
  let depth = 0;
  for (let i = from; i < code.length; i++) {
    const past = skipNonCode(code, i);
    if (past > i) {
      i = past - 1;
      continue;
    }
    if (code[i] === '{') depth++;
    else if (code[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

/**
 * `code` cut at every `separator` outside brackets and literals. `=` means an
 * assignment, never part of `=>`, `==`, `!=`, `<=` or `>=`.
 */
function splitTopLevel(code: string, separator: ',' | ':' | '='): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < code.length; i++) {
    const past = skipNonCode(code, i);
    if (past > i) {
      i = past - 1;
      continue;
    }
    const ch = code[i];
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth--;
    else if (
      depth === 0 &&
      ch === separator &&
      !(separator === '=' && (/[=>]/.test(code[i + 1] ?? '') || /[=!<>]/.test(code[i - 1] ?? '')))
    ) {
      parts.push(code.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(code.slice(start));
  return parts;
}

/**
 * The text inside every top-level `{…}` of a markup fragment. Nested braces —
 * an object literal, an arrow body — belong to the tag that contains them, and
 * a brace inside a string (`title={'{'}`) is text. An HTML comment is opaque,
 * as it is to Svelte.
 */
function topLevelTags(markup: string): string[] {
  const tags: string[] = [];
  for (let i = 0; i < markup.length; i++) {
    if (markup.startsWith('<!--', i)) {
      const end = markup.indexOf('-->', i + 4);
      if (end < 0) break;
      i = end + 2;
    } else if (markup[i] === '{') {
      const close = closeOfBrace(markup, i);
      if (close < 0) break;
      tags.push(markup.slice(i + 1, close));
      i = close;
    }
  }
  return tags;
}

/**
 * Every name a binding pattern binds: `x`, `{ a, b: c = 1, ...rest }`, `[d, [e]]`.
 * A rename binds its *new* name; a default value binds nothing.
 */
function addPatternNames(pattern: string, names: Set<string>): void {
  const p = pattern.trim();
  if (/^[A-Za-z_$][\w$]*$/.test(p)) {
    names.add(p);
    return;
  }
  const isObject = p.startsWith('{');
  if (!isObject && !p.startsWith('[')) return;
  for (const element of splitTopLevel(p.slice(1, -1), ',')) {
    const target = splitTopLevel(element, '=')[0]
      .trim()
      .replace(/^\.\.\./, '');
    addPatternNames(isObject ? (splitTopLevel(target, ':').at(-1) ?? '') : target, names);
  }
}

/** `code` with every comment turned into spaces (newlines kept); strings stay. */
function blankComments(code: string): string {
  let out = '';
  for (let i = 0; i < code.length; i++) {
    const past = skipNonCode(code, i);
    if (past === i) {
      out += code[i];
      continue;
    }
    const literal = code.slice(i, past);
    out += code[i] === '/' ? literal.replace(/[^\n]/g, ' ') : literal;
    i = past - 1;
  }
  return out;
}

/**
 * Every name a comment-free, comma-separated list of binding targets binds —
 * a declaration tag's declarators or a snippet's parameters, each optionally
 * typed and defaulted: `n: number = …`, `{ a, b }: T`.
 */
function addBindingNames(list: string, names: Set<string>): void {
  // A type argument's comma (`m: Map<K, V> = …`) splits too, since `<` cannot
  // be told from less-than here. The pieces after it usually bind nothing
  // (`V>`), but a middle argument that is a bare name or a tuple does —
  // `Foo<A, B, C>` binds `B`, `Record<K, [A, B]>` binds `A`. That over-reports,
  // so the markup is dropped rather than printed with an undeclared name.
  for (const target of splitTopLevel(list, ',')) {
    // the type annotation follows the name and binds nothing
    addPatternNames(splitTopLevel(splitTopLevel(target, '=')[0], ':')[0], names);
  }
}

/**
 * Declaration-tag bindings (`{const …}`, `{let …}`) the snippet body makes
 * **before** the component tag.
 *
 * They are in scope for the markup but sit outside what gets extracted, so a
 * copied snippet would not have them — exactly as unavailable as a script
 * const. The Alert playground has the shape — `{const { children:
 * description, … } = $derived(values)}` above the tag, `{description}` inside
 * it — but passes no `source`, so no live playground runs this path: the unit
 * test is its only gate.
 *
 * Only top-level tags count: `onclick={() => { const x = 1; }}` declares
 * nothing in markup scope.
 */
function bindingsAboveTag(bodyBeforeTag: string): Set<string> {
  const names = new Set<string>();
  for (const tag of topLevelTags(bodyBeforeTag)) {
    const m = /^\s*(?:const|let)\s+([\s\S]*?);?\s*$/.exec(blankComments(tag));
    if (m) addBindingNames(m[1], names);
  }
  return names;
}

/**
 * Which of the playground's own declarations the markup actually refers to.
 * Only text inside `{…}` counts — an attribute *name* is not a reference, and
 * string contents are blanked so `title="demo"` never matches a `demo` const.
 */
function referencedDeclarations(markup: string, declarations: Set<string>): Set<string> {
  const found = new Set<string>();
  if (declarations.size === 0) return found;
  for (const tag of topLevelTags(markup)) {
    for (const m of blankStrings(tag).matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)/g)) {
      if (declarations.has(m[1])) found.add(m[1]);
    }
  }
  return found;
}

/**
 * Lift the children of `componentName` out of a playground's source.
 *
 * @param source the playground file's own text (`?raw`)
 * @param componentName the component the playground documents
 * @param declared names the generated snippet declares itself (a `codeSetup`'s
 * `consts`, `state` and `bind` entries), which are therefore resolvable
 */
export function extractChildMarkup(
  source: string,
  componentName: string,
  declared: readonly string[] = []
): ExtractResult {
  const none: ExtractResult = { markup: null, unresolved: [] };

  const snippetAt = source.indexOf('{#snippet children(');
  if (snippetAt < 0) return none;
  const headerEnd = closeOfBrace(source, snippetAt);
  const bodyEnd = source.lastIndexOf('{/snippet}');
  if (headerEnd < 0 || bodyEnd < headerEnd) return none;
  const body = source.slice(headerEnd + 1, bodyEnd);

  const tagAt = body.search(new RegExp(`<${componentName}\\b`));
  if (tagAt < 0) return none;
  const { end, selfClosing } = closeOfOpeningTag(body, tagAt);
  if (end < 0 || selfClosing) return none;

  const closeAt = closeOfElement(body, end + 1, componentName);
  if (closeAt < 0) return none;

  const markup = dedent(body.slice(end + 1, closeAt));
  if (markup.trim() === '') return none;

  // Everything in scope for the markup that a copied snippet would not have:
  // the playground's script, the snippet's own parameters (`values`) and the
  // bindings it made above the tag.
  const outOfReach = scriptDeclarations(source);
  const header = source.slice(snippetAt, headerEnd);
  addBindingNames(
    blankComments(header.slice(header.indexOf('(') + 1, header.lastIndexOf(')'))),
    outOfReach
  );
  for (const name of bindingsAboveTag(body.slice(0, tagAt))) outOfReach.add(name);

  const known = new Set(declared);
  const unresolved = [...referencedDeclarations(markup, outOfReach)]
    .filter((name) => !known.has(name))
    .sort();
  return { markup, unresolved };
}
