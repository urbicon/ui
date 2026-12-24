/**
 * Slice a named section out of a component's `llm.txt` — the `### …` blocks that
 * `docs-gen` emits (Examples, Variants, API, Slots), plus a synthetic `overview`
 * (everything before the first `###`), behind `urbicon get-component --section`. The
 * props of a compound component's parts are API too: `api` holds both blocks.
 * Pure string logic; the consumer owns the I/O (locating and reading the file).
 * Returns `null` when the section is absent.
 */

export type LlmTxtSection = 'overview' | 'examples' | 'variants' | 'api' | 'slots';

const SECTION_HEADING_MAP: Record<string, LlmTxtSection> = {
  examples: 'examples',
  variants: 'variants',
  api: 'api',
  subcomponents: 'api',
  'slots (slotclasses keys)': 'slots'
};

export function extractSection(content: string, section: LlmTxtSection): string | null {
  if (section === 'overview') {
    const firstH3 = content.indexOf('\n### ');
    if (firstH3 === -1) return content.trim();
    return content.slice(0, firstH3).trim();
  }

  const lines = content.split('\n');
  let capturing = false;
  const result: string[] = [];

  for (const line of lines) {
    if (line.startsWith('### ')) {
      capturing = SECTION_HEADING_MAP[line.slice(4).trim().toLowerCase()] === section;
    }
    if (capturing) {
      result.push(line);
    }
  }

  return result.length > 0 ? result.join('\n').trim() : null;
}
