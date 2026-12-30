import { describe, expect, it } from 'vitest';
import { PROJECT_RULE_IDS } from './heuristics.js';
import { lintDesign } from './linter.js';
import { lintProject, PROJECT_THRESHOLDS } from './project.js';
import type { ProjectUnit } from './types.js';

const files = (sources: Record<string, string>): ProjectUnit[] =>
  Object.entries(sources).map(([filename, code]) => ({ filename, code }));

/** The places a rule counted, as `file:line`, or `undefined` without a note. */
const places = (units: ProjectUnit[], rule: string): string[] | undefined =>
  lintProject(units)
    .notes.find((n) => n.ruleId === rule)
    ?.sites.map((s) => `${s.filename}:${s.line}`);

const times = (n: number, markup: string): string => Array(n).fill(markup).join('\n');

describe('tracked-caps-label', () => {
  const label = '<h2 class="text-text-tertiary text-xs tracking-wide uppercase">Sources</h2>';
  const enough = PROJECT_THRESHOLDS.trackedCapsLabels;

  it('counts across files and speaks up from the threshold on', () => {
    const one = times(enough - 1, label);
    expect(places(files({ 'A.svelte': one }), 'tracked-caps-label')).toBeUndefined();
    const hit = places(files({ 'A.svelte': one, 'B.svelte': label }), 'tracked-caps-label');
    expect(hit).toHaveLength(enough);
    expect(hit).toContain('B.svelte:1');
  });

  it('reads the size from the element around it and the class list from a constant', () => {
    const inherited = '<a class="text-xs"><span class="tracking-wide uppercase">Story</span></a>';
    const constant = "<script>\n  const head = 'text-xs tracking-[0.2em] uppercase';\n</script>";
    const units = files({ 'A.svelte': times(enough - 1, inherited), 'B.svelte': constant });
    expect(places(units, 'tracked-caps-label')).toContain('B.svelte:2');
  });

  it.each([
    ['a display size', '<h1 class="text-3xl tracking-wide uppercase">Hausy</h1>'],
    ['tight tracking', '<h2 class="text-xs tracking-tight uppercase">Sources</h2>'],
    ['capitals from a breakpoint on', '<h2 class="text-xs tracking-wide md:uppercase">S</h2>'],
    ['no size anywhere', '<h2 class="tracking-wide uppercase">Sources</h2>'],
    ['the head of a column', '<th class="text-xs tracking-wide uppercase">City</th>'],
    ['the term of a list', '<dt><b class="text-xs tracking-wide uppercase">City</b></dt>'],
    ['a comment', `<!-- ${label} -->`]
  ])('leaves %s alone', (_, markup) => {
    expect(
      places(files({ 'A.svelte': times(enough, markup) }), 'tracked-caps-label')
    ).toBeUndefined();
  });
});

describe('pill-run', () => {
  const pill = '<Badge purpose="tag">{topic}</Badge>';

  it.each([
    ['a loop in the row above', `<div>{#each topics as topic}<a>${pill}</a>{/each}</div>`],
    ['three badges in the row above', `<div>${times(3, pill)}</div>`],
    ['three badges right above', times(3, pill)],
    [
      'two badges and a third of either kind',
      `<div>${pill}${pill}{#if a}${pill}{:else}x{/if}</div>`
    ],
    [
      'three badges in one branch',
      `<div>{#if a}${pill}{:else}{#if b}${times(3, pill)}{:else}${pill}{/if}{/if}</div>`
    ],
    [
      'a loop with a pattern in it',
      `<div>{#each t as topic}{/a/.test(topic) ? 1 : 2}${pill}{/each}</div>`
    ],
    ['a loop with a word for none', `<div>{#each t as topic}${pill}{:else}None{/each}</div>`]
  ])('sees %s', (_, row) => {
    const page = `<article>${row}\n<h2>{item.title}</h2></article>`;
    expect(places(files({ 'Item.svelte': page }), 'pill-run')).toEqual(['Item.svelte:1']);
  });

  it('knows a heading whose rank is an expression', () => {
    const page = `<div>{#each t as topic}${pill}{/each}</div>
      <svelte:element this={top ? 'h2' : 'h3'}>x</svelte:element>`;
    expect(places(files({ 'Item.svelte': page }), 'pill-run')).toHaveLength(1);
  });

  it.each([
    ['one state above a title', `<div>${pill}</div><h2>x</h2>`],
    [
      'one state out of several',
      `<div>{#if a}${pill}{:else if b}${pill}{:else if c}${pill}{:else}${pill}{/if}</div><h2>x</h2>`
    ],
    [
      'one state out of several, nested',
      `<div>{#if a}{#if b}${pill}{:else}${pill}{/if}{:else}${pill}{/if}${pill}</div><h2>x</h2>`
    ],
    [
      'one of three states, with a pattern in between',
      `<div>{#if a}{/if/.test(b)}${pill}{:else if c}${pill}{:else}${pill}{/if}</div><h2>x</h2>`
    ],
    ['pills in place of the title', `{#if a}${times(3, pill)}{:else}<h2>x</h2>{/if}`],
    ['pills below the title', `<h2>x</h2><div>${times(3, pill)}</div>`],
    [
      'cards in a loop, each with one pill',
      `{#each items as i}<div>${pill}</div><h2>x</h2>{/each}`
    ],
    ['another block in between', `<div>${times(3, pill)}</div><p>Text</p><h2>x</h2>`],
    ['a section that happens to hold pills', `<div><p>Text</p>${times(3, pill)}</div><h2>x</h2>`]
  ])('leaves %s alone', (_, page) => {
    expect(places(files({ 'Item.svelte': page }), 'pill-run')).toBeUndefined();
  });
});

describe('nested-surface', () => {
  const box = '<div class="border-border-subtle rounded-lg border p-4">x</div>';
  const enough = PROJECT_THRESHOLDS.nestedSurfaces;

  it('counts a box inside a Card and inside another box', () => {
    const units = files({
      'A.svelte': `<Card>\n${times(enough - 1, box)}</Card>`,
      'B.svelte': `<div class="bg-surface-quiet rounded-contain p-6">\n${box}</div>`
    });
    expect(places(units, 'nested-surface')).toContain('B.svelte:2');
    expect(places(units.slice(0, 1), 'nested-surface')).toBeUndefined();
  });

  it.each([
    ['boxes side by side', box],
    ['an avatar', '<Card><div class="bg-surface-subtle rounded-full p-2">A</div></Card>'],
    ['a thumbnail', '<Card><div class="bg-surface-subtle h-16 w-16 rounded-md"></div></Card>'],
    ['a field', '<Card><input class="rounded-md border p-2" /></Card>'],
    ['a rule', '<Card><div class="border-t p-4">x</div></Card>'],
    [
      'a dialog opened from a Card',
      `<Card><Dialog><div><Card>x</Card>${box}</div></Dialog></Card>`
    ],
    ['a popover opened from a Card', `<Card><Popover>${box}</Popover></Card>`]
  ])('leaves %s alone', (_, markup) => {
    expect(places(files({ 'A.svelte': times(enough, markup) }), 'nested-surface')).toBeUndefined();
  });
});

describe('prose-measure', () => {
  const layout = (classes: string) => `<main class="${classes}">{@render children()}</main>`;
  const page = times(PROJECT_THRESHOLDS.longParagraphs, '<p class="font-serif">{item.summary}</p>');

  it('takes the width from the layout around the page', () => {
    // 48rem minus twice 1.5rem at 16px: about 92 characters when measured in a browser.
    const { notes } = lintProject(
      files({
        'src/routes/+layout.svelte': layout('mx-auto max-w-3xl px-4 sm:px-6'),
        'src/routes/[id]/+page.svelte': page
      })
    );
    expect(notes[0]?.message).toContain('about 90 characters');
    expect(notes[0]?.message).toContain('`max-w-3xl` in src/routes/+layout.svelte');
  });

  it('lets the nearest layout and the nearest width win', () => {
    const wide = { 'src/routes/+layout.svelte': layout('max-w-5xl') };
    const inner = files({
      ...wide,
      'src/routes/read/+layout.svelte': layout('max-w-xl'),
      'src/routes/read/+page.svelte': page
    });
    expect(places(inner, 'prose-measure')).toBeUndefined();
    const own = files({
      ...wide,
      'src/routes/+page.svelte': `<div class="max-w-lg">${page}</div>`
    });
    expect(places(own, 'prose-measure')).toBeUndefined();
  });

  it.each([
    ['a larger size', 'max-w-2xl', page.replaceAll('font-serif', 'font-serif text-xl')],
    ['a width in characters', 'max-w-5xl', `<div class="max-w-[65ch]">${page}</div>`],
    ['a width of the project', 'max-w-measure', page],
    ['sans text', 'max-w-5xl', page.replaceAll('font-serif', '')],
    ['a short line', 'max-w-5xl', page.replaceAll('{item.summary}', 'Contents')],
    ['a column of a grid', 'max-w-5xl', `<div class="grid md:grid-cols-3">${page}</div>`],
    ['text in columns', 'max-w-5xl', `<div class="md:columns-2">${page}</div>`],
    ['a width of its own', 'max-w-5xl', `<aside class="md:w-80">${page}</aside>`]
  ])('leaves %s alone', (_, width, body) => {
    const units = files({
      'src/routes/+layout.svelte': layout(width),
      'src/routes/+page.svelte': body
    });
    expect(places(units, 'prose-measure')).toBeUndefined();
  });

  it('reads on past a width that is no narrower', () => {
    const units = files({
      'src/routes/+layout.svelte': layout('max-w-5xl'),
      'src/routes/+page.svelte': `<div class="w-full min-w-0">${page}</div>`
    });
    expect(places(units, 'prose-measure')).toHaveLength(3);
  });

  it('says nothing about a component, whose place in the page it cannot see', () => {
    const units = files({
      'src/routes/+layout.svelte': layout('max-w-5xl'),
      'src/lib/Card.svelte': page
    });
    expect(places(units, 'prose-measure')).toBeUndefined();
  });
});

describe('exemptions', () => {
  const pills = '<div>{#each t as topic}<Badge>{topic}</Badge>{/each}</div><h2>x</h2>';

  it('takes a file out of the count and says so', () => {
    const units = [
      { filename: 'A.svelte', code: `<!-- urbicon-ignore pill-run — a tag index -->${pills}` },
      { filename: 'B.svelte', code: pills, suppressRules: ['pill-run'] }
    ];
    expect(lintProject(units)).toEqual({
      notes: [],
      suppressed: [
        { ruleId: 'pill-run', count: 1, source: 'pragma' },
        { ruleId: 'pill-run', count: 1, source: 'option' }
      ]
    });
  });

  it('is neither unknown nor stale in the report of the file', () => {
    for (const rule of PROJECT_RULE_IDS) {
      const report = lintDesign(`<!-- urbicon-ignore ${rule} — reason --><div>x</div>`);
      expect(report.findings, rule).toEqual([]);
      expect(report.suppressed, rule).toBeUndefined();
    }
  });
});
