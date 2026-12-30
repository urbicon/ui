import { parseMarkdown } from './blocks';
import type { BlockNode, InlineNode, MarkdownParseOptions } from './types';

/** The words of inline markup, as a reader sees them. */
export function inlineText(nodes: readonly InlineNode[]): string {
  return nodes
    .map((node) => {
      switch (node.kind) {
        case 'text':
        case 'code':
          return node.text;
        case 'image':
          return node.alt;
        case 'break':
          return '\n';
        case 'citation':
          return '';
        default:
          return inlineText(node.children);
      }
    })
    .join('');
}

function blockText(block: BlockNode): string {
  switch (block.kind) {
    case 'paragraph':
    case 'heading':
      return inlineText(block.children);
    case 'code-block':
      return block.code;
    case 'list':
      return block.items
        .map((item, index) => {
          const number = block.ordered ? `${(block.start ?? 1) + index}. ` : '';
          const task = item.checked === undefined ? '' : item.checked ? '[x] ' : '[ ] ';
          return number + task + blocksText(item.children);
        })
        .join('\n');
    case 'blockquote':
      return blocksText(block.children);
    case 'table':
      return (
        [block.header, ...block.rows]
          // An empty cell keeps its place, or the next value would move into its column.
          .map((row) => row.map((cell) => inlineText(cell) || '–').join(', '))
          .join('\n')
      );
    case 'hr':
      return '';
  }
}

function blocksText(blocks: readonly BlockNode[]): string {
  return blocks.map(blockText).filter(Boolean).join('\n');
}

/**
 * What a reader sees of a markdown text: the words, with the number of a list item
 * and the state of a task, without the other markers, URLs and citations.
 */
export function markdownToText(text: string, options?: MarkdownParseOptions): string {
  return blocksText(parseMarkdown(text, options).blocks);
}
