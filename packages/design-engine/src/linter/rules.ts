/**
 * Deterministic design rules. Each is a fact about the code — a regex/string
 * match with no judgement — so it can carry `error`/`warning` severity and be
 * covered by regression tests. The prose source is the Anti-Patterns section of
 * `design-system/principles.md` plus the documented known failure modes
 * (token hallucination, dynamic Tailwind classes).
 *
 * The class rules declare `scope: 'code'` and see only strings that are or may be
 * class lists (scope.ts), never prose, so a page that *quotes* an anti-pattern
 * (linter docs, before/after migration guides) is not flagged as committing it. The
 * rules that read whole elements are in markup-rules.ts.
 */

import { MARKUP_RULES } from './markup-rules.js';
import {
  INTENT_NAMES,
  INTENT_PREFIXES,
  KNOWN_BAD_NAMESPACES,
  KNOWN_FOREIGN_CORES,
  SEMANTIC_NAMESPACES,
  suggestIntentTypo,
  VALID_TOKEN_CORES
} from './tokens.js';
import type { Finding, Rule } from './types.js';
import {
  areVariants,
  COLOR_FAMILIES,
  COLOR_PREFIXES,
  INTERPOLATED_ROOTS,
  RAW_PALETTE,
  RAW_PALETTE_STEP,
  RAW_PALETTE_STEPLESS
} from './utilities.js';

const SHADCN_FIX =
  'This is shadcn/ui vocabulary, not Urbicon UI. Use surface tokens (`bg-surface-base`/`-elevated`), text tokens (`text-text-primary`/`-secondary`), or intents (`bg-primary` as a fill, `text-success-text` as text).';

/** shadcn/ui-family cores (bare set + `-foreground` suffix + `fg`/`fg-`). */
function isForeignVocab(core: string): boolean {
  return (
    KNOWN_FOREIGN_CORES.has(core) ||
    core.endsWith('-foreground') ||
    core === 'fg' ||
    core.startsWith('fg-')
  );
}

/**
 * Where a utility can start: after whitespace, a quote, a variant's `:`, the `!`
 * modifier or an interpolation. After a word character, `-`, `.` or `/` the text sits
 * inside a longer name, a path or a CSS variable (`cover-w-3`, `./bg-white.png`,
 * `--text-white`). `\b` would open there too.
 */
const START = String.raw`(?<![\w./-])`;

/** An interpolation glued to what precedes it: `{x}` in Svelte, `${x}` in a template, escaped in a quoted one. */
const INTERPOLATION = String.raw`\\?\$?\{`;

function dedupeByLine(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  const out: Finding[] = [];
  for (const f of findings) {
    const key = `${f.ruleId}:${f.line}:${f.match}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

const rawTailwindColor: Rule = {
  id: 'raw-tailwind-color',
  scope: 'code',
  severity: 'error',
  description:
    'Raw Tailwind palette colour (e.g. `bg-blue-500`, `bg-white`) instead of a semantic token.',
  check(lines) {
    // Trailing `(?![a-z0-9-])` (not `\b`) so an optional `/NN` opacity suffix stays in the match.
    const re = new RegExp(
      `${START}(?:${COLOR_PREFIXES.join('|')})-(?:(?:${RAW_PALETTE})-(?:${RAW_PALETTE_STEP})|(?<stepless>${RAW_PALETTE_STEPLESS}))(?:\\/\\d{1,3})?(?![a-z0-9-])`,
      'g'
    );
    const findings: Finding[] = [];
    lines.forEach((line, i) => {
      for (const m of line.matchAll(re)) {
        findings.push({
          ruleId: this.id,
          severity: this.severity,
          kind: 'deterministic',
          message: `Raw Tailwind colour \`${m[0]}\` bypasses the token system (no dark-mode adaptation, no theming).`,
          fix: m.groups?.stepless
            ? 'Use a semantic token: `bg-surface-base`/`-elevated` for a white ground, `text-text-on-fill` for ink on a solid intent fill (`text-text-on-warning` on warning), `text-text-primary` for body ink. Where the colour must not flip with the mode — ink or a scrim over a photo, on a fixed-dark ground — the neutral scale ends are tokens too: `text-neutral-0`, `bg-neutral-950/50`.'
            : 'Use a semantic token: `bg-surface-*`, `text-text-*`, `border-border-*`, or an intent (`bg-primary` as a fill, `text-success-text` as text).',
          line: i + 1,
          match: m[0]
        });
      }
    });
    return dedupeByLine(findings);
  }
};

const darkModeOverride: Rule = {
  id: 'dark-mode-override',
  scope: 'code',
  severity: 'error',
  description: 'Manual `dark:` override instead of automatic `light-dark()` semantic tokens.',
  check(lines) {
    // Any utility may follow: `dark:!p-4`, `dark:-mt-2`, `dark:2xl:p-4`, `dark:*:p-4`, `dark:{cls}`.
    const re = /\bdark:(?=[^\s"'`:])/g;
    const findings: Finding[] = [];
    lines.forEach((line, i) => {
      for (const m of line.matchAll(re)) {
        findings.push({
          ruleId: this.id,
          severity: this.severity,
          kind: 'deterministic',
          message:
            'Manual `dark:` override. Dark mode resolves automatically via `light-dark()` semantic tokens.',
          fix: 'Remove the `dark:` variant and rely on semantic tokens (`bg-surface-elevated` etc.), which already switch.',
          line: i + 1,
          match: m[0]
        });
      }
    });
    return dedupeByLine(findings);
  }
};

const focusNotVisible: Rule = {
  id: 'focus-not-visible',
  scope: 'code',
  severity: 'error',
  description: 'Plain `focus:` ring instead of keyboard-only `focus-visible:`.',
  check(lines) {
    // The variant, `group-focus:` / `peer-focus/name:` included, before any utility; and the
    // same state as an arbitrary selector (`[&:focus]:ring-2`). Never `focus-visible:` or
    // `focus-within:`, nor a selector that names `:focus-visible` to leave the mouse out
    // (`[&:focus:not(:focus-visible)]:`), hence the look behind for an open bracket.
    const re =
      /(?<!\[[^\s\]]*)\bfocus(?:\/[\w-]+)?:(?=[^\s"'`:])|\[&[^\s\]()]*:focus(?![\w-])(?![^\s\]]*:focus-visible)[^\s\]]*\]:/g;
    const findings: Finding[] = [];
    lines.forEach((line, i) => {
      for (const m of line.matchAll(re)) {
        findings.push({
          ruleId: this.id,
          severity: this.severity,
          kind: 'deterministic',
          message:
            '`focus:` shows a focus ring on mouse clicks too. Keyboard-only rings are the house style.',
          fix: 'Use `focus-visible:` instead of `focus:`.',
          line: i + 1,
          match: m[0]
        });
      }
    });
    return dedupeByLine(findings);
  }
};

const hardcodedZIndex: Rule = {
  id: 'hardcoded-z-index',
  scope: 'code',
  severity: 'error',
  description: 'Hardcoded z-index instead of a `z-[var(--z-*)]` token.',
  check(lines) {
    // `z-10`, `-z-10`, `z-[999]`, `z-[-1]` — but not `z-[var(--z-modal)]` or `z-auto`.
    // Trailing `(?![\w-])` (not `\b`) so the bracket form terminates correctly after `]`.
    const re = new RegExp(`${START}-?z-(?:\\d+|\\[-?\\d+\\])(?![\\w-])`, 'g');
    const findings: Finding[] = [];
    lines.forEach((line, i) => {
      for (const m of line.matchAll(re)) {
        findings.push({
          ruleId: this.id,
          severity: this.severity,
          kind: 'deterministic',
          message: `Hardcoded z-index \`${m[0]}\` collides with the layering scale and can sit behind/above the wrong overlay.`,
          fix: 'Use a z-index token: `z-[var(--z-modal)]`, `z-[var(--z-dropdown)]`, `z-[var(--z-tooltip)]`, …',
          line: i + 1,
          match: m[0]
        });
      }
    });
    return dedupeByLine(findings);
  }
};

const COLOR_ROOT = `(?:${COLOR_PREFIXES.join('|')})`;
/** The static start of a utility whose value is missing: `gap-`, `w-1/`, `bg-red-`. */
const OPEN_UTILITY = `(?:(?:${INTERPOLATED_ROOTS.join('|')})-(?:\\d+/)?|${COLOR_ROOT}-(?:${COLOR_FAMILIES.join('|')})-)`;
/** An arbitrary value or variant left open: `w-[`, `grid-cols-[1fr_`, `[&:nth-child(`, `bg-(--c-`. */
const OPEN_BRACKET = String.raw`(?:(?:[a-z@][\w-]*-)?\[[^\s\]]*?|[a-z][\w-]*-\([^\s)]*?)`;

/** Spellings that say "utility" even where the string might be something else. */
const INTERPOLATED = `${START}-?(?:${OPEN_UTILITY}|${OPEN_BRACKET})${INTERPOLATION}`;
/** Spellings that are only broken where the string is a class for certain. */
const INTERPOLATED_CLASS = [
  INTERPOLATED,
  // An opacity: `bg-primary/{o}`.
  `${START}${COLOR_ROOT}-[\\w-]+/${INTERPOLATION}`,
  // An interpolated side: `p{side}-4`.
  `${START}-?(?:${INTERPOLATED_ROOTS.join('|')})${INTERPOLATION}[^{}]*\\}-`,
  // A variant and its utility apart: `hover:{cls}`, `{breakpoint}:flex`.
  `(?<![^\\s"'\`])(?:[^\\s"'\`{}:]+:)+[!-]?${INTERPOLATION}`,
  `${INTERPOLATION}[^{}]*\\}:(?=[\\w!@*[-])`,
  // Concatenation, where the string ends in the middle of the utility: `'gap-' + n`.
  `${START}-?(?:${OPEN_UTILITY}|${OPEN_BRACKET})(?=["'\`](?:\\s|$))`
].join('|');

/**
 * Tailwind reads class names out of the source text, so a name that is only complete
 * at runtime generates no CSS. That holds for every spelling here;
 * `interpolation.test.ts` asks Tailwind about each.
 *
 * **Gate-breaking since 8.51.0** for interpolation inside brackets (`w-[{pct}%]`),
 * after a colour family (`bg-red-{step}`), across a variant (`hover:{cls}`) and by
 * concatenation (`'gap-' + n`), all of which passed before.
 */
const dynamicClassInterpolation: Rule = {
  id: 'dynamic-class-interpolation',
  scope: 'code',
  severity: 'error',
  description:
    'String-interpolated Tailwind class fragment (e.g. `gap-{x}`, `w-[{pct}%]`) — never compiled by Tailwind.',
  check(lines, _raw, ctx) {
    const re = new RegExp(ctx?.uncertain ? INTERPOLATED : INTERPOLATED_CLASS, 'g');
    const findings: Finding[] = [];
    lines.forEach((line, i) => {
      for (const m of line.matchAll(re)) {
        const fragment = m[0].replace(/\s+/g, '');
        // `size-{size}` next to `.size-lg { … }` in the file's own <style> names that class.
        const prefix = /^[\w-]+-(?=\\?\$?\{|$)/.exec(fragment)?.[0];
        const variants = /^((?:[^[\]]|\[[^\]]*\])+):[!-]?\\?\$?\{$/.exec(fragment)?.[1];
        if (variants && !areVariants(variants)) continue;
        if (prefix && ctx?.localClasses.some((name) => name.startsWith(prefix))) continue;
        findings.push({
          ruleId: this.id,
          severity: this.severity,
          kind: 'deterministic',
          message: `Interpolated class fragment \`${fragment}…\` — Tailwind only compiles static class names, so this utility is never generated.`,
          fix: "Switch the whole class string per state: `class={isHero ? 'gap-4' : 'gap-3'}` — keep each utility a complete literal. A continuous value goes through a CSS variable: `style:--w={width}` with `class='w-(--w)'`.",
          line: i + 1,
          match: fragment
        });
      }
    });
    return dedupeByLine(findings);
  }
};

/** Subpath segments that are internal to an `@urbicon-ui` package — never a public export. */
const INTERNAL_SUBPATH_SEGMENTS = new Set([
  'primitives',
  'components',
  'lib',
  'dist',
  'src',
  'icons'
]);

/**
 * A deep import into an `@urbicon-ui` package: either a concrete component/module
 * file (`…/Button.svelte`, `…/foo.js`) or a path through an internal directory
 * (`primitives/`, `components/`, …). The documented public subpaths — `./date`,
 * `./style/*.css`, `./i18n/en` — are flat, extensionless-or-CSS, and stay allowed.
 *
 * One shape has to be excused: a **flat** `name.svelte` subpath. Svelte 5's
 * runes convention names a reactive module `url.svelte.ts`, whose export map
 * entry is therefore `./url.svelte` — `@urbicon-ui/sveltekit-utils/url.svelte`
 * is a declared public export, not a reach into anything. Flagging it made the
 * docs app fail its own linter on two correct imports. A component file is
 * still caught, because reaching one takes a directory
 * (`…/primitives/Button/Button.svelte`) and a nested path is deep regardless
 * of its extension.
 */
function isDeepInternalSubpath(subpath: string): boolean {
  const nested = subpath.includes('/');
  if (nested && /\.svelte(\.[jt]s)?$|\.[jt]s$/.test(subpath)) return true;
  if (!nested && /\.[jt]s$/.test(subpath)) return true;
  return subpath.split('/').some((seg) => INTERNAL_SUBPATH_SEGMENTS.has(seg));
}

const deepInternalImport: Rule = {
  id: 'deep-internal-import',
  scope: 'modules',
  severity: 'error',
  description: 'Deep/internal import into an `@urbicon-ui` package instead of its public root.',
  check(lines) {
    // The module specifier of any import / export-from / @import / dynamic import.
    const re = /['"](@urbicon-ui\/[a-z-]+)\/([^'"]+)['"]/g;
    const findings: Finding[] = [];
    lines.forEach((line, i) => {
      for (const m of line.matchAll(re)) {
        const pkg = m[1] ?? '';
        const subpath = m[2] ?? '';
        if (!isDeepInternalSubpath(subpath)) continue;
        findings.push({
          ruleId: this.id,
          severity: this.severity,
          kind: 'deterministic',
          message: `Deep import \`${pkg}/${subpath}\` reaches into ${pkg}'s internals — they can move between releases.`,
          fix: `Import from the package root: \`import { … } from '${pkg}'\`.`,
          line: i + 1,
          match: `${pkg}/${subpath}`
        });
      }
    });
    return dedupeByLine(findings);
  }
};

const hardcodedMotion: Rule = {
  id: 'hardcoded-motion',
  scope: 'code',
  severity: 'error',
  description:
    'Hardcoded transition duration or `cubic-bezier()` easing instead of a motion token.',
  check(lines) {
    // `duration-[250ms]` / `duration-[.2s]` — but not `duration-[var(--blocks-duration-fast)]`.
    const duration = /\bduration-\[\d*\.?\d+m?s\]/g;
    // `ease-[cubic-bezier(…)]` — but not `ease-[var(--blocks-ease-smooth)]` or named `ease-out`.
    const easing = /\bease-\[cubic-bezier\([^\]]*\)\]/g;
    const findings: Finding[] = [];
    lines.forEach((line, i) => {
      for (const m of line.matchAll(duration)) {
        findings.push({
          ruleId: this.id,
          severity: this.severity,
          kind: 'deterministic',
          message: `Hardcoded transition duration \`${m[0]}\` bypasses the motion scale (no global speed / reduced-motion control).`,
          fix: 'Use a duration token: `duration-[var(--blocks-duration-fast)]` / `-normal` / `-slow`.',
          line: i + 1,
          match: m[0]
        });
      }
      for (const m of line.matchAll(easing)) {
        findings.push({
          ruleId: this.id,
          severity: this.severity,
          kind: 'deterministic',
          message: `Hardcoded \`cubic-bezier()\` easing \`${m[0]}\` bypasses the motion system's easing tokens.`,
          fix: 'Use an easing token: `ease-[var(--blocks-ease-smooth)]` / `-snappy` / `-gentle`, or a named Tailwind ease (`ease-out`).',
          line: i + 1,
          match: m[0]
        });
      }
    });
    return dedupeByLine(findings);
  }
};

/**
 * Token hallucination: a colour utility whose core *looks* like an Urbicon UI
 * semantic token (right namespace / intent prefix) but is not in the validated
 * whitelist. Narrow by construction — only fires on our own namespaces, so it
 * never flags `bg-transparent`, `bg-cover`, or arbitrary `bg-[#fff]`.
 *
 * **`error`, not `warning`, since 2026-07-31.** A hallucinated token is a dead
 * reference, not a matter of taste: in Tailwind 4 a utility in a theme-driven
 * namespace emits no CSS at all when its variable does not exist, so the element
 * renders with no colour whatsoever.
 *
 * The old severity let exactly that pass a gate that blocks on errors. Measured,
 * not hypothetical: a recorded baseline run first used raw Tailwind colours;
 * when the linter rejected those, the fix round replaced them with token-*shaped*
 * names that do not exist (`bg-surface-raised`, `text-text-muted`,
 * `text-text-inverse`, `bg-surface-inverse-hover`). The `raw-tailwind-color`
 * errors disappeared, fifteen hallucination warnings appeared, and the result
 * scored **correctness 25 with zero errors** while rendering completely
 * unstyled — and looking system-conformant in review.
 *
 * The axis assignment already said as much: this rule lowers *correctness*, not
 * craft. Severity and axis simply disagreed. They agree now.
 *
 * This is a gate-breaking change for a consumer whose generated markup contains
 * an invented token — which is the point, and the finding names the real token
 * to use.
 *
 * **Gate-breaking again since 2026-08-18** for `on-*` roots (`text-on-surface`,
 * `bg-on-primary`): Material-style ink classes that name no token here and so
 * render nothing. Previously skipped as an unknown root; a project's own `on-*`
 * token goes through the manifest's Token Overrides.
 */
const tokenHallucination: Rule = {
  id: 'token-hallucination',
  scope: 'code',
  severity: 'error',
  description:
    'Colour utility referencing a non-existent semantic token (e.g. `bg-status-danger`).',
  check(lines, _raw, ctx) {
    // The effective whitelist for this run: per-call project tokens merged in by
    // lintDesign, or the built-in set when the rule is invoked standalone.
    const validCores = ctx?.validTokenCores ?? VALID_TOKEN_CORES;
    const prefixAlt = COLOR_PREFIXES.join('|');
    // capture: prefix, then the core up to a class boundary / opacity / end. A core cut
    // short by an interpolation (`bg-surface-{level}`) is no name to judge.
    const re = new RegExp(
      `${START}(${prefixAlt})-([a-z](?:[a-z0-9-]*[a-z0-9])?)(?:\\/\\d{1,3})?(?![\\w-])`,
      'g'
    );
    const findings: Finding[] = [];

    lines.forEach((line, i) => {
      for (const m of line.matchAll(re)) {
        const core = m[2] ?? '';
        if (ctx?.localClasses.includes(`${m[1]}-${core}`)) continue;
        if (!looksSemantic(core)) {
          // Not in our vocabulary — but a bare core one edit from an intent is almost
          // certainly a misspelling (`bg-primay` → `bg-primary`), where the namespace
          // heuristic alone would let it pass silently. Arbitrary cores (`bg-cover`,
          // `bg-brand`) are far from every intent and stay unflagged.
          const intended = suggestIntentTypo(core);
          if (intended) {
            findings.push({
              ruleId: this.id,
              severity: this.severity,
              kind: 'deterministic',
              message: `\`${m[1]}-${core}\` looks like a typo of \`${m[1]}-${intended}\`.`,
              fix: `Did you mean \`${m[1]}-${intended}\`? Valid intents: ${INTENT_NAMES.join(', ')}.`,
              line: i + 1,
              match: m[0]
            });
          }
          continue;
        }
        if (validCores.has(core)) continue;

        findings.push({
          ruleId: this.id,
          severity: this.severity,
          kind: 'deterministic',
          message: `\`${m[1]}-${core}\` is not a real token — likely hallucinated.`,
          fix: suggestForBadCore(core, m[1], validCores),
          line: i + 1,
          match: m[0] // full token incl. any `/NN` opacity suffix
        });
      }
    });
    return dedupeByLine(findings);
  }
};

/** Does this utility core sit in one of our semantic namespaces / intent families? */
function looksSemantic(core: string): boolean {
  // Font-size cores (`text-sm`, `text-2xl`) share the `text-` namespace but are not colour tokens.
  if (/^text-(?:xs|sm|base|lg|\d?xl)$/.test(core)) return false;
  if (isForeignVocab(core)) return true; // shadcn/ui vocabulary — always foreign
  if (SEMANTIC_NAMESPACES.some((ns) => core.startsWith(ns))) return true;
  if (core.startsWith('status-')) return true; // owned-looking, never valid → flag
  // Material-style ink roots (`on-surface`, `on-primary`, …): never a Tailwind
  // utility, and exactly one namespace step from the real ink family — the valid
  // cores are `text-on-*`, so the *class* is `text-text-on-*`. Written plainly as
  // `text-on-surface`, the class parses to core `on-surface`, which used to fall
  // through every branch here: an eval run shipped `text-on-surface-muted`
  // nineteen times, rendering no colour, behind a green gate. Project-own `on-*`
  // tokens stay expressible via the manifest's Token Overrides (extraTokens).
  if (core.startsWith('on-')) return true;
  // intent-with-suffix: `primary-muted`, `success-foo` (bare `primary` is valid and caught by the whitelist)
  for (const intent of INTENT_PREFIXES) {
    if (core.startsWith(`${intent}-`)) return true;
  }
  if (core.endsWith('-fg')) return true; // `-foreground` is already covered by isForeignVocab above
  return false;
}

function suggestForBadCore(core: string, prefix = 'text', validCores = VALID_TOKEN_CORES): string {
  // `on-*` is the Material ink idiom; ours is the `text-on-*` family, written
  // with the namespace doubled (class `text-text-on-surface`). Name the exact
  // token when one exists — but only for ink prefixes: `bg-on-primary` wants a
  // fill, and recommending an ink class for a background repeats the category
  // error the finding is correcting.
  if (core.startsWith('on-')) {
    const inkPrefix = prefix === 'text' || prefix === 'placeholder' || prefix === 'caret';
    if (!inkPrefix) {
      return `\`${prefix}-${core}\` mixes an ink idiom into a fill utility. Fills take an intent (\`bg-primary\`, \`bg-success\`) or a surface (\`bg-surface-*\`); the ink that sits on a fill is \`text-text-on-fill\`.`;
    }
    if (validCores.has(`text-${core}`)) {
      return `The token is \`text-${core}\` — as a class that is \`text-text-${core}\` (the \`text-\` namespace repeats).`;
    }
    return 'No bare `on-*` utility resolves to a token. The ink family is `text-text-on-fill` (any solid intent), `text-text-on-surface`, or `text-text-primary`/`-secondary`; a project-own `on-*` token is declared under `## Token Overrides` in design.manifest.md.';
  }
  // The `-foreground` family is the most common shadcn pattern — give the precise replacement first.
  if (
    core === 'foreground' ||
    core.endsWith('-foreground') ||
    core === 'fg' ||
    core.endsWith('-fg')
  ) {
    return 'Use `text-text-on-fill` / `text-text-on-surface` for foreground-on-intent text, or `text-text-primary`/`-secondary` for general text.';
  }
  if (isForeignVocab(core)) return SHADCN_FIX;
  for (const [bad, hint] of Object.entries(KNOWN_BAD_NAMESPACES)) {
    if (bad.endsWith('-') ? core.startsWith(bad) : core.endsWith(bad)) return hint;
  }
  if (core.startsWith('surface-'))
    return 'Valid surfaces: surface-base/quiet/subtle/elevated/overlay/hover/active/selected/inverted.';
  if (core.startsWith('feedback-'))
    return 'Valid feedback tokens: feedback-{info,success,warning,error}[-subtle].';
  const intent = INTENT_NAMES.find((n) => core.startsWith(`${n}-`));
  if (intent)
    return `Valid \`${intent}\` variants: ${intent}, ${intent}-hover, ${intent}-active, ${intent}-subtle, ${intent}-emphasis, or a scale step ${intent}-50…${intent}-950.`;
  return 'Check `urbicon css-reference` for the exact token name.';
}

/** All deterministic rules, in report order. The line-based regex rules first, then
 * the markup rules (which read whole elements, not single lines). */
export const RULES: Rule[] = [
  rawTailwindColor,
  darkModeOverride,
  focusNotVisible,
  hardcodedZIndex,
  hardcodedMotion,
  deepInternalImport,
  dynamicClassInterpolation,
  tokenHallucination,
  ...MARKUP_RULES
];
