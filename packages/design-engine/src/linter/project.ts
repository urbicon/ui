/**
 * Craft notes that only a whole project can show: each of these is fine once and
 * generic as a habit, so a file on its own never has enough of it to say so.
 *
 * One note per rule with every place it was seen. The notes are advisory, touch no
 * file's score and fail no gate, and a file leaves the count the way it leaves any
 * other rule: an `urbicon-ignore` pragma or the manifest's `## Exempt`.
 */

import type { PROJECT_RULE_IDS } from './heuristics.js';
import { type Span, tokenize } from './js.js';
import { type Element, innerContent, scanDocument } from './markup.js';
import { blockBodySpans } from './scope.js';
import { collectSuppressions } from './suppress.js';
import type {
  ProjectNote,
  ProjectReport,
  ProjectSite,
  ProjectUnit,
  SuppressedRule
} from './types.js';

/**
 * From how many places on a pattern counts as a habit, except `serifEm` and
 * `maxLineLength`, which turn a width into characters: a serif's average character
 * is about half its font size wide.
 */
export const PROJECT_THRESHOLDS = {
  trackedCapsLabels: 8,
  /** Badges standing next to each other before a heading; one `{#each}` is as many. */
  pillsBeforeHeading: 3,
  nestedSurfaces: 3,
  longParagraphs: 3,
  serifEm: 0.5,
  maxLineLength: 80
} as const;

interface Page {
  filename: string;
  code: string;
  elements: Element[];
  /** The bodies of the `{#each}` blocks. */
  loops: Span[];
  /**
   * The branches of each `{#if}` and `{#await}`, of which one shows at a time. A block
   * comes before the ones inside it.
   */
  choices: Span[][];
}

/** `{#if …}`, `{:else …}`, `{/if}`. An expression may start with `/` too: `{/x/.test(y)}`. */
const BLOCK_TAG = /^\s*(?:(#)(\w+)|(:)(?:else|then|catch)\b|(\/)(?:if|each|await|key|snippet)\s*$)/;

function readPage({ filename, code }: ProjectUnit): Page {
  const { elements, expressions } = scanDocument(code);
  const loops: Span[] = [];
  const choices: Span[][] = [];
  const open: { kind: string; from: number; branches: Span[] }[] = [];
  for (const [start, end] of expressions) {
    const [, opens, kind = '', splits, closes] = BLOCK_TAG.exec(code.slice(start, end)) ?? [];
    if (opens) open.push({ kind, from: end, branches: [] });
    const block = open.at(-1);
    if (!block || !(splits || closes)) continue;
    block.branches.push([block.from, start]);
    block.from = end;
    if (splits) continue;
    open.pop();
    const body = block.branches[0];
    if (block.kind === 'each' && body) loops.push(body);
    if (block.kind === 'if' || block.kind === 'await') choices.unshift(block.branches);
  }
  return { filename, code, elements, loops, choices };
}

const attr = (el: Element, name: string): string =>
  el.attrs.find((a) => a.name === name)?.value ?? '';

/** Whether a class list holds a utility without a variant in front (`sm:border` is not `border`). */
const holds = (classes: string, utility: RegExp): boolean =>
  new RegExp(`(?<![\\w:-])(?:${utility.source})(?![\\w-])`).test(classes);

const has = (el: Element, utility: RegExp): boolean => holds(attr(el, 'class'), utility);

/** The element itself, then what it stands in, innermost first. */
function* chain(el: Element): Generator<Element> {
  for (let at: Element | null = el; at; at = at.parent) yield at;
}

const isInside = (el: Element, outer: Element): boolean => {
  for (const at of chain(el)) if (at === outer) return at !== el;
  return false;
};

const site = (page: Page, el: Element, match: string): ProjectSite => ({
  filename: page.filename,
  line: el.line,
  match
});

// ── tracked-caps-label ───────────────────────────────────────────────────────

const TEXT_STEP = /(?<![\w:-])text-(3xs|2xs|xs|sm|base|lg|[2-9]?xl)(?![\w-])/;

/** The size step a text element is set in, if a class in the file says so. */
function textStep(el: Element): string | null {
  for (const at of chain(el)) {
    const step = TEXT_STEP.exec(attr(at, 'class'))?.[1];
    if (step) return step;
  }
  return null;
}

const SMALL_STEPS = new Set(['3xs', '2xs', 'xs', 'sm']);

/** The one role the note leaves them for: the head of a column and the term of a list. */
const inHeadCell = (el: Element): boolean =>
  [...chain(el)].some(({ tag }) => tag === 'th' || tag === 'dt');

const isTrackedCaps = (classes: string): boolean =>
  holds(classes, /uppercase/) && holds(classes, /tracking-(?:wide|wider|widest|\[[^\]]+\])/);

function trackedCaps(page: Page): ProjectSite[] {
  const { code } = page;
  const elements = page.elements
    .filter((el) => isTrackedCaps(attr(el, 'class')) && SMALL_STEPS.has(textStep(el) ?? ''))
    .filter((el) => !inHeadCell(el))
    .map((el) => site(page, el, `<${el.tag}>`));
  // The same class list as a constant of the script.
  const constants = blockBodySpans(code, 'script')
    .flatMap(([start, end]) => tokenize(code, start, end))
    .filter((token) => token.kind === 'string' || token.kind === 'template')
    .filter((token) => {
      const classes = code.slice(token.start + 1, token.end - 1);
      return isTrackedCaps(classes) && SMALL_STEPS.has(TEXT_STEP.exec(classes)?.[1] ?? '');
    })
    .map((token) => ({
      filename: page.filename,
      line: code.slice(0, token.start).split('\n').length,
      match: 'class list in the script'
    }));
  return [...elements, ...constants];
}

// ── pill-run ─────────────────────────────────────────────────────────────────

const isHeading = (el: Element): boolean =>
  /^h[1-6]$/.test(el.tag) || (el.tag === 'svelte:element' && /\bh[1-6]\b/.test(attr(el, 'this')));

/** What makes a block more than a line of metadata above a title. */
const BLOCK_CONTENT = /^(?:p|ul|ol|dl|table|section|article|form|Card|Table|h[1-6])$/;

const within = (el: Element, [from, to]: Span): boolean =>
  from <= el.openStart && el.openStart < to;

/** How many of the elements can show at once: of the branches of a block, the fullest one. */
function atOnce(elements: Element[], choices: Span[][]): number {
  const index = choices.findIndex((block) =>
    block.some((branch) => elements.some((el) => within(el, branch)))
  );
  const branches = choices[index];
  if (!branches) return elements.length;
  const inner = choices.slice(index + 1);
  const outside = elements.filter((el) => !branches.some((branch) => within(el, branch)));
  const fullest = branches.map((branch) =>
    atOnce(
      elements.filter((el) => within(el, branch)),
      inner
    )
  );
  return atOnce(outside, inner) + Math.max(...fullest);
}

/** Whether two elements stand in different branches of one block, so that one replaces the other. */
const isAlternative = (a: Element, b: Element, choices: Span[][]): boolean =>
  choices.some((block) => {
    const [inA, inB] = [a, b].map((el) => block.findIndex((branch) => within(el, branch)));
    return inA !== -1 && inB !== -1 && inA !== inB;
  });

function pillRuns(page: Page): ProjectSite[] {
  const sites: ProjectSite[] = [];
  for (const heading of page.elements.filter(isHeading)) {
    const before = page.elements.filter(
      (el) =>
        el.parent === heading.parent &&
        el.openStart < heading.openStart &&
        !isAlternative(el, heading, page.choices)
    );
    // The row above the heading: one element that holds the pills, or the pills themselves.
    const row: Element[] = [];
    for (const el of before.reverse()) {
      if (row.length > 0 && !(el.tag === 'Badge' && row[0]?.tag === 'Badge')) break;
      row.unshift(el);
    }
    const inRow = page.elements.filter((el) => row.some((r) => r === el || isInside(el, r)));
    if (inRow.some((el) => BLOCK_CONTENT.test(el.tag))) continue;
    const pills = inRow.filter((el) => el.tag === 'Badge');
    const first = pills[0];
    if (!first) continue;
    // A loop around the heading as well repeats the card, not the pill.
    const looped = pills.some((pill) =>
      page.loops.some((loop) => within(pill, loop) && !within(heading, loop))
    );
    const shown = atOnce(pills, page.choices);
    if (looped || shown >= PROJECT_THRESHOLDS.pillsBeforeHeading) {
      sites.push(site(page, first, looped ? '{#each} <Badge>' : `${shown} × <Badge>`));
    }
  }
  return sites;
}

// ── nested-surface ───────────────────────────────────────────────────────────

/** Things with an outline of their own that hold no content. */
const CONTROL =
  /^(?:a|button|code|iframe|img|input|kbd|label|pre|select|span|summary|textarea|video)$/;

/** A box is a frame or a fill with room inside: a round avatar and a thumbnail are none. */
const isSurface = (el: Element): boolean =>
  el.isComponent
    ? el.tag === 'Card'
    : !CONTROL.test(el.tag) &&
      has(el, /rounded(?:-(?!full)[\w-]+)?/) &&
      has(el, /px?-\d+(?:\.\d+)?/) &&
      has(el, /border|bg-surface-[\w-]+/);

/** They open over the page, whatever their markup stands in. */
const OVERLAY = /^(?:CommandPalette|ConfirmDialog|Dialog|Drawer|Menu|Popover|Tooltip)$/;

/** The surface an element is drawn on. */
function surfaceAround(el: Element): Element | null {
  for (let at = el.parent; at && !OVERLAY.test(at.tag); at = at.parent)
    if (isSurface(at)) return at;
  return null;
}

function nestedSurfaces(page: Page): ProjectSite[] {
  return page.elements.filter(isSurface).flatMap((el) => {
    const outer = surfaceAround(el);
    return outer ? [site(page, el, `<${el.tag}> in <${outer.tag}>`)] : [];
  });
}

// ── prose-measure ────────────────────────────────────────────────────────────

/** Tailwind's `max-w-*` steps, in rem. */
const WIDTHS: Record<string, number> = {
  xl: 36,
  '2xl': 42,
  '3xl': 48,
  '4xl': 56,
  '5xl': 64,
  '6xl': 72,
  '7xl': 80
};

/** Font sizes a paragraph is set in, in rem. */
const SIZES: Record<string, number> = { sm: 0.875, base: 1, lg: 1.125, xl: 1.25, '2xl': 1.5 };

/** A class that makes the text narrower than the `max-w-*` around it, under any variant. */
const OWN_WIDTH = /(?<![\w-])(?:grid-cols-|columns-|w-(?!(?:full|auto|screen)(?![\w-])))/;

interface Measure {
  rem: number;
  label: string;
}

/**
 * The width the nearest `max-w-*` leaves for text: `null` when a class sets one this
 * cannot read (a token of the project, `max-w-prose`), `undefined` when none is set.
 */
function measureOf(el: Element): Measure | null | undefined {
  for (const at of chain(el)) {
    const step = /(?<![\w:-])max-w-([\w[\].-]+)/.exec(attr(at, 'class'))?.[1];
    if (step === undefined) continue;
    const rem = WIDTHS[step] ?? (/^\d+$/.test(step) ? Number(step) / 4 : undefined);
    if (rem === undefined) return null;
    const padding = [...attr(at, 'class').matchAll(/(?<![\w-])px?-(\d+(?:\.\d+)?)(?![\w-])/g)];
    const inset = Math.max(0, ...padding.map((m) => Number(m[1]) / 4));
    return { rem: rem - 2 * inset, label: `max-w-${step}` };
  }
  return undefined;
}

/** What the layouts give a page: the column around `{@render children()}`, by directory. */
function layoutMeasures(pages: Page[]): { dir: string; page: Page; measure: Measure }[] {
  return pages.flatMap((page) => {
    if (!page.filename.endsWith('+layout.svelte')) return [];
    const around = page.elements.filter((el) =>
      /@render\s+children\b/.test(innerContent(page.code, el) ?? '')
    );
    const measure = around.length > 0 ? measureOf(around[around.length - 1] as Element) : null;
    return measure
      ? [{ dir: page.filename.slice(0, -'+layout.svelte'.length), page, measure }]
      : [];
  });
}

/** Paragraphs in serif, longest lines first. Only a route's layout is known for certain. */
function longLines(pages: Page[]): (ProjectSite & { characters: number; from: string })[] {
  const layouts = layoutMeasures(pages).sort((a, b) => b.dir.length - a.dir.length);
  const long = pages.flatMap((page) => {
    const layout = layouts.find((l) => page !== l.page && page.filename.startsWith(l.dir));
    return page.elements.flatMap((el) => {
      const around = [...chain(el)];
      if (el.tag !== 'p' || !around.some((at) => has(at, /font-serif/))) return [];
      // How wide a column is, no class says, and a width of its own is not the page's.
      if (around.some((at) => OWN_WIDTH.test(attr(at, 'class')))) return [];
      const own = measureOf(el);
      const measure = own === undefined ? layout?.measure : own;
      const size = SIZES[textStep(el) ?? 'base'];
      if (!measure || !size) return [];
      const characters = Math.round(measure.rem / (size * PROJECT_THRESHOLDS.serifEm));
      const text = innerContent(page.code, el) ?? '';
      const isShort = !text.includes('{') && text.trim().length <= PROJECT_THRESHOLDS.maxLineLength;
      if (characters <= PROJECT_THRESHOLDS.maxLineLength || isShort) return [];
      const from = own === undefined && layout ? layout.page.filename : page.filename;
      return [
        {
          ...site(page, el, `about ${characters} characters`),
          characters,
          from: `\`${measure.label}\` in ${from}`
        }
      ];
    });
  });
  return long.sort((a, b) => b.characters - a.characters);
}

// ─────────────────────────────────────────────────────────────────────────────

const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** Read all files of a project together and return what only shows across them. */
export function lintProject(units: readonly ProjectUnit[]): ProjectReport {
  const pages = units.map(readPage);
  const exempt = new Map(
    units.map((u) => [u.filename, collectSuppressions(u.code, u.suppressRules).rules])
  );
  const suppressed = new Map<string, SuppressedRule>();
  const notes: ProjectNote[] = [];
  const note = <S extends ProjectSite>(
    ruleId: (typeof PROJECT_RULE_IDS)[number],
    found: S[],
    from: number,
    message: (sites: S[], files: number) => string,
    fix: string
  ): void => {
    for (const [filename, rules] of exempt) {
      const source = rules.get(ruleId);
      if (source === undefined) continue;
      const entry = suppressed.get(`${ruleId} ${source}`) ?? { ruleId, count: 0, source };
      entry.count += found.filter((s) => s.filename === filename).length;
      suppressed.set(`${ruleId} ${source}`, entry);
    }
    const sites = found.filter((s) => !exempt.get(s.filename)?.has(ruleId));
    if (sites.length < from) return;
    const files = new Set(sites.map((s) => s.filename)).size;
    notes.push({
      ruleId,
      message: message(sites, files),
      fix,
      sites: sites.map(({ filename, line, match }) => ({ filename, line, match }))
    });
  };

  note(
    'tracked-caps-label',
    pages.flatMap(trackedCaps),
    PROJECT_THRESHOLDS.trackedCapsLabels,
    (sites, files) =>
      `${sites.length} small labels in tracked capitals across ${count(files, 'file')}. One above every section ranks none of them.`,
    'Keep them for one role, such as table heads. Set the other labels in sentence case and let size and weight rank them, or drop a label its content already explains.'
  );
  note(
    'pill-run',
    pages.flatMap(pillRuns),
    1,
    (sites, files) =>
      `A row of pills stands above the heading in ${count(sites.length, 'place')} (${count(files, 'file')}). On a phone the pills take the first lines, and the title comes last.`,
    'Put the heading first and the tags after it as text (`text-sm text-text-secondary`, separated by commas or middle dots). Keep `Badge` for a state worth noticing.'
  );
  note(
    'nested-surface',
    pages.flatMap(nestedSurfaces),
    PROJECT_THRESHOLDS.nestedSurfaces,
    (sites, files) =>
      `${sites.length} boxes stand inside another box (${count(files, 'file')}). Two frames around one thing say nothing the outer one does not.`,
    'Separate the parts of a surface with space or a rule (`border-t border-border-hairline`), and frame only what can be picked up on its own.'
  );
  note(
    'prose-measure',
    longLines(pages),
    PROJECT_THRESHOLDS.longParagraphs,
    ([longest]) =>
      `Serif text runs to about ${longest?.characters} characters per line (${longest?.from}). 60 to 75 read well.`,
    'Give the text a width in characters (`max-w-[65ch]`) and leave the page as wide as it is, or set the text larger.'
  );
  return suppressed.size > 0 ? { notes, suppressed: [...suppressed.values()] } : { notes };
}
