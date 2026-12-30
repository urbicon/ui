/**
 * Types for the Urbicon UI design linter.
 *
 * The linter turns the prose Anti-Patterns and Design-Quality guidance (served
 * by `urbicon principles`) into executable checks. Deterministic rules
 * produce `error`/`warning` findings; distribution heuristics produce `info`
 * findings. The loop they serve: `docs/AI-NATIVE-DX.md` § The design loop.
 */

/** How serious a finding is. Drives the score deduction and the report grouping. */
export type Severity = 'error' | 'warning' | 'info';

/**
 * Whether a finding comes from a deterministic rule (regex/string match — a fact
 * about the code) or a statistical heuristic (a distribution judgement that can
 * have false positives). Surfaced in the report so consumers can weight them.
 */
export type FindingKind = 'deterministic' | 'heuristic';

/** A single linter finding, anchored to a location when one exists. */
export interface Finding {
  /** Stable rule identifier, e.g. `raw-tailwind-color`. Used for tests and suppression. */
  ruleId: string;
  severity: Severity;
  kind: FindingKind;
  /** Human-readable description of what is wrong. */
  message: string;
  /** Concrete fix hint — what to do instead. */
  fix: string;
  /** 1-based line number, when the finding is anchored to one. */
  line?: number;
  /** The offending snippet (e.g. the class token), when applicable. */
  match?: string;
}

/**
 * Context threaded into every {@link Rule.check}: values a rule cannot read from the
 * lines it is given, so it never reaches for module-global state a caller cannot
 * influence.
 */
export interface LintContext {
  /**
   * The valid semantic token cores for this run: the built-in whitelist plus any
   * project-specific cores supplied via {@link LintOptions.extraTokens}.
   */
  validTokenCores: ReadonlySet<string>;
  /** Class names the linted file's own `<style>` declares: `.size-lg` makes `size-{size}` whole. */
  localClasses: readonly string[];
  /**
   * The lines are strings that may not be classes at all (the `candidates` view of
   * scope.ts). {@link lintDesign} caps what a rule reports there at a warning; a rule
   * reads it only to skip a spelling that means nothing outside a class.
   */
  uncertain: boolean;
  /** The colour ramps whose 500 stop the project sets in any stylesheet ({@link LintOptions.seededRamps}). */
  seededRamps: readonly string[];
  /** The document is plain HTML, where `<slot>` is the platform's element and no legacy syntax. */
  plainHtml: boolean;
}

/**
 * Which slice of the source a deterministic rule scans. See `scope.ts` for how the
 * first two are cut.
 *
 * - `'code'` — the strings that are or may be class lists: class attributes, `tv()`,
 *   literals in script blocks and `{…}` expressions, `@apply`. Prose, comments and
 *   every string that cannot be a class are blanked, so a page *quoting* an
 *   anti-pattern (linter docs, before/after migration guides) is not flagged as
 *   violating it. The rule runs once over the certain strings and once over the
 *   uncertain ones, where its findings are capped at `warning`.
 * - `'modules'` — the module specifiers of static and dynamic imports.
 * - `'markup'` — the raw source of a Svelte/HTML document, for rules that read whole
 *   elements. Skipped for a script or a stylesheet, which has none.
 * - `'styles'` — the source of a stylesheet, for rules that read its declarations.
 */
export type RuleScope = 'code' | 'modules' | 'markup' | 'styles';

/** A deterministic rule: scans the source and emits findings. */
export interface Rule {
  id: string;
  /** The severity of a finding, unless the finding says otherwise (see {@link LintContext.uncertain}). */
  severity: Severity;
  /** One-line description of what the rule enforces, shown in rule listings. */
  description: string;
  /** Which view of the source this rule scans. See {@link RuleScope}. */
  scope: RuleScope;
  /**
   * Run the rule over the already-prepared source lines.
   * @param lines the view the rule's {@link RuleScope} names, split by `\n`
   * @param raw the same view unsplit (for rules that need cross-line context)
   * @param ctx per-run context (e.g. the effective token whitelist). Always supplied
   *   by {@link lintDesign}; optional so a rule stays callable standalone, in which
   *   case it falls back to its own built-in defaults.
   */
  check(lines: string[], raw: string, ctx?: LintContext): Finding[];
}

/**
 * Two-axis design score ("two tracks, never mixed"). Each axis
 * is an independent 0–100 so a correctness defect never hides behind a clean craft
 * axis, and a generic-looking page never passes just because its tokens are valid.
 */
export interface LintScores {
  /**
   * Stage 1 — "is it correct Urbicon?". Deducts the deterministic-rule findings
   * (the `error`/`warning` defects: raw colours, `dark:`/`focus:`, hardcoded
   * z-index, broken dynamic classes, hallucinated tokens). Counted per occurrence —
   * every defect is its own fix.
   */
  correctness: number;
  /**
   * Stage 2 — "does it look considered?". Deducts the system-agnostic craft
   * heuristics (the `heuristic`-kind findings). Each heuristic is one holistic
   * judgement about the page, so it costs a flat penalty once, regardless of how
   * many times the pattern repeats.
   */
  craft: number;
}

/**
 * One rule whose findings were suppressed for this unit — via an in-file
 * `urbicon-ignore` pragma or a caller-supplied list ({@link LintOptions.suppressRules},
 * e.g. the manifest's `## Exempt` section resolved by the CLI). Always surfaced in
 * the report (never silently swallowed): a suppression is a visible, deliberate
 * decision, and a `count` of 0 marks a declared suppression that matched nothing
 * (a candidate for removal).
 */
export interface SuppressedRule {
  ruleId: string;
  /** How many findings of this rule were suppressed in this unit (0 = declared but unused). */
  count: number;
  /** Where the suppression was declared: an in-file pragma or the caller's option. */
  source: 'pragma' | 'option';
}

/** Aggregate result of linting one code unit. */
export interface LintReport {
  findings: Finding[];
  /** Two-axis 0–100 score; 100/100 = no findings on that axis. See {@link LintScores}. */
  scores: LintScores;
  counts: { error: number; warning: number; info: number };
  /**
   * Rules suppressed for this unit (pragma / caller option), with per-rule counts.
   * Suppressed findings are excluded from {@link findings}, {@link counts} and
   * {@link scores} but stay visible here. Absent when nothing was declared.
   */
  suppressed?: SuppressedRule[];
  /** Optional label (e.g. filename) echoed back in the report. */
  filename?: string;
}

/** One file of a project, as `lintProject` reads it. */
export interface ProjectUnit {
  filename: string;
  code: string;
  /** As {@link LintOptions.suppressRules}: the file's entries in the manifest's `## Exempt`. */
  suppressRules?: readonly string[];
}

/** One place a {@link ProjectNote} was counted at. */
export interface ProjectSite {
  filename: string;
  /** 1-based line number. */
  line: number;
  match: string;
}

/** A craft note about all files together. Advisory: it touches no file's score. */
export interface ProjectNote {
  ruleId: string;
  message: string;
  fix: string;
  sites: ProjectSite[];
}

export interface ProjectReport {
  notes: ProjectNote[];
  /** Exempted places per rule, as in {@link LintReport.suppressed}. Absent when nothing was declared. */
  suppressed?: SuppressedRule[];
}

/**
 * How the source should be read when building the code views for the
 * class-scoped rules (see {@link RuleScope}).
 *
 * - `'markup'` — a Svelte/HTML document: class values live in attributes,
 *   `{…}` expressions, `<script>` literals and `@apply`; element text content is
 *   prose and never scanned. The default.
 * - `'code'` — a plain TS/JS module (e.g. a `tv()` config file): its string/
 *   template literals are candidates; there is no markup structure and no prose.
 * - `'css'` — a stylesheet, read like the `<style>` block of a component: `@apply`
 *   is the only place a class can stand.
 *
 * When omitted, the mode follows the {@link LintOptions.filename} extension (see
 * {@link modeOfFile}), else it is `'markup'`. Pass it explicitly for
 * extension-less input (stdin) that is not Svelte markup.
 */
export type LintMode = 'markup' | 'code' | 'css';

/** Options for a lint run. */
export interface LintOptions {
  filename?: string;
  /** Skip the distribution heuristics (the `info`-level checks). Default: false. */
  skipHeuristics?: boolean;
  /** Input kind for the code view. Default: inferred from `filename`, else `'markup'`. See {@link LintMode}. */
  mode?: LintMode;
  /**
   * Rule ids to suppress for this unit, merged with any in-file `urbicon-ignore`
   * pragmas — the caller-side channel for the manifest's `## Exempt` section
   * (resolved per file by the `urbicon` CLI). Suppressed findings are excluded
   * from findings/counts/scores but reported in {@link LintReport.suppressed};
   * unknown rule ids produce a loud `invalid-suppression` warning instead of
   * silently suppressing nothing.
   */
  suppressRules?: readonly string[];
  /**
   * Project-specific semantic token cores to treat as valid for this run, merged
   * into the built-in whitelist so the `token-hallucination` rule does not flag
   * them (the "context as parameter" trick — lets a consumer on a customised or
   * newer token set avoid false positives without the engine reading their CSS).
   *
   * A "core" is the part after the utility prefix, matching {@link VALID_TOKEN_CORES}:
   * pass `surface-brand` (for `bg-surface-brand`), not `bg-surface-brand` and not the
   * `--color-surface-brand` CSS variable. Only affects cores that already look
   * semantic; raw-palette and `dark:`/`focus:` gates are unaffected.
   */
  extraTokens?: readonly string[];
  /**
   * The project has already decided shape at the tier level (`--radius-commit` /
   * `-modify` / `-contain` / `-bridge` declared in a theme or app stylesheet) —
   * the same "context as parameter" channel as {@link extraTokens}, resolved by
   * the caller because a single linted unit cannot see the project's CSS.
   *
   * Suppresses `no-radius-strategy` only. Without it, the note fires against
   * exactly the projects that took the mechanism the design system sanctions
   * (`principles.md`, "Semantic Radius Tiers") — a false positive that pushes
   * them toward the per-element override the anti-pattern forbids. A unit that
   * declares the tokens itself is recognised without this flag.
   */
  shapeDecided?: boolean;
  /**
   * The colour ramps whose 500 stop some stylesheet of the project sets, from
   * `seededRamps` over each of them: a theme may keep the 500 in one file and
   * further stops in another. Silences `ramp-without-seed` for those ramps.
   */
  seededRamps?: readonly string[];
}
