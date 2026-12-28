import { describe, expect, it } from 'vitest';
import {
  arcPath,
  areaPath,
  bandScale,
  chartNumberFormatter,
  chartPalette,
  estimateLabelWidth,
  extent,
  labelStep,
  linearScale,
  linePath,
  niceScale,
  seriesColor,
  valueAxisMargin
} from './utils';

describe('extent', () => {
  it('returns [0, 0] for an empty array', () => {
    expect(extent([])).toEqual([0, 0]);
  });

  it('finds the min and max', () => {
    expect(extent([3, -1, 7, 2])).toEqual([-1, 7]);
  });

  it('handles a single value', () => {
    expect(extent([5])).toEqual([5, 5]);
  });
});

describe('linearScale', () => {
  it('maps domain endpoints to range endpoints', () => {
    const s = linearScale([0, 10], [0, 100]);
    expect(s(0)).toBe(0);
    expect(s(10)).toBe(100);
    expect(s(5)).toBe(50);
  });

  it('supports an inverted range (SVG y-axis)', () => {
    const s = linearScale([0, 10], [100, 0]);
    expect(s(0)).toBe(100);
    expect(s(10)).toBe(0);
  });

  it('collapses a zero-width domain to the range start (no NaN)', () => {
    const s = linearScale([5, 5], [0, 100]);
    expect(s(5)).toBe(0);
    expect(Number.isNaN(s(99))).toBe(false);
  });
});

describe('bandScale', () => {
  it('spaces bands evenly with inner padding', () => {
    const b = bandScale(2, [0, 100], 0);
    expect(b.step).toBe(50);
    expect(b.bandwidth).toBe(50);
    expect(b.position(0)).toBe(0);
    expect(b.position(1)).toBe(50);
    expect(b.center(0)).toBe(25);
  });

  it('applies padding symmetrically', () => {
    const b = bandScale(1, [0, 100], 0.2);
    expect(b.bandwidth).toBeCloseTo(80);
    expect(b.position(0)).toBeCloseTo(10);
  });

  it('is safe for zero items', () => {
    const b = bandScale(0, [0, 100]);
    expect(b.step).toBe(0);
    expect(b.bandwidth).toBe(0);
  });
});

describe('niceScale', () => {
  it('rounds the domain outward to nice bounds', () => {
    const { min, max, ticks } = niceScale(0, 95, 5);
    expect(min).toBe(0);
    expect(max).toBeGreaterThanOrEqual(95);
    expect(ticks[0]).toBe(min);
    expect(ticks[ticks.length - 1]).toBe(max);
  });

  it('includes zero for single-signed data', () => {
    expect(niceScale(20, 80).min).toBe(0);
  });

  it('opens a unit window for all-equal data', () => {
    const { min, max } = niceScale(0, 0);
    expect(max).toBeGreaterThan(min);
  });

  it.each([
    ['rounding noise', 0.3, 0.1 + 0.2],
    ['rounding noise below zero', -20.100000000000005, -20.1],
    ['neighbouring whole numbers beyond 2 ** 50', 1.7e15, 1.7e15 + 1],
    ['a flat series beyond 2 ** 53', 1e17, 1e17]
  ])('gives every tick a value of its own: %s', (_name, lo, hi) => {
    const { min, max, ticks } = niceScale(lo, hi, 5, false);
    expect(new Set(ticks).size).toBe(ticks.length);
    expect(ticks.length).toBeGreaterThan(2);
    expect(min).toBeLessThanOrEqual(lo);
    expect(max).toBeGreaterThanOrEqual(hi);
  });

  it('keeps a small but real spread apart from rounding noise', () => {
    const { min, max } = niceScale(1000, 1000.000001, 5, false);
    expect(max - min).toBeLessThan(0.00001);
  });

  it('handles negative ranges spanning zero', () => {
    const { min, max } = niceScale(-30, 30);
    expect(min).toBeLessThanOrEqual(-30);
    expect(max).toBeGreaterThanOrEqual(30);
  });

  it('does not emit float noise in ticks', () => {
    const { ticks } = niceScale(0, 1, 5);
    for (const t of ticks) {
      expect(Number(t.toFixed(10))).toBe(t);
    }
  });
});

describe('linePath / areaPath', () => {
  it('builds a polyline path', () => {
    expect(
      linePath([
        [0, 0],
        [10, 20]
      ])
    ).toBe('M0,0L10,20');
  });

  it('returns an empty string for no points', () => {
    expect(linePath([])).toBe('');
    expect(areaPath([], 0)).toBe('');
  });

  it('closes an area back to the baseline', () => {
    expect(
      areaPath(
        [
          [0, 10],
          [10, 5]
        ],
        50
      )
    ).toBe('M0,10L10,5L10,50L0,50Z');
  });
});

describe('arcPath', () => {
  it('draws a donut segment with outer + inner arcs', () => {
    const d = arcPath(50, 50, 50, 30, 0, Math.PI / 2);
    expect(d.startsWith('M')).toBe(true);
    expect((d.match(/A/g) ?? []).length).toBe(2);
    expect(d.endsWith('Z')).toBe(true);
  });

  it('draws a pie slice from the center when innerRadius is 0', () => {
    const d = arcPath(50, 50, 50, 0, 0, Math.PI / 2);
    expect(d.startsWith('M50,50')).toBe(true);
    expect((d.match(/A/g) ?? []).length).toBe(1);
  });

  it.each([
    ['half a circle', Math.PI, 1],
    ['more than half', Math.PI * 1.01, 2],
    ['a circle but for a sliver', Math.PI * 2 - 1e-5, 2],
    ['a circle', Math.PI * 2, 2]
  ])('draws %s without an arc between two equal points', (_name, sweep, arcsPerEdge) => {
    for (const inner of [30, 0]) {
      const d = arcPath(50, 50, 50, inner, 0, sweep);
      const at = [...d.matchAll(/([\d.]+),([\d.]+)(?=[ALZ])/g)].map(([, x, y]) => `${+x},${+y}`);
      expect(d.match(/A/g)).toHaveLength(inner ? arcsPerEdge * 2 : arcsPerEdge);
      expect(at.filter((point, i) => i > 0 && point === at[i - 1])).toEqual([]);
    }
  });
});

describe('seriesColor', () => {
  it('cycles the palette by index', () => {
    expect(seriesColor(0)).toBe(chartPalette[0]);
    expect(seriesColor(chartPalette.length)).toBe(chartPalette[0]);
  });

  it('prefers an explicit color', () => {
    expect(seriesColor(0, '#abc')).toBe('#abc');
  });
});

describe('chartNumberFormatter', () => {
  it.each([
    [1234.5, '1,234.5'],
    [1234.56789, '1,234.568'],
    [0.5, '0.5'],
    [0.1 + 0.2, '0.3'],
    [0.0004, '0.0004'],
    [-0.000412345, '-0.000412'],
    [0, '0'],
    [1e-30, '0']
  ])('%d reads %s', (value, text) => {
    expect(chartNumberFormatter('en-US')(value)).toBe(text);
  });

  it('formats with the given locale', () => {
    expect(chartNumberFormatter('de')(1234.5)).toBe('1.234,5');
  });

  it.each([
    [100, 100 - 99.9 - 0.1],
    [2_000_000, 1_234_567.1 - 1_234_567 - 0.1],
    [0.3, 0.1 + 0.2 - 0.3],
    // The rest of amounts up to 50,000, in a chart of differences below 10.
    [8.4, 50_000.1 - 50_000 - 0.1],
    [0, -0]
  ])('writes 0 for what a sum of numbers up to %d misses it by, %d', (largest, value) => {
    expect(chartNumberFormatter('en-US', { largest })(value)).toBe('0');
  });

  it('keeps a small number next to a large one', () => {
    expect(chartNumberFormatter('en-US', { largest: 2_000_000 })(0.0004)).toBe('0.0004');
    expect(chartNumberFormatter('en-US', { largest: 2e15 })(3)).toBe('3');
  });

  it.each([
    [0, 0.0004],
    [0, 0.002],
    [1, 1.001],
    [0, 80],
    [0, 2_400_000]
  ])('gives the ticks from %d to %d a text each', (lo, hi) => {
    const { ticks, decimals } = niceScale(lo, hi, 5, false);
    const texts = ticks.map(chartNumberFormatter('en-US', { largest: hi, decimals }));
    expect(new Set(texts).size).toBe(ticks.length);
    expect(texts.map((text) => Number(text.replaceAll(',', '')))).toEqual(ticks);
  });
});

describe('category labels', () => {
  const spaced = (widths: number[], spacing: number) =>
    widths.map((width, i) => ({ x: i * spacing, width }));
  const days = Array.from({ length: 31 }, (_, i) => 24 + (i % 7));

  it('are all drawn where they fit', () => {
    expect(labelStep(spaced([18, 18, 18], 40))).toBe(1);
    expect(labelStep(spaced(days, 60))).toBe(1);
    expect(labelStep([])).toBe(1);
    expect(labelStep(spaced([50], 0))).toBe(1);
  });

  it('leave out as few as it takes to keep them apart', () => {
    for (const spacing of [28, 20, 9, 1]) {
      const step = labelStep(spaced(days, spacing));
      const apart = (every: number) =>
        days.every((day, i) => {
          const next = days[i + every];
          if (i % every || next === undefined) return true;
          return (day + next) / 2 + 4 <= every * spacing;
        });
      expect(step).toBeGreaterThan(1);
      expect(apart(step)).toBe(true);
      expect(apart(step - 1)).toBe(false);
    }
  });

  it('are estimated wider in capitals and in CJK', () => {
    expect(estimateLabelWidth('KW')).toBeGreaterThan(estimateLabelWidth('kw'));
    expect(estimateLabelWidth('東京')).toBeGreaterThan(estimateLabelWidth('ab'));
  });
});

describe('valueAxisMargin', () => {
  it('grows with the widest value label, from 40', () => {
    expect(valueAxisMargin([6, 12])).toBe(40);
    expect(valueAxisMargin([])).toBe(40);
    expect(valueAxisMargin([6, 48.2])).toBe(49 + 12);
  });
});
