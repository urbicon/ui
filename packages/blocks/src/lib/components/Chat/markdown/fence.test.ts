import { describe, expect, it } from 'vitest';
import { parseMarkdown } from './blocks';
import { repairMarkdownTail } from './repair';

const blocks = (text: string) =>
  parseMarkdown(text).blocks.map(({ key: _, ...block }) => ({ ...block }));

describe('code fences', () => {
  it('opens on any info string and does not swallow what follows (#623)', () => {
    const [intro, code, outro, ...rest] = blocks(
      'Intro.\n\n```note A heading\nKey: value\n```\n\nOutro.'
    );
    expect(intro.kind).toBe('paragraph');
    expect(code).toEqual({
      kind: 'code-block',
      lang: 'note',
      meta: 'A heading',
      code: 'Key: value'
    });
    expect(outro).toEqual({ kind: 'paragraph', children: [{ kind: 'text', text: 'Outro.' }] });
    expect(rest).toEqual([]);
  });

  it.each([
    ['```', undefined, undefined],
    ['```ts', 'ts', undefined],
    ['``` ts ', 'ts', undefined],
    ['```ts title="a b.ts" {1,3}', 'ts', 'title="a b.ts" {1,3}'],
    ['```ts title\r', 'ts', 'title'],
    ['~~~ts a `tick`', 'ts', 'a `tick`']
  ])('%j', (open, lang, meta) => {
    const close = open.trimStart().slice(0, 3);
    expect(blocks(`${open}\nx\n${close}`)).toEqual([{ kind: 'code-block', lang, meta, code: 'x' }]);
  });

  it('interrupts a paragraph', () => {
    expect(blocks('Text\n```ts a.ts\nx\n```').map((b) => b.kind)).toEqual([
      'paragraph',
      'code-block'
    ]);
  });

  it('closes only on its own character, at least as long', () => {
    expect(blocks('~~~\n```\n~~~')).toEqual([{ kind: 'code-block', code: '```' }]);
    expect(blocks('````\n```\n````')).toEqual([{ kind: 'code-block', code: '```' }]);
  });

  it('is not repaired as inline markup once it is closed', () => {
    const text = '~~~md\n**a\n~~~\n';
    expect(repairMarkdownTail(text)).toBe(text);
    expect(repairMarkdownTail(`${text}then **b`)).toBe(`${text}then **b**`);
  });

  it('leaves a line with a backtick behind the run to the inline parser', () => {
    expect(blocks('```a``` and **b**').map((b) => b.kind)).toEqual(['paragraph']);
    // The tail repair has to agree, or the open bold flickers while streaming.
    expect(repairMarkdownTail('```a``` and **b')).toBe('```a``` and **b**');
  });
});
