// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { linkVariants } from '#lib/primitives/Link/link.variants.js';
import { markdownHeadings } from '../markdown/headings';
import LinkRenderer from './__fixtures__/LinkRenderer.svelte';
import type { StreamingMarkdownProps } from './index';
import StreamingMarkdown from './StreamingMarkdown.svelte';

// DOM tests for the renderer layer on top of the P0 parser engine. The engine's
// correctness (streaming invariant, URL policy, repair) is covered by the
// markdown/ suites; here we assert what actually reaches the DOM: exact text
// (whitespace discipline in MdInline), heading level mapping, policy-blocked
// nodes staying inert, citation wiring, and settled-block DOM-node identity
// across appends — the property the whole settled-cache design exists for.

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function render(initial: StreamingMarkdownProps, component = StreamingMarkdown) {
  const props = $state(initial);
  const instance = mount(component, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
  return props;
}

describe('StreamingMarkdown (renderer)', () => {
  it('renders inline markup with exact text content — no stray whitespace', () => {
    render({ content: 'A **bold** move with `code` and *em*.' });
    const p = document.querySelector('p');
    expect(p).not.toBeNull();
    expect(p?.textContent).toBe('A bold move with code and em.');
    expect(p?.querySelector('strong')?.textContent).toBe('bold');
    expect(p?.querySelector('em')?.textContent).toBe('em');
    expect(p?.querySelector('code')?.textContent).toBe('code');
  });

  it('maps markdown heading levels through headingLevelStart', () => {
    render({ content: '# Title\n\n## Sub', headingLevelStart: 3 });
    expect(document.querySelector('h3')?.textContent).toBe('Title');
    expect(document.querySelector('h4')?.textContent).toBe('Sub');
    expect(document.querySelector('h1')).toBeNull();
  });

  it('reads a headingLevelStart that is no number as h6 for every level, never as h1', () => {
    // TypeScript refuses it; plain JavaScript and a nullable CMS field pass it.
    render({ content: '# Title\n\n## Sub', headingLevelStart: null as unknown as 1 });
    expect([...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => h.tagName)).toEqual([
      'H6',
      'H6'
    ]);
  });

  it('defaults headings to their literal level', () => {
    render({ content: '# Title' });
    expect(document.querySelector('h1')?.textContent).toBe('Title');
  });

  it('renders a GFM table with per-column alignment inside a focusable region', () => {
    render({ content: '| A | B |\n| :-- | :-: |\n| 1 | 2 |' });
    const region = document.querySelector('[role="region"]');
    expect(region?.getAttribute('tabindex')).toBe('0');
    expect(region?.getAttribute('aria-label')).toBe('Table');
    const headCells = document.querySelectorAll('th');
    expect(headCells).toHaveLength(2);
    expect(headCells[1].className).toContain('text-center');
    expect(document.querySelector('td')?.textContent).toBe('1');
  });

  it('renders javascript: links as inert text — no anchor, no href', () => {
    render({ content: 'Click [here](javascript:alert(1)) now.' });
    expect(document.querySelector('a')).toBeNull();
    expect(document.body.textContent).toContain('here');
    expect(document.body.innerHTML).not.toContain('javascript:');
  });

  it('blocks external images and shows the alt-text fallback chip', () => {
    render({ content: '![architecture diagram](https://evil.example/x.png)' });
    expect(document.querySelector('img')).toBeNull();
    expect(document.body.textContent).toContain('architecture diagram');
    expect(document.body.innerHTML).not.toContain('evil.example');
  });

  it.each([
    ['slash and backslash', '![diagram](/\\\\evil.example/x.png)'],
    ['two backslashes', '![diagram](\\\\\\\\evil.example/x.png)'],
    ['a control character ahead of two slashes', '![diagram](<\u0001 //evil.example/x.png>)'],
    ['a reference definition', '![diagram][d]\n\n[d]: /\\\\evil.example/x.png']
  ])('blocks an image that names its host by %s', (_, content) => {
    const blocked: [string, string][] = [];
    render({ content, urlPolicy: { onBlocked: (kind, url) => blocked.push([kind, url]) } });
    expect(document.querySelector('img')).toBeNull();
    expect(document.body.textContent).toContain('diagram');
    expect(blocked).toEqual([['image', expect.stringContaining('evil.example/x.png')]]);
  });

  it('keeps a relative image under the default policy', () => {
    render({ content: '![diagram](/img/x.png)' });
    expect(document.querySelector('img')?.getAttribute('src')).toBe('/img/x.png');
  });

  it('keeps relative links working under the default policy', () => {
    render({ content: 'See [the docs](/docs/tokens).' });
    const a = document.querySelector('a');
    expect(a?.getAttribute('href')).toBe('/docs/tokens');
    expect(a?.getAttribute('target')).toBe('_blank');
    expect(a?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('renders task-list items as disabled checkboxes', () => {
    render({ content: '- [x] done\n- [ ] open' });
    const boxes = document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(boxes).toHaveLength(2);
    expect(boxes[0].checked).toBe(true);
    expect(boxes[1].checked).toBe(false);
    expect(boxes[0].disabled).toBe(true);
  });

  it("names each task checkbox by its own item's text, not a nested sub-list's", () => {
    render({ content: '- [x] done\n- [ ] parent\n  - [ ] child' });
    const boxes = [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    expect(boxes).toHaveLength(3);
    const names = boxes.map((box) => {
      const ids = box.getAttribute('aria-labelledby');
      expect(ids).toBeTruthy();
      return document.getElementById(ids as string)?.textContent?.trim();
    });
    expect(names).toEqual(['done', 'parent', 'child']);
    const ids = boxes.map((box) => box.getAttribute('aria-labelledby'));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('renders a marker with no text after it as a plain item, as GFM does', () => {
    render({ content: '- [ ] \n  - child' });
    expect(document.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    expect(document.querySelector('li')?.textContent).toContain('[ ]');
  });

  it('shows the streaming cursor only while streaming', () => {
    const props = render({ content: 'Hello', streaming: true });
    expect(document.querySelector('[aria-hidden="true"]')).not.toBeNull();
    props.streaming = false;
    flushSync();
    expect(document.querySelector('[aria-hidden="true"]')).toBeNull();
  });

  it('completes markup only while streaming', () => {
    const text = () => document.querySelector('p')?.textContent?.trim();
    const props = render({ content: 'Der Wertebereich ist [0, 1).', streaming: true });
    expect(text()).toBe('Der Wertebereich ist 0, 1).');

    flushSync(() => {
      props.streaming = false;
    });
    expect(text()).toBe('Der Wertebereich ist [0, 1).');

    // A message that goes on after all.
    flushSync(() => {
      props.streaming = true;
      props.content += ' Und **wei';
    });
    expect(document.querySelector('strong')?.textContent).toBe('wei');
  });

  it('keeps settled block DOM nodes identical across appends', () => {
    const props = render({ content: 'First paragraph.\n\nSecond paragraph.\n\n' });
    props.content += 'Third paragraph.\n\nFourth paragraph.\n\n';
    flushSync();
    const before = document.querySelectorAll('p');
    expect(before.length).toBeGreaterThanOrEqual(3);
    const settledNode = before[0];
    props.content += 'Fifth paragraph.\n\nSixth **and** more.\n\n';
    flushSync();
    const after = document.querySelectorAll('p');
    // Same DOM node object — the keyed {#each} never re-created the settled block.
    expect(after[0]).toBe(settledNode);
  });

  it('turns [id] markers into citation chips once a matching source arrives', () => {
    const props = render({ content: 'Grounded fact [1] in prose.' });
    // No sources yet: the marker stays literal prose, no interactive element.
    expect(document.body.textContent).toContain('[1]');
    expect(document.querySelector('button')).toBeNull();
    const pBefore = document.querySelector('p');

    props.sources = [{ id: '1', title: 'Design tokens', url: 'https://ui.urbicon.de/tokens' }];
    flushSync();
    // The option change re-parses, but index-sequential keys reconcile: the
    // paragraph element survives, now containing the chip trigger.
    const pAfter = document.querySelector('p');
    expect(pAfter).toBe(pBefore);
    expect(pAfter?.querySelector('button')).not.toBeNull();
    expect(pAfter?.textContent).not.toContain('[1]');
  });

  it('keeps a space between two citations, and none in front of the full stop', () => {
    render({
      content: 'Grounded 【1】【2】.',
      sources: ['1', '2'].map((id) => ({ id, title: `Source ${id}` }))
    });
    expect(document.querySelector('p')?.textContent).toBe('Grounded 1 2.');
  });

  it('lets a renderers.codeBlock snippet replace the built-in CodeBlock', () => {
    const codeBlock = createRawSnippet<[{ code: string; lang?: string; meta?: string }]>(
      (params) => ({
        render: () => `<div data-custom-code>${params().lang}|${params().meta}</div>`
      })
    );
    render({ content: '```ts a.ts\nconst x = 1;\n```', renderers: { codeBlock } });
    expect(document.querySelector('[data-custom-code]')?.textContent).toBe('ts|a.ts');
    expect(document.querySelector('pre')).toBeNull();
  });

  it('gives headings no id unless asked', () => {
    render({ content: '## Setup' });
    expect(document.querySelector('h2')?.hasAttribute('id')).toBe(false);
  });

  it('gives headings the ids markdownHeadings lists, nested ones included', () => {
    const content = '## Setup\n\n> ### Setup\n\n- #### In a list\n\n## Setup';
    render({ content, headingIdPrefix: 'm7-', headingLevelStart: 2 });
    const listed = markdownHeadings(content, { idPrefix: 'm7-' }).map(({ id }) => id);
    expect(listed).toEqual(['m7-setup', 'm7-setup-1', 'm7-in-a-list', 'm7-setup-2']);
    expect([...document.querySelectorAll('h3,h4,h5')].map(({ id }) => id)).toEqual(listed);
  });

  it('runs no settled block again when a heading arrives', () => {
    let reads = 0;
    const codeBlock = createRawSnippet(() => ({ render: () => '<pre></pre>' }));
    const renderers = {
      get codeBlock() {
        reads += 1;
        return codeBlock;
      }
    };
    const props = render({
      content: '```ts\nconst x = 1;\n```\n\nA paragraph.\n\nAnother.\n\n',
      streaming: true,
      headingIdPrefix: '',
      renderers
    });
    const settled = reads;
    expect(settled).toBeGreaterThan(0);
    for (const chunk of ['## Se', 'tup\n\n', '## Use']) {
      props.content += chunk;
      flushSync();
    }
    expect([...document.querySelectorAll('h2')].map(({ id }) => id)).toEqual(['setup', 'use']);
    expect(reads).toBe(settled);
  });

  it('keeps a link to a heading of the text in the tab, and finds it under the prefix', () => {
    render({
      content: '[here](#setup) [there](https://example.com/#setup)\n\n## Setup',
      headingIdPrefix: 'm7-'
    });
    const [here, there] = document.querySelectorAll('a');
    expect(here.getAttribute('href')).toBe(`#${document.querySelector('h2')?.id}`);
    // Not `_self`: SvelteKit takes any `target` for a link that leaves the app.
    expect(here.hasAttribute('target')).toBe(false);
    expect(here.hasAttribute('rel')).toBe(false);
    expect(there.getAttribute('href')).toBe('https://example.com/#setup');
    expect(there.target).toBe('_blank');
    expect(there.rel).toBe('noopener noreferrer');
  });

  it('sets no target on a link that stays in the tab', () => {
    render({ content: '[docs](https://example.com)', linkTarget: '_self' });
    const link = document.querySelector('a');
    expect(link?.hasAttribute('target')).toBe(false);
    expect(link?.hasAttribute('rel')).toBe(false);
  });

  it("draws a link in Link's inline voice", () => {
    render({ content: '[docs](https://example.com)' });
    expect(document.querySelector('a')?.className).toBe(linkVariants({ variant: 'inline' }).base());
  });

  it('hands a link renderer its content with the markup, and as words', () => {
    render(
      { content: 'See [the **`tv()`** engine](#engine), then.', headingIdPrefix: 'm7-' },
      LinkRenderer
    );
    const link = document.querySelector('[data-link]');
    expect(link?.textContent).toBe('the tv() engine');
    expect(link?.querySelector('strong > code')?.textContent).toBe('tv()');
    expect(link?.getAttribute('aria-label')).toBe('the tv() engine');
    expect(link?.getAttribute('href')).toBe('#m7-engine');
    expect(document.querySelector('p')?.textContent).toBe('See the tv() engine, then.');
  });

  it('strips a policy-blocked source.url before it reaches a citation renderer override', () => {
    const citation = createRawSnippet<[{ id: string; source?: { url?: string }; index?: number }]>(
      (params) => ({
        render: () => `<span data-cite>${params().source?.url ?? 'stripped'}</span>`
      })
    );
    render({
      content: 'Fact [1].',
      sources: [{ id: '1', title: 'Poisoned source', url: 'javascript:alert(1)' }],
      renderers: { citation }
    });
    expect(document.querySelector('[data-cite]')?.textContent).toBe('stripped');
    expect(document.body.innerHTML).not.toContain('javascript:');
  });

  it('applies slotClasses overrides and honors unstyled', () => {
    render({ content: 'Text', slotClasses: { paragraph: 'custom-p' } });
    expect(document.querySelector('p')?.className).toContain('custom-p');
    document.body.replaceChildren();
    dispose?.();
    render({ content: 'Text', unstyled: true, slotClasses: { paragraph: 'only-this' } });
    expect(document.querySelector('p')?.className).toBe('only-this');
  });
});
