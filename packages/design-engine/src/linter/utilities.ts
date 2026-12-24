/**
 * What the linter knows about Tailwind's vocabulary: the palette, the roots that
 * take a colour, and the shape of a utility. Copies, because the engine ships
 * without Tailwind; the tests hold each list against the installed one.
 */

import { INTENT_NAMES, SEMANTIC_NAMESPACES, VALID_TOKEN_CORES } from './tokens.js';

/**
 * Tailwind's default palette — the `--color-*` keys of `tailwindcss/theme.css` —
 * minus `neutral`, which Urbicon redefines as its own token scale. The stepped
 * families take a `-50`…`-950` step; `white` and `black` are step-less keys.
 * `linter.test.ts` lints every key of the installed theme and fails on one this
 * list misses.
 */
export const RAW_PALETTE =
  'slate|gray|zinc|stone|mauve|olive|mist|taupe|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
export const RAW_PALETTE_STEP = '50|100|200|300|400|500|600|700|800|900|950';
export const RAW_PALETTE_STEPLESS = 'white|black';

/**
 * Colour-bearing Tailwind prefixes (longest first so `border-l` wins over `border`).
 * `linter.test.ts` reads every root Tailwind's class list feeds a theme colour into
 * and fails on one missing here that its exception list does not name.
 */
export const COLOR_PREFIXES = [
  'scrollbar-thumb',
  'scrollbar-track',
  'inset-shadow',
  'drop-shadow',
  'text-shadow',
  'ring-offset',
  'inset-ring',
  'border-bs',
  'border-be',
  'border-x',
  'border-y',
  'border-t',
  'border-r',
  'border-b',
  'border-l',
  'border-s',
  'border-e',
  'bg',
  'text',
  'border',
  'shadow',
  'ring',
  'divide',
  'outline',
  'decoration',
  'fill',
  'stroke',
  'from',
  'via',
  'to',
  'accent',
  'caret',
  'placeholder'
];

/**
 * Roots that make a glued interpolation (`gap-{n}`) a broken utility: every colour
 * prefix, plus the scales. Roots that are ordinary words in a project's own class
 * names (`order-{id}`, `list-{kind}`, `content-{slug}`) stay out, because in a
 * class attribute those name a hand-written class as often as a utility.
 */
export const INTERPOLATED_ROOTS = [
  ...COLOR_PREFIXES,
  ...'gap gap-x gap-y space-x space-y divide-x divide-y'.split(' '),
  ...'p px py pt pb pl pr ps pe m mx my mt mb ml mr ms me'.split(' '),
  ...'w h min-w min-h max-w max-h size basis'.split(' '),
  ...'top left right bottom inset inset-x inset-y z'.split(' '),
  ...'grid-cols grid-rows col-span col-start col-end row-span row-start row-end'.split(' '),
  ...'rounded rounded-t rounded-r rounded-b rounded-l rounded-s rounded-e'.split(' '),
  ...'rounded-tl rounded-tr rounded-bl rounded-br rounded-ss rounded-se rounded-es rounded-ee'.split(
    ' '
  ),
  ...'font leading tracking line-clamp opacity duration delay ease'.split(' '),
  ...'scale scale-x scale-y rotate translate translate-x translate-y skew-x skew-y'.split(' ')
];

/** Colour names that may stand between a colour root and an interpolated step (`bg-red-{n}`). */
export const COLOR_FAMILIES = [
  ...RAW_PALETTE.split('|'),
  ...INTENT_NAMES,
  ...SEMANTIC_NAMESPACES.map((ns) => ns.replace(/-$/, ''))
];

/** Marks an interpolation in the text handed to {@link classForm}. */
export const HOLE = '\uFFFC';

const KEYWORDS = new Set(
  (
    'flex grid block inline inline-block inline-flex inline-grid hidden contents relative absolute ' +
    'fixed sticky static truncate underline uppercase lowercase capitalize italic antialiased ' +
    'rounded border shadow ring outline transition sr-only not-sr-only container visible invisible ' +
    'group peer grow shrink tabular-nums isolate'
  ).split(' ')
);
const ROOT = new RegExp(
  `^(?:${[
    ...INTERPOLATED_ROOTS,
    ...'flex grid items justify self place-items place-content content overflow overflow-x overflow-y'.split(
      ' '
    ),
    ...'cursor select pointer-events whitespace break object align aspect order columns'.split(' '),
    ...'transition animate origin blur backdrop-blur underline-offset outline-offset grow shrink'.split(
      ' '
    ),
    ...'list snap touch resize will-change scroll-m scroll-mt scroll-p stroke bg-linear-to'.split(
      ' '
    )
  ]
    .sort((a, b) => b.length - a.length)
    .join('|')})-(.+)$`
);
const SCALE_VALUE = new RegExp(
  `^(?:\\d+(?:\\.\\d+)?(?:/\\d+)?%?|\\[\\]|\\(\\)|${(
    'px full auto none screen min max fit xs sm base md lg xl 2xs 3xs \\d?xl svh dvh svw dvw ' +
    'center start end between around evenly stretch baseline row col row-reverse col-reverse wrap ' +
    'nowrap pre pre-line pre-wrap words all hidden scroll visible clip pointer default not-allowed ' +
    'grab wait help colors opacity transform left right top bottom middle justify cover contain ' +
    'square video thin extralight light normal medium semibold bold extrabold black mono sans serif ' +
    'tight snug relaxed loose tighter wide wider widest in out in-out linear spin pulse bounce ping ' +
    'inside outside disc decimal dashed dotted solid double transparent current inherit'
  )
    .split(' ')
    .join('|')}|(?:${RAW_PALETTE})-(?:${RAW_PALETTE_STEP})|${RAW_PALETTE_STEPLESS})$`
);
const PALETTE_UTILITY = new RegExp(
  `^(?:${COLOR_PREFIXES.join('|')})-(?:${RAW_PALETTE})-(?:${RAW_PALETTE_STEP})(?:/|$)`
);
const VARIANT = new RegExp(
  `^(?:\\*{1,2}|\\[.*\\]|@.+|(?:max-|min-)?(?:sm|md|lg|xl|2xl)|(?:group|peer|data|aria|has|not|in|supports|nth|min|max)-.+|${(
    'hover focus focus-visible focus-within active visited target disabled enabled checked ' +
    'indeterminate default optional required valid invalid user-valid user-invalid in-range ' +
    'out-of-range read-only empty open inert autofill placeholder-shown first last only odd even ' +
    'first-of-type last-of-type only-of-type before after first-letter first-line marker selection ' +
    'file placeholder backdrop details-content dark starting print noscript motion-safe ' +
    'motion-reduce contrast-more contrast-less forced-colors inverted-colors pointer-none ' +
    'pointer-coarse pointer-fine any-pointer-none any-pointer-coarse any-pointer-fine portrait ' +
    'landscape ltr rtl'
  )
    .split(' ')
    .join('|')})$`
);

/** Whether `md:hover` and the like are all variants Tailwind has; `foo` may be a project's own prefix. */
export const areVariants = (prefix: string): boolean =>
  prefix.split(/:(?![^[]*\])/).every((variant) => VARIANT.test(variant));

/** Bracketed values may hold any character a class may, so they are folded before the shape is read. */
const foldBrackets = (token: string): string => {
  let out = token;
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out.replace(/\[[^[\]]+\]/g, '[]').replace(/\((?!\))[^()]+\)/g, '()');
  }
  return out;
};

/** Whether Tailwind or the token system has this value on some root: `4`, `1/2`, `[…]`, `surface-base/50`. */
function isKnownValue(value: string): boolean {
  if (SCALE_VALUE.test(value)) return true;
  const [core = '', modifier = ''] = value.split('/');
  return (
    (SCALE_VALUE.test(core) || VALID_TOKEN_CORES.has(core)) &&
    /^(?:[\d.]+|\[\]|\(\)|[a-z]*)$/.test(modifier)
  );
}

type TokenShape =
  /** Only a class looks like this: `bg-red-500`, `w-[40%]`, `hover:p-4`. */
  | 'proof'
  /** A utility Tailwind has, whose spelling an id may share: `z-10`, `flex`, `text-sm`. */
  | 'utility'
  /** On a utility root, but with a value Tailwind does not know: `from-status-open`, `gap-${n}`. */
  | 'candidate'
  /** A possible class name that says nothing: `my-card`. */
  | 'word'
  /** Not a class: a path, a URL, prose punctuation. */
  | 'foreign';

function tokenShape(raw: string): TokenShape {
  const token = foldBrackets(raw);
  if (!/^[!*@\w\uFFFC[(-][\w\uFFFC@*.\-:/%[\]()!]*$/.test(token) || /[.:/]$/.test(token)) {
    return 'foreign';
  }
  if (/\/.*\/|:\/\/|\.[A-Za-z]\w{1,4}$/.test(token)) return 'foreign';
  const parts = token.split(':');
  const body = (parts.pop() ?? '').replace(/^!/, '').replace(/!$/, '').replace(/^-/, '');
  const variants = parts.length > 0 && parts.every((v) => VARIANT.test(v));
  const value = ROOT.exec(body)?.[1];
  if (KEYWORDS.has(body) || (value !== undefined && isKnownValue(value))) {
    return variants || /[[(]/.test(body) || PALETTE_UTILITY.test(body) ? 'proof' : 'utility';
  }
  // A measured value around the interpolation (`w-[${n}%]`); a bare `row-[${n}]` is a key as well.
  if (value !== undefined) return /\[[^\]]*\uFFFC[^\]]+\]/.test(raw) ? 'proof' : 'candidate';
  if (variants) return 'candidate';
  return token.includes('/') ? 'foreign' : 'word';
}

/**
 * What the text of a whole string says about whether it is a class list, for a
 * string whose position does not say it.
 *
 * - `'class'` — it can only be one: a token no id would spell that way, or a list
 *   in which at least two tokens are utilities and at least half of them all.
 * - `'maybe'` — a lone `z-10`, `from-status-open` or `gap-${n}` is as good a status
 *   key or DOM id as it is a class.
 * - `'none'` — it holds no utility.
 * - `'foreign'` — it cannot be a class list: a path, a URL, prose.
 */
export function classForm(text: string): 'class' | 'maybe' | 'none' | 'foreign' {
  const shapes = text
    .split(/\s+/)
    .filter((t) => t !== '' && t !== HOLE)
    .map(tokenShape);
  if (shapes.includes('foreign')) return 'foreign';
  const count = (...wanted: TokenShape[]): number =>
    shapes.filter((s) => wanted.includes(s)).length;
  const utilities = count('proof', 'utility', 'candidate');
  if (utilities === 0) return 'none';
  if (utilities * 2 < shapes.length) return 'maybe';
  if (count('proof') > 0) return 'class';
  return utilities > 1 && count('utility') > 0 ? 'class' : 'maybe';
}
