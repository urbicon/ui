import type { Component } from 'svelte';
import { compile } from 'svelte/compiler';
// @ts-expect-error -- the runtime that compiled components import has no types
import * as client from 'svelte/internal/client';

/**
 * A component from source with `experimental.async`, the only mode that allows an
 * `await` in markup: as a file it fails to compile in the type check, which runs
 * without it. Its imports are dropped; what it uses is passed as `scope`. Only for a
 * run in async mode (`SVELTE_ASYNC=1`), which turns the runtime's half of it on.
 */
export function compileAsync(source: string, scope: Record<string, unknown>): Component<any> {
  const { js } = compile(source, { runes: true, experimental: { async: true } });
  const body = js.code.replace(/^import .*$/gm, '').replace('export default', 'return');
  return new Function('$', ...Object.keys(scope), body)(client, ...Object.values(scope));
}
