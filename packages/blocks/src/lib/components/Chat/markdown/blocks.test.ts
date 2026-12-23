import { describe, expect, it } from 'vitest';
import { parseMarkdown } from './blocks';

const blocks = (text: string) =>
  parseMarkdown(text).blocks.map(({ key: _, ...block }) => ({ ...block }));

describe('headings', () => {
  it.each([
    ['# a', 'a'],
    ['# a #', 'a'],
    ['## a ####  ', 'a'],
    ['# a#', 'a#'],
    ['# a # b', 'a # b'],
    ['# a # #', 'a #'],
    ['# ##', '##'],
    ['#   a  b', 'a  b']
  ])('%j', (line, text) => {
    expect(blocks(line)).toMatchObject([{ kind: 'heading', children: [{ kind: 'text', text }] }]);
  });

  it('needs whitespace behind the opening run', () => {
    expect(blocks('#a').map((b) => b.kind)).toEqual(['paragraph']);
    expect(blocks('#').map((b) => b.kind)).toEqual(['paragraph']);
    expect(blocks('# ')).toMatchObject([{ kind: 'heading', children: [] }]);
  });

  it('keeps a line separator character, which ends no line in Markdown', () => {
    expect(blocks('# a\u2028b #')).toMatchObject([
      { kind: 'heading', children: [{ kind: 'text', text: 'a\u2028b' }] }
    ]);
  });
});

describe('the line under a table header', () => {
  it.each(['-|-', '|-|-|', ' | :-: | --- | ', '---', '|-', ':-:|:-'])('%j is one', (line) => {
    expect(blocks(`a|b\n${line}`).map((b) => b.kind)).toEqual(['table']);
  });

  it.each(['|', '||', '-||', '-|x', ': -|-', '-\\|-', '::-', '|:|'])('%j is none', (line) => {
    expect(blocks(`a|b\n${line}`).map((b) => b.kind)).toEqual(['paragraph']);
  });
});

describe('link targets', () => {
  const inline = (text: string) => {
    const [block] = blocks(text);
    return block.kind === 'paragraph' ? block.children : [];
  };

  it('read parentheses nested up to 32 deep', () => {
    const target = (levels: number) => `/${'('.repeat(levels)}${')'.repeat(levels)}`;
    expect(inline(`[a](${target(32)})`)).toMatchObject([{ kind: 'link', href: target(32) }]);
    expect(inline(`[a](${target(33)})`)).toEqual([{ kind: 'text', text: `[a](${target(33)})` }]);
  });

  it('end at a second `<` inside angle brackets', () => {
    expect(inline('[a](</b c>)')).toMatchObject([{ kind: 'link', href: '/b c' }]);
    expect(inline('[a](</b<c>)')).toEqual([{ kind: 'text', text: '[a](</b<c>)' }]);
  });

  it('match the bracket that closes the label, not the first one', () => {
    expect(inline('[a [b] c](/x)')).toMatchObject([{ kind: 'link', href: '/x' }]);
    expect(inline('[a \\] b](/x)')).toMatchObject([
      { kind: 'link', children: [{ kind: 'text', text: 'a ] b' }] }
    ]);
    expect(inline('[a [b](/x)')).toMatchObject([{ kind: 'text', text: '[a ' }, { kind: 'link' }]);
  });
});
