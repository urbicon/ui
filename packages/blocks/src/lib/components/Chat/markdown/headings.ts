import { parseMarkdown } from './blocks';
import { inlineText } from './plain-text';
import type { BlockNode, MarkdownHeading, MarkdownParseOptions } from './types';

type HeadingNode = Extract<BlockNode, { kind: 'heading' }>;

function collect(blocks: readonly BlockNode[], into: HeadingNode[]): HeadingNode[] {
  for (const block of blocks) {
    if (block.kind === 'heading') into.push(block);
    else if (block.kind === 'blockquote') collect(block.children, into);
    else if (block.kind === 'list') for (const item of block.items) collect(item.children, into);
  }
  return into;
}

function slug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

/**
 * The id of every heading, by its node: `prefix`, then the anchor GitHub gives the
 * text. A repeat is numbered in document order, so what follows a heading never
 * changes its id, except the definition of a reference link in it.
 */
export function headingIds(
  blocks: readonly BlockNode[],
  prefix: string
): ReadonlyMap<BlockNode, MarkdownHeading> {
  const taken = new Map<string, number>();
  const ids = new Map<BlockNode, MarkdownHeading>();
  for (const node of collect(blocks, [])) {
    const text = inlineText(node.children);
    // A heading of nothing but punctuation has no slug, and `id=""` is no anchor.
    const base = slug(text) || 'section';
    let id = base;
    while (taken.has(id)) {
      const repeat = (taken.get(base) ?? 0) + 1;
      taken.set(base, repeat);
      id = `${base}-${repeat}`;
    }
    taken.set(id, 0);
    ids.set(node, { id: prefix + id, level: node.level, text });
  }
  return ids;
}

/**
 * The headings of a markdown text in order, for a table of contents. With the same
 * `idPrefix` as `StreamingMarkdown`'s `headingIdPrefix`, each `id` is the one the
 * rendered heading carries. A text rendered with `sources` needs their ids here as
 * `citationIds`: a citation in a heading is no part of its id.
 *
 * @example
 * ```ts
 * markdownHeadings('## Setup\n\n### Run `it`');
 * // [{ id: 'setup', level: 2, text: 'Setup' }, { id: 'run-it', level: 3, text: 'Run it' }]
 * ```
 */
export function markdownHeadings(
  text: string,
  { idPrefix = '', ...options }: MarkdownParseOptions & { idPrefix?: string } = {}
): MarkdownHeading[] {
  return [...headingIds(parseMarkdown(text, options).blocks, idPrefix).values()];
}
