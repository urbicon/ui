/** Abbreviations whose period does not end a sentence. */
const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|vs|etc|cf|approx|incl)\.$/i;

/**
 * The first sentence of a JSDoc text, on one line — what a compact listing says about
 * a member whose full text has no room there. A blank line and a list item end it too:
 * what follows them is the next paragraph, whether or not a period came before.
 */
export function firstSentence(text: string): string {
  const paragraph = text.trim().split(/\n\s*(?:\n|[-*] )/)[0] ?? '';
  const line = paragraph.replace(/\s+/g, ' ').trim();
  for (const match of line.matchAll(/[.!?](?=\s+[\p{Lu}`(“"'])/gu)) {
    const sentence = line.slice(0, match.index + 1);
    if (!ABBREVIATION.test(sentence)) return sentence;
  }
  return line;
}
