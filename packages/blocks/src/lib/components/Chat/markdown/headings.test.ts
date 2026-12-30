import { describe, expect, it } from 'vitest';
import { markdownHeadings } from './headings';

const ids = (text: string, idPrefix?: string) =>
  markdownHeadings(text, { idPrefix }).map((heading) => heading.id);

describe('markdownHeadings', () => {
  it('lists level, text and anchor in document order, headings in quotes and lists included', () => {
    expect(
      markdownHeadings(
        '# The `tv()` engine\n\nText.\n\n> ## Quoted\n\n- ### In a list\n\n#### **Last**'
      )
    ).toEqual([
      { id: 'the-tv-engine', level: 1, text: 'The tv() engine' },
      { id: 'quoted', level: 2, text: 'Quoted' },
      { id: 'in-a-list', level: 3, text: 'In a list' },
      { id: 'last', level: 4, text: 'Last' }
    ]);
  });

  // Punctuation goes, and each space becomes a hyphen.
  it.each([
    ['## Größe & Abstände', 'größe--abstände'],
    ['## 1. Install — then build', '1-install--then-build'],
    ['## `<BlocksProvider>`', 'blocksprovider'],
    ['## [Setup](./setup.md) first', 'setup-first'],
    ['## snake_case and kebab-case', 'snake_case-and-kebab-case'],
    ['## Über uns 🚀', 'über-uns-']
  ])('%j → %s', (source, id) => {
    expect(ids(source)).toEqual([id]);
  });

  it('numbers a repeat, past a heading that has the number already', () => {
    expect(ids('## Use\n\n## Use\n\n## Use 1\n\n## Use')).toEqual([
      'use',
      'use-1',
      'use-1-1',
      'use-2'
    ]);
  });

  it('gives a heading without letters an anchor too', () => {
    expect(ids('## ???\n\n## …')).toEqual(['section', 'section-1']);
  });

  it('puts the prefix in front of the number', () => {
    expect(ids('## Use\n\n## Use', 'm7-')).toEqual(['m7-use', 'm7-use-1']);
  });

  it('reads no heading inside a code fence', () => {
    expect(ids('```sh\n# install\n```\n\n## Real')).toEqual(['real']);
  });
});
