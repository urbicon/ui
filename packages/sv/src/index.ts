/**
 * `sv add @urbicon-ui` — the Svelte CLI community add-on for Urbicon UI.
 *
 * Greenfield and brownfield share one path: `sv create my-app --add @urbicon-ui`
 * or `sv add @urbicon-ui` inside an existing project. sv's machinery does the
 * heavy lifting — directory checks, package-manager choice, running the
 * `tailwindcss` add-on first via `dependsOn` — and this add-on adds only what is
 * Urbicon-specific: the two packages and the stylesheet import.
 *
 * The design-loop onboarding (AGENTS.md block, manifest, edit-time gate)
 * deliberately stays in `urbicon init --hook`: it is idempotent, version-stamped
 * and re-runnable on upgrades, which a one-shot scaffolder cannot be — so the
 * add-on hands over via next steps instead of duplicating it.
 *
 * The `sv` peer floor, 1.9, is the first release that knows `name`; the
 * preferred options handed to `dependsOn` need 1.6. `real-project.test.ts` runs
 * this file in projects scaffolded from sv's own templates.
 */

import { readFileSync } from 'node:fs';
import { defineAddon } from 'sv';
import { addBlocksImport } from './stylesheet.js';

/**
 * The library version this add-on installs: its own. Every @urbicon-ui/* package
 * releases in lockstep under one unified version, so `^<own version>` floors the
 * consumer's range at the release this add-on shipped with (the caret then
 * floats within the major, as a scaffolded range should). Read at runtime —
 * package.json sits next to dist/ in the published package — so the bump
 * script's version rewrite needs no build-time inlining.
 */
const VERSION = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf-8')) as {
    version: string;
  }
).version;

export default defineAddon({
  id: 'urbicon-ui',
  // sv shows `name` only before an add-on's own questions (this one has none)
  // and in its list of official add-ons; the community picker shows the npm
  // name. Left out, sv derives "Urbicon Ui" from the id.
  name: 'Urbicon UI',
  shortDescription: 'Svelte 5 + Tailwind 4 components on a token-based design system',
  homepage: 'https://ui.urbicon.de',
  options: {},

  setup: ({ isKit, unsupported, dependsOn }) => {
    // The library itself is Kit-agnostic: blocks imports neither `$app/*` nor
    // `@sveltejs/kit`, so a plain Vite + Svelte 5 + Tailwind 4 project runs it
    // (verified 2026-08-02: build, SSR render and browser interaction).
    //
    // This ADD-ON stays Kit-only anyway, and not for a technical reason —
    // `file.stylesheet` resolves outside Kit too (sv falls back to
    // `src/app.css`). The gap is who imports that file: in Kit it is the root
    // layout, which sv's own tailwindcss add-on wires up, while a non-Kit
    // project owns its entry (`main.js`) and no add-on touches it. Writing an
    // `@import` into a stylesheet nobody loads fails silently — worse than
    // declining. Lifting this needs a non-Kit template test, not just deleting
    // the guard. The manual path is documented instead.
    if (!isKit) unsupported('Requires SvelteKit');
    // Answers the plugin question of the tailwindcss add-on sv pulls in, so
    // `sv add @urbicon-ui` asks nothing of its own — without a terminal sv
    // aborts at any open question. A user who selects tailwindcss themselves
    // still gets asked: sv ignores preferred options then.
    dependsOn('tailwindcss', { plugins: [] });
  },

  run: ({ sv, file }) => {
    // `~`, as a minor may carry breaking changes: docs/VERSIONING.md § The pre-launch window.
    sv.dependency('@urbicon-ui/blocks', `~${VERSION}`);
    // The urbicon CLI: version-pinned design knowledge + the validate/init loop.
    sv.devDependency('@urbicon-ui/design', `~${VERSION}`);
    // `file.stylesheet` is the sheet the tailwindcss add-on writes and the root
    // layout imports; in a Kit project sv resolves it to `<routes>/layout.css`.
    sv.file(file.stylesheet, addBlocksImport);
  },

  nextSteps: ({ packageManager }) => {
    const runx = packageManager === 'bun' ? 'bunx' : 'npx';
    return [
      `Onboard your agent and arm the design gate: ${runx} urbicon init --hook`,
      "Import from the package root: import { Button } from '@urbicon-ui/blocks'",
      'Getting started: https://ui.urbicon.de/getting-started'
    ];
  }
});
