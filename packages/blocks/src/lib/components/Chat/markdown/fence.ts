/** An opening code fence, as the block scanner, the tail repair and the A2UI splitter read it. */
export interface Fence {
  marker: string;
  /** First word of the info string. */
  lang?: string;
  /** The rest of the info string. */
  meta?: string;
}

/** Read a line as an opening fence (CommonMark § 4.5), or `null`. */
export function openFence(line: string): Fence | null {
  const match = /^ {0,3}(`{3,}|~{3,})([\s\S]*)$/.exec(line);
  if (!match) return null;
  const [, marker, rest] = match;
  // A backtick behind the run makes the line an inline code span.
  if (marker[0] === '`' && rest.includes('`')) return null;
  const [, lang, meta] = /^(\S*)\s*([\s\S]*)$/.exec(rest.trim()) ?? [];
  return { marker, lang: lang || undefined, meta: meta || undefined };
}

/** Whether a line closes `fence`: the same character, at least as many, nothing behind it. */
export function closesFence(line: string, fence: Fence): boolean {
  const marker = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)?.[1];
  return marker?.startsWith(fence.marker) ?? false;
}
