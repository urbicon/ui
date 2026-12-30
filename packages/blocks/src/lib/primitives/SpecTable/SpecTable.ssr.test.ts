import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import SpecTableHarness from './__fixtures__/SpecTableHarness.svelte';

const html = (props: Record<string, unknown> = {}) =>
  // Without the comments Svelte leaves for hydration.
  render(SpecTableHarness, { props })
    .body.split('<!--')
    .map((part, i) => (i === 0 ? part : part.slice(part.indexOf('-->') + 3)))
    .join('');

describe('SpecTable on the server', () => {
  it('names the table by its caption and keeps your rows as you wrote them', () => {
    const body = html({ caption: 'Shortcuts' });
    expect(body).toMatch(/<table class="[^"]*">\s*<caption [^>]*>\s*Shortcuts\s*<\/caption>/);
    expect(body).toContain('<tr><th>Esc</th><td class="text-end">Closes it</td></tr>');
  });

  it('takes a caption with markup', () => {
    expect(html()).toMatch(/<caption[^>]*>\s*Keys of the <em>panel<\/em>\s*<\/caption>/);
  });

  it('is no Tab stop until something has measured that it scrolls', () => {
    expect(html()).not.toContain('tabindex');
  });

  it.each([{}, { unstyled: true }])(
    'hides the caption from sight and nowhere else, %o',
    (extra) => {
      expect(html({ caption: 'Shortcuts', captionHidden: true, ...extra })).toMatch(
        /<caption id="[^"]+" class="sr-only">\s*Shortcuts/
      );
    }
  );

  it('drops its classes with unstyled and keeps yours', () => {
    const body = html({ unstyled: true, class: 'mine', slotClasses: { table: 'wide' } });
    expect([...body.matchAll(/ class="([^"]*)"/g)].map((m) => m[1]).filter(Boolean)).toEqual([
      'mine',
      'wide',
      'text-end'
    ]);
  });
});
