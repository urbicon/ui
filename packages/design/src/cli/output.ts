/** Shared terminal rendering + exit codes for the urbicon CLI. */

import type {
  Finding,
  LintReport,
  ProjectNote,
  ProjectReport,
  Severity,
  SuppressedRule
} from '@urbicon-ui/design-engine/linter';

/**
 * CLI exit codes. `FAIL` is the design gate (errors, or warnings under
 * `--strict`); `USAGE` is a caller mistake (bad flags, unreadable input). Kept
 * distinct so a hook/CI can tell "your markup is wrong" (1) from "you called me
 * wrong" (2).
 */
export const EXIT = { OK: 0, FAIL: 1, USAGE: 2 } as const;

const SEVERITY_ICON: Record<Severity, string> = { error: '✗', warning: '!', info: '·' };

function formatFinding(f: Finding): string {
  const loc = f.line ? `:${f.line}` : '';
  const match = f.match ? ` \`${f.match}\`` : '';
  return `  ${SEVERITY_ICON[f.severity]} [${f.ruleId}]${loc}${match} — ${f.message}\n    ↳ ${f.fix}`;
}

/** One suppressed-rule line: the exemption stays visible in every report. */
function formatSuppressed(s: SuppressedRule): string {
  const via = s.source === 'pragma' ? 'urbicon-ignore pragma' : 'manifest Exempt';
  const unused = s.count === 0 ? ' — matched nothing (stale?)' : '';
  return `  ≋ [${s.ruleId}] ×${s.count} suppressed via ${via}${unused}`;
}

/** Human-readable report for a single linted unit. */
export function formatReport(report: LintReport): string {
  const { scores, counts, findings, filename, suppressed } = report;
  const suppressedTotal = (suppressed ?? []).reduce((a, s) => a + s.count, 0);
  const head =
    `${filename ?? '<stdin>'} — correctness ${scores.correctness}/100 · craft ${scores.craft}/100 · ` +
    `${counts.error} error(s), ${counts.warning} warning(s), ${counts.info} craft note(s)` +
    (suppressed ? `, ${suppressedTotal} suppressed` : '');
  const suppressedLines = (suppressed ?? []).map(formatSuppressed);
  const body = [...findings.map(formatFinding), ...suppressedLines];
  if (body.length === 0) return `${head}\n  ✓ no issues`;
  if (findings.length === 0) return `${head}\n  ✓ no issues\n${suppressedLines.join('\n')}`;
  return `${head}\n${body.join('\n')}`;
}

/** Enough places to look at; `--json` carries all of them. */
const SITES_SHOWN = 5;

function formatNote(note: ProjectNote): string {
  const shown = note.sites.slice(0, SITES_SHOWN).map((s) => `${s.filename}:${s.line}`);
  const rest = note.sites.length - shown.length;
  return [
    `  · [${note.ruleId}] — ${note.message}`,
    `    ↳ ${note.fix}`,
    ...shown.map((place) => `      ${place}`),
    ...(rest > 0 ? [`      … and ${rest} more (--json lists them all)`] : [])
  ].join('\n');
}

/** What only shows across all files, or `null` when there is nothing to say. */
export function formatProject({ notes, suppressed = [] }: ProjectReport): string | null {
  if (notes.length === 0 && suppressed.length === 0) return null;
  return [
    'Across the project (advisory, no file loses points for it):',
    ...notes.map(formatNote),
    ...suppressed.map(formatSuppressed)
  ].join('\n');
}

/** Write a CLI error to stderr, prefixed so it is unambiguous in a hook log. */
export function printError(message: string): void {
  console.error(`urbicon: ${message}`);
}
