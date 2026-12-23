import { describe, expect, it } from 'vitest';
import { parseMarkdown } from './blocks';
import { repairMarkdownTail } from './repair';

// Parsing takes time linear in the length of the text. Each case is sized to
// parse in milliseconds and to take longer than the test timeout if the time grows
// faster, so no case measures a duration. Vitest cannot interrupt a parse: such a
// case fails when the parse returns, which is why none is larger than it has to be.

const text = (value: string) => [{ kind: 'text', text: value }];
const spaces = (count: number) => ' '.repeat(count);

describe('parse time is linear in the length', () => {
  it.each([
    ['whitespace before a heading', 5_000, (n: number) => `# ${spaces(n)}a\u2028b`, 'a\u2028b'],
    ['whitespace inside a heading', 400_000, (n: number) => `# a${spaces(n)}b`, undefined]
  ])('%s', (_, n, build, expected) => {
    const source = build(n);
    const [block] = parseMarkdown(source).blocks;
    expect(block).toMatchObject({ kind: 'heading', children: text(expected ?? source.slice(2)) });
  });

  it('whitespace in the line under a table header', () => {
    const line = `${spaces(15_000)}-${spaces(15_000)}`;
    expect(parseMarkdown(`a|b\n${line}|-\n1|2`).blocks[0].kind).toBe('table');
    expect(parseMarkdown(`a|b\n${line}x`).blocks[0].kind).toBe('paragraph');
  });

  it('whitespace inside a line that a break follows', () => {
    const line = `a${spaces(400_000)}b`;
    expect(parseMarkdown(`${line}  \nc`).blocks[0]).toMatchObject({
      children: [...text(line), { kind: 'break' }, ...text('c')]
    });
  });

  it.each([
    ['open brackets', '['.repeat(400_000)],
    ['nested brackets', `${'['.repeat(200_000)}a${']'.repeat(200_000)}`],
    ['labels without a reference', '[a]['.repeat(100_000)],
    ['link targets that never close', '[a](b'.repeat(40_000)],
    [
      'backtick runs without a partner',
      Array.from({ length: 4_000 }, (_, i) => '`'.repeat(i + 1)).join(' ')
    ],
    [
      'closers of one marker behind openers of another',
      `${'*a '.repeat(150_000)}${'a_ '.repeat(150_000)}`
    ]
  ])('%s', (_, source) => {
    const [block, ...rest] = parseMarkdown(source).blocks;
    expect(rest).toEqual([]);
    // `toEqual` on a megabyte that differs would print it.
    expect(
      JSON.stringify(block) ===
        JSON.stringify({ kind: 'paragraph', children: text(source), key: 0 })
    ).toBe(true);
  });

  it.each([
    ['punctuation inside an address', `http://a${'.'.repeat(400_000)}b`, 1],
    ['addresses inside a word', 'ahttp://'.repeat(120_000), 0]
  ])('%s', (_, source, links) => {
    const [block] = parseMarkdown(source, { autolink: true }).blocks;
    if (block.kind !== 'paragraph') throw new Error(block.kind);
    expect(block.children.filter((node) => node.kind === 'link')).toHaveLength(links);
  });

  it('citation ids against nested brackets', () => {
    const source = `${'['.repeat(300_000)}1${']'.repeat(300_000)}`;
    const [block] = parseMarkdown(source, { citationIds: new Set(['1']) }).blocks;
    if (block.kind !== 'paragraph') throw new Error(block.kind);
    expect(block.children.map((node) => node.kind)).toEqual(['text', 'citation', 'text']);
  });

  it('the tail repair of closers behind openers of another marker', () => {
    const source = `${'*a '.repeat(150_000)}${'a_ '.repeat(150_000)}`;
    expect(repairMarkdownTail(source)).toHaveLength(source.length + 150_000);
  });
});
