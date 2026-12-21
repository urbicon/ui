import type { CompileOptions } from 'svelte/compiler';
import type { Plugin } from 'vite';
import type {} from 'vitest/config';

const mode = process.env.SVELTE_ASYNC;
if (mode !== undefined && mode !== '' && mode !== '1') {
  throw new Error(`SVELTE_ASYNC must be unset or "1", got "${mode}"`);
}
const async = mode === '1';

/**
 * The compiler options of the packages' own components, for their `vite.config.ts`. They do not
 * ship: a consumer compiles dist/ with its own options.
 *
 * `runes` forces runes mode on this repo's files, so legacy syntax fails to compile here;
 * dependencies keep the compiler's inference.
 *
 * `SVELTE_ASYNC=1` compiles them with `experimental.async`, the mode remote functions require and
 * the only one Svelte 6 has. CI runs the component suites in both modes (ci.yml, `test-async`).
 */
export const svelteCompilerOptions: Pick<CompileOptions, 'runes' | 'experimental'> = {
  runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true),
  experimental: { async }
};

/**
 * Belongs in the same `plugins` array as the `sveltekit()` that takes {@link svelteCompilerOptions}.
 * Vitest caches transformed modules across runs (`fsModuleCache`, on by default) under a key that
 * sees plugin names and config file contents but no environment variable other than `NODE_ENV`,
 * so without this an async run after a sync one executes the sync-compiled components and passes
 * for the wrong reason.
 */
export const svelteCompileModeCacheKey: Plugin = {
  name: 'urbicon:svelte-compile-mode',
  configureVitest({ defineCacheKeyGenerator }) {
    defineCacheKeyGenerator(() => (async ? 'svelte-async' : undefined));
  }
};
