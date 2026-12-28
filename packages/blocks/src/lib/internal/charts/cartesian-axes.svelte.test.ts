// @vitest-environment jsdom
import type { Locale } from '@urbicon-ui/i18n';
import { type Component, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AreaChart from '#lib/components/AreaChart/AreaChart.svelte';
import BarChart from '#lib/components/BarChart/BarChart.svelte';
import DonutChart from '#lib/components/DonutChart/DonutChart.svelte';
import LineChart from '#lib/components/LineChart/LineChart.svelte';
import ChartLocaleHost from './__fixtures__/ChartLocaleHost.svelte';
import { dataTable, titles } from './__fixtures__/chart-dom';
import type { CartesianDatum } from './types';

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

type AnyChart = Component<any>;

function render(chart: AnyChart, props: Record<string, unknown>, locale: Locale = 'en') {
  const target = document.createElement('div');
  document.body.append(target);
  const app = mount(ChartLocaleHost, { target, props: { locale, chart, props } });
  dispose = () => unmount(app);
  flushSync();
  return target;
}

/** The texts of the axes: values at the left edge, categories below the plot. */
function axisTexts(target: Element, side: 'value' | 'category') {
  const anchor = side === 'value' ? 'end' : 'middle';
  return [...target.querySelectorAll(`svg text[text-anchor="${anchor}"]`)].map((text) =>
    text.textContent?.trim()
  );
}

const plotLeft = (target: Element) =>
  Number(
    /translate\(([\d.]+)/.exec(
      target.querySelector('svg > g')?.getAttribute('transform') ?? ''
    )?.[1]
  );

const single = (...values: number[]): CartesianDatum[] =>
  values.map((value, i) => ({ label: `D${i + 1}`, values: [value] }));

describe.each<[string, AnyChart]>([
  ['BarChart', BarChart],
  ['LineChart', LineChart],
  ['AreaChart', AreaChart]
])('%s — axes', (name, chart) => {
  it('writes numbers in the language of the provider', () => {
    const target = render(chart, { width: 400, data: single(0, 1234.5) }, 'de');
    expect(axisTexts(target, 'value')).toContain('1.000');
    expect(dataTable(target).rows[2]).toEqual(['th[row] D2', 'td 1.234,5']);
  });

  it('takes a label that is no string, as rows from an API can have', () => {
    const rows: any[] = [2024, null, undefined].map((label) => ({ label, values: [1] }));
    const formatValue: any = (value: number) => Math.round(value);
    const target = render(chart, { width: 400, data: rows, formatValue });
    expect(axisTexts(target, 'category')).toEqual(['2024', '', '']);
    expect(axisTexts(target, 'value')).toContain('1');
  });

  it('draws at a fixed `width` where there is no ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const target = render(chart, { width: 400, data: single(1, 2) });
    expect(axisTexts(target, 'category')).toEqual(['D1', 'D2']);
  });

  it('lets `locale` win over the provider', () => {
    const target = render(chart, { width: 400, locale: 'en-US', data: single(0, 1234.5) }, 'de');
    expect(axisTexts(target, 'value')).toContain('1,000');
  });

  it('tells the ticks of small values apart', () => {
    const target = render(chart, { width: 400, data: single(0, 0.0004) });
    expect(axisTexts(target, 'value')).toEqual(['0', '0.0001', '0.0002', '0.0003', '0.0004']);
    expect(dataTable(target).rows[2]).toEqual(['th[row] D2', 'td 0.0004']);
    if (name !== 'AreaChart') {
      expect(titles(target.querySelectorAll('rect, circle'))[1]).toMatch(/: 0\.0004$/);
    }
  });

  it('writes 0 for a balance that misses it by rounding', () => {
    const target = render(chart, { width: 400, data: single(100, 100 - 99.9 - 0.1) });
    expect(dataTable(target).rows[2]).toEqual(['th[row] D2', 'td 0']);
  });

  it('calls `formatValue` with the value alone', () => {
    const calls: unknown[][] = [];
    const formatValue = (...args: unknown[]) => String(calls.push(args));
    render(chart, { width: 400, data: single(1, 2), formatValue });
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((args) => args.length !== 1)).toEqual([]);
  });

  it('makes room for long value labels, unless `margin` sets the side', () => {
    expect(plotLeft(render(chart, { width: 400, data: single(0, 80) }))).toBe(40);
    dispose?.();
    const long = { width: 400, data: single(0, 2_400_000) };
    expect(plotLeft(render(chart, { ...long, margin: { top: 0 } }))).toBeGreaterThan(60);
    dispose?.();
    expect(plotLeft(render(chart, { ...long, margin: { left: 44 } }))).toBe(44);
  });

  it('draws the category labels that fit, evenly, and lists all in the table', () => {
    const data = Array.from({ length: 31 }, (_, i) => ({ label: `Mar ${i + 1}`, values: [i] }));
    const target = render(chart, { width: 860, data });
    const drawn = axisTexts(target, 'category').map((text) => Number(text?.slice(4)));
    expect(drawn.length).toBeGreaterThan(8);
    expect(drawn.length).toBeLessThan(31);
    expect(new Set(drawn.slice(1).map((day, i) => day - drawn[i])).size).toBe(1);
    expect(dataTable(target).rows).toHaveLength(32);

    dispose?.();
    expect(
      axisTexts(render(chart, { width: 860, data: data.slice(0, 12) }), 'category')
    ).toHaveLength(12);
  });
});

describe('DonutChart — numbers', () => {
  it('writes values and shares in the language of the provider', () => {
    const data = [
      { label: 'A', value: 1234.5 },
      { label: 'B', value: 1234.5 }
    ];
    const target = render(DonutChart, { data, showTotal: true }, 'de');
    expect(dataTable(target).rows[1]).toEqual(['th[row] A', 'td 1.234,5', 'td 50\u00a0%']);
    expect(titles(target.querySelectorAll('path'))[0]).toBe('A: 1.234,5 (50\u00a0%)');
  });
});
