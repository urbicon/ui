import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import SidenoteHarness from './__fixtures__/SidenoteHarness.svelte';

describe('Sidenote on the server', () => {
  it('puts the note into the page, with nothing in it that would close the paragraph', () => {
    const { body } = render(SidenoteHarness, { props: { index: 1 } });
    expect(body).toContain('Power is <strong>cheaper</strong> then.');
    expect(new Set(body.match(/<[a-z]+/g))).toEqual(new Set(['<p', '<span', '<button', '<strong']));
  });
});
