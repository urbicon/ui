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
const CLASS_CALL = /^(?:tv|cva|cn|cx|clsx|classnames|twMerge|twJoin)$/;

/** Attributes that never hold a class, on a component as on an element. */
export const INERT_NAME =
  /^(?:id|for|htmlFor|name|href|src|srcset|key|url|uri|path|route|slug|file|filename)$|^(?:data|aria)-|(?:Id|Key|Url|Href|Src|Path|Slug)$/;
/** Names that hold text or a value. A palette entry's `value` may still be a class. */
export const TEXT_NAME =
  /^(?:value|label|title|description|text|placeholder|alt|message|type|kind)$/;
/** Calls that hand on what they are given, or what their callback returns. */
const PASSING_CALL =
  /^(?:\$state|\$derived|\$bindable|freeze|untrack|map|flatMap|concat|entries|values)$/;
/** Of these, the ones a class position takes the values from, not the keys: `Object.entries(tones)`. */
const ENTRIES_CALL = /^(?:entries|values)$/;
/** Calls that look a string up instead of rendering it. */
const INERT_CALL =
  /^(?:fetch|goto|querySelector|querySelectorAll|getElementById|getItem|setItem|removeItem|includes|startsWith|endsWith|indexOf|has|get|matches|closest)$/;
/** Entries of these `tv()` keys name variant values and slots; only their `class` is one. */
const AXES_NAME = /^compound(?:Variants|Slots)$/;

const COMPARISON = new Set(['===', '!==', '==', '!=']);
const ASSIGNMENT = new Set(['=', '+=', '??=', '||=', '&&=']);
const KEYWORDS = new Set(
  (
    'await break case catch class const continue default delete do else enum export extends false ' +
    'finally for function if implements import in instanceof interface let new null of return ' +
    'satisfies static super switch this throw true try type typeof undefined var void while with ' +
    'yield as async'
  ).split(' ')
);

export type Sink =
  | 'class'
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
  /** Behind `Object.entries`: the keys of the object are no classes, its values may be. */
  valuesOnly?: boolean;
  /** In a function body, where a `return` hands its value; the other statements go nowhere. */
  returns?: Frame;
}
export const OPEN: Frame = { owner: [], keys: [], sink: 'open' };
export const INERT: Frame = { ...OPEN, sink: 'inert' };
export const CLASS: Frame = { ...OPEN, sink: 'class' };

export interface Literal {
  token: Token;
  frame: Frame;
  /** A quoted object key: a class in `class={{ 'p-4': open }}`, a lookup name in `labels[status]`. */
  isKey: boolean;
  /** A template this literal stands inside of. */
  parent?: Literal;
}

/** A variable read in value position, with the properties taken from it. */
export interface Ref {
  name: string;
  props: readonly string[];
  /** Read as a whole, with no index, property or call. */
  whole: boolean;
  frame: Frame;
}

/** What {@link walk} records. */
export interface Scan {
  literals: Literal[];
  refs: Ref[];
  modules: Token[];
}

const namesClasses = (name: string): boolean => CLASS_WORD.test(name) && !INERT_NAME.test(name);

/** The frame of what stands under a key, in a call or behind a binding of that name. */
function under(frame: Frame, name: string, kind: 'key' | 'call' | 'bind'): Frame {
  if (kind === 'bind') {
    return { owner: [{ name }], keys: [], sink: under(OPEN, name, 'key').sink };
  }
  if (kind === 'call') {
    const sink =
      frame.sink === 'inert' || INERT_CALL.test(name)
        ? 'inert'
        : CLASS_CALL.test(name) || namesClasses(name)
          ? 'class'
          : PASSING_CALL.test(name) || frame.sink !== 'class'
            ? frame.sink
            : 'open'; // `toneFor('x')` returns a class; what it takes may be anything.
    const passes = sink === 'class' || PASSING_CALL.test(name);
    return passes
      ? { ...frame, sink, valuesOnly: frame.valuesOnly || ENTRIES_CALL.test(name) }
      : { ...frame, owner: [], sink };
  }
  let { sink } = frame;
  if (sink === 'axes') sink = namesClasses(name) ? 'class' : 'inert';
  else if (sink !== 'inert') {
    if (AXES_NAME.test(name)) sink = 'axes';
    else if (name === 'defaultVariants') sink = 'inert';
    else if (sink !== 'class') {
      if (namesClasses(name)) sink = 'class';
      else if (INERT_NAME.test(name) || TEXT_NAME.test(name)) sink = 'unlikely';
    }
  }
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

export function walk(src: string, tokens: Token[], base: Frame, out: Scan, parent?: Literal): void {
  let pos = 0;

  const inner = (t: Token): string => src.slice(t.start + 1, t.end - 1);
  const isNewStatement = (prev: Token | undefined, token: Token): boolean =>
    prev !== undefined &&
    token.kind !== 'punct' &&
    (prev.kind !== 'punct' || /^[)\]}]$/.test(prev.text)) &&
    !KEYWORDS.has(prev.text) &&
    /\n/.test(src.slice(prev.end, token.start));

  /** Steps over a bracket group without reading it. */
  const skipGroup = (): void => {
    let depth = 0;
    do {
      const text = tokens[pos++]?.text ?? '';
      if (/^[([{]$/.test(text)) depth++;
      else if (/^[)\]}]$/.test(text)) depth--;
    } while (depth > 0 && pos < tokens.length);
  };

  /**
   * Past a `<…>` at `at`, or -1 when the `<` compares. Only the type arguments of a
   * call are looked for: `$state<Record<string, string>>(…)`.
   */
  const pastTypeArguments = (at: number): number => {
    let depth = 0;
    for (let i = at; i < tokens.length; i++) {
      const token = tokens[i] as Token;
      if (token.text === '<') depth++;
      else if (token.text === '>' && --depth === 0) return tokens[i + 1]?.text === '(' ? i + 1 : -1;
      else if (/^(?:&&|\|\||[=!]==?|\?|;)$/.test(token.text) && depth < 2) return -1;
    }
    return -1;
  };

  /** Steps over the type of a declaration, up to its `=`. */
  const skipAnnotation = (): void => {
    if (tokens[pos]?.text !== ':') return;
    let depth = 0;
    for (; pos < tokens.length; pos++) {
      const { text } = tokens[pos] as Token;
      if (depth === 0 && /^(?:=|;|,|of|in)$/.test(text)) return;
      if (depth === 0 && isNewStatement(tokens[pos - 1], tokens[pos] as Token)) return;
      if (/^[([{<]$/.test(text)) depth++;
      else if (/^[)\]}>]$/.test(text) && --depth < 0) return;
    }
  };

  /** Reads one bracket level (or the whole region) up to its closer. */
  const group = (opener: '' | '{' | '(' | '[', outer: Frame): void => {
    let frame = outer;
    while (pos < tokens.length) {
      const token = tokens[pos] as Token;
      const prev = tokens[pos - 1];
      const next = tokens[pos + 1];

      if (token.kind === 'punct' && /^[)\]}]$/.test(token.text)) return;
      if (token.text === ',' || token.text === ';' || isNewStatement(prev, token)) frame = outer;
      if (token.text === ',' || token.text === ';') {
        pos++;
        continue;
      }

      // `key:` of an object, quoted or not.
      const entryStart = opener === '{' && (prev?.text === '{' || prev?.text === ',');
      if (entryStart && next?.text === ':' && (token.kind === 'word' || token.kind === 'string')) {
        if (token.kind === 'string') literal(token, outer, true);
        frame = under(outer, token.kind === 'string' ? inner(token) : token.text, 'key');
        pos += 2;
        continue;
      }

      if (token.text === '{' || token.text === '[' || token.text === '(') {
        pos++;
        group(token.text, token.text === '{' ? braced(prev, frame) : frame);
        pos++;
        continue;
      }
      if (token.kind === 'string' || token.kind === 'template') {
        literal(token, frame);
        pos++;
        continue;
      }
      if (token.kind !== 'word') {
        pos++;
        continue;
      }
      frame = word(token, frame, outer);
    }
  };

  /** What a `{` after `prev` opens: a function body or a block, else an object. */
  const braced = (prev: Token | undefined, frame: Frame): Frame => {
    if (prev?.text === '=>') return { ...OPEN, returns: { ...frame, returns: undefined } };
    if (/^(?:\)|else|try|do|finally)$/.test(prev?.text ?? '')) {
      return { ...OPEN, returns: frame.returns ?? frame };
    }
    return frame;
  };

  const literal = (token: Token, frame: Frame, isKey = false): void => {
    const prev = tokens[pos - 1];
    const next = tokens[pos + 1];
    if (prev?.text === 'from' || prev?.text === 'import') {
      out.modules.push(token);
      return;
    }
    const compared =
      COMPARISON.has(prev?.text ?? '') ||
      COMPARISON.has(next?.text ?? '') ||
      /^(?:case|as|\|)$/.test(prev?.text ?? '') || // `case 'x'`, and the literal types of a union
      /^(?:in|\|)$/.test(next?.text ?? '');
    const entry: Literal = { token, frame: compared ? INERT : frame, isKey, parent };
    out.literals.push(entry);
    for (const [s, e] of token.holes ?? []) {
      walk(src, tokenize(src, s, e), entry.frame, out, entry);
    }
  };

  /** Reads a word and what hangs on it; returns the frame for what follows. */
  const word = (token: Token, frame: Frame, outer: Frame): Frame => {
    const prev = tokens[pos - 1];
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
      pos++;
      group(next.text, OPEN);
      pos++;
      const owner = patternOwners(tokens.slice(from, pos));
      skipAnnotation();
      return { owner, keys: [], sink: 'open' };
    }
    if (token.text === 'function' && next?.kind === 'word') {
      pos++;
      if (tokens[pos]?.text === '(') {
        pos++;
        group('(', OPEN);
        pos++;
      }
      while (pos < tokens.length && tokens[pos]?.text !== '{' && tokens[pos]?.text !== ';') pos++;
      if (tokens[pos]?.text === '{') {
        pos++;
        group('{', { ...OPEN, returns: under(OPEN, next.text, 'bind') });
        pos++;
      }
      return outer;
    }
    // Type declarations hold literal types, not values.
    if (next?.kind === 'word' && prev?.text !== '.') {
      if (token.text === 'interface') {
        while (pos < tokens.length && tokens[pos]?.text !== '{') pos++;
        skipGroup();
        return outer;
      }
      if (token.text === 'type' && /^[=<]$/.test(tokens[pos + 1]?.text ?? '')) {
        pos++;
        while (pos < tokens.length && tokens[pos]?.text !== ';') {
          if (isNewStatement(tokens[pos - 1], tokens[pos] as Token)) break;
          if (/^[)\]}]$/.test(tokens[pos]?.text ?? '')) break;
          if (/^[([{]$/.test(tokens[pos]?.text ?? '')) skipGroup();
          else pos++;
        }
        return outer;
      }
    }
    if (token.text === 'return') return frame.returns ?? frame;
    if (KEYWORDS.has(token.text) && token.text !== 'import' && token.text !== 'this') return frame;

    // A chain: `styles.header`, `map[tone]?.cls`, `cn(…)`, `el.classList.add(…)`.
    const names = [token.text];
    const props: string[] = [];
    let opaque = false;
    const from = pos;
    for (;;) {
      if (tokens[pos]?.text === '<') {
        const past = pastTypeArguments(pos);
        if (past !== -1) pos = past;
      }
      const at = tokens[pos];
      if (at?.text === '.' || at?.text === '?.') {
        const name = tokens[pos + 1];
        if (name?.kind !== 'word') {
          pos++;
          continue;
        }
        names.push(name.text);
        if (tokens[pos + 2]?.text !== '(') props.push(name.text);
        else if (!/^(?:join|trim|concat|filter|flat|at|slice)$/.test(name.text)) opaque = true;
        pos += 2;
      } else if (at?.text === '[' && !isNewStatement(tokens[pos - 1], at)) {
        // An index looks up; it does not render.
        const key = tokens[pos + 1];
        if (key?.kind === 'string' && tokens[pos + 2]?.text === ']') props.push(inner(key));
        pos++;
        group('[', INERT);
        pos++;
      } else if (at?.text === '(') {
        pos++;
        if (token.text === 'import' && names.length === 1 && tokens[pos]?.kind === 'string') {
          out.modules.push(tokens[pos] as Token);
          skipTo(')');
        } else {
          // `el.classList.add(…)`, `$state.raw(…)`, `styles.base(…)`.
          const last = names.at(-1) ?? '';
          const call = INERT_CALL.test(last)
            ? last
            : (names.find((n) => namesClasses(n) || PASSING_CALL.test(n)) ?? last);
          group('(', under(frame, call, 'call'));
        }
        pos++;
      } else {
        break;
      }
    }

    const whole = pos === from;
    const after = tokens[pos]?.text ?? '';
    if (ASSIGNMENT.has(after)) {
      pos++;
      const bound = under(OPEN, names.at(-1) ?? '', 'bind');
      return { ...bound, owner: names.map((name) => ({ name })) };
    }
    const condition =
      after === '?' ||
      after === '&&' ||
      COMPARISON.has(after) ||
      /^[<>]=?$/.test(after) ||
      COMPARISON.has(prev?.text ?? '') ||
      /^[!<>]=?$/.test(prev?.text ?? '');
    if (!condition && !(opaque && props.length === 0)) {
      out.refs.push({ name: token.text, props, whole: whole && !frame.valuesOnly, frame });
    }
    return frame;
  };

  const skipTo = (closer: string): void => {
    while (pos < tokens.length && tokens[pos]?.text !== closer) pos++;
  };

  while (pos < tokens.length) {
    group('', base);
    pos++; // a stray closer
  }
}

/** One way a class position reads a variable. */
interface Read {
  props: readonly string[];
  whole: boolean;
}

/** The reads that reach a value in this frame, less the properties its keys already answer. */
export function readsOf(frame: Frame, reads: ReadonlyMap<string, readonly Read[]>): Read[] {
  return frame.owner.flatMap(({ name, prop }) =>
    (reads.get(name) ?? []).flatMap((read) => {
      const props = prop === undefined ? read.props : [prop, ...read.props];
      if (frame.keys.length > 0 && !props.every((p) => frame.keys.includes(p))) return [];
      return [{ props: props.filter((p) => !frame.keys.includes(p)), whole: read.whole }];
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
    if (read.props.length > 3 || known.length > 16) return;
    if (known.some((k) => k.whole === read.whole && k.props.join() === path)) return;
    reads.set(name, [...known, read]);
    pending.push(name);
  };

  const byOwner = new Map<string, Ref[]>();
  for (const ref of refs) {
    const { sink, owner } = ref.frame;
    if (sink === 'class') add(ref.name, ref);
    if (sink === 'inert' || sink === 'axes') continue;
    for (const { name } of owner) byOwner.set(name, [...(byOwner.get(name) ?? []), ref]);
  }
  for (let owner = pending.pop(); owner !== undefined; owner = pending.pop()) {
    for (const { name, props, whole, frame } of byOwner.get(owner) ?? []) {
      for (const read of readsOf(frame, reads)) {
        add(name, { props: [...props, ...read.props], whole: whole && read.whole });
      }
    }
  }
  return reads;
}
