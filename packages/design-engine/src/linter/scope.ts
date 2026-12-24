/**
 * The code views — the input slices the scoped deterministic rules scan (see
 * {@link RuleScope} in types.ts). They resolve two questions a regex over the
 * whole file cannot: is this text code or prose ("quoting ≠ violating"), and does
 * this string become a class at all?
 *
 * Every string and template literal, every class attribute and every `@apply` gets
 * one of three verdicts, and each verdict its own view:
 *
 *  - **`classes`** — it is a class: the value of an attribute, variable or key named
 *    for classes (`class`, `slotClasses`, `rowClass`), a `class:` directive, `@apply`,
 *    what `tv()` or `cn()` takes, a variable such an expression reads
 *    (`const cls = …; <div class={cls}>`), or a string no id would spell that way
 *    ({@link classForm}). A rule may report an error here.
 *  - **`candidates`** — it may be one: any other string whose form allows it, such as
 *    a lone `'z-10'` in a script or the argument of `toneFor('…')`. What a rule finds
 *    here is capped at a warning.
 *  - **left out** — it cannot be one: what an attribute, key or variable that never
 *    holds a class (`id`, `href`, `data-*`, `itemKey`) receives, any attribute of a
 *    native element but `class`, an operand of a comparison, a path, prose, element
 *    text, comments, `style=` and CSS outside `@apply`.
 *
 * Each view is a same-length string with everything else blanked, so offsets and
 * line numbers are the source's. Inside a kept string the code of an interpolation
 * is blanked too and only its delimiters stay: `gap-${   }`.
 *
 * Sensitivity contract: every place a class string can *actually take effect* is in
 * `classes` or, where the linter cannot see that it does, in `candidates` (guarded by
 * scope.test.ts). Two lone utilities are left out although a class position in another
 * file could read them: one that names a text (`{ 'z-10': 'Top' }`), and one under a key
 * for text (`label: 'z-10'`). A string holding quoted markup is read as markup, by the
 * same rules. What the builder cannot parse it leaves blanked, which can only silence,
 * never invent, a finding.
 */

import {
  CLASS,
  classVariables,
  holdsClasses,
  INERT,
  INERT_NAME,
  isGlued,
  type Literal,
  namedSink,
  OPEN,
  patternOwners,
  type Ref,
  readsOf,
  Scan,
  scanCode,
  walk
} from './flow.js';
import { type Span, type Token, tokenize } from './js.js';
import { type Attr, attributeHoles, type Element, scanDocument } from './markup.js';
import { blankRegion, maskBlockComments, maskHtmlComments } from './mask.js';
import type { LintMode } from './types.js';
import { classForm, HOLE } from './utilities.js';

export interface CodeViews {
  classes: string;
  candidates: string;
  /** Module specifiers with their quotes: `import … from '…'`, `import('…')`. */
  modules: string;
}

/** An attribute whose name mentions classes without saying that it carries one: `classPrefix`. */
const CLASS_MENTION = /(?:^c|C)lass(?![a-z])/;
/** A string that quotes markup: a tag, or a class attribute whose tag stands elsewhere. */
const QUOTED_MARKUP = /<[A-Za-z][\w:.-]*(?:[\s/>]|$)|\bclass=["']/;
/** Un-escapes quoted markup without moving a character: `\${` → ` ${`, `<\/script>` → `</script >`. */
const unescapeMarkup = (text: string): string =>
  text.replace(/<\\\/(script|style)>/g, '</$1 >').replace(/\\(?=[`$"'{])/g, ' ');

type Verdict = ReturnType<typeof classForm>;

class ViewBuilder {
  readonly classes: Span[] = [];
  readonly candidates: Span[] = [];
  readonly modules: Span[] = [];

  /** Gives every literal of one document its verdict; quoted markup included. */
  settle(src: string, offset: number, scan: Scan): void {
    const isMarkup = ({ token, frame }: Literal): boolean =>
      frame.sink !== 'class' &&
      frame.sink !== 'inert' &&
      QUOTED_MARKUP.test(src.slice(token.start, token.end));
    const quoted = new Set(scan.literals.filter(isMarkup));
    // An HTML builder or a code sample is read like the real thing.
    for (const { token } of quoted) {
      const text = unescapeMarkup(src.slice(token.start + 1, token.end - 1));
      scan.refs.push(...this.document(text, offset + token.start + 1, true));
    }

    const reads = classVariables(scan.refs);
    const verdicts = new Map<Literal, Verdict>();
    const verdict = (literal: Literal): Verdict => {
      const known = verdicts.get(literal) ?? (quoted.has(literal) ? 'foreign' : judge(literal));
      verdicts.set(literal, known);
      return known;
    };
    const judge = ({ token, frame, key, parent }: Literal): Verdict => {
      const { sink } = frame;
      if (sink === 'inert' || sink === 'axes') return 'foreign';
      const read = readsOf(frame, reads);
      if (key === undefined && (holdsClasses(sink) || read.length > 0)) return 'class';
      const rendered = sink === 'class' || read.some((r) => r.exact && r.props.length === 0);
      if (key === 'test' && rendered) return 'class';
      // What an interpolation adds to a path or a paragraph is no class either.
      if (parent && verdict(parent) === 'foreign') return 'foreign';
      if (key === 'test' && sink === 'map') return 'maybe';
      const text = literalText(src, token);
      const form = classForm(text);
      if (form === 'foreign' || (sink !== 'unlikely' && key !== 'entry')) return form;
      // `label: 'z-10'` is a label, but `text: 'text-…'` names the utility it holds.
      const names = (utility: string): boolean =>
        frame.keys.some((k) => utility.startsWith(`${k}-`));
      return form === 'class' || text.split(/[\s:!]+/).some(names) ? 'maybe' : 'none';
    };

    for (const literal of scan.literals) {
      const settled = verdict(literal);
      if (settled === 'class') this.keep(this.classes, literal.token, offset);
      else if (settled === 'maybe') this.keep(this.candidates, literal.token, offset);
    }
    for (const token of scan.modules) this.keep(this.modules, token, offset);
  }

  /** Keeps a literal's own text and the delimiters of its interpolations. */
  keep(view: Span[], token: Pick<Token, 'start' | 'end' | 'holes'>, offset: number): void {
    let from = token.start;
    for (const [s, e] of token.holes ?? []) {
      view.push([offset + from, offset + s]);
      from = e;
    }
    view.push([offset + from, offset + token.end]);
  }

  /** Reads one document; returns the variables its code reads. */
  document(src: string, offset: number, quoted = false): Ref[] {
    const scan = new Scan();
    const noComments = maskHtmlComments(src);

    // 1. Script bodies: tv() configs, class maps, imports.
    for (const [s, e] of blockBodySpans(noComments, 'script')) scanCode(src, s, e, OPEN, scan);

    // 2. Style bodies: only `@apply` is class-bearing.
    for (const [s, e] of blockBodySpans(noComments, 'style')) {
      this.stylesheet(src.slice(s, e), offset + s);
    }

    // 3. Attributes, and 4. the `{…}` expressions in text position.
    const { elements, expressions } = scanDocument(src, { unclosed: quoted });
    for (const el of elements)
      for (const attr of el.attrs) this.attribute(src, offset, el, attr, scan);
    for (const [s, e] of expressions) textExpression(src, s, e, scan);
    // A builder's class attribute may stand on no tag we can read: `<${tag} class="p-4">`.
    if (quoted) {
      let next = 0;
      for (const m of src.matchAll(/\bclass=(["'])/g)) {
        const start = m.index + m[0].length;
        while (m.index >= (elements[next]?.openEnd ?? Infinity)) next++;
        if (m.index >= (elements[next]?.openStart ?? Infinity)) continue;
        const close = src.indexOf(m[1] as string, start);
        const end = close === -1 ? src.length : close;
        const holes = attributeHoles(src, start, end);
        this.keep(this.classes, { start, end, holes }, offset);
        for (const [s, e] of holes) scanCode(src, s, e, CLASS, scan);
      }
    }

    this.settle(src, offset, scan);
    return scan.refs;
  }

  private attribute(src: string, offset: number, el: Element, attr: Attr, scan: Scan): void {
    const { name, nameStart, valueStart, valueEnd } = attr;
    if (name.startsWith('class:') && nameStart !== undefined) {
      // The directive's class lives in the attribute *name*.
      this.classes.push([offset + nameStart + 'class:'.length, offset + nameStart + name.length]);
      return;
    }
    if (valueStart === undefined || valueEnd === undefined) return;
    if (name === 'style' || name.startsWith('style:')) return; // CSS values, not classes
    const named = namedSink(name);
    const carries = named !== null && holdsClasses(named);

    if (attr.kind === 'string') {
      const holes = attributeHoles(src, valueStart, valueEnd);
      const value = { start: valueStart, end: valueEnd, holes };
      if (carries) this.keep(this.classes, value, offset);
      else if (CLASS_MENTION.test(name) && !INERT_NAME.test(name)) {
        this.keep(this.candidates, value, offset);
      }
      for (const [s, e] of holes) {
        const { length } = scan.refs;
        scanCode(src, s, e, carries ? CLASS : INERT, scan);
        if (isGlued(src, s - 2, e + 1)) scan.refs.length = length;
      }
      return;
    }
    // A native element renders a class from `class` alone. What a handler, a directive
    // or a spread does with a string is up to the code in it.
    const native = !el.isComponent && !el.tag.includes('-') && attr.kind === 'expression';
    const inert = INERT_NAME.test(name) || (native && !carries && !/^on|:/.test(name));
    const frame = { owner: [], keys: [name], sink: inert ? 'inert' : (named ?? 'open') } as const;
    scanCode(src, valueStart, valueEnd, frame, scan);
  }

  stylesheet(css: string, offset: number): void {
    for (const m of maskBlockComments(css).matchAll(/@apply\s+[^;{}]+/g)) {
      this.classes.push([offset + m.index, offset + m.index + m[0].length]);
    }
  }
}

/**
 * A `{…}` in text position. A plain `{expr}` and the head of an `{#if}` render or test
 * a value, so no string in them is a class; `{const …}`, `{@render …}`, `{@html …}` and
 * `{#snippet …}` can hand one on. `{#each items as item}` binds `item` to `items`.
 */
function textExpression(src: string, start: number, end: number, out: Scan): void {
  const tokens = tokenize(src, start, end);
  const head = tokens[0]?.text === '#' ? tokens[1]?.text : tokens[0]?.text;
  if (head === 'each') {
    const as = tokens.map((t) => t.text).lastIndexOf('as');
    if (as === -1) return;
    const pattern = tokens.slice(as + 1);
    const owner = /^[{[]$/.test(pattern[0]?.text ?? '')
      ? patternOwners(pattern)
      : [{ name: pattern[0]?.text ?? '' }];
    walk(src, tokens.slice(2, as), { ...OPEN, owner }, out);
    return;
  }
  const passesOn = /^(?:@|const|let|var|function|snippet)$/.test(head ?? '');
  walk(src, tokens, passesOn ? OPEN : INERT, out);
}

/** The text of a literal with every interpolation folded to one {@link HOLE}. */
function literalText(src: string, token: Token): string {
  let text = '';
  let from = token.start + 1;
  for (const [s, e] of token.holes ?? []) {
    text += src.slice(from, s - 2) + HOLE;
    from = e + 1;
  }
  return text + src.slice(from, Math.max(from, token.end - 1));
}

/**
 * Body spans of every `<script>`/`<style>` block (comments already blanked upstream).
 *
 * The closing tag allows the whitespace HTML permits (`</script >`) so this agrees
 * with {@link maskHtmlComments}' neighbour in markup.ts about where a block ends.
 * While the two disagreed, a `</script >` made markup.ts blank the region and this
 * reader miss it — and a class literal inside that body silently stopped being
 * linted, which is a finding lost rather than one invented.
 */
export function blockBodySpans(src: string, tag: 'script' | 'style'): Span[] {
  const open = new RegExp(`<${tag}\\b[^>]*>`, 'gi');
  const close = new RegExp(`</${tag}\\s*>`, 'gi');
  const spans: Span[] = [];
  while (open.test(src)) {
    const start = open.lastIndex;
    close.lastIndex = start;
    const end = close.exec(src);
    if (!end) break; // nor does a later opener find a closer
    spans.push([start, end.index]);
    open.lastIndex = close.lastIndex;
  }
  return spans;
}

/** The stylesheets of a source: its `<style>` blocks, or all of a CSS file. */
function stylesOf(source: string, mode: LintMode): string {
  if (mode === 'code') return '';
  const css = mode === 'css' ? source : styleBodies(source).join('\n');
  return maskBlockComments(css);
}
const styleBodies = (source: string): string[] =>
  blockBodySpans(maskHtmlComments(source), 'style').map(([s, e]) => source.slice(s, e));

/**
 * The names a file's own styles make real: classes and `@utility` names, and the
 * colour tokens of its `@theme` (`--color-surface-brand:`). The same property on a
 * selector is only a variable; Tailwind makes no utility of it.
 */
export function declaredInStyles(
  source: string,
  mode: LintMode
): { classes: string[]; tokens: string[] } {
  const css = stylesOf(source, mode);
  const classes: string[] = [];
  const tokens: string[] = [];
  /** What stands before the `{` of each block that is open. */
  const open: string[] = [];
  let from = 0;
  for (const { 0: mark, index } of css.matchAll(/[{};]/g)) {
    const text = css.slice(from, index).trim();
    from = index + 1;
    if (mark === '{') {
      open.push(text);
      for (const m of text.matchAll(/\.(-?[A-Za-z_][\w-]*)|^@utility\s+([\w-]+)/g)) {
        classes.push(m[1] ?? m[2] ?? '');
      }
      continue;
    }
    const token = open.at(-1)?.startsWith('@theme') && /^--color-([\w-]+)\s*:/.exec(text);
    if (token) tokens.push(token[1] ?? '');
    if (mark === '}') open.pop();
  }
  return { classes, tokens };
}

/** Materialise kept spans over an all-blank canvas (newlines preserved → offsets/lines identical). */
function materialise(src: string, spans: Span[]): string {
  const out = blankRegion(src).split('');
  for (const [start, end] of spans) {
    for (let p = Math.max(0, start); p < Math.min(end, src.length); p++) {
      const c = src[p];
      if (c !== undefined && c !== '\n') out[p] = c;
    }
  }
  return out.join('');
}

/** Build the views for one source (see the module doc). */
export function buildCodeViews(source: string, mode: LintMode): CodeViews {
  const views = new ViewBuilder();
  if (mode === 'markup') {
    views.document(source, 0);
  } else if (mode === 'css') {
    views.stylesheet(source, 0);
  } else {
    const scan = new Scan();
    scanCode(source, 0, source.length, OPEN, scan);
    views.settle(source, 0, scan);
  }
  return {
    classes: materialise(source, views.classes),
    candidates: materialise(source, views.candidates),
    modules: materialise(source, views.modules)
  };
}
