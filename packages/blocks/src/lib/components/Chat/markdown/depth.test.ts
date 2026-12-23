import { describe, expect, it, vi } from 'vitest';
import { createIncrementalParser, parseMarkdown } from './blocks';
import { MAX_DEPTH } from './inline';
import type { BlockNode, InlineNode, MarkdownParseOptions } from './types';

// Lists, quotes, links and emphasis nest 32 levels deep, counted together.
// Whatever nests deeper is shown as its source text.

type Node = BlockNode | InlineNode;

function childrenOf(node: Node): Node[] {
  if (node.kind === 'list') return node.items.flatMap((item) => item.children);
  if (node.kind === 'table') return [...node.header, ...node.rows.flat()].flat();
  return 'children' in node ? node.children : [];
}

/** Containers on the longest path; a paragraph, heading or table is none. */
function depthOf(nodes: Node[]): number {
  return Math.max(
    0,
    ...nodes.map((node) => {
      const own = ['paragraph', 'heading', 'table'].includes(node.kind) ? 0 : 1;
      const inner = childrenOf(node);
      return inner.length > 0 || own === 0 ? own + depthOf(inner) : 0;
    })
  );
}

/** The visible text, a break as a line end. */
function textOf(nodes: Node[]): string {
  return nodes
    .map((node) => {
      if (node.kind === 'text' || node.kind === 'code') return node.text;
      if (node.kind === 'code-block') return node.code;
      if (node.kind === 'break') return '\n';
      return textOf(childrenOf(node));
    })
    .join('');
}

const parse = (text: string, options?: MarkdownParseOptions): Node[] =>
  parseMarkdown(text, options).blocks;

const count = (nodes: Node[], kind: Node['kind']): number =>
  nodes.reduce((sum, n) => sum + (n.kind === kind ? 1 : 0) + count(childrenOf(n), kind), 0);

describe('nesting depth', () => {
  it('is 32', () => {
    // Written out: it is documented in the props and in MIGRATION.md.
    expect(MAX_DEPTH).toBe(32);
  });

  it.each([
    ['bullet lists', '- '],
    ['ordered lists', '1. '],
    ['quotes', '> '],
    ['quotes in lists', '- > ']
  ])('stops %s at the limit and shows the rest as written', (_, marker) => {
    const levels = marker.split(' ').length - 1;
    const full = marker.repeat(MAX_DEPTH / levels);

    const fits = parse(`${full}x`);
    expect(depthOf(fits)).toBe(MAX_DEPTH);
    expect(textOf(fits)).toBe('x');

    const over = parse(`${full}${marker.repeat(3)}x`);
    expect(depthOf(over)).toBe(MAX_DEPTH);
    expect(textOf(over)).toBe(`${marker.repeat(3)}x`);
  });

  it('keeps the markers of emphasis below the limit, at both ends', () => {
    const nested = (levels: number) => `${'*a '.repeat(levels)}x${' b*'.repeat(levels)}`;
    const inner = (stars: string) =>
      `${'a '.repeat(MAX_DEPTH)}${`${stars}a `.repeat(3)}x${` b${stars}`.repeat(3)}${' b'.repeat(MAX_DEPTH)}`;

    const nodes = parse(nested(MAX_DEPTH + 3));
    expect(depthOf(nodes)).toBe(MAX_DEPTH);
    expect(textOf(nodes)).toBe(inner('*'));
    expect(textOf(parse(nested(MAX_DEPTH)))).not.toContain('*');
  });

  it('keeps what is left of one long marker run', () => {
    const run = '*'.repeat(2 * (MAX_DEPTH + 3));
    const nodes = parse(`${run}a${run}`);
    expect(count(nodes, 'strong')).toBe(MAX_DEPTH);
    expect(textOf(nodes)).toBe('******a******');
  });

  it('counts blocks and inline markup together', () => {
    const nodes = parse(`${'- '.repeat(MAX_DEPTH - 1)}**a *b* [c](https://c.test)** *d*`);
    expect(depthOf(nodes)).toBe(MAX_DEPTH);
    expect(textOf(nodes)).toBe('a *b* [c](https://c.test) d');
    expect(count(nodes, 'strong')).toBe(1);
    expect(count(nodes, 'em')).toBe(1);
  });

  it('counts a link as a level, and what does not nest as none', () => {
    const allowed = { urlPolicy: { allowedImagePrefixes: ['https://i.test/'] }, autolink: true };
    const inline = '[*a*](/a) `c` ![i](https://i.test/i.png) https://b.test';
    const at = (levels: number) => parse('> '.repeat(levels) + inline, allowed);

    expect(count(at(MAX_DEPTH - 2), 'em')).toBe(1);
    expect(textOf(at(MAX_DEPTH - 1))).toBe('*a* c  https://b.test');
    expect(count(at(MAX_DEPTH - 1), 'link')).toBe(2);

    const over = at(MAX_DEPTH);
    expect(textOf(over)).toBe('[*a*](/a) c  https://b.test');
    expect(['link', 'code', 'image'].map((kind) => count(over, kind as Node['kind']))).toEqual([
      0, 1, 1
    ]);
  });

  it('reports no blocked link where a link is only text', () => {
    const onBlocked = vi.fn();
    const link = '[a](javascript:b)';
    parse('- '.repeat(MAX_DEPTH) + link, { urlPolicy: { onBlocked } });
    expect(onBlocked).not.toHaveBeenCalled();
    parse('- '.repeat(MAX_DEPTH - 1) + link, { urlPolicy: { onBlocked } });
    expect(onBlocked).toHaveBeenCalledExactlyOnceWith('link', 'javascript:b');
  });

  it('shows a deeper block line by line, whatever it holds', () => {
    const pad = ' '.repeat(2 * MAX_DEPTH);
    const deep = [
      '- [ ] **task**',
      '  ```ts',
      '  const a = `b`;',
      '',
      '  ```',
      '  > | a | b |',
      '  > |---|---|',
      '  [r]: /url'
    ];
    const list = Array.from({ length: MAX_DEPTH }, (_, i) => `${'  '.repeat(i)}- ${i}`);
    const nodes = parse([...list, ...deep.map((line) => line && pad + line)].join('\n'));
    expect(depthOf(nodes)).toBe(MAX_DEPTH);
    expect(textOf(nodes)).toBe(`${list.map((_, i) => i).join('')}${deep.join('\n')}`);
  });

  it('still reads blocks that hold no blocks at the limit', () => {
    const list = Array.from({ length: MAX_DEPTH }, (_, i) => `${'  '.repeat(i)}- ${i}`);
    const pad = ' '.repeat(2 * MAX_DEPTH);
    const leaves = ['', '# h', '```', 'code', '```', '| a |', '|---|', '| b |'];
    const nodes = parse([...list, ...leaves.map((line) => line && pad + line)].join('\n'));
    expect(['heading', 'code-block', 'table'].map((k) => count(nodes, k as Node['kind']))).toEqual([
      1, 1, 1
    ]);
  });

  it('resolves a late reference at the last level a link fits, and leaves deeper ones alone', () => {
    const parser = createIncrementalParser();
    parser.append(`${'> '.repeat(MAX_DEPTH - 1)}[a][r]\n\n${'> '.repeat(MAX_DEPTH)}[b][r]\n\n`);
    parser.append('One.\n\nTwo.\n\nThree.\n\n');
    expect(count(parser.document.blocks, 'link')).toBe(0);
    parser.append('[r]: /url\n\nFour.\n');
    expect(count(parser.document.blocks, 'link')).toBe(1);
    expect(textOf(parser.document.blocks.slice(0, 2))).toBe('a[b][r]');
  });
});
