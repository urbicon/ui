import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import LinkCell from './LinkCell.svelte';

/**
 * The server's half: there is no `window` and no anchor element here, and the
 * HTML is what a reader without JavaScript clicks on.
 */
const bodyOf = (href: string) => render(LinkCell, { props: { item: {}, href } }).body;

it('renders the same links and the same invalid ones on the server', () => {
  expect(typeof window).toBe('undefined');
  expect(bodyOf('/orders/7')).toContain('href="/orders/7"');
  expect(bodyOf('https://example.com')).toContain('href="https://example.com"');
  expect(bodyOf('slack://channel')).toContain('href="slack://channel"');

  for (const address of ['javascript:void 0', ' java\tScript:void 0', 'vbscript:x', 'data:,x']) {
    const body = bodyOf(address);
    expect(body).not.toContain('<a');
    expect(body).not.toContain('href');
    expect(body).toContain('Invalid link');
  }
});
