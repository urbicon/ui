/**
 * "Has this project decided its shape language?" — resolved project-side and handed
 * to the linter, the same "context as parameter" channel the manifest's token
 * overrides use.
 *
 * Why it cannot live in the engine: the library decides radius by component family
 * (`--radius-commit` / `-modify` / `-contain` / `-bridge`, see `principles.md`,
 * "Semantic Radius Tiers"), so a project that retunes a tier makes ONE declaration
 * in a stylesheet and every container follows. The linter, however, sees one
 * `.svelte` unit at a time and never the CSS — so `no-radius-strategy` fired at
 * exactly the projects that used the sanctioned mechanism, telling them to add the
 * per-element `rounded-*` overrides the anti-pattern forbids. Measured twice: eval
 * run B9b (which recorded the contradiction in its own manifest) and the
 * conformance reference fixture.
 *
 * Deliberately a *declaration* check, not a mention: `border-radius:
 * var(--radius-contain)` reads the token, it does not decide anything.
 */

import { projectRoots, stylesheets } from './project-styles.js';

/** A tier-token *declaration* (not a mere reference) in a stylesheet. */
const TIER_DECLARATION = /--radius-(?:commit|modify|contain|bridge)\s*:/;

/**
 * CSS comments, stripped before the declaration test. A commented-out token is the
 * opposite of a decision, and letting one match would disable the nudge project-wide
 * and *silently* — the expensive direction of a false negative, because nothing then
 * indicates that the check stopped applying.
 */
const CSS_COMMENT = /\/\*[\s\S]*?\*\//g;

/** Does this stylesheet source declare a tier token outside of comments? */
export function declaresTier(css: string): boolean {
  return TIER_DECLARATION.test(css.replace(CSS_COMMENT, ''));
}

/** The first stylesheet under `root` that declares a radius tier. */
export async function findShapeDecision(root: string): Promise<string | null> {
  for await (const { path, css } of stylesheets(root)) if (declaresTier(css)) return path;
  return null;
}

/** The same over every root of one `validate` run, short-circuiting on the first hit. */
export async function findShapeDecisionForRun(
  positionals: readonly string[],
  manifestPath: string
): Promise<string | null> {
  for (const root of await projectRoots(positionals, manifestPath)) {
    const hit = await findShapeDecision(root);
    if (hit !== null) return hit;
  }
  return null;
}
