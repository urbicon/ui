// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';

// CI runs this suite once per mode (`test` and `test-async` in ci.yml). Should
// the switch stop reaching the compiler, or Vitest's module cache serve the
// components compiled in the other mode, the async job would rerun the sync
// suite under its name; this test fails instead. A component compiled with
// `experimental.async` imports `svelte/internal/flags/async`, and the mock
// records whether it was asked for. As a mock it also leaves the runtime flag
// off, which nothing here reads.
const flags = vi.hoisted(() => ({ asyncImported: false }));
vi.mock('svelte/internal/flags/async', () => {
  flags.asyncImported = true;
  return {};
});

it('compiles the components in the mode SVELTE_ASYNC names', async () => {
  await import('../primitives/Button/Button.svelte');
  expect(flags.asyncImported).toBe(process.env.SVELTE_ASYNC === '1');
});
