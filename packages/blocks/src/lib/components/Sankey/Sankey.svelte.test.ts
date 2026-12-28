// @vitest-environment jsdom
import { fireEvent } from '@testing-library/dom';
import type { Locale } from '@urbicon-ui/i18n';
import { type ComponentProps, flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ChartLocaleHost from '#lib/internal/charts/__fixtures__/ChartLocaleHost.svelte';
import Sankey from './Sankey.svelte';

// Interaction contract of the Sankey wrapper — the things the variant tests
// can't see: (1) the chart root is a named group (role="img" would flatten the
// interactive role="button" paths/nodes out of the accessibility tree),
// (2) a consumer-provided onmousemove is forwarded alongside the internal
// tooltip tracker instead of clobbering it via the restProps spread, (3) a
// link's accessible name uses the node labels, not the ids, (4) the
// tooltip's default percent follows the active locale, and (5) links are told
// apart by their input position, not by their node ids. Repo stack: svelte's
// own mount/unmount, @testing-library/dom, native matchers.

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const nodes = [
  { id: 'gas', label: 'Gas' },
  { id: 'heat', label: 'Heating' }
];
const links = [{ source: 'gas', target: 'heat', value: 100 }];

function renderSankey(props: Partial<ComponentProps<typeof Sankey>> = {}, locale?: Locale) {
  const merged = { nodes, links, ...props };
  const instance =
    locale !== undefined
      ? mount(ChartLocaleHost, {
          target: document.body,
          props: { locale, chart: Sankey, props: merged }
        })
      : mount(Sankey, { target: document.body, props: merged });
  dispose = () => unmount(instance);
  flushSync();
}

/** Hovers the first link and returns the tooltip's text. */
function linkTooltipText() {
  fireEvent.mouseEnter(document.querySelector('path[role="button"]')!);
  flushSync();
  return document.querySelector<HTMLElement>('[data-visible="true"]')?.textContent ?? '';
}

describe('Sankey (component interaction)', () => {
  it('exposes the chart as a named group, keeping interactive children in the AX tree', () => {
    renderSankey();
    const svg = document.querySelector('svg');
    expect(svg?.getAttribute('role')).toBe('group');
    expect(svg?.getAttribute('aria-label')).toBeTruthy();
    // The children role="img" would have flattened away.
    expect(svg?.querySelectorAll('[role="button"]').length).toBeGreaterThan(0);
  });

  it('runs both the internal tooltip tracker and a consumer onmousemove', () => {
    const onmousemove = vi.fn();
    renderSankey({ onmousemove });

    // Make the tooltip visible first — moveTooltip is a no-op while hidden.
    const path = document.querySelector('path[role="button"]');
    expect(path).not.toBeNull();
    fireEvent.mouseEnter(path!, { clientX: 10, clientY: 10 });
    flushSync();

    const tooltip = document.querySelector<HTMLElement>('[data-visible]');
    expect(tooltip?.dataset.visible).toBe('true');

    const wrapper = document.querySelector('svg')!.parentElement!;
    fireEvent.mouseMove(wrapper, { clientX: 100, clientY: 50 });
    flushSync();

    // Internal handler ran: the tooltip followed the pointer (wrapper rect is
    // 0/0 in jsdom, so position = client + 8px offset).
    expect(tooltip?.style.left).toBe('108px');
    expect(tooltip?.style.top).toBe('58px');
    // Consumer handler was forwarded, not clobbered by the internal one.
    expect(onmousemove).toHaveBeenCalledTimes(1);
  });

  it('names each link by its node labels, like the nodes and the summary', () => {
    renderSankey({ formatValue: (v) => String(v) });
    const link = document.querySelector('path[role="button"]');
    expect(link?.getAttribute('aria-label')).toBe('Gas → Heating: 100');
  });
});

describe('Sankey (link identity)', () => {
  const labelledById = (...ids: string[]) => ids.map((id) => ({ id, label: id }));
  const tableRows = () =>
    [...document.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('td')].map((cell) => cell.textContent?.trim())
    );

  it('draws and lists two parallel links between the same nodes', () => {
    renderSankey({
      links: [
        { source: 'gas', target: 'heat', value: 30 },
        { source: 'gas', target: 'heat', value: 70 }
      ],
      formatValue: (v) => String(v)
    });
    expect(document.querySelectorAll('path[role="button"]')).toHaveLength(2);
    expect(tableRows()).toEqual([
      ['Gas', 'Heating', '30'],
      ['Gas', 'Heating', '70']
    ]);
  });

  it('keeps links apart whose ids read alike once joined with a dash', () => {
    renderSankey({
      nodes: labelledById('a-b', 'c', 'a', 'b-c'),
      links: [
        { source: 'a-b', target: 'c', value: 10 },
        { source: 'a', target: 'b-c', value: 20 }
      ],
      formatValue: (v) => String(v)
    });
    expect(document.querySelectorAll('path[role="button"]')).toHaveLength(2);
    expect(tableRows()).toEqual([
      ['a-b', 'c', '10'],
      ['a', 'b-c', '20']
    ]);
  });

  it('colours a link by its own intent when a link before it is dropped', () => {
    renderSankey({
      nodes: labelledById('a', 'b'),
      links: [
        { source: 'a', target: 'missing', value: 5 },
        { source: 'a', target: 'b', value: 10, intent: 'danger' }
      ]
    });
    const paths = document.querySelectorAll('path[role="button"]');
    expect(paths).toHaveLength(1);
    expect(paths[0].classList.contains('stroke-danger')).toBe(true);
  });
});

describe('Sankey (nodes sharing an id)', () => {
  const twins = [
    { id: 'gas', label: 'Gas', intent: 'warning' as const },
    { id: 'heat', label: 'Heating' },
    { id: 'gas', label: 'Biogas', intent: 'success' as const }
  ];
  /** Mounts on the props object itself, so that writing to it updates the chart. */
  const mountSankey = (props: ComponentProps<typeof Sankey>) => {
    const instance = mount(Sankey, { target: document.body, props });
    dispose = () => unmount(instance);
    flushSync();
  };
  const drawn = () => [...document.querySelectorAll<SVGGElement>('g[role="button"]')];
  const names = () => drawn().map((g) => g.getAttribute('aria-label'));
  const opacities = (elements: SVGElement[]) => elements.map((e) => e.style.opacity);
  const tooltip = () =>
    document.querySelector<HTMLElement>('[data-visible="true"]')?.textContent ?? '';

  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('draws each under its own label and colour, and gives the link to the first', () => {
    renderSankey({ nodes: twins });
    expect(names()).toEqual(['Gas: 100', 'Heating: 100', 'Biogas: 0']);
    const fills = drawn().map((g) => g.querySelector('rect')?.getAttribute('class') ?? '');
    expect(fills[0]).toContain('fill-warning');
    expect(fills[2]).toContain('fill-success');

    const link = document.querySelector('path[role="button"]');
    expect(link?.getAttribute('aria-label')).toBe('Gas → Heating: 100');
    expect(link?.getAttribute('class')).toContain('stroke-warning');
    expect(document.querySelector('svg')?.getAttribute('aria-label')).toContain(
      'Gas → Heating: 100'
    );
  });

  it('highlights and describes the node the pointer or the focus is on', () => {
    renderSankey({ nodes: twins });
    const [gas, heating, biogas] = drawn();
    const link = document.querySelector<SVGPathElement>('path[role="button"]');
    const linkOpacity = () => Number(link?.style.getPropertyValue('stroke-opacity'));

    // The link belongs to the first node, so it steps back with it.
    const atRest = linkOpacity();
    fireEvent.mouseEnter(biogas);
    flushSync();
    expect(linkOpacity()).toBeLessThan(atRest);
    expect(tooltip()).toContain('Biogas');
    expect(opacities([gas, heating, biogas])).toEqual(['0.375', '0.375', '1']);
    fireEvent.mouseLeave(biogas);

    fireEvent.focus(gas);
    flushSync();
    expect(tooltip()).toContain('Gas');
    expect(tooltip()).not.toContain('Biogas');
    expect(linkOpacity()).toBeGreaterThan(atRest);
    expect(opacities([gas, heating, biogas])).toEqual(['1', '0.375', '0.375']);
  });

  it('moves the nodes with the list, and the highlight with its node', () => {
    const props = $state({ nodes: twins, links });
    mountSankey(props);
    const [gas, heating, biogas] = drawn();
    fireEvent.mouseEnter(heating);
    flushSync();

    props.nodes = [twins[1], twins[0], twins[2]];
    flushSync();
    const now = drawn();
    expect(now).toHaveLength(3);
    expect(now[0]).toBe(heating);
    expect(now[1]).toBe(gas);
    expect(now[2]).toBe(biogas);
    expect(tooltip()).toContain('Heating');
    expect(heating.style.opacity).toBe('1');
  });

  it('names the shared ids once, not once per render', () => {
    const props = $state({ nodes: twins, links });
    mountSankey(props);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('["gas"]');
    props.nodes = twins.map((n) => ({ ...n }));
    flushSync();
    expect(warn).toHaveBeenCalledTimes(1);

    dispose?.();
    renderSankey();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('Sankey (default percent format)', () => {
  it('writes the tooltip percent the way the active locale does', () => {
    renderSankey();
    expect(linkTooltipText()).toContain('· 100.0%');
  });

  it('follows a non-base locale', () => {
    renderSankey({}, 'de');
    expect(linkTooltipText()).toContain('· 100,0\u00a0%');
  });

  // A provider does not validate its locale; `Intl` throws on these two.
  it.each(['de_DE', ''])('renders in English under the provider locale %j', (locale) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderSankey({}, locale as Locale);
    expect(linkTooltipText()).toContain('· 100.0%');
  });
});

describe('Sankey (share in the tooltip)', () => {
  const node = (id: string) => ({ id, label: id });
  /** The tooltip of each node, in the order of `nodes`. */
  function nodeTooltips(flows: { source: string; target: string; value: number }[]) {
    const ids = new Set(flows.flatMap((flow) => [flow.source, flow.target]));
    renderSankey({ nodes: [...ids].map(node), links: flows });
    return [...document.querySelectorAll<SVGGElement>('.sankey-nodes > g')].map((group) => {
      group.dispatchEvent(new FocusEvent('focus'));
      flushSync();
      const text = document.querySelector('[data-visible="true"]')?.textContent ?? '';
      return text.replace(/\s+/g, ' ').trim();
    });
  }

  it('counts a flow once however many steps it takes', () => {
    expect(
      nodeTooltips([
        { source: 'gas', target: 'pot', value: 220609 },
        { source: 'pot', target: 'heat', value: 220609 }
      ])
    ).toEqual(['gas 220,609 · 100.0%', 'pot 220,609 · 100.0%', 'heat 220,609 · 100.0%']);
  });

  it('adds what enters further in', () => {
    expect(
      nodeTooltips([
        { source: 'a', target: 'b', value: 10 },
        { source: 'b', target: 'c', value: 40 }
      ])
    ).toEqual(['a 10 · 25.0%', 'b 40 · 100.0%', 'c 40 · 100.0%']);
  });

  it('stays at 100 % or below in a circle', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(
      nodeTooltips([
        { source: 'a', target: 'b', value: 10 },
        { source: 'b', target: 'a', value: 5 }
      ])
    ).toEqual(['a 10 · 100.0%', 'b 10 · 100.0%']);
  });

  it('writes values in the active locale, without rounding noise', () => {
    renderSankey(
      {
        nodes: [node('a'), node('b'), node('c')],
        links: [
          { source: 'a', target: 'c', value: 0.1 },
          { source: 'b', target: 'c', value: 0.2 }
        ],
        showValues: true
      },
      'de'
    );
    const texts = [...document.querySelectorAll('.sankey-nodes text')].map((t) =>
      t.textContent?.trim()
    );
    expect(texts).toEqual(['a', '0,1', 'b', '0,2', 'c', '0,3']);
  });

  it('writes 0 for a flow that misses it by rounding', () => {
    renderSankey({
      nodes: [node('a'), node('b'), node('c')],
      links: [
        { source: 'a', target: 'c', value: 100 },
        { source: 'b', target: 'c', value: 99.9 + 0.1 - 100 + 1e-14 }
      ],
      showValues: true
    });
    expect(document.body.textContent).not.toContain('0000');
  });
});
