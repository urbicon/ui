/**
 * What a piece of script does with its strings: a walk over the tokens that records,
 * for every literal, the variable, key and call it ends up in, and for every variable
 * read in value position the same. No types, no scopes and no syntax tree; a name is
 * one variable per file. `scope.ts` turns the record into verdicts.
 */

import { type Token, tokenize } from './js.js';

/**
 * A name that says its value is a class: `inputClass`, `BASE_CLASSES`, `clsMap`, `classForTone`.
 * Not one that is about classes: `classify`, `CLASS_GROUPS`, `checkClassLeaf`.
 */
const CLASS_WORD =
  /(?:^c|C|_c)(?:lass|ls)(?:es)?(?:[Nn]ames?|List|Map|(?:By|For|Of)(?:[A-Z]\w*)?)?$|(?:^|_)CLASS(?:ES)?(?:_(?:NAMES?|LIST|MAP|(?:BY|FOR|OF)_\w+))?$/;
/** Calls that take class values: strings, lists and class objects. */
const CLASS_CALL = /^(?:cn|cx|clsx|classnames|classNames|twMerge|twJoin)$/;
/** Calls that take a config of classes, in which a quoted key names a variant or a slot. */
const CONFIG_CALL = /^(?:tv|cva)$/;

/** Names that never hold a class, on a component as on an element. */
export const INERT_NAME =
  /^(?:id|for|name|href|src|key|url|path|slug)$|^(?:data|aria)-|(?:Id|Key|Url|Href|Src|Path|Slug)$/;
/** Names that hold text or a value. A palette entry's `value` may still be a class. */
const TEXT_NAME = /^(?:value|label|title|description|text|type|kind)$/;
/** Calls that hand on what they are given, or what their callback returns. */
const PASSING_CALL = /^(?:\$state|\$derived|\$bindable|freeze|map)$/;
/** Of these, the ones that take an object apart, so that none of its keys is rendered. */
const ENTRIES_CALL = /^(?:entries|values)$/;
/** Calls that look a string up instead of rendering it. */
const INERT_CALL = /^(?:getElementById|getItem|setItem|includes|startsWith|has|get)$/;
/** Calls that hand their arguments to the list or set they are called on. */
const ADDING_CALL = /^(?:push|unshift|add)$/;
/** Entries of these `tv()` keys name variant values and slots; only their `class` is one. */
const AXES_NAME = /^compound(?:Variants|Slots)$/;

const COMPARISON = /^[!=]==?$/;
const ASSIGNMENT = /^(?:=|\+=|\?\?=|\|\|=|&&=)$/;
const KEYWORDS = new Set(
  (
    'await break case catch class const continue default delete do else enum export extends false ' +
    'finally for function if implements import in instanceof interface let new null of return ' +
    'satisfies static super switch this throw true try type typeof undefined var void while with ' +
    'yield as async'
  ).split(' ')
);

export type Sink =
  /** A class value. An object here is a class object: `class={{ 'p-4': open }}`. */
  | 'class'
  /** Class values by name, as in `slotClasses` or a `tv()` config: quoted keys may be names. */
  | 'map'
  /** An entry of `compoundVariants`. */
  | 'axes'
  /** Never a class, whatever its form: a comparison, a lookup, an `id`. */
  | 'inert'
  /** Named for something else (`itemKey`, `label`): a class only if a class position reads it. */
  | 'unlikely'
  | 'open';

/** A variable a value is bound to; `prop` is the property a destructuring pattern takes from it. */
interface Owner {
  name: string;
  prop?: string;
}

/** Where a value ends up: the innermost variable it is assigned to, and the way there. */
export interface Frame {
  owner: readonly Owner[];
  /** Object keys between the owner and the value. */
  keys: readonly string[];
  sink: Sink;
  /** In a function body, where a `return` hands its value; the other statements go nowhere. */
  returns?: Frame;
}
export const OPEN: Frame = { owner: [], keys: [], sink: 'open' };
export const INERT: Frame = { ...OPEN, sink: 'inert' };
export const CLASS: Frame = { ...OPEN, sink: 'class' };

export interface Literal {
  token: Token;
  frame: Frame;
  /**
   * For a quoted object key: `test` when its value can be a condition (`{ 'p-4': open }`),
   * `entry` when that is text or a further object, so the key names it (`{ 'to-do': 'p-4' }`).
   */
  key?: 'test' | 'entry';
  /** A template this literal stands inside of. */
  parent?: Literal;
}

/** A variable read in value position, with the properties taken from it. */
export interface Ref {
  name: string;
  props: readonly string[];
  /** Read by name alone: with no computed index and no method that makes something else of it. */
  exact: boolean;
  frame: Frame;
}

/** What {@link walk} records. */
export class Scan {
  readonly literals: Literal[] = [];
  readonly refs: Ref[] = [];
  readonly modules: Token[] = [];
  /** The brackets and templates around the current token. */
  depth = 0;
}
/** Past this depth a group is skipped unread, so that no input can exhaust the stack. */
const MAX_DEPTH = 200;

export const holdsClasses = (sink: Sink): boolean => sink === 'class' || sink === 'map';

/** What a name says about its value, or null when it says nothing. */
export function namedSink(name: string): Sink | null {
  if (/(?:^c|C)lass(?:Name)?$/.test(name)) return 'class';
  if (CLASS_WORD.test(name)) return 'map';
  return INERT_NAME.test(name) || TEXT_NAME.test(name) ? 'unlikely' : null;
}

/** The frame of what stands under a key, in a call or behind a binding of that name. */
function under(frame: Frame, name: string, kind: 'key' | 'call' | 'bind'): Frame {
  const named = namedSink(name);
  if (kind === 'bind') {
    // `const toneClass = { … }` is a class or a table of them; who reads it decides.
    return { owner: [{ name }], keys: [], sink: named === 'class' ? 'map' : (named ?? 'open') };
  }
  if (kind === 'call') {
    if (frame.sink === 'inert' || INERT_CALL.test(name)) return INERT;
    if (CLASS_CALL.test(name)) return { ...frame, sink: 'class' };
    if (CONFIG_CALL.test(name)) return { ...frame, sink: 'map' };
    if (ENTRIES_CALL.test(name)) return { ...frame, keys: [...frame.keys, '*'] };
    if (PASSING_CALL.test(name)) return frame;
    // `toneFor('x')` returns a class; what it takes may be anything.
    return { ...frame, owner: [], sink: holdsClasses(frame.sink) ? 'open' : frame.sink };
  }
  let { sink } = frame;
  if (sink === 'axes') sink = named === 'class' ? 'class' : 'inert';
  else if (AXES_NAME.test(name)) sink = 'axes';
  else if (name === 'defaultVariants') sink = 'inert';
  // Among classes only an id is something else: `label` and `text` are slot names there.
  else if (holdsClasses(sink))
    sink = named === 'class' ? named : /(?:^i|I)d$/.test(name) ? 'unlikely' : 'map';
  else if (sink !== 'inert') sink = named ?? sink;
  return { ...frame, keys: [...frame.keys, name], sink };
}

/** The names a destructuring pattern binds, each with the property it takes. */
export function patternOwners(tokens: readonly Token[]): Owner[] {
  const isList = tokens[0]?.text === '[';
  const owners: Owner[] = [];
  tokens.forEach((token, i) => {
    if (token.kind !== 'word' || tokens[i + 1]?.text === ':') return;
    const renamed = tokens[i - 1]?.text === ':' ? tokens[i - 2]?.text : token.text;
    owners.push(isList ? { name: token.text } : { name: token.text, prop: renamed });
  });
  return owners;
}

/** Collects the literals and variable reads of one code region. */
export function scanCode(src: string, start: number, end: number, base: Frame, out: Scan): void {
  walk(src, tokenize(src, start, end), base, out);
}

/** Whether an interpolation is part of a longer name (`badge--{status}`), so that its value is no class. */
export const isGlued = (src: string, before: number, after: number): boolean =>
  /[\w\-/:[(]/.test(src[before] ?? '') || /[\w\-/:\])%]/.test(src[after] ?? '');

export function walk(src: string, tokens: Token[], base: Frame, out: Scan, parent?: Literal): void {
  let pos = 0;

  const textAt = (i: number): string => tokens[i]?.text ?? '';
  const inner = (t: Token): string => src.slice(t.start + 1, t.end - 1);
  /** Whether the token at `i` begins a statement that no `;` separates from the last one. */
  const isNewStatement = (i: number): boolean => {
    const prev = tokens[i - 1];
    const token = tokens[i];
    if (!prev || !token || token.kind === 'punct' || KEYWORDS.has(prev.text)) return false;
    if (prev.kind === 'punct' && !/^[)\]}]$/.test(prev.text)) return false;
    return src.slice(prev.end, token.start).includes('\n');
  };

  /** Steps over a bracket group without reading it. */
  const skipGroup = (): void => {
    let depth = 0;
    do {
      if (/^[([{]$/.test(textAt(pos))) depth++;
      else if (/^[)\]}]$/.test(textAt(pos))) depth--;
      pos++;
    } while (depth > 0 && pos < tokens.length);
  };

  /**
   * Past a `<…>` at `at`, or -1 when the `<` compares. Only the type arguments of a
   * call are looked for: `$state<Record<string, string>>(…)`.
   */
  const pastTypeArguments = (at: number): number => {
    let depth = 0;
    // The limit is for a list of comparisons, where every `<` would look to the end.
    for (let i = at; i < Math.min(tokens.length, at + 200); i++) {
      if (textAt(i) === '<') depth++;
      else if (textAt(i) === '>' && --depth === 0) return textAt(i + 1) === '(' ? i + 1 : -1;
      else if (/^(?:&&|\|\||[=!]==?|\?|;)$/.test(textAt(i)) && depth < 2) return -1;
    }
    return -1;
  };

  /** Steps over the type of a declaration, up to its `=`. */
  const skipAnnotation = (): void => {
    if (textAt(pos) !== ':') return;
    let depth = 0;
    for (; pos < tokens.length; pos++) {
      const text = textAt(pos);
      if (depth === 0 && (/^(?:=|;|,|of|in)$/.test(text) || isNewStatement(pos))) return;
      if (/^[([{<]$/.test(text)) depth++;
      else if (/^[)\]}>]$/.test(text) && --depth < 0) return;
    }
  };

  /** Reads the bracket group that opens at `pos` and steps past it. */
  const enter = (frame: Frame): void => {
    if (out.depth === MAX_DEPTH) {
      skipGroup();
      return;
    }
    out.depth++;
    pos++;
    group(textAt(pos - 1) as '{', frame);
    pos++;
    out.depth--;
  };

  /** Reads one bracket level (or the whole region) up to its closer. */
  const group = (opener: '' | '{' | '(' | '[', outer: Frame): void => {
    let frame = outer;
    while (pos < tokens.length) {
      const token = tokens[pos] as Token;
      const { kind, text } = token;
      const before = textAt(pos - 1);
      const after = textAt(pos + 1);

      if (kind === 'punct' && /^[)\]}]$/.test(text)) return;
      const separates = text === ',' || text === ';';
      if (separates || isNewStatement(pos)) frame = outer;

      const isFirst = /^[{(,]$/.test(before) && (kind === 'word' || kind === 'string');
      if (opener === '{' && isFirst) {
        const name = kind === 'string' ? inner(token) : text;
        if (after === ':') {
          if (kind === 'string') literal(token, outer, namesEntry(pos + 2) ? 'entry' : 'test');
          frame = under(outer, name, 'key');
          pos += 2;
          continue;
        }
        // `{ id, cls }` is `{ id: id, cls: cls }`.
        if (/^[,}]$/.test(after)) frame = under(outer, name, 'key');
      } else if (opener === '(' && isFirst && after === ':') {
        // A parameter with a type: `(status: 'to-do') => …`.
        pos++;
        skipAnnotation();
        frame = under(OPEN, text, 'bind');
        continue;
      }

      if (/^[{[(]$/.test(text)) {
        enter(text === '{' ? braced(before, frame) : frame);
      } else if (kind === 'word') {
        frame = word(token, frame, outer);
      } else {
        if (kind === 'string' || kind === 'template') literal(token, frame);
        pos++;
      }
    }
  };

  /** What a `{` after this text opens: a function body or a block, else an object. */
  const braced = (before: string, frame: Frame): Frame =>
    /^(?:=>|\)|else|try|do|finally)$/.test(before)
      ? { ...OPEN, returns: frame.returns ?? frame }
      : frame;

  /**
   * Whether the object value at `i` is text or an object of its own, so that its key names it.
   * One that goes on after it is a condition: `{ 'p-4': ['a', 'b'].includes(x) }`.
   */
  const namesEntry = (i: number): boolean => {
    const at = pos;
    pos = i;
    if (/^[[{]$/.test(textAt(i))) skipGroup();
    else if (/^(?:string|template)$/.test(tokens[i]?.kind ?? '')) pos++;
    const end = pos;
    pos = at;
    return CLASS_CALL.test(textAt(i)) || (end > i && /^(?:[,}]|as|satisfies|)$/.test(textAt(end)));
  };

  const literal = (token: Token, frame: Frame, key?: Literal['key']): void => {
    const before = textAt(pos - 1);
    const after = textAt(pos + 1);
    if (before === 'from' || before === 'import') {
      out.modules.push(token);
      return;
    }
    const compared =
      COMPARISON.test(before) ||
      COMPARISON.test(after) ||
      /^(?:case|as|\|)$/.test(before) || // `case 'x'`, and the literal types of a union
      /^(?:in|\|)$/.test(after);
    const entry: Literal = { token, frame: compared ? INERT : frame, key, parent };
    out.literals.push(entry);
    if (out.depth === MAX_DEPTH) return;
    for (const [s, e] of token.holes ?? []) {
      const { length } = out.refs;
      out.depth++;
      walk(src, tokenize(src, s, e), entry.frame, out, entry);
      out.depth--;
      if (isGlued(src, s - 3, e + 1)) out.refs.length = length;
    }
  };

  /** Reads a word and what hangs on it; returns the frame for what follows. */
  const word = (token: Token, frame: Frame, outer: Frame): Frame => {
    const before = textAt(pos - 1);
    const next = tokens[pos + 1];
    pos++;

    if (/^(?:const|let|var)$/.test(token.text) && next !== undefined) {
      if (next.kind === 'word') {
        pos++;
        skipAnnotation();
        return under(outer, next.text, 'bind');
      }
      if (next.text !== '{' && next.text !== '[') return outer;
      // A destructuring pattern: its defaults are values, its names bind the initializer.
      const from = pos;
      enter(OPEN);
      const owner = patternOwners(tokens.slice(from, pos));
      skipAnnotation();
      return { owner, keys: [], sink: 'open' };
    }
    if (token.text === 'function' && next?.kind === 'word') {
      pos++;
      if (textAt(pos) === '(') enter(OPEN);
      while (pos < tokens.length && !/^[{;]$/.test(textAt(pos))) pos++;
      return { ...OPEN, returns: under(OPEN, next.text, 'bind') };
    }
    // Type declarations hold literal types, not values.
    const isType = token.text === 'type' && /^[=<]$/.test(textAt(pos + 1));
    if (next?.kind === 'word' && before !== '.' && (isType || token.text === 'interface')) {
      pos++;
      while (pos < tokens.length && !/^[;)\]}]$/.test(textAt(pos)) && !isNewStatement(pos)) {
        if (/^[([{]$/.test(textAt(pos))) skipGroup();
        else pos++;
      }
      return outer;
    }
    if (token.text === 'return') return frame.returns ?? frame;
    if (KEYWORDS.has(token.text) && token.text !== 'import' && token.text !== 'this') return frame;

    // A chain: `styles.header`, `map[tone]?.cls`, `cn(…)`, `el.classList.add(…)`.
    const names = [token.text];
    const props: string[] = [];
    let opaque = false;
    let indexed = false;
    for (;;) {
      if (textAt(pos) === '<') {
        const past = pastTypeArguments(pos);
        if (past !== -1) pos = past;
      }
      const at = textAt(pos);
      if (at === '.' || at === '?.') {
        const name = tokens[pos + 1];
        if (name?.kind !== 'word') {
          pos++;
          continue;
        }
        names.push(name.text);
        if (textAt(pos + 2) !== '(') props.push(name.text);
        else if (!/^(?:join|trim|concat|filter|flat|at|slice)$/.test(name.text)) opaque = true;
        pos += 2;
        continue;
      }
      if (at === '[' && !isNewStatement(pos)) {
        // An index looks up; it does not render.
        const key = tokens[pos + 1];
        if (key?.kind === 'string' && textAt(pos + 2) === ']') props.push(inner(key));
        else indexed = true;
        enter(INERT);
      } else if (at === '(') {
        const last = names.at(-1) ?? '';
        const argument = tokens[pos + 1];
        if (token.text === 'import' && names.length === 1 && argument?.kind === 'string') {
          out.modules.push(argument);
          enter(INERT);
        } else if (names.includes('classList')) enter(last === 'contains' ? INERT : CLASS);
        else if (ADDING_CALL.test(last) && names.length > 1) enter(bound(names.slice(0, -1)));
        // `$state.raw(…)` as `$state(…)`.
        else enter(under(frame, PASSING_CALL.test(token.text) ? token.text : last, 'call'));
      } else {
        break;
      }
    }

    const after = textAt(pos);
    if (ASSIGNMENT.test(after)) {
      pos++;
      return bound(names);
    }
    const condition =
      /^(?:\?|&&|in|[=!]==?|[<>]=?)$/.test(after) || /^(?:!|in|[=!]==?|[<>]=?)$/.test(before);
    if (!condition && !(opaque && props.length === 0)) {
      out.refs.push({
        name: token.text,
        props,
        exact: !opaque && !indexed && !frame.keys.includes('*'),
        frame
      });
    }
    return frame;
  };

  /** What is assigned or added to `a.b.c`: whoever reads one of the names gets it. */
  const bound = (names: readonly string[]): Frame => ({
    ...under(OPEN, names.at(-1) ?? '', 'bind'),
    owner: names.map((name) => ({ name }))
  });

  while (pos < tokens.length) {
    group('', base);
    pos++; // a stray closer
  }
}

/** One way a class position reads a variable. */
interface Read {
  props: readonly string[];
  /** Whether it renders the value itself, and so the keys of a class object. */
  exact: boolean;
}

/** The reads that reach a value in this frame, less the properties its keys already answer. */
export function readsOf(frame: Frame, reads: ReadonlyMap<string, readonly Read[]>): Read[] {
  return frame.owner.flatMap(({ name, prop }) =>
    (reads.get(name) ?? []).flatMap((read) => {
      const props = prop === undefined ? read.props : [prop, ...read.props];
      if (frame.keys.length > 0 && !props.every((p) => frame.keys.includes(p))) return [];
      return [
        {
          props: props.filter((p) => !frame.keys.includes(p)),
          exact: read.exact && frame.keys.every((k) => props.includes(k))
        }
      ];
    })
  );
}

/**
 * The variables class positions read, followed through assignments: `class={cls}`
 * makes `cls` one, and `const cls = tones[tone]` makes `tones` one.
 */
export function classVariables(refs: readonly Ref[]): Map<string, Read[]> {
  const reads = new Map<string, Read[]>();
  const pending: string[] = [];
  const add = (name: string, read: Read): void => {
    const known = reads.get(name) ?? [];
    const path = read.props.join();
    // A cycle (`a = b.x; b = a.y`) would grow the paths for ever; no class sits that deep.
    if (read.props.length > 3 || known.length > 64) return;
    if (known.some((k) => k.exact === read.exact && k.props.join() === path)) return;
    reads.set(name, [...known, read]);
    pending.push(name);
  };

  const byOwner = new Map<string, Ref[]>();
  for (const ref of refs) {
    const { sink, owner } = ref.frame;
    if (holdsClasses(sink)) add(ref.name, ref);
    if (sink === 'inert' || sink === 'axes') continue;
    for (const { name } of owner) {
      const known = byOwner.get(name);
      if (known) known.push(ref);
      else byOwner.set(name, [ref]);
    }
  }
  for (let owner = pending.pop(); owner !== undefined; owner = pending.pop()) {
    for (const { name, props, exact, frame } of byOwner.get(owner) ?? []) {
      for (const read of readsOf(frame, reads)) {
        add(name, { props: [...props, ...read.props], exact: exact && read.exact });
      }
    }
  }
  return reads;
}
