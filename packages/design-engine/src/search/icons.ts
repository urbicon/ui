/**
 * The icon-metadata schema (`icons.json`, emitted by docs-gen from the blocks icon
 * registry) and its discovery matcher — behind `urbicon icons`. Pure and
 * dependency-free; consumers own the file I/O.
 */

export interface IconEntry {
  name: string;
  componentName: string;
  label: string;
  categories: string[];
  keywords: string[];
}

/** Category presentation order for grouped icon listings (`urbicon icons`). */
export const ICON_CATEGORY_ORDER = [
  'navigation',
  'action',
  'status',
  'media',
  'communication',
  'data',
  'layout',
  'toggle'
] as const;

interface ScoredIcon {
  entry: IconEntry;
  score: number;
}

/**
 * A keyword's rank inside its own list is a real signal: authors write the
 * closest synonym first. Worth well under a name hit, so it only ever decides
 * ties — which is exactly the case it exists for ("delete" hitting both `trash`
 * and `folderMinus`, where `trash` lists it first).
 */
const keywordPositionBonus = (index: number): number => Math.max(0, 1.5 - index * 0.25);

function queryWords(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[\s,\-_]+/)
    .filter((w) => w.length > 1);
}

/** `arrowLeft` → `arrow`, `left`; `building2` → `building`. */
function nameWords(name: string): string[] {
  return name.split(/(?=[A-Z])|\d+/).map((w) => w.toLowerCase());
}

/**
 * The icons a query *names*, for a surface that searches something else and should
 * say so: every word has to land whole on one icon — its name, a word of its name
 * or a keyword. Narrower than `matchIcons`, which scores any one word and fragments
 * of it: there `date picker` has hits, although it names no icon.
 *
 * The word "icon" is dropped, glued to a name (`PencilIcon`) or on its own, so
 * `query` is what to hand `matchIcons` instead. It is empty when nothing else was
 * asked for (`icons`), and then `icons` is empty too.
 */
export function nameIcons(
  icons: IconEntry[],
  query: string
): { query: string; icons: IconEntry[] } | null {
  const asked = queryWords(query);
  const words = asked.map((w) => w.replace(/icons?$/, '')).filter((w) => w.length > 1);
  if (words.length === 0) return asked.length > 0 ? { query: '', icons: [] } : null;

  const named = icons.filter((icon) => {
    const own = new Set([
      icon.name.toLowerCase(),
      ...nameWords(icon.name),
      ...icon.keywords.map((k) => k.toLowerCase())
    ]);
    return own.has(words.join(' ')) || words.every((w) => own.has(w));
  });
  if (named.length === 0) {
    // `InfoCircleIcon` is the icon `info`: its component name is one of its own.
    const component = asked.join('');
    const exact = icons.filter((icon) => icon.componentName.toLowerCase() === component);
    return exact.length > 0 ? { query: component, icons: exact } : null;
  }
  const text = words.join(' ');
  return { query: text, icons: matchIcons(named, text) };
}

/**
 * Rank icons against a free-text query. Each query word scores on a name hit, a
 * keyword hit (exact ahead of partial), a label hit, and a category hit. Returns
 * the top `limit` entries with a positive score, best first.
 *
 * Two things this deliberately does *not* do, both learned from probing it with
 * real vocabulary:
 *
 * - **`componentName` is matched whole, never as a substring.** It is always
 *   `<name>Icon`, so a substring test adds nothing the name test doesn't already
 *   cover — but it does invent words at the seam: "MapIcon" contains "api", which
 *   put `map`, `graduationCap` and `plugZap` above `code` and `braces` for that
 *   query. The whole-string test keeps the case that matters (a component name
 *   pasted out of code) without the phantoms. It also stops the query "icon" from
 *   scoring every icon in the set.
 * - **Ties never fall back to registry order.** Equal scores are broken by the
 *   shorter name (the more generic icon is the likelier intent), then
 *   alphabetically, so the ranking is a property of the data rather than of when
 *   an icon happened to be added.
 */
export function matchIcons(icons: IconEntry[], query: string, limit = 20): IconEntry[] {
  const keywords = queryWords(query);

  const scored: ScoredIcon[] = icons.map((entry) => {
    let score = 0;
    const nameLower = entry.name.toLowerCase();
    const componentLower = entry.componentName.toLowerCase();
    const labelLower = entry.label.toLowerCase();
    const keywordsLower = entry.keywords.map((k) => k.toLowerCase());

    for (const kw of keywords) {
      if (nameLower === kw || componentLower === kw) {
        score += 10;
      } else if (nameLower.includes(kw)) {
        score += 7;
      }

      const exactAt = keywordsLower.indexOf(kw);
      if (exactAt >= 0) {
        score += 5 + keywordPositionBonus(exactAt);
      } else if (keywordsLower.some((k) => k.includes(kw))) {
        score += 3;
      }

      if (labelLower.includes(kw)) {
        score += 3;
      }
      if (entry.categories.some((c) => c.toLowerCase() === kw)) {
        score += 3;
      }
    }

    return { entry, score };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.entry.name.length - b.entry.name.length ||
        a.entry.name.localeCompare(b.entry.name)
    )
    .slice(0, limit)
    .map((s) => s.entry);
}
