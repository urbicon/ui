import { expect, it, vi } from 'vitest';
import { page } from '../test-support/app-harness.svelte';
import { updateUrlSearchParams } from './url.svelte';
import { currentSearch } from './url-writer';

// What SvelteKit's server half does.
vi.mock('$app/navigation', () => ({
  goto: () => {
    throw new Error('Cannot call goto(...) on the server');
  }
}));

it('a setter called on the server throws and leaves nothing for the next request', () => {
  expect(() => updateUrlSearchParams({ q: 'one reader' })).toThrow('on the server');
  expect(currentSearch()).toBe(page.url.search);
});
