/**
 * Public API of the Urbicon UI design linter.
 *
 * The linter is the deterministic half of the "generate → validate → fix" loop.
 * It is consumed by `urbicon validate` (CLI, editor hook, CI).
 */

export { HEURISTIC_RULE_IDS, HEURISTIC_THRESHOLDS } from './heuristics.js';
export { CRAFT_PENALTY, lintDesign, maskComments, modeOfFile, SCORE_WEIGHTS } from './linter.js';
export { RULES } from './rules.js';
export { buildCodeViews, type CodeViews } from './scope.js';
export { INVALID_SUPPRESSION_ID, knownRuleIds } from './suppress.js';
export { seededRamps } from './theme-rules.js';
export { VALID_TOKEN_CORES } from './tokens.js';
export type {
  Finding,
  FindingKind,
  LintContext,
  LintMode,
  LintOptions,
  LintReport,
  LintScores,
  Rule,
  RuleScope,
  Severity,
  SuppressedRule
} from './types.js';
