/**
 * The design linter engine: masks comments, runs the deterministic rules and the
 * distribution heuristics, and reduces the findings to a 0–100 score. Pure and
 * dependency-free so it is trivially unit-testable (one of the explicit wins of
 * a linter over prose guidance).
 */

import { runHeuristics } from './heuristics.js';
import { maskBlockComments, maskHtmlComments } from './mask.js';
import { RULES } from './rules.js';
import { buildCodeViews, declaredInStyles } from './scope.js';
import { applySuppressions, collectSuppressions } from './suppress.js';
import { resolveValidTokenCores } from './tokens.js';
import type {
  Finding,
  LintContext,
  LintMode,
  LintOptions,
  LintReport,
  LintScores,
  Rule,
  Severity
} from './types.js';

/**
 * Per-severity deduction on the **correctness** axis. Errors dominate (real
 * defects), warnings are softer (likely-but-not-certain). Centralised for tuning.
 */
export const SCORE_WEIGHTS: Record<Severity, number> = {
  error: 10,
  warning: 5,
  info: 2
};

/**
 * Flat deduction per craft heuristic on the **craft** axis. Unlike correctness
 * defects (counted per occurrence — every raw colour is its own bug), each craft
 * heuristic fires at most once and is one holistic judgement about the page, so
 * one flat penalty regardless of repetition. Tuned so a page tripping ~5 distinct
 * craft notes lands mid-scale (≈50). Kept separate from SCORE_WEIGHTS so the two
 * axes can be tuned independently. A deduction, not a virtue — the name says which
 * direction it moves the score.
 */
export const CRAFT_PENALTY = 10;

/**
 * Blank out comment bodies while preserving newlines (so line numbers stay
 * correct) — keeps the rules from firing on `focus:` in a `<!-- … -->` note or a
 * `/* … *\/` block. Line comments are intentionally left alone: masking `//`
 * safely (without eating `https://`) is not worth the complexity for v1.
 */
export function maskComments(code: string): string {
  return maskBlockComments(maskHtmlComments(code));
}

const SEVERITY_ORDER: Record<Severity, number> = { error: 0, warning: 1, info: 2 };

const MODE_BY_EXTENSION: readonly (readonly [RegExp, LintMode])[] = [
  [/\.(?:svelte|svx|md|html?)$/i, 'markup'],
  [/\.(?:[mc]?[jt]s|[jt]sx)$/i, 'code'],
  [/\.(?:css|pcss|postcss)$/i, 'css']
];

/** How a file of this name is read, or `null` for one the linter has no reading of. */
export function modeOfFile(filename: string): LintMode | null {
  return MODE_BY_EXTENSION.find(([extension]) => extension.test(filename))?.[1] ?? null;
}

const UNCERTAIN_NOTE =
  ' The linter cannot see whether this string becomes a class; if it does not, leave it.';

/** Lint one code unit. Returns findings, a score, and severity counts. */
export function lintDesign(code: string, opts: LintOptions = {}): LintReport {
  const { filename } = opts;
  const mode = opts.mode ?? (filename === undefined ? null : modeOfFile(filename)) ?? 'markup';
  const views = buildCodeViews(code, mode);
  const declared = declaredInStyles(code, mode);

  // The effective whitelist: built-in cores, opts.extraTokens and what the file declares itself.
  const ctx: LintContext = {
    validTokenCores: resolveValidTokenCores([...(opts.extraTokens ?? []), ...declared.tokens]),
    localClasses: declared.classes,
    uncertain: false,
    seededRamps: opts.seededRamps ?? [],
    plainHtml: /\.html?$/i.test(filename ?? '')
  };

  // Exemptions: in-file `urbicon-ignore` pragmas (parsed from the raw source —
  // they live in comments) merged with caller-supplied suppressRules (the
  // manifest `## Exempt` channel). Misuse becomes a loud warning finding.
  const suppression = collectSuppressions(code, opts.suppressRules);

  const findings: Finding[] = [];
  const run = (rule: Rule, view: string, context = ctx): Finding[] =>
    rule.check(view.split('\n'), view, context);
  for (const rule of RULES) {
    if (rule.scope === 'modules') findings.push(...run(rule, views.modules));
    if (rule.scope === 'markup' && mode === 'markup') findings.push(...run(rule, code));
    if (rule.scope === 'styles' && mode === 'css') findings.push(...run(rule, code));
    if (rule.scope !== 'code') continue;
    findings.push(...run(rule, views.classes));
    for (const f of run(rule, views.candidates, { ...ctx, uncertain: true })) {
      findings.push({
        ...f,
        severity: f.severity === 'error' ? 'warning' : f.severity,
        message: f.message + UNCERTAIN_NOTE
      });
    }
  }
  if (!opts.skipHeuristics) {
    findings.push(...runHeuristics(maskComments(code), opts.shapeDecided ?? false));
  }
  findings.push(...suppression.findings);

  const { kept, suppressed } = applySuppressions(findings, suppression);

  kept.sort((a, b) => {
    const lineDiff = (a.line ?? Infinity) - (b.line ?? Infinity);
    if (lineDiff !== 0) return lineDiff;
    return SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
  });

  // Two axes, never mixed: deterministic findings deduct from correctness
  // (per occurrence, weighted by severity), heuristic findings from craft (flat per
  // finding). `kind`, not `severity`, decides the axis — so a future deterministic
  // `info` would still score against correctness, where it belongs. Suppressed
  // findings are already partitioned out: they neither count nor score, but stay
  // visible in `report.suppressed`.
  const counts = { error: 0, warning: 0, info: 0 };
  let correctnessDeduction = 0;
  let craftDeduction = 0;
  for (const f of kept) {
    counts[f.severity]++;
    if (f.kind === 'heuristic') craftDeduction += CRAFT_PENALTY;
    else correctnessDeduction += SCORE_WEIGHTS[f.severity];
  }
  const scores: LintScores = {
    correctness: Math.max(0, 100 - correctnessDeduction),
    craft: Math.max(0, 100 - craftDeduction)
  };

  const report: LintReport = { findings: kept, scores, counts, filename: opts.filename };
  if (suppressed.length > 0) report.suppressed = suppressed;
  return report;
}
