import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import StreamingMarkdown from './StreamingMarkdown.svelte';

describe('StreamingMarkdown on the server', () => {
  it.each([
    ['- ', 'ul'],
    ['> ', 'blockquote']
  ])('renders 5000 levels of %j as 32 and the rest as text', (marker, tag) => {
    const { body } = render(StreamingMarkdown, { props: { content: `${marker.repeat(5_000)}x` } });
    expect(body.split(`<${tag} `)).toHaveLength(33);
    expect(body).toContain(`${marker.repeat(3)}x`);
  });

  it('closes 5000 open markers of a message on its way', () => {
    const { body } = render(StreamingMarkdown, {
      props: { content: `${'*a '.repeat(5_000)}x`, streaming: true }
    });
    expect(body.split('<em>')).toHaveLength(33);
  });
});
