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

const inline = (text: string) => {
  const [block] = blocks(text);
  return block.kind === 'paragraph' ? block.children : [];
};

describe('emphasis', () => {
  const text = (value: string) => ({ kind: 'text', text: value });

  it('goes on behind two spans that close at once', () => {
    expect(inline('**a ***b*** c** d')).toEqual([
      {
        kind: 'strong',
        children: [
          text('a '),
          { kind: 'strong', children: [{ kind: 'em', children: [text('b')] }] },
          text(' c')
        ]
      },
      text(' d')
    ]);
  });
});

describe('link targets', () => {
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

describe('a backslash', () => {
  it.each([
    ['Pfad C:\\Users\\neu\\Desktop', 'Pfad C:\\Users\\neu\\Desktop'],
    ['Regex \\d+', 'Regex \\d+'],
    ['$$\\frac{a}{b}$$', '$$\\frac{a}{b}$$'],
    ['am Ende \\', 'am Ende \\'],
    ['\\*kein Sternchen\\*', '*kein Sternchen*'],
    ['\\[x\\]', '[x]'],
    ['a\\\\b', 'a\\b']
  ])('%j', (source, text) => {
    expect(inline(source)).toEqual([{ kind: 'text', text }]);
  });

  it('stays in a link target ahead of a letter', () => {
    expect(inline('[a](x\\yz\\))')).toMatchObject([{ kind: 'link', href: 'x\\yz)' }]);
  });
});

describe('a link label', () => {
  const first = (source: string) => {
    const [block] = parseMarkdown(source, { autolink: true, citationIds: new Set(['1']) }).blocks;
    return block.kind === 'paragraph' ? block.children : [];
  };

  it('holds no second link', () => {
    expect(first('[https://example.com](https://example.com)')).toMatchObject([
      { kind: 'link', children: [{ kind: 'text', text: 'https://example.com' }] }
    ]);
    expect(first('[Quelle 【1】](https://example.com)')).toMatchObject([
      { kind: 'link', children: [{ kind: 'text', text: 'Quelle 【1】' }] }
    ]);
  });

  it('leaves both on beside it', () => {
    expect(first('https://example.com 【1】').map((node) => node.kind)).toEqual([
      'link',
      'text',
      'citation'
    ]);
    expect(first('**https://example.com**')).toMatchObject([
      { kind: 'strong', children: [{ kind: 'link', href: 'https://example.com/' }] }
    ]);
  });
});

describe('a rule of stars or dashes with spaces', () => {
  it.each(['* * *', '- - -', '*  *  *  *'])('%j is no list', (line) => {
    expect(blocks(line)).toEqual([{ kind: 'hr' }]);
    expect(blocks(`a\n\n${line}\n\nb`).map((b) => b.kind)).toEqual([
      'paragraph',
      'hr',
      'paragraph'
    ]);
  });

  it('ends the list ahead of it, and only at its level', () => {
    expect(blocks('- a\n- b\n* * *\n- c').map((b) => b.kind)).toEqual(['list', 'hr', 'list']);
    expect(blocks('- a\n  * * *\n- b')).toMatchObject([
      { kind: 'list', items: [{ children: [{ kind: 'paragraph' }, { kind: 'hr' }] }, {}] }
    ]);
  });
});
