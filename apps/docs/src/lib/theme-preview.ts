/**
 * The preview scope of the two theme-simulating pages, /customization/themes and
 * /customization/theme-builder.
 *
 * ── Why a preview scope needs re-declarations at all ────────────────────────
 * A custom property substitutes its `var()` references where it is DECLARED.
 * The library declares its roles in one `@theme` block, which Tailwind emits at
 * `:root`, so `--color-primary` is resolved against the DEFAULT ramp up there
 * and inherits downward already-resolved. Re-tinting `--color-primary-*` on a
 * preview container therefore changes nothing until every token that reads the
 * ramp is re-declared, verbatim, in the same scope.
 *
 * ── Why this is derived and not a list ──────────────────────────────────────
 * Which tokens those are used to be four hand-written tables in this file,
 * guarded by a 150-line test that diffed them against semantic.css. The tables
 * still missed `--color-text-on-primary`, `--color-chart-4`, the shadow chain
 * and the whole neutral-intent chrome — a mirror is only ever as complete as
 * its last edit, and the gate was paying rent on the duplication rather than
 * removing it. So the set is now COMPUTED: seed it with what the preview
 * overrides, then take the transitive closure over the shipped stylesheets —
 * every declaration whose value reads a seeded name joins the set, and its own
 * name seeds the next round. That reaches `--blocks-shadow-tint → --blocks-shadow-scale-*
 * → --blocks-shadow-*` and `--neutral-chrome-hue → --color-neutral*` without
 * anyone naming a link, and a role the library adds tomorrow arrives on its own.
 *
 * `apps/docs/scripts/gen-livery-shim.ts` solves the same substitution problem
 * for the landing-page liveries, generatively and for the same stated reason.
 * The two extractors are deliberately not shared yet — that is a follow-up.
 *
 * ── One thing the scope does NOT keep ───────────────────────────────────────
 * An inline declaration on the container beats every `:root` declaration,
 * including those inside `@media print` / `prefers-contrast: more`. Inside a
 * preview, the accessibility overrides for the re-declared roles therefore do
 * not apply. That is acceptable here — the exhibit's job is to show the theme
 * — but it is not the "they keep applying as everywhere else" this file used
 * to claim.
 */

import {
  baseDeclarations,
  derivedDeclarations,
  type TokenGraph
} from '@urbicon-ui/design-engine/theme';
import { LIBRARY_TOKENS } from './library-tokens';

/**
 * Everything a shipped theme file (imported `?raw`) declares, for a preview scope.
 *
 * Deliberately unfiltered. A theme is not only its accent ramps: forest.css moves
 * success and warning, precisely because its green primary would otherwise be
 * indistinguishable from a success state — and a preview that dropped those would
 * exhibit the collision the file exists to avoid, right beside the prose telling
 * the reader to fix it.
 */
export function parseTheme(css: string): [name: string, value: string][] {
  return baseDeclarations([css]).map(({ name, value }) => [name, value]);
}

/**
 * The library's base radius scale, read out of the shipped stylesheets: every
 * `--radius-<step>` whose value is a plain rem length, in file order.
 *
 * Derived rather than copied because the builder's whole job is to hand a
 * consumer a correct override block: a hand-kept `{ xs: 0.125, … }` that
 * disagrees with foundation.css emits a scale that is no longer the multiple of
 * the library's it claims to be, silently. The tier tokens are excluded by the
 * same test that excludes them from a preview scope — `--radius-commit` and
 * `--radius-control` are `9999px` literals, `--radius-modify` & co. read the
 * scale — so no tier name is hardcoded here either.
 */
export function baseRadiusScale(graph: TokenGraph = LIBRARY_TOKENS): Record<string, number> {
  const scale: Record<string, number> = {};
  for (const { name, value } of graph.declarations) {
    const step = /^--radius-([a-z0-9]+)$/.exec(name);
    const rem = step && /^([\d.]+)rem$/.exec(value);
    if (step && rem) scale[step[1]] = Number(rem[1]);
  }
  return scale;
}

/**
 * The inline-style override set for a preview scope: what the caller declares,
 * followed by every library declaration that reads it (see the module header).
 *
 * `overrides` is the scope's own declarations, in the order they should appear.
 * A duplicate name keeps its FIRST value — the caller's list is the authority
 * on what the scope sets, and letting a later repeat win would silently undo it.
 *
 * `graph` defaults to the shipped stylesheets and is passed explicitly only by
 * the tests, which read `packages/blocks/src/lib/style/*` off disk — Vite
 * serves `.css` imports as empty modules outside a browser build, so the
 * default is empty under Vitest. An empty graph would emit a ramps-only scope,
 * i.e. exactly the half-broken preview this module exists to prevent, so it is
 * a hard error rather than a fallback.
 */
export function previewVars(
  overrides: Iterable<readonly [name: string, value: string]>,
  graph: TokenGraph = LIBRARY_TOKENS
): string {
  if (graph.declarations.length === 0) {
    throw new Error(
      'previewVars: empty token graph — the library stylesheets did not load, ' +
        'so no derived role would be re-declared and the preview would render ' +
        'the surrounding page’s theme.'
    );
  }

  const scope = new Map<string, string>();
  for (const [name, value] of overrides) if (!scope.has(name)) scope.set(name, value);

  const derived = derivedDeclarations(graph, scope.keys());
  return [...scope, ...derived.map((d): [string, string] => [d.name, d.value])]
    .map(([name, value]) => `${name}: ${value}`)
    .join('; ');
}
