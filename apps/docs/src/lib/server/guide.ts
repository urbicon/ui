import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type MarkdownHeading, markdownHeadings } from '@urbicon-ui/blocks';

/**
 * The site channel of the one-source model in docs/DOCS-SURFACES.md: a route
 * renders a guide that ships in a package tarball, at prerender time, so the
 * site page and `urbicon guide` read the same file.
 */
export interface Guide {
  /** The document's h1, which the page shows as its own header. */
  title: string;
  /** The Markdown below the h1. */
  content: string;
  /** The document's h2s, in order: the page's section nav. */
  headings: MarkdownHeading[];
}

/** Reads a guide by its path from the root of this repo. */
export function readGuide(...path: string[]): Guide {
  // The working directory of the build and the dev server is the docs app.
  const source = readFileSync(resolve(process.cwd(), '..', '..', ...path), 'utf-8');
  const [title, ...rest] = markdownHeadings(source);
  if (title?.level !== 1 || !source.startsWith('# ')) {
    throw new Error(`${path.join('/')}: a guide starts with its h1`);
  }
  if (
    rest.some((heading) => heading.id.startsWith(`${title.id}-`) && heading.text === title.text)
  ) {
    // GitHub counts the h1 too, so this anchor would be another one here.
    throw new Error(`${path.join('/')}: "${title.text}" is the h1 and a heading below it`);
  }
  return {
    title: title.text,
    content: source.slice(source.indexOf('\n') + 1),
    headings: rest.filter((heading) => heading.level === 2)
  };
}
